import * as THREE from 'three';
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

import { heightCanvasToNormalTexture } from './tableTextures';
import type { ThemedTileRenderer, TileThemeId } from './themes/tileThemeTypes';
import { tileThemeManager } from './themes/themeManager';

const W = 512;
const H = 680;
/** Power-of-two GPU texture size avoids NPOT odd-height mipmap phase shifts (680->340->170->85->42) */
const TEX_W = 512;
const TEX_H = 1024;
const NORMAL_W = 512;
const NORMAL_H = 512;

const MAX_CACHED_GPU_THEMES = 6;
const faceTextureCache = new Map<string, THREE.CanvasTexture>();
const normalTextureCache = new Map<string, THREE.CanvasTexture>();
const backTextureCache = new Map<TileThemeId, THREE.CanvasTexture>();
const dataUrlCache = new Map<string, string>();
const themeLastUsedAt = new Map<TileThemeId, number>();
let pinnedGpuThemes = new Set<TileThemeId>(['classic']);
const evictionListeners = new Set<(evictedThemeId: TileThemeId) => void>();

export function onGpuThemeEvicted(cb: (themeId: TileThemeId) => void): () => void {
  evictionListeners.add(cb);
  return () => {
    evictionListeners.delete(cb);
  };
}

export function setPinnedGpuThemes(themeIds: Iterable<TileThemeId>): void {
  pinnedGpuThemes = new Set<TileThemeId>(['classic', ...themeIds]);
  evictUnusedGpuThemes();
}

export function disposeThemeGpuTextures(themeId: TileThemeId): void {
  const prefix = `${themeId}_`;
  for (const [key, tex] of faceTextureCache.entries()) {
    if (key.startsWith(prefix)) {
      tex.dispose();
      faceTextureCache.delete(key);
    }
  }
  for (const [key, tex] of normalTextureCache.entries()) {
    if (key.startsWith(prefix)) {
      tex.dispose();
      normalTextureCache.delete(key);
    }
  }
  const backTex = backTextureCache.get(themeId);
  if (backTex) {
    backTex.dispose();
    backTextureCache.delete(themeId);
  }
  for (const key of [...dataUrlCache.keys()]) {
    if (key.startsWith(prefix)) {
      dataUrlCache.delete(key);
    }
  }
  prewarmStartedThemes.delete(themeId);
  themeLastUsedAt.delete(themeId);

  for (const cb of evictionListeners) {
    try {
      cb(themeId);
    } catch {
      // ignore
    }
  }
}

function touchGpuTheme(themeId: TileThemeId): void {
  themeLastUsedAt.set(themeId, Date.now());
  if (themeLastUsedAt.size > MAX_CACHED_GPU_THEMES) {
    evictUnusedGpuThemes();
  }
}

export function evictUnusedGpuThemes(): void {
  if (themeLastUsedAt.size <= MAX_CACHED_GPU_THEMES) return;
  const candidates = [...themeLastUsedAt.entries()]
    .filter(([id]) => !pinnedGpuThemes.has(id))
    .sort((a, b) => a[1] - b[1]);

  let currentCount = themeLastUsedAt.size;
  for (const [id] of candidates) {
    if (currentCount <= MAX_CACHED_GPU_THEMES) break;
    disposeThemeGpuTextures(id);
    currentCount--;
  }
}

// Automatically purge cached GPU textures if a community/local theme is deleted
tileThemeManager.subscribe((ev) => {
  if (ev.type === 'deleted' && ev.themeId) {
    disposeThemeGpuTextures(ev.themeId);
  }
});

/** Resolves effective theme ID: if a non-classic theme isn't loaded yet, kicks off lazy load & falls back to classic */
function resolveReadyTheme(themeId: TileThemeId): {
  effectiveId: TileThemeId;
  renderer: ThemedTileRenderer | null;
} {
  if (!themeId || themeId === 'classic') {
    return { effectiveId: 'classic', renderer: null };
  }
  const renderer = tileThemeManager.getRendererIfReady(themeId);
  if (renderer) {
    return { effectiveId: themeId, renderer };
  }
  void tileThemeManager.ensureThemeLoaded(themeId);
  return { effectiveId: 'classic', renderer: null };
}

