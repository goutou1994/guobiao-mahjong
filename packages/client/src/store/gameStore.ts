import { create } from 'zustand';
import { io, type Socket } from 'socket.io-client';
import {
  type GameStateView,
  type PlayerActionPayload,
  type PlayerView,
  type RoomConfig,
  type RoundSettlement,
  type TileKind,
} from '@mahjong/shared';
import { soundEngine } from '../audio/soundEngine';
import { OfflineGameController } from '../offline/offlineController';
import type { TileThemeId } from '../three/themes/tileThemeTypes';
import { tileThemeManager } from '../three/themes/themeManager';
import {
  detectGrandWinFromWinner,
  type GrandWinPayload,
} from '../components/GrandWinCinema';

export type CameraPreset = 'standard' | 'overhead' | 'closeup';
export type TableTheme = 'emerald' | 'jade' | 'indigo';
export type AOQuality = 'high' | 'medium' | 'off';

export interface HandTileScreenPos {
  tileId: number;
  tileKind: TileKind;
  x: number;
  y: number;
}

export type CalloutActionType =
  | 'chi'
  | 'pong'
  | 'ming_kong'
  | 'an_kong'
  | 'add_kong'
  | 'flower'
  | 'hu'
  | 'draw_game';

export interface ActionBanner {
  id: number;
  actionType: CalloutActionType;
  text: string;
  subtext?: string;
  seat: number;
  avatar?: string | null;
  tileKind?: TileKind;
  tileTheme?: TileThemeId;
}

const STORAGE_TOKEN_KEY = 'mcr_mahjong_token';
const STORAGE_NAME_KEY = 'mcr_mahjong_name';
const STORAGE_OFFLINE_NAME_KEY = 'mcr_mahjong_offline_name';
const STORAGE_AVATAR_KEY = 'mcr_mahjong_avatar';
const STORAGE_THEME_KEY = 'mcr_mahjong_theme';
const STORAGE_TILE_THEME_KEY = 'mcr_mahjong_tile_theme';
const STORAGE_RECENT_THEMES_KEY = 'mcr_mahjong_recent_tile_themes';
const STORAGE_CUSTOM_BACK_KEY = 'mcr_mahjong_custom_back_color';

function loadRecentTileThemes(): TileThemeId[] {
  try {
    const raw = localStorage.getItem(STORAGE_RECENT_THEMES_KEY);
    if (!raw) return ['pikachu', 'doraemon', 'peashooter', 'kirby'];
    const arr = JSON.parse(raw);
    if (Array.isArray(arr)) {
      const cleaned = arr.filter((x): x is string => typeof x === 'string' && x !== 'classic');
      if (cleaned.length > 0) return cleaned.slice(0, 6);
    }
  } catch {
    // ignore
  }
  return ['pikachu', 'doraemon', 'peashooter', 'kirby'];
}

function saveRecentTileThemes(list: TileThemeId[]): void {
  try {
    localStorage.setItem(STORAGE_RECENT_THEMES_KEY, JSON.stringify(list.slice(0, 6)));
  } catch {
    // ignore
  }
}

function resolveSeatEffectiveTheme(
  seat: number,
  serverTheme: TileThemeId | undefined,
  mySeat: number | null,
  localTileTheme: TileThemeId
): TileThemeId {
  if (mySeat !== null && seat === mySeat && tileThemeManager.isLocalDraft(localTileTheme)) {
    return localTileTheme;
  }
  return serverTheme ?? 'classic';
}

function toOnlineThemeId(tileTheme: TileThemeId): TileThemeId {
  return tileThemeManager.isLocalDraft(tileTheme) ? 'classic' : tileTheme;
}
const STORAGE_AO_QUALITY_KEY = 'mcr_mahjong_ao_quality';

export const CLASSIC_BACK_PRESETS: readonly { name: string; hex: string }[] = [
  { name: '翡翠绿', hex: '#16805f' },
  { name: '碧海蓝', hex: '#1d6fa5' },
  { name: '宫廷红', hex: '#b91c1c' },
  { name: '琉璃紫', hex: '#6d28d9' },
  { name: '琥珀金', hex: '#b47418' },
  { name: '樱花粉', hex: '#d94688' },
  { name: '青瓷灰', hex: '#475569' },
  { name: '墨玉黑', hex: '#1f2937' },
];

