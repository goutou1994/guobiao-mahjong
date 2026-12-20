import * as THREE from 'three';
import type { TableTheme } from '../store/gameStore';

interface FeltPalette {
  center: string;
  mid: string;
  edge: string;
  gold: string;
}

const FELT_PALETTES: Record<TableTheme, FeltPalette> = {
  emerald: {
    center: '#156950',
    mid: '#0c4735',
    edge: '#06261c',
    gold: 'rgba(205, 168, 88, 0.26)',
  },
  jade: {
    center: '#175e74',
    mid: '#0e4254',
    edge: '#07222d',
    gold: 'rgba(176, 214, 232, 0.24)',
  },
  indigo: {
    center: '#24366b',
    mid: '#162349',
    edge: '#0a1126',
    gold: 'rgba(202, 174, 110, 0.24)',
  },
};

const feltCache = new Map<TableTheme, THREE.CanvasTexture>();
let feltNormalCache: THREE.CanvasTexture | null = null;
let feltRoughnessCache: THREE.CanvasTexture | null = null;
let woodDiffuseCache: THREE.CanvasTexture | null = null;
let woodNormalCache: THREE.CanvasTexture | null = null;
let woodRoughnessCache: THREE.CanvasTexture | null = null;
let metalNormalCache: THREE.CanvasTexture | null = null;
let ivoryMicroNormalCache: THREE.CanvasTexture | null = null;
let contactShadowCache: THREE.CanvasTexture | null = null;
const diceFaceCache = new Map<number, THREE.CanvasTexture>();
const parlorFloorCache = new Map<TableTheme, THREE.CanvasTexture>();
let parlorFloorNormalCache: THREE.CanvasTexture | null = null;
const inkScreenCache = new Map<TableTheme, THREE.CanvasTexture>();
let lanternPaperCache: THREE.CanvasTexture | null = null;
let lanternFloorGlowCache: THREE.CanvasTexture | null = null;

/**
 * Converts a grayscale heightmap canvas (white = high, black = recessed)
 * into a genuine RGB Tangent-Space Normal Map using a 3x3 Sobel operator.
 */