const ZH_NUM = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
const WIND_CHAR = ['東', '南', '西', '北'];
const FLOWER_INFO = [
  { char: '春', sub: '1', main: '#c81e1e', accent: '#f97316', bgTint: 'rgba(254, 215, 170, 0.25)', motif: 'plum' },
  { char: '夏', sub: '2', main: '#d97706', accent: '#eab308', bgTint: 'rgba(254, 240, 138, 0.22)', motif: 'lotus' },
  { char: '秋', sub: '3', main: '#b45309', accent: '#ea580c', bgTint: 'rgba(253, 186, 116, 0.24)', motif: 'maple' },
  { char: '冬', sub: '4', main: '#0369a1', accent: '#38bdf8', bgTint: 'rgba(186, 230, 253, 0.24)', motif: 'snow' },
  { char: '梅', sub: '1', main: '#be123c', accent: '#fb7185', bgTint: 'rgba(254, 205, 211, 0.25)', motif: 'plum' },
  { char: '兰', sub: '2', main: '#6d28d9', accent: '#a78bfa', bgTint: 'rgba(221, 214, 254, 0.24)', motif: 'orchid' },
  { char: '竹', sub: '3', main: '#15803d', accent: '#4ade80', bgTint: 'rgba(187, 247, 208, 0.24)', motif: 'bamboo' },
  { char: '菊', sub: '4', main: '#ca8a04', accent: '#facc15', bgTint: 'rgba(254, 240, 138, 0.26)', motif: 'chrys' },
];

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawIvorySurface(ctx: CanvasRenderingContext2D, bumpMode: boolean): void {
  if (bumpMode) {
    ctx.fillStyle = '#e8e8e8';
    ctx.fillRect(0, 0, W, H);
    // Subtle recessed chamfer frame in the heightmap
    ctx.save();
    roundedRectPath(ctx, 24, 24, W - 48, H - 48, 38);
    ctx.strokeStyle = '#a0a0a0';
    ctx.lineWidth = 8;
    ctx.stroke();
    ctx.restore();
    return;
  }

  // Warm tactile bone-ivory gradient (balanced luminance so highlights never blow out)
  const rad = ctx.createRadialGradient(W * 0.36, H * 0.26, 40, W * 0.5, H * 0.52, H * 0.78);
  rad.addColorStop(0, '#f8f2e4');
  rad.addColorStop(0.55, '#f0e6d2');
  rad.addColorStop(0.88, '#e2d3b6');
  rad.addColorStop(1, '#d3c19e');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, W, H);

  // Outer carved chamfer shadow & highlight ring
  ctx.save();
  roundedRectPath(ctx, 18, 18, W - 36, H - 36, 46);
  ctx.strokeStyle = 'rgba(255, 252, 242, 0.65)';
  ctx.lineWidth = 6;
  ctx.stroke();

  roundedRectPath(ctx, 26, 26, W - 52, H - 52, 38);
  ctx.strokeStyle = 'rgba(135, 112, 76, 0.28)';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.restore();
}

/** Draws crisp engraved text with tight top-left recessed depth and subtle ivory rim catch-light */
function drawEngravedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  font: string,
  fillStyle: string | CanvasGradient,
  bumpMode: boolean
): void {
  ctx.save();
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (bumpMode) {
    ctx.fillStyle = '#555555';
    ctx.fillText(text, x, y);
    ctx.restore();
    return;
  }

  // Tight ivory bottom-right catch light (kept close so mipmaps never produce double-edge ghosting)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.fillText(text, x + 1.6, y + 2.0);

  // Crisp recessed top-left carving micro-bevel (zero blur halo)
  ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
  ctx.fillText(text, x - 1.0, y - 1.0);

  // High-contrast primary glyph fill
  ctx.fillStyle = fillStyle;
  ctx.fillText(text, x, y);

  // Hairline contour for crisp silhouette at small 3D distances
  ctx.lineJoin = 'round';
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.16)';
  ctx.strokeText(text, x, y);
  ctx.restore();
}

function drawCornerIndex(
  ctx: CanvasRenderingContext2D,
  label: string,
  color: string,
  bumpMode: boolean
): void {
  if (bumpMode) return;
  ctx.save();
  ctx.font = '800 50px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
  ctx.fillText(label, 43.2, 37.5);
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.96;
  ctx.fillText(label, 42, 36);
  ctx.restore();
}

function drawWan(ctx: CanvasRenderingContext2D, rank: number, bumpMode: boolean): void {
  drawCornerIndex(ctx, String(rank), '#1e3a8a', bumpMode);

  const navyGrad = ctx.createLinearGradient(0, 120, 0, 320);
  navyGrad.addColorStop(0, '#1e3a8a');
  navyGrad.addColorStop(1, '#0f172a');

  drawEngravedText(
    ctx,
    ZH_NUM[rank - 1],
    W / 2,
    218,
    '900 210px "KaiTi", "STKaiti", "Songti SC", "SimSun", serif',
    navyGrad,
    bumpMode
  );

  const redGrad = ctx.createLinearGradient(0, 360, 0, 580);
  redGrad.addColorStop(0, '#dc2626');
  redGrad.addColorStop(0.5, '#b91c1c');
  redGrad.addColorStop(1, '#7f1d1d');

  drawEngravedText(
    ctx,
    '萬',
    W / 2,
    476,
    '900 226px "KaiTi", "STKaiti", "Songti SC", "SimSun", serif',
    redGrad,
    bumpMode
  );
}

