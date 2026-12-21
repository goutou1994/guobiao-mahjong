import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Bot,
  Camera,
  Compass,
  Contrast,
  Copy,
  Crown,
  Download,
  Eye,
  Library,
  LogOut,
  Maximize2,
  Minimize2,
  Palette,
  PauseCircle,
  PlayCircle,
  SlidersHorizontal,
  Sparkles,
  Upload,
  UserPlus,
  Volume2,
  VolumeX,
  Wand2,
  WifiOff,
  Wrench,
} from 'lucide-react';
import {
  BUILTIN_THEME_CATALOG,
  generateAdvisorPrompt,
  tileKindToZh,
  WIND_NAMES,
  type PlayerView,
  type ThemeCatalogItem,
} from '@mahjong/shared';
import {
  CLASSIC_BACK_PRESETS,
  useGameStore,
  type AOQuality,
  type CameraPreset,
  type TableTheme,
} from '../store/gameStore';
import { useHandAnalysis } from '../hooks/useHandAnalysis';
import { useFullscreen } from '../hooks/useFullscreen';
import { usePwaInstall } from '../hooks/usePwaInstall';
import { useViewportLayout } from '../hooks/useViewportLayout';
import { tileThemeManager } from '../three/themes/themeManager';
import { processAvatarFile } from '../utils/avatarUpload';
import { ActionCallout } from './ActionCallout';

const subscribeThemes = (cb: () => void) => tileThemeManager.subscribe(cb);
const getThemeVersion = () => tileThemeManager.getVersion();

const CAMERA_CYCLE: CameraPreset[] = ['standard', 'overhead', 'closeup'];
const CAMERA_LABELS: Record<CameraPreset, string> = {
  standard: '标准视角',
  overhead: '俯视牌河',
  closeup: '近景手牌',
};

const THEME_CYCLE: TableTheme[] = ['emerald', 'jade', 'indigo'];
const THEME_LABELS: Record<TableTheme, string> = {
  emerald: '祖母绿桌',
  jade: '碧青玉桌',
  indigo: '御蓝曜桌',
};

const AO_CYCLE: AOQuality[] = ['high', 'medium', 'off'];
const AO_LABELS: Record<AOQuality, string> = {
  high: 'AO 高',
  medium: 'AO 标准',
  off: 'AO 关',
};

