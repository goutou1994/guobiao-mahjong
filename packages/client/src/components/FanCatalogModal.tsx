import React, { useMemo, useState } from 'react';
import { BookOpen, Filter, Search, X } from 'lucide-react';
import { FAN_CATALOG, FAN_MAP, FAN_POINTS_TIERS, type FanId } from '@mahjong/shared';
import { useGameStore } from '../store/gameStore';
import { useHandAnalysis } from '../hooks/useHandAnalysis';
import { TileMini } from './TileMini';

export const FanCatalogModal: React.FC = () => {
  const show = useGameStore((s) => s.showFanCatalog);
  const setShow = useGameStore((s) => s.setShowFanCatalog);
  const { analysis } = useHandAnalysis();

  const [query, setQuery] = useState('');
  const [selectedTier, setSelectedTier] = useState<number | null>(null);
  const [onlyRelevant, setOnlyRelevant] = useState(false);

  const relevantSet = useMemo(
    () => new Set<FanId>(analysis?.relevantFanIds ?? []),
    [analysis]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return FAN_CATALOG.filter((f) => {
      if (onlyRelevant && analysis && !relevantSet.has(f.id)) return false;
      if (selectedTier !== null && f.points !== selectedTier) return false;
      if (q) {
        const hit =
          f.name.toLowerCase().includes(q) ||
          f.pinyin.toLowerCase().includes(q) ||
          f.description.toLowerCase().includes(q) ||
          f.category.toLowerCase().includes(q) ||
          String(f.points) === q;
        if (!hit) return false;
      }
      return true;
    });
  }, [query, selectedTier, onlyRelevant, relevantSet]);

  if (!show) return null;

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-[#040a18]/70 backdrop-blur-sm">
      <div className="w-full max-w-2xl h-full max-h-[100dvh] ms-panel border-y-0 border-r-0 flex flex-col">
        {/* Header */}
        <div className="px-4 py-3 sm:px-5 sm:py-4 safe-pt ms-header flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <BookOpen className="w-5 h-5 text-[#f2cb74]" />
            <div>
              <h2
                className="text-lg font-black ms-title-gold tracking-wide"
                style={{ fontFamily: '"KaiTi", "STKaiti", serif' }}
              >
                国标麻将 81 番典籍图鉴
              </h2>
              <p className="text-[11px] text-[#9cb7de]">
                共 {FAN_CATALOG.length} 个标准番种 · 8 番起和（花牌不计入起和，达 8 番后加计）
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

        {/* Search & Filters */}
        <div className="px-4 py-2.5 sm:px-5 sm:py-3 border-b border-[#d4a955]/25 space-y-2.5 bg-[#0a1834]/85">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-[#9cb7de] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜番名、拼音或关键词（如：清一色、qidui、花龙、16）"
                className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-[#061024] border border-[#d4a955]/35 text-xs text-[#f6ebd0] placeholder:text-[#6f8cb8] focus:outline-none focus:border-[#f2cb74]"
              />
            </div>

            {analysis && (
              <button
                onClick={() => setOnlyRelevant((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                  onlyRelevant ? 'ms-btn-gold' : 'ms-btn-navy'
                }`}
              >
                <Filter className="w-3.5 h-3.5" />
                <span>当前手牌相关 ({relevantSet.size})</span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              onClick={() => setSelectedTier(null)}
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors ${
                selectedTier === null ? 'ms-btn-gold' : 'ms-btn-navy'
              }`}
            >
              全部
            </button>
            {FAN_POINTS_TIERS.map((pts) => (
              <button
                key={pts}
                onClick={() => setSelectedTier(selectedTier === pts ? null : pts)}
                className={`px-2 py-1 rounded-md text-[11px] font-bold transition-colors ${
                  selectedTier === pts ? 'ms-btn-gold' : 'ms-btn-navy'
                }`}
              >
                {pts}番
              </button>
            ))}
          </div>
        </div>

        {/* List */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-5 space-y-3">
          {filtered.length === 0 ? (
            <div className="py-16 text-center text-sm text-[#9cb7de]">
              未找到匹配的番种，试试清空筛选条件。
            </div>
          ) : (
            filtered.map((fan) => {
              const isRel = relevantSet.has(fan.id);
              return (
                <div
                  key={fan.id}
                  className={`p-3.5 rounded-xl transition-colors ${
                    isRel ? 'ms-card-active' : 'ms-card'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2 py-0.5 rounded-md bg-gradient-to-b from-[#fae2a3] to-[#c99233] text-[#1c1205] text-xs font-black shadow">
                        {fan.points} 番
                      </span>
                      <h3 className="text-sm font-bold text-[#fff6e0]">{fan.name}</h3>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#071126] border border-[#d4a955]/25 text-[#9cb7de]">
                        {fan.category}
                      </span>
                      {isRel && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#d9a84e]/25 border border-[#f2cb74]/50 text-[#fae2a3] font-bold">
                          当前手牌接近/已触发
                        </span>
                      )}
                    </div>
                  </div>

                  <p className="text-xs text-[#dce7f8] mt-1.5 leading-relaxed">{fan.description}</p>

                  {fan.tip && (
                    <div className="mt-1.5 text-[11px] text-[#fae2a3] bg-[#d9a84e]/12 border border-[#d4a955]/30 rounded-lg px-2.5 py-1">
                      ◆ 新手提示：{fan.tip}
                    </div>
                  )}

                  <div className="mt-2.5 flex flex-wrap gap-1">
                    {fan.example.map((kind, idx) => (
                      <TileMini key={idx} kind={kind} size="xs" />
                    ))}
                  </div>

                  {fan.excludes.length > 0 && (
                    <div className="mt-2 pt-2 border-t border-[#d4a955]/20 flex flex-wrap items-center gap-1 text-[10px] text-[#9cb7de]">
                      <span className="font-bold text-rose-300">不计：</span>
                      {fan.excludes.map((exId) => (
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
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