/** Authentic carved Chinese coin/flower medallion dot */
function drawOrnateDot(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  primary: string,
  dark: string,
  bumpMode: boolean,
  isOneTong = false
): void {
  ctx.save();
  if (bumpMode) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = '#707070';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.65, 0, Math.PI * 2);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = r * 0.14;
    ctx.stroke();
    ctx.restore();
    return;
  }

  // Tight carved rim highlight
  ctx.beginPath();
  ctx.arc(cx + 1.2, cy + 1.6, r + 1.0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.fill();

  // Outer jewel-tone ring
  const grad = ctx.createRadialGradient(cx - r * 0.25, cy - r * 0.25, r * 0.1, cx, cy, r);
  grad.addColorStop(0, primary);
  grad.addColorStop(1, dark);
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.18)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // White engraved inner ring
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.74, 0, Math.PI * 2);
  ctx.strokeStyle = '#fffdf7';
  ctx.lineWidth = Math.max(4, r * 0.11);
  ctx.stroke();

  if (isOneTong) {
    // Intricate 12-petal lotus medallion for 1-Tong
    const petals = 12;
    for (let i = 0; i < petals; i++) {
      const a = (i * Math.PI * 2) / petals;
      ctx.save();
      ctx.translate(cx + Math.cos(a) * r * 0.52, cy + Math.sin(a) * r * 0.52);
      ctx.rotate(a);
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.17, r * 0.085, 0, 0, Math.PI * 2);
      ctx.fillStyle = i % 2 === 0 ? '#dc2626' : '#15803d';
      ctx.fill();
      ctx.strokeStyle = '#fffdf7';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }

    // Center crimson blossom
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.34, 0, Math.PI * 2);
    ctx.fillStyle = '#b91c1c';
    ctx.fill();
    ctx.strokeStyle = '#fef3c7';
    ctx.lineWidth = 5;
    ctx.stroke();

    // Inner gold stamen petals
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * r * 0.16, cy + Math.sin(a) * r * 0.16, r * 0.055, 0, Math.PI * 2);
      ctx.fillStyle = '#fde68a';
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.09, 0, Math.PI * 2);
    ctx.fillStyle = '#fffdf7';
    ctx.fill();
  } else {
    // Traditional 6-petal flower core inside regular Tong dots
    const petals = 6;
    for (let i = 0; i < petals; i++) {
      const a = (i * Math.PI * 2) / petals;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * r * 0.36, cy + Math.sin(a) * r * 0.36, r * 0.13, 0, Math.PI * 2);
      ctx.fillStyle = '#fffdf7';
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.24, 0, Math.PI * 2);
    ctx.fillStyle = dark;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.11, 0, Math.PI * 2);
    ctx.fillStyle = '#fffdf7';
    ctx.fill();
  }
  ctx.restore();
}

function drawTong(ctx: CanvasRenderingContext2D, rank: number, bumpMode: boolean): void {
  drawCornerIndex(ctx, String(rank), '#15803d', bumpMode);

  const B: [string, string] = ['#2563eb', '#1e3a8a'];
  const G: [string, string] = ['#16a34a', '#14532d'];
  const R: [string, string] = ['#dc2626', '#7f1d1d'];

  const layouts: Record<number, Array<[number, number, number, [string, string], boolean?]>> = {
    1: [[256, 352, 168, G, true]],
    2: [
      [256, 214, 96, G],
      [256, 480, 96, B],
    ],
    3: [
      [152, 182, 74, B],
      [256, 348, 74, R],
      [360, 514, 74, G],
    ],
    4: [
      [162, 212, 78, B],
      [350, 212, 78, G],
      [162, 476, 78, G],
      [350, 476, 78, B],
    ],
    5: [
      [150, 188, 70, B],
      [362, 188, 70, G],
      [256, 348, 70, R],
      [150, 508, 70, G],
      [362, 508, 70, B],
    ],
    6: [
      [166, 174, 64, G],
      [346, 174, 64, G],
      [166, 362, 64, R],
      [346, 362, 64, R],
      [166, 514, 64, R],
      [346, 514, 64, R],
    ],
    7: [
      [142, 164, 54, G],
      [256, 206, 54, G],
      [370, 248, 54, G],
      [170, 392, 58, R],
      [342, 392, 58, R],
      [170, 532, 58, R],
      [342, 532, 58, R],
    ],
    8: [
      [166, 152, 54, B],
      [346, 152, 54, B],
      [166, 282, 54, B],
      [346, 282, 54, B],
      [166, 412, 54, B],
      [346, 412, 54, B],
      [166, 542, 54, B],
      [346, 542, 54, B],
    ],
    9: [
      [134, 172, 54, G],
      [256, 172, 54, G],
      [378, 172, 54, G],
      [134, 348, 54, R],
      [256, 348, 54, R],
      [378, 348, 54, R],
      [134, 524, 54, B],
      [256, 524, 54, B],
      [378, 524, 54, B],
    ],
  };

  for (const [cx, cy, r, col, one] of layouts[rank] ?? []) {
    drawOrnateDot(ctx, cx, cy, r, col[0], col[1], bumpMode, one);
  }
}

