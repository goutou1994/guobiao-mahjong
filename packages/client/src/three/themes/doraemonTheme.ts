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

function drawGoldenBell(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  bumpMode: boolean,
  withCollar = false
): void {
  ctx.save();
  if (bumpMode) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = '#6b6b6b';
    ctx.fill();
    ctx.restore();
    return;
  }

  if (withCollar) {
    // Red Doraemon collar ribbon around medallion
    ctx.beginPath();
    ctx.arc(cx, cy, r * 1.16, 0, Math.PI * 2);
    ctx.fillStyle = '#dc2626';
    ctx.fill();
    ctx.strokeStyle = '#991b1b';
    ctx.lineWidth = 6;
    ctx.stroke();
  }

  const grad = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.1, cx, cy, r);
  grad.addColorStop(0, '#fef08a');
  grad.addColorStop(0.55, '#facc15');
  grad.addColorStop(1, '#b45309');

  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = Math.max(3, r * 0.08);
  ctx.stroke();

  // Horizontal embossed band
  roundedRectPath(ctx, cx - r * 0.96, cy - r * 0.22, r * 1.92, r * 0.24, r * 0.12);
  ctx.fillStyle = '#fde047';
  ctx.fill();
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = Math.max(2, r * 0.06);
  ctx.stroke();

  // Keyhole slot at bottom
  ctx.beginPath();
  ctx.arc(cx, cy + r * 0.28, r * 0.16, 0, Math.PI * 2);
  ctx.fillStyle = '#451a03';
  ctx.fill();
  ctx.strokeStyle = '#451a03';
  ctx.lineWidth = Math.max(3, r * 0.09);
  ctx.beginPath();
  ctx.moveTo(cx, cy + r * 0.38);
  ctx.lineTo(cx, cy + r * 0.86);
  ctx.stroke();

  // Gloss highlight
  ctx.beginPath();
  ctx.ellipse(cx - r * 0.32, cy - r * 0.48, r * 0.24, r * 0.12, -0.45, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.fill();
  ctx.restore();
}

