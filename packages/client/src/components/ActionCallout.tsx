import React from 'react';
import { tileKindToZh } from '@mahjong/shared';
import type { ActionBanner, CalloutActionType } from '../store/gameStore';
import { TileMini } from './TileMini';

interface CalloutStyle {
  /** SVG linearGradient stops for the calligraphic glyph */
  textTop: string;
  textMid: string;
  textBot: string;
  stroke: string;
  glow: string;
  ringColor: string;
  ribbonFrom: string;
  ribbonMid: string;
  ribbonTo: string;
  sealLabel: string;
  sparkColor: string;
}

const CALLOUT_STYLES: Record<CalloutActionType, CalloutStyle> = {
  chi: {
    textTop: '#e0f2fe',
    textMid: '#38bdf8',
    textBot: '#0284c7',
    stroke: '#082f49',
    glow: 'rgba(56, 189, 248, 0.65)',
    ringColor: '#38bdf8',
    ribbonFrom: 'rgba(8, 47, 73, 0)',
    ribbonMid: 'rgba(12, 74, 110, 0.88)',
    ribbonTo: 'rgba(8, 47, 73, 0)',
    sealLabel: '顺',
    sparkColor: '#7dd3fc',
  },
  pong: {
    textTop: '#ecfdf5',
    textMid: '#34d399',
    textBot: '#059669',
    stroke: '#022c22',
    glow: 'rgba(52, 211, 153, 0.68)',
    ringColor: '#34d399',
    ribbonFrom: 'rgba(2, 44, 34, 0)',
    ribbonMid: 'rgba(6, 78, 59, 0.9)',
    ribbonTo: 'rgba(2, 44, 34, 0)',
    sealLabel: '刻',
    sparkColor: '#6ee7b7',
  },
  ming_kong: {
    textTop: '#f5f3ff',
    textMid: '#c084fc',
    textBot: '#7e22ce',
    stroke: '#2e1065',
    glow: 'rgba(192, 132, 252, 0.72)',
    ringColor: '#c084fc',
    ribbonFrom: 'rgba(46, 16, 101, 0)',
    ribbonMid: 'rgba(59, 7, 100, 0.9)',
    ribbonTo: 'rgba(46, 16, 101, 0)',
    sealLabel: '杠',
    sparkColor: '#e9d5ff',
  },
  an_kong: {
    textTop: '#fef3c7',
    textMid: '#c084fc',
    textBot: '#6b21a8',
    stroke: '#1e1b4b',
    glow: 'rgba(168, 85, 247, 0.75)',
    ringColor: '#facc15',
    ribbonFrom: 'rgba(30, 27, 75, 0)',
    ribbonMid: 'rgba(49, 16, 94, 0.92)',
    ribbonTo: 'rgba(30, 27, 75, 0)',
    sealLabel: '暗',
    sparkColor: '#fde047',
  },
  add_kong: {
    textTop: '#f5f3ff',
    textMid: '#a78bfa',
    textBot: '#6d28d9',
    stroke: '#2e1065',
    glow: 'rgba(167, 139, 250, 0.72)',
    ringColor: '#a78bfa',
    ribbonFrom: 'rgba(46, 16, 101, 0)',
    ribbonMid: 'rgba(76, 29, 149, 0.9)',
    ribbonTo: 'rgba(46, 16, 101, 0)',
    sealLabel: '补',
    sparkColor: '#ddd6fe',
  },
  flower: {
    textTop: '#fff1f2',
    textMid: '#fda4af',
    textBot: '#f59e0b',
    stroke: '#4c0519',
    glow: 'rgba(251, 113, 133, 0.65)',
    ringColor: '#fb7185',
    ribbonFrom: 'rgba(76, 5, 25, 0)',
    ribbonMid: 'rgba(136, 19, 55, 0.86)',
    ribbonTo: 'rgba(76, 5, 25, 0)',
    sealLabel: '花',
    sparkColor: '#fecdd3',
  },
  hu: {
    textTop: '#fffbeb',
    textMid: '#fde047',
    textBot: '#dc2626',
    stroke: '#450a0a',
    glow: 'rgba(250, 204, 21, 0.88)',
    ringColor: '#fbbf24',
    ribbonFrom: 'rgba(69, 10, 10, 0)',
    ribbonMid: 'rgba(127, 29, 29, 0.94)',
    ribbonTo: 'rgba(69, 10, 10, 0)',
    sealLabel: '胜',
    sparkColor: '#fef08a',
  },
  draw_game: {
    textTop: '#f8fafc',
    textMid: '#cbd5e1',
    textBot: '#64748b',
    stroke: '#0f172a',
    glow: 'rgba(148, 163, 184, 0.5)',
    ringColor: '#94a3b8',
    ribbonFrom: 'rgba(15, 23, 42, 0)',
    ribbonMid: 'rgba(30, 41, 59, 0.9)',
    ribbonTo: 'rgba(15, 23, 42, 0)',
    sealLabel: '荒',
    sparkColor: '#e2e8f0',
  },
};

