import { describe, expect, it } from 'vitest';
import {
  BASE_HAND_BASE_Y,
  BASE_HAND_SCALE,
  BASE_HAND_Z,
  computeFullHandHalfSpan,
  computeResponsiveLayout,
} from '../responsiveLayout';

describe('computeResponsiveLayout', () => {
  it('keeps PC desktop viewports bit-for-bit identical to original desktop layout', () => {
    const pcSizes: Array<[number, number]> = [
      [1920, 1080],
      [1440, 900],
      [1280, 720],
      [1024, 640],
      [1024, 768],
    ];

    for (const [w, h] of pcSizes) {
      const m = computeResponsiveLayout(w, h, 'standard');
      expect(m.isDesktop).toBe(true);
      expect(m.isCompactLandscape).toBe(false);
      expect(m.isPortraitMobile).toBe(false);
      expect(m.badgeT).toBe(1);
      expect(m.seatBadge.avatar).toBe(48);
      expect(m.seatBadge.padX).toBe(12);
      expect(m.seatBadge.padY).toBe(8);
      expect(m.seatBadge.estimatedHeight).toBe(66);
      expect(m.edgeInsetPx).toBe(12);
      expect(m.topBadgeTopPx).toBe(56);
      expect(m.sideBadgeTopPct).toBe(50);
      expect(m.turnHintBottomPx).toBe(16);
      expect(m.handScale).toBe(BASE_HAND_SCALE);
      expect(m.handZ).toBe(BASE_HAND_Z);
      expect(m.handBaseY).toBe(BASE_HAND_BASE_Y);
    }
  });

  it('shrinks nameplates and enlarges local hand tiles on mobile landscape viewports', () => {
    const mobileLandscapes: Array<[number, number]> = [
      [932, 430], // iPhone 15 Pro Max
      [844, 390], // iPhone 14
      [800, 360], // Android 20:9
      [667, 375], // iPhone SE
    ];

    for (const [w, h] of mobileLandscapes) {
      const m = computeResponsiveLayout(w, h, 'standard');
      expect(m.isDesktop).toBe(false);
      expect(m.isCompactLandscape).toBe(true);
      expect(m.seatBadge.estimatedHeight).toBeLessThanOrEqual(45);
      expect(m.seatBadge.avatar).toBeLessThanOrEqual(32);
      expect(m.topBadgeTopPx).toBeLessThanOrEqual(43);
      expect(m.handScale).toBeGreaterThanOrEqual(1.2);
      expect(m.handZ).toBeGreaterThan(BASE_HAND_Z);
      expect(m.handBaseY).toBeGreaterThan(BASE_HAND_BASE_Y);
    }

    // Wider & shorter landscape phone gets an even larger hand scale boost than taller landscape phone
    const tallLandscape = computeResponsiveLayout(932, 430, 'standard');
    const shortLandscape = computeResponsiveLayout(800, 360, 'standard');
    expect(shortLandscape.handScale).toBeGreaterThan(tallLandscape.handScale);
    expect(shortLandscape.seatBadge.estimatedHeight).toBeLessThan(
      tallLandscape.seatBadge.estimatedHeight
    );
  });

  it('uses compact nameplates and boosted hand scale on mobile portrait viewports', () => {
    const portrait = computeResponsiveLayout(390, 844, 'standard');
    expect(portrait.isDesktop).toBe(false);
    expect(portrait.isPortraitMobile).toBe(true);
    expect(portrait.seatBadge.estimatedHeight).toBeLessThanOrEqual(36);
    expect(portrait.handScale).toBeGreaterThan(BASE_HAND_SCALE);
    expect(computeFullHandHalfSpan(portrait.handScale)).toBeGreaterThan(
      computeFullHandHalfSpan(BASE_HAND_SCALE)
    );
  });

  it('keeps overhead camera hand scale at base 1.04 on all viewports', () => {
    const mobileOverhead = computeResponsiveLayout(844, 390, 'overhead');
    expect(mobileOverhead.handScale).toBe(BASE_HAND_SCALE);
    expect(mobileOverhead.handZ).toBe(BASE_HAND_Z);
    expect(mobileOverhead.handBaseY).toBe(BASE_HAND_BASE_Y);
    // Nameplates still stay compact on mobile in overhead view
    expect(mobileOverhead.seatBadge.estimatedHeight).toBeLessThanOrEqual(40);
  });

  it('scales continuously and monotonically as viewport height transitions from mobile to desktop', () => {
    const heights = [360, 400, 460, 520, 580, 620];
    const results = heights.map((h) => computeResponsiveLayout(1024, h, 'standard'));
    for (let i = 1; i < results.length; i++) {
      expect(results[i].badgeT).toBeGreaterThanOrEqual(results[i - 1].badgeT);
      expect(results[i].seatBadge.avatar).toBeGreaterThanOrEqual(results[i - 1].seatBadge.avatar);
      expect(results[i].handScale).toBeLessThanOrEqual(results[i - 1].handScale);
    }
    expect(results[results.length - 1].isDesktop).toBe(true);
    expect(results[results.length - 1].handScale).toBe(BASE_HAND_SCALE);
  });
});
