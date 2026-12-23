import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  Bot,
  Camera,
  Check,
  Copy,
  Crown,
  Download,
  Library,
  Link2,
  Maximize2,
  Minimize2,
  Play,
  Plus,
  RefreshCw,
  Settings2,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  Wand2,
  Wifi,
  WifiOff,
  Wrench,
} from 'lucide-react';
import { WIND_NAMES, type MatchLength, type ScoringMode, type ThemeCatalogItem } from '@mahjong/shared';
import { CLASSIC_BACK_PRESETS, useGameStore } from '../store/gameStore';
import { useFullscreen } from '../hooks/useFullscreen';
import { usePwaInstall } from '../hooks/usePwaInstall';
import { tileThemeManager } from '../three/themes/themeManager';
import { processAvatarFile } from '../utils/avatarUpload';
import { TileMini } from './TileMini';

const subscribeThemes = (cb: () => void) => tileThemeManager.subscribe(cb);
const getThemeVersion = () => tileThemeManager.getVersion();

export const LobbyView: React.FC = () => {
  const gameState = useGameStore((s) => s.gameState);
  const connected = useGameStore((s) => s.connected);
  const offlineMode = useGameStore((s) => s.offlineMode);
  const startOfflineGame = useGameStore((s) => s.startOfflineGame);
  const exitOfflineMode = useGameStore((s) => s.exitOfflineMode);
  const updateOfflineName = useGameStore((s) => s.updateOfflineName);
  const updatePlayerName = useGameStore((s) => s.updatePlayerName);
  const playerName = useGameStore((s) => s.playerName);
  const playerAvatar = useGameStore((s) => s.playerAvatar);
  const setPlayerAvatar = useGameStore((s) => s.setPlayerAvatar);
  const tileTheme = useGameStore((s) => s.tileTheme);
  const setTileTheme = useGameStore((s) => s.setTileTheme);
  const recentTileThemes = useGameStore((s) => s.recentTileThemes);
  const openThemeLibrary = useGameStore((s) => s.openThemeLibrary);
  const customBackColor = useGameStore((s) => s.customBackColor);
  const setCustomBackColor = useGameStore((s) => s.setCustomBackColor);
  const joinRoom = useGameStore((s) => s.joinRoom);
  const updateConfig = useGameStore((s) => s.updateConfig);
  const addBot = useGameStore((s) => s.addBot);
  const removeBot = useGameStore((s) => s.removeBot);
  const kickOffline = useGameStore((s) => s.kickOffline);
  const startGame = useGameStore((s) => s.startGame);
  const rotateInvite = useGameStore((s) => s.rotateInvite);
  const setShowGmModal = useGameStore((s) => s.setShowGmModal);
  const showToast = useGameStore((s) => s.showToast);

  const { isFullscreen, toggleFullscreen } = useFullscreen();
  const { canInstall, promptInstall } = usePwaInstall();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [nameInput, setNameInput] = useState(
    playerName || `牌友${Math.floor(Math.random() * 90 + 10)}`
  );
  const [offlineNameInput, setOfflineNameInput] = useState(playerName || '玩家');
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);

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

  const currentMeName =
    gameState && gameState.mySeat !== null ? gameState.players[gameState.mySeat]?.name : undefined;
  useEffect(() => {
    if (offlineMode && currentMeName) {
      setOfflineNameInput(currentMeName);
    } else if (!offlineMode && currentMeName) {
      setNameInput(currentMeName);
    }
  }, [offlineMode, currentMeName]);

  if (!gameState || gameState.phase !== 'lobby') return null;

  const mySeat = gameState.mySeat;
  const me = mySeat !== null ? gameState.players[mySeat] : null;
  const isHost = Boolean(me?.isHost);
  const seatedCount = gameState.players.filter(Boolean).length;
  const cfg = gameState.config;

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await processAvatarFile(file);
      setPlayerAvatar(dataUrl);
      showToast('头像已更新！');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '头像上传失败');
    }
  };

  const copyAddress = async (url: string, label = '局域网地址') => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrl(url);
      showToast(`已复制${label}：${url}`);
      setTimeout(() => setCopiedUrl(null), 1800);
    } catch {
      showToast('复制失败，请手动选中复制');
    }
  };

  const inviteGate = gameState.inviteGate;
  const fullInviteUrl =
    inviteGate?.enabled && inviteGate.invitePath
      ? `${window.location.origin}${inviteGate.invitePath}`
      : null;

  const formatExpiry = (expiresAt: number | null | undefined): string => {
    if (!expiresAt) return '长期有效';
    const remainMs = expiresAt - Date.now();
    if (remainMs <= 0) return '已过期（请更换）';
    const mins = Math.ceil(remainMs / 60000);
    if (mins < 60) return `剩余 ${mins} 分钟`;
    const hours = Math.floor(mins / 60);
    const remMins = mins % 60;
    return remMins > 0 ? `剩余 ${hours}h ${remMins}m` : `剩余 ${hours} 小时`;
  };

  const renderSwitch = (checked: boolean, disabled: boolean, onToggle: () => void) => (
    <button
      type="button"
      disabled={disabled}
      onClick={onToggle}
      className={`w-10 h-5 rounded-full transition-all relative shrink-0 border ${
        checked
          ? 'bg-gradient-to-r from-[#e5bc65] to-[#b9862c] border-[#fae3a8]/70 shadow-[0_0_10px_rgba(229,188,101,0.35)]'
          : 'bg-[#0b1730] border-[#385380]'
      } ${disabled ? 'opacity-55 cursor-default' : 'cursor-pointer'}`}
    >
      <span
        className={`absolute top-0.5 w-3.5 h-3.5 rounded-full transition-transform shadow ${
          checked ? 'left-5 bg-[#fffdf7]' : 'left-0.5 bg-[#7a97c4]'
        }`}
      />
    </button>
  );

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
      showToast('正在安装「中国国标麻将」到您的设备...');
    }
  };

  return (
    <div className="fixed inset-0 z-20 overflow-y-auto overscroll-contain bg-[#040a18]/72 backdrop-blur-sm pt-[54px] pb-3 px-2.5 sm:pt-[58px] sm:pb-4 sm:px-4">
      <div className="min-h-full flex items-start sm:items-center justify-center">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleAvatarChange}
        className="hidden"
      />

      <div className="relative w-full max-w-5xl rounded-2xl ms-panel overflow-hidden my-auto">
        {/* 雀魂风四角金色回纹角饰 */}
        <span className="pointer-events-none absolute top-2 left-2 w-4 h-4 border-t-2 border-l-2 border-[#e5c176]/80 rounded-tl-sm" />
        <span className="pointer-events-none absolute top-2 right-2 w-4 h-4 border-t-2 border-r-2 border-[#e5c176]/80 rounded-tr-sm" />
        <span className="pointer-events-none absolute bottom-2 left-2 w-4 h-4 border-b-2 border-l-2 border-[#e5c176]/80 rounded-bl-sm" />
        <span className="pointer-events-none absolute bottom-2 right-2 w-4 h-4 border-b-2 border-r-2 border-[#e5c176]/80 rounded-br-sm" />

        {/* Header */}
        <div className="px-4 py-2 sm:px-5 sm:py-2.5 ms-header flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1
                className="text-base sm:text-lg font-black tracking-wider ms-title-gold"
                style={{ fontFamily: '"KaiTi", "STKaiti", "Songti SC", "Microsoft YaHei", serif' }}
              >
                中国国标麻将
              </h1>
            </div>
            <p className="text-[10px] sm:text-[11px] text-[#9cb7de]">
              8 番起和（花牌不计入起和）· 完整 81 番计番
            </p>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2 text-xs flex-wrap">
            {canInstall && (
              <button
                type="button"
                onClick={handleInstallPwa}
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-full ms-btn-gold font-extrabold"
              >
                <Download className="w-3.5 h-3.5" />
                <span>安装应用</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleToggleFullscreen}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#12264d] hover:bg-[#1a366b] border border-[#d4a955]/45 text-[#fae2a6] font-semibold transition-colors"
            >
              {isFullscreen ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
              <span>{isFullscreen ? '退出全屏' : '全屏'}</span>
            </button>
            {gameState.gmMode && !offlineMode && (
              <button
                onClick={() => setShowGmModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-gradient-to-b from-rose-600 to-rose-900 hover:brightness-110 border border-[#fae2a3]/80 text-[#fff6e0] font-black shadow"
              >
                <Wrench className="w-3.5 h-3.5 text-[#fae2a3]" />
                <span>GM 调试台</span>
              </button>
            )}
            {offlineMode ? (
              <>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-emerald-400/50 bg-emerald-950/70 text-emerald-200 font-semibold">
                  <WifiOff className="w-3.5 h-3.5" />
                  离线单机 · 出牌不限时
                </span>
                <button
                  type="button"
                  onClick={exitOfflineMode}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#12264d] hover:bg-[#1a366b] border border-[#d4a955]/45 text-[#fae2a6] font-semibold transition-colors"
                >
                  <Wifi className="w-3.5 h-3.5" />
                  <span>返回联机大厅</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => startOfflineGame(me?.name ?? nameInput)}
                  title="无需联网，进入本地离线单机开房界面（3 AI · 无倒计时限制）"
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-950/80 hover:bg-emerald-900/90 border border-emerald-400/55 text-emerald-100 font-bold transition-colors"
                >
                  <WifiOff className="w-3.5 h-3.5 text-emerald-300" />
                  <span>离线单机模式</span>
                </button>
                <span
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border font-semibold ${
                    connected
                      ? 'border-[#e5c176]/45 bg-[#16305c]/80 text-[#fae2a6]'
                      : 'border-rose-400/50 bg-rose-950/60 text-rose-200'
                  }`}
                >
                  <Wifi className="w-3.5 h-3.5" />
                  {connected ? '已连接' : '重连中...'}
                </span>
              </>
            )}
          </div>
        </div>

        <div className="p-3 sm:p-3.5 grid grid-cols-1 lg:grid-cols-12 gap-3 sm:gap-3.5">
          {/* Left: Join, Seats, Tile Style & LAN Invite (7 cols) */}
          <div className="lg:col-span-7 space-y-2.5">
            {/* Join / Avatar Profile Bar */}
            {mySeat === null ? (
              <div className="p-2.5 rounded-xl ms-card flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  title="上传自定义头像"
                  className="relative w-10 h-10 rounded-xl overflow-hidden bg-[#0a162e] border-2 border-dashed border-[#e5c176]/70 hover:border-[#fae2a3] flex items-center justify-center shrink-0 group transition-colors"
                >
                  {playerAvatar ? (
                    <img src={playerAvatar} alt="头像" className="w-full h-full object-cover" />
                  ) : (
                    <Camera className="w-5 h-5 text-[#e5c176]" />
                  )}
                  <span className="absolute inset-0 bg-[#050d1e]/65 opacity-0 group-hover:opacity-100 flex items-center justify-center text-[10px] font-bold text-[#fae2a3] transition-opacity">
                    换头像
                  </span>
                </button>
                <input
                  type="text"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && joinRoom(nameInput)}
                  maxLength={14}
                  placeholder="输入你的昵称"
                  className="flex-1 min-w-[140px] px-3.5 py-2 rounded-lg bg-[#071126] border border-[#d4a955]/40 text-[#f8f1e0] text-sm placeholder:text-[#6e8ab5] focus:outline-none focus:border-[#f5d58c]"
                />
                <button
                  onClick={() => joinRoom(nameInput)}
                  className="px-5 py-2 rounded-lg ms-btn-gold font-extrabold text-sm tracking-wide"
                >
                  入座
                </button>
              </div>
            ) : (
              <div className="px-3 py-2 rounded-xl ms-card-active flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    title="点击上传或更换头像"
                    className="relative w-9 h-9 rounded-xl overflow-hidden bg-[#09152c] border-2 border-[#e5c176]/80 flex items-center justify-center group shrink-0 shadow-[0_0_12px_rgba(229,193,118,0.28)]"
                  >
                    {me?.avatar || playerAvatar ? (
                      <img
                        src={me?.avatar || playerAvatar || ''}
                        alt="我的头像"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Camera className="w-4 h-4 text-[#e5c176]" />
                    )}
                    <span className="absolute inset-0 bg-[#050d1e]/65 opacity-0 group-hover:opacity-100 flex items-center justify-center text-[10px] font-bold text-[#fae2a3] transition-opacity">
                      更换
                    </span>
                  </button>
                  <div className="text-xs min-w-0 flex-1">
                    {offlineMode ? (
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <input
                          type="text"
                          value={offlineNameInput}
                          onChange={(e) => setOfflineNameInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && offlineNameInput.trim()) {
                              updateOfflineName(offlineNameInput);
                              showToast('昵称已更新！');
                            }
                          }}
                          maxLength={14}
                          placeholder="输入昵称"
                          className="w-32 sm:w-40 px-2.5 py-1 rounded-lg bg-[#071126] border border-[#d4a955]/45 text-[#fff5dc] text-xs font-bold placeholder:text-[#6e8ab5] focus:outline-none focus:border-[#f5d58c]"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (!offlineNameInput.trim()) return;
                            updateOfflineName(offlineNameInput);
                            showToast('昵称已更新！');
                          }}
                          className="px-2.5 py-1 rounded-lg ms-btn-navy text-[11px] font-bold text-[#fae2a3]"
                        >
                          改名
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <input
                          type="text"
                          value={nameInput}
                          onChange={(e) => setNameInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && nameInput.trim()) {
                              if (updatePlayerName(nameInput)) showToast('昵称已更新！');
                            }
                          }}
                          maxLength={14}
                          placeholder="输入昵称"
                          className="w-32 sm:w-40 px-2.5 py-1 rounded-lg bg-[#071126] border border-[#d4a955]/45 text-[#fff5dc] text-xs font-bold placeholder:text-[#6e8ab5] focus:outline-none focus:border-[#f5d58c]"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (!nameInput.trim()) return;
                            if (updatePlayerName(nameInput)) showToast('昵称已更新！');
                          }}
                          className="px-2.5 py-1 rounded-lg ms-btn-navy text-[11px] font-bold text-[#fae2a3]"
                        >
                          改名
                        </button>
                      </div>
                    )}
                    <div className="text-[#9cb7de] mt-0.5">
                      昵称与头像可随时修改，牌局内四家实时可见
                    </div>
                  </div>
                </div>
                {(me?.avatar || playerAvatar) && (
                  <button
                    type="button"
                    onClick={() => setPlayerAvatar(null)}
                    className="text-[11px] text-[#9cb7de] hover:text-rose-300 px-2 py-1 rounded hover:bg-[#0d1d3d]"
                  >
                    清除头像
                  </button>
                )}
              </div>
            )}

            {/* 4 Seat Cards */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <div className="flex items-center gap-1.5 text-xs sm:text-sm font-bold text-[#f3dfb0]">
                  <Users className="w-4 h-4 text-[#e5c176]" />
                  <span>牌桌席位 ({seatedCount} / 4)</span>
                </div>
                {isHost && !offlineMode && seatedCount < 4 && (
                  <button
                    onClick={addBot}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg ms-btn-navy text-xs font-bold"
                  >
                    <Plus className="w-3.5 h-3.5 text-[#f0ce7e]" />
                    <span>添加 AI 补位</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {[0, 1, 2, 3].map((seatIdx) => {
                  const p = gameState.players[seatIdx];
                  const isMe = mySeat === seatIdx;
                  return (
                    <div
                      key={seatIdx}
                      className={`p-2 rounded-xl transition-all flex items-center justify-between ${
                        p
                          ? isMe
                            ? 'ms-card-active'
                            : 'ms-card'
                          : 'bg-[#081329]/55 border border-dashed border-[#345082]/70'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <div
                          className={`relative w-9 h-9 rounded-lg overflow-hidden flex items-center justify-center font-bold text-xs shrink-0 border ${
                            p
                              ? p.isBot
                                ? 'bg-gradient-to-br from-[#213a6e] to-[#0e1e40] text-[#9ec5ff] border-[#6b95d6]/55'
                                : 'bg-gradient-to-br from-[#2a4a82] to-[#12244a] text-[#fae2a3] border-[#e5c176]/75'
                              : 'bg-[#0b1936] text-[#4c6999] border-[#27406e]'
                          }`}
                        >
                          {p?.avatar ? (
                            <img src={p.avatar} alt={p.name} className="w-full h-full object-cover" />
                          ) : p?.isBot ? (
                            <Bot className="w-5 h-5" />
                          ) : (
                            WIND_NAMES[seatIdx]
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-bold text-sm text-[#fff6e0] truncate">
                              {p ? p.name : '虚位以待'}
                            </span>
                            {p?.isHost && (
                              <Crown className="w-3.5 h-3.5 text-[#f5cf72] shrink-0" />
                            )}
                            {isMe && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#d9a84e]/25 border border-[#e5c176]/45 text-[#fae2a3] font-bold">
                                我
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-[#8eaad4] mt-0.5 flex items-center gap-1.5">
                            <span>
                              {p
                                ? p.isBot
                                  ? 'AI 玩家'
                                  : p.connected
                                    ? `${WIND_NAMES[seatIdx]}位 · 就绪`
                                    : '已离线'
                                : '可邀好友或添加 AI'}
                            </span>
                            {p && (
                              <span
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#071126]/90 border border-[#d4a955]/30 text-[10px] text-[#e8d5a8]"
                                title="该玩家的个人麻将风格"
                              >
                                <span
                                  className="w-2 h-2 rounded-full"
                                  style={{
                                    backgroundColor:
                                      p.tileTheme === 'classic'
                                        ? p.customBackColor
                                        : (tileThemeManager.getThemeMeta(p.tileTheme)?.swatch ?? '#16805f'),
                                  }}
                                />
                                {p.tileTheme === 'classic'
                                  ? '原版'
                                  : (tileThemeManager.getThemeMeta(p.tileTheme)?.shortName ?? '原版')}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {isHost && !offlineMode && p?.isBot && (
                        <button
                          onClick={() => removeBot(seatIdx)}
                          title="移除机器人"
                          className="p-1.5 rounded-lg text-[#7a97c4] hover:text-rose-300 hover:bg-rose-950/50 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                      {isHost && p && !p.isBot && !p.isHost && !p.connected && (
                        <button
                          onClick={() => kickOffline(seatIdx)}
                          title="移出离线玩家"
                          className="p-1.5 rounded-lg text-[#7a97c4] hover:text-rose-300 hover:bg-rose-950/50 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Personal Tile Theme Library Quick Bar + Modal Trigger */}
            <div className="p-2.5 rounded-xl ms-card space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#f3d68f] shrink-0">
                    <Sparkles className="w-3.5 h-3.5 text-[#f5cf72]" />
                    <span>我的麻将主题</span>
                  </div>
                  <div className="hidden sm:flex items-center gap-1">
                    {tileTheme === 'classic' && (
                      <div
                        title={`当前原版牌背颜色：${customBackColor}`}
                        className="w-5 h-7 rounded-[3px] border border-[#f5d58c]/65 shadow-md shrink-0"
                        style={{
                          background: `linear-gradient(145deg, ${customBackColor}, #081224 140%)`,
                        }}
                      />
                    )}
                    <TileMini kind={18} size="xs" />
                    <TileMini kind={9} size="xs" />
                    <TileMini kind={31} size="xs" />
                    <TileMini kind={33} size="xs" />
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => openThemeLibrary('library')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#163160] hover:bg-[#1f4280] border border-[#d4a955]/50 text-[11px] font-bold text-[#fce4a6] transition-colors"
                  >
                    <Library className="w-3.5 h-3.5" />
                    <span>主题库 ({themeCatalog.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openThemeLibrary('create')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg ms-btn-gold text-[11px] font-extrabold"
                  >
                    <Wand2 className="w-3.5 h-3.5" />
                    <span>AI 创作</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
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
                      onClick={() => setTileTheme(t.id)}
                      className={`px-2 py-1.5 rounded-xl border text-left transition-all flex items-center gap-1.5 ${
                        active
                          ? 'bg-[#1c3b70] border-[#f2cb74] ring-1 ring-[#f2cb74]/50 text-[#fff8e6] shadow-[0_0_12px_rgba(242,203,116,0.2)]'
                          : 'bg-[#09162f]/80 border-[#2e4878] text-[#b4cbed] hover:border-[#d4a955]/60'
                      }`}
                    >
                      <span
                        className="w-3.5 h-3.5 rounded-full shrink-0 border border-white/50 shadow-sm"
                        style={{ background: swatchBg }}
                      />
                      <span className="text-xs font-bold truncate">
                        {t.id === 'classic' ? '原版' : t.shortName}
                      </span>
                    </button>
                  );
                })}
              </div>

              {tileTheme === 'classic' && (
                <div className="pt-2 border-t border-[#d4a955]/20 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[11px] text-[#d9c79e] font-semibold mr-1">
                      原版牌背颜色：
                    </span>
                    {CLASSIC_BACK_PRESETS.map((preset) => {
                      const isSel =
                        customBackColor.toLowerCase() === preset.hex.toLowerCase();
                      return (
                        <button
                          key={preset.hex}
                          type="button"
                          title={preset.name}
                          onClick={() => setCustomBackColor(preset.hex)}
                          className={`w-5 h-5 rounded-full border transition-transform ${
                            isSel
                              ? 'border-[#fff7dd] scale-115 ring-2 ring-[#e8be66]'
                              : 'border-white/30 hover:scale-110'
                          }`}
                          style={{ backgroundColor: preset.hex }}
                        />
                      );
                    })}
                  </div>

                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#081329] border border-[#d4a955]/40 hover:border-[#f2cb74] cursor-pointer text-[11px] text-[#f3e5c3]">
                    <input
                      type="color"
                      value={customBackColor}
                      onChange={(e) => setCustomBackColor(e.target.value)}
                      className="w-4 h-4 rounded cursor-pointer bg-transparent border-0 p-0"
                    />
                    <span>自由调色</span>
                    <span className="font-mono text-[10px] text-[#9cb7de] uppercase">
                      {customBackColor}
                    </span>
                  </label>
                </div>
              )}
            </div>

            {/* Invite Gate Box / LAN Invite Box (hidden in Offline Mode) */}
            {offlineMode ? (
              <div className="px-3.5 py-2.5 rounded-xl bg-emerald-950/45 border border-emerald-400/35 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-100">
                <div className="flex items-center gap-2">
                  <WifiOff className="w-4 h-4 text-emerald-300 shrink-0" />
                  <span>当前为单机模式：已自动补齐 3 位 AI，不限时，调整规则后即可开局。</span>
                </div>
              </div>
            ) : inviteGate?.enabled ? (
              <div className="px-3.5 py-3 rounded-xl bg-[#071124]/90 border border-[#e5c176]/40 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#fae09e]">
                    <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>私密邀请门禁已开启</span>
                  </div>
                  <div className="flex items-center gap-2 text-[11px] text-[#9cb7de]">
                    <span>
                      已激活 {inviteGate.activationsUsed ?? 0}
                      {inviteGate.maxActivations && inviteGate.maxActivations > 0
                        ? ` / ${inviteGate.maxActivations}`
                        : ''}{' '}
                      台设备
                    </span>
                    <span className="opacity-40">·</span>
                    <span>{formatExpiry(inviteGate.expiresAt)}</span>
                  </div>
                </div>

                {isHost && fullInviteUrl ? (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex-1 min-w-[180px] px-2.5 py-1.5 rounded-lg bg-[#050c1b] border border-[#2a4575] text-[11px] text-[#d6e4fb] font-mono truncate select-all">
                        {fullInviteUrl}
                      </div>
                      <button
                        type="button"
                        onClick={() => copyAddress(fullInviteUrl, '私密邀请链接')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg ms-btn-gold text-xs font-extrabold shrink-0"
                      >
                        {copiedUrl === fullInviteUrl ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <Link2 className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedUrl === fullInviteUrl ? '已复制' : '复制邀请链接'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={rotateInvite}
                        title="生成新链接并使旧链接立即对新访客失效（不影响已入座好友）"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#12264d] hover:bg-[#1a366b] border border-[#d4a955]/35 text-xs text-[#f6dd9c] font-semibold transition-colors shrink-0"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>更换链接</span>
                      </button>
                    </div>
                    <p className="text-[10px] text-[#84a2ce]">
                      好友点击此链接即可加入大厅；更换链接不会影响已入座好友。
                    </p>
                  </div>
                ) : (
                  <p className="text-[11px] text-[#8faad4]">
                    仅房主可查看与更换私密邀请链接；如需拉新好友，请由房主复制链接分享。
                  </p>
                )}
              </div>
            ) : (
              gameState.serverAddresses.length > 0 && (
                <div className="px-3.5 py-2.5 rounded-xl bg-[#071124]/85 border border-[#d4a955]/25 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-[#9cb7de]">局域网联机入口：</span>
                  <div className="flex flex-wrap gap-1.5">
                    {gameState.serverAddresses.map((url) => (
                      <button
                        key={url}
                        onClick={() => copyAddress(url)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#12264d] hover:bg-[#1a366b] border border-[#d4a955]/30 text-xs text-[#fae2a3] font-mono transition-colors"
                      >
                        <span>{url}</span>
                        {copiedUrl === url ? (
                          <Check className="w-3.5 h-3.5 text-emerald-300" />
                        ) : (
                          <Copy className="w-3.5 h-3.5 text-[#c7a55b]" />
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )
            )}
          </div>

          {/* Right: Room Rules & Host Config (5 cols) */}
          <div className="lg:col-span-5 flex flex-col justify-between p-3 rounded-xl ms-card space-y-2">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-[#f3d68f]">
                <Settings2 className="w-4 h-4 text-[#f5cf72]" />
                <span>房间规则 {!isHost && '（由房主设定）'}</span>
              </div>

              <div className="ms-divider" />

              {/* Scoring Mode */}
              <div>
                <label className="block text-[11px] text-[#9cb7de] font-semibold mb-1">
                  计分模式
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: 'mcr', label: '国标标准', sub: '底分8 · 三家付' },
                      { id: 'simple', label: '普通包铳', sub: '放铳付 · 自摸三家' },
                    ] as Array<{ id: ScoringMode; label: string; sub: string }>
                  ).map((item) => (
                    <button
                      key={item.id}
                      disabled={!isHost}
                      onClick={() => updateConfig({ scoringMode: item.id })}
                      className={`p-2 rounded-xl border text-left transition-all ${
                        cfg.scoringMode === item.id
                          ? 'bg-gradient-to-b from-[#23437a] to-[#152b54] border-[#f2cb74] text-[#fff6dc] shadow-[0_0_12px_rgba(242,203,116,0.18)]'
                          : 'bg-[#081329]/75 border-[#2c4675] text-[#8eaad4] hover:border-[#d4a955]/50'
                      } ${!isHost ? 'cursor-default opacity-80' : ''}`}
                    >
                      <div className="text-xs font-extrabold">{item.label}</div>
                      <div className="text-[10px] opacity-80 mt-0.5">{item.sub}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Match Length */}
              <div>
                <label className="block text-[11px] text-[#9cb7de] font-semibold mb-1">
                  赛制局数
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'single', label: '单盘 (1)' },
                      { id: 'round', label: '一圈 (4)' },
                      { id: 'full', label: '一将 (16)' },
                    ] as Array<{ id: MatchLength; label: string }>
                  ).map((m) => (
                    <button
                      key={m.id}
                      disabled={!isHost}
                      onClick={() => updateConfig({ matchLength: m.id })}
                      className={`py-1 rounded-lg border text-xs font-bold transition-colors ${
                        cfg.matchLength === m.id
                          ? 'bg-[#204078] border-[#f2cb74] text-[#fff4d4]'
                          : 'bg-[#081329]/75 border-[#2c4675] text-[#8eaad4]'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Toggles */}
              <div className="space-y-1.5 pt-1.5 border-t border-[#d4a955]/20">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-[#f3e7ca]">
                      开启 8 张花牌（144 张）
                    </div>
                    <div className="text-[10px] text-[#89a5cf]">每张花牌 1 番，达 8 番起和后加计</div>
                  </div>
                  {renderSwitch(cfg.enableFlowers, !isHost, () =>
                    updateConfig({ enableFlowers: !cfg.enableFlowers })
                  )}
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-[#f3e7ca]">
                      允许「本地牌型推荐」
                    </div>
                    <div className="text-[10px] text-[#89a5cf]">
                      开启后玩家可使用本地算法推荐做牌路线
                    </div>
                  </div>
                  {renderSwitch(cfg.enableRecommender, !isHost, () =>
                    updateConfig({ enableRecommender: !cfg.enableRecommender })
                  )}
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-[#f3e7ca]">
                      允许「复制 AI 军师提示词」
                    </div>
                    <div className="text-[10px] text-[#89a5cf]">
                      开启后玩家可导出局况向外部大模型求助
                    </div>
                  </div>
                  {renderSwitch(cfg.enableAdvisorPrompt, !isHost, () =>
                    updateConfig({ enableAdvisorPrompt: !cfg.enableAdvisorPrompt })
                  )}
                </div>
              </div>

              {/* Timers */}
              <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-[#d4a955]/20">
                <div>
                  <label className="block text-[11px] text-[#9cb7de] mb-1">出牌倒计时</label>
                  <select
                    disabled={!isHost || offlineMode}
                    value={offlineMode ? 0 : cfg.turnTimeoutSec}
                    onChange={(e) => updateConfig({ turnTimeoutSec: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#071126] border border-[#d4a955]/35 text-xs text-[#f6ebd0] focus:outline-none focus:border-[#f2cb74] disabled:opacity-70"
                  >
                    {!offlineMode && (
                      <>
                        <option value={15}>15 秒</option>
                        <option value={30}>30 秒</option>
                        <option value={60}>60 秒</option>
                      </>
                    )}
                    <option value={0}>{offlineMode ? '不限时（离线模式）' : '不限时'}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-[#9cb7de] mb-1">吃碰杠胡响应</label>
                  <select
                    disabled={!isHost || offlineMode}
                    value={offlineMode ? 0 : cfg.claimTimeoutSec}
                    onChange={(e) => updateConfig({ claimTimeoutSec: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#071126] border border-[#d4a955]/35 text-xs text-[#f6ebd0] focus:outline-none focus:border-[#f2cb74] disabled:opacity-70"
                  >
                    {!offlineMode && (
                      <>
                        <option value={10}>10 秒</option>
                        <option value={15}>15 秒</option>
                        <option value={30}>30 秒</option>
                      </>
                    )}
                    <option value={0}>{offlineMode ? '不限时（离线模式）' : '不限时'}</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Start button */}
            <div className="pt-1.5 space-y-1.5">
              {isHost ? (
                <button
                  disabled={seatedCount < 4}
                  onClick={startGame}
                  className={`w-full py-2.5 rounded-xl font-black text-sm tracking-wider flex items-center justify-center gap-2 ${
                    seatedCount === 4
                      ? 'ms-btn-gold'
                      : 'bg-[#122242] border border-[#2a406b] text-[#6d87b0] cursor-not-allowed'
                  }`}
                >
                  <Play className="w-4 h-4 fill-current" />
                  {seatedCount === 4
                    ? offlineMode
                      ? '开始单机对局'
                      : '开始对局'
                    : `还差 ${4 - seatedCount} 人（可添加 AI 补位）`}
                </button>
              ) : (
                <div className="w-full py-2.5 rounded-xl bg-[#071226]/90 border border-[#d4a955]/30 text-center text-xs text-[#9cb7de]">
                  {mySeat === null ? '请先输入昵称入座牌桌' : '等待房主开启对局...'}
                </div>
              )}

              {!offlineMode && (
                <button
                  type="button"
                  onClick={() => startOfflineGame(nameInput)}
                  className="w-full py-2 rounded-xl bg-emerald-950/75 hover:bg-emerald-900/85 border border-emerald-400/45 text-emerald-100 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
                >
                  <WifiOff className="w-3.5 h-3.5 text-emerald-300" />
                  <span>进入离线单机大厅（本地 3 AI · 无计时限制）</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
      </div>
    </div>
  );
};