export function heightCanvasToNormalTexture(
  heightCanvas: HTMLCanvasElement,
  strength = 2.0,
  wrapRepeat?: [number, number]
): THREE.CanvasTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const srcCtx = heightCanvas.getContext('2d')!;
  const src = srcCtx.getImageData(0, 0, w, h).data;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const outCtx = outCanvas.getContext('2d')!;
  const outImg = outCtx.createImageData(w, h);
  const dst = outImg.data;

  const scale = strength / 255;
  const wrap = Boolean(wrapRepeat);
  const wMinus1 = w - 1;
  const hMinus1 = h - 1;

  for (let y = 0; y < h; y++) {
    const ym1 = y > 0 ? y - 1 : wrap ? hMinus1 : 0;
    const yp1 = y < hMinus1 ? y + 1 : wrap ? 0 : hMinus1;
    const rowTop = ym1 * w;
    const rowMid = y * w;
    const rowBot = yp1 * w;

    for (let x = 0; x < w; x++) {
      const xm1 = x > 0 ? x - 1 : wrap ? wMinus1 : 0;
      const xp1 = x < wMinus1 ? x + 1 : wrap ? 0 : wMinus1;

      const tl = src[(rowTop + xm1) * 4];
      const t = src[(rowTop + x) * 4];
      const tr = src[(rowTop + xp1) * 4];
      const l = src[(rowMid + xm1) * 4];
      const r = src[(rowMid + xp1) * 4];
      const bl = src[(rowBot + xm1) * 4];
      const b = src[(rowBot + x) * 4];
      const br = src[(rowBot + xp1) * 4];

      // Sobel gradients
      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * scale;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * scale;

      const nx = -dx;
      const ny = dy; // flip Y for OpenGL/Three.js tangent space (+Y = up)
      const invLen = 1 / Math.sqrt(nx * nx + ny * ny + 1.0);

      const idx = (rowMid + x) * 4;
      dst[idx] = (nx * invLen * 127.5 + 127.5) | 0;
      dst[idx + 1] = (ny * invLen * 127.5 + 127.5) | 0;
      dst[idx + 2] = (invLen * 127.5 + 127.5) | 0;
      dst[idx + 3] = 255;
    }
  }

  outCtx.putImageData(outImg, 0, 0);

  const tex = new THREE.CanvasTexture(outCanvas);
  // Normal maps MUST remain in linear data space (NoColorSpace)
  tex.colorSpace = THREE.NoColorSpace;
  if (wrapRepeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(wrapRepeat[0], wrapRepeat[1]);
  }
  tex.anisotropy = 16;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export function getFeltTexture(theme: TableTheme): THREE.CanvasTexture {
  const existing = feltCache.get(theme);
  if (existing) return existing;

  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const p = FELT_PALETTES[theme];

  const rad = ctx.createRadialGradient(size / 2, size / 2, 50, size / 2, size / 2, size * 0.66);
  rad.addColorStop(0, p.center);
  rad.addColorStop(0.55, p.mid);
  rad.addColorStop(1, p.edge);
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, size, size);

  // Woven wool-felt micro-grain
  const img = ctx.getImageData(0, 0, size, size);
  const data = img.data;
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const twill = ((x + y * 2) % 4 === 0 ? 4 : -2) + (rand() - 0.5) * 16;
      data[idx] = Math.max(0, Math.min(255, data[idx] + twill));
      data[idx + 1] = Math.max(0, Math.min(255, data[idx + 1] + twill));
      data[idx + 2] = Math.max(0, Math.min(255, data[idx + 2] + twill));
    }
  }
  ctx.putImageData(img, 0, 0);

  // Ornamental silk table markings
  ctx.save();
  ctx.strokeStyle = p.gold;
  ctx.lineWidth = 3;
  ctx.strokeRect(48, 48, size - 96, size - 96);
  ctx.lineWidth = 1.5;
  ctx.strokeRect(62, 62, size - 124, size - 124);

  const cornerLen = 58;
  const drawCorner = (x: number, y: number, sx: number, sy: number) => {
    ctx.beginPath();
    ctx.moveTo(x, y + sy * cornerLen);
    ctx.lineTo(x + sx * 18, y + sy * cornerLen);
    ctx.lineTo(x + sx * 18, y + sy * 18);
    ctx.lineTo(x + sx * cornerLen, y + sy * 18);
    ctx.lineTo(x + sx * cornerLen, y);
    ctx.stroke();
  };
  ctx.lineWidth = 2.5;
  drawCorner(48, 48, 1, 1);
  drawCorner(size - 48, 48, -1, 1);
  drawCorner(48, size - 48, 1, -1);
  drawCorner(size - 48, size - 48, -1, -1);

  ctx.lineWidth = 2;
  ctx.strokeRect(size * 0.255, size * 0.255, size * 0.49, size * 0.49);
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, 168, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, 182, 0, Math.PI * 2);
  ctx.setLineDash([8, 8]);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // Recessed inner-rail & center compass bezel ambient occlusion baked into felt
  ctx.save();
  const edgeW = 68;
  const topAO = ctx.createLinearGradient(0, 0, 0, edgeW);
  topAO.addColorStop(0, 'rgba(2, 6, 8, 0.56)');
  topAO.addColorStop(0.35, 'rgba(2, 6, 8, 0.24)');
  topAO.addColorStop(1, 'rgba(2, 6, 8, 0)');
  ctx.fillStyle = topAO;
  ctx.fillRect(0, 0, size, edgeW);

  const botAO = ctx.createLinearGradient(0, size, 0, size - edgeW);
  botAO.addColorStop(0, 'rgba(2, 6, 8, 0.56)');
  botAO.addColorStop(0.35, 'rgba(2, 6, 8, 0.24)');
  botAO.addColorStop(1, 'rgba(2, 6, 8, 0)');
  ctx.fillStyle = botAO;
  ctx.fillRect(0, size - edgeW, size, edgeW);

  const leftAO = ctx.createLinearGradient(0, 0, edgeW, 0);
  leftAO.addColorStop(0, 'rgba(2, 6, 8, 0.56)');
  leftAO.addColorStop(0.35, 'rgba(2, 6, 8, 0.24)');
  leftAO.addColorStop(1, 'rgba(2, 6, 8, 0)');
  ctx.fillStyle = leftAO;
  ctx.fillRect(0, 0, edgeW, size);

  const rightAO = ctx.createLinearGradient(size, 0, size - edgeW, 0);
  rightAO.addColorStop(0, 'rgba(2, 6, 8, 0.56)');
  rightAO.addColorStop(0.35, 'rgba(2, 6, 8, 0.24)');
  rightAO.addColorStop(1, 'rgba(2, 6, 8, 0)');
  ctx.fillStyle = rightAO;
  ctx.fillRect(size - edgeW, 0, edgeW, size);

  // Soft contact occlusion around the recessed center compass bezel (2.96 / 16 * 1024 ≈ 190px)
  const bezelPx = 190;
  const bezelStart = (size - bezelPx) / 2;
  ctx.shadowColor = 'rgba(2, 6, 8, 0.62)';
  ctx.shadowBlur = 26;
  ctx.fillStyle = 'rgba(2, 6, 8, 0.45)';
  ctx.fillRect(bezelStart + 4, bezelStart + 4, bezelPx - 8, bezelPx - 8);
  ctx.shadowBlur = 0;
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  tex.needsUpdate = true;
  feltCache.set(theme, tex);
  return tex;
}

