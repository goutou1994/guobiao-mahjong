import {
  DRAGON_GREEN,
  DRAGON_RED,
  DRAGON_WHITE,
  FLOWER_START,
  getRank,
  isDragonTile,
  isFlowerTile,
  isTiao,
  isTong,
  isWan,
  isWindTile,
  type TileKind,
} from '@mahjong/shared';
import {
  drawCornerRank,
  drawEngravedText,
  drawFourPointSparkle,
  drawStarPath,
  drawThemedBase,
  FLOWER_CHARS,
  FLOWER_SUBS,
  roundedRectPath,
  TILE_H_PX as H,
  TILE_W_PX as W,
  WIND_CHAR,
  ZH_NUM,
  type ThemedTileRenderer,
} from './tileThemeTypes';

type BallStyle = 'poke' | 'great' | 'ultra' | 'master' | 'quick';

function drawPokeball(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  style: BallStyle,
  bumpMode: boolean
): void {
  ctx.save();
  if (bumpMode) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = '#6c6c6c';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.28, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.restore();
    return;
  }

  // Soft drop ring
  ctx.beginPath();
  ctx.arc(cx + 2, cy + 3, r + 2, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  ctx.fill();

  // Clip circle
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();

  // Lower white hemisphere
  const botGrad = ctx.createRadialGradient(cx - r * 0.25, cy + r * 0.2, r * 0.1, cx, cy, r);
  botGrad.addColorStop(0, '#ffffff');
  botGrad.addColorStop(1, '#d1d5db');
  ctx.fillStyle = botGrad;
  ctx.fillRect(cx - r, cy, r * 2, r);

  // Upper hemisphere by ball type
  const topColors: Record<BallStyle, [string, string]> = {
    poke: ['#ef4444', '#b91c1c'],
    great: ['#3b82f6', '#1d4ed8'],
    ultra: ['#334155', '#0f172a'],
    master: ['#9333ea', '#581c87'],
    quick: ['#0ea5e9', '#0369a1'],
  };
  const [tc1, tc2] = topColors[style];
  const topGrad = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.35, r * 0.08, cx, cy - r * 0.1, r);
  topGrad.addColorStop(0, tc1);
  topGrad.addColorStop(1, tc2);
  ctx.fillStyle = topGrad;
  ctx.fillRect(cx - r, cy - r, r * 2, r);

  // Special markings per ball type
  if (style === 'great') {
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.85, cy - r * 0.65);
    ctx.lineTo(cx - r * 0.25, cy - r * 0.22);
    ctx.lineTo(cx - r * 0.45, cy - r * 0.05);
    ctx.lineTo(cx - r * 0.95, cy - r * 0.35);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(cx + r * 0.85, cy - r * 0.65);
    ctx.lineTo(cx + r * 0.25, cy - r * 0.22);
    ctx.lineTo(cx + r * 0.45, cy - r * 0.05);
    ctx.lineTo(cx + r * 0.95, cy - r * 0.35);
    ctx.closePath();
    ctx.fill();
  } else if (style === 'ultra') {
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = r * 0.2;
    ctx.beginPath();
    ctx.arc(cx, cy - r * 0.15, r * 0.52, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
    ctx.fillStyle = '#facc15';
    ctx.fillRect(cx - r * 0.55, cy - r * 0.95, r * 0.2, r * 0.72);
    ctx.fillRect(cx + r * 0.35, cy - r * 0.95, r * 0.2, r * 0.72);
  } else if (style === 'master') {
    // Master Ball pink orbs + white M
    ctx.fillStyle = '#ec4899';
    ctx.beginPath();
    ctx.ellipse(cx - r * 0.56, cy - r * 0.44, r * 0.26, r * 0.2, -0.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(cx + r * 0.56, cy - r * 0.44, r * 0.26, r * 0.2, 0.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 ${Math.round(r * 0.46)}px "Arial Black", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('M', cx, cy - r * 0.42);
  } else if (style === 'quick') {
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.2, cy - r);
    ctx.lineTo(cx + r * 0.2, cy - r);
    ctx.lineTo(cx + r * 0.14, cy);
    ctx.lineTo(cx - r * 0.14, cy);
    ctx.closePath();
    ctx.fill();
  }

  // Center black belt
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(cx - r, cy - r * 0.11, r * 2, r * 0.22);

  // Specular glossy arc
  ctx.beginPath();
  ctx.ellipse(cx - r * 0.32, cy - r * 0.48, r * 0.28, r * 0.13, -0.5, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.42)';
  ctx.fill();
  ctx.restore();

  // Outer crisp rim + center button
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = Math.max(3, r * 0.08);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.3, 0, Math.PI * 2);
  ctx.fillStyle = '#1e293b';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.21, 0, Math.PI * 2);
  ctx.fillStyle = '#f8fafc';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.12, 0, Math.PI * 2);
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = Math.max(1.5, r * 0.04);
  ctx.stroke();
  ctx.restore();
}