const SPARKS: Array<{ sx: string; sy: string; size: number; delay: string }> = [
  { sx: '-135px', sy: '-78px', size: 8, delay: '0ms' },
  { sx: '142px', sy: '-68px', size: 7, delay: '30ms' },
  { sx: '-160px', sy: '14px', size: 6, delay: '45ms' },
  { sx: '165px', sy: '22px', size: 9, delay: '15ms' },
  { sx: '-112px', sy: '86px', size: 7, delay: '60ms' },
  { sx: '120px', sy: '82px', size: 6, delay: '40ms' },
  { sx: '0px', sy: '-115px', size: 8, delay: '20ms' },
  { sx: '-56px', sy: '-104px', size: 5, delay: '50ms' },
  { sx: '68px', sy: '-100px', size: 6, delay: '35ms' },
  { sx: '-84px', sy: '102px', size: 5, delay: '70ms' },
  { sx: '88px', sy: '98px', size: 7, delay: '25ms' },
];

export const ActionCallout: React.FC<{ banner: ActionBanner }> = ({ banner }) => {
  const st = CALLOUT_STYLES[banner.actionType];
  const gradId = `callout-grad-${banner.id}`;
  const isLong = banner.text.length >= 3;
  const isTwo = banner.text.length === 2;

  return (
    <div
      key={banner.id}
      className="fixed inset-0 z-30 flex items-center justify-center pointer-events-none overflow-hidden"
    >
      <div className="relative flex flex-col items-center justify-center scale-75 sm:scale-100">
        {/* 1. Horizontal Chinese Ink-Silk Brush Sweep Ribbon */}
        <div
          className="animate-callout-ribbon absolute w-[92vw] max-w-[640px] h-28 flex items-center justify-center"
          style={{
            background: `linear-gradient(90deg, ${st.ribbonFrom} 0%, ${st.ribbonMid} 24%, ${st.ribbonMid} 76%, ${st.ribbonFrom} 100%)`,
          }}
        >
          {/* Gilded top & bottom silk hairlines */}
          <div
            className="absolute top-1.5 inset-x-12 h-[1.5px]"
            style={{
              background: `linear-gradient(90deg, transparent, ${st.ringColor}, transparent)`,
            }}
          />
          <div
            className="absolute bottom-1.5 inset-x-12 h-[1.5px]"
            style={{
              background: `linear-gradient(90deg, transparent, ${st.ringColor}, transparent)`,
            }}
          />
        </div>

        {/* 2. Expanding Energy Shockwave Ring */}
        <div
          className="animate-callout-shockwave absolute w-44 h-44 rounded-full border-2"
          style={{
            borderColor: st.ringColor,
            boxShadow: `0 0 36px ${st.glow}, inset 0 0 24px ${st.glow}`,
          }}
        />

        {/* 3. Radial Spark / Petal Burst */}
        {SPARKS.map((sp, i) => (
          <span
            key={i}
            className="animate-callout-spark absolute rounded-full"
            style={
              {
                width: sp.size,
                height: sp.size,
                backgroundColor: st.sparkColor,
                boxShadow: `0 0 10px ${st.glow}`,
                animationDelay: sp.delay,
                '--sx': sp.sx,
                '--sy': sp.sy,
              } as React.CSSProperties
            }
          />
        ))}

        {/* 4. Main Medallion + Sculpted SVG Calligraphy */}
        <div className="animate-callout-slam relative flex flex-col items-center">
          <div className="relative flex items-center justify-center">
            {/* Rotating Ornamental Chinese Seal Ring behind Glyph */}
            <svg
              viewBox="0 0 220 220"
              className="animate-callout-spin w-44 h-44 sm:w-52 sm:h-52 opacity-90"
              style={{ filter: `drop-shadow(0 0 22px ${st.glow})` }}
            >
              <circle
                cx="110"
                cy="110"
                r="94"
                fill="rgba(2, 6, 23, 0.72)"
                stroke={st.ringColor}
                strokeWidth="2.5"
                strokeDasharray="14 6"
              />
              <circle
                cx="110"
                cy="110"
                r="82"
                fill="none"
                stroke={st.ringColor}
                strokeWidth="1.2"
                opacity="0.6"
              />
              {/* 8 cardinal compass diamonds */}
              {Array.from({ length: 8 }).map((_, i) => {
                const angle = (i * Math.PI) / 4;
                const x = 110 + Math.cos(angle) * 94;
                const y = 110 + Math.sin(angle) * 94;
                return (
                  <rect
                    key={i}
                    x={x - 4}
                    y={y - 4}
                    width="8"
                    height="8"
                    transform={`rotate(45 ${x} ${y})`}
                    fill={st.ringColor}
                  />
                );
              })}
            </svg>

            {/* Layered Calligraphic SVG Typography */}
            <svg
              viewBox="0 0 420 180"
              className="absolute w-[340px] sm:w-[420px] h-auto overflow-visible"
              style={{ filter: `drop-shadow(0 8px 18px rgba(0,0,0,0.85)) drop-shadow(0 0 20px ${st.glow})` }}
            >
              <defs>
                <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={st.textTop} />
                  <stop offset="48%" stopColor={st.textMid} />
                  <stop offset="100%" stopColor={st.textBot} />
                </linearGradient>
              </defs>
              {/* Outer dark ink stroke */}
              <text
                x="210"
                y="100"
                textAnchor="middle"
                dominantBaseline="central"
                fontFamily='"KaiTi", "STKaiti", "Songti SC", "SimSun", serif'
                fontWeight="900"
                fontSize={isLong ? '78' : isTwo ? '96' : '128'}
                letterSpacing={isLong ? '6' : '8'}
                fill={st.stroke}
                stroke={st.stroke}
                strokeWidth="16"
                strokeLinejoin="round"
              >
                {banner.text}
              </text>
              {/* Metallic golden/colored rim highlight */}
              <text
                x="210"
                y="100"
                textAnchor="middle"
                dominantBaseline="central"
                fontFamily='"KaiTi", "STKaiti", "Songti SC", "SimSun", serif'
                fontWeight="900"
                fontSize={isLong ? '78' : isTwo ? '96' : '128'}
                letterSpacing={isLong ? '6' : '8'}
                fill={`url(#${gradId})`}
                stroke="rgba(255,255,255,0.45)"
                strokeWidth="2"
                strokeLinejoin="round"
              >
                {banner.text}
              </text>
            </svg>

            {/* Classic Vermilion Mini Seal Stamp (小红印章) */}
            <div
              className="absolute right-3 top-4 w-7 h-7 rounded-[5px] bg-red-700/95 border border-red-300/60 shadow-lg flex items-center justify-center rotate-6"
              style={{ fontFamily: '"KaiTi", "STKaiti", serif' }}
            >
              <span className="text-xs font-black text-amber-100 leading-none">
                {st.sealLabel}
              </span>
            </div>
          </div>

          {/* 5. Refined Actor Nameplate + Optional Called Tile */}
          {(banner.subtext || banner.tileKind !== undefined) && (
            <div className="-mt-3 px-4 py-1.5 rounded-full bg-slate-950/90 border border-amber-300/35 shadow-2xl backdrop-blur-md flex items-center gap-2.5">
              {banner.avatar && (
                <img
                  src={banner.avatar}
                  alt={banner.subtext || ''}
                  className="w-6 h-6 rounded-full object-cover border border-amber-300/70"
                />
              )}
              {banner.subtext && (
                <span className="text-xs font-bold tracking-wider text-amber-100">
                  「 {banner.subtext} 」
                </span>
              )}
              {banner.tileKind !== undefined && banner.tileKind >= 0 && (
                <div className="flex items-center gap-1.5 pl-2 border-l border-slate-700">
                  <TileMini
                    kind={banner.tileKind}
                    size="xs"
                    themeOverride={banner.tileTheme}
                  />
                  <span className="text-[11px] font-semibold text-slate-300">
                    {tileKindToZh(banner.tileKind)}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
