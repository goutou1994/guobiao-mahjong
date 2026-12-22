import React, { useEffect, useState } from 'react';
import { ArrowRight, Bot, Crown, Film, Home, Sparkles, Trophy, Wrench, X } from 'lucide-react';
import { WIND_NAMES, type PlayerView } from '@mahjong/shared';
import { useGameStore } from '../store/gameStore';
import { soundEngine } from '../audio/soundEngine';
import { detectGrandWinFromWinner } from './GrandWinCinema';
import { TileMini } from './TileMini';

function getTierBadge(totalFan: number, topFanPoints: number): {
  label: string;
  gradient: string;
} {
  if (topFanPoints >= 88 || totalFan >= 88) {
    return {
      label: '88番顶番',
      gradient: 'from-[#fff6cc] via-[#facc15] to-[#dc2626]',
    };
  }
  if (topFanPoints >= 64 || totalFan >= 64) {
    return {
      label: '64番大牌',
      gradient: 'from-[#fff1c2] via-[#f59e0b] to-[#b91c1c]',
    };
  }
  if (topFanPoints >= 32 || totalFan >= 32) {
    return {
      label: '高番和牌',
      gradient: 'from-[#fae2a3] via-[#e2a944] to-[#a86a18]',
    };
  }
  if (topFanPoints >= 24 || totalFan >= 24) {
    return {
      label: '大番和牌',
      gradient: 'from-[#e0f2fe] via-[#60a5fa] to-[#2563eb]',
    };
  }
  return {
    label: '和牌计番',
    gradient: 'from-[#fae2a3] to-[#c99233]',
  };
}