/** Realistic carved segmented bamboo stick with flared joints & specular sheen */
function drawCarvedBamboo(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  w: number,
  h: number,
  primary: string,
  dark: string,
  bumpMode: boolean,
  angle = 0
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);

  if (bumpMode) {
    roundedRectPath(ctx, -w / 2, -h / 2, w, h, w * 0.45);
    ctx.fillStyle = '#656565';
    ctx.fill();
    ctx.restore();
    return;
  }

  // Tight carved rim glow
  roundedRectPath(ctx, -w / 2 + 1.2, -h / 2 + 1.8, w, h, w * 0.45);
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.fill();

  const grad = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
  grad.addColorStop(0, dark);
  grad.addColorStop(0.45, primary);
  grad.addColorStop(1, dark);

  // Upper & lower flared stalks
  roundedRectPath(ctx, -w * 0.44, -h * 0.48, w * 0.88, h * 0.96, w * 0.38);
  ctx.fillStyle = grad;
  ctx.fill();

  // Top, middle, bottom bamboo node rings (wider joints)
  const nodes = [-h * 0.44, 0, h * 0.44];
  for (const ny of nodes) {
    roundedRectPath(ctx, -w * 0.56, ny - w * 0.16, w * 1.12, w * 0.32, w * 0.16);
    ctx.fillStyle = grad;
    ctx.fill();
  }

  // Crisp ivory inner specular grooves
  ctx.fillStyle = '#fffdf7';
  ctx.fillRect(-w * 0.36, -3.5, w * 0.72, 7);
  roundedRectPath(ctx, -w * 0.15, -h * 0.34, w * 0.3, h * 0.23, w * 0.12);
  ctx.fill();
  roundedRectPath(ctx, -w * 0.15, h * 0.11, w * 0.3, h * 0.23, w * 0.12);
  ctx.fill();

  ctx.restore();
}