function drawLightningBoltRod(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  w: number,
  h: number,
  fill1: string,
  fill2: string,
  outline: string,
  bumpMode: boolean,
  angle = 0
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);

  // Stylized jagged thunderbolt stick
  ctx.beginPath();
  ctx.moveTo(w * 0.15, -h * 0.5);
  ctx.lineTo(-w * 0.45, -h * 0.02);
  ctx.lineTo(w * 0.04, -h * 0.02);
  ctx.lineTo(-w * 0.2, h * 0.5);
  ctx.lineTo(w * 0.46, h * 0.02);
  ctx.lineTo(-w * 0.04, h * 0.02);
  ctx.closePath();

  if (bumpMode) {
    ctx.fillStyle = '#606060';
    ctx.fill();
    ctx.restore();
    return;
  }

  const grad = ctx.createLinearGradient(0, -h * 0.5, 0, h * 0.5);
  grad.addColorStop(0, fill1);
  grad.addColorStop(1, fill2);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = outline;
  ctx.lineWidth = Math.max(3, w * 0.09);
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Inner bright core gleam
  ctx.beginPath();
  ctx.moveTo(w * 0.06, -h * 0.34);
  ctx.lineTo(-w * 0.18, -h * 0.04);
  ctx.lineTo(w * 0.16, h * 0.04);
  ctx.lineTo(-w * 0.06, h * 0.32);
  ctx.strokeStyle = 'rgba(255,255,255,0.82)';
  ctx.lineWidth = Math.max(2, w * 0.07);
  ctx.stroke();
  ctx.restore();
}