/** Real woven wool-felt tangent-space normal map + matte roughness map */
export function getFeltPBRMaps(): {
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  if (feltNormalCache && feltRoughnessCache) {
    return { normalMap: feltNormalCache, roughnessMap: feltRoughnessCache };
  }

  const size = 256;
  const hCanvas = document.createElement('canvas');
  hCanvas.width = size;
  hCanvas.height = size;
  const hctx = hCanvas.getContext('2d')!;
  const img = hctx.createImageData(size, size);
  const data = img.data;

  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rctx = rCanvas.getContext('2d')!;
  const rImg = rctx.createImageData(size, size);
  const rData = rImg.data;

  let seed = 4242;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      // Diagonal wool weave pattern + soft felt fibers
      const warp = Math.sin((x + y) * 1.15) * 28;
      const weft = Math.cos((x - y * 0.5) * 0.9) * 18;
      const fuzz = (rand() - 0.5) * 76;
      const v = Math.max(0, Math.min(255, Math.round(128 + warp + weft + fuzz)));
      data[idx] = v;
      data[idx + 1] = v;
      data[idx + 2] = v;
      data[idx + 3] = 255;

      // High matte roughness (225..252) so felt looks velvety, never shiny
      const rv = Math.max(222, Math.min(254, Math.round(238 + (rand() - 0.5) * 26)));
      rData[idx] = rv;
      rData[idx + 1] = rv;
      rData[idx + 2] = rv;
      rData[idx + 3] = 255;
    }
  }
  hctx.putImageData(img, 0, 0);
  rctx.putImageData(rImg, 0, 0);

  feltNormalCache = heightCanvasToNormalTexture(hCanvas, 2.2, [12, 12]);
  feltRoughnessCache = new THREE.CanvasTexture(rCanvas);
  feltRoughnessCache.wrapS = THREE.RepeatWrapping;
  feltRoughnessCache.wrapT = THREE.RepeatWrapping;
  feltRoughnessCache.repeat.set(12, 12);
  feltRoughnessCache.needsUpdate = true;

  return { normalMap: feltNormalCache, roughnessMap: feltRoughnessCache };
}

/** Rosewood/Mahogany diffuse + genuine Sobel wood-grain normal map + satin roughness map */
export function getWoodTextures(): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  if (woodDiffuseCache && woodNormalCache && woodRoughnessCache) {
    return {
      map: woodDiffuseCache,
      normalMap: woodNormalCache,
      roughnessMap: woodRoughnessCache,
    };
  }

  const w = 512;
  const h = 512;
  const diffCanvas = document.createElement('canvas');
  diffCanvas.width = w;
  diffCanvas.height = h;
  const dctx = diffCanvas.getContext('2d')!;

  const heightCanvas = document.createElement('canvas');
  heightCanvas.width = w;
  heightCanvas.height = h;
  const hctx = heightCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = w;
  roughCanvas.height = h;
  const rctx = roughCanvas.getContext('2d')!;

  dctx.fillStyle = '#3a1f14';
  dctx.fillRect(0, 0, w, h);
  hctx.fillStyle = '#888888';
  hctx.fillRect(0, 0, w, h);
  rctx.fillStyle = '#a0a0a0'; // base satin ~0.62 roughness
  rctx.fillRect(0, 0, w, h);

  // Flowing organic wood fibers & pores
  for (let i = 0; i < 220; i++) {
    const yBase = (i / 220) * h;
    const amp = 4 + (i % 7) * 2.4;
    const freq = 0.012 + (i % 5) * 0.004;
    const phase = i * 1.37;

    const isPore = i % 3 === 0;
    const shade = isPore ? '#211009' : i % 3 === 1 ? '#542d1c' : '#452416';
    dctx.strokeStyle = shade;
    dctx.globalAlpha = 0.38 + (i % 4) * 0.12;
    dctx.lineWidth = 1.5 + (i % 4);

    // Pores are recessed in heightmap and rougher in roughnessMap
    hctx.strokeStyle = isPore ? '#4a4a4a' : '#b2b2b2';
    hctx.globalAlpha = 0.5;
    hctx.lineWidth = isPore ? 2.2 : 1.6;

    rctx.strokeStyle = isPore ? '#dcdcdc' : '#8e8e8e';
    rctx.globalAlpha = 0.45;
    rctx.lineWidth = 2;

    dctx.beginPath();
    hctx.beginPath();
    rctx.beginPath();
    for (let x = 0; x <= w; x += 12) {
      const y = yBase + Math.sin(x * freq + phase) * amp;
      if (x === 0) {
        dctx.moveTo(x, y);
        hctx.moveTo(x, y);
        rctx.moveTo(x, y);
      } else {
        dctx.lineTo(x, y);
        hctx.lineTo(x, y);
        rctx.lineTo(x, y);
      }
    }
    dctx.stroke();
    hctx.stroke();
    rctx.stroke();
  }

  const map = new THREE.CanvasTexture(diffCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(3, 1);
  map.anisotropy = 8;

  const normalMap = heightCanvasToNormalTexture(heightCanvas, 2.6, [3, 1]);

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(3, 1);

  woodDiffuseCache = map;
  woodNormalCache = normalMap;
  woodRoughnessCache = roughnessMap;
  return { map, normalMap, roughnessMap };
}

