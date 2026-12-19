import type { TileInstance, TileKind } from './tiles.js';

/** 0=东, 1=南, 2=西, 3=北 */
export type Wind = 0 | 1 | 2 | 3;

export const WIND_NAMES: readonly string[] = ['东', '南', '西', '北'];

export type ScoringMode = 'mcr' | 'simple';
export type MatchLength = 'single' | 'round' | 'full';
export type TileThemeId = 'classic' | 'pikachu' | 'doraemon' | 'peashooter' | 'kirby';

export interface RoomConfig {
  enableFlowers: boolean;
  scoringMode: ScoringMode;
  matchLength: MatchLength;
  /** 出牌倒计时秒数，0 表示不限时 */
  turnTimeoutSec: number;
  /** 吃/碰/杠/胡响应倒计时秒数，0 表示不限时 */
  claimTimeoutSec: number;
  /** 离线自动托管宽限秒数 */
  offlineGraceSec: number;
  /** 房主开关：是否允许玩家使用本地牌型推荐 */
  enableRecommender: boolean;
  /** 房主开关：是否允许玩家一键复制 AI 军师提示词 */
  enableAdvisorPrompt: boolean;
}

export const DEFAULT_ROOM_CONFIG: RoomConfig = {
  enableFlowers: true,
  scoringMode: 'mcr',
  matchLength: 'round',
  turnTimeoutSec: 30,
  claimTimeoutSec: 15,
  offlineGraceSec: 20,
  enableRecommender: true,
  enableAdvisorPrompt: true,
};

export type MeldType = 'chi' | 'pong' | 'ming_kong' | 'an_kong' | 'add_kong';

export interface Meld {
  type: MeldType;
  tiles: TileInstance[];
  tileKinds: TileKind[];
  /** From which seat the claimed tile came (undefined for an_kong) */
  fromSeat?: number;
  /** Which specific tile kind was called */
  calledTile?: TileKind;
}

export interface SimpleMeld {
  type: MeldType;
  tiles: TileKind[];
  concealed: boolean;
}

export interface WinContext {
  isSelfDraw: boolean;
  winTile: TileKind;
  prevalentWind: Wind;
  seatWind: Wind;
  flowerCount: number;
  isLastTileOfKind?: boolean;
  isLastTileDraw?: boolean;
  isLastTileDiscard?: boolean;
  isKongBloom?: boolean;
  isRobbingKong?: boolean;
  /** For accurate wait type detection (边张/嵌张/单钓将) */
  concealedBeforeWin?: TileKind[];
}

export interface MatchedFan {
  id: string;
  name: string;
  points: number;
  count: number;
}

export interface FanScoreResult {
  valid: boolean;
  /** Pattern fan (excluding flowers) */
  baseFan: number;
  /** Applied flower fan (1 per flower tile, only added when baseFan >= 8) */
  flowerFan: number;
  /** Total fan = baseFan + flowerFan (flowers do NOT count toward 8-fan minimum) */
  totalFan: number;
  /** Whether baseFan >= 8 (excluding flower tiles) */
  meetsMinimum: boolean;
  fans: MatchedFan[];
  handType: 'standard' | 'seven_pairs' | 'thirteen_orphans' | 'knitted_honors' | 'knitted_straight' | 'invalid';
}

export interface PlayerScoreDelta {
  seat: number;
  delta: number;
}

export interface WinnerSettlement {
  seat: number;
  winTile: TileKind;
  isSelfDraw: boolean;
  fromSeat: number | null;
  handTiles: TileInstance[];
  melds: Meld[];
  flowers: TileInstance[];
  fanResult: FanScoreResult;
}

export interface RoundSettlement {
  roundNumber: number;
  prevalentWind: Wind;
  dealerSeat: number;
  isDraw: boolean;
  winners: WinnerSettlement[];
  scoreDeltas: number[];
  totalScores: number[];
  allHands: Array<{
    seat: number;
    hand: TileInstance[];
    melds: Meld[];
    flowers: TileInstance[];
  }>;
}

export type GamePhase =
  | 'lobby'
  | 'playing_turn'
  | 'waiting_claims'
  | 'round_end'
  | 'match_end';

export interface DiscardEntry {
  tile: TileInstance;
  called: boolean;
}

