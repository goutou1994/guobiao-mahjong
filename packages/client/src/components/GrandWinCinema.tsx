import React, { useEffect, useRef, useState } from 'react';
import { FastForward, Sparkles } from 'lucide-react';
import type { MatchedFan, TileInstance, TileThemeId, WinnerSettlement } from '@mahjong/shared';
import { soundEngine } from '../audio/soundEngine';
import { TileMini } from './TileMini';

export interface GrandWinPayload {
  id: number;
  winnerName: string;
  winnerAvatar?: string | null;
  winnerTileTheme?: TileThemeId;
  topFan: MatchedFan;
  totalFan: number;
  isSelfDraw: boolean;
  handTiles: TileInstance[];
  winTile: number;
}

type CinemaThemeKey =
  | 'winds'
  | 'dragons'
  | 'thirteen'
  | 'lotus'
  | 'green'
  | 'pairs'
  | 'imperial';

interface CinemaVisualSpec {
  theme: CinemaThemeKey;
  badge: string;
  subtitle: string;
  seal: string;
  bgInner: string;
  bgOuter: string;
  primary: string;
  secondary: string;
  accent: string;
  textTop: string;
  textMid: string;
  textBot: string;
  stroke: string;
}

const GRAND_FAN_THRESHOLD = 24;

export function detectGrandWinFromWinner(
  winner: WinnerSettlement,
  winnerName: string,
  winnerAvatar?: string | null,
  winnerTileTheme?: TileThemeId
): GrandWinPayload | null {
  const sorted = [...winner.fanResult.fans].sort((a, b) => b.points - a.points);
  const top = sorted[0];
  if (!top) return null;
  if (top.points < GRAND_FAN_THRESHOLD && winner.fanResult.totalFan < 32) {
    return null;
  }
  return {
    id: Date.now(),
    winnerName,
    winnerAvatar,
    winnerTileTheme,
    topFan: top,
    totalFan: winner.fanResult.totalFan,
    isSelfDraw: winner.isSelfDraw,
    handTiles: winner.handTiles,
    winTile: winner.winTile,
  };
}

function getVisualSpec(fan: MatchedFan): CinemaVisualSpec {
  const id = fan.id;
  if (id === 'da_si_xi' || id === 'xiao_si_xi') {
    return {
      theme: 'winds',
      badge: fan.points >= 88 ? '八十八番 · 顶番和牌' : '六十四番 · 高番和牌',
      subtitle: '四风齐聚 · 风云际会',
      seal: '四喜',
      bgInner: '#083a34',
      bgOuter: '#030c18',
      primary: '#34d399',
      secondary: '#fde047',
      accent: '#6ee7b7',
      textTop: '#fffbeb',
      textMid: '#6ee7b7',
      textBot: '#059669',
      stroke: '#022c22',
    };
  }
  if (id === 'da_san_yuan' || id === 'xiao_san_yuan') {
    return {
      theme: 'dragons',
      badge: fan.points >= 88 ? '八十八番 · 顶番和牌' : '六十四番 · 高番和牌',
      subtitle: '中发白齐聚 · 三元成和',
      seal: '三元',
      bgInner: '#4c1118',
      bgOuter: '#090717',
      primary: '#fbbf24',
      secondary: '#ef4444',
      accent: '#38bdf8',
      textTop: '#fffbeb',
      textMid: '#fde047',
      textBot: '#dc2626',
      stroke: '#3b070c',
    };
  }
  if (id === 'shi_san_yao') {
    return {
      theme: 'thirteen',
      badge: '八十八番 · 顶番和牌',
      subtitle: '幺九齐备 · 十三幺成和',
      seal: '幺九',
      bgInner: '#3b154d',
      bgOuter: '#060714',
      primary: '#f59e0b',
      secondary: '#e879f9',
      accent: '#fef08a',
      textTop: '#fffbeb',
      textMid: '#facc15',
      textBot: '#c026d3',
      stroke: '#2e063b',
    };
  }
  if (id === 'jiu_lian_bao_deng') {
    return {
      theme: 'lotus',
      badge: '八十八番 · 顶番和牌',
      subtitle: '九莲宝灯 · 九面听和',
      seal: '九莲',
      bgInner: '#4a280a',
      bgOuter: '#0a0714',
      primary: '#fde047',
      secondary: '#fb923c',
      accent: '#fff7d6',
      textTop: '#ffffff',
      textMid: '#fde047',
      textBot: '#d97706',
      stroke: '#3b1803',
    };
  }
  if (id === 'lv_yi_se') {
    return {
      theme: 'green',
      badge: '八十八番 · 顶番和牌',
      subtitle: '满目青翠 · 绿一色成和',
      seal: '青翠',
      bgInner: '#064e2e',
      bgOuter: '#02120c',
      primary: '#4ade80',
      secondary: '#a7f3d0',
      accent: '#fde047',
      textTop: '#f0fdf4',
      textMid: '#4ade80',
      textBot: '#15803d',
      stroke: '#032914',
    };
  }
  if (id === 'lian_qi_dui' || id === 'qi_dui' || id === 'qi_xing_bu_kao') {
    return {
      theme: 'pairs',
      badge: fan.points >= 88 ? '八十八番 · 顶番和牌' : `${fan.points}番 · 大番和牌`,
      subtitle: id === 'qi_xing_bu_kao' ? '七星齐聚 · 奇牌成和' : '七对成双 · 巧手和牌',
      seal: id === 'qi_xing_bu_kao' ? '七星' : '七对',
      bgInner: '#241a5e',
      bgOuter: '#060918',
      primary: '#a78bfa',
      secondary: '#f472b6',
      accent: '#fde047',
      textTop: '#fff5fb',
      textMid: '#e879f9',
      textBot: '#6d28d9',
      stroke: '#1b0c3b',
    };
  }
  return {
    theme: 'imperial',
    badge:
      fan.points >= 88
        ? '八十八番 · 顶番和牌'
        : fan.points >= 64
          ? '六十四番 · 高番和牌'
          : `${fan.points}番 · 大番和牌`,
    subtitle: '高番成和 · 大获全胜',
    seal: fan.points >= 64 ? '顶番' : '大番',
    bgInner: '#122c5c',
    bgOuter: '#050b1a',
    primary: '#f5cf72',
    secondary: '#38bdf8',
    accent: '#fff3c4',
    textTop: '#fffdf2',
    textMid: '#fae29c',
    textBot: '#c58320',
    stroke: '#1a1104',
  };
}