/** Fine directional brushed-brass normal map so metal trim looks satin-brushed, not chrome */
export function getBrushedMetalNormalMap(): THREE.CanvasTexture {
  if (metalNormalCache) return metalNormalCache;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  let seed = 9001;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let y = 0; y < size; y++) {
    const shade = Math.round(108 + rand() * 40);
    ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
    ctx.fillRect(0, y, size, 1);
  }
  metalNormalCache = heightCanvasToNormalTexture(canvas, 1.4, [4, 2]);
  return metalNormalCache;
}

/** Ultra-subtle organic ivory/jade micro-grain normal map for tile bodies */
export function getIvoryMicroNormalMap(): THREE.CanvasTexture {
  if (ivoryMicroNormalCache) return ivoryMicroNormalCache;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;
  let seed = 777;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const grain = Math.round(128 + Math.sin(x * 0.25) * 8 + (rand() - 0.5) * 26);
      data[idx] = grain;
      data[idx + 1] = grain;
      data[idx + 2] = grain;
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  ivoryMicroNormalCache = heightCanvasToNormalTexture(canvas, 0.75, [2, 2]);
  return ivoryMicroNormalCache;
}

/**
 * Procedural soft rounded-rectangle contact ambient occlusion texture for tiles & dice.
 * Dark tight core right under the beveled footprint + velvety Gaussian-like penumbra skirt.
 */
