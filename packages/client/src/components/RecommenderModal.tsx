import React, { useMemo, useState } from 'react';
import { BookOpen, ChevronDown, ChevronUp, Compass, ShieldCheck, X } from 'lucide-react';
import {
  FAN_MAP,
  recommendStrategies,
  tileKindToZh,
  type FanDefinition,
  type FanId,
  type StrategyRecommendation,
} from '@mahjong/shared';
import { useGameStore } from '../store/gameStore';
import { useHandAnalysis } from '../hooks/useHandAnalysis';
import { TileMini } from './TileMini';

const tagStyle = (tag: '最快听牌' | '稳达8番' | '高番路线') => {
  if (tag === '稳达8番') return 'bg-emerald-950/70 text-emerald-200 border-emerald-400/50';
  if (tag === '高番路线') return 'bg-[#d9a84e]/20 text-[#fae2a3] border-[#f2cb74]/60';
  return 'bg-sky-950/70 text-sky-200 border-sky-400/50';
};

const RouteCard: React.FC<{ route: StrategyRecommendation; index: number }> = ({
  route: r,
  index: idx,
}) => {
  const targetDefs = useMemo(() => {
    const defs: FanDefinition[] = [];
    for (const id of r.targetFanIds ?? []) {
      const def = FAN_MAP.get(id);
      if (def) defs.push(def);
    }
    return defs;
  }, [r.targetFanIds]);

  const [selectedFanId, setSelectedFanId] = useState<FanId | null>(null);
  const [showExample, setShowExample] = useState(false);

  const activeFan = useMemo(() => {
    if (targetDefs.length === 0) return null;
    if (selectedFanId) {
      const matched = targetDefs.find((d) => d.id === selectedFanId);
      if (matched) return matched;
    }
    return targetDefs[0];
  }, [targetDefs, selectedFanId]);

  const handleSelectFan = (fanId: FanId) => {
    if (activeFan?.id === fanId) {
      setShowExample((v) => !v);
    } else {
      setSelectedFanId(fanId);
      setShowExample(true);
    }
  };

  return (
    <div className="p-4 rounded-xl ms-card space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="w-6 h-6 rounded-full bg-gradient-to-b from-[#fae2a3] to-[#c99233] text-xs font-black text-[#1c1205] flex items-center justify-center shadow">
            {idx + 1}
          </span>
          <h3 className="text-sm font-bold text-[#fff6e0]">{r.title}</h3>
          <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${tagStyle(r.tag)}`}>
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

      {/* Beginner-friendly fan explanation & visual example */}
      {activeFan && (
        <div className="p-2.5 rounded-lg bg-[#061024]/90 border border-[#d4a955]/30 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#9cb7de]">
                <BookOpen className="w-3 h-3 text-[#f2cb74]" />
                涉及番种：
              </span>
              {targetDefs.map((fan) => {
                const isSelected = fan.id === activeFan.id;
                return (
                  <button
                    key={fan.id}
                    type="button"
                    onClick={() => handleSelectFan(fan.id)}
                    title={`点击查看「${fan.name}」的规则说明与成和牌例`}
                    className={`px-2 py-0.5 rounded-md border text-[11px] font-bold transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#d9a84e]/25 border-[#f2cb74]/75 text-[#fff4d4]'
                        : 'bg-[#0a1936] border-[#2c4675] text-[#bcd2f1] hover:border-[#d4a955]/60 hover:text-[#fae2a3]'
                    }`}
                  >
                    {fan.name}
                    <span className="ml-1 text-[10px] opacity-80">{fan.points}番</span>
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => setShowExample((v) => !v)}
              className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md text-[10px] font-semibold text-[#fae2a3] hover:bg-[#162d59] transition-colors cursor-pointer shrink-0"
            >
              <span>{showExample ? '收起牌例' : '看牌例图解'}</span>
              {showExample ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          </div>

          <div className="text-[11px] text-[#dce7f8] leading-relaxed">
            <span className="font-bold text-[#fae2a3]">
              {activeFan.name}（{activeFan.points}番 · {activeFan.category}）：
            </span>
            <span>{activeFan.description}</span>
          </div>

          {showExample && (
            <div className="pt-2 border-t border-[#d4a955]/20 space-y-2">
              {activeFan.tip && (
                <div className="text-[11px] text-[#fae2a3] bg-[#d9a84e]/12 border border-[#d4a955]/30 rounded-md px-2.5 py-1">
                  ◆ 新手提示：{activeFan.tip}
                </div>
              )}

              <div className="space-y-1">
                <div className="text-[10px] font-semibold text-[#9cb7de]">标准成和牌例：</div>
                <div className="flex flex-wrap gap-1">
                  {activeFan.example.map((kind, exIdx) => (
                    <TileMini key={exIdx} kind={kind} size="xs" />
                  ))}
                </div>
              </div>

              {activeFan.excludes.length > 0 && (
                <div className="flex flex-wrap items-center gap-1 text-[10px] text-[#9cb7de]">
                  <span className="font-bold text-rose-300">不计：</span>
                  {activeFan.excludes.map((exId) => (
                    <span
                      key={exId}
                      className="px-1.5 py-0.5 rounded bg-[#071126] border border-[#2c4675] text-[#d5e3f7]"
                    >
                      {FAN_MAP.get(exId)?.name ?? exId}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
        <div className="p-2.5 rounded-lg bg-[#071126]/85 border border-[#d4a955]/25">
          <div className="text-[11px] text-rose-300 font-semibold mb-1.5">建议优先打出</div>
          {r.recommendedDiscards.length > 0 ? (
            <div className="flex items-center gap-2 flex-wrap">
              {r.recommendedDiscards.map((k) => (
                <div key={k} className="flex items-center gap-1.5">
                  <TileMini kind={k} size="sm" />
                  <span className="text-xs font-bold text-[#fff5dc]">{tileKindToZh(k)}</span>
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
  );
};

export const RecommenderModal: React.FC = () => {
  const show = useGameStore((s) => s.showRecommender);
  const setShow = useGameStore((s) => s.setShowRecommender);
  const gameState = useGameStore((s) => s.gameState);
  const enabled = gameState?.config.enableRecommender ?? true;
  const isPlaying = Boolean(gameState && gameState.phase !== 'lobby');
  const { publicInput } = useHandAnalysis();

  const routes = useMemo(() => {
    if (!show || !enabled || !isPlaying || !publicInput) return [];
    return recommendStrategies(publicInput);
  }, [show, enabled, isPlaying, publicInput]);

  if (!show || !enabled || !isPlaying) return null;

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-2.5 sm:p-4 bg-[#040a18]/72 backdrop-blur-sm">
      <div className="relative w-full max-w-2xl max-h-[90dvh] rounded-2xl ms-panel flex flex-col overflow-hidden">
        <div className="px-4 py-3 sm:px-5 sm:py-4 ms-header flex items-center justify-between">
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

        <div className="flex-1 overflow-y-auto p-3.5 sm:p-5 space-y-3 sm:space-y-3.5">
          {routes.length === 0 ? (
            <div className="py-12 text-center text-sm text-[#9cb7de]">
              牌局开始后即可点击分析当前最优做牌路线。
            </div>
          ) : (
            routes.map((r, idx) => <RouteCard key={r.id} route={r} index={idx} />)
          )}
        </div>
      </div>
    </div>
  );
};
