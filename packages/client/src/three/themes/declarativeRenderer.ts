import {
  collectVfxAssetStrings,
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
  sanitizeThemeSvg,
  type ThemePackBundle,
  type ThemePackManifest,
  type TileKind,
} from '@mahjong/shared';
import {
  drawCornerRank,
  drawEngravedText,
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

/** Safely rasterizes an inline SVG, data URL, or same-origin asset URL into an HTMLImageElement (zero DOM/script execution) */
export function loadSafeThemeImage(
  assetValue: string,
  assetBaseUrl?: string,
  inlineAssets?: Record<string, string>,
  cacheBustHash?: string
): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const trimmed = assetValue.trim();
    let srcUrl = '';
    let revokeUrl: string | null = null;

    if (trimmed.startsWith('<svg') || trimmed.startsWith('<?xml') || trimmed.includes('<svg')) {
      const san = sanitizeThemeSvg(trimmed);
      if (!san.ok || !san.svg) {
        resolve(null);
        return;
      }
      const blob = new Blob([san.svg], { type: 'image/svg+xml;charset=utf-8' });
      srcUrl = URL.createObjectURL(blob);
      revokeUrl = srcUrl;
    } else if (trimmed.startsWith('data:image/')) {
      srcUrl = trimmed;
    } else if (inlineAssets && inlineAssets[trimmed]) {
      const inlined = inlineAssets[trimmed];
      if (inlined.startsWith('<svg') || inlined.includes('<svg')) {
        const san = sanitizeThemeSvg(inlined);
        if (!san.ok || !san.svg) {
          resolve(null);
          return;
        }
        const blob = new Blob([san.svg], { type: 'image/svg+xml;charset=utf-8' });
        srcUrl = URL.createObjectURL(blob);
        revokeUrl = srcUrl;
      } else {
        srcUrl = inlined;
      }
    } else if (assetBaseUrl) {
      const encoded = trimmed
        .split('/')
        .map((seg) => encodeURIComponent(seg))
        .join('/');
      const suffix = cacheBustHash ? `?v=${encodeURIComponent(cacheBustHash)}` : '';
      srcUrl = `${assetBaseUrl}${encoded}${suffix}`;
    } else {
      resolve(null);
      return;
    }

    const img = new Image();
    img.crossOrigin = 'anonymous';
    const done = (ok: boolean) => {
      if (revokeUrl) URL.revokeObjectURL(revokeUrl);
      resolve(ok ? img : null);
    };
    img.onload = () => done(img.naturalWidth > 0 && img.naturalHeight > 0);
    img.onerror = () => done(false);
    img.src = srcUrl;
  });
}

export async function preloadBundleImages(
  bundle: ThemePackBundle
): Promise<Map<string, HTMLImageElement>> {
  const uniqueAssets = new Set<string>();
  const { manifest } = bundle;

  if (manifest.back.artwork) uniqueAssets.add(manifest.back.artwork);
  const m = manifest.motifs;
  for (const val of [
    m.tongDot,
    m.tongOne,
    m.tiaoStick,
    m.tiaoOne,
    m.wanAccent,
    m.redDragon,
    m.greenDragon,
    m.whiteDragon,
    m.windAccent,
    m.flowerAccent,
    ...(m.tongDots ?? []),
    ...(m.tiaoSticks ?? []),
  ]) {
    if (val) uniqueAssets.add(val);
  }
  for (const val of Object.values(manifest.overrides)) {
    if (val) uniqueAssets.add(val);
  }
  for (const vfxAsset of collectVfxAssetStrings(manifest.vfx)) {
    uniqueAssets.add(vfxAsset);
  }

  const map = new Map<string, HTMLImageElement>();
  const entries = [...uniqueAssets];
  await Promise.all(
    entries.map(async (assetVal) => {
      const img = await loadSafeThemeImage(
        assetVal,
        bundle.assetBaseUrl,
        bundle.inlineAssets,
        bundle.catalog.contentHash
      );
      if (img) map.set(assetVal, img);
    })
  );
  return map;
}

