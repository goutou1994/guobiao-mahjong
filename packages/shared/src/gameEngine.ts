import { calculateRoundPayments } from './scoringModes.js';
import { decideBotClaimAction, decideBotTurnAction } from './botAI.js';
import { scoreHand } from './scorer.js';
import {
  createDeck,
  getRank,
  getSuitIndex,
  isFlowerTile,
  isSuitTile,
  shuffleDeck,
  sortTiles,
  type TileInstance,
  type TileKind,
} from './tiles.js';
import {
  BUILTIN_THEME_ID_SET,
  VALID_THEME_ID_REGEX,
} from './tileThemes.js';
import {
  DEFAULT_ROOM_CONFIG,
  type AvailableActions,
  type ChiOption,
  type DiscardEntry,
  type FanScoreResult,
  type GamePhase,
  type GameStateView,
  type KongOption,
  type LastActionEvent,
  type Meld,
  type PlayerActionPayload,
  type PlayerView,
  type RoomConfig,
  type RoundSettlement,
  type SimpleMeld,
  type TileThemeId,
  type Wind,
  type WinnerSettlement,
} from './types.js';

interface SeatPlayer {
  seat: number;
  token: string;
  name: string;
  avatar: string | null;
  tileTheme: TileThemeId;
  customBackColor: string;
  isBot: boolean;
  isHost: boolean;
  connected: boolean;
  ready: boolean;
  autoPlay: boolean;
  score: number;
  hand: TileInstance[];
  drawnTileId: number | null;
  melds: Meld[];
  flowers: TileInstance[];
  discards: DiscardEntry[];
  passedHu: boolean;
  disconnectedAt: number | null;
}

interface PendingClaimWindow {
  tile: TileInstance;
  fromSeat: number;
  isRobbingKong: boolean;
  /** Which seats have at least one non-pass action */
  eligible: Map<number, AvailableActions>;
  /** Submitted actions by eligible seats */
  responses: Map<number, PlayerActionPayload>;
}

const BOT_NAMES = ['青龙AI', '白虎AI', '朱雀AI', '玄武AI'];
const BOT_BACK_COLORS = ['#16805f', '#1d6fa5', '#9f2d2d', '#5b4b8a'];

function toSimpleMelds(melds: readonly Meld[]): SimpleMeld[] {
  return melds.map((m) => ({
    type: m.type,
    tiles: [...m.tileKinds],
    concealed: m.type === 'an_kong',
  }));
}

export class MahjongGameEngine {
  public config: RoomConfig;
  public phase: GamePhase = 'lobby';
  public roundNumber = 0;
  public dealerSeat = 0;
  public currentTurnSeat = 0;
  public wall: TileInstance[] = [];
  public wallTotal = 144;
  public wallHeadDrawn = 0;
  public wallTailDrawn = 0;
  public dice: [number, number] = [1, 1];
  public players: (SeatPlayer | null)[] = [null, null, null, null];
  public lastDiscard: { seat: number; tile: TileInstance } | null = null;
  public pendingClaims: PendingClaimWindow | null = null;
  public isKongBloomTurn = false;
  public turnDeadline: number | null = null;
  public roundSettlement: RoundSettlement | null = null;
  public lastEvent: LastActionEvent | null = null;
  public recentEvents: LastActionEvent[] = [];
  public serverAddresses: string[] = [];
  public gmMode = false;

  private eventSeq = 0;
  private rng: () => number;

  constructor(initialConfig?: Partial<RoomConfig>, rng: () => number = Math.random) {
    this.config = { ...DEFAULT_ROOM_CONFIG, ...initialConfig };
    this.rng = rng;
  }

  public get totalRounds(): number {
    if (this.config.matchLength === 'single') return 1;
    if (this.config.matchLength === 'round') return 4;
    return 16;
  }

  public get prevalentWind(): Wind {
    const idx = Math.floor(Math.max(0, this.roundNumber - 1) / 4) % 4;
    return idx as Wind;
  }

  public getSeatWind(seat: number): Wind {
    return (((seat - this.dealerSeat) % 4) + 4) % 4 as Wind;
  }

  private emitEvent(
    type: LastActionEvent['type'],
    seat: number,
    extra?: Partial<Omit<LastActionEvent, 'seq' | 'type' | 'seat' | 'timestamp'>>
  ): void {
    const ev: LastActionEvent = {
      seq: ++this.eventSeq,
      type,
      seat,
      timestamp: Date.now(),
      ...extra,
    };
    this.lastEvent = ev;
    this.recentEvents.push(ev);
  }

  private beginEventBatch(): void {
    this.recentEvents = [];
  }

  // ===================== Room & Seat Management =====================

  public findSeatByToken(token: string): number | null {
    const idx = this.players.findIndex((p) => p && !p.isBot && p.token === token);
    return idx >= 0 ? idx : null;
  }

  private sanitizeAvatar(raw?: string | null): string | null {
    if (!raw || typeof raw !== 'string') return null;
    if (raw.length > 160_000) return null;
    if (!/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(raw)) return null;
    return raw;
  }

  /** Optional external validator for dynamic server theme registry */
  public tileThemeValidator: ((id: string) => boolean) | null = null;

  private sanitizeTileTheme(raw?: string | null): TileThemeId {
    if (typeof raw !== 'string') return 'classic';
    const id = raw.trim();
    if (!id || !VALID_THEME_ID_REGEX.test(id)) return 'classic';
    if (BUILTIN_THEME_ID_SET.has(id)) return id;
    if (this.tileThemeValidator) {
      return this.tileThemeValidator(id) ? id : 'classic';
    }
    return id;
  }

  /** Reset any seated player currently using a deleted theme back to 'classic'. Returns true if changed. */
  public resetDeletedTileTheme(deletedThemeId: string): boolean {
    let changed = false;
    for (const p of this.players) {
      if (p && p.tileTheme === deletedThemeId) {
        p.tileTheme = 'classic';
        changed = true;
      }
    }
    return changed;
  }

