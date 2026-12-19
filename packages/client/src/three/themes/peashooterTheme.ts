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

type PeaType = 'green' | 'snow' | 'fire';

function drawPeaOrb(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  type: PeaType,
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

  if (type === 'fire') {
    // Fiery Torchwood flame ring
    ctx.beginPath();
    drawStarPath(ctx, cx, cy, r * 1.18, r * 0.84, 10);
    ctx.fillStyle = '#f97316';
    ctx.fill();
  } else if (type === 'snow') {
    // Icy crystal halo
    ctx.beginPath();
    drawStarPath(ctx, cx, cy, r * 1.15, r * 0.85, 6);
    ctx.fillStyle = '#7dd3fc';
    ctx.fill();
  }

  const palettes: Record<PeaType, [string, string, string]> = {
    green: ['#bef264', '#22c55e', '#14532d'],
    snow: ['#e0f2fe', '#38bdf8', '#0369a1'],
    fire: ['#fef08a', '#ef4444', '#991b1b'],
  };
  const [c1, c2, c3] = palettes[type];
  const grad = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.08, cx, cy, r);
  grad.addColorStop(0, c1);
  grad.addColorStop(0.55, c2);
  grad.addColorStop(1, c3);

  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.92, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = c3;
  ctx.lineWidth = Math.max(3, r * 0.08);
  ctx.stroke();

  // Glossy dewdrop highlight
  ctx.beginPath();
  ctx.ellipse(cx - r * 0.3, cy - r * 0.32, r * 0.26, r * 0.14, -0.5, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.fill();
  ctx.restore();
}

function drawSunflowerSun(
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

  // Warm golden petals
  const petals = 14;
  for (let i = 0; i < petals; i++) {
    const a = (i * Math.PI * 2) / petals;
    ctx.save();
    ctx.translate(cx + Math.cos(a) * r * 0.72, cy + Math.sin(a) * r * 0.72);
    ctx.rotate(a);
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.34, r * 0.16, 0, 0, Math.PI * 2);
    ctx.fillStyle = i % 2 === 0 ? '#facc15' : '#f59e0b';
    ctx.fill();
    ctx.strokeStyle = '#92400e';
    ctx.lineWidth = 3.5;
    ctx.stroke();
    ctx.restore();
  }

  // Cheerful smiling face center
  const faceGrad = ctx.createRadialGradient(cx - r * 0.2, cy - r * 0.2, r * 0.08, cx, cy, r * 0.62);
  faceGrad.addColorStop(0, '#d97706');
  faceGrad.addColorStop(1, '#78350f');
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.6, 0, Math.PI * 2);
  ctx.fillStyle = faceGrad;
  ctx.fill();
  ctx.strokeStyle = '#451a03';
  ctx.lineWidth = 5;
  ctx.stroke();

  // Happy PVZ Sunflower eyes & smile
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(cx + side * r * 0.2, cy - r * 0.1, r * 0.08, r * 0.12, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#0f172a';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx + side * r * 0.2 - r * 0.02, cy - r * 0.14, r * 0.035, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(cx, cy + r * 0.06, r * 0.28, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.strokeStyle = '#fef08a';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.restore();
}