function drawImageContain(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  cx: number,
  cy: number,
  maxW: number,
  maxH: number,
  angle = 0
): void {
  const iw = img.naturalWidth || 1;
  const ih = img.naturalHeight || 1;
  const scale = Math.min(maxW / iw, maxH / ih);
  const dw = iw * scale;
  const dh = ih * scale;
  ctx.save();
  ctx.translate(cx, cy);
  if (angle !== 0) ctx.rotate(angle);
  ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
  ctx.restore();
}

function drawFallbackDot(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  color: string,
  isOne = false
): void {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.strokeStyle = '#fffdf7';
  ctx.lineWidth = Math.max(4, r * 0.11);
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.74, 0, Math.PI * 2);
  ctx.stroke();

  const petals = isOne ? 10 : 6;
  for (let i = 0; i < petals; i++) {
    const a = (i * Math.PI * 2) / petals;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * r * 0.38, cy + Math.sin(a) * r * 0.38, r * (isOne ? 0.11 : 0.13), 0, Math.PI * 2);
    ctx.fillStyle = '#fffdf7';
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.18, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

function drawFallbackBamboo(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  w: number,
  h: number,
  color: string,
  angle = 0
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  roundedRectPath(ctx, -w * 0.44, -h * 0.48, w * 0.88, h * 0.96, w * 0.38);
  ctx.fillStyle = color;
  ctx.fill();
  for (const ny of [-h * 0.43, 0, h * 0.43]) {
    roundedRectPath(ctx, -w * 0.56, ny - w * 0.15, w * 1.12, w * 0.3, w * 0.15);
    ctx.fill();
  }
  ctx.fillStyle = '#fffdf7';
  ctx.fillRect(-w * 0.32, -3, w * 0.64, 6);
  roundedRectPath(ctx, -w * 0.14, -h * 0.32, w * 0.28, h * 0.21, w * 0.1);
  ctx.fill();
  roundedRectPath(ctx, -w * 0.14, h * 0.11, w * 0.28, h * 0.21, w * 0.1);
  ctx.fill();
  ctx.restore();
}

const TONG_LAYOUTS: Record<number, Array<[number, number, number, 0 | 1 | 2, boolean?]>> = {
  1: [[256, 352, 168, 0, true]],
  2: [
    [256, 214, 96, 0],
    [256, 480, 96, 1],
  ],
  3: [
    [152, 182, 74, 1],
    [256, 348, 74, 2],
    [360, 514, 74, 0],
  ],
  4: [
    [162, 212, 78, 1],
    [350, 212, 78, 0],
    [162, 476, 78, 0],
    [350, 476, 78, 1],
  ],
  5: [
    [150, 188, 70, 1],
    [362, 188, 70, 0],
    [256, 348, 70, 2],
    [150, 508, 70, 0],
    [362, 508, 70, 1],
  ],
  6: [
    [166, 174, 64, 0],
    [346, 174, 64, 0],
    [166, 362, 64, 2],
    [346, 362, 64, 2],
    [166, 514, 64, 2],
    [346, 514, 64, 2],
  ],
  7: [
    [142, 164, 54, 0],
    [256, 206, 54, 0],
    [370, 248, 54, 0],
    [170, 392, 58, 2],
    [342, 392, 58, 2],
    [170, 532, 58, 2],
    [342, 532, 58, 2],
  ],
  8: [
    [166, 152, 54, 1],
    [346, 152, 54, 1],
    [166, 282, 54, 1],
    [346, 282, 54, 1],
    [166, 412, 54, 1],
    [346, 412, 54, 1],
    [166, 542, 54, 1],
    [346, 542, 54, 1],
  ],
  9: [
    [134, 172, 54, 0],
    [256, 172, 54, 0],
    [378, 172, 54, 0],
    [134, 348, 54, 2],
    [256, 348, 54, 2],
    [378, 348, 54, 2],
    [134, 524, 54, 1],
    [256, 524, 54, 1],
    [378, 524, 54, 1],
  ],
};