export const GameHUD: React.FC = () => {
  const gameState = useGameStore((s) => s.gameState);
  const offlineMode = useGameStore((s) => s.offlineMode);
  const playerName = useGameStore((s) => s.playerName);
  const cameraPreset = useGameStore((s) => s.cameraPreset);
  const setCameraPreset = useGameStore((s) => s.setCameraPreset);
  const theme = useGameStore((s) => s.theme);
  const setTheme = useGameStore((s) => s.setTheme);
  const tileTheme = useGameStore((s) => s.tileTheme);
  const setTileTheme = useGameStore((s) => s.setTileTheme);
  const recentTileThemes = useGameStore((s) => s.recentTileThemes);
  const openThemeLibrary = useGameStore((s) => s.openThemeLibrary);
  const customBackColor = useGameStore((s) => s.customBackColor);
  const setCustomBackColor = useGameStore((s) => s.setCustomBackColor);
  const aoQuality = useGameStore((s) => s.aoQuality);
  const setAoQuality = useGameStore((s) => s.setAoQuality);
  const setPlayerAvatar = useGameStore((s) => s.setPlayerAvatar);
  const muted = useGameStore((s) => s.muted);
  const setMuted = useGameStore((s) => s.setMuted);
  const volume = useGameStore((s) => s.volume);
  const setVolume = useGameStore((s) => s.setVolume);
  const toggleAutoPlay = useGameStore((s) => s.toggleAutoPlay);
  const sendAction = useGameStore((s) => s.sendAction);
  const returnLobby = useGameStore((s) => s.returnLobby);
  const takeOverBot = useGameStore((s) => s.takeOverBot);
  const startOfflineGame = useGameStore((s) => s.startOfflineGame);
  const exitOfflineMode = useGameStore((s) => s.exitOfflineMode);

  const showLivePanel = useGameStore((s) => s.showLivePanel);
  const setShowFanCatalog = useGameStore((s) => s.setShowFanCatalog);
  const setShowRecommender = useGameStore((s) => s.setShowRecommender);
  const setShowPromptModal = useGameStore((s) => s.setShowPromptModal);
  const setShowGmModal = useGameStore((s) => s.setShowGmModal);
  const showToast = useGameStore((s) => s.showToast);

  const hoveredTileKind = useGameStore((s) => s.hoveredTileKind);
  const selectedTileId = useGameStore((s) => s.selectedTileId);
  const handScreenPositions = useGameStore((s) => s.handScreenPositions);
  const actionBanner = useGameStore((s) => s.actionBanner);
  const toast = useGameStore((s) => s.toast);

  const { analysis, visibleCounts } = useHandAnalysis();
  const { isFullscreen, toggleFullscreen } = useFullscreen();
  const { canInstall, promptInstall } = usePwaInstall();
  const layout = useViewportLayout();
  const [remainingSec, setRemainingSec] = useState<number | null>(null);
  const [showTileThemeMenu, setShowTileThemeMenu] = useState(false);
  const [showDisplayMenu, setShowDisplayMenu] = useState(false);
  const [showMobileMenu, setShowMobileMenu] = useState(false);
  const [showEndMatchConfirm, setShowEndMatchConfirm] = useState(false);
  const [spectatorName, setSpectatorName] = useState(
    () => playerName || `牌友${Math.floor(Math.random() * 90 + 10)}`
  );
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (playerName) setSpectatorName(playerName);
  }, [playerName]);

  useEffect(() => {
    if (gameState?.phase === 'lobby') {
      setShowEndMatchConfirm(false);
    }
  }, [gameState?.phase]);

  useEffect(() => {
    const deadline = gameState?.turnDeadline;
    if (!deadline) {
      setRemainingSec(null);
      return;
    }
    const tick = () => {
      setRemainingSec(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
    };
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [gameState?.turnDeadline]);

  const themeVersion = useSyncExternalStore(subscribeThemes, getThemeVersion, getThemeVersion);
  const themeCatalog = useMemo(() => {
    void themeVersion;
    return tileThemeManager.getCatalog();
  }, [themeVersion]);

  const quickThemes = useMemo(() => {
    const byId = new Map<string, ThemeCatalogItem>(themeCatalog.map((t) => [t.id, t]));
    const picked: ThemeCatalogItem[] = [];
    const pushIf = (id: string) => {
      const item = byId.get(id);
      if (item && !picked.some((x) => x.id === item.id)) picked.push(item);
    };
    pushIf('classic');
    for (const id of recentTileThemes) {
      if (picked.length >= 5) break;
      pushIf(id);
    }
    for (const item of themeCatalog) {
      if (picked.length >= 5) break;
      pushIf(item.id);
    }
    if (tileTheme !== 'classic' && !picked.some((x) => x.id === tileTheme)) {
      const activeItem = byId.get(tileTheme);
      if (activeItem) {
        if (picked.length >= 5) picked[picked.length - 1] = activeItem;
        else picked.push(activeItem);
      }
    }
    return picked;
  }, [themeCatalog, tileTheme, recentTileThemes]);

  if (!gameState) return null;

  const isPlaying = gameState.phase !== 'lobby';
  const mySeat = gameState.mySeat;
  const me = mySeat !== null ? gameState.players[mySeat] : null;
  const isHost = Boolean(me?.isHost);
  const botSeats = gameState.players.filter((p): p is PlayerView => Boolean(p && p.isBot));
  const activeTileThemeMeta =
    tileThemeManager.getThemeMeta(tileTheme) ?? BUILTIN_THEME_CATALOG[0];

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await processAvatarFile(file);
      setPlayerAvatar(dataUrl);
      showToast('头像已更新并同步给所有玩家！');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '头像上传失败');
    }
  };

  const handleQuickCopyPrompt = async () => {
    if (!gameState.config.enableAdvisorPrompt) {
      showToast('房主已禁用 AI 军师提示词功能');
      return;
    }
    const text = generateAdvisorPrompt(gameState);
    try {
      await navigator.clipboard.writeText(text);
      showToast('已一键复制 AI 军师提示词！可直接粘贴给 ChatGPT / Claude / Gemini / DeepSeek');
    } catch {
      setShowPromptModal(true);
    }
  };

  const cycleCamera = () => {
    const next = CAMERA_CYCLE[(CAMERA_CYCLE.indexOf(cameraPreset) + 1) % CAMERA_CYCLE.length];
    setCameraPreset(next);
  };

  const cycleTheme = () => {
    const next = THEME_CYCLE[(THEME_CYCLE.indexOf(theme) + 1) % THEME_CYCLE.length];
    setTheme(next);
  };

  const handleToggleFullscreen = async () => {
    const res = await toggleFullscreen();
    if (!res.ok) {
      if (res.reason === 'standalone') {
        showToast('当前已处于应用全屏模式');
      } else if (res.reason === 'unsupported') {
        showToast('当前浏览器暂不支持网页全屏，请点击菜单「添加到主屏幕」以全屏运行');
      } else {
        showToast('切换全屏失败，请重试');
      }
    }
  };

  const handleInstallPwa = async () => {
    const outcome = await promptInstall();
    if (outcome === 'accepted') {
      showToast('正在安装「国标麻将3D」到您的设备...');
    }
  };

  const cycleAO = () => {
    const next = AO_CYCLE[(AO_CYCLE.indexOf(aoQuality) + 1) % AO_CYCLE.length];
    setAoQuality(next);
    showToast(
      next === 'high'
        ? '环境光遮蔽：高（GTAO + 接触阴影）'
        : next === 'medium'
          ? '环境光遮蔽：标准（性能均衡）'
          : '环境光遮蔽：已关闭'
    );
  };

  const selectedTileObj =
    selectedTileId !== null && me?.hand
      ? me.hand.find((t) => t.id === selectedTileId) ?? null
      : null;

  let activeFocusKind = hoveredTileKind;
  if (activeFocusKind === null && selectedTileObj) {
    activeFocusKind = selectedTileObj.kind;
  }

  const getSeatByRel = (rel: number): PlayerView | null => {
    const base = mySeat ?? 0;
    return gameState.players[(base + rel) % 4] ?? null;
  };

  const renderSeatBadge = (
    p: PlayerView | null,
    posStyle: React.CSSProperties,
    posClass = ''
  ) => {
    if (!p) return null;
    const isSelf = mySeat !== null && p.seat === mySeat;
    const isActiveTurn =
      (gameState.phase === 'playing_turn' || gameState.phase === 'waiting_claims') &&
      gameState.currentTurnSeat === p.seat;
    const isDealer = gameState.dealerSeat === p.seat;
    const sb = layout.seatBadge;
    const showNameBotIcon = layout.badgeT >= 0.7;
    const subGapPx = Math.max(4, Math.round(sb.gap * 0.75));
    const windRadiusPx = Math.max(4, Math.round(sb.windSize * 0.3));
    const initialFontPx = Math.max(10, Math.round(sb.avatar * 0.34));

    return (
      <div
        style={{
          ...posStyle,
          padding: `${sb.padY}px ${sb.padX}px`,
          borderRadius: `${sb.radius}px`,
        }}
        className={`fixed z-20 ${posClass} transition-all duration-300 ${
          isActiveTurn
            ? 'ms-card-active ring-2 ring-[#f3cf77]/55 shadow-[0_0_24px_rgba(232,188,92,0.35)]'
            : 'ms-panel-soft'
        }`}
      >
        <div className="flex items-center" style={{ gap: `${sb.gap}px` }}>
          {/* 雀魂风镀金肖像徽章 */}
          <div
            onClick={() => isSelf && avatarInputRef.current?.click()}
            title={isSelf ? '点击更换你的头像' : p.name}
            style={{
              width: `${sb.avatar}px`,
              height: `${sb.avatar}px`,
              borderRadius: `${sb.avatarRadius}px`,
            }}
            className={`relative shrink-0 ${isSelf ? 'cursor-pointer group' : ''}`}
          >
            <div
              style={{
                borderRadius: `${sb.avatarRadius}px`,
                fontSize: `${sb.nameFont}px`,
              }}
              className={`w-full h-full overflow-hidden flex items-center justify-center font-bold border-2 ${
                isActiveTurn
                  ? 'border-[#fae2a3] shadow-[0_0_14px_rgba(245,205,112,0.55)]'
                  : isDealer
                    ? 'border-[#e5bd67]'
                    : 'border-[#c9a152]/55'
              } ${
                p.avatar
                  ? 'bg-[#081329]'
                  : p.isBot
                    ? 'bg-gradient-to-br from-[#233d73] to-[#0c1a38] text-[#a3c7ff]'
                    : 'bg-gradient-to-br from-[#274884] to-[#0e1f42] text-[#fae2a3]'
              }`}
            >
              {p.avatar ? (
                <img src={p.avatar} alt={p.name} className="w-full h-full object-cover" />
              ) : p.isBot ? (
                <Bot style={{ width: `${sb.iconSize}px`, height: `${sb.iconSize}px` }} />
              ) : (
                <span style={{ fontSize: `${initialFontPx}px`, lineHeight: 1 }}>
                  {p.name.slice(0, 1)}
                </span>
              )}
            </div>

            {/* 门风金边角标 */}
            <span
              className={`absolute -bottom-1 -right-1 font-black flex items-center justify-center shadow border ${
                isDealer
                  ? 'bg-gradient-to-b from-[#dc2626] to-[#991b1b] text-[#fff4d4] border-[#f5d07a]'
                  : 'bg-[#0d1f42] text-[#f2cf7c] border-[#d4a955]/70'
              }`}
              style={{
                width: `${sb.windSize}px`,
                height: `${sb.windSize}px`,
                borderRadius: `${windRadiusPx}px`,
                fontSize: `${sb.windFont}px`,
                lineHeight: 1,
                fontFamily: '"KaiTi", "STKaiti", serif',
              }}
            >
              {WIND_NAMES[p.seatWind]}
            </span>

            {isSelf && (
              <div
                style={{ borderRadius: `${sb.avatarRadius}px` }}
                className="absolute inset-0 bg-[#050d1e]/60 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity"
              >
                <Upload
                  style={{
                    width: `${Math.max(12, Math.round(sb.avatar * 0.34))}px`,
                    height: `${Math.max(12, Math.round(sb.avatar * 0.34))}px`,
                  }}
                  className="text-[#fae2a3]"
                />
              </div>
            )}
          </div>

          <div className="min-w-0">
            <div
              className="flex items-center gap-1 font-bold text-[#fff7e2] leading-tight"
              style={{ fontSize: `${sb.nameFont}px` }}
            >
              <span className="truncate" style={{ maxWidth: `${sb.nameMaxW}px` }}>
                {p.name}
              </span>
              {isDealer && (
                <span
                  style={{ fontSize: `${Math.max(7.5, sb.subFont - 1)}px` }}
                  className="px-1 py-0.2 rounded bg-red-700/90 border border-[#f5d07a]/60 text-[#fff4d4] font-black leading-tight"
                >
                  庄
                </span>
              )}
              {p.isHost && !isDealer && (
                <Crown
                  style={{
                    width: `${Math.max(9, Math.round(sb.nameFont))}px`,
                    height: `${Math.max(9, Math.round(sb.nameFont))}px`,
                  }}
                  className="text-[#f5cf72] shrink-0"
                />
              )}
              {p.isBot && showNameBotIcon && (
                <Bot className="w-3 h-3 text-[#8bb6f7] shrink-0" />
              )}
            </div>

            <div
              className="flex items-center mt-0.5 leading-tight"
              style={{ fontSize: `${sb.scoreFont}px`, gap: `${subGapPx}px` }}
            >
              <span className="font-mono font-extrabold text-[#f5d588] whitespace-nowrap">
                {p.score}分
              </span>
              {p.flowers.length > 0 && (
                <span
                  style={{ fontSize: `${sb.subFont}px` }}
                  className="text-rose-300 font-semibold whitespace-nowrap"
                >
                  花×{p.flowers.length}
                </span>
              )}
              {p.autoPlay && (
                <span
                  style={{ fontSize: `${sb.subFont}px` }}
                  className="px-1 rounded bg-[#d9a84e]/25 border border-[#e5c176]/40 text-[#fae2a3] whitespace-nowrap"
                >
                  托管
                </span>
              )}
              {!p.connected && !p.isBot && (
                <span
                  style={{ fontSize: `${sb.subFont}px` }}
                  className="px-1 rounded bg-rose-900/70 border border-rose-400/40 text-rose-200 whitespace-nowrap"
                >
                  离线
                </span>
              )}
            </div>
          </div>

          {isPlaying && mySeat === null && !offlineMode && p.isBot && (
            <button
              type="button"
              onClick={() => takeOverBot(p.seat, spectatorName)}
              title={`顶替 ${p.name} 加入当前牌局`}
              style={{ fontSize: `${sb.scoreFont}px` }}
              className="ml-0.5 px-1.5 py-0.5 rounded-lg ms-btn-gold font-extrabold flex items-center gap-0.5 shrink-0"
            >
              <UserPlus className="w-3 h-3" />
              <span>顶替</span>
            </button>
          )}

          {isActiveTurn && remainingSec !== null && (
            <div
              style={{
                width: `${sb.timerSize}px`,
                height: `${sb.timerSize}px`,
                fontSize: `${sb.timerFont}px`,
              }}
              className={`ml-0.5 rounded-full flex items-center justify-center font-black border-2 shrink-0 ${
                remainingSec <= 5
                  ? 'bg-rose-950/90 border-rose-400 text-rose-200 animate-pulse'
                  : 'bg-[#0b1b3a] border-[#f2cb74] text-[#fae2a3] shadow-[0_0_10px_rgba(242,203,116,0.4)]'
              }`}
            >
              {remainingSec}
            </div>
          )}
        </div>
      </div>
    );
  };

  const tenpaiMap = new Map(
    (analysis?.discardTenpaiOptions ?? []).map((o) => [o.discardKind, o])
  );

  return (
    <>
      <input
        ref={avatarInputRef}
        type="file"
        accept="image/*"
        onChange={handleAvatarUpload}
        className="hidden"
      />

      {/* 雀魂风顶部皇家蓝金工具栏 */}
      <div
        className={`fixed top-0 inset-x-0 z-30 safe-px flex items-center justify-between gap-1.5 sm:gap-2 bg-gradient-to-b from-[#071228]/95 via-[#091733]/80 to-transparent border-b border-[#d4a955]/20 pointer-events-none ${
          layout.isCompactLandscape
            ? 'pt-[max(0.25rem,env(safe-area-inset-top))] pb-1'
            : 'safe-pt pb-1.5 sm:py-2'
        }`}
      >
        {/* Left: Match Status Pill */}
        <div className="flex items-center gap-1.5 sm:gap-2 pointer-events-auto min-w-0">
          {isPlaying && (
            <div
              className={`flex items-center rounded-xl ms-panel-soft whitespace-nowrap ${
                layout.isCompactLandscape
                  ? 'gap-1.5 px-2 py-0.5 text-[10px]'
                  : 'gap-1.5 sm:gap-2.5 px-2 sm:px-3.5 py-1 sm:py-1.5 text-[11px] sm:text-xs'
              }`}
            >
              <span
                className={`font-black ms-title-gold ${
                  layout.isCompactLandscape ? 'text-[11px]' : 'text-xs sm:text-sm'
                }`}
                style={{ fontFamily: '"KaiTi", "STKaiti", serif' }}
              >
                {WIND_NAMES[gameState.prevalentWind]}风
                <span className="hidden sm:inline">圈</span>
              </span>
              <span className="text-[#d4a955]/45 hidden sm:inline">◆</span>
              <span className="text-[#f3e7ca] font-semibold">
                {gameState.roundNumber}/{gameState.totalRounds}盘
              </span>
              <span className="text-[#d4a955]/45">|</span>
              <span className="text-[#fae2a3] font-bold">余{gameState.wallRemaining}</span>
              <span className="hidden xl:inline text-[#d4a955]/45">|</span>
              <span className="hidden xl:inline text-[11px] text-[#9bb6de]">
                {gameState.config.scoringMode === 'mcr' ? '国标标准' : '普通包铳'} · 8番起和(不含花)
              </span>
              {offlineMode && (
                <>
                  <span className="hidden md:inline text-[#d4a955]/45">|</span>
                  <span className="hidden md:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-950/80 border border-emerald-400/50 text-emerald-200 text-[10px] font-bold">
                    <WifiOff className="w-3 h-3" />
                    离线单机 · 不限时
                  </span>
                </>
              )}
            </div>
          )}
        </div>

        {/* Right: Mobile Compact Single-Row Controls (< lg) */}
        <div className="flex lg:hidden items-center gap-1 sm:gap-1.5 shrink-0 pointer-events-auto">
          <button
            type="button"
            onClick={() => setShowFanCatalog(true)}
            title="81番图鉴"
            className={`inline-flex items-center gap-1 rounded-xl ms-btn-navy font-bold ${
              layout.isCompactLandscape ? 'px-2 py-1 text-[10px]' : 'px-2 py-1.5 text-[11px]'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5 text-[#f2cb74]" />
            <span className="hidden xs:inline sm:inline">图鉴</span>
          </button>

          {isPlaying && mySeat !== null && gameState.config.enableRecommender && (
            <button
              type="button"
              onClick={() => setShowRecommender(true)}
              title="牌型推荐"
              className={`inline-flex items-center gap-1 rounded-xl ms-btn-navy font-bold ${
                layout.isCompactLandscape ? 'px-2 py-1 text-[10px]' : 'px-2 py-1.5 text-[11px]'
              }`}
            >
              <Compass className="w-3.5 h-3.5 text-[#6ee7b7]" />
              <span className="hidden sm:inline">推荐</span>
            </button>
          )}

          {isPlaying && mySeat !== null && (
            <button
              type="button"
              onClick={() => toggleAutoPlay()}
              title={me?.autoPlay ? '取消托管' : '托管'}
              className={`inline-flex items-center gap-1 rounded-xl font-bold ${
                layout.isCompactLandscape ? 'px-2 py-1 text-[10px]' : 'px-2 py-1.5 text-[11px]'
              } ${me?.autoPlay ? 'ms-btn-gold' : 'ms-btn-navy'}`}
            >
              {me?.autoPlay ? (
                <PauseCircle className="w-3.5 h-3.5" />
              ) : (
                <PlayCircle className="w-3.5 h-3.5 text-[#f2cb74]" />
              )}
              <span className="hidden sm:inline">{me?.autoPlay ? '取消' : '托管'}</span>
            </button>
          )}

          {/* Always-visible Fullscreen button on mobile */}
          <button
            type="button"
            onClick={handleToggleFullscreen}
            title={isFullscreen ? '退出全屏' : '全屏显示'}
            className={`inline-flex items-center justify-center rounded-xl ms-btn-navy font-bold ${
              layout.isCompactLandscape
                ? 'p-1 px-2 text-[10px]'
                : 'p-1.5 sm:px-2.5 sm:py-1.5 text-[11px]'
            }`}
          >
            {isFullscreen ? (
              <Minimize2 className="w-3.5 h-3.5 text-[#fae2a3]" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5 text-[#f2cb74]" />
            )}
          </button>

          {/* Mobile Settings / More Drawer Trigger */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowMobileMenu((v) => !v)}
              title="更多功能与设置"
              className={`inline-flex items-center gap-1 rounded-xl font-bold ${
                layout.isCompactLandscape ? 'px-2 py-1 text-[10px]' : 'px-2 py-1.5 text-[11px]'
              } ${showMobileMenu ? 'ms-btn-gold' : 'ms-btn-navy'}`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">更多</span>
            </button>

            {showMobileMenu && (
              <>
                <div
                  className="fixed inset-0 z-40 bg-black/35"
                  onClick={() => setShowMobileMenu(false)}
                />
                <div className="absolute right-0 mt-2 w-64 max-h-[78dvh] overflow-y-auto p-2.5 rounded-2xl ms-panel z-50 space-y-2 text-xs">
                  {canInstall && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowMobileMenu(false);
                        handleInstallPwa();
                      }}
                      className="w-full px-3 py-2 rounded-xl ms-btn-gold font-extrabold flex items-center justify-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>安装为桌面应用 (PWA)</span>
                    </button>
                  )}

                  {isPlaying && mySeat !== null && gameState.config.enableAdvisorPrompt && (
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setShowMobileMenu(false);
                          handleQuickCopyPrompt();
                        }}
                        className="inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-xl ms-btn-navy font-bold"
                      >
                        <Copy className="w-3.5 h-3.5 text-[#7dd3fc]" />
                        <span>复制军师</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowMobileMenu(false);
                          setShowPromptModal(true);
                        }}
                        className="inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-xl ms-btn-navy font-bold"
                      >
                        <Eye className="w-3.5 h-3.5 text-[#f2cb74]" />
                        <span>预览提示词</span>
                      </button>
                    </div>
                  )}

                  {gameState.gmMode && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowMobileMenu(false);
                        setShowGmModal(true);
                      }}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl bg-gradient-to-b from-rose-600 to-rose-900 border border-[#fae2a3]/80 text-[#fff6e0] font-black"
                    >
                      <Wrench className="w-3.5 h-3.5 text-[#fae2a3]" />
                      <span>GM 调试台</span>
                    </button>
                  )}

                  {/* Quick 3D Visual Controls */}
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={cycleCamera}
                      className="flex flex-col items-center gap-1 px-2 py-2 rounded-xl ms-btn-navy text-[10px] font-semibold"
                    >
                      <Camera className="w-3.5 h-3.5 text-[#f2cb74]" />
                      <span>{CAMERA_LABELS[cameraPreset]}</span>
                    </button>
                    <button
                      type="button"
                      onClick={cycleTheme}
                      className="flex flex-col items-center gap-1 px-2 py-2 rounded-xl ms-btn-navy text-[10px] font-semibold"
                    >
                      <Palette className="w-3.5 h-3.5 text-[#f2cb74]" />
                      <span>{THEME_LABELS[theme]}</span>
                    </button>
                    <button
                      type="button"
                      onClick={cycleAO}
                      className="flex flex-col items-center gap-1 px-2 py-2 rounded-xl ms-btn-navy text-[10px] font-semibold"
                    >
                      <Contrast
                        className={`w-3.5 h-3.5 ${
                          aoQuality === 'off' ? 'text-slate-400' : 'text-[#f2cb74]'
                        }`}
                      />
                      <span>{AO_LABELS[aoQuality]}</span>
                    </button>
                  </div>

                  {/* Sound Controls */}
                  <div className="flex items-center gap-2 px-2.5 py-2 rounded-xl ms-card">
                    <button
                      type="button"
                      onClick={() => setMuted(!muted)}
                      className="text-[#f2cb74] shrink-0"
                    >
                      {muted ? (
                        <VolumeX className="w-4 h-4 text-rose-400" />
                      ) : (
                        <Volume2 className="w-4 h-4 text-[#f2cb74]" />
                      )}
                    </button>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={muted ? 0 : volume}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        if (muted && v > 0) setMuted(false);
                        setVolume(v);
                      }}
                      className="flex-1 accent-[#e5bd66] cursor-pointer"
                    />
                  </div>

                  {/* Personal Tile Style Picker */}
                  <div className="p-2 rounded-xl ms-card space-y-1.5">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10px] font-bold text-[#f3d68f]">我的麻将主题</span>
                      <button
                        type="button"
                        onClick={() => {
                          setShowMobileMenu(false);
                          openThemeLibrary('library');
                        }}
                        className="text-[10px] font-bold text-[#8bc2ff] hover:underline inline-flex items-center gap-0.5"
                      >
                        <Library className="w-3 h-3" />
                        <span>主题库 ({themeCatalog.length})</span>
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      {quickThemes.map((t) => {
                        const active = tileTheme === t.id;
                        const swatchBg =
                          t.id === 'classic'
                            ? `linear-gradient(135deg, ${customBackColor} 55%, ${t.swatchSecondary} 55%)`
                            : `linear-gradient(135deg, ${t.swatch} 50%, ${t.swatchSecondary} 50%)`;
                        return (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => {
                              setTileTheme(t.id);
                              showToast(`已切换麻将风格：${t.name}`);
                            }}
                            className={`px-2 py-1.5 rounded-lg text-left flex items-center gap-1.5 text-[11px] font-bold ${
                              active
                                ? 'bg-[#1e3f7d]/90 border border-[#f2cb74]/80 text-[#fff6e0]'
                                : 'bg-[#081329]/70 border border-transparent text-[#b8cef0]'
                            }`}
                          >
                            <span
                              className="w-3.5 h-3.5 rounded-full shrink-0 border border-white/50"
                              style={{ background: swatchBg }}
                            />
                            <span className="truncate">
                              {t.id === 'classic' ? '原版' : t.shortName}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    {tileTheme === 'classic' && (
                      <div className="pt-1.5 flex items-center justify-between gap-1">
                        {CLASSIC_BACK_PRESETS.map((preset) => (
                          <button
                            key={preset.hex}
                            type="button"
                            title={preset.name}
                            onClick={() => setCustomBackColor(preset.hex)}
                            className={`w-5 h-5 rounded-full border ${
                              customBackColor.toLowerCase() === preset.hex.toLowerCase()
                                ? 'border-[#fff7dd] ring-2 ring-[#f2cb74]'
                                : 'border-white/30'
                            }`}
                            style={{ backgroundColor: preset.hex }}
                          />
                        ))}
                      </div>
                    )}
                  </div>

                  {isPlaying && mySeat !== null && isHost && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowMobileMenu(false);
                        setShowEndMatchConfirm(true);
                      }}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-rose-950/85 hover:bg-rose-900/90 border border-rose-400/55 text-rose-100 font-bold"
                    >
                      <LogOut className="w-3.5 h-3.5 text-rose-300" />
                      <span>结束对局返回大厅</span>
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Right: Desktop Single-Row Toolbar (>= lg) */}
        <div className="hidden lg:flex items-center gap-1.5 flex-nowrap justify-end pointer-events-auto shrink-0">
          {gameState.gmMode && (
            <button
              onClick={() => setShowGmModal(true)}
              title="GM 动画与结算调试台"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-gradient-to-b from-rose-600 to-rose-900 hover:brightness-110 border border-[#fae2a3]/80 text-[#fff6e0] text-xs font-black shadow-lg"
            >
              <Wrench className="w-3.5 h-3.5 text-[#fae2a3]" />
              <span>GM 调试</span>
            </button>
          )}

          <button
            onClick={() => setShowFanCatalog(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl ms-btn-navy text-xs font-bold"
          >
            <BookOpen className="w-3.5 h-3.5 text-[#f2cb74]" />
            <span>81番图鉴</span>
          </button>

          {isPlaying && mySeat !== null && (
            <>
              {gameState.config.enableRecommender && (
                <button
                  onClick={() => setShowRecommender(true)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl ms-btn-navy text-xs font-bold"
                >
                  <Compass className="w-3.5 h-3.5 text-[#6ee7b7]" />
                  <span>牌型推荐</span>
                </button>
              )}

              {gameState.config.enableAdvisorPrompt && (
                <div className="inline-flex rounded-xl overflow-hidden border border-[#d8b162]/45 shadow-md">
                  <button
                    onClick={handleQuickCopyPrompt}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-[#152d5c]/92 hover:bg-[#1e3f7d] text-[#f3e6c8] text-xs font-bold transition-colors"
                    title="一键复制给 ChatGPT / Claude / Gemini / DeepSeek"
                  >
                    <Copy className="w-3.5 h-3.5 text-[#7dd3fc]" />
                    <span>复制AI军师</span>
                  </button>
                  <button
                    onClick={() => setShowPromptModal(true)}
                    className="px-2 py-1.5 bg-[#0e2044]/95 hover:bg-[#1a376e] border-l border-[#d8b162]/30 text-[#f2cb74]"
                    title="预览提示词内容"
                  >
                    <Eye className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              <button
                onClick={() => toggleAutoPlay()}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold ${
                  me?.autoPlay ? 'ms-btn-gold' : 'ms-btn-navy'
                }`}
              >
                {me?.autoPlay ? (
                  <PauseCircle className="w-3.5 h-3.5" />
                ) : (
                  <PlayCircle className="w-3.5 h-3.5 text-[#f2cb74]" />
                )}
                <span>{me?.autoPlay ? '取消托管' : '托管'}</span>
              </button>

              {isHost && (
                <button
                  onClick={() => setShowEndMatchConfirm(true)}
                  title="房主可随时中途结束对局并返回准备大厅"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-rose-950/85 hover:bg-rose-900/90 border border-rose-400/55 text-rose-100 text-xs font-bold transition-colors shadow-md"
                >
                  <LogOut className="w-3.5 h-3.5 text-rose-300" />
                  <span>结束对局</span>
                </button>
              )}
            </>
          )}

          {/* Personal Tile Style Dropdown */}
          <div className="relative">
            <button
              onClick={() => {
                setShowDisplayMenu(false);
                setShowTileThemeMenu((v) => !v);
              }}
              title="我的麻将风格与原版牌背调色（全桌可见）"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl ms-btn-navy text-xs font-bold whitespace-nowrap"
            >
              <span
                className="w-3 h-3 rounded-full border border-[#fff4d4]/70"
                style={{
                  background:
                    tileTheme === 'classic' ? customBackColor : activeTileThemeMeta.swatch,
                }}
              />
              <Sparkles className="w-3 h-3 text-[#f2cb74] hidden sm:inline" />
              <span>{tileTheme === 'classic' ? '原版' : activeTileThemeMeta.shortName}</span>
            </button>

            {showTileThemeMenu && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setShowTileThemeMenu(false)}
                />
                <div className="absolute right-0 mt-2 w-72 p-2.5 rounded-2xl ms-panel z-50 space-y-1.5">
                  <div className="px-2 py-0.5 flex items-center justify-between">
                    <span className="text-[11px] font-bold text-[#f3d68f]">我的麻将主题</span>
                    <span className="text-[10px] text-[#8bc2ff]">全桌可见 · 仅换自己</span>
                  </div>
                  {quickThemes.map((t) => {
                    const active = tileTheme === t.id;
                    const swatchBg =
                      t.id === 'classic'
                        ? `linear-gradient(135deg, ${customBackColor} 55%, ${t.swatchSecondary} 55%)`
                        : `linear-gradient(135deg, ${t.swatch} 50%, ${t.swatchSecondary} 50%)`;
                    return (
                      <button
                        key={t.id}
                        onClick={() => {
                          setTileTheme(t.id);
                          if (t.id !== 'classic') setShowTileThemeMenu(false);
                          showToast(`已切换我的麻将风格：${t.name}`);
                        }}
                        className={`w-full p-2 rounded-xl text-left flex items-start gap-2.5 transition-colors ${
                          active
                            ? 'bg-[#1e3f7d]/90 border border-[#f2cb74]/80'
                            : 'hover:bg-[#132954]/80 border border-transparent'
                        }`}
                      >
                        <span
                          className="w-5 h-5 mt-0.5 rounded-full shrink-0 border border-white/50 shadow"
                          style={{ background: swatchBg }}
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[#fff6e0] truncate">
                            {t.id === 'classic' ? '原版（经典国风 · 可调牌背色）' : t.name}
                          </div>
                          <div className="text-[10px] text-[#9cb7de] leading-snug mt-0.5 line-clamp-1">
                            {t.description}
                          </div>
                        </div>
                      </button>
                    );
                  })}

                  <div className="pt-1.5 border-t border-[#d4a955]/25 grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setShowTileThemeMenu(false);
                        openThemeLibrary('library');
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-[#142d5c] hover:bg-[#1b3d7a] border border-[#d4a955]/45 text-[11px] font-bold text-[#fce4a6] inline-flex items-center justify-center gap-1"
                    >
                      <Library className="w-3.5 h-3.5" />
                      <span>主题库 ({themeCatalog.length})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowTileThemeMenu(false);
                        openThemeLibrary('create');
                      }}
                      className="px-2.5 py-1.5 rounded-lg ms-btn-gold text-[11px] font-extrabold inline-flex items-center justify-center gap-1"
                    >
                      <Wand2 className="w-3.5 h-3.5" />
                      <span>AI 创作</span>
                    </button>
                  </div>

                  {tileTheme === 'classic' && (
                    <div className="mt-1.5 pt-2.5 px-2 pb-1 border-t border-[#d4a955]/25 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-[#f3dfb0]">
                          原版牌背调色盘
                        </span>
                        <label className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[#081329] hover:bg-[#10244a] border border-[#d4a955]/40 cursor-pointer text-[10px] text-[#f3e6c8]">
                          <input
                            type="color"
                            value={customBackColor}
                            onChange={(e) => setCustomBackColor(e.target.value)}
                            className="w-3.5 h-3.5 cursor-pointer bg-transparent border-0 p-0"
                          />
                          <span className="font-mono uppercase">{customBackColor}</span>
                        </label>
                      </div>
                      <div className="flex items-center justify-between gap-1">
                        {CLASSIC_BACK_PRESETS.map((preset) => {
                          const isSel =
                            customBackColor.toLowerCase() === preset.hex.toLowerCase();
                          return (
                            <button
                              key={preset.hex}
                              type="button"
                              title={preset.name}
                              onClick={() => setCustomBackColor(preset.hex)}
                              className={`w-6 h-6 rounded-full border transition-transform ${
                                isSel
                                  ? 'border-[#fff7dd] scale-110 ring-2 ring-[#f2cb74]'
                                  : 'border-white/30 hover:scale-110'
                              }`}
                              style={{ backgroundColor: preset.hex }}
                            />
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Display, Graphics & Audio Settings Dropdown (keeps desktop top bar cleanly single-row!) */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setShowTileThemeMenu(false);
                setShowDisplayMenu((v) => !v);
              }}
              title="画面、视角、桌布、AO 画质与音效设置"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl ms-btn-navy text-xs font-semibold whitespace-nowrap"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#f2cb74]" />
              <span>画面设置</span>
            </button>

            {showDisplayMenu && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setShowDisplayMenu(false)}
                />
                <div className="absolute right-0 mt-2 w-64 p-3 rounded-2xl ms-panel z-50 space-y-2.5 text-xs">
                  <div className="text-[11px] font-bold text-[#f3d68f]">画面、视角与音效</div>

                  <div className="grid grid-cols-1 gap-1.5">
                    <button
                      type="button"
                      onClick={cycleCamera}
                      className="w-full px-2.5 py-1.5 rounded-xl ms-btn-navy flex items-center justify-between text-xs font-semibold"
                    >
                      <span className="inline-flex items-center gap-1.5 text-[#c7daf5]">
                        <Camera className="w-3.5 h-3.5 text-[#f2cb74]" />
                        3D 视角
                      </span>
                      <span className="text-[#fae2a3] font-bold">{CAMERA_LABELS[cameraPreset]}</span>
                    </button>

                    <button
                      type="button"
                      onClick={cycleTheme}
                      className="w-full px-2.5 py-1.5 rounded-xl ms-btn-navy flex items-center justify-between text-xs font-semibold"
                    >
                      <span className="inline-flex items-center gap-1.5 text-[#c7daf5]">
                        <Palette className="w-3.5 h-3.5 text-[#f2cb74]" />
                        牌桌绒布
                      </span>
                      <span className="text-[#fae2a3] font-bold">{THEME_LABELS[theme]}</span>
                    </button>

                    <button
                      type="button"
                      onClick={cycleAO}
                      className="w-full px-2.5 py-1.5 rounded-xl ms-btn-navy flex items-center justify-between text-xs font-semibold"
                    >
                      <span className="inline-flex items-center gap-1.5 text-[#c7daf5]">
                        <Contrast
                          className={`w-3.5 h-3.5 ${
                            aoQuality === 'off' ? 'text-slate-400' : 'text-[#f2cb74]'
                          }`}
                        />
                        环境光遮蔽
                      </span>
                      <span className="text-[#fae2a3] font-bold">{AO_LABELS[aoQuality]}</span>
                    </button>
                  </div>

                  <div className="pt-2 border-t border-[#d4a955]/25 space-y-2">
                    <div className="flex items-center gap-2 px-2 py-1.5 rounded-xl bg-[#071329] border border-[#2c4678]">
                      <button
                        type="button"
                        onClick={() => setMuted(!muted)}
                        className="text-[#f2cb74] hover:text-[#fff4d4]"
                        title={muted ? '取消静音' : '静音'}
                      >
                        {muted ? (
                          <VolumeX className="w-4 h-4 text-rose-400" />
                        ) : (
                          <Volume2 className="w-4 h-4 text-[#f2cb74]" />
                        )}
                      </button>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={muted ? 0 : volume}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          if (muted && v > 0) setMuted(false);
                          setVolume(v);
                        }}
                        className="flex-1 accent-[#e5bd66] cursor-pointer"
                      />
                      <span className="text-[10px] font-mono text-[#9cb7de] w-8 text-right">
                        {muted ? '静音' : `${Math.round(volume * 100)}%`}
                      </span>
                    </div>

                    {canInstall && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowDisplayMenu(false);
                          void handleInstallPwa();
                        }}
                        className="w-full py-1.5 rounded-xl ms-btn-gold text-xs font-extrabold inline-flex items-center justify-center gap-1.5"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>安装为桌面应用 (PWA)</span>
                      </button>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => setMuted(!muted)}
            title={muted ? '取消静音' : '一键静音'}
            className="p-1.5 rounded-xl ms-btn-navy text-xs"
          >
            {muted ? (
              <VolumeX className="w-4 h-4 text-rose-400" />
            ) : (
              <Volume2 className="w-4 h-4 text-[#f2cb74]" />
            )}
          </button>

          <button
            type="button"
            onClick={handleToggleFullscreen}
            title={isFullscreen ? '退出全屏' : '全屏显示'}
            className="p-1.5 rounded-xl ms-btn-navy text-xs"
          >
            {isFullscreen ? (
              <Minimize2 className="w-4 h-4 text-[#fae2a3]" />
            ) : (
              <Maximize2 className="w-4 h-4 text-[#f2cb74]" />
            )}
          </button>
        </div>
      </div>

      {/* 4 Player Seat Nameplates (real-time viewport-ratio scaled) */}
      {isPlaying && (
        <>
          {renderSeatBadge(getSeatByRel(0), {
            left: `max(${layout.edgeInsetPx}px, env(safe-area-inset-left))`,
            bottom: `max(${layout.selfBadgeBottomPx}px, env(safe-area-inset-bottom))`,
          })}
          {renderSeatBadge(
            getSeatByRel(1),
            {
              right:
                showLivePanel && layout.width >= 1024
                  ? '19.25rem'
                  : `max(${layout.edgeInsetPx}px, env(safe-area-inset-right))`,
              top: `${layout.sideBadgeTopPct}%`,
            },
            '-translate-y-1/2'
          )}
          {renderSeatBadge(
            getSeatByRel(2),
            {
              top: `max(${layout.topBadgeTopPx}px, calc(env(safe-area-inset-top) + ${Math.max(26, layout.topBadgeTopPx - 8)}px))`,
            },
            'left-1/2 -translate-x-1/2'
          )}
          {renderSeatBadge(
            getSeatByRel(3),
            {
              left: `max(${layout.edgeInsetPx}px, env(safe-area-inset-left))`,
              top: `${layout.sideBadgeTopPct}%`,
            },
            '-translate-y-1/2'
          )}
        </>
      )}

      {/* Projected 3D Hand "听" Badges */}
      {isPlaying && gameState.availableActions.canDiscard && tenpaiMap.size > 0 && (
        <div className="fixed inset-0 z-10 pointer-events-none">
          {handScreenPositions.map((pos) => {
            const opt = tenpaiMap.get(pos.tileKind);
            if (!opt) return null;
            return (
              <div
                key={pos.tileId}
                style={{ left: pos.x, top: pos.y }}
                className={`absolute -translate-x-1/2 -translate-y-full px-1.5 sm:px-2 py-0.5 rounded-md text-[9px] sm:text-[10px] font-black shadow-lg border whitespace-nowrap ${
                  opt.hasValid8FanWait
                    ? 'bg-gradient-to-b from-[#fae2a3] to-[#cf9638] text-[#1c1205] border-[#fff6db]'
                    : 'bg-[#12254a]/95 text-[#f2cb74] border-[#d4a955]/70'
                }`}
              >
                {opt.hasValid8FanWait ? '听' : '不足8番'}
              </div>
            );
          })}
        </div>
      )}

      {/* Turn hint, Mobile Quick-Discard Button & Same-Tile Counter Pill */}
      {isPlaying && mySeat !== null && (
        <div
          style={{
            bottom: `max(${layout.turnHintBottomPx}px, env(safe-area-inset-bottom))`,
          }}
          className="fixed left-1/2 -translate-x-1/2 z-20 flex items-center justify-center gap-1.5 sm:gap-2 pointer-events-none max-w-[calc(100vw-1rem)]"
        >
          {gameState.availableActions.canDiscard && selectedTileObj && !layout.isDesktop && (
            <button
              type="button"
              onClick={() => sendAction({ type: 'discard', tileId: selectedTileObj.id })}
              className={`pointer-events-auto rounded-full ms-btn-gold font-black shadow-xl active:scale-95 whitespace-nowrap ${
                layout.isCompactLandscape ? 'px-3 py-1 text-[11px]' : 'px-3.5 py-1.5 text-xs'
              }`}
            >
              打出 {tileKindToZh(selectedTileObj.kind)}
            </button>
          )}
          {gameState.availableActions.canDiscard && (
            <div
              className={`rounded-full ms-panel-soft text-[#fae2a3] font-semibold whitespace-nowrap ${
                layout.isDesktop
                  ? 'px-4 py-1.5 text-xs'
                  : layout.isCompactLandscape
                    ? 'px-2.5 py-0.5 text-[10px]'
                    : 'px-3 py-1 text-[11px]'
              } ${selectedTileObj && !layout.isDesktop ? 'hidden' : ''}`}
            >
              {layout.isDesktop ? (
                <span>◆ 轮到你出牌：单击选中，再次点击 / 双击 / 向上拖拽即可打出</span>
              ) : (
                <span>◆ 点选 / 滑动选牌，再点或上滑出牌</span>
              )}
            </div>
          )}
          {activeFocusKind !== null && activeFocusKind >= 0 && activeFocusKind < 34 && (
            <div
              className={`rounded-full ms-card-active text-[#f8f1e0] font-semibold whitespace-nowrap ${
                layout.isDesktop
                  ? 'px-3.5 py-1.5 text-xs'
                  : layout.isCompactLandscape
                    ? 'px-2 py-0.5 text-[10px]'
                    : 'px-2.5 py-1 text-[11px]'
              }`}
            >
              {layout.isDesktop && <span>同牌高亮：</span>}
              <strong className="text-[#fae2a3]">{tileKindToZh(activeFocusKind)}</strong>
              <span>（现 {visibleCounts[activeFocusKind] ?? 0}/4）</span>
            </div>
          )}
        </div>
      )}

      {/* Spectator Mode Bar + Take Over AI Seat */}
      {isPlaying && mySeat === null && !offlineMode && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-25 max-w-[calc(100vw-1.5rem)] pointer-events-auto">
          <div className="px-4 py-2.5 rounded-2xl ms-panel flex flex-wrap items-center justify-center gap-2.5 text-xs">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#152d5c] border border-[#e5c176]/50 text-[#fae2a3] font-bold">
              <Eye className="w-3.5 h-3.5" />
              观战模式
            </span>
            {botSeats.length > 0 ? (
              <>
                <input
                  type="text"
                  value={spectatorName}
                  onChange={(e) => setSpectatorName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') takeOverBot(botSeats[0].seat, spectatorName);
                  }}
                  maxLength={14}
                  placeholder="输入你的昵称"
                  className="w-28 sm:w-32 px-2.5 py-1 rounded-lg bg-[#071126] border border-[#d4a955]/40 text-[#f8f1e0] text-xs placeholder:text-[#6e8ab5] focus:outline-none focus:border-[#f5d58c]"
                />
                <button
                  type="button"
                  onClick={() => takeOverBot(botSeats[0].seat, spectatorName)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg ms-btn-gold text-xs font-extrabold"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>顶替 AI 加入对局</span>
                </button>
                <span className="hidden md:inline text-[11px] text-[#9cb7de]">
                  （也可点击任意 AI 头像旁的「顶替」指定座位）
                </span>
              </>
            ) : (
              <span className="text-[#b9d0ef]">
                当前 4 位均为真人玩家，暂不可顶替入座
              </span>
            )}
            <button
              type="button"
              onClick={() => startOfflineGame(spectatorName)}
              title="不影响当前联机房，进入本地离线单机开房大厅（3 AI · 无计时限制）"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-950/85 hover:bg-emerald-900/90 border border-emerald-400/50 text-emerald-100 text-xs font-bold transition-colors"
            >
              <WifiOff className="w-3.5 h-3.5 text-emerald-300" />
              <span>进入离线单机大厅</span>
            </button>
          </div>
        </div>
      )}

      {/* Host Mid-Game Abort Confirmation Dialog */}
      {showEndMatchConfirm && isPlaying && isHost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#040a18]/75 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl ms-panel p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-950/90 border border-rose-400/50 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-rose-300" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-black text-[#fff5dc]">确认中途结束对局？</h3>
                <p className="text-xs leading-relaxed text-[#b9d0ef]">
                  {offlineMode
                    ? '当前离线对局进度将被终止并返回离线准备大厅，你可以修改规则重新开局或切回联机模式。'
                    : '当前牌局进度将被立即终止，桌内所有玩家都将返回准备大厅，方便重新调整座位、增减 AI 或修改规则。'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              {offlineMode && (
                <button
                  type="button"
                  onClick={() => {
                    setShowEndMatchConfirm(false);
                    exitOfflineMode();
                  }}
                  className="mr-auto px-3 py-1.5 rounded-lg bg-[#102347] hover:bg-[#193568] border border-[#d4a955]/35 text-xs text-[#c7ddf8] font-semibold"
                >
                  退出离线返回联机
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowEndMatchConfirm(false)}
                className="px-4 py-1.5 rounded-lg ms-btn-navy text-xs font-bold"
              >
                继续对局
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowEndMatchConfirm(false);
                  returnLobby();
                }}
                className="px-4 py-1.5 rounded-lg bg-gradient-to-b from-rose-600 to-rose-800 hover:brightness-110 border border-rose-300/70 text-white text-xs font-extrabold shadow-lg"
              >
                确认结束对局
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Auto-Play Active Overlay Banner */}
      {isPlaying && me?.autoPlay && (
        <div
          style={{ top: `${layout.autoPlayTopPx}px` }}
          className={`fixed left-1/2 -translate-x-1/2 z-25 rounded-full ms-card-active text-[#fae2a3] font-bold flex items-center gap-2 max-w-[calc(100vw-1rem)] whitespace-nowrap ${
            layout.isDesktop ? 'px-4 py-1.5 text-xs' : 'px-3 py-1 text-[10px]'
          }`}
        >
          <span>
            {layout.isDesktop
              ? '◆ 已开启自动托管（自动摸切 · 有合法胡牌将自动胡牌）'
              : '◆ 托管中（自动摸切/胡牌）'}
          </span>
          <button
            onClick={() => toggleAutoPlay(false)}
            className="underline text-[#fff7dd] hover:text-white shrink-0"
          >
            取消
          </button>
        </div>
      )}

      {/* AAA Calligraphic Action Callout VFX */}
      {actionBanner && <ActionCallout banner={actionBanner} />}

      {/* Toast Notification */}
      {toast && (
        <div
          style={{ top: `${layout.toastTopPx}px` }}
          className={`fixed left-1/2 -translate-x-1/2 z-50 rounded-xl ms-card-active text-[#fae6b0] font-bold shadow-2xl max-w-[calc(100vw-1.5rem)] text-center ${
            layout.isDesktop ? 'px-4 py-2 text-xs' : 'px-3 py-1 text-[11px]'
          }`}
        >
          ◆ {toast}
        </div>
      )}
    </>
  );
};