  private sanitizeHexColor(raw?: string | null, fallback = '#16805f'): string {
    if (typeof raw === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.trim())) {
      return raw.trim().toLowerCase();
    }
    return fallback;
  }

  public joinHuman(
    token: string,
    rawName: string,
    rawAvatar?: string | null,
    rawTileTheme?: TileThemeId | null,
    rawBackColor?: string | null
  ): { ok: boolean; seat?: number; error?: string } {
    const safeRawName = typeof rawName === 'string' ? rawName : '';
    const name = safeRawName.trim().slice(0, 14) || '麻友';
    const validAvatar = this.sanitizeAvatar(rawAvatar);
    const tileTheme = this.sanitizeTileTheme(rawTileTheme);
    const customBackColor = this.sanitizeHexColor(rawBackColor);

    // Seamless reconnect by session token
    const existingSeat = this.findSeatByToken(token);
    if (existingSeat !== null) {
      const p = this.players[existingSeat]!;
      p.connected = true;
      p.disconnectedAt = null;
      if (this.phase === 'lobby' && safeRawName.trim()) {
        p.name = name;
      }
      if (rawAvatar !== undefined) {
        p.avatar = validAvatar;
      }
      if (rawTileTheme) p.tileTheme = tileTheme;
      if (rawBackColor) p.customBackColor = customBackColor;
      this.transferHostIfOfflinePastGrace();
      return { ok: true, seat: existingSeat };
    }

    if (this.phase !== 'lobby') {
      // A newcomer opening the room link after an abandoned settlement
      // should be able to revive the room into lobby and take a seat.
      if (!this.resetAbandonedSettlementToLobby()) {
        return { ok: false, error: '当前牌局已开始，无法新加入座位。' };
      }
    }

    let emptySeat = this.players.findIndex((p) => p === null);
    if (emptySeat === -1) {
      // Prevent permanent lobby deadlock if all seated humans are offline past grace and bots occupy the remaining seats
      const now = Date.now();
      const graceMs = this.config.offlineGraceSec * 1000;
      const seatedHumans = this.players.filter((p): p is SeatPlayer => Boolean(p && !p.isBot));
      const allHumansOfflinePastGrace =
        seatedHumans.length > 0 &&
        seatedHumans.every(
          (p) => !p.connected && p.disconnectedAt !== null && now - p.disconnectedAt >= graceMs
        );
      if (allHumansOfflinePastGrace) {
        const botSeat = this.players.findIndex((p) => p && p.isBot);
        if (botSeat !== -1) {
          this.players[botSeat] = null;
          emptySeat = botSeat;
        } else {
          // All 4 seats are offline humans past grace -> evict the longest-offline human so lobby never deadlocks
          let oldestSeat = -1;
          let oldestAt = Infinity;
          for (const h of seatedHumans) {
            const ts = h.disconnectedAt ?? 0;
            if (ts < oldestAt) {
              oldestAt = ts;
              oldestSeat = h.seat;
            }
          }
          if (oldestSeat !== -1) {
            this.players[oldestSeat] = null;
            emptySeat = oldestSeat;
          }
        }
      }
    }
    if (emptySeat === -1) {
      return { ok: false, error: '房间已满（4/4）。' };
    }

    const hasHost = this.players.some((p) => p && p.isHost);
    this.players[emptySeat] = {
      seat: emptySeat,
      token,
      name,
      avatar: validAvatar,
      tileTheme,
      customBackColor,
      isBot: false,
      isHost: !hasHost,
      connected: true,
      ready: true,
      autoPlay: false,
      score: 0,
      hand: [],
      drawnTileId: null,
      melds: [],
      flowers: [],
      discards: [],
      passedHu: false,
      disconnectedAt: null,
    };
    this.transferHostIfOfflinePastGrace();
    return { ok: true, seat: emptySeat };
  }

  /**
   * Allows a spectator to seamlessly take over an AI bot seat mid-match (or between rounds),
   * preserving the seat's hand, melds, flowers, discards, and score.
   */
  public takeOverBotSeat(
    token: string,
    rawName: string,
    preferredSeat?: number,
    rawAvatar?: string | null,
    rawTileTheme?: TileThemeId | null,
    rawBackColor?: string | null
  ): { ok: boolean; seat?: number; replacedBotName?: string; error?: string } {
    if (this.phase === 'lobby') {
      return { ok: false, error: '当前处于准备大厅，请直接点击入座。' };
    }

    // If this token already occupies a seat, reconnect instead of taking a second seat
    const existingSeat = this.findSeatByToken(token);
    if (existingSeat !== null) {
      const reconnected = this.joinHuman(token, rawName, rawAvatar, rawTileTheme, rawBackColor);
      return { ok: reconnected.ok, seat: reconnected.seat, error: reconnected.error };
    }

    let targetSeat = -1;
    if (preferredSeat !== undefined && preferredSeat !== null) {
      if (
        !Number.isInteger(preferredSeat) ||
        preferredSeat < 0 ||
        preferredSeat > 3 ||
        !this.players[preferredSeat]?.isBot
      ) {
        return { ok: false, error: '所选座位不是可顶替的 AI 机器人。' };
      }
      targetSeat = preferredSeat;
    } else {
      targetSeat = this.players.findIndex((p) => Boolean(p?.isBot));
    }

    if (targetSeat === -1) {
      return { ok: false, error: '当前牌桌没有可顶替的 AI 机器人座位。' };
    }

    const safeRawName = typeof rawName === 'string' ? rawName : '';
    const name = safeRawName.trim().slice(0, 14) || '麻友';
    const validAvatar = this.sanitizeAvatar(rawAvatar);
    const tileTheme = this.sanitizeTileTheme(rawTileTheme);
    const customBackColor = this.sanitizeHexColor(rawBackColor);

    const p = this.players[targetSeat]!;
    const replacedBotName = p.name;
    p.token = token;
    p.name = name;
    p.avatar = validAvatar;
    p.tileTheme = tileTheme;
    p.customBackColor = customBackColor;
    p.isBot = false;
    p.connected = true;
    p.disconnectedAt = null;
    p.autoPlay = false;

    // Give the human taking over a fresh timer if it's currently this seat's turn or pending claim
    if (this.phase === 'playing_turn' && this.currentTurnSeat === targetSeat) {
      this.refreshDeadline();
    } else if (
      this.phase === 'waiting_claims' &&
      this.pendingClaims?.eligible.has(targetSeat) &&
      !this.pendingClaims.responses.has(targetSeat)
    ) {
      this.refreshDeadline();
    }

    this.transferHostIfOfflinePastGrace();
    return { ok: true, seat: targetSeat, replacedBotName };
  }

  public updateTileStyle(
    token: string,
    tileTheme?: TileThemeId,
    customBackColor?: string
  ): { ok: boolean; error?: string } {
    const seat = this.findSeatByToken(token);
    if (seat === null) return { ok: false, error: '未找到你的座位。' };
    const p = this.players[seat]!;
    if (tileTheme !== undefined) p.tileTheme = this.sanitizeTileTheme(tileTheme);
    if (customBackColor !== undefined) {
      p.customBackColor = this.sanitizeHexColor(customBackColor, p.customBackColor);
    }
    return { ok: true };
  }

  public updateAvatar(token: string, rawAvatar: string | null): { ok: boolean; error?: string } {
    const seat = this.findSeatByToken(token);
    if (seat === null) return { ok: false, error: '未找到你的座位。' };
    if (rawAvatar === null || rawAvatar === '') {
      this.players[seat]!.avatar = null;
      return { ok: true };
    }
    const valid = this.sanitizeAvatar(rawAvatar);
    if (!valid) {
      return { ok: false, error: '头像格式不支持或文件过大（请上传 JPG/PNG/WebP 图片）。' };
    }
    this.players[seat]!.avatar = valid;
    return { ok: true };
  }

  public updateName(token: string, rawName: string): { ok: boolean; error?: string } {
    const seat = this.findSeatByToken(token);
    if (seat === null) return { ok: false, error: '未找到你的座位。' };
    const name = (typeof rawName === 'string' ? rawName : '').trim().slice(0, 14);
    if (!name) return { ok: false, error: '昵称不能为空。' };
    this.players[seat]!.name = name;
    return { ok: true };
  }

  public disconnectHuman(token: string): number | null {
    const seat = this.findSeatByToken(token);
    if (seat === null) return null;
    if (this.phase === 'lobby') {
      // In lobby (before match starts), leaving/closing the page immediately vacates the seat
      this.leaveSeatInLobby(token);
      return seat;
    }
    const p = this.players[seat]!;
    p.connected = false;
    p.disconnectedAt = Date.now();
    return seat;
  }

  public leaveSeatInLobby(token: string): boolean {
    if (this.phase !== 'lobby') return false;
    const seat = this.findSeatByToken(token);
    if (seat === null) return false;
    const wasHost = this.players[seat]!.isHost;
    this.players[seat] = null;
    if (wasHost) {
      const nextHuman =
        this.players.find((p) => p && !p.isBot && p.connected) ??
        this.players.find((p) => p && !p.isBot);
      if (nextHuman) nextHuman.isHost = true;
    }
    return true;
  }

  public addBot(requesterToken: string): { ok: boolean; seat?: number; error?: string } {
    if (this.phase !== 'lobby') return { ok: false, error: '只能在准备大厅添加机器人。' };
    if (!this.isHostToken(requesterToken)) return { ok: false, error: '只有房主可以添加机器人。' };

    const emptySeat = this.players.findIndex((p) => p === null);
    if (emptySeat === -1) return { ok: false, error: '座位已满。' };

    const usedNames = new Set(this.players.filter(Boolean).map((p) => p!.name));
    const botName = BOT_NAMES.find((n) => !usedNames.has(n)) ?? `国标AI-${emptySeat + 1}`;

    this.players[emptySeat] = {
      seat: emptySeat,
      token: `bot-${emptySeat}-${Date.now()}`,
      name: botName,
      avatar: null,
      tileTheme: 'classic',
      customBackColor: BOT_BACK_COLORS[emptySeat % BOT_BACK_COLORS.length],
      isBot: true,
      isHost: false,
      connected: true,
      ready: true,
      autoPlay: false,
      score: 0,
      hand: [],
      drawnTileId: null,
      melds: [],
      flowers: [],
      discards: [],
      passedHu: false,
      disconnectedAt: null,
    };
    return { ok: true, seat: emptySeat };
  }

  public removeBot(requesterToken: string, seat: number): { ok: boolean; error?: string } {
    if (this.phase !== 'lobby') return { ok: false, error: '只能在准备大厅移除机器人。' };
    if (!this.isHostToken(requesterToken)) return { ok: false, error: '只有房主可以移除机器人。' };
    if (!Number.isInteger(seat) || seat < 0 || seat >= 4) {
      return { ok: false, error: '无效的座位编号。' };
    }
    const p = this.players[seat];
    if (!p || !p.isBot) return { ok: false, error: '该座位不是机器人。' };
    this.players[seat] = null;
    return { ok: true };
  }

  public kickOfflinePlayerInLobby(
    requesterToken: string,
    seat: number
  ): { ok: boolean; kickedToken?: string; error?: string } {
    if (this.phase !== 'lobby') return { ok: false, error: '只能在准备大厅移除离线玩家。' };
    if (!this.isHostToken(requesterToken)) return { ok: false, error: '只有房主可以移除离线玩家。' };
    if (!Number.isInteger(seat) || seat < 0 || seat >= 4) {
      return { ok: false, error: '无效的座位编号。' };
    }
    const p = this.players[seat];
    if (!p || p.isBot || p.isHost) return { ok: false, error: '无法移除该座位玩家。' };
    if (p.connected) return { ok: false, error: '只能移除已离线玩家。' };
    const kickedToken = p.token;
    this.players[seat] = null;
    return { ok: true, kickedToken };
  }

  /** Transfer host to an online human player in any phase if the current host is offline. */
  public transferHostIfOffline(): boolean {
    const host = this.players.find((p) => p && !p.isBot && p.isHost);
    if (!host || host.connected) return false;
    const replacement = this.players.find((p) => p && !p.isBot && p.connected && p.seat !== host.seat);
    if (!replacement) return false;
    host.isHost = false;
    replacement.isHost = true;
    return true;
  }

  public transferHostIfOfflineInLobby(): boolean {
    if (this.phase !== 'lobby') return false;
    return this.transferHostIfOffline();
  }

  private transferHostIfOfflinePastGrace(): boolean {
    const host = this.players.find((p) => p && !p.isBot && p.isHost);
    if (!host || host.connected || host.disconnectedAt === null) return false;
    if (Date.now() - host.disconnectedAt < this.config.offlineGraceSec * 1000) return false;
    return this.transferHostIfOffline();
  }

  public updateConfig(
    requesterToken: string,
    patch: Partial<RoomConfig>
  ): { ok: boolean; error?: string } {
    if (this.phase !== 'lobby') return { ok: false, error: '开局后无法修改房间设置。' };
    if (!this.isHostToken(requesterToken)) return { ok: false, error: '只有房主可以修改房间设置。' };
    if (!patch || typeof patch !== 'object') return { ok: false, error: '无效的房间配置。' };

    const nextScoringMode =
      patch.scoringMode === 'mcr' || patch.scoringMode === 'simple'
        ? patch.scoringMode
        : this.config.scoringMode;
    const nextMatchLength =
      patch.matchLength === 'single' || patch.matchLength === 'round' || patch.matchLength === 'full'
        ? patch.matchLength
        : this.config.matchLength;
    const parseBoundedInt = (val: unknown, min: number, max: number, fallback: number): number => {
      if (val === undefined) return fallback;
      const n = Math.floor(Number(val));
      return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
    };
    const nextTurnTimeout = parseBoundedInt(patch.turnTimeoutSec, 0, 300, this.config.turnTimeoutSec);
    const nextClaimTimeout = parseBoundedInt(patch.claimTimeoutSec, 0, 120, this.config.claimTimeoutSec);
    const nextOfflineGrace = parseBoundedInt(patch.offlineGraceSec, 5, 180, this.config.offlineGraceSec);

    this.config = {
      enableFlowers:
        patch.enableFlowers !== undefined ? Boolean(patch.enableFlowers) : this.config.enableFlowers,
      scoringMode: nextScoringMode,
      matchLength: nextMatchLength,
      turnTimeoutSec: nextTurnTimeout,
      claimTimeoutSec: nextClaimTimeout,
      offlineGraceSec: nextOfflineGrace,
      enableRecommender:
        patch.enableRecommender !== undefined
          ? Boolean(patch.enableRecommender)
          : this.config.enableRecommender,
      enableAdvisorPrompt:
        patch.enableAdvisorPrompt !== undefined
          ? Boolean(patch.enableAdvisorPrompt)
          : this.config.enableAdvisorPrompt,
    };
    return { ok: true };
  }

  public toggleAutoPlay(seat: number, enabled?: boolean): boolean {
    if (this.phase === 'lobby') return false;
    const p = this.players[seat];
    if (!p || p.isBot) return false;
    p.autoPlay = enabled !== undefined ? enabled : !p.autoPlay;
    return true;
  }

  public isHostToken(token: string): boolean {
    const seat = this.findSeatByToken(token);
    return seat !== null && Boolean(this.players[seat]?.isHost);
  }

  // ===================== Match & Round Lifecycle =====================

  public startMatch(requesterToken: string, customWall?: TileInstance[]): { ok: boolean; error?: string } {
    if (this.phase !== 'lobby') return { ok: false, error: '牌局已经在进行中。' };
    if (!this.isHostToken(requesterToken)) return { ok: false, error: '只有房主可以开始游戏。' };

    if (this.players.some((p) => p === null)) {
      return { ok: false, error: '需要满 4 人才能开局（可添加 AI 机器人补位）。' };
    }

    for (const p of this.players) {
      if (p) {
        p.score = 0;
        p.autoPlay = false;
      }
    }
    this.roundNumber = 0;
    this.dealerSeat = 0;
    this.startRound(customWall);
    return { ok: true };
  }

  public startNextRound(requesterToken?: string, customWall?: TileInstance[]): { ok: boolean; error?: string } {
    if (this.phase !== 'round_end') return { ok: false, error: '当前不在盘末结算状态。' };
    if (requesterToken && !this.isHostToken(requesterToken)) {
      return { ok: false, error: '请等待房主开始下一盘。' };
    }
    if (this.roundNumber >= this.totalRounds) {
      this.phase = 'match_end';
      return { ok: true };
    }
    this.dealerSeat = (this.dealerSeat + 1) % 4;
    this.startRound(customWall);
    return { ok: true };
  }

  public returnToLobby(requesterToken: string): { ok: boolean; error?: string } {
    if (!this.isHostToken(requesterToken)) return { ok: false, error: '只有房主可以返回大厅。' };
    this.resetRoomToLobby();
    return { ok: true };
  }

  /**
   * Settlement (between rounds or final match_end) with no connected human left
   * (e.g. solo host + 3 bots left the settlement screen). Allow the room to fall
   * back to lobby so newcomers can take over instead of being stuck.
   */
  public resetAbandonedSettlementToLobby(): boolean {
    if (this.phase !== 'round_end' && this.phase !== 'match_end') return false;
    if (this.players.some((p) => p && !p.isBot && p.connected)) return false;
    this.resetRoomToLobby();
    return true;
  }

  private resetRoomToLobby(): void {
    this.phase = 'lobby';
    this.roundNumber = 0;
    this.dealerSeat = 0;
    this.currentTurnSeat = 0;
    this.wall = [];
    this.wallHeadDrawn = 0;
    this.wallTailDrawn = 0;
    this.isKongBloomTurn = false;
    this.roundSettlement = null;
    this.pendingClaims = null;
    this.lastDiscard = null;
    this.turnDeadline = null;
    this.lastEvent = null;
    this.recentEvents = [];
    let hostRemoved = false;
    for (let i = 0; i < this.players.length; i++) {
      const p = this.players[i];
      if (!p) continue;
      if (!p.isBot && !p.connected) {
        if (p.isHost) hostRemoved = true;
        this.players[i] = null;
        continue;
      }
      p.hand = [];
      p.melds = [];
      p.flowers = [];
      p.discards = [];
      p.drawnTileId = null;
      p.passedHu = false;
      p.autoPlay = false;
    }
    if (hostRemoved || !this.players.some((p) => p && !p.isBot && p.isHost)) {
      const nextHost = this.players.find((p) => p && !p.isBot && p.connected);
      if (nextHost) nextHost.isHost = true;
    }
  }

  private startRound(customWall?: TileInstance[]): void {
    this.beginEventBatch();
    this.roundNumber += 1;
    this.roundSettlement = null;
    this.pendingClaims = null;
    this.lastDiscard = null;
    this.isKongBloomTurn = false;

    const d1 = Math.floor(this.rng() * 6) + 1;
    const d2 = Math.floor(this.rng() * 6) + 1;
    this.dice = [d1, d2];

    const deck = customWall ? [...customWall] : shuffleDeck(createDeck(this.config.enableFlowers), this.rng);
    this.wall = deck;
    this.wallTotal = deck.length;
    this.wallHeadDrawn = 0;
    this.wallTailDrawn = 0;

    for (let s = 0; s < 4; s++) {
      const p = this.players[s]!;
      p.hand = [];
      p.melds = [];
      p.flowers = [];
      p.discards = [];
      p.drawnTileId = null;
      p.passedHu = false;
    }

    // Deal 13 tiles each, plus 14th to dealer
    for (let i = 0; i < 13; i++) {
      for (let offset = 0; offset < 4; offset++) {
        const s = (this.dealerSeat + offset) % 4;
        const tile = this.wall.shift();
        if (tile) {
          this.wallHeadDrawn++;
          this.players[s]!.hand.push(tile);
        }
      }
    }
    const dealerExtra = this.wall.shift();
    if (dealerExtra) {
      this.wallHeadDrawn++;
      this.players[this.dealerSeat]!.hand.push(dealerExtra);
      this.players[this.dealerSeat]!.drawnTileId = dealerExtra.id;
    }

    // Initial flower replacement (补花) starting from dealer
    if (this.config.enableFlowers) {
      for (let offset = 0; offset < 4; offset++) {
        const s = (this.dealerSeat + offset) % 4;
        this.replaceInitialFlowers(s);
      }
    }

    for (let s = 0; s < 4; s++) {
      const p = this.players[s]!;
      p.hand = sortTiles(p.hand);
      if (s === this.dealerSeat && p.hand.length > 0 && !p.hand.some((t) => t.id === p.drawnTileId)) {
        p.drawnTileId = p.hand[p.hand.length - 1].id;
      }
    }

    this.currentTurnSeat = this.dealerSeat;
    this.phase = 'playing_turn';
    // Add 3s buffer to first turn deadline so players can enjoy the dice + dealing animation
    this.refreshDeadline(3);
    this.emitEvent('round_start', this.dealerSeat, { dice: this.dice });
  }

  private replaceInitialFlowers(seat: number): void {
    const p = this.players[seat]!;
    let replaced = true;
    while (replaced) {
      replaced = false;
      for (let i = p.hand.length - 1; i >= 0; i--) {
        if (isFlowerTile(p.hand[i].kind)) {
          const [flower] = p.hand.splice(i, 1);
          p.flowers.push(flower);
          const rep = this.wall.pop();
          if (rep) {
            this.wallTailDrawn++;
            p.hand.push(rep);
            if (seat === this.dealerSeat) p.drawnTileId = rep.id;
          }
          replaced = true;
        }
      }
    }
  }

  private refreshDeadline(extraSec = 0): void {
    if (this.phase === 'playing_turn') {
      this.turnDeadline =
        this.config.turnTimeoutSec > 0
          ? Date.now() + (this.config.turnTimeoutSec + extraSec) * 1000
          : null;
    } else if (this.phase === 'waiting_claims') {
      this.turnDeadline =
        this.config.claimTimeoutSec > 0 ? Date.now() + this.config.claimTimeoutSec * 1000 : null;
    } else {
      this.turnDeadline = null;
    }
  }

  // ===================== Public Table Counting (for 和绝张) =====================

  /** Count how many copies of `kind` are ALREADY publicly visible on table (all discards + all open melds) */
  private countPubliclyRevealedCopies(kind: TileKind): number {
    let count = 0;
    for (const p of this.players) {
      if (!p) continue;
      for (const d of p.discards) {
        // Count discards that weren't picked up into a meld (to avoid double counting)
        if (!d.called && d.tile.kind === kind) count++;
      }
      for (const m of p.melds) {
        if (m.type === 'an_kong') continue;
        for (const k of m.tileKinds) {
          if (k === kind) count++;
        }
      }
    }
    return count;
  }

  // ===================== Action Availability Computation =====================

  private computeSelfTurnActions(seat: number): AvailableActions {
    const empty = this.emptyActions();
    if (this.phase !== 'playing_turn' || this.currentTurnSeat !== seat) return empty;
    const p = this.players[seat];
    if (!p) return empty;

    const handKinds = p.hand.map((t) => t.kind);
    const simpleMelds = toSimpleMelds(p.melds);

    // Check self-draw Hu (ONLY valid after drawing a tile; after Chi/Pong drawnTileId is null and player MUST discard)
    let canSelfHu = false;
    let selfHuResult: FanScoreResult | undefined;
    if (p.drawnTileId !== null && handKinds.length + simpleMelds.length * 3 === 14) {
      const drawnTile = p.hand.find((t) => t.id === p.drawnTileId);
      if (drawnTile) {
        const revealedBefore = this.countPubliclyRevealedCopies(drawnTile.kind);
        const res = scoreHand(handKinds, simpleMelds, {
          isSelfDraw: true,
          winTile: drawnTile.kind,
          prevalentWind: this.prevalentWind,
          seatWind: this.getSeatWind(seat),
          flowerCount: p.flowers.length,
          // Official MCR: winning on the very last tile of the wall counts 妙手回春 even when drawn via kong replacement (杠上开花 + 妙手回春)
          isLastTileDraw: this.wall.length === 0,
          isKongBloom: this.isKongBloomTurn,
          isLastTileOfKind: revealedBefore >= 3,
        });
        if (res.valid && res.meetsMinimum) {
          canSelfHu = true;
          selfHuResult = res;
        }
      }
    }

    // Check an_kong & add_kong (official MCR: ONLY after own draw, NOT immediately after Chi/Pong, and wall must have >= 1 tile)
    const selfKongs: KongOption[] = [];
    if (p.drawnTileId !== null && this.wall.length > 0) {
      const kindCounts = new Map<TileKind, number>();
      for (const k of handKinds) kindCounts.set(k, (kindCounts.get(k) ?? 0) + 1);

      for (const [k, cnt] of kindCounts.entries()) {
        if (cnt === 4) {
          selfKongs.push({ type: 'an_kong', tileKind: k });
        }
      }

      for (const m of p.melds) {
        if (m.type === 'pong') {
          const pongKind = m.tileKinds[0];
          if ((kindCounts.get(pongKind) ?? 0) >= 1) {
            selfKongs.push({ type: 'add_kong', tileKind: pongKind });
          }
        }
      }
    }

    return {
      ...empty,
      canDiscard: true,
      canSelfHu,
      selfHuResult,
      selfKongs,
    };
  }

  private computeClaimActionsForSeat(
    seat: number,
    tile: TileInstance,
    fromSeat: number,
    isRobbingKong: boolean
  ): AvailableActions {
    const empty = this.emptyActions();
    if (seat === fromSeat) return empty;
    const p = this.players[seat];
    if (!p) return empty;

    const handKinds = p.hand.map((t) => t.kind);
    const simpleMelds = toSimpleMelds(p.melds);

    // Check Hu (unless same-turn passedHu)
    let canClaimHu = false;
    let claimHuResult: FanScoreResult | undefined;
    if (!p.passedHu) {
      // For 和绝张: 3 copies already visible BEFORE this discard (this discard is the 4th; in discards list it's already pushed so subtract 1 unless robbing kong)
      const revealedNow = this.countPubliclyRevealedCopies(tile.kind);
      const revealedBefore = isRobbingKong ? revealedNow : Math.max(0, revealedNow - 1);

      const test14 = [...handKinds, tile.kind];
      const res = scoreHand(test14, simpleMelds, {
        isSelfDraw: false,
        winTile: tile.kind,
        prevalentWind: this.prevalentWind,
        seatWind: this.getSeatWind(seat),
        flowerCount: p.flowers.length,
        isLastTileDiscard: !isRobbingKong && this.wall.length === 0,
        isRobbingKong,
        isLastTileOfKind: !isRobbingKong && revealedBefore >= 3,
        concealedBeforeWin: handKinds,
      });
      if (res.valid && res.meetsMinimum) {
        canClaimHu = true;
        claimHuResult = res;
      }
    }

    if (isRobbingKong) {
      if (!canClaimHu) return empty;
      return {
        ...empty,
        canClaimHu: true,
        claimHuResult,
        canPass: true,
        claimTile: tile,
        claimFromSeat: fromSeat,
      };
    }

    let canClaimPong = false;
    let canClaimMingKong = false;
    const chiOptions: ChiOption[] = [];

    // Chi/Pong/Kong only allowed when wall still has tiles
    if (this.wall.length > 0) {
      const sameCount = handKinds.filter((k) => k === tile.kind).length;
      if (sameCount >= 2) canClaimPong = true;
      if (sameCount >= 3) canClaimMingKong = true;

      // Chi only allowed by next seat (下家)
      if ((fromSeat + 1) % 4 === seat && isSuitTile(tile.kind)) {
        const suit = getSuitIndex(tile.kind);
        const rank = getRank(tile.kind);
        const has = (r: number) =>
          r >= 1 && r <= 9 && handKinds.includes(suit * 9 + (r - 1));

        // (r-2, r-1, r)
        if (has(rank - 2) && has(rank - 1)) {
          const a = tile.kind - 2;
          const b = tile.kind - 1;
          chiOptions.push({ useKinds: [a, b], sequence: [a, b, tile.kind] });
        }
        // (r-1, r, r+1)
        if (has(rank - 1) && has(rank + 1)) {
          const a = tile.kind - 1;
          const c = tile.kind + 1;
          chiOptions.push({ useKinds: [a, c], sequence: [a, tile.kind, c] });
        }
        // (r, r+1, r+2)
        if (has(rank + 1) && has(rank + 2)) {
          const b = tile.kind + 1;
          const c = tile.kind + 2;
          chiOptions.push({ useKinds: [b, c], sequence: [tile.kind, b, c] });
        }
      }
    }

    const anyAction = canClaimHu || canClaimPong || canClaimMingKong || chiOptions.length > 0;
    if (!anyAction) return empty;

    return {
      ...empty,
      canClaimHu,
      claimHuResult,
      canClaimPong,
      canClaimMingKong,
      chiOptions,
      canPass: true,
      claimTile: tile,
      claimFromSeat: fromSeat,
    };
  }

  private emptyActions(): AvailableActions {
    return {
      canDiscard: false,
      canSelfHu: false,
      selfKongs: [],
      canClaimHu: false,
      canClaimPong: false,
      canClaimMingKong: false,
      chiOptions: [],
      canPass: false,
      claimTile: null,
      claimFromSeat: null,
    };
  }

  public getAvailableActions(seat: number): AvailableActions {
    if (this.phase === 'playing_turn' && this.currentTurnSeat === seat) {
      return this.computeSelfTurnActions(seat);
    }
    if (this.phase === 'waiting_claims' && this.pendingClaims) {
      if (this.pendingClaims.responses.has(seat)) return this.emptyActions();
      return this.pendingClaims.eligible.get(seat) ?? this.emptyActions();
    }
    return this.emptyActions();
  }

  // ===================== Gameplay Action Execution =====================

  public handleAction(seat: number, action: PlayerActionPayload): { ok: boolean; error?: string } {
    if (!action || typeof action !== 'object' || typeof action.type !== 'string') {
      return { ok: false, error: '无效的操作请求。' };
    }
    if (this.phase === 'playing_turn') {
      if (seat !== this.currentTurnSeat) {
        return { ok: false, error: '当前不是你的回合。' };
      }
      const prevEvents = this.recentEvents;
      this.beginEventBatch();
      const res = this.handleSelfTurnAction(seat, action);
      if (!res.ok) this.recentEvents = prevEvents;
      return res;
    }
    if (this.phase === 'waiting_claims') {
      const prevEvents = this.recentEvents;
      this.beginEventBatch();
      const res = this.handleClaimResponse(seat, action);
      if (!res.ok) this.recentEvents = prevEvents;
      return res;
    }
    return { ok: false, error: '当前阶段不可执行动作。' };
  }

  private handleSelfTurnAction(seat: number, action: PlayerActionPayload): { ok: boolean; error?: string } {
    const p = this.players[seat]!;
    const avail = this.computeSelfTurnActions(seat);

    if (action.type === 'hu') {
      if (!avail.canSelfHu || !avail.selfHuResult) {
        return { ok: false, error: '当前手牌不满足 8 番起和条件。' };
      }
      const drawn = p.hand.find((t) => t.id === p.drawnTileId) ?? p.hand[p.hand.length - 1];
      this.finishRoundWithWinners([
        {
          seat,
          winTile: drawn.kind,
          isSelfDraw: true,
          fromSeat: null,
          handTiles: sortTiles(p.hand),
          melds: p.melds,
          flowers: p.flowers,
          fanResult: avail.selfHuResult,
        },
      ]);
      return { ok: true };
    }

    if (action.type === 'an_kong') {
      const opt = avail.selfKongs.find((k) => k.type === 'an_kong' && k.tileKind === action.tileKind);
      if (!opt) return { ok: false, error: '无法执行该暗杠。' };

      const kongTiles = p.hand.filter((t) => t.kind === action.tileKind);
      p.hand = p.hand.filter((t) => t.kind !== action.tileKind);
      p.melds.push({
        type: 'an_kong',
        tiles: kongTiles,
        tileKinds: kongTiles.map((t) => t.kind),
      });
      p.drawnTileId = null;
      p.passedHu = false;
      this.emitEvent('an_kong', seat, { tileKind: action.tileKind, tiles: kongTiles.map((t) => t.kind) });
      this.drawForSeat(seat, true);
      return { ok: true };
    }

    if (action.type === 'add_kong') {
      const opt = avail.selfKongs.find((k) => k.type === 'add_kong' && k.tileKind === action.tileKind);
      if (!opt) return { ok: false, error: '无法执行该加杠。' };

      const tileIdx = p.hand.findIndex((t) => t.kind === action.tileKind);
      if (tileIdx < 0) return { ok: false, error: '手牌中缺少加杠牌。' };
      const [addedTile] = p.hand.splice(tileIdx, 1);
      p.drawnTileId = null;
      p.passedHu = false;

      // Upgrade pong -> add_kong
      const pongMeld = p.melds.find((m) => m.type === 'pong' && m.tileKinds[0] === action.tileKind)!;
      pongMeld.type = 'add_kong';
      pongMeld.tiles.push(addedTile);
      pongMeld.tileKinds.push(addedTile.kind);

      this.emitEvent('add_kong', seat, { tileKind: action.tileKind, tiles: [...pongMeld.tileKinds] });

      // Check Robbing Kong (抢杠和)
      const opened = this.openClaimWindow(addedTile, seat, true);
      if (!opened) {
        this.drawForSeat(seat, true);
      }
      return { ok: true };
    }

    if (action.type === 'discard') {
      const idx = p.hand.findIndex((t) => t.id === action.tileId);
      if (idx < 0) return { ok: false, error: '未找到要打出的牌。' };

      const [tile] = p.hand.splice(idx, 1);
      p.hand = sortTiles(p.hand);
      p.drawnTileId = null;
      p.discards.push({ tile, called: false });
      this.lastDiscard = { seat, tile };
      this.isKongBloomTurn = false;
      this.emitEvent('discard', seat, { tileKind: tile.kind });

      // Open claim window for other 3 seats
      const opened = this.openClaimWindow(tile, seat, false);
      if (!opened) {
        this.advanceToNextTurnDraw((seat + 1) % 4);
      }
      return { ok: true };
    }

    return { ok: false, error: '无效的回合内操作。' };
  }

  private openClaimWindow(tile: TileInstance, fromSeat: number, isRobbingKong: boolean): boolean {
    const eligible = new Map<number, AvailableActions>();
    for (let offset = 1; offset <= 3; offset++) {
      const s = (fromSeat + offset) % 4;
      const acts = this.computeClaimActionsForSeat(s, tile, fromSeat, isRobbingKong);
      if (acts.canPass) {
        eligible.set(s, acts);
      }
    }

    if (eligible.size === 0) {
      this.pendingClaims = null;
      return false;
    }

    this.pendingClaims = {
      tile,
      fromSeat,
      isRobbingKong,
      eligible,
      responses: new Map(),
    };
    this.phase = 'waiting_claims';
    this.refreshDeadline();
    return true;
  }

  private handleClaimResponse(seat: number, action: PlayerActionPayload): { ok: boolean; error?: string } {
    const win = this.pendingClaims;
    if (!win) return { ok: false, error: '当前没有可响应的牌。' };

    const avail = win.eligible.get(seat);
    if (!avail) return { ok: false, error: '你当前没有可执行的响应动作。' };
    if (win.responses.has(seat)) return { ok: false, error: '你已经提交过响应。' };

    // Validate action legality
    if (action.type === 'hu' && !avail.canClaimHu) return { ok: false, error: '无法胡牌。' };
    if (action.type === 'pong' && !avail.canClaimPong) return { ok: false, error: '无法碰牌。' };
    if (action.type === 'ming_kong' && !avail.canClaimMingKong) return { ok: false, error: '无法明杠。' };
    if (action.type === 'chi') {
      if (
        !Array.isArray(action.useKinds) ||
        action.useKinds.length !== 2 ||
        typeof action.useKinds[0] !== 'number' ||
        typeof action.useKinds[1] !== 'number'
      ) {
        return { ok: false, error: '无效的吃牌参数。' };
      }
      const match = avail.chiOptions.some(
        (c) =>
          (c.useKinds[0] === action.useKinds[0] && c.useKinds[1] === action.useKinds[1]) ||
          (c.useKinds[0] === action.useKinds[1] && c.useKinds[1] === action.useKinds[0])
      );
      if (!match) return { ok: false, error: '无效的吃牌组合。' };
    }
    if (!['hu', 'pong', 'ming_kong', 'chi', 'pass'].includes(action.type)) {
      return { ok: false, error: '响应阶段不支持该操作。' };
    }

    // Track same-turn pass-hu lock (同巡过胡限制)
    if (avail.canClaimHu && action.type !== 'hu') {
      this.players[seat]!.passedHu = true;
    }

    win.responses.set(seat, action);
    this.tryResolveClaims();
    return { ok: true };
  }

  private tryResolveClaims(): void {
    const win = this.pendingClaims;
    if (!win) return;

    // 1. Check all Hu-eligible seats first (highest priority, supports 一炮多响)
    const huEligibleSeats = [...win.eligible.entries()]
      .filter(([, a]) => a.canClaimHu)
      .map(([s]) => s);
    const allHuResponded = huEligibleSeats.every((s) => win.responses.has(s));
    if (!allHuResponded) return;

    const huWinners = huEligibleSeats.filter((s) => win.responses.get(s)?.type === 'hu');
    if (huWinners.length > 0) {
      // Order winners counter-clockwise starting from discarder
      huWinners.sort((a, b) => ((a - win.fromSeat + 4) % 4) - ((b - win.fromSeat + 4) % 4));

      // If robbing kong, remove the stolen tile from the add_kong meld
      if (win.isRobbingKong) {
        const kongPlayer = this.players[win.fromSeat]!;
        const meld = kongPlayer.melds.find(
          (m) => m.type === 'add_kong' && m.tileKinds[0] === win.tile.kind
        );
        if (meld) {
          meld.type = 'pong';
          meld.tiles = meld.tiles.filter((t) => t.id !== win.tile.id);
          meld.tileKinds = meld.tiles.map((t) => t.kind);
        }
      } else {
        this.markLastDiscardCalled(win.fromSeat, win.tile.id);
        this.lastDiscard = null;
      }

      const settlements: WinnerSettlement[] = huWinners.map((seat) => {
        const p = this.players[seat]!;
        const avail = win.eligible.get(seat)!;
        return {
          seat,
          winTile: win.tile.kind,
          isSelfDraw: false,
          fromSeat: win.fromSeat,
          handTiles: sortTiles([...p.hand, win.tile]),
          melds: p.melds,
          flowers: p.flowers,
          fanResult: avail.claimHuResult!,
        };
      });

      this.pendingClaims = null;
      this.finishRoundWithWinners(settlements);
      return;
    }

    // If robbing kong and everyone passed Hu -> complete the add_kong draw!
    if (win.isRobbingKong) {
      const kongSeat = win.fromSeat;
      this.pendingClaims = null;
      this.drawForSeat(kongSeat, true);
      return;
    }

    // 2. Check Pong / Ming Kong eligible seats (second priority)
    const pkSeats = [...win.eligible.entries()]
      .filter(([, a]) => a.canClaimPong || a.canClaimMingKong)
      .map(([s]) => s);
    const allPkResponded = pkSeats.every((s) => win.responses.has(s));
    if (!allPkResponded) return;

    const pkActor = pkSeats.find((s) => {
      const r = win.responses.get(s)?.type;
      return r === 'pong' || r === 'ming_kong';
    });

    if (pkActor !== undefined) {
      const act = win.responses.get(pkActor)!;
      this.pendingClaims = null;
      this.markLastDiscardCalled(win.fromSeat, win.tile.id);
      this.lastDiscard = null;
      const p = this.players[pkActor]!;
      p.passedHu = false;

      if (act.type === 'ming_kong') {
        const handMatches: TileInstance[] = [];
        for (let i = p.hand.length - 1; i >= 0 && handMatches.length < 3; i--) {
          if (p.hand[i].kind === win.tile.kind) {
            handMatches.push(...p.hand.splice(i, 1));
          }
        }
        const allTiles = [...handMatches, win.tile];
        p.melds.push({
          type: 'ming_kong',
          tiles: allTiles,
          tileKinds: allTiles.map((t) => t.kind),
          fromSeat: win.fromSeat,
          calledTile: win.tile.kind,
        });
        p.drawnTileId = null;
        this.emitEvent('ming_kong', pkActor, {
          fromSeat: win.fromSeat,
          tileKind: win.tile.kind,
          tiles: allTiles.map((t) => t.kind),
        });
        this.drawForSeat(pkActor, true);
      } else {
        // Pong
        const handMatches: TileInstance[] = [];
        for (let i = p.hand.length - 1; i >= 0 && handMatches.length < 2; i--) {
          if (p.hand[i].kind === win.tile.kind) {
            handMatches.push(...p.hand.splice(i, 1));
          }
        }
        const allTiles = [...handMatches, win.tile];
        p.melds.push({
          type: 'pong',
          tiles: allTiles,
          tileKinds: allTiles.map((t) => t.kind),
          fromSeat: win.fromSeat,
          calledTile: win.tile.kind,
        });
        p.hand = sortTiles(p.hand);
        p.drawnTileId = null;
        this.currentTurnSeat = pkActor;
        this.phase = 'playing_turn';
        this.isKongBloomTurn = false;
        this.refreshDeadline();
        this.emitEvent('pong', pkActor, {
          fromSeat: win.fromSeat,
          tileKind: win.tile.kind,
          tiles: allTiles.map((t) => t.kind),
        });
      }
      return;
    }

    // 3. Check Chi eligible seat (third priority)
    const chiSeats = [...win.eligible.entries()]
      .filter(([, a]) => a.chiOptions.length > 0)
      .map(([s]) => s);
    const allChiResponded = chiSeats.every((s) => win.responses.has(s));
    if (!allChiResponded) return;

    const chiActor = chiSeats.find((s) => win.responses.get(s)?.type === 'chi');
    if (chiActor !== undefined) {
      const act = win.responses.get(chiActor)!;
      if (act.type === 'chi') {
        this.pendingClaims = null;
        this.markLastDiscardCalled(win.fromSeat, win.tile.id);
        this.lastDiscard = null;
        const p = this.players[chiActor]!;
        p.passedHu = false;

        const usedTiles: TileInstance[] = [];
        for (const uk of act.useKinds) {
          const idx = p.hand.findIndex((t) => t.kind === uk);
          if (idx >= 0) usedTiles.push(...p.hand.splice(idx, 1));
        }
        const seqTiles = sortTiles([...usedTiles, win.tile]);
        p.melds.push({
          type: 'chi',
          tiles: seqTiles,
          tileKinds: seqTiles.map((t) => t.kind),
          fromSeat: win.fromSeat,
          calledTile: win.tile.kind,
        });
        p.hand = sortTiles(p.hand);
        p.drawnTileId = null;
        this.currentTurnSeat = chiActor;
        this.phase = 'playing_turn';
        this.isKongBloomTurn = false;
        this.refreshDeadline();
        this.emitEvent('chi', chiActor, {
          fromSeat: win.fromSeat,
          tileKind: win.tile.kind,
          tiles: seqTiles.map((t) => t.kind),
        });
        return;
      }
    }

    // 4. Everyone passed -> advance to next player's draw
    const nextSeat = (win.fromSeat + 1) % 4;
    this.pendingClaims = null;
    this.advanceToNextTurnDraw(nextSeat);
  }

  private markLastDiscardCalled(seat: number, tileId: number): void {
    const p = this.players[seat];
    if (!p) return;
    const entry = [...p.discards].reverse().find((d) => d.tile.id === tileId);
    if (entry) entry.called = true;
  }

  private advanceToNextTurnDraw(seat: number): void {
    if (this.wall.length === 0) {
      this.finishRoundAsDraw();
      return;
    }
    this.drawForSeat(seat, false);
  }

  private drawForSeat(seat: number, fromKong: boolean): void {
    const p = this.players[seat]!;
    this.currentTurnSeat = seat;
    p.passedHu = false;

    let isKongDraw = fromKong;
    let drawn: TileInstance | undefined = isKongDraw ? this.wall.pop() : this.wall.shift();
    if (!drawn) {
      this.finishRoundAsDraw();
      return;
    }
    if (isKongDraw) this.wallTailDrawn++;
    else this.wallHeadDrawn++;

    // Flower replacement loop (补花)
    while (this.config.enableFlowers && isFlowerTile(drawn.kind)) {
      p.flowers.push(drawn);
      this.emitEvent('flower', seat, { tileKind: drawn.kind });
      // Official MCR: 普通补花和牌不计杠上开花；但开杠补牌摸到花牌后再补牌和牌仍计杠上开花
      if (!fromKong) {
        isKongDraw = false;
      }
      drawn = this.wall.pop();
      if (!drawn) {
        this.finishRoundAsDraw();
        return;
      }
      this.wallTailDrawn++;
    }

    p.hand = sortTiles(p.hand);
    p.hand.push(drawn);
    p.drawnTileId = drawn.id;
    this.currentTurnSeat = seat;
    this.phase = 'playing_turn';
    this.isKongBloomTurn = isKongDraw;
    this.refreshDeadline();
    this.emitEvent('draw', seat, { tileKind: drawn.kind });
  }

  // ===================== Round Settlement =====================

  private finishRoundWithWinners(winners: WinnerSettlement[]): void {
    const deltas = calculateRoundPayments({
      mode: this.config.scoringMode,
      winners: winners.map((w) => ({
        seat: w.seat,
        totalFan: w.fanResult.totalFan,
        isSelfDraw: w.isSelfDraw,
        fromSeat: w.fromSeat,
      })),
    });

    for (let s = 0; s < 4; s++) {
      this.players[s]!.score += deltas[s];
    }

    this.roundSettlement = {
      roundNumber: this.roundNumber,
      prevalentWind: this.prevalentWind,
      dealerSeat: this.dealerSeat,
      isDraw: false,
      winners,
      scoreDeltas: deltas,
      totalScores: this.players.map((p) => p!.score),
      allHands: this.players.map((p) => ({
        seat: p!.seat,
        hand: sortTiles(p!.hand),
        melds: p!.melds,
        flowers: p!.flowers,
      })),
    };

    this.phase = this.roundNumber >= this.totalRounds ? 'match_end' : 'round_end';
    this.lastDiscard = null;
    this.turnDeadline = null;
    this.transferHostIfOffline();
    for (const w of winners) {
      this.emitEvent('hu', w.seat, {
        fromSeat: w.fromSeat ?? undefined,
        tileKind: w.winTile,
      });
    }
  }

  private finishRoundAsDraw(): void {
    this.roundSettlement = {
      roundNumber: this.roundNumber,
      prevalentWind: this.prevalentWind,
      dealerSeat: this.dealerSeat,
      isDraw: true,
      winners: [],
      scoreDeltas: [0, 0, 0, 0],
      totalScores: this.players.map((p) => p!.score),
      allHands: this.players.map((p) => ({
        seat: p!.seat,
        hand: sortTiles(p!.hand),
        melds: p!.melds,
        flowers: p!.flowers,
      })),
    };

    this.phase = this.roundNumber >= this.totalRounds ? 'match_end' : 'round_end';
    this.lastDiscard = null;
    this.turnDeadline = null;
    this.transferHostIfOffline();
    this.emitEvent('draw_game', this.currentTurnSeat);
  }

  // ===================== Timeout, AutoPlay & Bot Hooks =====================

  /**
   * Timeout default safe action:
   * - Claim phase: auto pass for all pending seats
   * - Turn phase: auto draw-discard (摸切)
   */
  public executeTimeout(): boolean {
    if (this.phase === 'playing_turn') {
      const p = this.players[this.currentTurnSeat];
      if (!p || p.hand.length === 0) return false;
      const target = p.hand.find((t) => t.id === p.drawnTileId) ?? p.hand[p.hand.length - 1];
      return this.handleAction(this.currentTurnSeat, { type: 'discard', tileId: target.id }).ok;
    }

    if (this.phase === 'waiting_claims' && this.pendingClaims) {
      const pendingSeats = [...this.pendingClaims.eligible.keys()].filter(
        (s) => !this.pendingClaims!.responses.has(s)
      );
      let acted = false;
      for (const s of pendingSeats) {
        if (this.phase !== 'waiting_claims') break;
        this.handleAction(s, { type: 'pass' });
        acted = true;
      }
      return acted;
    }

    return false;
  }

  /**
   * Hosting (托管) action for a human player with `autoPlay = true`:
   * Auto-hu if legal, otherwise auto-pass / auto draw-discard (摸切).
   */
  public executeAutoPlayForSeat(seat: number): boolean {
    const p = this.players[seat];
    if (!p || !p.autoPlay) return false;

    const avail = this.getAvailableActions(seat);
    if (this.phase === 'playing_turn' && this.currentTurnSeat === seat) {
      if (avail.canSelfHu) {
        return this.handleAction(seat, { type: 'hu' }).ok;
      }
      const target = p.hand.find((t) => t.id === p.drawnTileId) ?? p.hand[p.hand.length - 1];
      if (!target) return false;
      return this.handleAction(seat, { type: 'discard', tileId: target.id }).ok;
    }

    if (this.phase === 'waiting_claims' && avail.canPass) {
      if (avail.canClaimHu) {
        return this.handleAction(seat, { type: 'hu' }).ok;
      }
      return this.handleAction(seat, { type: 'pass' }).ok;
    }

    return false;
  }

  /** Executes a smart bot decision for a bot seat that currently needs to act. */
  public executeBotForSeat(seat: number): boolean {
    const p = this.players[seat];
    if (!p || !p.isBot) return false;

    const avail = this.getAvailableActions(seat);
    if (!avail.canDiscard && !avail.canPass) return false;

    const allPublicMelds: TileKind[][] = [];
    const allDiscards: TileKind[] = [];
    const opponentDiscards: TileKind[] = [];
    for (const pl of this.players) {
      if (!pl) continue;
      for (const m of pl.melds) {
        if (m.type !== 'an_kong' || pl.seat === seat) {
          allPublicMelds.push(m.tileKinds);
        }
      }
      for (const d of pl.discards) {
        // Avoid double-counting called discards already counted inside open melds
        if (!d.called) allDiscards.push(d.tile.kind);
        if (pl.seat !== seat) opponentDiscards.push(d.tile.kind);
      }
    }

    const botCtx = {
      seat,
      hand: p.hand,
      melds: p.melds,
      flowerCount: p.flowers.length,
      prevalentWind: this.prevalentWind,
      seatWind: this.getSeatWind(seat),
      wallRemaining: this.wall.length,
      allPublicMelds,
      allDiscards,
      opponentDiscards,
    };

    const action =
      this.phase === 'playing_turn'
        ? decideBotTurnAction(botCtx, avail)
        : decideBotClaimAction(botCtx, avail);

    return this.handleAction(seat, action).ok;
  }

  /** Returns seats that currently need automated action (bots or hosted players). */
  public getPendingAutomatedSeats(): Array<{ seat: number; kind: 'bot' | 'autoplay' }> {
    const res: Array<{ seat: number; kind: 'bot' | 'autoplay' }> = [];
    if (this.phase === 'playing_turn') {
      const p = this.players[this.currentTurnSeat];
      if (p?.isBot) res.push({ seat: p.seat, kind: 'bot' });
      else if (p?.autoPlay) res.push({ seat: p.seat, kind: 'autoplay' });
    } else if (this.phase === 'waiting_claims' && this.pendingClaims) {
      for (const seat of this.pendingClaims.eligible.keys()) {
        if (this.pendingClaims.responses.has(seat)) continue;
        const p = this.players[seat];
        if (p?.isBot) res.push({ seat, kind: 'bot' });
        else if (p?.autoPlay) res.push({ seat, kind: 'autoplay' });
      }
    }
    return res;
  }

  // ===================== View-Culled State Projection =====================

  /**
   * Produces a strictly view-culled GameStateView for a given seat (or spectator when seat === null).
   * Never exposes wall order or opponents' hidden hands / opponent an_kong kinds during play.
   */
  public getStateViewForSeat(viewerSeat: number | null): GameStateView {
    const revealAll = this.phase === 'round_end' || this.phase === 'match_end';

    const playerViews: (PlayerView | null)[] = this.players.map((p) => {
      if (!p) return null;
      const isSelf = viewerSeat !== null && p.seat === viewerSeat;

      const safeMelds: Meld[] = p.melds.map((m, meldIdx) => {
        if (m.type === 'an_kong' && !isSelf && !revealAll) {
          return {
            type: 'an_kong',
            tiles: m.tiles.map((_, idx) => ({
              id: -(p.seat * 1000 + meldIdx * 10 + idx + 1),
              kind: -1,
            })),
            tileKinds: [-1, -1, -1, -1],
          };
        }
        return m;
      });

      return {
        seat: p.seat,
        name: p.name,
        avatar: p.avatar,
        tileTheme: p.tileTheme,
        customBackColor: p.customBackColor,
        isBot: p.isBot,
        isHost: p.isHost,
        connected: p.connected,
        ready: p.ready,
        autoPlay: p.autoPlay,
        score: p.score,
        seatWind: this.getSeatWind(p.seat),
        handCount: p.hand.length,
        hand: isSelf || revealAll ? p.hand : undefined,
        drawnTileId: isSelf ? p.drawnTileId : null,
        melds: safeMelds,
        flowers: p.flowers,
        discards: p.discards,
      };
    });

    // Sanitize event payloads so opponent draw/an_kong tileKind is never leaked!
    const sanitizeEvent = (ev: LastActionEvent): LastActionEvent => {
      const copy: LastActionEvent = { ...ev };
      if (
        !revealAll &&
        (copy.type === 'draw' || copy.type === 'an_kong') &&
        copy.seat !== viewerSeat
      ) {
        copy.tileKind = undefined;
        copy.tiles = undefined;
      }
      return copy;
    };
    const safeEvent: LastActionEvent | null = this.lastEvent ? sanitizeEvent(this.lastEvent) : null;
    const safeRecentEvents: LastActionEvent[] = this.recentEvents.map(sanitizeEvent);

    return {
      phase: this.phase,
      config: { ...this.config },
      mySeat: viewerSeat,
      roundNumber: this.roundNumber,
      totalRounds: this.totalRounds,
      prevalentWind: this.prevalentWind,
      dealerSeat: this.dealerSeat,
      currentTurnSeat: this.currentTurnSeat,
      wallRemaining: this.wall.length,
      wallTotal: this.wallTotal,
      wallHeadDrawn: this.wallHeadDrawn,
      wallTailDrawn: this.wallTailDrawn,
      dice: [...this.dice],
      players: playerViews,
      lastDiscard: this.lastDiscard,
      availableActions:
        viewerSeat !== null ? this.getAvailableActions(viewerSeat) : this.emptyActions(),
      turnDeadline: this.turnDeadline,
      lastEvent: safeEvent,
      recentEvents: safeRecentEvents,
      roundSettlement: this.roundSettlement,
      serverAddresses: [...this.serverAddresses],
      gmMode: this.gmMode,
    };
  }
}