function drawPlantVineStick(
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
    roundedRectPath(ctx, -w * 0.26, -h * 0.46, w * 0.52, h * 0.92, w * 0.22);
    ctx.fillStyle = '#666666';
    ctx.fill();
    ctx.restore();
    return;
  }

  // Twin sprouting leaves along the vine
  ctx.fillStyle = c1;
  ctx.strokeStyle = c2;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(-w * 0.34, -h * 0.14, w * 0.3, w * 0.16, -0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(w * 0.34, h * 0.14, w * 0.3, w * 0.16, 0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Main sturdy stem
  const grad = ctx.createLinearGradient(-w * 0.22, 0, w * 0.22, 0);
  grad.addColorStop(0, c2);
  grad.addColorStop(0.5, c1);
  grad.addColorStop(1, c2);
  roundedRectPath(ctx, -w * 0.2, -h * 0.46, w * 0.4, h * 0.92, w * 0.2);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.stroke();

  // Bud orb on top
  ctx.beginPath();
  ctx.arc(0, -h * 0.44, w * 0.24, 0, Math.PI * 2);
  ctx.fillStyle = c1;
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

/** Full iconic Peashooter plant character (for 1-Tiao and card back!) */
function drawPeashooterCharacter(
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
    ctx.arc(0, 0, 124, 0, Math.PI * 2);
    ctx.fillStyle = '#686868';
    ctx.fill();
    ctx.restore();
    return;
  }

  const headY = headOnly ? 4 : -48;

  if (!headOnly) {
    // 4 Base garden leaves
    for (const [lx, ly, rot] of [
      [-58, 128, -0.35],
      [58, 128, 0.35],
      [-26, 138, -0.1],
      [26, 138, 0.1],
    ]) {
      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(rot);
      ctx.beginPath();
      ctx.ellipse(0, 0, 56, 22, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#16a34a';
      ctx.fill();
      ctx.strokeStyle = '#14532d';
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.restore();
    }

    // Curved spring-green stem
    ctx.beginPath();
    ctx.moveTo(0, 126);
    ctx.quadraticCurveTo(-24, 52, -8, headY + 56);
    ctx.strokeStyle = '#14532d';
    ctx.lineWidth = 28;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.strokeStyle = '#4ade80';
    ctx.lineWidth = 18;
    ctx.stroke();

    // Small collar leaves under head
    ctx.fillStyle = '#22c55e';
    ctx.strokeStyle = '#14532d';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(-28, headY + 62, 26, 11, -0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(16, headY + 64, 26, 11, 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Back-of-head signature Peashooter leaf!
  ctx.save();
  ctx.translate(-82, headY - 22);
  ctx.rotate(-0.55);
  ctx.beginPath();
  ctx.ellipse(-18, 0, 44, 18, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#22c55e';
  ctx.fill();
  ctx.strokeStyle = '#14532d';
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.restore();

  // Tubular shooting snout facing right!
  const snoutGrad = ctx.createLinearGradient(20, headY - 30, 110, headY + 35);
  snoutGrad.addColorStop(0, '#86efac');
  snoutGrad.addColorStop(0.5, '#22c55e');
  snoutGrad.addColorStop(1, '#15803d');

  ctx.beginPath();
  ctx.moveTo(26, headY - 24);
  ctx.lineTo(106, headY - 40);
  ctx.lineTo(106, headY + 42);
  ctx.lineTo(26, headY + 26);
  ctx.closePath();
  ctx.fillStyle = snoutGrad;
  ctx.fill();
  ctx.strokeStyle = '#14532d';
  ctx.lineWidth = 6;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Flared round muzzle opening
  ctx.beginPath();
  ctx.ellipse(106, headY + 1, 22, 42, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#4ade80';
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(108, headY + 1, 13, 28, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#052e16';
  ctx.fill();

  // Round bulbous spring-green head
  const headGrad = ctx.createRadialGradient(-32, headY - 32, 12, -10, headY, 82);
  headGrad.addColorStop(0, '#bef264');
  headGrad.addColorStop(0.5, '#4ade80');
  headGrad.addColorStop(1, '#16a34a');
  ctx.beginPath();
  ctx.arc(-12, headY, 72, 0, Math.PI * 2);
  ctx.fillStyle = headGrad;
  ctx.fill();
  ctx.strokeStyle = '#14532d';
  ctx.lineWidth = 6;
  ctx.stroke();

  // Shiny expressive black eye with double white catchlights
  ctx.beginPath();
  ctx.ellipse(18, headY - 20, 15, 20, 0.1, 0, Math.PI * 2);
  ctx.fillStyle = '#0f172a';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(22, headY - 27, 6, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(14, headY - 14, 3, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  // Fired glowing green pea flying out of snout!
  if (!headOnly) {
    drawPeaOrb(ctx, 148, headY + 2, 24, 'green', false);
  }

  ctx.restore();
}

export const peashooterTheme: ThemedTileRenderer = {
  renderBack(ctx) {
    // Cheerful PVZ Backyard Lawn Checkerboard Green!
    const tileS = 64;
    for (let y = 0; y < H; y += tileS) {
      for (let x = 0; x < W; x += tileS) {
        const even = ((x / tileS) + (y / tileS)) % 2 === 0;
        ctx.fillStyle = even ? '#22c55e' : '#16a34a';
        ctx.fillRect(x, y, tileS, tileS);
      }
    }

    // Soft vignette overlay
    const vig = ctx.createRadialGradient(W / 2, H / 2, 70, W / 2, H / 2, H * 0.65);
    vig.addColorStop(0, 'rgba(254, 249, 195, 0.22)');
    vig.addColorStop(1, 'rgba(5, 46, 22, 0.45)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);

    // Leaf-gold frame
    roundedRectPath(ctx, 26, 26, W - 52, H - 52, 42);
    ctx.strokeStyle = '#dcfce7';
    ctx.lineWidth = 10;
    ctx.stroke();

    roundedRectPath(ctx, 44, 44, W - 88, H - 88, 32);
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 5;
    ctx.stroke();

    // Corner green peas
    for (const [bx, by] of [
      [88, 88],
      [W - 88, 88],
      [88, H - 88],
      [W - 88, H - 88],
    ]) {
      drawPeaOrb(ctx, bx, by, 22, 'green', false);
    }

    // Center cream badge & Peashooter portrait
    ctx.beginPath();
    ctx.arc(W / 2, H / 2, 168, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(240, 253, 244, 0.85)';
    ctx.fill();
    ctx.strokeStyle = '#15803d';
    ctx.lineWidth = 7;
    ctx.stroke();

    drawPeashooterCharacter(ctx, W / 2 - 14, H / 2 + 2, 1.18, false, true);

    ctx.fillStyle = '#fef9c3';
    ctx.font = '900 30px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('PEASHOOTER', W / 2, H - 88);
  },

  renderFace(ctx, kind, bumpMode) {
    drawThemedBase(ctx, bumpMode, ['#f9fff5', '#ecf7e4', '#d4ebc7'], 'rgba(22, 163, 74, 0.38)');

    if (!bumpMode && !isFlowerTile(kind)) {
      drawPeaOrb(ctx, W - 62, 62, 18, 'green', false);
    }

    if (isWan(kind)) {
      const rank = getRank(kind);
      drawCornerRank(ctx, String(rank), '#15803d', bumpMode);
      if (!bumpMode) {
        const plants = [
          '豌豆射手',
          '向日葵',
          '樱桃炸弹',
          '坚果墙',
          '土豆雷',
          '寒冰射手',
          '大嘴花',
          '双发射手',
          '玉米投手',
        ];
        ctx.save();
        ctx.beginPath();
        ctx.arc(W / 2, H / 2, 148, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(34, 197, 94, 0.12)';
        ctx.fill();
        ctx.fillStyle = 'rgba(21, 128, 61, 0.8)';
        ctx.font = '800 28px "PingFang SC", "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`🌿 ${plants[rank - 1]} 🌿`, W / 2, H - 68);
        ctx.restore();
      }
      drawEngravedText(
        ctx,
        ZH_NUM[rank - 1],
        W / 2,
        214,
        '900 206px "KaiTi", "STKaiti", serif',
        '#14532d',
        bumpMode
      );
      drawEngravedText(
        ctx,
        '萬',
        W / 2,
        466,
        '900 218px "KaiTi", "STKaiti", serif',
        '#d97706',
        bumpMode
      );
      return;
    }

    if (isTong(kind)) {
      const rank = getRank(kind);
      drawCornerRank(ctx, String(rank), '#15803d', bumpMode);

      if (rank === 1) {
        drawSunflowerSun(ctx, W / 2, 352, 162, bumpMode);
        return;
      }

      const layouts: Record<number, Array<[number, number, number, PeaType]>> = {
        2: [
          [256, 214, 92, 'green'],
          [256, 480, 92, 'snow'],
        ],
        3: [
          [154, 184, 72, 'snow'],
          [256, 348, 72, 'fire'],
          [358, 512, 72, 'green'],
        ],
        4: [
          [162, 212, 76, 'snow'],
          [350, 212, 76, 'green'],
          [162, 476, 76, 'green'],
          [350, 476, 76, 'snow'],
        ],
        5: [
          [150, 188, 68, 'snow'],
          [362, 188, 68, 'green'],
          [256, 348, 68, 'fire'],
          [150, 508, 68, 'green'],
          [362, 508, 68, 'snow'],
        ],
        6: [
          [166, 174, 62, 'green'],
          [346, 174, 62, 'green'],
          [166, 362, 62, 'fire'],
          [346, 362, 62, 'fire'],
          [166, 514, 62, 'fire'],
          [346, 514, 62, 'fire'],
        ],
        7: [
          [142, 164, 52, 'green'],
          [256, 206, 52, 'green'],
          [370, 248, 52, 'green'],
          [170, 392, 56, 'fire'],
          [342, 392, 56, 'fire'],
          [170, 532, 56, 'fire'],
          [342, 532, 56, 'fire'],
        ],
        8: [
          [166, 152, 52, 'snow'],
          [346, 152, 52, 'snow'],
          [166, 282, 52, 'snow'],
          [346, 282, 52, 'snow'],
          [166, 412, 52, 'snow'],
          [346, 412, 52, 'snow'],
          [166, 542, 52, 'snow'],
          [346, 542, 52, 'snow'],
        ],
        9: [
          [134, 172, 52, 'green'],
          [256, 172, 52, 'green'],
          [378, 172, 52, 'green'],
          [134, 348, 52, 'fire'],
          [256, 348, 52, 'fire'],
          [378, 348, 52, 'fire'],
          [134, 524, 52, 'snow'],
          [256, 524, 52, 'snow'],
          [378, 524, 52, 'snow'],
        ],
      };

      for (const [cx, cy, r, pt] of layouts[rank] ?? []) {
        drawPeaOrb(ctx, cx, cy, r, pt, bumpMode);
      }
      return;
    }

    if (isTiao(kind)) {
      const rank = getRank(kind);
      drawCornerRank(ctx, String(rank), '#15803d', bumpMode);
      if (rank === 1) {
        drawPeashooterCharacter(ctx, W / 2 - 22, H / 2 + 28, 1.24, bumpMode, false);
        return;
      }

      const G: [string, string] = ['#4ade80', '#15803d'];
      const B: [string, string] = ['#38bdf8', '#0369a1'];
      const R: [string, string] = ['#fb923c', '#b91c1c'];

      const layouts: Record<number, Array<[number, number, number, number, [string, string], number?]>> = {
        2: [
          [256, 218, 74, 198, B],
          [256, 474, 74, 198, G],
        ],
        3: [
          [256, 206, 68, 184, B],
          [164, 464, 68, 184, G],
          [348, 464, 68, 184, G],
        ],
        4: [
          [168, 218, 68, 190, B],
          [344, 218, 68, 190, G],
          [168, 472, 68, 190, G],
          [344, 472, 68, 190, B],
        ],
        5: [
          [146, 212, 64, 184, G],
          [366, 212, 64, 184, B],
          [256, 348, 64, 184, R],
          [146, 484, 64, 184, B],
          [366, 484, 64, 184, G],
        ],
        6: [
          [150, 218, 64, 188, G],
          [256, 218, 64, 188, G],
          [362, 218, 64, 188, G],
          [150, 474, 64, 188, B],
          [256, 474, 64, 188, B],
          [362, 474, 64, 188, B],
        ],
        7: [
          [256, 170, 58, 146, R],
          [148, 348, 58, 150, G],
          [256, 348, 58, 150, B],
          [364, 348, 58, 150, G],
          [148, 520, 58, 150, G],
          [256, 520, 58, 150, B],
          [364, 520, 58, 150, G],
        ],
        8: [
          [144, 214, 58, 174, G],
          [256, 224, 52, 148, G, 0.38],
          [256, 224, 52, 148, G, -0.38],
          [368, 214, 58, 174, G],
          [144, 476, 58, 174, B],
          [256, 466, 52, 148, B, 0.38],
          [256, 466, 52, 148, B, -0.38],
          [368, 476, 58, 174, B],
        ],
        9: [
          [146, 174, 58, 146, G],
          [256, 174, 58, 146, R],
          [366, 174, 58, 146, B],
          [146, 348, 58, 146, G],
          [256, 348, 58, 146, R],
          [366, 348, 58, 146, B],
          [146, 522, 58, 146, G],
          [256, 522, 58, 146, R],
          [366, 522, 58, 146, B],
        ],
      };

      for (const [cx, cy, w, h, col, ang] of layouts[rank] ?? []) {
        drawPlantVineStick(ctx, cx, cy, w, h, col[0], col[1], bumpMode, ang ?? 0);
      }
      return;
    }

    if (isWindTile(kind)) {
      const idx = kind - 27;
      if (!bumpMode) {
        // Garden wooden plaque frame
        ctx.save();
        roundedRectPath(ctx, 76, 128, W - 152, H - 256, 28);
        ctx.fillStyle = 'rgba(180, 83, 9, 0.1)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(22, 163, 74, 0.45)';
        ctx.lineWidth = 6;
        ctx.stroke();
        ctx.restore();
      }
      drawEngravedText(
        ctx,
        WIND_CHAR[idx],
        W / 2,
        H / 2 + 8,
        '900 310px "KaiTi", "STKaiti", serif',
        '#14532d',
        bumpMode
      );
      return;
    }

    if (isDragonTile(kind)) {
      if (kind === DRAGON_RED) {
        if (!bumpMode) {
          // Cherry Bomb twin cherry silhouette behind 中
          ctx.save();
          ctx.fillStyle = 'rgba(220, 38, 38, 0.15)';
          ctx.beginPath();
          ctx.arc(W / 2 - 72, H / 2 + 40, 86, 0, Math.PI * 2);
          ctx.arc(W / 2 + 72, H / 2 + 40, 86, 0, Math.PI * 2);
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
          ctx.fillStyle = 'rgba(22, 163, 74, 0.16)';
          drawStarPath(ctx, W / 2, H / 2 + 8, 190, 120, 6);
          ctx.fill();
          ctx.restore();
        }
        drawEngravedText(
          ctx,
          '發',
          W / 2,
          H / 2 + 10,
          '900 304px "KaiTi", "STKaiti", serif',
          '#15803d',
          bumpMode
        );
      } else if (kind === DRAGON_WHITE) {
        // Adorable Wall-nut (坚果墙) Shield Frame!
        ctx.save();
        const x = 86;
        const y = 94;
        const fw = W - 172;
        const fh = H - 188;
        if (bumpMode) {
          roundedRectPath(ctx, x, y, fw, fh, 110);
          ctx.strokeStyle = '#606060';
          ctx.lineWidth = 28;
          ctx.stroke();
          ctx.restore();
          return;
        }
        roundedRectPath(ctx, x, y, fw, fh, 110);
        ctx.fillStyle = '#fef3c7';
        ctx.fill();
        ctx.strokeStyle = '#b45309';
        ctx.lineWidth = 20;
        ctx.stroke();

        roundedRectPath(ctx, x + 24, y + 24, fw - 48, fh - 48, 92);
        ctx.strokeStyle = '#d97706';
        ctx.lineWidth = 6;
        ctx.stroke();

        // Wall-nut innocent big eyes & gentle smile!
        for (const side of [-1, 1]) {
          ctx.beginPath();
          ctx.ellipse(W / 2 + side * 56, H / 2 - 42, 26, 32, 0, 0, Math.PI * 2);
          ctx.fillStyle = '#ffffff';
          ctx.fill();
          ctx.strokeStyle = '#78350f';
          ctx.lineWidth = 5;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(W / 2 + side * 50, H / 2 - 38, 10, 0, Math.PI * 2);
          ctx.fillStyle = '#0f172a';
          ctx.fill();
        }
        ctx.beginPath();
        ctx.arc(W / 2, H / 2 + 40, 48, 0.15 * Math.PI, 0.85 * Math.PI);
        ctx.strokeStyle = '#78350f';
        ctx.lineWidth = 7;
        ctx.lineCap = 'round';
        ctx.stroke();
        ctx.restore();
      }
      return;
    }

    if (isFlowerTile(kind)) {
      const idx = kind - FLOWER_START;
      const pvzFlowers = [
        { sub: '向日葵', main: '#d97706', bg: '#fef08a' },
        { sub: '火炬树桩', main: '#ea580c', bg: '#fed7aa' },
        { sub: '玉米投手', main: '#ca8a04', bg: '#fef3c7' },
        { sub: '寒冰射手', main: '#0284c7', bg: '#bae6fd' },
        { sub: '樱桃炸弹', main: '#dc2626', bg: '#fecaca' },
        { sub: '大嘴花', main: '#7e22ce', bg: '#e9d5ff' },
        { sub: '豌豆射手', main: '#15803d', bg: '#bbf7d0' },
        { sub: '金盏花', main: '#ca8a04', bg: '#fef9c3' },
      ];
      const info = pvzFlowers[idx] ?? pvzFlowers[0];
      drawCornerRank(ctx, FLOWER_SUBS[idx], info.main, bumpMode);

      if (!bumpMode) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(W / 2, H / 2 + 16, 164, 0, Math.PI * 2);
        ctx.fillStyle = info.bg;
        ctx.globalAlpha = 0.62;
        ctx.fill();
        ctx.globalAlpha = 1;
        drawSunflowerSun(ctx, W - 78, 72, 34, false);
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
