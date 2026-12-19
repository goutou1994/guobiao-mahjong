import React, { useMemo } from 'react';
import { Compass, ShieldCheck, X } from 'lucide-react';
import { recommendStrategies, tileKindToZh } from '@mahjong/shared';
import { useGameStore } from '../store/gameStore';
import { useHandAnalysis } from '../hooks/useHandAnalysis';
import { TileMini } from './TileMini';

export const RecommenderModal: React.FC = () => {
  const show = useGameStore((s) => s.showRecommender);
  const setShow = useGameStore((s) => s.setShowRecommender);
  const enabled = useGameStore((s) => s.gameState?.config.enableRecommender ?? true);
  const { publicInput } = useHandAnalysis();

  const routes = useMemo(() => {
    if (!show || !enabled || !publicInput) return [];
    return recommendStrategies(publicInput);
  }, [show, enabled, publicInput]);

  if (!show || !enabled) return null;

  const tagStyle = (tag: '最快听牌' | '稳达8番' | '高番路线') => {
    if (tag === '稳达8番') return 'bg-emerald-950/70 text-emerald-200 border-emerald-400/50';
    if (tag === '高番路线') return 'bg-[#d9a84e]/20 text-[#fae2a3] border-[#f2cb74]/60';
    return 'bg-sky-950/70 text-sky-200 border-sky-400/50';
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-[#040a18]/72 backdrop-blur-sm">
      <div className="relative w-full max-w-2xl max-h-[85vh] rounded-2xl ms-panel flex flex-col overflow-hidden">
        <div className="px-5 py-4 ms-header flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Compass className="w-5 h-5 text-[#f2cb74]" />
            <div>
              <h2
                className="text-lg font-black ms-title-gold tracking-wide"
                style={{ fontFamily: '"KaiTi", "STKaiti", serif' }}
              >
                本地智能牌型推演
              </h2>
              <p className="text-[11px] text-[#9cb7de] flex items-center gap-1 mt-0.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#6ee7b7]" />
                纯本地公平算法：仅依据己方手牌与场上公开明牌分析，绝不窥视牌山
              </p>
            </div>
          </div>
          <button
            onClick={() => setShow(false)}
            className="p-2 rounded-lg text-[#9cb7de] hover:text-[#fff4d4] hover:bg-[#193366]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-3.5">
          {routes.length === 0 ? (
            <div className="py-12 text-center text-sm text-[#9cb7de]">
              牌局开始后即可点击分析当前最优做牌路线。
            </div>
          ) : (
            routes.map((r, idx) => (
              <div key={r.id} className="p-4 rounded-xl ms-card space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-gradient-to-b from-[#fae2a3] to-[#c99233] text-xs font-black text-[#1c1205] flex items-center justify-center shadow">
                      {idx + 1}
                    </span>
                    <h3 className="text-sm font-bold text-[#fff6e0]">{r.title}</h3>
                    <span
                      className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${tagStyle(r.tag)}`}
                    >
                      {r.tag}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="px-2 py-0.5 rounded bg-[#071126] border border-[#314c7d] text-[#c7ddf8]">
                      {r.shanten < 0 ? '可直接和牌' : r.shanten === 0 ? '已听牌' : `${r.shanten} 向听`}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#d9a84e]/20 border border-[#f2cb74]/45 text-[#fae2a3] font-extrabold">
                      预计 ~{r.estimatedFan} 番
                    </span>
                  </div>
                </div>

                <p className="text-xs text-[#d6e4f7] leading-relaxed">{r.explanation}</p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div className="p-2.5 rounded-lg bg-[#071126]/85 border border-[#d4a955]/25">
                    <div className="text-[11px] text-rose-300 font-semibold mb-1.5">
                      建议优先打出
                    </div>
                    {r.recommendedDiscards.length > 0 ? (
                      <div className="flex items-center gap-2 flex-wrap">
                        {r.recommendedDiscards.map((k) => (
                          <div key={k} className="flex items-center gap-1.5">
                            <TileMini kind={k} size="sm" />
                            <span className="text-xs font-bold text-[#fff5dc]">
                              {tileKindToZh(k)}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <span className="text-[11px] text-[#8aa6d0]">
                        {r.shanten < 0 ? '可直接点击胡牌！' : '当前非出牌阶段，等待进张'}
                      </span>
                    )}
                  </div>

                  <div className="p-2.5 rounded-lg bg-[#071126]/85 border border-[#d4a955]/25">
                    <div className="flex items-center justify-between text-[11px] mb-1.5">
                      <span className="text-[#6ee7b7] font-semibold">关键进张</span>
                      <span className="text-[#9cb7de]">共剩 {r.totalKeyDrawRemaining} 张</span>
                    </div>
                    {r.keyDraws.length > 0 ? (
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {r.keyDraws.map((d) => (
                          <TileMini
                            key={d.tileKind}
                            kind={d.tileKind}
                            size="xs"
                            badge={`${d.remaining}`}
                            badgeColor="bg-[#e8be66] text-[#1c1205]"
                          />
                        ))}
                      </div>
                    ) : (
                      <span className="text-[11px] text-[#8aa6d0]">已听牌 / 保持牌型</span>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
