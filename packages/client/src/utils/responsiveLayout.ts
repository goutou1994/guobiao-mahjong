import type { CameraPreset } from '../store/gameStore';

export const BASE_HAND_SCALE = 1.04;
export const BASE_HAND_Z = 6.95;
export const BASE_HAND_BASE_Y = 0.82;
export const TILE_WORLD_W = 0.74;
export const TILE_WORLD_H = 0.98;

export interface SeatBadgeMetrics {
  padX: number;
  padY: number;
  gap: number;
  radius: number;
  avatar: number;
  avatarRadius: number;
  windSize: number;
  windFont: number;
  nameFont: number;
  nameMaxW: number;
  scoreFont: number;
  subFont: number;
  timerSize: number;
  timerFont: number;
  iconSize: number;
  estimatedHeight: number;
}

export interface ResponsiveLayoutMetrics {
  width: number;
  height: number;
  aspect: number;
  /** True for standard PC / large tablet landscape viewports where desktop styling stays 100% intact */
  isDesktop: boolean;
  /** True for short landscape mobile viewports (e.g. 844x390, 667x375, 932x430) */
  isCompactLandscape: boolean;
  /** True for portrait phone viewports */
  isPortraitMobile: boolean;
  /** Continuous [0..1] interpolation factor (0 = compact phone, 1 = full desktop) */
  badgeT: number;
  seatBadge: SeatBadgeMetrics;
  /** Edge margin (px) for left/right/bottom HUD elements */
  edgeInsetPx: number;
  /** Top offset (px) for top opponent seat badge & live-analysis toggle */
  topBadgeTopPx: number;
  /** Top percentage (0..100) for left/right opponent seat badges */
  sideBadgeTopPct: number;
  /** Bottom offset (px) for the self seat badge */
  selfBadgeBottomPx: number;
  /** Bottom offset (px) for the turn hint / quick-discard bar */
  turnHintBottomPx: number;
  /** Top offset (px) for the auto-play banner */
  autoPlayTopPx: number;
  /** Top offset (px) for toast notifications */
  toastTopPx: number;
  /** Local 3D hand scale (desktop = 1.04 exact) */
  handScale: number;
  /** Local 3D hand Z coordinate (desktop = 6.95 exact) */
  handZ: number;
  /** Local 3D hand base Y coordinate (desktop = 0.82 exact) */
  handBaseY: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Computes real-time viewport-ratio-driven layout metrics shared by the 2D HUD and 3D Three.js scene.
 *
 * Design guarantees:
 * - On PC desktop (`width >= 1024 && height >= 620`), every single metric matches the original desktop
 *   constants (`badgeT = 1`, `handScale = 1.04`, `handZ = 6.95`, `handBaseY = 0.82`, 48px avatar, etc.).
 * - On mobile landscape (short height, wide aspect like 19.5:9 / 20:9 / 16:9), player nameplates shrink
 *   smoothly with viewport height/aspect while local 3D hand tiles scale up proportionally so all 14 tiles
 *   fill ~70-84% of the screen width with comfortable tap targets and zero nameplate overlap.
 * - On mobile portrait (narrow width), nameplates stay compact and hand tiles maximize screen width cleanly.
 */
export function computeResponsiveLayout(
  rawWidth: number,
  rawHeight: number,
  cameraPreset: CameraPreset = 'standard'
): ResponsiveLayoutMetrics {
  const width = Math.max(1, rawWidth);
  const height = Math.max(1, rawHeight);
  const aspect = width / height;

  const isDesktop = width >= 1024 && height >= 620;
  const isCompactLandscape = !isDesktop && aspect >= 1.25 && height < 580;
  const isPortraitMobile = !isDesktop && aspect < 1.1;

  // Continuous scale factor: 1.0 on desktop, smoothly down to 0.0 on compact phones
  // driven by whichever dimension (height in landscape, width in portrait) is tighter.
  const heightT = clamp((height - 340) / (620 - 340), 0, 1);
  const widthT = clamp((width - 360) / (1024 - 360), 0, 1);
  const badgeT = isDesktop ? 1 : Math.min(heightT, widthT);
  const mobileT = 1 - badgeT;

  const avatar = Math.round(lerp(24, 48, badgeT));
  const padX = Math.round(lerp(5, 12, badgeT));
  const padY = Math.round(lerp(3, 8, badgeT));

  const seatBadge: SeatBadgeMetrics = {
    padX,
    padY,
    gap: Math.round(lerp(4, 10, badgeT)),
    radius: Math.round(lerp(9, 16, badgeT)),
    avatar,
    avatarRadius: Math.round(lerp(6, 12, badgeT)),
    windSize: Math.round(lerp(13, 20, badgeT)),
    windFont: Number(lerp(8, 10, badgeT).toFixed(1)),
    nameFont: Number(lerp(9.5, 12, badgeT).toFixed(1)),
    nameMaxW: Math.round(lerp(48, 86, badgeT)),
    scoreFont: Number(lerp(9, 11, badgeT).toFixed(1)),
    subFont: Number(lerp(8, 10, badgeT).toFixed(1)),
    timerSize: Math.round(lerp(19, 32, badgeT)),
    timerFont: Number(lerp(9.5, 12, badgeT).toFixed(1)),
    iconSize: Math.round(lerp(13, 20, badgeT)),
    estimatedHeight: avatar + padY * 2 + 2,
  };

  const edgeInsetPx = Math.round(lerp(6, 12, badgeT));
  const topBadgeTopPx = Math.round(lerp(36, 56, badgeT));
  const sideBadgeTopPct = isCompactLandscape ? Math.round(lerp(42, 48, badgeT)) : 50;
  const selfBadgeBottomPx = isCompactLandscape ? Math.round(lerp(4, 10, badgeT)) : edgeInsetPx;
  const turnHintBottomPx = isDesktop ? 16 : isCompactLandscape ? Math.round(lerp(4, 10, badgeT)) : 8;
  const autoPlayTopPx = isDesktop ? 112 : topBadgeTopPx + seatBadge.estimatedHeight + 6;
  const toastTopPx = isDesktop ? 64 : Math.max(40, topBadgeTopPx + 4);

  // Local 3D hand scale & placement:
  // Desktop stays bit-for-bit identical (1.04, 6.95, 0.82).
  // Overhead camera keeps standard tile geometry so top-down table alignment stays clean.
  let handScale = BASE_HAND_SCALE;
  let handZ = BASE_HAND_Z;
  let handBaseY = BASE_HAND_BASE_Y;

  if (!isDesktop && cameraPreset !== 'overhead') {
    if (aspect >= 1.35) {
      // Landscape mobile: wider aspect (20:9 / 19.5:9) has ample side margin to enlarge hand tiles
      const wideT = clamp((aspect - 1.35) / (2.25 - 1.35), 0, 1);
      const boost = lerp(0.14, 0.3, wideT) * mobileT;
      handScale = BASE_HAND_SCALE + boost;
      handZ = BASE_HAND_Z + boost * 0.8;
      handBaseY = BASE_HAND_BASE_Y + boost * 0.5;
    } else if (aspect < 1.15) {
      // Portrait mobile: modestly bolster hand scale while keeping comfortable horizontal fit
      const portT = clamp((1.15 - aspect) / 0.65, 0, 1);
      const boost = 0.08 * portT * mobileT;
      handScale = BASE_HAND_SCALE + boost;
      handZ = BASE_HAND_Z + boost * 0.45;
      handBaseY = BASE_HAND_BASE_Y + boost * 0.35;
    } else {
      // Near-square compact viewports (e.g. split-screen / foldables)
      const boost = 0.1 * mobileT;
      handScale = BASE_HAND_SCALE + boost;
      handZ = BASE_HAND_Z + boost * 0.6;
      handBaseY = BASE_HAND_BASE_Y + boost * 0.4;
    }
  }

  return {
    width,
    height,
    aspect,
    isDesktop,
    isCompactLandscape,
    isPortraitMobile,
    badgeT,
    seatBadge,
    edgeInsetPx,
    topBadgeTopPx,
    sideBadgeTopPct,
    selfBadgeBottomPx,
    turnHintBottomPx,
    autoPlayTopPx,
    toastTopPx,
    handScale,
    handZ,
    handBaseY,
  };
}

/** Half-width (world units) of a full 14-tile local hand including drawn gap at a given handScale */
export function computeFullHandHalfSpan(handScale: number): number {
  const spacing = TILE_WORLD_W * handScale * 1.03;
  const halfTileW = (TILE_WORLD_W * handScale) / 2;
  const drawnGap = 0.34;
  return (13 * spacing + drawnGap) / 2 + halfTileW;
}