function isCompactViewport(): boolean {
  if (typeof window === 'undefined') return false;
  return window.innerWidth < 1024 || window.innerHeight < 540;
}

function getInitialAOQuality(): AOQuality {
  try {
    const saved = localStorage.getItem(STORAGE_AO_QUALITY_KEY) as AOQuality | null;
    if (saved === 'high' || saved === 'medium' || saved === 'off') return saved;
  } catch {
    // ignore storage access errors
  }
  if (typeof window !== 'undefined') {
    const isCoarse =
      window.matchMedia?.('(pointer: coarse)').matches || 'ontouchstart' in window;
    if (isCoarse && Math.min(window.innerWidth, window.innerHeight) < 820) {
      return 'off';
    }
    const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4;
    if (cores <= 2) {
      return 'off';
    }
  }
  // Default to balanced 'medium' (cached half-res GTAO + contact shadows + shader ground AO) for broad device smoothness
  return 'medium';
}

function loadOrCreateToken(): string {
  try {
    let t = localStorage.getItem(STORAGE_TOKEN_KEY);
    if (!t) {
      t =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `p_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem(STORAGE_TOKEN_KEY, t);
    }
    return t;
  } catch {
    return `p_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  }
}

interface GameStoreState {
  socket: Socket | null;
  connected: boolean;
  offlineMode: boolean;
  token: string;
  playerName: string;
  playerAvatar: string | null;
  gameState: GameStateView | null;
  lastError: string | null;
  connectError: string | null;

  // Interactive UI state
  selectedTileId: number | null;
  hoveredTileKind: TileKind | null;
  handScreenPositions: HandTileScreenPos[];
  cameraPreset: CameraPreset;
  theme: TableTheme;
  tileTheme: TileThemeId;
  recentTileThemes: TileThemeId[];
  customBackColor: string;
  aoQuality: AOQuality;
  muted: boolean;
  volume: number;

  // Beginner helper panels / modals
  showLivePanel: boolean;
  showFanCatalog: boolean;
  showRecommender: boolean;
  showPromptModal: boolean;
  showGmModal: boolean;
  showThemeLibrary: boolean;
  themeLibraryTab: 'library' | 'create';

  // Notifications, visual callouts, Grand Win Cinema & GM previews
  toast: string | null;
  actionBanner: ActionBanner | null;
  grandWinCinema: GrandWinPayload | null;
  gmPreviewSettlement: RoundSettlement | null;
  gmPreviewPlayers: (PlayerView | null)[] | null;

  // Actions
  connect: () => void;
  startOfflineGame: (name?: string) => void;
  exitOfflineMode: () => void;
  updateOfflineName: (name: string) => void;
  setPlayerName: (name: string) => void;
  updatePlayerName: (name: string) => boolean;
  setPlayerAvatar: (avatar: string | null) => void;
  joinRoom: (name?: string) => void;
  takeOverBot: (seat?: number, name?: string) => void;
  leaveRoom: () => void;
  updateConfig: (patch: Partial<RoomConfig>) => void;
  addBot: () => void;
  removeBot: (seat: number) => void;
  kickOffline: (seat: number) => void;
  startGame: () => void;
  nextRound: () => void;
  returnLobby: () => void;
  rotateInvite: () => void;
  sendAction: (action: PlayerActionPayload) => void;
  toggleAutoPlay: (enabled?: boolean) => void;

  setSelectedTileId: (id: number | null) => void;
  setHoveredTileKind: (kind: TileKind | null) => void;
  setHandScreenPositions: (positions: HandTileScreenPos[]) => void;
  setCameraPreset: (preset: CameraPreset) => void;
  setTheme: (theme: TableTheme) => void;
  setTileTheme: (tileTheme: TileThemeId) => void;
  setCustomBackColor: (hex: string) => void;
  setAoQuality: (quality: AOQuality) => void;
  setMuted: (muted: boolean) => void;
  setVolume: (vol: number) => void;

  setShowLivePanel: (v: boolean) => void;
  setShowFanCatalog: (v: boolean) => void;
  setShowRecommender: (v: boolean) => void;
  setShowPromptModal: (v: boolean) => void;
  setShowGmModal: (v: boolean) => void;
  openThemeLibrary: (tab?: 'library' | 'create') => void;
  setShowThemeLibrary: (v: boolean) => void;
  refreshThemeCatalog: () => Promise<void>;
  setGrandWinCinema: (payload: GrandWinPayload | null) => void;
  openGmPreview: (
    cinema: GrandWinPayload | null,
    settlement: RoundSettlement | null,
    players?: (PlayerView | null)[] | null
  ) => void;
  closeGmPreview: () => void;
  triggerCalloutPreview: (payload: Omit<ActionBanner, 'id'>) => void;
  showToast: (msg: string) => void;
}

let toastTimer: ReturnType<typeof setTimeout> | null = null;
let bannerTimer: ReturnType<typeof setTimeout> | null = null;
let lastHandledSeq = 0;
let lastSoundDiscardId: number | null = null;
let offlineController: OfflineGameController | null = null;
let suppressEventsOnNextSync = false;

function clearBannerTimer(): void {
  if (bannerTimer) {
    clearTimeout(bannerTimer);
    bannerTimer = null;
  }
}

function applyIncomingGameState(
  state: GameStateView,
  set: (partial: Partial<GameStoreState>) => void,
  get: () => GameStoreState
): void {
  if (state.phase === 'lobby' || state.lastEvent?.type === 'round_start') {
    lastSoundDiscardId = null;
  }

  const batch =
    state.recentEvents && state.recentEvents.length > 0
      ? state.recentEvents
      : state.lastEvent
        ? [state.lastEvent]
        : [];

  if (suppressEventsOnNextSync) {
    // Hydrate cursors silently when returning from offline mode so historical events
    // never replay stale sounds, callout banners, or full-screen grand win animations.
    suppressEventsOnNextSync = false;
    lastHandledSeq =
      batch.length > 0 ? batch[batch.length - 1].seq : (state.lastEvent?.seq ?? 0);
    lastSoundDiscardId = state.lastDiscard?.tile.id ?? null;
  } else {
    // Reset sequence cursor when returning to a fresh lobby or if the server restarted with lower seq
    if (
      (state.phase === 'lobby' && !state.lastEvent && batch.length === 0) ||
      (batch.length > 0 && batch[batch.length - 1].seq < lastHandledSeq)
    ) {
      lastHandledSeq = 0;
    }
    // Process all newly emitted events in this transition (so an_kong / ming_kong / add_kong / flower / discard
    // are never swallowed when immediately followed by a draw event!)
    const newEvents = batch.filter((ev) => ev.seq > lastHandledSeq);
    if (newEvents.length > 0) {
      lastHandledSeq = newEvents[newEvents.length - 1].seq;

      let chosenBanner: Omit<ActionBanner, 'id'> | null = null;
      let chosenBannerPriority = -1;
      const bannerPriority = (t: CalloutActionType): number => {
        if (t === 'hu' || t === 'draw_game') return 5;
        if (t === 'an_kong' || t === 'ming_kong' || t === 'add_kong') return 4;
        if (t === 'pong' || t === 'chi') return 3;
        return 2; // flower
      };
      const setBanner = (payload: Omit<ActionBanner, 'id'>) => {
        const prio = bannerPriority(payload.actionType);
        if (prio >= chosenBannerPriority) {
          chosenBanner = payload;
          chosenBannerPriority = prio;
        }
      };

      let playedDiscardSound = false;
      let triggeredGrandWin = false;

      for (const ev of newEvents) {
        const actor = state.players[ev.seat];
        const actorName = actor?.name ?? '';
        const effectiveActorTheme = resolveSeatEffectiveTheme(
          ev.seat,
          actor?.tileTheme,
          state.mySeat,
          get().tileTheme
        );
        const baseMeta = {
          seat: ev.seat,
          avatar: actor?.avatar ?? null,
          tileKind: ev.tileKind,
          tileTheme: effectiveActorTheme,
        };

        if (ev.type === 'round_start') {
          soundEngine.playDice();
        } else if (ev.type === 'draw') {
          if (ev.seat === state.mySeat) soundEngine.playDraw();
        } else if (ev.type === 'discard') {
          soundEngine.playDiscard(effectiveActorTheme);
          playedDiscardSound = true;
          if (state.lastDiscard) lastSoundDiscardId = state.lastDiscard.tile.id;
        } else if (ev.type === 'flower') {
          soundEngine.playFlower();
          setBanner({ actionType: 'flower', text: '补花', subtext: actorName, ...baseMeta });
        } else if (ev.type === 'chi') {
          soundEngine.playMeld();
          setBanner({ actionType: 'chi', text: '吃', subtext: actorName, ...baseMeta });
        } else if (ev.type === 'pong') {
          soundEngine.playMeld();
          setBanner({ actionType: 'pong', text: '碰', subtext: actorName, ...baseMeta });
        } else if (ev.type === 'ming_kong' || ev.type === 'an_kong' || ev.type === 'add_kong') {
          soundEngine.playMeld();
          const label = ev.type === 'an_kong' ? '暗杠' : ev.type === 'add_kong' ? '加杠' : '明杠';
          setBanner({ actionType: ev.type, text: label, subtext: actorName, ...baseMeta });
        } else if (ev.type === 'hu') {
          if (!triggeredGrandWin && chosenBannerPriority < 5) {
            const winners = state.roundSettlement?.winners ?? [];
            const topWinner =
              winners.length > 0
                ? [...winners].sort((a, b) => b.fanResult.totalFan - a.fanResult.totalFan)[0]
                : undefined;
            const winnerPlayer = topWinner ? state.players[topWinner.seat] : null;
            const grandPayload =
              topWinner && winnerPlayer
                ? detectGrandWinFromWinner(
                    topWinner,
                    winnerPlayer.name,
                    winnerPlayer.avatar,
                    winnerPlayer.tileTheme
                  )
                : null;
            if (grandPayload) {
              set({ grandWinCinema: grandPayload });
              triggeredGrandWin = true;
            } else {
              soundEngine.playHu();
              const isMultiHu = winners.length > 1;
              const multiNames = isMultiHu
                ? winners.map((w) => state.players[w.seat]?.name ?? `座位${w.seat + 1}`).join(' / ')
                : actorName;
              setBanner({
                actionType: 'hu',
                text: isMultiHu ? '一炮多响' : '和牌',
                subtext: multiNames,
                ...baseMeta,
              });
            }
          }
        } else if (ev.type === 'draw_game') {
          setBanner({
            actionType: 'draw_game',
            text: '荒庄流局',
            subtext: '牌墙已摸空',
            seat: ev.seat,
          });
        }
      }

      if (!triggeredGrandWin && chosenBanner) {
        triggerBanner(set, chosenBanner);
      }

      if (!playedDiscardSound && state.lastDiscard && state.lastDiscard.tile.id !== lastSoundDiscardId) {
        const hadPrevState = get().gameState !== null && get().gameState?.phase !== 'lobby';
        lastSoundDiscardId = state.lastDiscard.tile.id;
        if (hadPrevState) {
          const discarderTheme = resolveSeatEffectiveTheme(
            state.lastDiscard.seat,
            state.players[state.lastDiscard.seat]?.tileTheme,
            state.mySeat,
            get().tileTheme
          );
          soundEngine.playDiscard(discarderTheme);
        }
      }
    }
  }

  // Ensure any seated players' themes are lazily loaded in the background
  for (const p of state.players) {
    if (p?.tileTheme && p.tileTheme !== 'classic') {
      void tileThemeManager.ensureThemeLoaded(p.tileTheme);
    }
  }

  // Clear selected tile if no longer in hand
  const me = state.mySeat !== null ? state.players[state.mySeat] : null;
  const prevSel = get().selectedTileId;
  const stillHasSel = prevSel !== null && me?.hand?.some((t) => t.id === prevSel);

  if (state.phase === 'lobby') {
    clearBannerTimer();
  }

  set({
    gameState: state,
    selectedTileId: stillHasSel ? prevSel : null,
    ...(state.phase === 'lobby'
      ? {
          grandWinCinema: null,
          actionBanner: null,
          showRecommender: false,
          showPromptModal: false,
        }
      : {}),
  });
}

export const useGameStore = create<GameStoreState>((set, get) => ({
  socket: null,
  connected: false,
  offlineMode: false,
  token: loadOrCreateToken(),
  playerName: localStorage.getItem(STORAGE_NAME_KEY) || '',
  playerAvatar: localStorage.getItem(STORAGE_AVATAR_KEY) || null,
  gameState: null,
  lastError: null,
  connectError: null,

  selectedTileId: null,
  hoveredTileKind: null,
  handScreenPositions: [],
  cameraPreset: 'standard',
  theme: (localStorage.getItem(STORAGE_THEME_KEY) as TableTheme) || 'emerald',
  tileTheme: (localStorage.getItem(STORAGE_TILE_THEME_KEY) as TileThemeId) || 'classic',
  recentTileThemes: loadRecentTileThemes(),
  customBackColor: localStorage.getItem(STORAGE_CUSTOM_BACK_KEY) || '#16805f',
  aoQuality: getInitialAOQuality(),
  muted: false,
  volume: 0.65,

  showLivePanel: !isCompactViewport(),
  showFanCatalog: false,
  showRecommender: false,
  showPromptModal: false,
  showGmModal: false,
  showThemeLibrary: false,
  themeLibraryTab: 'library',

  toast: null,
  actionBanner: null,
  grandWinCinema: null,
  gmPreviewSettlement: null,
  gmPreviewPlayers: null,

  connect: () => {
    void tileThemeManager.initLocalCache().then(() => {
      const cur = get().tileTheme;
      if (cur && cur !== 'classic') {
        void tileThemeManager.ensureThemeLoaded(cur);
      }
    });

    const existing = get().socket;
    if (existing) {
      if (!existing.connected) existing.connect();
      return;
    }

    // Use polling-first (Socket.IO default) + withCredentials so macOS/iOS Safari reliably sends
    // HttpOnly invite-gate cookies on the initial handshake over HTTP/HTTPS, then upgrades to WebSocket.
    const socket = io({
      transports: ['polling', 'websocket'],
      withCredentials: true,
      reconnection: true,
      reconnectionDelay: 800,
    });

    socket.on('connect', () => {
      if (get().offlineMode) return;
      set({ connected: true, lastError: null, connectError: null });
      const { token, playerName, playerAvatar, tileTheme, customBackColor } = get();
      // Refresh server theme catalog & ensure saved theme exists
      void tileThemeManager.refreshServerCatalog(token).then((catalog) => {
        const current = get().tileTheme;
        if (current !== 'classic' && !catalog.some((t) => t.id === current)) {
          get().setTileTheme('classic');
        } else if (current !== 'classic') {
          void tileThemeManager.ensureThemeLoaded(current);
        }
      });
      // Auto-rejoin if user had previously saved a name / active session
      if (playerName) {
        socket.emit('room:join', {
          token,
          name: playerName,
          avatar: playerAvatar,
          tileTheme: toOnlineThemeId(tileTheme),
          customBackColor,
        });
      }
    });

    socket.on('themes:updated', (ev?: { action?: string; themeId?: string }) => {
      if (get().offlineMode) return;
      void tileThemeManager.refreshServerCatalog(get().token).then(() => {
        if (ev?.action === 'deleted' && ev.themeId && get().tileTheme === ev.themeId) {
          get().setTileTheme('classic');
          get().showToast('你当前使用的自定义主题已被移除，已自动切回经典原版。');
        }
      });
    });

    socket.on('disconnect', () => {
      if (get().offlineMode) return;
      set({ connected: false });
    });

    socket.on('connect_error', (err: Error & { description?: unknown }) => {
      set({ connected: false });
      if (get().offlineMode) return;
      const msg = String(err?.message ?? '');
      const desc = String(err?.description ?? '');
      const isAuthErr =
        msg === 'Unauthorized' ||
        msg.includes('403') ||
        desc.includes('403') ||
        msg.includes('Forbidden');
      if (isAuthErr) {
        const friendly = '通行凭证已失效或服务器已重启，请重新打开房主分享的最新邀请链接。';
        set({ connectError: friendly });
        get().showToast(friendly);
      } else {
        set({ connectError: msg ? `正在重连服务器（${msg}）...` : '正在重连服务器...' });
      }
    });

    socket.on('room:error', (msg: string) => {
      if (get().offlineMode) return;
      set({ lastError: msg });
      get().showToast(msg);
    });

    socket.on('game:state', (state: GameStateView) => {
      if (get().offlineMode) return;
      applyIncomingGameState(state, set, get);
    });

    set({ socket });
  },

  startOfflineGame: (nameArg) => {
    const { token, playerName, playerAvatar, tileTheme, customBackColor, gameState, socket } = get();
    // Do not persist fallback/offline name into online STORAGE_NAME_KEY/playerName, so returning to
    // online mode will not falsely auto-join a seat for unseated/spectator users.
    const savedOfflineName = localStorage.getItem(STORAGE_OFFLINE_NAME_KEY) || '';
    const finalName = (nameArg ?? '').trim() || savedOfflineName.trim() || playerName.trim() || '玩家';

    if (offlineController) {
      offlineController.dispose();
      offlineController = null;
    }

    // Unconditionally disconnect socket to cancel any active Socket.IO background reconnect loop
    if (socket) {
      socket.disconnect();
    }

    clearBannerTimer();
    suppressEventsOnNextSync = false;
    lastHandledSeq = 0;
    lastSoundDiscardId = null;

    const inheritedConfig = gameState?.config
      ? {
          enableFlowers: gameState.config.enableFlowers,
          scoringMode: gameState.config.scoringMode,
          matchLength: gameState.config.matchLength,
        }
      : undefined;

    set({
      offlineMode: true,
      connected: false,
      lastError: null,
      connectError: null,
      selectedTileId: null,
      hoveredTileKind: null,
      handScreenPositions: [],
      grandWinCinema: null,
      gmPreviewSettlement: null,
      gmPreviewPlayers: null,
      actionBanner: null,
      showRecommender: false,
      showPromptModal: false,
      showGmModal: false,
    });

    offlineController = new OfflineGameController({
      token,
      name: finalName,
      avatar: playerAvatar,
      tileTheme,
      customBackColor,
      config: inheritedConfig,
      onState: (view) => applyIncomingGameState(view, set, get),
      onError: (msg) => {
        set({ lastError: msg });
        get().showToast(msg);
      },
    });
    offlineController.enterLobby();
    get().showToast('已进入离线单机大厅（已补齐 3 位 AI · 出牌不限时）');
  },

  exitOfflineMode: () => {
    if (offlineController) {
      offlineController.dispose();
      offlineController = null;
    }
    clearBannerTimer();
    suppressEventsOnNextSync = true;
    lastHandledSeq = 0;
    lastSoundDiscardId = null;
    set({
      offlineMode: false,
      gameState: null,
      selectedTileId: null,
      hoveredTileKind: null,
      handScreenPositions: [],
      grandWinCinema: null,
      gmPreviewSettlement: null,
      gmPreviewPlayers: null,
      actionBanner: null,
      showRecommender: false,
      showPromptModal: false,
      showGmModal: false,
      lastError: null,
      connectError: null,
    });
    const sock = get().socket;
    if (sock) {
      if (!sock.connected) sock.connect();
    } else {
      get().connect();
    }
  },

  updateOfflineName: (nameArg) => {
    const { offlineMode, playerAvatar, tileTheme, customBackColor } = get();
    if (!offlineMode || !offlineController) return;
    const finalName = nameArg.trim().slice(0, 14) || '玩家';
    localStorage.setItem(STORAGE_OFFLINE_NAME_KEY, finalName);
    offlineController.updateProfile(finalName, playerAvatar, tileTheme, customBackColor);
  },

  setPlayerName: (name) => {
    localStorage.setItem(STORAGE_NAME_KEY, name);
    set({ playerName: name });
  },

  updatePlayerName: (nameArg) => {
    const finalName = (typeof nameArg === 'string' ? nameArg : '').trim().slice(0, 14);
    if (!finalName) return false;
    const { offlineMode, socket, gameState } = get();
    if (offlineMode) {
      get().updateOfflineName(finalName);
      return true;
    }
    localStorage.setItem(STORAGE_NAME_KEY, finalName);
    set({ playerName: finalName });
    if (socket && gameState?.mySeat !== null && gameState?.mySeat !== undefined) {
      socket.emit('room:update_name', { name: finalName });
    }
    return true;
  },

  setPlayerAvatar: (avatar) => {
    if (avatar) localStorage.setItem(STORAGE_AVATAR_KEY, avatar);
    else localStorage.removeItem(STORAGE_AVATAR_KEY);
    set({ playerAvatar: avatar });
    const { offlineMode, socket, gameState } = get();
    if (offlineMode && offlineController) {
      offlineController.updateAvatar(avatar);
      return;
    }
    if (socket && gameState?.mySeat !== null && gameState?.mySeat !== undefined) {
      socket.emit('room:update_avatar', { avatar });
    }
  },

  joinRoom: (nameArg) => {
    const { offlineMode, socket, token, playerName, playerAvatar, tileTheme, customBackColor } = get();
    if (offlineMode) {
      get().updateOfflineName(nameArg ?? '');
      return;
    }
    const finalName = (nameArg ?? playerName).trim() || '麻友';
    localStorage.setItem(STORAGE_NAME_KEY, finalName);
    set({ playerName: finalName });
    socket?.emit('room:join', {
      token,
      name: finalName,
      avatar: playerAvatar,
      tileTheme: toOnlineThemeId(tileTheme),
      customBackColor,
    });
  },

  takeOverBot: (seat, nameArg) => {
    const { offlineMode, socket, token, playerName, playerAvatar, tileTheme, customBackColor } = get();
    if (offlineMode) return;
    const finalName = (nameArg ?? playerName).trim() || '麻友';
    localStorage.setItem(STORAGE_NAME_KEY, finalName);
    set({ playerName: finalName });
    socket?.emit('room:takeover_bot', {
      token,
      name: finalName,
      seat,
      avatar: playerAvatar,
      tileTheme: toOnlineThemeId(tileTheme),
      customBackColor,
    });
  },

  leaveRoom: () => {
    if (get().offlineMode) return;
    get().socket?.emit('room:leave');
  },

  updateConfig: (patch) => {
    if (get().offlineMode && offlineController) {
      offlineController.updateConfig(patch);
      return;
    }
    get().socket?.emit('room:update_config', patch);
  },

  addBot: () => {
    if (get().offlineMode) return;
    get().socket?.emit('room:add_bot');
  },

  removeBot: (seat) => {
    if (get().offlineMode) return;
    get().socket?.emit('room:remove_bot', { seat });
  },

  kickOffline: (seat) => {
    if (get().offlineMode) return;
    get().socket?.emit('room:kick_offline', { seat });
  },

  startGame: () => {
    if (get().offlineMode && offlineController) {
      offlineController.startGame();
      return;
    }
    get().socket?.emit('room:start_game');
  },

  nextRound: () => {
    if (get().offlineMode && offlineController) {
      offlineController.nextRound();
      return;
    }
    get().socket?.emit('room:next_round');
  },

  returnLobby: () => {
    if (get().offlineMode && offlineController) {
      offlineController.returnLobby();
      return;
    }
    get().socket?.emit('room:return_lobby');
  },

  rotateInvite: () => {
    if (get().offlineMode) return;
    get().socket?.emit('room:rotate_invite');
    get().showToast('已生成新的邀请链接，旧链接对新访客已失效！');
  },

  sendAction: (action) => {
    if (get().offlineMode && offlineController) {
      offlineController.sendAction(action);
      if (action.type === 'discard') {
        set({ selectedTileId: null });
      }
      return;
    }
    get().socket?.emit('game:action', action);
    if (action.type === 'discard') {
      set({ selectedTileId: null });
    }
  },

  toggleAutoPlay: (enabled) => {
    if (get().offlineMode && offlineController) {
      offlineController.toggleAutoPlay(enabled);
      return;
    }
    get().socket?.emit('game:toggle_autoplay', enabled !== undefined ? { enabled } : {});
  },

  setSelectedTileId: (id) => {
    if (id !== null) soundEngine.playSelect();
    set({ selectedTileId: id });
  },

  setHoveredTileKind: (kind) => set({ hoveredTileKind: kind }),
  setHandScreenPositions: (positions) => set({ handScreenPositions: positions }),
  setCameraPreset: (cameraPreset) => set({ cameraPreset }),
  setTheme: (theme) => {
    localStorage.setItem(STORAGE_THEME_KEY, theme);
    set({ theme });
  },

  setTileTheme: (tileTheme) => {
    localStorage.setItem(STORAGE_TILE_THEME_KEY, tileTheme);
    let nextRecent = get().recentTileThemes;
    if (tileTheme !== 'classic') {
      const catalogIds = new Set(tileThemeManager.getCatalog().map((t) => t.id));
      const visibleRecent = nextRecent
        .filter((id) => id !== 'classic' && (catalogIds.size === 0 || catalogIds.has(id)))
        .slice(0, 4);
      // Only update recent order when selecting a theme outside the currently visible 4 quick slots,
      // so clicking among the quick-bar options never shuffles button positions under the cursor.
      if (!visibleRecent.includes(tileTheme)) {
        nextRecent = [tileTheme, ...nextRecent.filter((id) => id !== tileTheme)].slice(0, 6);
        saveRecentTileThemes(nextRecent);
      }
      void tileThemeManager.ensureThemeLoaded(tileTheme);
    }
    set({ tileTheme, recentTileThemes: nextRecent });
    const { offlineMode, socket, gameState, customBackColor } = get();
    if (offlineMode && offlineController) {
      offlineController.updateTileStyle(tileTheme, customBackColor);
      return;
    }
    if (socket && gameState?.mySeat !== null && gameState?.mySeat !== undefined) {
      socket.emit('room:update_tile_style', {
        tileTheme: toOnlineThemeId(tileTheme),
        customBackColor,
      });
    }
  },

  setCustomBackColor: (hex) => {
    localStorage.setItem(STORAGE_CUSTOM_BACK_KEY, hex);
    set({ customBackColor: hex });
    const { offlineMode, socket, gameState, tileTheme } = get();
    if (offlineMode && offlineController) {
      offlineController.updateTileStyle(tileTheme, hex);
      return;
    }
    if (socket && gameState?.mySeat !== null && gameState?.mySeat !== undefined) {
      socket.emit('room:update_tile_style', {
        tileTheme: toOnlineThemeId(tileTheme),
        customBackColor: hex,
      });
    }
  },

  setAoQuality: (aoQuality) => {
    localStorage.setItem(STORAGE_AO_QUALITY_KEY, aoQuality);
    set({ aoQuality });
  },

  setMuted: (muted) => {
    soundEngine.muted = muted;
    set({ muted });
  },

  setVolume: (volume) => {
    soundEngine.volume = volume;
    set({ volume });
  },

  setShowLivePanel: (showLivePanel) => set({ showLivePanel }),
  setShowFanCatalog: (showFanCatalog) => set({ showFanCatalog }),
  setShowRecommender: (showRecommender) => set({ showRecommender }),
  setShowPromptModal: (showPromptModal) => set({ showPromptModal }),
  setShowGmModal: (showGmModal) => set({ showGmModal }),
  openThemeLibrary: (tab = 'library') => {
    set({ showThemeLibrary: true, themeLibraryTab: tab });
    if (!get().offlineMode) {
      void tileThemeManager.refreshServerCatalog(get().token);
    } else {
      void tileThemeManager.initLocalCache();
    }
  },
  setShowThemeLibrary: (showThemeLibrary) => set({ showThemeLibrary }),
  refreshThemeCatalog: async () => {
    if (get().offlineMode) {
      await tileThemeManager.initLocalCache();
    } else {
      await tileThemeManager.refreshServerCatalog(get().token);
    }
  },
  setGrandWinCinema: (grandWinCinema) => set({ grandWinCinema }),

  openGmPreview: (cinema, settlement, players = null) =>
    set({
      showGmModal: false,
      grandWinCinema: cinema,
      gmPreviewSettlement: settlement,
      gmPreviewPlayers: players,
    }),

  closeGmPreview: () =>
    set({
      grandWinCinema: null,
      gmPreviewSettlement: null,
      gmPreviewPlayers: null,
    }),

  triggerCalloutPreview: (payload) => {
    set({ showGmModal: false });
    if (payload.actionType === 'flower') soundEngine.playFlower();
    else if (payload.actionType === 'hu') soundEngine.playHu();
    else if (payload.actionType !== 'draw_game') soundEngine.playMeld();
    triggerBanner(set, payload);
  },

  showToast: (msg) => {
    if (toastTimer) clearTimeout(toastTimer);
    set({ toast: msg });
    toastTimer = setTimeout(() => set({ toast: null }), 2800);
  },
}));

function triggerBanner(
  set: (partial: Partial<GameStoreState>) => void,
  payload: Omit<ActionBanner, 'id'>
): void {
  if (bannerTimer) clearTimeout(bannerTimer);
  set({ actionBanner: { id: Date.now(), ...payload } });
  bannerTimer = setTimeout(() => set({ actionBanner: null }), 1580);
}