const TIAO_LAYOUTS: Record<number, Array<[number, number, number, number, 0 | 1 | 2, number?]>> = {
  2: [
    [256, 218, 56, 198, 1],
    [256, 474, 56, 198, 0],
  ],
  3: [
    [256, 206, 52, 184, 1],
    [164, 464, 52, 184, 0],
    [348, 464, 52, 184, 0],
  ],
  4: [
    [168, 218, 52, 192, 1],
    [344, 218, 52, 192, 0],
    [168, 472, 52, 192, 0],
    [344, 472, 52, 192, 1],
  ],
  5: [
    [146, 212, 48, 186, 0],
    [366, 212, 48, 186, 1],
    [256, 348, 48, 186, 2],
    [146, 484, 48, 186, 1],
    [366, 484, 48, 186, 0],
  ],
  6: [
    [150, 218, 48, 190, 0],
    [256, 218, 48, 190, 0],
    [362, 218, 48, 190, 0],
    [150, 474, 48, 190, 1],
    [256, 474, 48, 190, 1],
    [362, 474, 48, 190, 1],
  ],
  7: [
    [256, 170, 44, 146, 2],
    [148, 348, 44, 152, 0],
    [256, 348, 44, 152, 1],
    [364, 348, 44, 152, 0],
    [148, 520, 44, 152, 0],
    [256, 520, 44, 152, 1],
    [364, 520, 44, 152, 0],
  ],
  8: [
    [144, 214, 44, 176, 0],
    [256, 224, 40, 150, 0, 0.44],
    [256, 224, 40, 150, 0, -0.44],
    [368, 214, 44, 176, 0],
    [144, 476, 44, 176, 1],
    [256, 466, 40, 150, 1, 0.44],
    [256, 466, 40, 150, 1, -0.44],
    [368, 476, 44, 176, 1],
  ],
  9: [
    [146, 174, 44, 148, 0],
    [256, 174, 44, 148, 2],
    [366, 174, 44, 148, 1],
    [146, 348, 44, 148, 0],
    [256, 348, 44, 148, 2],
    [366, 348, 44, 148, 1],
    [146, 522, 44, 148, 0],
    [256, 522, 44, 148, 2],
    [366, 522, 44, 148, 1],
  ],
};