function drawDorayaki(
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

  // Lower golden pancake
  ctx.beginPath();
  ctx.ellipse(cx, cy + r * 0.2, r * 0.95, r * 0.62, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#d97706';
  ctx.fill();
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = Math.max(2.5, r * 0.07);
  ctx.stroke();

  // Red bean paste filling peek
  ctx.beginPath();
  ctx.ellipse(cx, cy + r * 0.06, r * 0.88, r * 0.42, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#5c1d1d';
  ctx.fill();

  // Top toasted chestnut-gold pancake dome
  const grad = ctx.createRadialGradient(cx - r * 0.25, cy - r * 0.35, r * 0.08, cx, cy - r * 0.1, r);
  grad.addColorStop(0, '#fcd34d');
  grad.addColorStop(0.55, '#b45309');
  grad.addColorStop(1, '#78350f');
  ctx.beginPath();
  ctx.ellipse(cx, cy - r * 0.14, r * 0.94, r * 0.58, 0, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = '#451a03';
  ctx.lineWidth = Math.max(2.5, r * 0.07);
  ctx.stroke();

  // Cute toasted highlight
  ctx.beginPath();
  ctx.ellipse(cx - r * 0.26, cy - r * 0.34, r * 0.28, r * 0.12, -0.3, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.fill();
  ctx.restore();
}

function drawPocketCircle(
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
  const grad = ctx.createRadialGradient(cx - r * 0.25, cy - r * 0.25, r * 0.1, cx, cy, r);
  grad.addColorStop(0, '#38bdf8');
  grad.addColorStop(1, '#0369a1');
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = '#0c4a6e';
  ctx.lineWidth = Math.max(3, r * 0.08);
  ctx.stroke();

  // White 4D Pocket semi-circle inside!
  ctx.beginPath();
  ctx.arc(cx, cy - r * 0.04, r * 0.62, 0, Math.PI, false);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.strokeStyle = '#0c4a6e';
  ctx.lineWidth = Math.max(2.5, r * 0.06);
  ctx.stroke();
  ctx.restore();
}

function drawBambooCopterRod(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  w: number,
  h: number,
  color1: string,
  color2: string,
  bumpMode: boolean,
  angle = 0
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);

  if (bumpMode) {
    roundedRectPath(ctx, -w * 0.25, -h * 0.45, w * 0.5, h * 0.9, w * 0.2);
    ctx.fillStyle = '#666666';
    ctx.fill();
    ctx.restore();
    return;
  }

  // Spinning rotor blades on top
  ctx.beginPath();
  ctx.ellipse(0, -h * 0.42, w * 0.62, w * 0.15, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#fde047';
  ctx.fill();
  ctx.strokeStyle = '#92400e';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Vertical bamboo-copter shaft
  const grad = ctx.createLinearGradient(-w * 0.22, 0, w * 0.22, 0);
  grad.addColorStop(0, color2);
  grad.addColorStop(0.5, color1);
  grad.addColorStop(1, color2);
  roundedRectPath(ctx, -w * 0.2, -h * 0.36, w * 0.4, h * 0.78, w * 0.18);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Suction cup base
  ctx.beginPath();
  ctx.ellipse(0, h * 0.42, w * 0.34, w * 0.14, 0, 0, Math.PI * 2);
  ctx.fillStyle = color1;
  ctx.fill();
  ctx.stroke();

  // Top pin
  ctx.beginPath();
  ctx.arc(0, -h * 0.42, w * 0.11, 0, Math.PI * 2);
  ctx.fillStyle = '#dc2626';
  ctx.fill();

  ctx.restore();
}

/** Full adorable Doraemon character (flying with Bamboo-Copter for 1-Tiao, or portrait for Back!) */
function drawDoraemonCharacter(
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
    ctx.arc(0, 0, 125, 0, Math.PI * 2);
    ctx.fillStyle = '#686868';
    ctx.fill();
    ctx.restore();
    return;
  }

  const headY = headOnly ? 16 : -26;

  // Spinning Bamboo-Copter on top of head!
  ctx.save();
  ctx.translate(0, headY - 102);
  ctx.fillStyle = '#facc15';
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.ellipse(0, -16, 62, 12, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillRect(-5, -16, 10, 24);
  ctx.beginPath();
  ctx.arc(0, 10, 15, Math.PI, 0);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  if (!headOnly) {
    // Blue chubby body
    ctx.beginPath();
    ctx.ellipse(0, 82, 76, 72, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#0ea5e9';
    ctx.fill();
    ctx.strokeStyle = '#0c4a6e';
    ctx.lineWidth = 6;
    ctx.stroke();

    // Little arms & round white mittens
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 64, 52);
      ctx.lineTo(side * 102, 34);
      ctx.strokeStyle = '#0ea5e9';
      ctx.lineWidth = 28;
      ctx.lineCap = 'round';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(side * 104, 34, 18, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = '#0c4a6e';
      ctx.lineWidth = 4;
      ctx.stroke();
    }

    // White belly + 4D Pocket
    ctx.beginPath();
    ctx.arc(0, 82, 54, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#0c4a6e';
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 78, 36, 0, Math.PI, false);
    ctx.closePath();
    ctx.fillStyle = '#f8fafc';
    ctx.fill();
    ctx.stroke();
  }

  // Blue round head
  const hGrad = ctx.createRadialGradient(-24, headY - 30, 14, 0, headY, 102);
  hGrad.addColorStop(0, '#38bdf8');
  hGrad.addColorStop(0.65, '#0ea5e9');
  hGrad.addColorStop(1, '#0284c7');
  ctx.beginPath();
  ctx.arc(0, headY, 94, 0, Math.PI * 2);
  ctx.fillStyle = hGrad;
  ctx.fill();
  ctx.strokeStyle = '#0c4a6e';
  ctx.lineWidth = 6;
  ctx.stroke();

  // White lower face mask
  ctx.beginPath();
  ctx.ellipse(0, headY + 18, 78, 68, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.strokeStyle = '#0c4a6e';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Big oval eyes
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(side * 22, headY - 30, 21, 27, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.beginPath();
    ctx.ellipse(side * 14, headY - 28, 7, 10, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#0f172a';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(side * 12, headY - 32, 3, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
  }

  // Shiny red nose
  ctx.beginPath();
  ctx.arc(0, headY - 2, 13, 0, Math.PI * 2);
  ctx.fillStyle = '#dc2626';
  ctx.fill();
  ctx.strokeStyle = '#7f1d1d';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(-4, headY - 6, 4, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  // Nose vertical line + big cheerful smile
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, headY + 11);
  ctx.lineTo(0, headY + 48);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, headY + 16, 46, 0.25 * Math.PI, 0.75 * Math.PI);
  ctx.stroke();

  // 6 Whiskers
  for (const side of [-1, 1]) {
    for (const dy of [-10, 8, 26]) {
      ctx.beginPath();
      ctx.moveTo(side * 24, headY + 10 + dy * 0.5);
      ctx.lineTo(side * 72, headY + 6 + dy);
      ctx.lineWidth = 3.5;
      ctx.stroke();
    }
  }

  // Red collar + golden bell!
  roundedRectPath(ctx, -64, headY + 78, 128, 18, 9);
  ctx.fillStyle = '#dc2626';
  ctx.fill();
  ctx.strokeStyle = '#7f1d1d';
  ctx.lineWidth = 3.5;
  ctx.stroke();
  drawGoldenBell(ctx, 0, headY + 98, 20, false, false);

  ctx.restore();
}

export const doraemonTheme: ThemedTileRenderer = {
  renderBack(ctx) {
    const bg = ctx.createRadialGradient(W * 0.4, H * 0.28, 40, W * 0.5, H * 0.5, H * 0.72);
    bg.addColorStop(0, '#38bdf8');
    bg.addColorStop(0.5, '#0284c7');
    bg.addColorStop(1, '#075985');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Crisp white & collar-red border
    roundedRectPath(ctx, 26, 26, W - 52, H - 52, 42);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 10;
    ctx.stroke();

    roundedRectPath(ctx, 44, 44, W - 88, H - 88, 32);
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 5;
    ctx.stroke();

    // 4 Corner golden bells
    for (const [bx, by] of [
      [88, 88],
      [W - 88, 88],
      [88, H - 88],
      [W - 88, H - 88],
    ]) {
      drawGoldenBell(ctx, bx, by, 24, false, false);
    }

    drawDoraemonCharacter(ctx, W / 2, H / 2 - 4, 1.32, false, true);

    drawFourPointSparkle(ctx, W / 2 - 135, H - 88, 20, '#fef08a');
    drawFourPointSparkle(ctx, W / 2 + 135, H - 88, 20, '#fef08a');
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 32px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('DORAEMON', W / 2, H - 88);
  },

  renderFace(ctx, kind, bumpMode) {
    drawThemedBase(ctx, bumpMode, ['#f8fdff', '#e8f5fc', '#cce6f5'], 'rgba(2, 132, 199, 0.36)');

    if (!bumpMode && !isFlowerTile(kind)) {
      drawGoldenBell(ctx, W - 62, 62, 20, false, false);
    }

    if (isWan(kind)) {
      const rank = getRank(kind);
      drawCornerRank(ctx, String(rank), '#0284c7', bumpMode);
      if (!bumpMode) {
        const gadgets = [
          '竹蜻蜓',
          '任意门',
          '记忆面包',
          '缩小灯',
          '空气炮',
          '时光机',
          '翻译魔芋',
          '穿透环',
          '电话亭',
        ];
        ctx.save();
        ctx.beginPath();
        ctx.arc(W / 2, H / 2, 148, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(14, 165, 233, 0.1)';
        ctx.fill();
        ctx.fillStyle = 'rgba(2, 132, 199, 0.72)';
        ctx.font = '800 28px "PingFang SC", "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`✦ ${gadgets[rank - 1]} ✦`, W / 2, H - 68);
        ctx.restore();
      }
      drawEngravedText(
        ctx,
        ZH_NUM[rank - 1],
        W / 2,
        214,
        '900 206px "KaiTi", "STKaiti", "Songti SC", serif',
        '#0369a1',
        bumpMode
      );
      drawEngravedText(
        ctx,
        '萬',
        W / 2,
        466,
        '900 218px "KaiTi", "STKaiti", "Songti SC", serif',
        '#dc2626',
        bumpMode
      );
      return;
    }

    if (isTong(kind)) {
      const rank = getRank(kind);
      drawCornerRank(ctx, String(rank), '#0284c7', bumpMode);

      if (rank === 1) {
        // Deluxe Golden Bell with Red Collar Medallion!
        drawGoldenBell(ctx, W / 2, 352, 134, bumpMode, true);
        if (!bumpMode) {
          drawFourPointSparkle(ctx, 118, 210, 26, '#facc15');
          drawFourPointSparkle(ctx, W - 118, 490, 24, '#38bdf8');
        }
        return;
      }

      type DotKind = 'bell' | 'dorayaki' | 'pocket';
      const drawDot = (cx: number, cy: number, r: number, dk: DotKind) => {
        if (dk === 'bell') drawGoldenBell(ctx, cx, cy, r, bumpMode);
        else if (dk === 'dorayaki') drawDorayaki(ctx, cx, cy, r, bumpMode);
        else drawPocketCircle(ctx, cx, cy, r, bumpMode);
      };

      const layouts: Record<number, Array<[number, number, number, DotKind]>> = {
        2: [
          [256, 214, 92, 'bell'],
          [256, 480, 92, 'pocket'],
        ],
        3: [
          [154, 184, 72, 'pocket'],
          [256, 348, 72, 'dorayaki'],
          [358, 512, 72, 'bell'],
        ],
        4: [
          [162, 212, 76, 'pocket'],
          [350, 212, 76, 'bell'],
          [162, 476, 76, 'bell'],
          [350, 476, 76, 'pocket'],
        ],
        5: [
          [150, 188, 68, 'pocket'],
          [362, 188, 68, 'bell'],
          [256, 348, 68, 'dorayaki'],
          [150, 508, 68, 'bell'],
          [362, 508, 68, 'pocket'],
        ],
        6: [
          [166, 174, 62, 'bell'],
          [346, 174, 62, 'bell'],
          [166, 362, 62, 'dorayaki'],
          [346, 362, 62, 'dorayaki'],
          [166, 514, 62, 'dorayaki'],
          [346, 514, 62, 'dorayaki'],
        ],
        7: [
          [142, 164, 52, 'bell'],
          [256, 206, 52, 'bell'],
          [370, 248, 52, 'bell'],
          [170, 392, 56, 'dorayaki'],
          [342, 392, 56, 'dorayaki'],
          [170, 532, 56, 'dorayaki'],
          [342, 532, 56, 'dorayaki'],
        ],
        8: [
          [166, 152, 52, 'pocket'],
          [346, 152, 52, 'pocket'],
          [166, 282, 52, 'pocket'],
          [346, 282, 52, 'pocket'],
          [166, 412, 52, 'pocket'],
          [346, 412, 52, 'pocket'],
          [166, 542, 52, 'pocket'],
          [346, 542, 52, 'pocket'],
        ],
        9: [
          [134, 172, 52, 'bell'],
          [256, 172, 52, 'bell'],
          [378, 172, 52, 'bell'],
          [134, 348, 52, 'dorayaki'],
          [256, 348, 52, 'dorayaki'],
          [378, 348, 52, 'dorayaki'],
          [134, 524, 52, 'pocket'],
          [256, 524, 52, 'pocket'],
          [378, 524, 52, 'pocket'],
        ],
      };

      for (const [cx, cy, r, dk] of layouts[rank] ?? []) {
        drawDot(cx, cy, r, dk);
      }
      return;
    }

    if (isTiao(kind)) {
      const rank = getRank(kind);
      drawCornerRank(ctx, String(rank), '#0284c7', bumpMode);
      if (rank === 1) {
        drawDoraemonCharacter(ctx, W / 2, H / 2 + 24, 1.24, bumpMode, false);
        return;
      }

      const B: [string, string] = ['#38bdf8', '#0369a1'];
      const G: [string, string] = ['#facc15', '#b45309'];
      const R: [string, string] = ['#f87171', '#b91c1c'];

      const layouts: Record<number, Array<[number, number, number, number, [string, string], number?]>> = {
        2: [
          [256, 218, 86, 198, B],
          [256, 474, 86, 198, G],
        ],
        3: [
          [256, 206, 80, 184, B],
          [164, 464, 80, 184, G],
          [348, 464, 80, 184, G],
        ],
        4: [
          [168, 218, 80, 190, B],
          [344, 218, 80, 190, G],
          [168, 472, 80, 190, G],
          [344, 472, 80, 190, B],
        ],
        5: [
          [146, 212, 74, 184, G],
          [366, 212, 74, 184, B],
          [256, 348, 74, 184, R],
          [146, 484, 74, 184, B],
          [366, 484, 74, 184, G],
        ],
        6: [
          [150, 218, 74, 188, G],
          [256, 218, 74, 188, G],
          [362, 218, 74, 188, G],
          [150, 474, 74, 188, B],
          [256, 474, 74, 188, B],
          [362, 474, 74, 188, B],
        ],
        7: [
          [256, 170, 68, 146, R],
          [148, 348, 68, 150, G],
          [256, 348, 68, 150, B],
          [364, 348, 68, 150, G],
          [148, 520, 68, 150, G],
          [256, 520, 68, 150, B],
          [364, 520, 68, 150, G],
        ],
        8: [
          [144, 214, 68, 174, G],
          [256, 224, 58, 148, G, 0.35],
          [256, 224, 58, 148, G, -0.35],
          [368, 214, 68, 174, G],
          [144, 476, 68, 174, B],
          [256, 466, 58, 148, B, 0.35],
          [256, 466, 58, 148, B, -0.35],
          [368, 476, 68, 174, B],
        ],
        9: [
          [146, 174, 68, 146, G],
          [256, 174, 68, 146, R],
          [366, 174, 68, 146, B],
          [146, 348, 68, 146, G],
          [256, 348, 68, 146, R],
          [366, 348, 68, 146, B],
          [146, 522, 68, 146, G],
          [256, 522, 68, 146, R],
          [366, 522, 68, 146, B],
        ],
      };

      for (const [cx, cy, w, h, col, ang] of layouts[rank] ?? []) {
        drawBambooCopterRod(ctx, cx, cy, w, h, col[0], col[1], bumpMode, ang ?? 0);
      }
      return;
    }

    if (isWindTile(kind)) {
      const idx = kind - 27;
      if (!bumpMode) {
        // 4D pocket cloud backdrop
        ctx.save();
        ctx.beginPath();
        ctx.arc(W / 2, H / 2 + 24, 156, 0, Math.PI, false);
        ctx.closePath();
        ctx.fillStyle = 'rgba(14, 165, 233, 0.14)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(2, 132, 199, 0.45)';
        ctx.lineWidth = 5;
        ctx.stroke();
        ctx.restore();
      }
      drawEngravedText(
        ctx,
        WIND_CHAR[idx],
        W / 2,
        H / 2 + 6,
        '900 310px "KaiTi", "STKaiti", serif',
        '#0c4a6e',
        bumpMode
      );
      return;
    }

    if (isDragonTile(kind)) {
      if (kind === DRAGON_RED) {
        if (!bumpMode) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(W / 2, H / 2 + 8, 166, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(239, 68, 68, 0.14)';
          ctx.fill();
          ctx.restore();
        }
        drawEngravedText(
          ctx,
          '中',
          W / 2,
          H / 2 + 10,
          '900 326px "KaiTi", "STKaiti", serif',
          '#dc2626',
          bumpMode
        );
      } else if (kind === DRAGON_GREEN) {
        if (!bumpMode) {
          ctx.save();
          drawStarPath(ctx, W / 2, H / 2 + 8, 185, 115, 6);
          ctx.fillStyle = 'rgba(16, 185, 129, 0.16)';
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
        // Iconic Pink Anywhere Door (粉色任意门)!
        ctx.save();
        const x = 92;
        const y = 88;
        const fw = W - 184;
        const fh = H - 176;
        if (bumpMode) {
          roundedRectPath(ctx, x, y, fw, fh, 18);
          ctx.strokeStyle = '#606060';
          ctx.lineWidth = 28;
          ctx.stroke();
          ctx.restore();
          return;
        }
        // Pink door frame
        roundedRectPath(ctx, x, y, fw, fh, 18);
        ctx.fillStyle = '#f472b6';
        ctx.fill();
        ctx.strokeStyle = '#be185d';
        ctx.lineWidth = 10;
        ctx.stroke();

        // Inner cream door panels
        roundedRectPath(ctx, x + 28, y + 28, fw - 56, fh - 56, 10);
        ctx.fillStyle = '#fdf2f8';
        ctx.fill();
        ctx.strokeStyle = '#db2777';
        ctx.lineWidth = 6;
        ctx.stroke();

        // Upper & lower recessed door rectangles
        ctx.strokeStyle = '#ec4899';
        ctx.lineWidth = 5;
        ctx.strokeRect(x + 56, y + 58, fw - 112, 168);
        ctx.strokeRect(x + 56, y + 276, fw - 112, 168);

        // Gleaming brass round doorknob
        ctx.beginPath();
        ctx.arc(x + fw - 44, y + fh / 2 + 6, 16, 0, Math.PI * 2);
        ctx.fillStyle = '#facc15';
        ctx.fill();
        ctx.strokeStyle = '#a16207';
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.restore();
      }
      return;
    }

    if (isFlowerTile(kind)) {
      const idx = kind - FLOWER_START;
      const doraFlowers = [
        { sub: '竹蜻蜓', main: '#0284c7', bg: '#bae6fd' },
        { sub: '任意门', main: '#db2777', bg: '#fbcfe8' },
        { sub: '铜锣烧', main: '#b45309', bg: '#fde68a' },
        { sub: '时光机', main: '#4f46e5', bg: '#c7d2fe' },
        { sub: '记忆面包', main: '#d97706', bg: '#fed7aa' },
        { sub: '空气炮', main: '#0369a1', bg: '#e0f2fe' },
        { sub: '缩小灯', main: '#059669', bg: '#a7f3d0' },
        { sub: '金铃铛', main: '#ca8a04', bg: '#fef08a' },
      ];
      const info = doraFlowers[idx] ?? doraFlowers[0];
      drawCornerRank(ctx, FLOWER_SUBS[idx], info.main, bumpMode);

      if (!bumpMode) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(W / 2, H / 2 + 16, 164, 0, Math.PI * 2);
        ctx.fillStyle = info.bg;
        ctx.globalAlpha = 0.6;
        ctx.fill();
        ctx.globalAlpha = 1;
        drawGoldenBell(ctx, W - 78, 72, 30, false, false);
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
