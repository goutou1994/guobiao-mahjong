import React from 'react';
import {
  ChevronRight,
  Compass,
  Sparkles,
  AlertTriangle,
  CheckCircle2,
  ArrowUpRight,
} from 'lucide-react';
import { tileKindToZh } from '@mahjong/shared';
import { useGameStore } from '../store/gameStore';
import { useHandAnalysis, useStrategyRecommendations } from '../hooks/useHandAnalysis';
import { useViewportLayout } from '../hooks/useViewportLayout';
import { TileMini } from './TileMini';

const routeTagStyle = (tag: '最快听牌' | '稳达8番' | '高番路线') => {
  if (tag === '稳达8番') return 'bg-emerald-950/75 text-emerald-200 border-emerald-400/50';
  if (tag === '高番路线') return 'bg-[#d9a84e]/20 text-[#fae2a3] border-[#f2cb74]/60';
  return 'bg-sky-950/75 text-sky-200 border-sky-400/50';
};

export const LiveAnalysisPanel: React.FC = () => {
  const gameState = useGameStore((s) => s.gameState);
  const showLivePanel = useGameStore((s) => s.showLivePanel);
  const setShowLivePanel = useGameStore((s) => s.setShowLivePanel);
  const setShowRecommender = useGameStore((s) => s.setShowRecommender);
  const selectedTileId = useGameStore((s) => s.selectedTileId);
  const hoveredTileKind = useGameStore((s) => s.hoveredTileKind);

  const { analysis } = useHandAnalysis();
  const layout = useViewportLayout();
  const recommenderEnabled = Boolean(
    gameState &&
      gameState.phase !== 'lobby' &&
      gameState.mySeat !== null &&
      gameState.config.enableRecommender
  );
  // Runs lazily on an idle frame ONLY while this panel is open & host allows recommender;
  // shares cache with RecommenderModal so opening full details is instant (0ms).
  const recommendedRoutes = useStrategyRecommendations(showLivePanel && recommenderEnabled);

  if (!gameState || gameState.phase === 'lobby' || !analysis) return null;

  if (!showLivePanel) {
    return (
      <button
        onClick={() => setShowLivePanel(true)}
        style={{
          right: `max(${layout.edgeInsetPx}px, env(safe-area-inset-right))`,
          top: layout.isDesktop
            ? '54px'
            : `max(${layout.topBadgeTopPx}px, calc(env(safe-area-inset-top) + ${Math.max(26, layout.topBadgeTopPx - 8)}px))`,
        }}
        className={`fixed z-20 rounded-xl ms-btn-navy font-bold flex items-center ${
          layout.isDesktop
            ? 'px-3 py-2 text-xs gap-1.5'
            : layout.isCompactLandscape
              ? 'px-2 py-1 text-[10px] gap-1'
              : 'px-2.5 py-1.5 text-[11px] gap-1'
        }`}
      >
        <Sparkles
          className={
            layout.isCompactLandscape
              ? 'w-3 h-3 text-[#f2cb74]'
              : 'w-3.5 h-3.5 text-[#f2cb74]'
          }
        />
        {layout.isDesktop ? (
          <span>实时番数 ({analysis.confirmedFanTotal}番)</span>
        ) : (
          <span>{analysis.confirmedFanTotal}番</span>
        )}
      </button>
    );
  }

  const me = gameState.mySeat !== null ? gameState.players[gameState.mySeat] : null;
  let focusDiscardKind = hoveredTileKind;
  if (focusDiscardKind === null && selectedTileId !== null && me?.hand) {
    focusDiscardKind = me.hand.find((t) => t.id === selectedTileId)?.kind ?? null;
  }
  const focusedDiscardOpt =
    focusDiscardKind !== null
      ? analysis.discardTenpaiOptions.find((o) => o.discardKind === focusDiscardKind)
      : analysis.discardTenpaiOptions[0];

  const activeWaits =
    analysis.waits.length > 0 ? analysis.waits : focusedDiscardOpt?.waits ?? [];

  const progressPct = Math.min(100, Math.round((analysis.confirmedFanTotal / 8) * 100));

  return (
    <>
      {/* Subtle tap-outside backdrop on mobile/tablet so floating drawer closes easily */}
      <div
        className="fixed inset-0 z-30 bg-black/30 lg:hidden"
        onClick={() => setShowLivePanel(false)}
      />
      <div
        style={{
          right: `max(${layout.edgeInsetPx}px, env(safe-area-inset-right))`,
          top: layout.isDesktop
            ? '54px'
            : `max(${layout.topBadgeTopPx}px, calc(env(safe-area-inset-top) + ${Math.max(26, layout.topBadgeTopPx - 8)}px))`,
        }}
        className="fixed z-30 lg:z-20 w-[min(17.5rem,calc(100vw-0.75rem))] lg:w-64 max-h-[calc(100dvh-3.5rem)] lg:max-h-[calc(100dvh-18.5rem)] flex flex-col rounded-2xl ms-panel-soft overflow-hidden text-[#f4ecda]"
      >
      {/* Header */}
      <div className="px-3 py-2 ms-header flex items-center justify-between shrink-0">
        <div className="flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-[#f2cb74]" />
          <span className="text-xs font-bold tracking-wide text-[#fae2a3]">
            实时手牌与听牌分析
          </span>
        </div>
        <button
          onClick={() => setShowLivePanel(false)}
          title="收起面板"
          className="p-0.5 rounded-md text-[#9cb7de] hover:text-[#fff4d4] hover:bg-[#1a3466]"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      <div className="p-2.5 space-y-2.5 overflow-y-auto text-xs">
        {/* Progress to 8-fan minimum */}
        <div className="p-2 rounded-xl ms-card space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[#e6dbc2] font-medium">
              当前基础番{' '}
              <strong className="text-[#fae2a3] text-sm">{analysis.confirmedFanTotal}</strong> 番
              {analysis.flowerCount > 0 && (
                <span className="text-[#9cb7de] ml-1" title="花牌不计入 8 番起和，达到 8 番后再加计">
                  (+花 {analysis.flowerCount}，起和后计)
                </span>
              )}
            </span>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                gameState.availableActions.canSelfHu
                  ? 'bg-emerald-900/60 border-emerald-400/70 text-emerald-200'
                  : analysis.shanten.shanten <= 0
                    ? 'bg-[#d9a84e]/25 border-[#f2cb74]/60 text-[#fae2a3]'
                    : 'bg-[#081329] border-[#314c7d] text-[#a7c2e8]'
              }`}
            >
              {gameState.availableActions.canSelfHu
                ? '可自摸和'
                : analysis.shanten.shanten < 0
                  ? '已成和'
                  : analysis.shanten.shanten === 0
                    ? '听牌中'
                    : `${analysis.shanten.shanten} 向听`}
            </span>
          </div>

          <div className="w-full h-2 rounded-full bg-[#071126] border border-[#d4a955]/25 overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-300 bg-gradient-to-r from-[#3b82f6] via-[#d9a84e] to-[#fae2a3]"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          <div className="text-[11px] flex items-center justify-between">
            {analysis.neededForEight === 0 ? (
              <span className="text-[#6ee7b7] flex items-center gap-1 font-semibold">
                <CheckCircle2 className="w-3.5 h-3.5" />
                已满足 8 番起和门槛！
              </span>
            ) : (
              <span className="text-[#f3d68f]">
                距离 8 番起和还差 <strong>{analysis.neededForEight}</strong> 番
              </span>
            )}
          </div>
        </div>

        {/* Confirmed fans */}
        {analysis.confirmedFans.length > 0 && (
          <div>
            <div className="text-[11px] font-semibold text-[#9cb7de] mb-1.5">已锁定基础番种</div>
            <div className="flex flex-wrap gap-1.5">
              {analysis.confirmedFans.map((f) => (
                <span
                  key={f.id}
                  className="px-2 py-0.5 rounded-md bg-[#163160]/90 border border-[#d4a955]/45 text-[#fae2a3] text-[11px] font-medium"
                >
                  {f.name} {f.points}番{f.count > 1 ? `×${f.count}` : ''}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Tenpai / Wait Details */}
        {activeWaits.length > 0 && (
          <div className="space-y-2 pt-2 border-t border-[#d4a955]/25">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-[#f3d68f]">
                {focusedDiscardOpt
                  ? `打出【${tileKindToZh(focusedDiscardOpt.discardKind)}】后听牌：`
                  : '当前听牌明细：'}
              </span>
              <span className="text-[10px] text-[#9cb7de]">
                共剩 {activeWaits.reduce((s, w) => s + w.remainingCount, 0)} 张
              </span>
            </div>

            <div className="space-y-2">
              {activeWaits.map((w) => {
                const ok = w.meetsMinimumDiscard || w.meetsMinimumSelfDraw;
                return (
                  <div
                    key={w.tileKind}
                    className={`p-2 rounded-xl border ${
                      ok
                        ? 'ms-card-active'
                        : 'bg-[#1c1b30]/80 border-[#e09d48]/50'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <TileMini kind={w.tileKind} size="xs" />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-[#fff6e0]">
                            {tileKindToZh(w.tileKind)}
                          </span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#071126] border border-[#d4a955]/30 text-[#d8c7a0]">
                            剩 {w.remainingCount} 张
                          </span>
                        </div>
                        <div className="flex items-center gap-2 mt-0.5 text-[11px]">
                          <span
                            className={
                              w.meetsMinimumDiscard
                                ? 'text-[#6ee7b7] font-bold'
                                : 'text-[#f5c76e]'
                            }
                          >
                            点炮 {w.discardScore.totalFan}番
                          </span>
                          <span className="text-[#4c6999]">|</span>
                          <span
                            className={
                              w.meetsMinimumSelfDraw
                                ? 'text-[#6ee7b7] font-bold'
                                : 'text-[#f5c76e]'
                            }
                          >
                            自摸 {w.selfDrawScore.totalFan}番
                          </span>
                        </div>
                      </div>
                    </div>

                    {!ok && (
                      <div className="mt-1 flex items-center gap-1 text-[10px] text-[#f5c76e]">
                        <AlertTriangle className="w-3 h-3 shrink-0" />
                        <span>基础番不足 8 番无法起和（花牌不计入起和），需改听或做番</span>
                      </div>
                    )}

                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {(!w.meetsMinimumDiscard && w.meetsMinimumSelfDraw
                        ? w.selfDrawScore.fans
                        : w.discardScore.fans
                      ).map((f) => (
                        <span
                          key={f.id}
                          className="text-[10px] px-1.5 py-0.5 rounded bg-[#071126]/90 border border-[#d4a955]/25 text-[#e6d5af]"
                        >
                          {f.name}
                          {f.count > 1 ? `×${f.count}` : ''}({f.points * f.count})
                        </span>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Unified Top 3 Strategy Recommendations (same engine & shared cache as top RecommenderModal) */}
        {recommenderEnabled && recommendedRoutes.length > 0 && (
          <div className="space-y-1.5 pt-2 border-t border-[#d4a955]/25">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1 text-[11px] font-semibold text-[#9cb7de]">
                <Compass className="w-3.5 h-3.5 text-[#6ee7b7]" />
                <span>推荐做牌路线</span>
              </div>
              <button
                type="button"
                onClick={() => setShowRecommender(true)}
                className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[#fae2a3] hover:text-[#fff6dc] transition-colors"
              >
                <span>详细推演</span>
                <ArrowUpRight className="w-3 h-3" />
              </button>
            </div>
            <div className="space-y-1.5">
              {recommendedRoutes.slice(0, 3).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setShowRecommender(true)}
                  className="w-full text-left p-1.5 rounded-lg ms-card hover:border-[#f2cb74]/70 transition-colors space-y-0.5"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="font-bold text-[#fff5dc] truncate">{r.title}</span>
                    <span
                      className={`px-1.5 py-0.2 rounded-full border text-[9px] font-bold shrink-0 ${routeTagStyle(r.tag)}`}
                    >
                      {r.tag}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <span className="text-[#9cb7de]">
                      {r.shanten < 0
                        ? '可直接和牌'
                        : r.shanten === 0
                          ? '已听牌'
                          : `${r.shanten} 向听`}
                      {r.totalKeyDrawRemaining > 0 && ` · 进张 ${r.totalKeyDrawRemaining} 张`}
                    </span>
                    <span className="font-extrabold text-[#fae2a3] shrink-0">
                      约 {r.estimatedFan} 番
                    </span>
                  </div>
                  {r.recommendedDiscards.length > 0 && (
                    <div className="flex items-center gap-1 flex-wrap pt-0.5">
                      <span className="text-[10px] text-rose-300 font-semibold">建议打：</span>
                      {r.recommendedDiscards.map((k) => (
                        <span
                          key={k}
                          className="px-1.5 py-0.2 rounded bg-[#071126] border border-rose-400/35 text-[10px] font-bold text-[#fff5dc]"
                        >
                          {tileKindToZh(k)}
                        </span>
                      ))}
                    </div>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
    </>
  );
};