function parseHexRgb(hex: string): [number, number, number] {
  const m = /^#([0-9a-fA-F]{6})$/.exec(hex.trim());
  if (!m) return [240, 230, 210];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function createDeclarativeThemeRenderer(
  manifest: ThemePackManifest,
  images: ReadonlyMap<string, HTMLImageElement>
): ThemedTileRenderer {
  const { surface, palette, motifs, overrides, back } = manifest;
  const baseRgb = parseHexRgb(surface.faceGradient[1]);

  const getImg = (assetKey?: string): HTMLImageElement | null => {
    if (!assetKey) return null;
    return images.get(assetKey) ?? null;
  };

  const renderColorFace = (ctx: CanvasRenderingContext2D, kind: TileKind): void => {
    drawThemedBase(ctx, false, surface.faceGradient, surface.borderColor);

    const overrideAsset = overrides[String(kind)];
    const overrideImg = getImg(overrideAsset);
    if (overrideImg) {
      ctx.save();
      roundedRectPath(ctx, 28, 28, W - 56, H - 56, 34);
      ctx.clip();
      drawImageContain(ctx, overrideImg, W / 2, H / 2, W - 64, H - 64);
      ctx.restore();
      if (surface.showCornerRank && (isWan(kind) || isTong(kind) || isTiao(kind))) {
        drawCornerRank(ctx, String(getRank(kind)), surface.cornerRankColor, false);
      } else if (surface.showCornerRank && isFlowerTile(kind)) {
        const fi = kind - FLOWER_START;
        drawCornerRank(ctx, FLOWER_SUBS[fi] ?? '1', palette.flowerAccent, false);
      }
      return;
    }

    if (isWan(kind)) {
      const rank = getRank(kind);
      if (surface.showCornerRank) {
        drawCornerRank(ctx, String(rank), surface.cornerRankColor, false);
      }
      const accentImg = getImg(motifs.wanAccent);
      if (accentImg) {
        ctx.save();
        ctx.globalAlpha = 0.22;
        drawImageContain(ctx, accentImg, W / 2, H / 2 + 8, 300, 300);
        ctx.restore();
      }
      drawEngravedText(
        ctx,
        ZH_NUM[rank - 1],
        W / 2,
        218,
        '900 206px "KaiTi", "STKaiti", "Songti SC", "SimSun", serif',
        palette.wanNum,
        false
      );
      drawEngravedText(
        ctx,
        '萬',
        W / 2,
        476,
        '900 222px "KaiTi", "STKaiti", "Songti SC", "SimSun", serif',
        palette.wanChar,
        false
      );
      return;
    }

    if (isTong(kind)) {
      const rank = getRank(kind);
      if (surface.showCornerRank) {
        drawCornerRank(ctx, String(rank), surface.cornerRankColor, false);
      }
      const layout = TONG_LAYOUTS[rank] ?? [];
      for (const [cx, cy, r, colIdx, isOne] of layout) {
        if (isOne) {
          const oneImg = getImg(motifs.tongOne) ?? getImg(motifs.tongDots?.[0]) ?? getImg(motifs.tongDot);
          if (oneImg) {
            drawImageContain(ctx, oneImg, cx, cy, r * 2.05, r * 2.05);
          } else {
            drawFallbackDot(ctx, cx, cy, r, palette.tongColors[0], true);
          }
        } else {
          const dotImg = getImg(motifs.tongDots?.[colIdx]) ?? getImg(motifs.tongDot);
          if (dotImg) {
            drawImageContain(ctx, dotImg, cx, cy, r * 2.05, r * 2.05);
          } else {
            drawFallbackDot(ctx, cx, cy, r, palette.tongColors[colIdx], false);
          }
        }
      }
      return;
    }

    if (isTiao(kind)) {
      const rank = getRank(kind);
      if (surface.showCornerRank) {
        drawCornerRank(ctx, String(rank), surface.cornerRankColor, false);
      }
      if (rank === 1) {
        const mascotImg = getImg(motifs.tiaoOne) ?? getImg(motifs.tiaoSticks?.[0]) ?? getImg(motifs.tiaoStick);
        if (mascotImg) {
          drawImageContain(ctx, mascotImg, W / 2, H / 2 + 16, 360, 440);
        } else {
          drawFallbackBamboo(ctx, W / 2, H / 2 + 10, 88, 340, palette.tiaoColors[0]);
        }
        return;
      }
      const layout = TIAO_LAYOUTS[rank] ?? [];
      for (const [cx, cy, w, h, colIdx, ang] of layout) {
        const stickImg = getImg(motifs.tiaoSticks?.[colIdx]) ?? getImg(motifs.tiaoStick);
        if (stickImg) {
          drawImageContain(ctx, stickImg, cx, cy, w * 1.4, h * 1.05, ang ?? 0);
        } else {
          drawFallbackBamboo(ctx, cx, cy, w, h, palette.tiaoColors[colIdx], ang ?? 0);
        }
      }
      return;
    }

    if (isWindTile(kind)) {
      const windImg = getImg(motifs.windAccent);
      if (windImg) {
        ctx.save();
        ctx.globalAlpha = 0.22;
        drawImageContain(ctx, windImg, W / 2, H / 2 + 10, 320, 320);
        ctx.restore();
      }
      const ch = WIND_CHAR[kind - 27] ?? '東';
      drawEngravedText(
        ctx,
        ch,
        W / 2,
        H / 2 + 12,
        '900 314px "KaiTi", "STKaiti", "Songti SC", "SimSun", serif',
        palette.windColor,
        false
      );
      return;
    }

    if (isDragonTile(kind)) {
      if (kind === DRAGON_RED) {
        const img = getImg(motifs.redDragon);
        if (img) {
          drawImageContain(ctx, img, W / 2, H / 2 + 10, 380, 490);
        } else {
          drawEngravedText(
            ctx,
            '中',
            W / 2,
            H / 2 + 12,
            '900 330px "KaiTi", "STKaiti", "Songti SC", serif',
            palette.redDragonColor,
            false
          );
        }
      } else if (kind === DRAGON_GREEN) {
        const img = getImg(motifs.greenDragon);
        if (img) {
          drawImageContain(ctx, img, W / 2, H / 2 + 10, 380, 490);
        } else {
          drawEngravedText(
            ctx,
            '發',
            W / 2,
            H / 2 + 12,
            '900 306px "KaiTi", "STKaiti", "Songti SC", serif',
            palette.greenDragonColor,
            false
          );
        }
      } else if (kind === DRAGON_WHITE) {
        const img = getImg(motifs.whiteDragon);
        if (img) {
          drawImageContain(ctx, img, W / 2, H / 2 + 10, 380, 500);
        } else {
          ctx.save();
          roundedRectPath(ctx, 86, 100, W - 172, H - 200, 26);
          ctx.strokeStyle = palette.whiteDragonColor;
          ctx.lineWidth = 18;
          ctx.stroke();
          roundedRectPath(ctx, 114, 128, W - 228, H - 256, 14);
          ctx.lineWidth = 7;
          ctx.stroke();
          ctx.restore();
        }
      }
      return;
    }

    if (isFlowerTile(kind)) {
      const fi = Math.max(0, Math.min(7, kind - FLOWER_START));
      if (surface.showCornerRank) {
        drawCornerRank(ctx, FLOWER_SUBS[fi], palette.flowerAccent, false);
      }
      const flImg = getImg(motifs.flowerAccent);
      if (flImg) {
        ctx.save();
        ctx.globalAlpha = 0.38;
        drawImageContain(ctx, flImg, W / 2, H / 2 + 24, 380, 380);
        ctx.restore();
      }
      // Top-right seal badge ("花")
      ctx.save();
      roundedRectPath(ctx, W - 114, 38, 72, 72, 12);
      ctx.fillStyle = palette.flowerAccent;
      ctx.fill();
      ctx.font = '800 44px "KaiTi", "STKaiti", serif';
      ctx.fillStyle = '#fffdf7';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('花', W - 78, 76);
      ctx.restore();

      drawEngravedText(
        ctx,
        FLOWER_CHARS[fi],
        W / 2,
        H / 2 + 24,
        '900 250px "KaiTi", "STKaiti", "Songti SC", serif',
        palette.flowerAccent,
        false
      );
    }
  };

  /** Procedural engraving heightmap derived from artwork contrast against the base surface */
  const renderAutoBump = (ctx: CanvasRenderingContext2D, kind: TileKind): void => {
    drawThemedBase(ctx, true, surface.faceGradient, surface.borderColor);
    if (surface.bumpStrength <= 0.01) return;

    const cw = ctx.canvas.width;
    const ch = ctx.canvas.height;
    const scratch = document.createElement('canvas');
    scratch.width = cw;
    scratch.height = ch;
    const sctx = scratch.getContext('2d')!;
    sctx.imageSmoothingEnabled = true;
    sctx.imageSmoothingQuality = 'high';
    if (cw !== W || ch !== H) {
      sctx.scale(cw / W, ch / H);
    }
    renderColorFace(sctx, kind);

    const srcData = sctx.getImageData(0, 0, cw, ch);
    const dstData = ctx.getImageData(0, 0, cw, ch);
    const src = srcData.data;
    const dst = dstData.data;
    const [br, bg, bb] = baseRgb;
    const strength = surface.bumpStrength;

    for (let i = 0; i < src.length; i += 4) {
      const dr = Math.abs(src[i] - br);
      const dg = Math.abs(src[i + 1] - bg);
      const db = Math.abs(src[i + 2] - bb);
      const diff = (dr * 0.3 + dg * 0.59 + db * 0.11) / 255;
      if (diff > 0.08) {
        const carve = Math.min(145, Math.round(diff * 155 * strength));
        const val = Math.max(45, dst[i] - carve);
        dst[i] = val;
        dst[i + 1] = val;
        dst[i + 2] = val;
      }
    }
    ctx.putImageData(dstData, 0, 0);
  };

  return {
    renderFace(ctx, kind, bumpMode) {
      if (bumpMode) {
        renderAutoBump(ctx, kind);
      } else {
        renderColorFace(ctx, kind);
      }
    },
    renderBack(ctx) {
      const grad = ctx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, back.gradient[0]);
      grad.addColorStop(1, back.gradient[1]);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);

      const backImg = getImg(back.artwork);
      if (backImg) {
        ctx.save();
        roundedRectPath(ctx, 20, 20, W - 40, H - 40, 36);
        ctx.clip();
        drawImageContain(ctx, backImg, W / 2, H / 2, W - 44, H - 44);
        ctx.restore();
      } else {
        // Clean geometric frame & optional badge when no custom back SVG is provided
        ctx.save();
        roundedRectPath(ctx, 36, 36, W - 72, H - 72, 30);
        ctx.strokeStyle = back.borderColor;
        ctx.lineWidth = 10;
        ctx.stroke();

        roundedRectPath(ctx, 64, 64, W - 128, H - 128, 20);
        ctx.strokeStyle = 'rgba(255,255,255,0.35)';
        ctx.lineWidth = 4;
        ctx.stroke();

        const badge = back.badgeText || manifest.meta.shortName.slice(0, 2);
        if (badge) {
          ctx.font = '900 116px "KaiTi", "STKaiti", "PingFang SC", serif';
          ctx.fillStyle = 'rgba(255,255,255,0.9)';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(badge, W / 2, H / 2);
        }
        ctx.restore();
      }

      // Outer subtle border frame
      ctx.save();
      roundedRectPath(ctx, 22, 22, W - 44, H - 44, 36);
      ctx.strokeStyle = back.borderColor;
      ctx.lineWidth = 6;
      ctx.stroke();
      ctx.restore();
    },
  };
}

