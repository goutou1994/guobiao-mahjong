import {
  BUILTIN_THEME_CATALOG,
  hexColorToNumber,
  type ThemeCatalogItem,
  type TileKind,
  type TileThemeId,
} from '@mahjong/shared';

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
  /** 3D back cap base hex (null = follow table theme / customBackColor) */
  backColor: number | null;
}

export function catalogItemToTileThemeMeta(item: ThemeCatalogItem): TileThemeMeta {
  return {
    id: item.id,
    name: item.name,
    shortName: item.shortName,
    description: item.description,
    swatch: item.swatch,
    swatchSecondary: item.swatchSecondary,
    bodyColor: hexColorToNumber(item.bodyColor, 0xf0e6d2),
    backColor: item.backColor ? hexColorToNumber(item.backColor, 0x16805f) : null,
  };
}

export const TILE_THEMES: readonly TileThemeMeta[] = BUILTIN_THEME_CATALOG.map(
  catalogItemToTileThemeMeta
);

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
  ctx.fillText(text, x + 1.6, y + 2.0);

  ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
  ctx.fillText(text, x - 1.0, y - 1.0);

  ctx.fillStyle = fillStyle;
  ctx.fillText(text, x, y);

  ctx.lineJoin = 'round';
  ctx.lineWidth = 1.8;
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
  ctx.font = '800 48px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.fillText(label, 41.2, 35.4);
  ctx.fillStyle = color;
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