/** Exquisite traditional jade peacock / crane illustration for 1-Tiao */
function drawOneTiaoBird(ctx: CanvasRenderingContext2D, bumpMode: boolean): void {
  ctx.save();
  ctx.translate(W / 2, 360);

  if (bumpMode) {
    ctx.beginPath();
    ctx.ellipse(0, 10, 130, 185, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#707070';
    ctx.fill();
    ctx.restore();
    return;
  }

  // Ornate fanned emerald/sapphire tail plumes
  for (let i = -3; i <= 3; i++) {
    ctx.save();
    ctx.rotate(i * 0.21);
    const plumeGrad = ctx.createLinearGradient(0, 10, 0, 188);
    plumeGrad.addColorStop(0, i % 2 === 0 ? '#15803d' : '#1d4ed8');
    plumeGrad.addColorStop(1, i % 2 === 0 ? '#14532d' : '#1e3a8a');
    ctx.beginPath();
    ctx.ellipse(0, 96, 22, 92, 0, 0, Math.PI * 2);
    ctx.fillStyle = plumeGrad;
    ctx.fill();
    ctx.strokeStyle = '#fffdf7';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Peacock eye dot
    ctx.beginPath();
    ctx.arc(0, 152, 12, 0, Math.PI * 2);
    ctx.fillStyle = '#facc15';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 152, 6, 0, Math.PI * 2);
    ctx.fillStyle = '#dc2626';
    ctx.fill();
    ctx.restore();
  }

  // Left & Right layered wings
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);
    ctx.beginPath();
    ctx.moveTo(20, -40);
    ctx.quadraticCurveTo(135, -35, 118, 62);
    ctx.quadraticCurveTo(68, 72, 22, 35);
    ctx.closePath();
    ctx.fillStyle = '#16a34a';
    ctx.fill();
    ctx.strokeStyle = '#fffdf7';
    ctx.lineWidth = 4;
    ctx.stroke();

    // Feather stripes
    for (let k = 0; k < 3; k++) {
      ctx.beginPath();
      ctx.moveTo(42, -16 + k * 20);
      ctx.quadraticCurveTo(86, -8 + k * 20, 96 - k * 8, 22 + k * 14);
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 3.5;
      ctx.stroke();
    }
    ctx.restore();
  }

  // Body & crimson breast
  ctx.beginPath();
  ctx.ellipse(0, 0, 62, 82, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#15803d';
  ctx.fill();
  ctx.strokeStyle = '#fffdf7';
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(0, 18, 38, 48, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#dc2626';
  ctx.fill();

  // Golden neck collar
  ctx.beginPath();
  ctx.arc(0, -68, 30, 0.2, Math.PI - 0.2);
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 9;
  ctx.stroke();

  // Head & royal crest
  ctx.beginPath();
  ctx.arc(0, -104, 42, 0, Math.PI * 2);
  ctx.fillStyle = '#1d4ed8';
  ctx.fill();
  ctx.strokeStyle = '#fffdf7';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Three golden crown plumes
  for (let i = -1; i <= 1; i++) {
    ctx.beginPath();
    ctx.moveTo(i * 8, -142);
    ctx.lineTo(i * 26, -182);
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(i * 26, -186, 8, 0, Math.PI * 2);
    ctx.fillStyle = '#facc15';
    ctx.fill();
  }

  // Crisp eye & golden beak
  ctx.beginPath();
  ctx.arc(14, -112, 9, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(16, -112, 4.5, 0, Math.PI * 2);
  ctx.fillStyle = '#0f172a';
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(36, -108);
  ctx.lineTo(74, -96);
  ctx.lineTo(36, -84);
  ctx.closePath();
  ctx.fillStyle = '#f59e0b';
  ctx.fill();
  ctx.strokeStyle = '#b45309';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.restore();
}

function drawTiao(ctx: CanvasRenderingContext2D, rank: number, bumpMode: boolean): void {
  drawCornerIndex(ctx, String(rank), '#15803d', bumpMode);

  if (rank === 1) {
    drawOneTiaoBird(ctx, bumpMode);
    return;
  }

  const G: [string, string] = ['#16a34a', '#14532d'];
  const B: [string, string] = ['#2563eb', '#1e3a8a'];
  const R: [string, string] = ['#dc2626', '#7f1d1d'];

  const layouts: Record<number, Array<[number, number, number, number, [string, string], number?]>> = {
    2: [
      [256, 218, 54, 198, B],
      [256, 474, 54, 198, G],
    ],
    3: [
      [256, 206, 50, 184, B],
      [164, 464, 50, 184, G],
      [348, 464, 50, 184, G],
    ],
    4: [
      [168, 218, 50, 192, B],
      [344, 218, 50, 192, G],
      [168, 472, 50, 192, G],
      [344, 472, 50, 192, B],
    ],
    5: [
      [146, 212, 46, 186, G],
      [366, 212, 46, 186, B],
      [256, 348, 46, 186, R],
      [146, 484, 46, 186, B],
      [366, 484, 46, 186, G],
    ],
    6: [
      [150, 218, 46, 190, G],
      [256, 218, 46, 190, G],
      [362, 218, 46, 190, G],
      [150, 474, 46, 190, B],
      [256, 474, 46, 190, B],
      [362, 474, 46, 190, B],
    ],
    7: [
      [256, 170, 42, 146, R],
      [148, 348, 42, 152, G],
      [256, 348, 42, 152, B],
      [364, 348, 42, 152, G],
      [148, 520, 42, 152, G],
      [256, 520, 42, 152, B],
      [364, 520, 42, 152, G],
    ],
    8: [
      [144, 214, 42, 176, G],
      [256, 224, 38, 150, G, 0.44],
      [256, 224, 38, 150, G, -0.44],
      [368, 214, 42, 176, G],
      [144, 476, 42, 176, B],
      [256, 466, 38, 150, B, 0.44],
      [256, 466, 38, 150, B, -0.44],
      [368, 476, 42, 176, B],
    ],
    9: [
      [146, 174, 42, 148, G],
      [256, 174, 42, 148, R],
      [366, 174, 42, 148, B],
      [146, 348, 42, 148, G],
      [256, 348, 42, 148, R],
      [366, 348, 42, 148, B],
      [146, 522, 42, 148, G],
      [256, 522, 42, 148, R],
      [366, 522, 42, 148, B],
    ],
  };

  for (const [cx, cy, w, h, col, ang] of layouts[rank] ?? []) {
    drawCarvedBamboo(ctx, cx, cy, w, h, col[0], col[1], bumpMode, ang ?? 0);
  }
}

function drawWind(ctx: CanvasRenderingContext2D, kind: TileKind, bumpMode: boolean): void {
  const ch = WIND_CHAR[kind - 27];
  const inkGrad = ctx.createLinearGradient(0, 150, 0, 530);
  inkGrad.addColorStop(0, '#1e293b');
  inkGrad.addColorStop(1, '#020617');
  drawEngravedText(
    ctx,
    ch,
    W / 2,
    H / 2 + 12,
    '900 320px "KaiTi", "STKaiti", "Songti SC", "SimSun", serif',
    inkGrad,
    bumpMode
  );
}

function drawDragon(ctx: CanvasRenderingContext2D, kind: TileKind, bumpMode: boolean): void {
  if (kind === DRAGON_RED) {
    const grad = ctx.createLinearGradient(0, 140, 0, 540);
    grad.addColorStop(0, '#ef4444');
    grad.addColorStop(0.55, '#b91c1c');
    grad.addColorStop(1, '#7f1d1d');
    drawEngravedText(
      ctx,
      '中',
      W / 2,
      H / 2 + 12,
      '900 336px "KaiTi", "STKaiti", "Songti SC", "SimSun", serif',
      grad,
      bumpMode
    );
  } else if (kind === DRAGON_GREEN) {
    const grad = ctx.createLinearGradient(0, 140, 0, 540);
    grad.addColorStop(0, '#22c55e');
    grad.addColorStop(0.55, '#15803d');
    grad.addColorStop(1, '#14532d');
    drawEngravedText(
      ctx,
      '發',
      W / 2,
      H / 2 + 12,
      '900 310px "KaiTi", "STKaiti", "Songti SC", "SimSun", serif',
      grad,
      bumpMode
    );
  } else if (kind === DRAGON_WHITE) {
    // Classic carved Chinese meander/lattice frame (回纹白板)
    ctx.save();
    const x = 86;
    const y = 100;
    const fw = W - 172;
    const fh = H - 200;

    if (bumpMode) {
      roundedRectPath(ctx, x, y, fw, fh, 26);
      ctx.strokeStyle = '#606060';
      ctx.lineWidth = 28;
      ctx.stroke();
      ctx.restore();
      return;
    }

    // Outer double cobalt frame
    roundedRectPath(ctx, x, y, fw, fh, 26);
    ctx.strokeStyle = '#1e40af';
    ctx.lineWidth = 18;
    ctx.stroke();

    roundedRectPath(ctx, x + 28, y + 28, fw - 56, fh - 56, 14);
    ctx.strokeStyle = '#2563eb';
    ctx.lineWidth = 8;
    ctx.stroke();

    // Traditional corner key-fret accents
    const corners: Array<[number, number, number, number]> = [
      [x + 14, y + 14, 1, 1],
      [x + fw - 14, y + 14, -1, 1],
      [x + 14, y + fh - 14, 1, -1],
      [x + fw - 14, y + fh - 14, -1, -1],
    ];
    ctx.strokeStyle = '#1d4ed8';
    ctx.lineWidth = 6;
    for (const [cx, cy, sx, sy] of corners) {
      ctx.beginPath();
      ctx.moveTo(cx, cy + sy * 48);
      ctx.lineTo(cx + sx * 48, cy + sy * 48);
      ctx.lineTo(cx + sx * 48, cy);
      ctx.stroke();
    }
    ctx.restore();
  }
}

function drawFlower(ctx: CanvasRenderingContext2D, kind: TileKind, bumpMode: boolean): void {
  const info = FLOWER_INFO[kind - FLOWER_START] ?? FLOWER_INFO[0];
  drawCornerIndex(ctx, info.sub, info.main, bumpMode);

  if (!bumpMode) {
    // Soft tinted botanical halo
    ctx.save();
    const halo = ctx.createRadialGradient(W / 2, H / 2 + 20, 20, W / 2, H / 2 + 20, 195);
    halo.addColorStop(0, info.bgTint);
    halo.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, W, H);

    // Delicate 8-petal floral wreath around center
    ctx.translate(W / 2, H / 2 + 24);
    for (let i = 0; i < 8; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI) / 4);
      ctx.beginPath();
      ctx.ellipse(0, -118, 28, 54, 0, 0, Math.PI * 2);
      ctx.fillStyle = info.accent;
      ctx.globalAlpha = 0.22;
      ctx.fill();
      ctx.strokeStyle = info.main;
      ctx.globalAlpha = 0.35;
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();

    // Red traditional seal badge top-right ("花")
    ctx.save();
    roundedRectPath(ctx, W - 114, 38, 72, 72, 12);
    ctx.fillStyle = info.main;
    ctx.fill();
    ctx.font = '800 44px "KaiTi", "STKaiti", serif';
    ctx.fillStyle = '#fffdf7';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('花', W - 78, 76);
    ctx.restore();
  }

  drawEngravedText(
    ctx,
    info.char,
    W / 2,
    H / 2 + 24,
    '900 256px "KaiTi", "STKaiti", "Songti SC", serif',
    info.main,
    bumpMode
  );
}