export function getContactShadowTexture(): THREE.CanvasTexture {
  if (contactShadowCache) return contactShadowCache;

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;

  // Signed distance to a centered rounded rectangle in normalized [-1, 1] space
  // Core footprint spans roughly [-0.66, 0.66], leaving soft fade margin out to ±1.0
  const halfExtent = 0.62;
  const cornerRadius = 0.14;

  for (let y = 0; y < size; y++) {
    const ny = ((y + 0.5) / size) * 2 - 1;
    for (let x = 0; x < size; x++) {
      const nx = ((x + 0.5) / size) * 2 - 1;

      const qx = Math.abs(nx) - (halfExtent - cornerRadius);
      const qy = Math.abs(ny) - (halfExtent - cornerRadius);
      const outsideDist = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
      const insideDist = Math.min(Math.max(qx, qy), 0);
      const sdf = outsideDist + insideDist - cornerRadius; // <= 0 inside core, > 0 outside

      let alpha: number;
      if (sdf <= 0) {
        // Under the tile base: deep grounded occlusion
        alpha = 0.76;
      } else {
        // Two-stage physically inspired contact falloff:
        // 1) Crisp tight crease immediately adjacent to the lower bevel
        // 2) Soft ambient bounce skirt feathering smoothly to zero before quad edge
        const t = Math.min(1, sdf / (1 - halfExtent));
        const tightCrease = Math.exp(-t * 5.2) * 0.54;
        const softSkirt = Math.pow(1 - t, 2.35) * 0.22;
        alpha = tightCrease + softSkirt;
      }

      // Smooth fade to absolute zero near the outer border of the quad to prevent seams
      const borderFade = Math.min(
        1,
        Math.max(0, (1 - Math.max(Math.abs(nx), Math.abs(ny))) / 0.08)
      );
      alpha *= borderFade;

      const idx = (y * size + x) * 4;
      data[idx] = 3;
      data[idx + 1] = 7;
      data[idx + 2] = 10;
      data[idx + 3] = Math.round(Math.max(0, Math.min(1, alpha)) * 255);
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  contactShadowCache = tex;
  return tex;
}

/** Luxury brushed-obsidian & gold central compass dial */
export function createCompassCanvasTexture(
  windCharsByRelSeat: [string, string, string, string],
  activeRelSeat: number,
  wallRemaining: number
): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const bg = ctx.createRadialGradient(size / 2, size / 2, 20, size / 2, size / 2, size * 0.65);
  bg.addColorStop(0, '#1e293b');
  bg.addColorStop(0.65, '#0f172a');
  bg.addColorStop(1, '#020617');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = '#c8a247';
  ctx.lineWidth = 10;
  ctx.strokeRect(18, 18, size - 36, size - 36);
  ctx.strokeStyle = 'rgba(200, 162, 71, 0.4)';
  ctx.lineWidth = 3;
  ctx.strokeRect(34, 34, size - 68, size - 68);

  ctx.beginPath();
  ctx.arc(size / 2, size / 2, 102, 0, Math.PI * 2);
  ctx.fillStyle = '#090f1d';
  ctx.fill();
  ctx.strokeStyle = '#c8a247';
  ctx.lineWidth = 5;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 24px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('余牌', size / 2, size / 2 - 38);

  ctx.fillStyle = '#f5b83d';
  ctx.shadowColor = 'rgba(245, 184, 61, 0.5)';
  ctx.shadowBlur = 10;
  ctx.font = '900 78px "JetBrains Mono", "Consolas", monospace';
  ctx.fillText(String(wallRemaining), size / 2, size / 2 + 18);
  ctx.shadowBlur = 0;

  const positions: Array<[number, number, number]> = [
    [size / 2, size - 78, 0],
    [size - 78, size / 2, -Math.PI / 2],
    [size / 2, 78, Math.PI],
    [78, size / 2, Math.PI / 2],
  ];

  positions.forEach(([x, y, rot], idx) => {
    const isActive = idx === activeRelSeat;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);

    ctx.beginPath();
    ctx.roundRect(-48, -30, 96, 60, 14);
    ctx.fillStyle = isActive ? '#b45309' : '#1e293b';
    ctx.fill();
    ctx.strokeStyle = isActive ? '#fcd34d' : 'rgba(200, 162, 71, 0.5)';
    ctx.lineWidth = isActive ? 4 : 2;
    ctx.stroke();

    ctx.fillStyle = isActive ? '#fffbeb' : '#d6b66a';
    ctx.font = '900 38px "KaiTi", "STKaiti", serif';
    ctx.fillText(windCharsByRelSeat[idx], 0, 2);
    ctx.restore();
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/** Authentic bone-ivory Chinese mahjong dice face (red 1 & 4, dark navy 2,3,5,6) */
export function getDiceFaceTexture(pips: number): THREE.CanvasTexture {
  const existing = diceFaceCache.get(pips);
  if (existing) return existing;

  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(size * 0.4, size * 0.35, 10, size / 2, size / 2, size * 0.72);
  grad.addColorStop(0, '#f7f1e3');
  grad.addColorStop(1, '#dfd3bc');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(140, 120, 88, 0.38)';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, size - 8, size - 8);

  const isRed = pips === 1 || pips === 4;
  const color = isRed ? '#c81e1e' : '#0f172a';
  const r = pips === 1 ? 22 : 12;

  const layouts: Record<number, Array<[number, number]>> = {
    1: [[64, 64]],
    2: [
      [36, 36],
      [92, 92],
    ],
    3: [
      [34, 34],
      [64, 64],
      [94, 94],
    ],
    4: [
      [36, 36],
      [92, 36],
      [36, 92],
      [92, 92],
    ],
    5: [
      [34, 34],
      [94, 34],
      [64, 64],
      [34, 94],
      [94, 94],
    ],
    6: [
      [36, 30],
      [92, 30],
      [36, 64],
      [92, 64],
      [36, 98],
      [92, 98],
    ],
  };

  for (const [cx, cy] of layouts[pips] ?? []) {
    ctx.beginPath();
    ctx.arc(cx, cy + 1.5, r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  diceFaceCache.set(pips, tex);
  return tex;
}

interface ParlorPalette {
  woodBase: string;
  woodDark: string;
  woodLight: string;
  rugCenter: string;
  rugMid: string;
  rugEdge: string;
  rugTrim: string;
  screenSkyTop: string;
  screenSkyBot: string;
  mountainFar: string;
  mountainMid: string;
  mountainNear: string;
  sunGlow: string;
}

const PARLOR_PALETTES: Record<TableTheme, ParlorPalette> = {
  emerald: {
    woodBase: '#4c3525',
    woodDark: '#362418',
    woodLight: '#634632',
    rugCenter: '#33463b',
    rugMid: '#26372e',
    rugEdge: '#1c2a23',
    rugTrim: 'rgba(216, 184, 118, 0.34)',
    screenSkyTop: '#d7cdb8',
    screenSkyBot: '#e8dec8',
    mountainFar: 'rgba(92, 114, 102, 0.34)',
    mountainMid: 'rgba(62, 84, 74, 0.48)',
    mountainNear: 'rgba(42, 60, 52, 0.62)',
    sunGlow: 'rgba(244, 212, 146, 0.42)',
  },
  jade: {
    woodBase: '#44352c',
    woodDark: '#2f241d',
    woodLight: '#5a473b',
    rugCenter: '#2c434d',
    rugMid: '#21343d',
    rugEdge: '#18272e',
    rugTrim: 'rgba(186, 218, 232, 0.32)',
    screenSkyTop: '#cdd9dd',
    screenSkyBot: '#e2e9ea',
    mountainFar: 'rgba(84, 114, 126, 0.32)',
    mountainMid: 'rgba(56, 86, 98, 0.46)',
    mountainNear: 'rgba(38, 62, 74, 0.6)',
    sunGlow: 'rgba(220, 236, 240, 0.45)',
  },
  indigo: {
    woodBase: '#3c2e29',
    woodDark: '#291f1c',
    woodLight: '#524038',
    rugCenter: '#2c344f',
    rugMid: '#212840',
    rugEdge: '#171d31',
    rugTrim: 'rgba(214, 190, 134, 0.32)',
    screenSkyTop: '#c9cfe0',
    screenSkyBot: '#e2dfd5',
    mountainFar: 'rgba(86, 98, 130, 0.32)',
    mountainMid: 'rgba(58, 68, 98, 0.48)',
    mountainNear: 'rgba(40, 48, 74, 0.62)',
    sunGlow: 'rgba(242, 214, 152, 0.44)',
  },
};

/**
 * Warm Chinese tea-parlor hardwood plank floor with a centered woven silk-linen parlor rug
 * (keeps both sides of the widescreen viewport warm, refined, and low-contrast).
 */
export function getParlorFloorTexture(theme: TableTheme): THREE.CanvasTexture {
  const existing = parlorFloorCache.get(theme);
  if (existing) return existing;

  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const p = PARLOR_PALETTES[theme];

  // 1. Warm hardwood planks across full 56x56 parlor floor
  ctx.fillStyle = p.woodBase;
  ctx.fillRect(0, 0, size, size);

  let seed = 2026;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const plankH = 32;
  const rows = size / plankH;
  for (let r = 0; r < rows; r++) {
    const y = r * plankH;
    const offset = (r % 3) * 96 + Math.floor(rand() * 24);
    for (let x = -128; x < size + 128; x += 256) {
      const px = x + offset;
      const shade = rand();
      ctx.fillStyle = shade < 0.33 ? p.woodDark : shade > 0.66 ? p.woodLight : p.woodBase;
      ctx.globalAlpha = 0.28 + rand() * 0.22;
      ctx.fillRect(px, y, 254, plankH - 1);

      // Subtle wood grain fibers inside plank
      ctx.strokeStyle = p.woodDark;
      ctx.globalAlpha = 0.16;
      ctx.lineWidth = 1;
      for (let g = 0; g < 3; g++) {
        const gy = y + 6 + g * 9 + (rand() - 0.5) * 3;
        ctx.beginPath();
        ctx.moveTo(px + 2, gy);
        ctx.bezierCurveTo(px + 85, gy + 2, px + 170, gy - 2, px + 252, gy);
        ctx.stroke();
      }
      // End seam
      ctx.fillStyle = 'rgba(18, 10, 6, 0.38)';
      ctx.globalAlpha = 1;
      ctx.fillRect(px + 254, y, 2, plankH);
    }
    // Horizontal plank groove
    ctx.fillStyle = 'rgba(16, 10, 6, 0.42)';
    ctx.globalAlpha = 1;
    ctx.fillRect(0, y + plankH - 1, size, 1.5);
  }

  // 2. Centered woven parlor carpet (maps to ~26x26 world units around the 18.2x18.2 table)
  const rugMargin = Math.round(size * 0.255);
  const rugSpan = size - rugMargin * 2;
  ctx.save();
  // Soft floor drop shadow around rug perimeter
  ctx.shadowColor = 'rgba(8, 6, 5, 0.52)';
  ctx.shadowBlur = 22;
  const rugGrad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    rugSpan * 0.12,
    size / 2,
    size / 2,
    rugSpan * 0.72
  );
  rugGrad.addColorStop(0, p.rugCenter);
  rugGrad.addColorStop(0.65, p.rugMid);
  rugGrad.addColorStop(1, p.rugEdge);
  ctx.fillStyle = rugGrad;
  ctx.beginPath();
  ctx.roundRect(rugMargin, rugMargin, rugSpan, rugSpan, 14);
  ctx.fill();
  ctx.shadowBlur = 0;

  // Fine woven linen crosshatch on rug
  ctx.clip();
  ctx.strokeStyle = 'rgba(255, 248, 232, 0.035)';
  ctx.lineWidth = 1;
  for (let i = rugMargin; i < rugMargin + rugSpan; i += 6) {
    ctx.beginPath();
    ctx.moveTo(i, rugMargin);
    ctx.lineTo(i, rugMargin + rugSpan);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(rugMargin, i);
    ctx.lineTo(rugMargin + rugSpan, i);
    ctx.stroke();
  }

  // Subtle traditional double-line gold silk rug border & corner fretwork
  ctx.strokeStyle = p.rugTrim;
  ctx.lineWidth = 4;
  ctx.strokeRect(rugMargin + 14, rugMargin + 14, rugSpan - 28, rugSpan - 28);
  ctx.lineWidth = 1.8;
  ctx.strokeRect(rugMargin + 26, rugMargin + 26, rugSpan - 52, rugSpan - 52);

  // Corner key-fret ornaments on rug
  const cLen = 28;
  const drawRugCorner = (cx: number, cy: number, sx: number, sy: number) => {
    ctx.beginPath();
    ctx.moveTo(cx, cy + sy * cLen);
    ctx.lineTo(cx + sx * 12, cy + sy * cLen);
    ctx.lineTo(cx + sx * 12, cy + sy * 12);
    ctx.lineTo(cx + sx * cLen, cy + sy * 12);
    ctx.lineTo(cx + sx * cLen, cy);
    ctx.stroke();
  };
  ctx.lineWidth = 2.2;
  drawRugCorner(rugMargin + 14, rugMargin + 14, 1, 1);
  drawRugCorner(rugMargin + rugSpan - 14, rugMargin + 14, -1, 1);
  drawRugCorner(rugMargin + 14, rugMargin + rugSpan - 14, 1, -1);
  drawRugCorner(rugMargin + rugSpan - 14, rugMargin + rugSpan - 14, -1, -1);
  ctx.restore();

  // 3. Soft grounded table shadow baked into the center of the rug (18.2 / 56 * 1024 ≈ 333px)
  const tblPx = Math.round((18.2 / 56) * size);
  const tblStart = (size - tblPx) / 2;
  ctx.save();
  ctx.shadowColor = 'rgba(4, 6, 8, 0.72)';
  ctx.shadowBlur = 46;
  ctx.fillStyle = 'rgba(6, 8, 10, 0.56)';
  ctx.fillRect(tblStart + 8, tblStart + 8, tblPx - 16, tblPx - 16);
  ctx.restore();

  // 4. Gentle radial vignette toward far room edges so lighting feels intimate & cozy
  const vig = ctx.createRadialGradient(size / 2, size / 2, size * 0.22, size / 2, size / 2, size * 0.56);
  vig.addColorStop(0, 'rgba(255, 240, 210, 0.06)');
  vig.addColorStop(0.6, 'rgba(0, 0, 0, 0)');
  vig.addColorStop(1, 'rgba(8, 10, 14, 0.58)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  tex.needsUpdate = true;
  parlorFloorCache.set(theme, tex);
  return tex;
}

/** Subtle wood-plank & weave normal map for the tea-parlor floor */
export function getParlorFloorNormalMap(): THREE.CanvasTexture {
  if (parlorFloorNormalCache) return parlorFloorNormalCache;
  const size = 256;
  const hCanvas = document.createElement('canvas');
  hCanvas.width = size;
  hCanvas.height = size;
  const ctx = hCanvas.getContext('2d')!;
  ctx.fillStyle = '#828282';
  ctx.fillRect(0, 0, size, size);

  const plankH = 32;
  for (let y = 0; y < size; y += plankH) {
    ctx.fillStyle = '#404040';
    ctx.fillRect(0, y + plankH - 2, size, 2);
    ctx.fillStyle = '#989898';
    ctx.fillRect(0, y, size, 1);
  }
  parlorFloorNormalCache = heightCanvasToNormalTexture(hCanvas, 1.3, [4, 4]);
  return parlorFloorNormalCache;
}

/**
 * Serene low-contrast Chinese ink-wash mountain rice-paper screen texture (宣纸水墨远山屏风).
 * Deliberately airy & muted so it frames the room peacefully without competing with the mahjong tiles.
 */
export function getInkScreenTexture(theme: TableTheme): THREE.CanvasTexture {
  const existing = inkScreenCache.get(theme);
  if (existing) return existing;

  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const p = PARLOR_PALETTES[theme];

  // Warm handmade Xuan rice-paper gradient
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, p.screenSkyTop);
  sky.addColorStop(0.68, p.screenSkyBot);
  sky.addColorStop(1, p.screenSkyTop);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Subtle paper fibers
  let seed = 8848;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  ctx.strokeStyle = 'rgba(120, 102, 74, 0.05)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 240; i++) {
    const x = rand() * w;
    const y = rand() * h;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rand() - 0.5) * 44, y + (rand() - 0.5) * 14);
    ctx.stroke();
  }

  // Soft golden moon / mist sun halo
  const sun = ctx.createRadialGradient(w * 0.68, h * 0.3, 10, w * 0.68, h * 0.3, 150);
  sun.addColorStop(0, p.sunGlow);
  sun.addColorStop(0.55, 'rgba(246, 226, 178, 0.14)');
  sun.addColorStop(1, 'rgba(246, 226, 178, 0)');
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, w, h);

  // Three layered ink-wash mountain silhouettes with misty bases
  const drawMountainLayer = (
    baseY: number,
    amp1: number,
    amp2: number,
    freq1: number,
    phase: number,
    fillStyle: string
  ) => {
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w; x += 8) {
      const nx = x / w;
      const ridge =
        Math.sin(nx * Math.PI * freq1 + phase) * amp1 +
        Math.sin(nx * Math.PI * (freq1 * 2.15) + phase * 1.7) * amp2 +
        Math.cos(nx * Math.PI * 1.1 - 0.6) * (amp1 * 0.45);
      ctx.lineTo(x, baseY - Math.max(0, ridge + amp1 * 0.65));
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fillStyle = fillStyle;
    ctx.fill();
  };

  drawMountainLayer(h * 0.72, 78, 28, 2.3, 0.4, p.mountainFar);
  drawMountainLayer(h * 0.82, 66, 22, 2.9, 2.1, p.mountainMid);

  // Soft misty cloud band between mid and near hills
  const mist = ctx.createLinearGradient(0, h * 0.56, 0, h * 0.88);
  mist.addColorStop(0, 'rgba(240, 234, 218, 0)');
  mist.addColorStop(0.5, 'rgba(240, 234, 218, 0.34)');
  mist.addColorStop(1, 'rgba(240, 234, 218, 0)');
  ctx.fillStyle = mist;
  ctx.fillRect(0, h * 0.56, w, h * 0.32);

  drawMountainLayer(h * 0.94, 48, 18, 3.4, 3.8, p.mountainNear);

  // Delicate ink bamboo fronds on far left & far right edges of the screen
  ctx.save();
  ctx.strokeStyle = p.mountainNear;
  ctx.fillStyle = p.mountainNear;
  const drawInkBamboo = (bx: number, lean: number) => {
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(bx, h);
    ctx.quadraticCurveTo(bx + lean * 18, h * 0.6, bx + lean * 36, h * 0.22);
    ctx.stroke();
    for (let k = 0; k < 5; k++) {
      const ly = h * (0.3 + k * 0.11);
      const lx = bx + lean * (30 - k * 4);
      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(lean * (0.45 + (k % 2) * 0.35));
      ctx.beginPath();
      ctx.ellipse(lean * 18, 0, 20, 3.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  };
  drawInkBamboo(56, 1);
  drawInkBamboo(92, 0.7);
  drawInkBamboo(w - 58, -1);
  drawInkBamboo(w - 96, -0.7);
  ctx.restore();

  // Subtle vertical shoji wood-mullion grid lines
  ctx.strokeStyle = 'rgba(72, 46, 28, 0.28)';
  ctx.lineWidth = 3;
  for (let i = 1; i < 8; i++) {
    const gx = (w / 8) * i;
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, h);
    ctx.stroke();
  }
  for (let j = 1; j < 4; j++) {
    const gy = (h / 4) * j;
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(w, gy);
    ctx.stroke();
  }

  // Gentle top & bottom darkening so screen integrates smoothly into room lighting
  const edgeShade = ctx.createLinearGradient(0, 0, 0, h);
  edgeShade.addColorStop(0, 'rgba(20, 16, 12, 0.28)');
  edgeShade.addColorStop(0.2, 'rgba(20, 16, 12, 0)');
  edgeShade.addColorStop(0.8, 'rgba(20, 16, 12, 0)');
  edgeShade.addColorStop(1, 'rgba(20, 16, 12, 0.38)');
  ctx.fillStyle = edgeShade;
  ctx.fillRect(0, 0, w, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  inkScreenCache.set(theme, tex);
  return tex;
}

/** Warm textured rice-paper glow texture for parlor floor lanterns */
export function getLanternPaperTexture(): THREE.CanvasTexture {
  if (lanternPaperCache) return lanternPaperCache;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const g = ctx.createLinearGradient(0, 0, 0, size);
  g.addColorStop(0, '#c89b56');
  g.addColorStop(0.28, '#f7dfaa');
  g.addColorStop(0.52, '#fff0c8');
  g.addColorStop(0.78, '#ecc580');
  g.addColorStop(1, '#b88642');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  // Delicate horizontal bamboo ribs inside paper shade
  ctx.strokeStyle = 'rgba(130, 82, 34, 0.24)';
  ctx.lineWidth = 2;
  for (let y = 32; y < size; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  lanternPaperCache = tex;
  return tex;
}

/** Soft warm amber radial floor glow decal replacing expensive dynamic PointLights */
export function getLanternFloorGlowTexture(): THREE.CanvasTexture {
  if (lanternFloorGlowCache) return lanternFloorGlowCache;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const rad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  rad.addColorStop(0, 'rgba(255, 214, 140, 0.72)');
  rad.addColorStop(0.32, 'rgba(255, 196, 112, 0.34)');
  rad.addColorStop(0.68, 'rgba(255, 176, 86, 0.1)');
  rad.addColorStop(1, 'rgba(255, 165, 70, 0)');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  lanternFloorGlowCache = tex;
  return tex;
}
