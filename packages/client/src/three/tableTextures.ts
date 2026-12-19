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

  const sample = (x: number, y: number): number => {
    const cx = wrapRepeat ? ((x % w) + w) % w : Math.max(0, Math.min(w - 1, x));
    const cy = wrapRepeat ? ((y % h) + h) % h : Math.max(0, Math.min(h - 1, y));
    return src[(cy * w + cx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      // Sobel gradients
      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;

      let nx = -dx;
      let ny = dy; // flip Y for OpenGL/Three.js tangent space (+Y = up)
      let nz = 1.0;
      const invLen = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const idx = (y * w + x) * 4;
      dst[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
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
  tex.anisotropy = 8;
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
  tex.anisotropy = 8;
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