function renderTileCanvas(
  kind: TileKind,
  bumpMode = false,
  themeId: TileThemeId = 'classic',
  explicitRenderer?: ThemedTileRenderer | null,
  outW = W,
  outH = H
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  if (outW !== W || outH !== H) {
    ctx.scale(outW / W, outH / H);
  }

  const custom =
    explicitRenderer !== undefined ? explicitRenderer : tileThemeManager.getRendererIfReady(themeId);
  if (custom && kind >= 0) {
    custom.renderFace(ctx, kind, bumpMode);
    return canvas;
  }

  drawIvorySurface(ctx, bumpMode);

  if (kind < 0) {
    if (!bumpMode) {
      ctx.fillStyle = '#0f766e';
      ctx.fillRect(0, 0, W, H);
    }
    return canvas;
  }

  if (isWan(kind)) drawWan(ctx, getRank(kind), bumpMode);
  else if (isTong(kind)) drawTong(ctx, getRank(kind), bumpMode);
  else if (isTiao(kind)) drawTiao(ctx, getRank(kind), bumpMode);
  else if (isWindTile(kind)) drawWind(ctx, kind, bumpMode);
  else if (isDragonTile(kind)) drawDragon(ctx, kind, bumpMode);
  else if (isFlowerTile(kind)) drawFlower(ctx, kind, bumpMode);

  return canvas;
}