export const SettlementModal: React.FC = () => {
  const gameState = useGameStore((s) => s.gameState);
  const grandWinCinema = useGameStore((s) => s.grandWinCinema);
  const setGrandWinCinema = useGameStore((s) => s.setGrandWinCinema);
  const gmPreviewSettlement = useGameStore((s) => s.gmPreviewSettlement);
  const gmPreviewPlayers = useGameStore((s) => s.gmPreviewPlayers);
  const closeGmPreview = useGameStore((s) => s.closeGmPreview);
  const setShowGmModal = useGameStore((s) => s.setShowGmModal);
  const nextRound = useGameStore((s) => s.nextRound);
  const returnLobby = useGameStore((s) => s.returnLobby);
  const joinRoom = useGameStore((s) => s.joinRoom);
  const takeOverBot = useGameStore((s) => s.takeOverBot);
  const playerName = useGameStore((s) => s.playerName);

  const [revealedFans, setRevealedFans] = useState(0);
  const [displayedTotalFan, setDisplayedTotalFan] = useState(0);

  const isGmPreview = gmPreviewSettlement !== null;
  const settlement = isGmPreview ? gmPreviewSettlement : gameState?.roundSettlement ?? null;
  const isEnd = isGmPreview || gameState?.phase === 'round_end' || gameState?.phase === 'match_end';
  const visible = Boolean(isEnd && settlement && !grandWinCinema);

  const activePlayers: (PlayerView | null)[] = isGmPreview && gmPreviewPlayers
    ? gmPreviewPlayers
    : gameState?.players ?? [null, null, null, null];

  // Staged ceremonial fan stamping + rolling total fan counter
  useEffect(() => {
    if (!visible || !settlement || settlement.winners.length === 0) {
      setRevealedFans(0);
      setDisplayedTotalFan(0);
      return;
    }

    const maxFans = Math.max(...settlement.winners.map((w) => w.fanResult.fans.length));
    const targetFan = settlement.winners[0].fanResult.totalFan;

    setRevealedFans(0);
    setDisplayedTotalFan(0);

    let count = 0;
    const fanTimer = setInterval(() => {
      count += 1;
      setRevealedFans(count);
      soundEngine.playFanStamp(count);
      if (count >= maxFans) clearInterval(fanTimer);
    }, 170);

    const startTime = performance.now();
    const rollDuration = Math.min(1250, 480 + maxFans * 110);
    let raf = 0;
    const tickCounter = (now: number) => {
      const t = Math.min(1, (now - startTime) / rollDuration);
      const ease = 1 - Math.pow(1 - t, 3);
      setDisplayedTotalFan(Math.max(1, Math.round(targetFan * ease)));
      if (t < 1) raf = requestAnimationFrame(tickCounter);
    };
    raf = requestAnimationFrame(tickCounter);

    return () => {
      clearInterval(fanTimer);
      cancelAnimationFrame(raf);
    };
  }, [visible, settlement]);

  if (!visible || !settlement) return null;

  const mySeat = gameState?.mySeat ?? null;
  const isHost = mySeat !== null && Boolean(gameState?.players[mySeat]?.isHost);
  const isMatchEnd = !isGmPreview && gameState?.phase === 'match_end';
  const connectedHumanCount = activePlayers.filter(
    (p) => p && !p.isBot && p.connected
  ).length;
  const firstBotSeat = activePlayers.find((p) => p?.isBot)?.seat ?? null;
  const hostOffline = activePlayers.some((p) => p && !p.isBot && p.isHost && !p.connected);

  const rankedPlayers = activePlayers
    .filter((p): p is NonNullable<typeof p> => Boolean(p))
    .map((p) => ({
      ...p,
      delta: settlement.scoreDeltas[p.seat] ?? 0,
      displayScore: isGmPreview ? (settlement.totalScores[p.seat] ?? p.score) : p.score,
    }))
    .sort((a, b) => b.displayScore - a.displayScore);

  const primaryWinner =
    settlement.winners.length > 0
      ? [...settlement.winners].sort((a, b) => b.fanResult.totalFan - a.fanResult.totalFan)[0]
      : undefined;
  const primaryTopPoints = primaryWinner
    ? Math.max(...primaryWinner.fanResult.fans.map((f) => f.points), 0)
    : 0;
  const tier = primaryWinner
    ? getTierBadge(primaryWinner.fanResult.totalFan, primaryTopPoints)
    : null;

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-2.5 sm:p-4 bg-[#030816]/82 backdrop-blur-md">
      <div className="relative w-full max-w-4xl max-h-[92dvh] rounded-2xl ms-panel flex flex-col overflow-hidden">
        {/* Decorative spinning golden sunburst glow behind header */}
        {!settlement.isDraw && (
          <div className="pointer-events-none absolute -top-36 left-1/2 -translate-x-1/2 w-[560px] h-[560px] opacity-25">
            <svg viewBox="0 0 200 200" className="w-full h-full animate-callout-spin">
              {Array.from({ length: 18 }).map((_, i) => (
                <polygon
                  key={i}
                  points="100,100 94,0 106,0"
                  fill="url(#sunGrad)"
                  transform={`rotate(${i * 20} 100 100)`}
                />
              ))}
              <defs>
                <linearGradient id="sunGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#fde047" stopOpacity="0" />
                  <stop offset="100%" stopColor="#f59e0b" stopOpacity="0.9" />
                </linearGradient>
              </defs>
            </svg>
          </div>
        )}

        {/* 四角金色回纹角饰 */}
        <span className="pointer-events-none absolute top-2 left-2 w-5 h-5 border-t-2 border-l-2 border-[#f2cb74]/90 rounded-tl-sm z-10" />
        <span className="pointer-events-none absolute top-2 right-2 w-5 h-5 border-t-2 border-r-2 border-[#f2cb74]/90 rounded-tr-sm z-10" />
        <span className="pointer-events-none absolute bottom-2 left-2 w-5 h-5 border-b-2 border-l-2 border-[#f2cb74]/90 rounded-bl-sm z-10" />
        <span className="pointer-events-none absolute bottom-2 right-2 w-5 h-5 border-b-2 border-r-2 border-[#f2cb74]/90 rounded-br-sm z-10" />

        {/* Ceremonial Header */}
        <div className="relative z-10 px-4 py-3 sm:px-6 sm:py-4 ms-header flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-b from-[#fae2a3] to-[#b57e24] flex items-center justify-center shadow-[0_0_20px_rgba(242,203,116,0.45)] border border-[#fff5d6]">
              <Trophy className="w-5 h-5 text-[#1c1205]" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2
                  className="text-xl sm:text-2xl font-black ms-title-gold tracking-wider"
                  style={{ fontFamily: '"KaiTi", "STKaiti", serif' }}
                >
                  {isMatchEnd
                    ? '比赛结束 · 最终结算'
                    : settlement.isDraw
                      ? `第 ${settlement.roundNumber} 盘 · 荒庄流局`
                      : `第 ${settlement.roundNumber} 盘 · 和牌结算`}
                </h2>
                {tier && (
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-black text-[#1a0d04] bg-gradient-to-r ${tier.gradient} shadow-lg`}
                  >
                    ◆ {tier.label}
                  </span>
                )}
                {isGmPreview && (
                  <span className="px-2 py-0.5 rounded-md bg-rose-700/80 border border-rose-300/60 text-[10px] font-bold text-white">
                    GM 预览
                  </span>
                )}
              </div>
              <p className="text-xs text-[#9cb7de] mt-0.5">
                {WIND_NAMES[settlement.prevalentWind]}风圈 · 计分模式：
                {(gameState?.config.scoringMode ?? 'mcr') === 'mcr'
                  ? '国标标准（底分8）'
                  : '普通包铳模式'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {gameState && !isGmPreview && (
              <span className="text-xs px-3 py-1 rounded-full bg-[#081329] text-[#fae2a3] border border-[#d4a955]/45 font-bold">
                第 {gameState.roundNumber} / {gameState.totalRounds} 盘
              </span>
            )}
            {isGmPreview && (
              <button
                onClick={closeGmPreview}
                className="p-1.5 rounded-lg text-[#9cb7de] hover:text-[#fff4d4] hover:bg-[#193366]"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>
        </div>

        {/* Body */}
        <div className="relative z-10 flex-1 overflow-y-auto p-3.5 sm:p-6 space-y-4 sm:space-y-5">
          {settlement.isDraw ? (
            <div className="py-10 text-center rounded-2xl ms-card space-y-2">
              <div
                className="text-3xl font-black ms-title-gold tracking-widest"
                style={{ fontFamily: '"KaiTi", "STKaiti", serif' }}
              >
                荒庄流局
              </div>
              <div className="text-xs text-[#9cb7de]">
                牌墙已摸空，本盘各家不计分 · 牌桌上已亮出四家手牌供复盘参考
              </div>
            </div>
          ) : (
            settlement.winners.map((w, wIdx) => {
              const winnerPlayer = activePlayers[w.seat];
              const fromPlayer = w.fromSeat !== null ? activePlayers[w.fromSeat] : null;
              const grandCandidate = detectGrandWinFromWinner(
                w,
                winnerPlayer?.name ?? `座位${w.seat + 1}`,
                winnerPlayer?.avatar,
                winnerPlayer?.tileTheme
              );

              return (
                <div
                  key={w.seat}
                  className="relative p-5 rounded-2xl ms-card-active overflow-hidden space-y-4"
                >
                  {/* Winner Spotlight Header */}
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-3.5">
                      <div className="relative">
                        <div className="w-14 h-14 rounded-2xl overflow-hidden bg-[#081329] border-2 border-[#fae2a3] shadow-[0_0_20px_rgba(250,226,163,0.45)] flex items-center justify-center">
                          {winnerPlayer?.avatar ? (
                            <img
                              src={winnerPlayer.avatar}
                              alt={winnerPlayer.name}
                              className="w-full h-full object-cover"
                            />
                          ) : winnerPlayer?.isBot ? (
                            <Bot className="w-6 h-6 text-[#9ec5ff]" />
                          ) : (
                            <span className="text-xl font-black text-[#fae2a3]">
                              {(winnerPlayer?.name ?? '和').slice(0, 1)}
                            </span>
                          )}
                        </div>
                        <Crown className="w-4 h-4 text-[#fde047] absolute -top-2 -right-1.5 drop-shadow" />
                      </div>

                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="px-2.5 py-0.5 rounded-full bg-gradient-to-b from-[#fae2a3] to-[#c99233] text-[#1c1205] text-xs font-black shadow">
                            {w.isSelfDraw ? '自摸和牌' : '点炮和牌'}
                          </span>
                          <span className="text-lg font-black text-[#fff7e2] tracking-wide">
                            {winnerPlayer?.name ?? `座位${w.seat + 1}`}
                          </span>
                          {!w.isSelfDraw && fromPlayer && (
                            <span className="text-xs px-2 py-0.5 rounded bg-rose-950/75 border border-rose-400/40 text-rose-200">
                              放铳：{fromPlayer.name}
                            </span>
                          )}
                        </div>

                        {grandCandidate && (
                          <button
                            onClick={() => setGrandWinCinema({ ...grandCandidate, id: Date.now() })}
                            className="mt-1.5 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#1a376e]/90 hover:bg-[#244a91] border border-[#f2cb74]/60 text-[11px] font-bold text-[#fae2a3] transition-colors"
                          >
                            <Film className="w-3 h-3" />
                            <span>重播「{grandCandidate.topFan.name}」专属演出</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Rolling Monumental Fan Counter */}
                    <div className="px-4 py-2 rounded-2xl bg-[#071126]/85 border border-[#e5c176]/55 text-right shadow-inner">
                      <div className="flex items-baseline justify-end gap-1">
                        <span
                          className="text-4xl font-black ms-title-gold tabular-nums leading-none"
                          style={{
                            filter: 'drop-shadow(0 0 12px rgba(242,203,116,0.45))',
                          }}
                        >
                          {wIdx === 0 ? displayedTotalFan : w.fanResult.totalFan}
                        </span>
                        <span className="text-sm font-black text-[#fae2a3]">番</span>
                      </div>
                      <div className="text-[11px] text-[#9cb7de] mt-0.5">
                        牌型 {w.fanResult.baseFan} 番 + 花牌 {w.fanResult.flowerFan} 番
                      </div>
                    </div>
                  </div>

                  {/* Winning Hand Showcase Strip */}
                  <div className="p-3 rounded-xl bg-[#061024]/85 border border-[#d4a955]/30 flex flex-wrap items-center gap-2">
                    {w.melds.map((m, mi) => (
                      <div
                        key={mi}
                        className="flex items-center gap-0.5 p-1 rounded-lg bg-[#0d1e40] border border-[#d4a955]/35"
                      >
                        {m.tileKinds.map((k, ti) => (
                          <TileMini
                            key={ti}
                            kind={k}
                            size="xs"
                            themeOverride={winnerPlayer?.tileTheme}
                          />
                        ))}
                      </div>
                    ))}
                    <div className="flex items-center gap-0.5 flex-wrap">
                      {w.handTiles.map((t, idx) => (
                        <TileMini
                          key={`${t.id}_${idx}`}
                          kind={t.kind}
                          size="md"
                          highlight={t.kind === w.winTile}
                          themeOverride={winnerPlayer?.tileTheme}
                        />
                      ))}
                    </div>
                    {w.flowers.length > 0 && (
                      <div className="flex items-center gap-0.5 pl-2.5 border-l border-[#d4a955]/40">
                        {w.flowers.map((f, idx) => (
                          <TileMini
                            key={`${f.id}_${idx}`}
                            kind={f.kind}
                            size="xs"
                            themeOverride={winnerPlayer?.tileTheme}
                          />
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Ceremonial Stamping Fan Cards */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {w.fanResult.fans.slice(0, Math.max(1, revealedFans)).map((f) => {
                      const isBig = f.points >= 24;
                      return (
                        <div
                          key={f.id}
                          className={`animate-fan-stamp px-3 py-2 rounded-xl border flex items-center justify-between gap-2 ${
                            isBig
                              ? 'bg-gradient-to-r from-[#3b2209]/90 via-[#2a1d0c]/90 to-[#16274d]/90 border-[#fae2a3]/80 shadow-[0_0_16px_rgba(250,226,163,0.22)]'
                              : 'bg-[#08152f]/90 border-[#d4a955]/38'
                          }`}
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            {isBig && <Sparkles className="w-3.5 h-3.5 text-[#fde047] shrink-0" />}
                            <span
                              className={`text-sm font-black truncate ${
                                isBig ? 'ms-title-gold' : 'text-[#fff5dc]'
                              }`}
                              style={{ fontFamily: '"KaiTi", "STKaiti", serif' }}
                            >
                              {f.name}
                            </span>
                            {f.count > 1 && (
                              <span className="text-[11px] text-[#9cb7de]">×{f.count}</span>
                            )}
                          </div>
                          <span className="text-xs font-black text-[#fae2a3] shrink-0">
                            +{f.points * f.count}番
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}

          {/* Ceremonial 4-Player Scoreboard */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-bold text-[#f3d68f]">
              <span>◆ {isMatchEnd ? '最终积分榜' : '本盘得分与总分'}</span>
              <div className="flex-1 ms-divider" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {rankedPlayers.map((p, rankIdx) => (
                <div
                  key={p.seat}
                  className={`p-3 rounded-xl flex items-center justify-between ${
                    rankIdx === 0 ? 'ms-card-active' : 'ms-card'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className={`w-7 h-7 rounded-full text-xs font-black flex items-center justify-center shrink-0 ${
                        rankIdx === 0
                          ? 'bg-gradient-to-b from-[#fae2a3] to-[#c99233] text-[#1c1205] shadow'
                          : 'bg-[#081329] border border-[#d4a955]/35 text-[#c8d8f0]'
                      }`}
                    >
                      {rankIdx + 1}
                    </span>
                    <div className="w-9 h-9 rounded-lg overflow-hidden bg-[#071126] border border-[#d4a955]/50 flex items-center justify-center shrink-0">
                      {p.avatar ? (
                        <img src={p.avatar} alt={p.name} className="w-full h-full object-cover" />
                      ) : p.isBot ? (
                        <Bot className="w-4 h-4 text-[#9ec5ff]" />
                      ) : (
                        <span className="text-xs font-bold text-[#fae2a3]">
                          {p.name.slice(0, 1)}
                        </span>
                      )}
                    </div>
                    <div>
                      <div className="text-sm font-bold text-[#fff6e0]">
                        {p.name}{' '}
                        <span className="text-[11px] font-normal text-[#9cb7de]">
                          ({WIND_NAMES[p.seatWind]}风)
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-base font-black text-[#fae2a3] tabular-nums">
                      {p.displayScore} 分
                    </div>
                    <div
                      className={`text-xs font-extrabold tabular-nums ${
                        p.delta > 0
                          ? 'text-[#6ee7b7]'
                          : p.delta < 0
                            ? 'text-rose-400'
                            : 'text-[#8aa6d0]'
                      }`}
                    >
                      {p.delta > 0 ? `+${p.delta}` : p.delta}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="relative z-10 px-4 py-3 sm:px-6 sm:py-4 border-t border-[#d4a955]/25 bg-[#081329]/88 flex items-center justify-end gap-2.5 sm:gap-3">
          {isGmPreview ? (
            <>
              <button
                onClick={() => {
                  closeGmPreview();
                  setShowGmModal(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl ms-btn-navy text-xs font-bold"
              >
                <Wrench className="w-4 h-4 text-[#f2cb74]" />
                <span>返回 GM 调试台</span>
              </button>
              <button
                onClick={closeGmPreview}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl ms-btn-gold font-black text-sm"
              >
                <span>关闭预览</span>
              </button>
            </>
          ) : isHost ? (
            <>
              <button
                onClick={returnLobby}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl ms-btn-navy text-xs font-bold"
              >
                <Home className="w-4 h-4 text-[#f2cb74]" />
                <span>返回大厅</span>
              </button>
              {!isMatchEnd && (
                <button
                  onClick={nextRound}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl ms-btn-gold font-black text-sm"
                >
                  <span>开启下一盘</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}
            </>
          ) : (
            <>
              {mySeat === null && connectedHumanCount === 0 && (
                <button
                  onClick={() => joinRoom(playerName || '麻友')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl ms-btn-gold font-black text-xs"
                >
                  <Home className="w-4 h-4" />
                  <span>进入准备大厅</span>
                </button>
              )}
              {mySeat === null && connectedHumanCount > 0 && firstBotSeat !== null && (
                <button
                  onClick={() => takeOverBot(firstBotSeat, playerName || '麻友')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl ms-btn-navy text-xs font-bold"
                >
                  <Bot className="w-4 h-4 text-[#9ec5ff]" />
                  <span>顶替 AI 入座</span>
                </button>
              )}
              <span className="text-xs text-[#9cb7de]">
                {mySeat === null && connectedHumanCount === 0
                  ? '房主已离线，可进入准备大厅重新开局'
                  : mySeat !== null && hostOffline
                    ? '房主已离线，稍后将自动移交房主...'
                    : isMatchEnd
                      ? '等待房主返回大厅...'
                      : '等待房主开启下一盘...'}
              </span>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