interface GrandWinCinemaProps {
  payload: GrandWinPayload;
  onFinish: () => void;
}

export const GrandWinCinema: React.FC<GrandWinCinemaProps> = ({ payload, onFinish }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const spec = getVisualSpec(payload.topFan);
  const [phase, setPhase] = useState<'intro' | 'impact' | 'exit'>('intro');

  // Audio + automatic cinema timeline (~3.4s)
  useEffect(() => {
    soundEngine.playGrandWin(payload.topFan.points);
    const t1 = setTimeout(() => setPhase('impact'), 320);
    const t2 = setTimeout(() => setPhase('exit'), 2950);
    const t3 = setTimeout(() => onFinish(), 3450);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
    };
  }, [payload.id, payload.topFan.points, onFinish]);

  // 60 FPS Full-Screen Canvas Particle & Sacred Mandala Engine
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    const startTime = performance.now();

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = window.innerWidth * dpr;
      canvas.height = window.innerHeight * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    interface Particle {
      angle: number;
      radius: number;
      speed: number;
      size: number;
      alpha: number;
      color: string;
      spin: number;
      kind: 'spark' | 'petal' | 'star' | 'leaf';
    }

    const palette = [spec.primary, spec.secondary, spec.accent, '#ffffff'];
    const particles: Particle[] = Array.from({ length: 140 }, (_, i) => ({
      angle: (i / 140) * Math.PI * 2 + Math.random() * 0.4,
      radius: 15 + Math.random() * 140,
      speed: 140 + Math.random() * 340,
      size: 3 + Math.random() * 8,
      alpha: 0.45 + Math.random() * 0.55,
      color: palette[i % palette.length],
      spin: (Math.random() - 0.5) * 6,
      kind:
        spec.theme === 'lotus'
          ? 'petal'
          : spec.theme === 'green'
            ? 'leaf'
            : spec.theme === 'thirteen' || spec.theme === 'pairs'
              ? 'star'
              : 'spark',
    }));

    const drawStar = (cx: number, cy: number, r: number) => {
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const rad = i % 2 === 0 ? r : r * 0.44;
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const px = cx + Math.cos(a) * rad;
        const py = cy + Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    };

    const render = (now: number) => {
      raf = requestAnimationFrame(render);
      const t = (now - startTime) / 1000;
      const w = window.innerWidth;
      const h = window.innerHeight;
      const cx = w / 2;
      const cy = h / 2;

      // 1. Deep radial celestial background
      const bg = ctx.createRadialGradient(cx, cy, 40, cx, cy, Math.max(w, h) * 0.72);
      bg.addColorStop(0, spec.bgInner);
      bg.addColorStop(1, spec.bgOuter);
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // 2. Rotating dramatic sunburst rays
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(t * 0.16);
      const rayCount = 24;
      for (let i = 0; i < rayCount; i++) {
        ctx.rotate((Math.PI * 2) / rayCount);
        const rayGrad = ctx.createLinearGradient(0, 0, Math.max(w, h) * 0.65, 0);
        rayGrad.addColorStop(0, `${spec.primary}38`);
        rayGrad.addColorStop(0.55, `${spec.secondary}14`);
        rayGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = rayGrad;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.max(w, h) * 0.7, -28);
        ctx.lineTo(Math.max(w, h) * 0.7, 28);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      // 3. Theme-Specific Signature Sacred Centerpiece Motif!
      ctx.save();
      ctx.translate(cx, cy);

      if (spec.theme === 'winds') {
        // 4 Giant Gilded Wind Seals orbiting inward in an emerald cyclone!
        const winds = ['東', '南', '西', '北'];
        const orbitR = Math.max(175, 420 - Math.min(t, 0.55) * 440);
        ctx.strokeStyle = `${spec.primary}55`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, orbitR, 0, Math.PI * 2);
        ctx.stroke();

        winds.forEach((ch, idx) => {
          const a = t * 1.45 + (idx * Math.PI) / 2;
          const wx = Math.cos(a) * orbitR;
          const wy = Math.sin(a) * orbitR;
          ctx.save();
          ctx.translate(wx, wy);
          ctx.beginPath();
          ctx.arc(0, 0, 42, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(4, 34, 30, 0.85)';
          ctx.fill();
          ctx.strokeStyle = spec.secondary;
          ctx.lineWidth = 3;
          ctx.stroke();
          ctx.fillStyle = spec.secondary;
          ctx.font = '900 40px "KaiTi", "STKaiti", serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(ch, 0, 2);
          ctx.restore();
        });
      } else if (spec.theme === 'dragons') {
        // Three Dragon Pillars (中 / 發 / 白) in sacred golden triangle!
        const dragons = [
          { ch: '中', col: '#ef4444' },
          { ch: '發', col: '#22c55e' },
          { ch: '白', col: '#38bdf8' },
        ];
        const triR = Math.max(185, 360 - Math.min(t, 0.5) * 350);
        ctx.strokeStyle = `${spec.primary}66`;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        for (let i = 0; i < 3; i++) {
          const a = -Math.PI / 2 + t * 0.55 + (i * Math.PI * 2) / 3;
          const px = Math.cos(a) * triR;
          const py = Math.sin(a) * triR;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.stroke();

        dragons.forEach((d, i) => {
          const a = -Math.PI / 2 + t * 0.55 + (i * Math.PI * 2) / 3;
          const px = Math.cos(a) * triR;
          const py = Math.sin(a) * triR;
          ctx.beginPath();
          ctx.arc(px, py, 44, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(15, 10, 24, 0.88)';
          ctx.fill();
          ctx.strokeStyle = d.col;
          ctx.lineWidth = 4;
          ctx.stroke();
          ctx.fillStyle = d.col;
          ctx.font = '900 42px "KaiTi", "STKaiti", serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(d.ch, px, py + 2);
        });
      } else if (spec.theme === 'lotus') {
        // Blooming 9-Petal Golden Sacred Lotus!
        const bloom = Math.min(1, t / 0.75);
        ctx.rotate(t * 0.22);
        for (let i = 0; i < 9; i++) {
          ctx.save();
          ctx.rotate((i * Math.PI * 2) / 9);
          const pGrad = ctx.createRadialGradient(0, -110 * bloom, 10, 0, -135 * bloom, 130 * bloom);
          pGrad.addColorStop(0, 'rgba(255, 250, 210, 0.55)');
          pGrad.addColorStop(0.65, 'rgba(245, 158, 11, 0.28)');
          pGrad.addColorStop(1, 'rgba(217, 119, 6, 0.04)');
          ctx.fillStyle = pGrad;
          ctx.strokeStyle = 'rgba(253, 224, 71, 0.65)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.ellipse(0, -135 * bloom, 52 * bloom, 128 * bloom, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      } else if (spec.theme === 'thirteen') {
        // 13-Star Zodiac Magic Circle!
        ctx.rotate(t * 0.35);
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.55)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, 225, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, 192, 0, Math.PI * 2);
        ctx.setLineDash([10, 8]);
        ctx.stroke();
        ctx.setLineDash([]);
        for (let i = 0; i < 13; i++) {
          const a = (i * Math.PI * 2) / 13;
          ctx.fillStyle = i % 2 === 0 ? '#fde047' : '#f0abfc';
          drawStar(Math.cos(a) * 208, Math.sin(a) * 208, 14);
        }
      } else {
        // Imperial Rotating Double Golden Mandala Ring
        ctx.rotate(t * 0.3);
        ctx.strokeStyle = `${spec.primary}66`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, 210, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, 180, 0, Math.PI * 2);
        ctx.setLineDash([14, 10]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();

      // 4. Expanding Impact Shockwave Rings (at t = 0.32s)
      if (t > 0.28) {
        const st = t - 0.28;
        for (let k = 0; k < 2; k++) {
          const rt = Math.max(0, st - k * 0.14);
          if (rt > 0 && rt < 1.1) {
            ctx.save();
            ctx.beginPath();
            ctx.arc(cx, cy, 40 + rt * 580, 0, Math.PI * 2);
            ctx.strokeStyle = k === 0 ? spec.primary : spec.secondary;
            ctx.globalAlpha = Math.max(0, (1 - rt / 1.1) * 0.78);
            ctx.lineWidth = 8 * (1 - rt / 1.1);
            ctx.stroke();
            ctx.restore();
          }
        }
      }

      // 5. 60 FPS Dynamic Burst Particles (stars / petals / leaves / sparks)
      for (const p of particles) {
        const dist = p.radius + p.speed * t;
        const wrapDist = dist % (Math.max(w, h) * 0.72);
        const a = p.angle + (spec.theme === 'winds' ? t * 1.1 : t * 0.12);
        const px = cx + Math.cos(a) * wrapDist;
        const py = cy + Math.sin(a) * wrapDist;

        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(t * p.spin + a);
        ctx.fillStyle = p.color;
        ctx.globalAlpha = p.alpha * Math.min(1, wrapDist / 90) * (1 - wrapDist / (Math.max(w, h) * 0.74));

        if (p.kind === 'star') {
          drawStar(0, 0, p.size * 1.4);
        } else if (p.kind === 'petal' || p.kind === 'leaf') {
          ctx.beginPath();
          ctx.ellipse(0, 0, p.size * 1.6, p.size * 0.7, 0, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.ellipse(0, 0, p.size * 2.2, p.size * 0.45, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // 6. Brief impact screen flash at t = 0.32s
      if (t > 0.28 && t < 0.65) {
        const flashAlpha = Math.max(0, 1 - (t - 0.28) / 0.37) * 0.55;
        ctx.fillStyle = `rgba(255, 250, 230, ${flashAlpha})`;
        ctx.fillRect(0, 0, w, h);
      }
    };

    raf = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, [spec]);

  const gradId = `grand-title-${payload.id}`;
  const nameLen = payload.topFan.name.length;

  return (
    <div
      onClick={() => phase === 'impact' && onFinish()}
      className={`fixed inset-0 z-50 overflow-hidden transition-opacity duration-500 ${
        phase === 'exit' ? 'opacity-0' : 'opacity-100'
      }`}
    >
      {/* 60 FPS Full-Screen VFX Canvas */}
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />

      {/* Cinematic Top & Bottom Royal Gold-Edged Letterbox Bars */}
      <div
        className={`absolute top-0 inset-x-0 h-14 bg-[#040915]/95 border-b border-[#e5c176]/55 transition-transform duration-500 flex items-center justify-between px-6 ${
          phase === 'intro' ? '-translate-y-full' : 'translate-y-0'
        }`}
      >
        <div className="flex items-center gap-2 text-xs font-bold tracking-widest text-[#fae2a3]">
          <Sparkles className="w-4 h-4 text-[#f5cf72]" />
          <span>{spec.badge}</span>
        </div>
        <button
          onClick={(e) => {
            e.stopPropagation();
            onFinish();
          }}
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full ms-btn-navy text-xs font-bold"
        >
          <span>跳过演出</span>
          <FastForward className="w-3.5 h-3.5 text-[#f2cb74]" />
        </button>
      </div>

      <div
        className={`absolute bottom-0 inset-x-0 h-14 bg-[#040915]/95 border-t border-[#e5c176]/55 transition-transform duration-500 flex items-center justify-center ${
          phase === 'intro' ? 'translate-y-full' : 'translate-y-0'
        }`}
      >
        <span className="text-xs tracking-[0.35em] text-[#cbb686] font-semibold">
          ◆ {spec.subtitle} ◆
        </span>
      </div>

      {/* Main Dramatic Centerpiece Stage */}
      <div className="relative z-10 w-full h-full flex flex-col items-center justify-center px-4 pointer-events-none">
        {/* Winner Gilded Portrait Banner */}
        <div
          className={`mb-2 flex items-center gap-3 px-5 py-2 rounded-full ms-card-active transition-all duration-500 ${
            phase === 'intro' ? 'opacity-0 -translate-y-6' : 'opacity-100 translate-y-0'
          }`}
        >
          {payload.winnerAvatar && (
            <img
              src={payload.winnerAvatar}
              alt={payload.winnerName}
              className="w-10 h-10 rounded-full object-cover border-2 border-[#fae2a3] shadow-[0_0_16px_rgba(250,226,163,0.65)]"
            />
          )}
          <div className="text-left">
            <div className="text-xs text-[#9ec0ee] font-semibold">
              {payload.isSelfDraw ? '自摸和牌' : '点炮和牌'}
            </div>
            <div className="text-base font-black text-[#fff6df] tracking-wide">
              {payload.winnerName}
            </div>
          </div>
          <div className="pl-3 border-l border-[#d4a955]/45 text-right">
            <span className="text-2xl font-black ms-title-gold">{payload.totalFan}</span>
            <span className="text-xs font-bold text-[#fae2a3] ml-0.5">番</span>
          </div>
        </div>

        {/* Colossal Sculpted Calligraphy Title Slam */}
        <div
          className={`relative flex items-center justify-center transition-all duration-500 ${
            phase === 'intro'
              ? 'opacity-0 scale-150'
              : 'opacity-100 scale-100'
          }`}
        >
          <svg
            viewBox="0 0 840 240"
            className="w-[92vw] max-w-[780px] h-auto overflow-visible"
            style={{
              filter: `drop-shadow(0 12px 28px rgba(0,0,0,0.92)) drop-shadow(0 0 36px ${spec.primary})`,
            }}
          >
            <defs>
              <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={spec.textTop} />
                <stop offset="48%" stopColor={spec.textMid} />
                <stop offset="100%" stopColor={spec.textBot} />
              </linearGradient>
            </defs>
            <text
              x="420"
              y="126"
              textAnchor="middle"
              dominantBaseline="central"
              fontFamily='"KaiTi", "STKaiti", "Songti SC", "SimSun", serif'
              fontWeight="900"
              fontSize={nameLen >= 5 ? '118' : nameLen === 4 ? '140' : '168'}
              letterSpacing={nameLen >= 5 ? '8' : '18'}
              fill={spec.stroke}
              stroke={spec.stroke}
              strokeWidth="24"
              strokeLinejoin="round"
            >
              {payload.topFan.name}
            </text>
            <text
              x="420"
              y="126"
              textAnchor="middle"
              dominantBaseline="central"
              fontFamily='"KaiTi", "STKaiti", "Songti SC", "SimSun", serif'
              fontWeight="900"
              fontSize={nameLen >= 5 ? '118' : nameLen === 4 ? '140' : '168'}
              letterSpacing={nameLen >= 5 ? '8' : '18'}
              fill={`url(#${gradId})`}
              stroke="rgba(255,255,255,0.58)"
              strokeWidth="3"
              strokeLinejoin="round"
            >
              {payload.topFan.name}
            </text>
          </svg>

          {/* Traditional Vermilion Imperial Seal Stamp */}
          <div
            className="hidden sm:flex absolute -right-4 top-6 w-12 h-12 rounded-lg bg-red-700/95 border-2 border-[#fae2a3] shadow-2xl items-center justify-center rotate-6"
            style={{ fontFamily: '"KaiTi", "STKaiti", serif' }}
          >
            <span className="text-base font-black text-[#fff4d4] leading-tight text-center">
              {spec.seal}
            </span>
          </div>
        </div>

        {/* Winning Hand Fan-In Display */}
        {payload.handTiles.length > 0 && (
          <div
            className={`mt-4 px-4 py-2.5 rounded-2xl ms-panel-soft flex items-center gap-1 flex-wrap justify-center transition-all duration-700 delay-150 ${
              phase === 'intro' ? 'opacity-0 translate-y-8' : 'opacity-100 translate-y-0'
            }`}
          >
            {payload.handTiles.map((t, idx) => (
              <TileMini
                key={`${t.id}_${idx}`}
                kind={t.kind}
                size="sm"
                highlight={t.kind === payload.winTile}
                themeOverride={payload.winnerTileTheme}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