export function getTileFaceTexture(
  kind: TileKind,
  themeId: TileThemeId = 'classic'
): THREE.CanvasTexture {
  const { effectiveId, renderer } = resolveReadyTheme(themeId);
  touchGpuTheme(effectiveId);
  const key = `${effectiveId}_${kind}`;
  const existing = faceTextureCache.get(key);
  if (existing) return existing;

  const canvas = renderTileCanvas(kind, false, effectiveId, renderer, TEX_W, TEX_H);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  faceTextureCache.set(key, tex);
  return tex;
}

export function getTileNormalTexture(
  kind: TileKind,
  themeId: TileThemeId = 'classic'
): THREE.CanvasTexture {
  const { effectiveId, renderer } = resolveReadyTheme(themeId);
  touchGpuTheme(effectiveId);
  const key = `${effectiveId}_${kind}`;
  const existing = normalTextureCache.get(key);
  if (existing) return existing;

  const hiHeight = renderTileCanvas(kind, true, effectiveId, renderer, NORMAL_W, NORMAL_H);
  const smoothed = document.createElement('canvas');
  smoothed.width = NORMAL_W;
  smoothed.height = NORMAL_H;
  const sctx = smoothed.getContext('2d')!;
  sctx.imageSmoothingEnabled = true;
  sctx.imageSmoothingQuality = 'high';
  // Subtle micro-bevel softening (0.45px at 512x512) preserves crisp glyph silhouettes without blurry halos
  sctx.filter = 'blur(0.45px)';
  sctx.drawImage(hiHeight, 0, 0, NORMAL_W, NORMAL_H);

  const normalTex = heightCanvasToNormalTexture(smoothed, 1.65);
  normalTextureCache.set(key, normalTex);
  return normalTex;
}

/** Returns custom illustrated back texture for themed tile sets (null for classic solid jade back) */
export function getTileBackTexture(themeId: TileThemeId): THREE.CanvasTexture | null {
  const { effectiveId, renderer } = resolveReadyTheme(themeId);
  if (!renderer) return null;
  touchGpuTheme(effectiveId);

  const existing = backTextureCache.get(effectiveId);
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  canvas.width = TEX_W;
  canvas.height = TEX_H;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.scale(TEX_W / W, TEX_H / H);
  renderer.renderBack(ctx);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  backTextureCache.set(effectiveId, tex);
  return tex;
}

export function getTileFaceDataUrl(
  kind: TileKind,
  themeId: TileThemeId = 'classic'
): string {
  const { effectiveId, renderer } = resolveReadyTheme(themeId);
  const key = `${effectiveId}_${kind}`;
  const existing = dataUrlCache.get(key);
  if (existing) return existing;
  const hi = renderTileCanvas(kind, false, effectiveId, renderer);
  const mini = document.createElement('canvas');
  mini.width = 200;
  mini.height = 266;
  const mctx = mini.getContext('2d')!;
  mctx.imageSmoothingEnabled = true;
  mctx.imageSmoothingQuality = 'high';
  mctx.drawImage(hi, 0, 0, mini.width, mini.height);
  const url = mini.toDataURL('image/png');
  dataUrlCache.set(key, url);
  return url;
}

