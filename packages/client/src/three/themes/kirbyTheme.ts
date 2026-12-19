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

function drawWarpStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  bumpMode: boolean
): void {
  ctx.save();
  if (bumpMode) {
    drawStarPath(ctx, cx, cy, r, r * 0.48, 5);
    ctx.fillStyle = '#686868';
    ctx.fill();
    ctx.restore();
    return;
  }

  const grad = ctx.createRadialGradient(cx - r * 0.2, cy - r * 0.25, r * 0.1, cx, cy, r);
  grad.addColorStop(0, '#fef9c3');
  grad.addColorStop(0.55, '#facc15');
  grad.addColorStop(1, '#d97706');

  drawStarPath(ctx, cx, cy, r, r * 0.48, 5);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = '#92400e';
  ctx.lineWidth = Math.max(3, r * 0.07);
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Inner gleaming star
  drawStarPath(ctx, cx, cy, r * 0.56, r * 0.26, 5);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
  ctx.fill();
  ctx.restore();
}

function drawMiniKirbyOrb(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  bumpMode: boolean
): void {
  ctx.save();
  if (bumpMode) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = '#6c6c6c';
    ctx.fill();
    ctx.restore();
    return;
  }

  const grad = ctx.createRadialGradient(cx - r * 0.28, cy - r * 0.3, r * 0.1, cx, cy, r);
  grad.addColorStop(0, '#fbcfe8');
  grad.addColorStop(0.6, '#f472b6');
  grad.addColorStop(1, '#db2777');

  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = '#9d174d';
  ctx.lineWidth = Math.max(3, r * 0.08);
  ctx.stroke();

  // Iconic tall blue-black Kirby oval eyes
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(cx + side * r * 0.22, cy - r * 0.14, r * 0.11, r * 0.25, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#0f172a';
    ctx.fill();
    // Blue iris bottom glow
    ctx.beginPath();
    ctx.ellipse(cx + side * r * 0.22, cy - r * 0.01, r * 0.07, r * 0.09, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#3b82f6';
    ctx.fill();
    // White top shine
    ctx.beginPath();
    ctx.ellipse(cx + side * r * 0.22, cy - r * 0.24, r * 0.06, r * 0.09, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();

    // Rosy oval cheeks
    ctx.beginPath();
    ctx.ellipse(cx + side * r * 0.48, cy + r * 0.14, r * 0.15, r * 0.09, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#f43f5e';
    ctx.fill();
  }

  // Cheerful open smile
  ctx.beginPath();
  ctx.arc(cx, cy + r * 0.14, r * 0.16, 0, Math.PI, false);
  ctx.closePath();
  ctx.fillStyle = '#be123c';
  ctx.fill();
  ctx.restore();
}

function drawMaximTomato(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  bumpMode: boolean
): void {
  ctx.save();
  if (bumpMode) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = '#686868';
    ctx.fill();
    ctx.restore();
    return;
  }

  const grad = ctx.createRadialGradient(cx - r * 0.28, cy - r * 0.28, r * 0.1, cx, cy, r);
  grad.addColorStop(0, '#f87171');
  grad.addColorStop(0.55, '#dc2626');
  grad.addColorStop(1, '#991b1b');

  ctx.beginPath();
  ctx.ellipse(cx, cy + r * 0.06, r * 0.96, r * 0.86, 0, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = '#7f1d1d';
  ctx.lineWidth = Math.max(3, r * 0.07);
  ctx.stroke();

  // Green leafy crown
  drawStarPath(ctx, cx, cy - r * 0.68, r * 0.42, r * 0.18, 5);
  ctx.fillStyle = '#22c55e';
  ctx.fill();
  ctx.strokeStyle = '#14532d';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Classic white M emblem
  ctx.fillStyle = '#fffbeb';
  ctx.font = `900 ${Math.round(r * 0.85)}px "Arial Black", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('M', cx, cy + r * 0.16);
  ctx.restore();
}

function drawDreamStarCandy(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  bumpMode: boolean
): void {
  ctx.save();
  if (bumpMode) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = '#6c6c6c';
    ctx.fill();
    ctx.restore();
    return;
  }
  const grad = ctx.createRadialGradient(cx - r * 0.25, cy - r * 0.25, r * 0.08, cx, cy, r);
  grad.addColorStop(0, '#bae6fd');
  grad.addColorStop(0.6, '#38bdf8');
  grad.addColorStop(1, '#0284c7');
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = '#075985';
  ctx.lineWidth = Math.max(3, r * 0.08);
  ctx.stroke();

  drawWarpStar(ctx, cx, cy, r * 0.68, false);
  ctx.restore();
}

function drawStarRodStick(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  w: number,
  h: number,
  c1: string,
  c2: string,
  bumpMode: boolean,
  angle = 0
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);

  if (bumpMode) {
    roundedRectPath(ctx, -w * 0.26, -h * 0.45, w * 0.52, h * 0.9, w * 0.22);
    ctx.fillStyle = '#666666';
    ctx.fill();
    ctx.restore();
    return;
  }

  // Candy-striped magic wand shaft
  const grad = ctx.createLinearGradient(-w * 0.22, 0, w * 0.22, 0);
  grad.addColorStop(0, c2);
  grad.addColorStop(0.5, c1);
  grad.addColorStop(1, c2);
  roundedRectPath(ctx, -w * 0.2, -h * 0.34, w * 0.4, h * 0.78, w * 0.18);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = '#831843';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // White spiral stripes
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 5;
  for (let sy = -h * 0.16; sy <= h * 0.28; sy += h * 0.2) {
    ctx.beginPath();
    ctx.moveTo(-w * 0.16, sy - 6);
    ctx.lineTo(w * 0.16, sy + 6);
    ctx.stroke();
  }

  // Golden star tip on top of Star Rod!
  drawWarpStar(ctx, 0, -h * 0.36, w * 0.44, false);
  ctx.restore();
}

/** Full joyful Kirby riding Golden Warp Star (for 1-Tiao & Back!) */
function drawKirbyHero(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale: number,
  bumpMode: boolean,
  portraitOnly = false
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);

  if (bumpMode) {
    ctx.beginPath();
    ctx.arc(0, 0, 125, 0, Math.PI * 2);
    ctx.fillStyle = '#686868';
    ctx.fill();
    ctx.restore();
    return;
  }

  if (!portraitOnly) {
    // Pastel rainbow starlight trail behind Warp Star
    const trailColors = ['#f472b6', '#fbbf24', '#38bdf8'];
    trailColors.forEach((col, i) => {
      ctx.beginPath();
      ctx.moveTo(-140, 110 + i * 16);
      ctx.quadraticCurveTo(-50, 90 + i * 16, 20, 62 + i * 14);
      ctx.strokeStyle = col;
      ctx.lineWidth = 14;
      ctx.lineCap = 'round';
      ctx.globalAlpha = 0.65;
      ctx.stroke();
    });
    ctx.globalAlpha = 1;

    // Large Golden Warp Star beneath Kirby
    drawWarpStar(ctx, 0, 82, 118, false);
  }

  const ky = portraitOnly ? 0 : -26;

  // Crimson Kirby shoes
  for (const [sx, sy, rot] of [
    [-48, ky + 82, -0.35],
    [48, ky + 82, 0.35],
  ]) {
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(rot);
    ctx.beginPath();
    ctx.ellipse(0, 0, 34, 22, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#e11d48';
    ctx.fill();
    ctx.strokeStyle = '#881337';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.restore();
  }

  // Cheerful waving rosy little arms
  for (const [ax, ay, rot] of [
    [-88, ky - 14, -0.5],
    [88, ky - 14, 0.5],
  ]) {
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(rot);
    ctx.beginPath();
    ctx.ellipse(0, 0, 34, 24, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#f472b6';
    ctx.fill();
    ctx.strokeStyle = '#9d174d';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.restore();
  }

  // Plump Kirby sphere body + iconic eyes/cheeks/smile
  drawMiniKirbyOrb(ctx, 0, ky, 92, false);

  drawFourPointSparkle(ctx, -112, ky - 78, 22, '#fef08a');
  drawFourPointSparkle(ctx, 114, ky - 62, 18, '#bae6fd');
  ctx.restore();
}

export const kirbyTheme: ThemedTileRenderer = {
  renderBack(ctx) {
    // Dreamy sakura pink to pastel rose gradient
    const bg = ctx.createRadialGradient(W * 0.4, H * 0.28, 40, W * 0.5, H * 0.5, H * 0.72);
    bg.addColorStop(0, '#fbcfe8');
    bg.addColorStop(0.5, '#f472b6');
    bg.addColorStop(1, '#be185d');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Scalloped cream-gold starlight border
    roundedRectPath(ctx, 26, 26, W - 52, H - 52, 42);
    ctx.strokeStyle = '#fff1f2';
    ctx.lineWidth = 10;
    ctx.stroke();

    roundedRectPath(ctx, 44, 44, W - 88, H - 88, 32);
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 5;
    ctx.stroke();

    // Corner golden Warp Stars
    for (const [bx, by] of [
      [88, 88],
      [W - 88, 88],
      [88, H - 88],
      [W - 88, H - 88],
    ]) {
      drawWarpStar(ctx, bx, by, 28, false);
    }

    // Soft glowing dream halo
    ctx.beginPath();
    ctx.arc(W / 2, H / 2 - 4, 166, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 241, 242, 0.5)';
    ctx.fill();

    drawKirbyHero(ctx, W / 2, H / 2 - 4, 1.24, false, true);

    drawFourPointSparkle(ctx, W / 2 - 125, H - 88, 20, '#fef08a');
    drawFourPointSparkle(ctx, W / 2 + 125, H - 88, 20, '#fef08a');
    ctx.fillStyle = '#fffbeb';
    ctx.font = '900 32px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('★ KIRBY ★', W / 2, H - 88);
  },

  renderFace(ctx, kind, bumpMode) {
    drawThemedBase(ctx, bumpMode, ['#fff9fb', '#fcebf2', '#f5d0e1'], 'rgba(236, 72, 153, 0.36)');

    if (!bumpMode && !isFlowerTile(kind)) {
      drawWarpStar(ctx, W - 62, 62, 22, false);
    }

    if (isWan(kind)) {
      const rank = getRank(kind);
      drawCornerRank(ctx, String(rank), '#db2777', bumpMode);
      if (!bumpMode) {
        const abilities = [
          '星之杖',
          '利剑卡比',
          '烈焰卡比',
          '寒冰卡比',
          '彩虹雨伞',
          '梦之泉',
          '元气番茄',
          '无敌糖果',
          '传送之星',
        ];
        ctx.save();
        drawStarPath(ctx, W / 2, H / 2, 165, 95, 5);
        ctx.fillStyle = 'rgba(244, 114, 182, 0.14)';
        ctx.fill();
        ctx.fillStyle = 'rgba(190, 24, 93, 0.8)';
        ctx.font = '800 28px "PingFang SC", "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`★ ${abilities[rank - 1]} ★`, W / 2, H - 68);
        ctx.restore();
      }
      drawEngravedText(
        ctx,
        ZH_NUM[rank - 1],
        W / 2,
        214,
        '900 206px "KaiTi", "STKaiti", serif',
        '#7e22ce',
        bumpMode
      );
      drawEngravedText(
        ctx,
        '萬',
        W / 2,
        466,
        '900 218px "KaiTi", "STKaiti", serif',
        '#e11d48',
        bumpMode
      );
      return;
    }

    if (isTong(kind)) {
      const rank = getRank(kind);
      drawCornerRank(ctx, String(rank), '#db2777', bumpMode);

      if (rank === 1) {
        // Grand Golden Warp Star in pastel rainbow ring!
        if (!bumpMode) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(W / 2, 352, 168, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(244, 114, 182, 0.22)';
          ctx.fill();
          ctx.strokeStyle = '#f472b6';
          ctx.lineWidth = 8;
          ctx.stroke();
          drawFourPointSparkle(ctx, 114, 212, 26, '#f472b6');
          drawFourPointSparkle(ctx, W - 114, 492, 24, '#38bdf8');
          ctx.restore();
        }
        drawWarpStar(ctx, W / 2, 352, 152, bumpMode);
        return;
      }

      type DotKind = 'kirby' | 'tomato' | 'candy';
      const drawDot = (cx: number, cy: number, r: number, dk: DotKind) => {
        if (dk === 'kirby') drawMiniKirbyOrb(ctx, cx, cy, r, bumpMode);
        else if (dk === 'tomato') drawMaximTomato(ctx, cx, cy, r, bumpMode);
        else drawDreamStarCandy(ctx, cx, cy, r, bumpMode);
      };

      const layouts: Record<number, Array<[number, number, number, DotKind]>> = {
        2: [
          [256, 214, 92, 'kirby'],
          [256, 480, 92, 'candy'],
        ],
        3: [
          [154, 184, 72, 'candy'],
          [256, 348, 72, 'tomato'],
          [358, 512, 72, 'kirby'],
        ],
        4: [
          [162, 212, 76, 'candy'],
          [350, 212, 76, 'kirby'],
          [162, 476, 76, 'kirby'],
          [350, 476, 76, 'candy'],
        ],
        5: [
          [150, 188, 68, 'candy'],
          [362, 188, 68, 'kirby'],
          [256, 348, 68, 'tomato'],
          [150, 508, 68, 'kirby'],
          [362, 508, 68, 'candy'],
        ],
        6: [
          [166, 174, 62, 'kirby'],
          [346, 174, 62, 'kirby'],
          [166, 362, 62, 'tomato'],
          [346, 362, 62, 'tomato'],
          [166, 514, 62, 'tomato'],
          [346, 514, 62, 'tomato'],
        ],
        7: [
          [142, 164, 52, 'kirby'],
          [256, 206, 52, 'kirby'],
          [370, 248, 52, 'kirby'],
          [170, 392, 56, 'tomato'],
          [342, 392, 56, 'tomato'],
          [170, 532, 56, 'tomato'],
          [342, 532, 56, 'tomato'],
        ],
        8: [
          [166, 152, 52, 'candy'],
          [346, 152, 52, 'candy'],
          [166, 282, 52, 'candy'],
          [346, 282, 52, 'candy'],
          [166, 412, 52, 'candy'],
          [346, 412, 52, 'candy'],
          [166, 542, 52, 'candy'],
          [346, 542, 52, 'candy'],
        ],
        9: [
          [134, 172, 52, 'kirby'],
          [256, 172, 52, 'kirby'],
          [378, 172, 52, 'kirby'],
          [134, 348, 52, 'tomato'],
          [256, 348, 52, 'tomato'],
          [378, 348, 52, 'tomato'],
          [134, 524, 52, 'candy'],
          [256, 524, 52, 'candy'],
          [378, 524, 52, 'candy'],
        ],
      };

      for (const [cx, cy, r, dk] of layouts[rank] ?? []) {
        drawDot(cx, cy, r, dk);
      }
      return;
    }

    if (isTiao(kind)) {
      const rank = getRank(kind);
      drawCornerRank(ctx, String(rank), '#db2777', bumpMode);
      if (rank === 1) {
        drawKirbyHero(ctx, W / 2, H / 2 + 24, 1.24, bumpMode, false);
        return;
      }

      const P: [string, string] = ['#f472b6', '#be185d'];
      const B: [string, string] = ['#38bdf8', '#0284c7'];
      const R: [string, string] = ['#fb7185', '#be123c'];

      const layouts: Record<number, Array<[number, number, number, number, [string, string], number?]>> = {
        2: [
          [256, 218, 76, 198, B],
          [256, 474, 76, 198, P],
        ],
        3: [
          [256, 206, 70, 184, B],
          [164, 464, 70, 184, P],
          [348, 464, 70, 184, P],
        ],
        4: [
          [168, 218, 70, 190, B],
          [344, 218, 70, 190, P],
          [168, 472, 70, 190, P],
          [344, 472, 70, 190, B],
        ],
        5: [
          [146, 212, 66, 184, P],
          [366, 212, 66, 184, B],
          [256, 348, 66, 184, R],
          [146, 484, 66, 184, B],
          [366, 484, 66, 184, P],
        ],
        6: [
          [150, 218, 66, 188, P],
          [256, 218, 66, 188, P],
          [362, 218, 66, 188, P],
          [150, 474, 66, 188, B],
          [256, 474, 66, 188, B],
          [362, 474, 66, 188, B],
        ],
        7: [
          [256, 170, 60, 146, R],
          [148, 348, 60, 150, P],
          [256, 348, 60, 150, B],
          [364, 348, 60, 150, P],
          [148, 520, 60, 150, P],
          [256, 520, 60, 150, B],
          [364, 520, 60, 150, P],
        ],
        8: [
          [144, 214, 60, 174, P],
          [256, 224, 52, 148, P, 0.36],
          [256, 224, 52, 148, P, -0.36],
          [368, 214, 60, 174, P],
          [144, 476, 60, 174, B],
          [256, 466, 52, 148, B, 0.36],
          [256, 466, 52, 148, B, -0.36],
          [368, 476, 60, 174, B],
        ],
        9: [
          [146, 174, 60, 146, P],
          [256, 174, 60, 146, R],
          [366, 174, 60, 146, B],
          [146, 348, 60, 146, P],
          [256, 348, 60, 146, R],
          [366, 348, 60, 146, B],
          [146, 522, 60, 146, P],
          [256, 522, 60, 146, R],
          [366, 522, 60, 146, B],
        ],
      };

      for (const [cx, cy, w, h, col, ang] of layouts[rank] ?? []) {
        drawStarRodStick(ctx, cx, cy, w, h, col[0], col[1], bumpMode, ang ?? 0);
      }
      return;
    }

    if (isWindTile(kind)) {
      const idx = kind - 27;
      if (!bumpMode) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(W / 2, H / 2 + 8, 160, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(244, 114, 182, 0.14)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(236, 72, 153, 0.45)';
        ctx.lineWidth = 5;
        ctx.setLineDash([12, 8]);
        ctx.stroke();
        ctx.setLineDash([]);
        drawFourPointSparkle(ctx, 110, 160, 22, '#facc15');
        drawFourPointSparkle(ctx, W - 110, H - 150, 22, '#38bdf8');
        ctx.restore();
      }
      drawEngravedText(
        ctx,
        WIND_CHAR[idx],
        W / 2,
        H / 2 + 8,
        '900 310px "KaiTi", "STKaiti", serif',
        '#701a75',
        bumpMode
      );
      return;
    }

    if (isDragonTile(kind)) {
      if (kind === DRAGON_RED) {
        if (!bumpMode) {
          ctx.save();
          ctx.globalAlpha = 0.22;
          drawMaximTomato(ctx, W / 2, H / 2 + 12, 162, false);
          ctx.restore();
        }
        drawEngravedText(
          ctx,
          '中',
          W / 2,
          H / 2 + 10,
          '900 326px "KaiTi", "STKaiti", serif',
          '#e11d48',
          bumpMode
        );
      } else if (kind === DRAGON_GREEN) {
        if (!bumpMode) {
          ctx.save();
          drawStarPath(ctx, W / 2, H / 2 + 8, 190, 118, 8);
          ctx.fillStyle = 'rgba(16, 185, 129, 0.18)';
          ctx.fill();
          ctx.restore();
        }
        drawEngravedText(
          ctx,
          '發',
          W / 2,
          H / 2 + 10,
          '900 304px "KaiTi", "STKaiti", serif',
          '#059669',
          bumpMode
        );
      } else if (kind === DRAGON_WHITE) {
        // Dreamy Golden Starlight Lace Frame!
        ctx.save();
        const x = 84;
        const y = 96;
        const fw = W - 168;
        const fh = H - 192;
        if (bumpMode) {
          roundedRectPath(ctx, x, y, fw, fh, 30);
          ctx.strokeStyle = '#606060';
          ctx.lineWidth = 28;
          ctx.stroke();
          ctx.restore();
          return;
        }
        roundedRectPath(ctx, x, y, fw, fh, 30);
        ctx.strokeStyle = '#ec4899';
        ctx.lineWidth = 18;
        ctx.stroke();

        roundedRectPath(ctx, x + 28, y + 28, fw - 56, fh - 56, 18);
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 8;
        ctx.stroke();

        // 4 glowing Warp Stars on the frame corners
        for (const [sx, sy] of [
          [x + 14, y + 14],
          [x + fw - 14, y + 14],
          [x + 14, y + fh - 14],
          [x + fw - 14, y + fh - 14],
        ]) {
          drawWarpStar(ctx, sx, sy, 26, false);
        }
        ctx.restore();
      }
      return;
    }

    if (isFlowerTile(kind)) {
      const idx = kind - FLOWER_START;
      const kirbyFlowers = [
        { sub: '樱花卡比', main: '#db2777', bg: '#fbcfe8' },
        { sub: '草莓圣代', main: '#e11d48', bg: '#fecdd3' },
        { sub: '奶油蛋糕', main: '#d97706', bg: '#fef3c7' },
        { sub: '梦之星杖', main: '#7e22ce', bg: '#e9d5ff' },
        { sub: '爱心糖果', main: '#ec4899', bg: '#fce7f3' },
        { sub: '星尘马卡龙', main: '#0284c7', bg: '#bae6fd' },
        { sub: '薄荷星星', main: '#059669', bg: '#a7f3d0' },
        { sub: '传送之星', main: '#ca8a04', bg: '#fef08a' },
      ];
      const info = kirbyFlowers[idx] ?? kirbyFlowers[0];
      drawCornerRank(ctx, FLOWER_SUBS[idx], info.main, bumpMode);

      if (!bumpMode) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(W / 2, H / 2 + 16, 164, 0, Math.PI * 2);
        ctx.fillStyle = info.bg;
        ctx.globalAlpha = 0.62;
        ctx.fill();
        ctx.globalAlpha = 1;
        drawWarpStar(ctx, W - 78, 72, 34, false);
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