/** Generates a compact 4-tile composite preview strip (1-Tiao, 1-Tong, Red Dragon, Back) for Theme Library cards */
export function renderThemePreviewStrip(renderer: ThemedTileRenderer): string {
  const tileW = 72;
  const tileH = 96;
  const gap = 6;
  const pad = 4;
  const canvas = document.createElement('canvas');
  canvas.width = pad * 2 + tileW * 4 + gap * 3;
  canvas.height = pad * 2 + tileH;
  const ctx = canvas.getContext('2d')!;

  const scratch = document.createElement('canvas');
  scratch.width = W;
  scratch.height = H;
  const sctx = scratch.getContext('2d')!;

  const sampleKinds: Array<TileKind | 'back'> = [18, 9, 31, 'back'];
  sampleKinds.forEach((item, idx) => {
    sctx.clearRect(0, 0, W, H);
    if (item === 'back') renderer.renderBack(sctx);
    else renderer.renderFace(sctx, item, false);

    const x = pad + idx * (tileW + gap);
    const y = pad;
    ctx.save();
    roundedRectPath(ctx, x, y, tileW, tileH, 8);
    ctx.clip();
    ctx.drawImage(scratch, x, y, tileW, tileH);
    ctx.restore();

    ctx.save();
    roundedRectPath(ctx, x, y, tileW, tileH, 8);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  });

  // Prefer compact WebP if browser supports it, else PNG
  const webp = canvas.toDataURL('image/webp', 0.82);
  if (webp.startsWith('data:image/webp')) return webp;
  return canvas.toDataURL('image/png');
}
