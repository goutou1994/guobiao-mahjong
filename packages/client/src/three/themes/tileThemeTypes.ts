import type { TileKind, TileThemeId } from '@mahjong/shared';

export type { TileThemeId };

export interface TileThemeMeta {
  id: TileThemeId;
  name: string;
  shortName: string;
  description: string;
  swatch: string;
  swatchSecondary: string;
  /** 3D ivory front body tint hex */
  bodyColor: number;
  /** 3D back cap base hex (null = follow table theme for classic) */
  backColor: number | null;
}

export const TILE_THEMES: readonly TileThemeMeta[] = [
  {
    id: 'classic',
    name: '经典国风',
    shortName: '经典',
    description: '传统雕刻骨瓷牌面，温润典雅',
    swatch: '#16805f',
    swatchSecondary: '#f3ebd8',
    bodyColor: 0xf0e6d2,
    backColor: null,
  },
  {
    id: 'pikachu',
    name: '黄色皮卡丘',
    shortName: '皮卡丘',
    description: '宝可梦全套元素：精灵球筒、闪电条、皮卡丘幺鸡与图鉴白板',
    swatch: '#facc15',
    swatchSecondary: '#dc2626',
    bodyColor: 0xfbf3d5,
    backColor: 0xeab308,
  },
  {
    id: 'doraemon',
    name: '蓝色哆啦A梦',
    shortName: '哆啦A梦',
    description: '秘密道具全套元素：铜锣烧与铃铛筒、竹蜻蜓条、任意门白板',
    swatch: '#0ea5e9',
    swatchSecondary: '#ef4444',
    bodyColor: 0xeef7fc,
    backColor: 0x0284c7,
  },
  {
    id: 'peashooter',
    name: '绿色豌豆射手',
    shortName: '豌豆射手',
    description: '植物大战僵尸全套元素：向日葵豌豆筒、藤蔓条、坚果墙白板',
    swatch: '#22c55e',
    swatchSecondary: '#f59e0b',
    bodyColor: 0xf0f8ea,
    backColor: 0x16a34a,
  },
  {
    id: 'kirby',
    name: '粉色星之卡比',
    shortName: '星之卡比',
    description: '梦幻星之国全套元素：传送之星筒、星之杖条、元气番茄红中',
    swatch: '#f472b6',
    swatchSecondary: '#fbbf24',
    bodyColor: 0xfdf0f5,
    backColor: 0xec4899,
  },
];

export const TILE_THEME_MAP: ReadonlyMap<TileThemeId, TileThemeMeta> = new Map(
  TILE_THEMES.map((t) => [t.id, t])
);

export const TILE_W_PX = 512;
export const TILE_H_PX = 680;

export const ZH_NUM = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
export const WIND_CHAR = ['東', '南', '西', '北'];
export const FLOWER_CHARS = ['春', '夏', '秋', '冬', '梅', '兰', '竹', '菊'];
export const FLOWER_SUBS = ['1', '2', '3', '4', '1', '2', '3', '4'];

export interface ThemedTileRenderer {
  renderFace: (ctx: CanvasRenderingContext2D, kind: TileKind, bumpMode: boolean) => void;
  renderBack: (ctx: CanvasRenderingContext2D) => void;
}

export function roundedRectPath(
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

export function drawStarPath(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  points = 5,
  rotOffset = -Math.PI / 2
): void {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = rotOffset + (i * Math.PI) / points;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

export function drawFourPointSparkle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  color: string
): void {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.quadraticCurveTo(cx + r * 0.16, cy - r * 0.16, cx + r, cy);
  ctx.quadraticCurveTo(cx + r * 0.16, cy + r * 0.16, cx, cy + r);
  ctx.quadraticCurveTo(cx - r * 0.16, cy + r * 0.16, cx - r, cy);
  ctx.quadraticCurveTo(cx - r * 0.16, cy - r * 0.16, cx, cy - r);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function drawEngravedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  font: string,
  fillStyle: string | CanvasGradient,
  bumpMode: boolean,
  strokeColor = 'rgba(0,0,0,0.16)'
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

  ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.fillText(text, x + 3, y + 4);

  ctx.shadowColor = 'rgba(15, 23, 42, 0.25)';
  ctx.shadowBlur = 4;
  ctx.shadowOffsetX = -1.5;
  ctx.shadowOffsetY = -1.5;
  ctx.fillStyle = fillStyle;
  ctx.fillText(text, x, y);

  ctx.shadowColor = 'transparent';
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = strokeColor;
  ctx.strokeText(text, x, y);
  ctx.restore();
}

export function drawCornerRank(
  ctx: CanvasRenderingContext2D,
  label: string,
  color: string,
  bumpMode: boolean
): void {
  if (bumpMode) return;
  ctx.save();
  ctx.font = '800 46px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillStyle = color;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(label, 40, 34);
  ctx.restore();
}

export function drawThemedBase(
  ctx: CanvasRenderingContext2D,
  bumpMode: boolean,
  colors: [string, string, string],
  borderColor: string
): void {
  if (bumpMode) {
    ctx.fillStyle = '#e8e8e8';
    ctx.fillRect(0, 0, TILE_W_PX, TILE_H_PX);
    ctx.save();
    roundedRectPath(ctx, 24, 24, TILE_W_PX - 48, TILE_H_PX - 48, 38);
    ctx.strokeStyle = '#a0a0a0';
    ctx.lineWidth = 8;
    ctx.stroke();
    ctx.restore();
    return;
  }

  const rad = ctx.createRadialGradient(
    TILE_W_PX * 0.38,
    TILE_H_PX * 0.24,
    30,
    TILE_W_PX * 0.5,
    TILE_H_PX * 0.52,
    TILE_H_PX * 0.78
  );
  rad.addColorStop(0, colors[0]);
  rad.addColorStop(0.6, colors[1]);
  rad.addColorStop(1, colors[2]);
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, TILE_W_PX, TILE_H_PX);

  ctx.save();
  roundedRectPath(ctx, 18, 18, TILE_W_PX - 36, TILE_H_PX - 36, 44);
  ctx.strokeStyle = 'rgba(255,255,255,0.68)';
  ctx.lineWidth = 6;
  ctx.stroke();

  roundedRectPath(ctx, 28, 28, TILE_W_PX - 56, TILE_H_PX - 56, 36);
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.restore();
}