/** Renders a one-off DataURL from a sandbox preview renderer (used in AI Creator Studio before saving) */
export function renderPreviewTileDataUrl(
  renderer: ThemedTileRenderer,
  kind: TileKind | 'back',
  width = 144,
  height = 192
): string {
  const hi = document.createElement('canvas');
  hi.width = W;
  hi.height = H;
  const hctx = hi.getContext('2d')!;
  if (kind === 'back') renderer.renderBack(hctx);
  else renderer.renderFace(hctx, kind, false);

  const mini = document.createElement('canvas');
  mini.width = width;
  mini.height = height;
  const mctx = mini.getContext('2d')!;
  mctx.drawImage(hi, 0, 0, width, height);
  return mini.toDataURL('image/png');
}

const classicPreviewStripCache = new Map<string, string>();

/** Renders a crisp 4-tile thumbnail strip (1-Tiao, 1-Tong, Red Dragon, Solid Custom Back) for the classic theme */
export function renderClassicPreviewStrip(backColorHex = '#16805f'): string {
  const key = backColorHex.toLowerCase();
  const cached = classicPreviewStripCache.get(key);
  if (cached) return cached;

  const tileW = 72;
  const tileH = 96;
  const gap = 6;
  const pad = 4;
  const canvas = document.createElement('canvas');
  canvas.width = pad * 2 + tileW * 4 + gap * 3;
  canvas.height = pad * 2 + tileH;
  const ctx = canvas.getContext('2d')!;

  const sampleKinds: Array<TileKind | 'back'> = [18, 9, 31, 'back'];
  sampleKinds.forEach((item, idx) => {
    const x = pad + idx * (tileW + gap);
    const y = pad;

    ctx.save();
    roundedRectPath(ctx, x, y, tileW, tileH, 8);
    ctx.clip();

    if (item === 'back') {
      const grad = ctx.createLinearGradient(x, y, x + tileW, y + tileH);
      grad.addColorStop(0, backColorHex);
      grad.addColorStop(1, '#081224');
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, tileW, tileH);
      roundedRectPath(ctx, x + 6, y + 6, tileW - 12, tileH - 12, 5);
      ctx.strokeStyle = 'rgba(255, 245, 215, 0.55)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    } else {
      const hi = renderTileCanvas(item, false, 'classic', null);
      ctx.drawImage(hi, x, y, tileW, tileH);
    }
    ctx.restore();

    ctx.save();
    roundedRectPath(ctx, x, y, tileW, tileH, 8);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  });

  const webp = canvas.toDataURL('image/webp', 0.84);
  const url = webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/png');
  if (classicPreviewStripCache.size > 16) classicPreviewStripCache.clear();
  classicPreviewStripCache.set(key, url);
  return url;
}

const prewarmStartedThemes = new Set<TileThemeId>();

/**
 * Incrementally generates face & normal textures for all 42 tile kinds in a theme during idle slices
 * so first-time discards never stall the main thread. Lazily loads the theme first if needed.
 */
export function prewarmTileThemeTextures(themeId: TileThemeId = 'classic'): void {
  if (typeof window === 'undefined') return;
  if (themeId !== 'classic' && !tileThemeManager.getRendererIfReady(themeId)) {
    void tileThemeManager.ensureThemeLoaded(themeId).then((ok) => {
      if (ok) prewarmTileThemeTextures(themeId);
    });
    return;
  }
  if (prewarmStartedThemes.has(themeId)) return;
  prewarmStartedThemes.add(themeId);

  let nextKind = 0;
  let backWarmed = false;

  const scheduleNext = (fn: () => void) => {
    const ric = (window as unknown as {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    }).requestIdleCallback;
    if (ric) {
      ric(fn, { timeout: 120 });
    } else {
      window.setTimeout(fn, 24);
    }
  };

  const step = () => {
    if (!backWarmed) {
      backWarmed = true;
      getTileBackTexture(themeId);
    }
    // Warm 1 uncached tile per idle slice so animation frames stay silky smooth
    while (nextKind < 42) {
      const k = nextKind++ as TileKind;
      const key = `${themeId}_${k}`;
      if (!faceTextureCache.has(key)) {
        getTileFaceTexture(k, themeId);
        break;
      }
    }
    if (nextKind < 42) {
      scheduleNext(step);
    }
  };

  scheduleNext(step);
}