/** Full adorable Pikachu illustration (for 1-Tiao and card back!) */
function drawPikachuCharacter(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale: number,
  bumpMode: boolean,
  headOnly = false
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);

  if (bumpMode) {
    ctx.beginPath();
    ctx.arc(0, 0, 120, 0, Math.PI * 2);
    ctx.fillStyle = '#686868';
    ctx.fill();
    ctx.restore();
    return;
  }

  // Jagged lightning tail behind body
  if (!headOnly) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(45, 72);
    ctx.lineTo(86, 30);
    ctx.lineTo(68, 12);
    ctx.lineTo(126, -42);
    ctx.lineTo(100, -96);
    ctx.lineTo(156, -72);
    ctx.lineTo(116, -2);
    ctx.lineTo(132, 16);
    ctx.lineTo(68, 86);
    ctx.closePath();
    ctx.fillStyle = '#facc15';
    ctx.fill();
    ctx.strokeStyle = '#713f12';
    ctx.lineWidth = 6;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Brown tail base
    ctx.beginPath();
    ctx.moveTo(45, 72);
    ctx.lineTo(82, 34);
    ctx.lineTo(94, 52);
    ctx.lineTo(68, 86);
    ctx.closePath();
    ctx.fillStyle = '#92400e';
    ctx.fill();
    ctx.restore();

    // Plump yellow body & little feet
    ctx.fillStyle = '#eab308';
    ctx.strokeStyle = '#713f12';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.ellipse(-44, 134, 24, 14, -0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(44, 134, 24, 14, 0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    const bodyGrad = ctx.createRadialGradient(-18, 30, 15, 0, 56, 95);
    bodyGrad.addColorStop(0, '#fef08a');
    bodyGrad.addColorStop(0.55, '#facc15');
    bodyGrad.addColorStop(1, '#eab308');
    ctx.beginPath();
    ctx.ellipse(0, 62, 76, 78, 0, 0, Math.PI * 2);
    ctx.fillStyle = bodyGrad;
    ctx.fill();
    ctx.strokeStyle = '#713f12';
    ctx.lineWidth = 6;
    ctx.stroke();

    // Little arms raised cheerfully
    ctx.beginPath();
    ctx.ellipse(-66, 38, 22, 14, -0.5, 0, Math.PI * 2);
    ctx.fillStyle = '#facc15';
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(66, 38, 22, 14, 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  const headY = headOnly ? 16 : -44;

  // Iconic long black-tipped ears
  const drawEar = (side: -1 | 1) => {
    ctx.save();
    ctx.translate(side * 52, headY - 52);
    ctx.rotate(side * 0.42);
    ctx.beginPath();
    ctx.ellipse(0, -56, 22, 68, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#facc15';
    ctx.fill();

    // Clip black ear tip
    ctx.save();
    ctx.clip();
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-35, -130, 70, 52);
    ctx.restore();

    ctx.strokeStyle = '#713f12';
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.restore();
  };
  drawEar(-1);
  drawEar(1);

  // Round cute head
  const headGrad = ctx.createRadialGradient(-22, headY - 26, 12, 0, headY, 92);
  headGrad.addColorStop(0, '#fef08a');
  headGrad.addColorStop(0.6, '#facc15');
  headGrad.addColorStop(1, '#eab308');
  ctx.beginPath();
  ctx.ellipse(0, headY, 84, 74, 0, 0, Math.PI * 2);
  ctx.fillStyle = headGrad;
  ctx.fill();
  ctx.strokeStyle = '#713f12';
  ctx.lineWidth = 6;
  ctx.stroke();

  // Sparkling eyes
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(side * 34, headY - 8, 13, 0, Math.PI * 2);
    ctx.fillStyle = '#0f172a';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(side * 34 - 4, headY - 13, 5, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
  }

  // Bright crimson electric cheeks
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(side * 54, headY + 20, 18, 0, Math.PI * 2);
    ctx.fillStyle = '#ef4444';
    ctx.fill();
    ctx.strokeStyle = '#b91c1c';
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }

  // Tiny nose + cute ":3" smile
  ctx.beginPath();
  ctx.moveTo(-5, headY + 4);
  ctx.lineTo(5, headY + 4);
  ctx.lineTo(0, headY + 10);
  ctx.closePath();
  ctx.fillStyle = '#1e293b';
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(-18, headY + 20);
  ctx.quadraticCurveTo(-9, headY + 30, 0, headY + 19);
  ctx.quadraticCurveTo(9, headY + 30, 18, headY + 20);
  ctx.strokeStyle = '#713f12';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.stroke();

  // Electric sparks crackling from cheeks
  drawLightningBoltRod(ctx, -110, headY + 16, 26, 56, '#fef08a', '#f59e0b', '#92400e', false, -0.45);
  drawLightningBoltRod(ctx, 110, headY + 16, 26, 56, '#fef08a', '#f59e0b', '#92400e', false, 0.45);

  ctx.restore();
}

/** Subtle Pokemon-themed emblem watermark behind 1..9 Wan */
function drawWanPokemonWatermark(ctx: CanvasRenderingContext2D, rank: number): void {
  ctx.save();
  ctx.globalAlpha = 0.22;
  const cx = W / 2;
  const cy = H / 2 + 6;
  if (rank === 1) {
    // Pikachu lightning bolt aura
    drawLightningBoltRod(ctx, cx, cy, 180, 340, '#f59e0b', '#d97706', '#92400e', false);
  } else if (rank === 2) {
    // Charmander flame
    ctx.fillStyle = '#ea580c';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 170);
    ctx.quadraticCurveTo(cx + 140, cy - 20, cx + 80, cy + 140);
    ctx.quadraticCurveTo(cx, cy + 190, cx - 80, cy + 140);
    ctx.quadraticCurveTo(cx - 140, cy - 20, cx, cy - 170);
    ctx.fill();
  } else if (rank === 3) {
    // Squirtle water swirl
    ctx.strokeStyle = '#0284c7';
    ctx.lineWidth = 24;
    ctx.beginPath();
    ctx.arc(cx, cy, 130, 0, Math.PI * 1.75);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, 74, 0.6, Math.PI * 2.2);
    ctx.stroke();
  } else if (rank === 4) {
    // Bulbasaur leaf crest
    ctx.fillStyle = '#16a34a';
    ctx.beginPath();
    ctx.ellipse(cx - 56, cy, 62, 130, -0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(cx + 56, cy, 62, 130, 0.35, 0, Math.PI * 2);
    ctx.fill();
  } else if (rank === 5) {
    // Eevee fluffy star crest
    drawStarPath(ctx, cx, cy, 165, 82, 8);
    ctx.fillStyle = '#b45309';
    ctx.fill();
  } else if (rank === 6) {
    // Jigglypuff musical curl
    ctx.strokeStyle = '#ec4899';
    ctx.lineWidth = 22;
    ctx.beginPath();
    ctx.arc(cx, cy, 128, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#ec4899';
    ctx.font = '900 180px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('♪', cx, cy + 10);
  } else if (rank === 7) {
    // Gengar spooky crescent
    ctx.fillStyle = '#7e22ce';
    ctx.beginPath();
    ctx.arc(cx, cy, 145, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fbf3d5';
    ctx.beginPath();
    ctx.arc(cx, cy - 42, 118, 0, Math.PI * 2);
    ctx.fill();
  } else if (rank === 8) {
    // Snorlax round belly badge
    ctx.fillStyle = '#0f766e';
    ctx.beginPath();
    ctx.arc(cx, cy, 150, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fde68a';
    ctx.beginPath();
    ctx.arc(cx, cy + 18, 108, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Mewtwo psychic concentric rings
    ctx.strokeStyle = '#9333ea';
    ctx.lineWidth = 14;
    for (const rr of [60, 105, 150]) {
      ctx.beginPath();
      ctx.arc(cx, cy, rr, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.restore();
}

export const pikachuTheme: ThemedTileRenderer = {
  renderBack(ctx) {
    // Electric yellow gradient backing
    const bg = ctx.createRadialGradient(W * 0.4, H * 0.3, 40, W * 0.5, H * 0.5, H * 0.72);
    bg.addColorStop(0, '#fef08a');
    bg.addColorStop(0.45, '#facc15');
    bg.addColorStop(1, '#ca8a04');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Ornate golden-brown double frame
    roundedRectPath(ctx, 26, 26, W - 52, H - 52, 42);
    ctx.strokeStyle = '#fef9c3';
    ctx.lineWidth = 10;
    ctx.stroke();

    roundedRectPath(ctx, 44, 44, W - 88, H - 88, 32);
    ctx.strokeStyle = '#92400e';
    ctx.lineWidth = 5;
    ctx.stroke();

    // Mini Pokéballs in the 4 corners
    for (const [bx, by] of [
      [88, 88],
      [W - 88, 88],
      [88, H - 88],
      [W - 88, H - 88],
    ]) {
      drawPokeball(ctx, bx, by, 26, 'poke', false);
    }

    // Center Pikachu cute face + thunder aura
    ctx.save();
    ctx.beginPath();
    ctx.arc(W / 2, H / 2 + 12, 168, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 251, 235, 0.42)';
    ctx.fill();
    ctx.restore();

    drawPikachuCharacter(ctx, W / 2, H / 2 + 12, 1.32, false, true);

    // Bottom lightning emblem badge
    drawFourPointSparkle(ctx, W / 2 - 120, H - 108, 22, '#fffbeb');
    drawFourPointSparkle(ctx, W / 2 + 120, H - 108, 22, '#fffbeb');
    ctx.fillStyle = '#78350f';
    ctx.font = '900 32px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('⚡ PIKACHU ⚡', W / 2, H - 88);
  },

  renderFace(ctx, kind, bumpMode) {
    drawThemedBase(ctx, bumpMode, ['#fffdf2', '#fbf2d4', '#efdca3'], 'rgba(202, 138, 4, 0.38)');

    // Tiny Pokéball charm top-right on every face
    if (!bumpMode && !isFlowerTile(kind)) {
      drawPokeball(ctx, W - 64, 62, 22, 'poke', false);
    }

    if (isWan(kind)) {
      const rank = getRank(kind);
      drawCornerRank(ctx, String(rank), '#b45309', bumpMode);
      if (!bumpMode) drawWanPokemonWatermark(ctx, rank);

      drawEngravedText(
        ctx,
        ZH_NUM[rank - 1],
        W / 2,
        216,
        '900 208px "KaiTi", "STKaiti", "Songti SC", serif',
        '#1e3a8a',
        bumpMode
      );
      drawEngravedText(
        ctx,
        '萬',
        W / 2,
        476,
        '900 222px "KaiTi", "STKaiti", "Songti SC", serif',
        '#dc2626',
        bumpMode
      );
      return;
    }

    if (isTong(kind)) {
      const rank = getRank(kind);
      drawCornerRank(ctx, String(rank), '#dc2626', bumpMode);

      if (rank === 1) {
        // Grand Master Ball with golden lightning halo!
        if (!bumpMode) {
          drawStarPath(ctx, W / 2, 354, 198, 152, 12);
          ctx.fillStyle = 'rgba(250, 204, 21, 0.34)';
          ctx.fill();
          ctx.strokeStyle = '#d97706';
          ctx.lineWidth = 4;
          ctx.stroke();
        }
        drawPokeball(ctx, W / 2, 354, 152, 'master', bumpMode);
        return;
      }

      const layouts: Record<number, Array<[number, number, number, BallStyle]>> = {
        2: [
          [256, 216, 94, 'great'],
          [256, 480, 94, 'poke'],
        ],
        3: [
          [154, 184, 72, 'great'],
          [256, 348, 72, 'poke'],
          [358, 512, 72, 'ultra'],
        ],
        4: [
          [162, 212, 76, 'great'],
          [350, 212, 76, 'ultra'],
          [162, 476, 76, 'ultra'],
          [350, 476, 76, 'great'],
        ],
        5: [
          [150, 188, 68, 'great'],
          [362, 188, 68, 'ultra'],
          [256, 348, 68, 'poke'],
          [150, 508, 68, 'ultra'],
          [362, 508, 68, 'great'],
        ],
        6: [
          [166, 174, 62, 'ultra'],
          [346, 174, 62, 'ultra'],
          [166, 362, 62, 'poke'],
          [346, 362, 62, 'poke'],
          [166, 514, 62, 'poke'],
          [346, 514, 62, 'poke'],
        ],
        7: [
          [142, 164, 52, 'quick'],
          [256, 206, 52, 'quick'],
          [370, 248, 52, 'quick'],
          [170, 392, 56, 'poke'],
          [342, 392, 56, 'poke'],
          [170, 532, 56, 'poke'],
          [342, 532, 56, 'poke'],
        ],
        8: [
          [166, 152, 52, 'great'],
          [346, 152, 52, 'great'],
          [166, 282, 52, 'great'],
          [346, 282, 52, 'great'],
          [166, 412, 52, 'great'],
          [346, 412, 52, 'great'],
          [166, 542, 52, 'great'],
          [346, 542, 52, 'great'],
        ],
        9: [
          [134, 172, 52, 'ultra'],
          [256, 172, 52, 'ultra'],
          [378, 172, 52, 'ultra'],
          [134, 348, 52, 'poke'],
          [256, 348, 52, 'poke'],
          [378, 348, 52, 'poke'],
          [134, 524, 52, 'great'],
          [256, 524, 52, 'great'],
          [378, 524, 52, 'great'],
        ],
      };

      for (const [cx, cy, r, st] of layouts[rank] ?? []) {
        drawPokeball(ctx, cx, cy, r, st, bumpMode);
      }
      return;
    }

    if (isTiao(kind)) {
      const rank = getRank(kind);
      drawCornerRank(ctx, String(rank), '#d97706', bumpMode);
      if (rank === 1) {
        drawPikachuCharacter(ctx, W / 2 - 12, H / 2 + 28, 1.24, bumpMode, false);
        return;
      }

      const Y: [string, string, string] = ['#fef08a', '#eab308', '#854d0e'];
      const B: [string, string, string] = ['#7dd3fc', '#0284c7', '#1e3a8a'];
      const R: [string, string, string] = ['#fca5a5', '#dc2626', '#7f1d1d'];

      const layouts: Record<number, Array<[number, number, number, number, [string, string, string], number?]>> = {
        2: [
          [256, 218, 86, 198, B],
          [256, 474, 86, 198, Y],
        ],
        3: [
          [256, 206, 80, 184, B],
          [164, 464, 80, 184, Y],
          [348, 464, 80, 184, Y],
        ],
        4: [
          [168, 218, 80, 190, B],
          [344, 218, 80, 190, Y],
          [168, 472, 80, 190, Y],
          [344, 472, 80, 190, B],
        ],
        5: [
          [146, 212, 74, 184, Y],
          [366, 212, 74, 184, B],
          [256, 348, 74, 184, R],
          [146, 484, 74, 184, B],
          [366, 484, 74, 184, Y],
        ],
        6: [
          [150, 218, 74, 188, Y],
          [256, 218, 74, 188, Y],
          [362, 218, 74, 188, Y],
          [150, 474, 74, 188, B],
          [256, 474, 74, 188, B],
          [362, 474, 74, 188, B],
        ],
        7: [
          [256, 170, 68, 146, R],
          [148, 348, 68, 150, Y],
          [256, 348, 68, 150, B],
          [364, 348, 68, 150, Y],
          [148, 520, 68, 150, Y],
          [256, 520, 68, 150, B],
          [364, 520, 68, 150, Y],
        ],
        8: [
          [144, 214, 68, 174, Y],
          [256, 224, 58, 148, Y, 0.35],
          [256, 224, 58, 148, Y, -0.35],
          [368, 214, 68, 174, Y],
          [144, 476, 68, 174, B],
          [256, 466, 58, 148, B, 0.35],
          [256, 466, 58, 148, B, -0.35],
          [368, 476, 68, 174, B],
        ],
        9: [
          [146, 174, 68, 146, Y],
          [256, 174, 68, 146, R],
          [366, 174, 68, 146, B],
          [146, 348, 68, 146, Y],
          [256, 348, 68, 146, R],
          [366, 348, 68, 146, B],
          [146, 522, 68, 146, Y],
          [256, 522, 68, 146, R],
          [366, 522, 68, 146, B],
        ],
      };

      for (const [cx, cy, w, h, col, ang] of layouts[rank] ?? []) {
        drawLightningBoltRod(ctx, cx, cy, w, h, col[0], col[1], col[2], bumpMode, ang ?? 0);
      }
      return;
    }

    if (isWindTile(kind)) {
      const idx = kind - 27;
      if (!bumpMode) {
        const badgeColors = ['#eab308', '#ef4444', '#0ea5e9', '#6366f1'];
        const labels = ['⚡ 闪电鸟', '🔥 火焰鸟', '❄️ 急冻鸟', '🌙 洛奇亚'];
        ctx.save();
        ctx.beginPath();
        ctx.arc(W / 2, H / 2 + 8, 165, 0, Math.PI * 2);
        ctx.fillStyle = badgeColors[idx];
        ctx.globalAlpha = 0.14;
        ctx.fill();
        ctx.globalAlpha = 0.45;
        ctx.strokeStyle = badgeColors[idx];
        ctx.lineWidth = 6;
        ctx.stroke();
        ctx.globalAlpha = 0.85;
        ctx.fillStyle = '#78350f';
        ctx.font = '800 32px "PingFang SC", "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(labels[idx], W / 2, H - 72);
        ctx.restore();
      }
      drawEngravedText(
        ctx,
        WIND_CHAR[idx],
        W / 2,
        H / 2 + 2,
        '900 306px "KaiTi", "STKaiti", "Songti SC", serif',
        '#1e293b',
        bumpMode
      );
      return;
    }

    if (isDragonTile(kind)) {
      if (kind === DRAGON_RED) {
        if (!bumpMode) {
          // Blazing Charizard flame aura
          ctx.save();
          ctx.fillStyle = 'rgba(249, 115, 22, 0.22)';
          drawStarPath(ctx, W / 2, H / 2 + 8, 195, 130, 10);
          ctx.fill();
          ctx.restore();
        }
        drawEngravedText(
          ctx,
          '中',
          W / 2,
          H / 2 + 10,
          '900 324px "KaiTi", "STKaiti", serif',
          '#dc2626',
          bumpMode
        );
      } else if (kind === DRAGON_GREEN) {
        if (!bumpMode) {
          ctx.save();
          ctx.fillStyle = 'rgba(22, 163, 74, 0.2)';
          drawStarPath(ctx, W / 2, H / 2 + 8, 190, 128, 8);
          ctx.fill();
          ctx.restore();
        }
        drawEngravedText(
          ctx,
          '發',
          W / 2,
          H / 2 + 10,
          '900 300px "KaiTi", "STKaiti", serif',
          '#15803d',
          bumpMode
        );
      } else if (kind === DRAGON_WHITE) {
        // Pokédex (宝可梦图鉴) frame!
        ctx.save();
        const x = 76;
        const y = 96;
        const fw = W - 152;
        const fh = H - 192;
        if (bumpMode) {
          roundedRectPath(ctx, x, y, fw, fh, 28);
          ctx.strokeStyle = '#606060';
          ctx.lineWidth = 28;
          ctx.stroke();
          ctx.restore();
          return;
        }
        roundedRectPath(ctx, x, y, fw, fh, 28);
        ctx.strokeStyle = '#dc2626';
        ctx.lineWidth = 20;
        ctx.stroke();

        // Top Pokédex scanner lights
        ctx.beginPath();
        ctx.arc(x + 56, y + 54, 24, 0, Math.PI * 2);
        ctx.fillStyle = '#0ea5e9';
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 5;
        ctx.stroke();

        const leds: Array<[number, string]> = [
          [x + 114, '#ef4444'],
          [x + 148, '#facc15'],
          [x + 182, '#22c55e'],
        ];
        for (const [lx, col] of leds) {
          ctx.beginPath();
          ctx.arc(lx, y + 42, 10, 0, Math.PI * 2);
          ctx.fillStyle = col;
          ctx.fill();
        }

        // Inner screen border
        roundedRectPath(ctx, x + 30, y + 98, fw - 60, fh - 134, 16);
        ctx.strokeStyle = '#1e3a8a';
        ctx.lineWidth = 8;
        ctx.stroke();

        ctx.fillStyle = 'rgba(14, 165, 233, 0.1)';
        ctx.fill();
        ctx.restore();
      }
      return;
    }

    if (isFlowerTile(kind)) {
      const idx = kind - FLOWER_START;
      const pokeFlowers = [
        { sub: '叶伊布', main: '#15803d', bg: '#bbf7d0' },
        { sub: '火伊布', main: '#ea580c', bg: '#fed7aa' },
        { sub: '雷伊布', main: '#ca8a04', bg: '#fef08a' },
        { sub: '冰伊布', main: '#0284c7', bg: '#bae6fd' },
        { sub: '仙子伊布', main: '#db2777', bg: '#fbcfe8' },
        { sub: '太阳伊布', main: '#7e22ce', bg: '#e9d5ff' },
        { sub: '妙蛙花', main: '#059669', bg: '#a7f3d0' },
        { sub: '月伊布', main: '#b45309', bg: '#fde68a' },
      ];
      const info = pokeFlowers[idx] ?? pokeFlowers[0];
      drawCornerRank(ctx, FLOWER_SUBS[idx], info.main, bumpMode);

      if (!bumpMode) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(W / 2, H / 2 + 16, 164, 0, Math.PI * 2);
        ctx.fillStyle = info.bg;
        ctx.globalAlpha = 0.55;
        ctx.fill();
        ctx.globalAlpha = 1;
        drawPokeball(ctx, W - 78, 72, 34, idx % 2 === 0 ? 'poke' : 'ultra', false);
        ctx.fillStyle = info.main;
        ctx.font = '800 34px "PingFang SC", "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(info.sub, W / 2, H - 72);
        ctx.restore();
      }

      drawEngravedText(
        ctx,
        FLOWER_CHARS[idx],
        W / 2,
        H / 2 + 12,
        '900 240px "KaiTi", "STKaiti", serif',
        info.main,
        bumpMode
      );
    }
  },
};