export interface PlayerView {
  seat: number;
  name: string;
  /** Optional user-uploaded avatar data URL */
  avatar?: string | null;
  /** Player's personal tile style (only applies to this player's tiles) */
  tileTheme: TileThemeId;
  /** Player's personal back color when tileTheme === 'classic' */
  customBackColor: string;
  isBot: boolean;
  isHost: boolean;
  connected: boolean;
  ready: boolean;
  autoPlay: boolean;
  score: number;
  seatWind: Wind;
  handCount: number;
  /** Only populated for self or on round_end/match_end */
  hand?: TileInstance[];
  /** Newly drawn tile ID (for spacing gap in UI) */
  drawnTileId?: number | null;
  melds: Meld[];
  flowers: TileInstance[];
  discards: DiscardEntry[];
}

export interface ChiOption {
  /** The 2 concealed tile kinds to use with the discarded tile */
  useKinds: [TileKind, TileKind];
  /** The resulting 3-tile sequence */
  sequence: [TileKind, TileKind, TileKind];
}

export interface KongOption {
  type: 'an_kong' | 'add_kong' | 'ming_kong';
  tileKind: TileKind;
}

export interface AvailableActions {
  canDiscard: boolean;
  canSelfHu: boolean;
  selfHuResult?: FanScoreResult;
  selfKongs: KongOption[];
  canClaimHu: boolean;
  claimHuResult?: FanScoreResult;
  canClaimPong: boolean;
  canClaimMingKong: boolean;
  chiOptions: ChiOption[];
  canPass: boolean;
  /** Tile currently being claimed (during waiting_claims) */
  claimTile?: TileInstance | null;
  claimFromSeat?: number | null;
}

export interface LastActionEvent {
  seq: number;
  type:
    | 'round_start'
    | 'dice'
    | 'flower'
    | 'draw'
    | 'discard'
    | 'chi'
    | 'pong'
    | 'ming_kong'
    | 'an_kong'
    | 'add_kong'
    | 'hu'
    | 'draw_game';
  seat: number;
  fromSeat?: number;
  tileKind?: TileKind;
  tiles?: TileKind[];
  dice?: [number, number];
  timestamp: number;
}

export interface InviteGateView {
  enabled: boolean;
  /** Only populated for the seated host; omitted for guests/spectators */
  invitePath?: string;
  /** Epoch ms when the current invite link expires, or null if never expires */
  expiresAt?: number | null;
  /** Number of new devices that have activated the current invite link */
  activationsUsed?: number;
  /** Maximum device activations allowed (0 = unlimited) */
  maxActivations?: number;
}

export interface GameStateView {
  phase: GamePhase;
  config: RoomConfig;
  mySeat: number | null;
  roundNumber: number;
  totalRounds: number;
  prevalentWind: Wind;
  dealerSeat: number;
  currentTurnSeat: number;
  wallRemaining: number;
  wallTotal: number;
  /** Number of tiles drawn from the clockwise front of the wall (deal + normal draws) */
  wallHeadDrawn?: number;
  /** Number of tiles drawn from the counter-clockwise tail of the wall (flowers + kong replacements) */
  wallTailDrawn?: number;
  dice: [number, number];
  players: (PlayerView | null)[];
  lastDiscard: { seat: number; tile: TileInstance } | null;
  availableActions: AvailableActions;
  turnDeadline: number | null;
  lastEvent: LastActionEvent | null;
  /** All events emitted during the latest atomic transition (strictly view-culled) */
  recentEvents?: LastActionEvent[];
  roundSettlement: RoundSettlement | null;
  serverAddresses: string[];
  /** True when server was started with --gm / GM_MODE=true */
  gmMode?: boolean;
  /** Present when server invite-link gatekeeper is active */
  inviteGate?: InviteGateView;
}

export type PlayerActionPayload =
  | { type: 'discard'; tileId: number }
  | { type: 'hu' }
  | { type: 'pong' }
  | { type: 'ming_kong' }
  | { type: 'an_kong'; tileKind: TileKind }
  | { type: 'add_kong'; tileKind: TileKind }
  | { type: 'chi'; useKinds: [TileKind, TileKind] }
  | { type: 'pass' };
