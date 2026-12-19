import {
  countTileKinds,
  THIRTEEN_ORPHANS_KINDS,
  TOTAL_STANDARD_KINDS,
  type TileKind,
} from './tiles.js';
import { getKnittedTilesForPerm, isWinningStructure, scoreHand } from './scorer.js';
import type { FanScoreResult, SimpleMeld, Wind } from './types.js';

const KNITTED_PERMS: readonly [number, number, number][] = [
  [1, 2, 3],
  [1, 3, 2],
  [2, 1, 3],
  [2, 3, 1],
  [3, 1, 2],
  [3, 2, 1],
];

const singleSuitCache = new Map<number, readonly number[]>();
const SINGLE_SUIT_CACHE_LIMIT = 50_000;

/**
 * For a single suit (counts of length 9), returns an array `res[m]` = max taatsu achievable
 * alongside `m` complete melds (m in 0..4), or -1 if `m` melds cannot be formed.
 */
function analyzeSingleSuit(c: number[]): readonly number[] {
  let key = 0;
  for (let i = 0; i < 9; i++) {
    key = key * 5 + (c[i] > 4 ? 4 : c[i]);
  }
  const cached = singleSuitCache.get(key);
  if (cached) return cached;

  const best = [-1, -1, -1, -1, -1];

  function dfsTaatsu(idx: number, m: number, t: number): void {
    while (idx < 9 && c[idx] === 0) idx++;
    if (idx >= 9) {
      if (t > best[m]) best[m] = t;
      return;
    }

    // Try pair taatsu
    if (c[idx] >= 2) {
      c[idx] -= 2;
      dfsTaatsu(idx, m, t + 1);
      c[idx] += 2;
    }
    // Try adjacent taatsu (r, r+1)
    if (idx <= 7 && c[idx + 1] > 0) {
      c[idx]--;
      c[idx + 1]--;
      dfsTaatsu(idx, m, t + 1);
      c[idx]++;
      c[idx + 1]++;
    }
    // Try gap taatsu (r, r+2)
    if (idx <= 6 && c[idx + 2] > 0) {
      c[idx]--;
      c[idx + 2]--;
      dfsTaatsu(idx, m, t + 1);
      c[idx]++;
      c[idx + 2]++;
    }
    // Skip one copy of idx
    c[idx]--;
    dfsTaatsu(idx, m, t);
    c[idx]++;
  }

  function dfsMelds(idx: number, m: number): void {
    while (idx < 9 && c[idx] === 0) idx++;
    if (idx >= 9) {
      if (0 > best[m]) best[m] = 0;
      return;
    }

    // Extract pung
    if (c[idx] >= 3) {
      c[idx] -= 3;
      dfsMelds(idx, m + 1);
      c[idx] += 3;
    }
    // Extract chow
    if (idx <= 6 && c[idx + 1] > 0 && c[idx + 2] > 0) {
      c[idx]--;
      c[idx + 1]--;
      c[idx + 2]--;
      dfsMelds(idx, m + 1);
      c[idx]++;
      c[idx + 1]++;
      c[idx + 2]++;
    }
    // Finish extracting melds and extract taatsu for the rest
    dfsTaatsu(idx, m, 0);
  }

  dfsMelds(0, 0);
  if (singleSuitCache.size >= SINGLE_SUIT_CACHE_LIMIT) {
    singleSuitCache.clear();
  }
  singleSuitCache.set(key, best);
  return best;
}

function combineSuitTables(a: readonly number[], b: readonly number[]): number[] {
  const out = [-1, -1, -1, -1, -1];
  for (let m1 = 0; m1 <= 4; m1++) {
    if (a[m1] < 0) continue;
    for (let m2 = 0; m1 + m2 <= 4; m2++) {
      if (b[m2] < 0) continue;
      const t = a[m1] + b[m2];
      if (t > out[m1 + m2]) out[m1 + m2] = t;
    }
  }
  return out;
}

export function evalStandardNoPair(counts: readonly number[], openMelds: number): number {
  const s0 = analyzeSingleSuit(counts.slice(0, 9));
  const s1 = analyzeSingleSuit(counts.slice(9, 18));
  const s2 = analyzeSingleSuit(counts.slice(18, 27));
  const combined = combineSuitTables(combineSuitTables(s0, s1), s2);

  let honorMelds = 0;
  let honorTaatsu = 0;
  for (let i = 27; i < 34; i++) {
    if (counts[i] >= 3) honorMelds++;
    else if (counts[i] === 2) honorTaatsu++;
  }

  let bestShanten = 8;
  for (let m = 0; m <= 4; m++) {
    if (combined[m] < 0) continue;
    const totalMelds = Math.min(4, openMelds + m + honorMelds);
    const totalTaatsu = combined[m] + honorTaatsu;
    const usefulTaatsu = Math.min(4 - totalMelds, totalTaatsu);
    const sh = 8 - 2 * totalMelds - usefulTaatsu;
    if (sh < bestShanten) bestShanten = sh;
  }
  return bestShanten;
}

function canFormStandardMelds(c: number[], startIdx: number, needed: number): boolean {
  if (needed === 0) {
    for (let i = startIdx; i < TOTAL_STANDARD_KINDS; i++) {
      if (c[i] !== 0) return false;
    }
    return true;
  }
  let idx = startIdx;
  while (idx < TOTAL_STANDARD_KINDS && c[idx] === 0) idx++;
  if (idx >= TOTAL_STANDARD_KINDS) return false;

  if (c[idx] >= 3) {
    c[idx] -= 3;
    const ok = canFormStandardMelds(c, idx, needed - 1);
    c[idx] += 3;
    if (ok) return true;
  }
  if (idx < 27 && idx % 9 <= 6 && c[idx + 1] > 0 && c[idx + 2] > 0) {
    c[idx]--;
    c[idx + 1]--;
    c[idx + 2]--;
    const ok = canFormStandardMelds(c, idx, needed - 1);
    c[idx]++;
    c[idx + 1]++;
    c[idx + 2]++;
    if (ok) return true;
  }
  return false;
}

function canCompleteStandardHand(c: number[], neededMelds: number): boolean {
  for (let p = 0; p < TOTAL_STANDARD_KINDS; p++) {
    if (c[p] >= 2) {
      c[p] -= 2;
      const ok = canFormStandardMelds(c, 0, neededMelds);
      c[p] += 2;
      if (ok) return true;
    }
  }
  return false;
}

/** Exact shanten for standard 4-meld + 1-pair hand (-1 = complete, 0 = tenpai) */
export function calculateStandardShanten(
  counts: readonly number[],
  openMelds: number,
  meldTileCounts?: readonly number[]
): number {
  const c = [...counts];
  let best = evalStandardNoPair(c, openMelds);

  // Try extracting each possible pair
  for (let p = 0; p < TOTAL_STANDARD_KINDS; p++) {
    if (c[p] >= 2) {
      c[p] -= 2;
      const sh = evalStandardNoPair(c, openMelds) - 1;
      if (sh < best) best = sh;
      c[p] += 2;
    }
  }

  // Guard the 4-copy quadruple edge case (across concealed hand AND own melds):
  // e.g. 1111m + 3 complete melds = 13 tiles, OR open pong 3m + isolated 3m in hand + 2 melds = 13 tiles.
  // Both assume a 5th copy exists. When shanten === 0 on a 13-tile hand containing any 4-owned tile kind,
  // verify at least one legal wait (owned[k] < 4) actually completes the hand!
  if (best === 0) {
    let totalInHand = 0;
    let hasFourOwned = false;
    for (let i = 0; i < TOTAL_STANDARD_KINDS; i++) {
      totalInHand += c[i];
      const owned = c[i] + (meldTileCounts?.[i] ?? 0);
      if (owned >= 4) hasFourOwned = true;
    }
    if (hasFourOwned && totalInHand + openMelds * 3 === 13) {
      const neededMelds = 4 - openMelds;
      let hasLegalWait = false;
      for (let k = 0; k < TOTAL_STANDARD_KINDS; k++) {
        if (c[k] + (meldTileCounts?.[k] ?? 0) >= 4) continue;
        c[k]++;
        const ok = canCompleteStandardHand(c, neededMelds);
        c[k]--;
        if (ok) {
          hasLegalWait = true;
          break;
        }
      }
      if (!hasLegalWait) {
        best = 1;
      }
    }
  }

  return best;
}

/** Exact shanten for MCR Seven Pairs (4-of-a-kind counts as 2 pairs) */
export function calculateSevenPairsShanten(
  counts: readonly number[],
  openMelds: number
): number {
  if (openMelds > 0) return 99;
  let pairs = 0;
  for (let i = 0; i < TOTAL_STANDARD_KINDS; i++) {
    pairs += Math.floor(counts[i] / 2);
  }
  return 6 - pairs;
}

/** Exact shanten for Thirteen Orphans (十三幺) */
export function calculateThirteenOrphansShanten(
  counts: readonly number[],
  openMelds: number
): number {
  if (openMelds > 0) return 99;
  let unique = 0;
  let hasPair = false;
  for (const k of THIRTEEN_ORPHANS_KINDS) {
    if (counts[k] >= 1) unique++;
    if (counts[k] >= 2) hasPair = true;
  }
  return 13 - unique - (hasPair ? 1 : 0);
}

/** Exact shanten for 全不靠 / 七星不靠 */
export function calculateKnittedHonorsShanten(
  counts: readonly number[],
  openMelds: number
): number {
  if (openMelds > 0) return 99;
  let honorUnique = 0;
  for (let i = 27; i < 34; i++) {
    if (counts[i] >= 1) honorUnique++;
  }
  let best = 99;
  for (const perm of KNITTED_PERMS) {
    const kTiles = getKnittedTilesForPerm(perm);
    let suitUnique = 0;
    for (const t of kTiles) {
      if (counts[t] >= 1) suitUnique++;
    }
    const sh = 13 - (suitUnique + honorUnique);
    if (sh < best) best = sh;
  }
  return best;
}

/** Exact shanten for 组合龙 + (1 - openMelds) meld + 1 pair */
export function calculateKnittedStraightShanten(
  counts: readonly number[],
  openMelds: number
): number {
  if (openMelds > 1) return 99;
  let best = 99;
  for (const perm of KNITTED_PERMS) {
    const kTiles = getKnittedTilesForPerm(perm);
    const rem = [...counts];
    let present = 0;
    for (const t of kTiles) {
      if (rem[t] >= 1) {
        rem[t]--;
        present++;
      }
    }
    const restShanten = calculateStandardShanten(rem, openMelds + 3);
    const sh = 9 - present + restShanten;
    if (sh < best) best = sh;
  }
  return best;
}

export interface ShantenBreakdown {
  shanten: number;
  standard: number;
  sevenPairs: number;
  thirteenOrphans: number;
  knittedHonors: number;
  knittedStraight: number;
}

export function countMeldTiles(melds?: readonly SimpleMeld[]): number[] | undefined {
  if (!melds || melds.length === 0) return undefined;
  const counts = new Array<number>(TOTAL_STANDARD_KINDS).fill(0);
  for (const m of melds) {
    for (const t of m.tiles) {
      if (t >= 0 && t < TOTAL_STANDARD_KINDS) counts[t]++;
    }
  }
  return counts;
}

export function calculateShanten(
  concealed: readonly TileKind[],
  openMelds: number,
  melds?: readonly SimpleMeld[]
): ShantenBreakdown {
  const counts = countTileKinds(concealed);
  const meldTileCounts = countMeldTiles(melds);
  const standard = calculateStandardShanten(counts, openMelds, meldTileCounts);
  const sevenPairs = calculateSevenPairsShanten(counts, openMelds);
  const thirteenOrphans = calculateThirteenOrphansShanten(counts, openMelds);
  const knittedHonors = calculateKnittedHonorsShanten(counts, openMelds);
  const knittedStraight = calculateKnittedStraightShanten(counts, openMelds);
  const shanten = Math.min(standard, sevenPairs, thirteenOrphans, knittedHonors, knittedStraight);
  return {
    shanten,
    standard,
    sevenPairs,
    thirteenOrphans,
    knittedHonors,
    knittedStraight,
  };
}

export interface WaitAnalysisContext {
  prevalentWind: Wind;
  seatWind: Wind;
  flowerCount: number;
  /** Public visible counts (including self hand, all melds, all discards) for each TileKind 0..33 */
  visibleCounts: readonly number[];
}

export interface WaitTileDetail {
  tileKind: TileKind;
  remainingCount: number;
  discardScore: FanScoreResult;
  selfDrawScore: FanScoreResult;
  meetsMinimumDiscard: boolean;
  meetsMinimumSelfDraw: boolean;
}

export function findTenpaiWaits(
  concealed13: readonly TileKind[],
  melds: readonly SimpleMeld[],
  ctx: WaitAnalysisContext
): WaitTileDetail[] {
  if (concealed13.length + melds.length * 3 !== 13) return [];
  const handCounts = countTileKinds(concealed13);
  const ownedCounts = [...handCounts];
  const ownAnKongCounts = new Array<number>(TOTAL_STANDARD_KINDS).fill(0);
  for (const m of melds) {
    for (const t of m.tiles) {
      if (t >= 0 && t < TOTAL_STANDARD_KINDS) {
        ownedCounts[t]++;
        if (m.type === 'an_kong') ownAnKongCounts[t]++;
      }
    }
  }
  const waits: WaitTileDetail[] = [];

  for (let k = 0; k < TOTAL_STANDARD_KINDS; k++) {
    if (ownedCounts[k] >= 4) continue;
    const test14 = [...concealed13, k];
    if (!isWinningStructure(test14, melds)) continue;

    const visibleAlready = ctx.visibleCounts[k] ?? 0;
    const remainingCount = Math.max(0, 4 - visibleAlready);
    // For 和绝张 check: 3 copies already publicly visible on table (open melds + uncalled discards, excluding own concealed hand & own an_kong)
    const publicRevealed = Math.max(0, visibleAlready - handCounts[k] - ownAnKongCounts[k]);
    const isLastTileOfKind = remainingCount > 0 && publicRevealed >= 3;

    // Conservatively compute without situational luck bonuses like 杠上开花/海底
    const discardScore = scoreHand(test14, melds, {
      isSelfDraw: false,
      winTile: k,
      prevalentWind: ctx.prevalentWind,
      seatWind: ctx.seatWind,
      flowerCount: ctx.flowerCount,
      isLastTileOfKind,
      concealedBeforeWin: [...concealed13],
    });
    const selfDrawScore = scoreHand(test14, melds, {
      isSelfDraw: true,
      winTile: k,
      prevalentWind: ctx.prevalentWind,
      seatWind: ctx.seatWind,
      flowerCount: ctx.flowerCount,
      isLastTileOfKind,
      concealedBeforeWin: [...concealed13],
    });

    waits.push({
      tileKind: k,
      remainingCount,
      discardScore,
      selfDrawScore,
      meetsMinimumDiscard: discardScore.meetsMinimum,
      meetsMinimumSelfDraw: selfDrawScore.meetsMinimum,
    });
  }

  return waits;
}

export interface DiscardTenpaiOption {
  discardKind: TileKind;
  waits: WaitTileDetail[];
  totalRemainingWaits: number;
  hasValid8FanWait: boolean;
  maxFan: number;
}

/**
 * Given a 14-tile hand (concealed + melds*3 === 14), checks every distinct discardable tile
 * and returns those that leave the player in Tenpai (listening).
 */
export function analyzeDiscardTenpai(
  concealed14: readonly TileKind[],
  melds: readonly SimpleMeld[],
  ctx: WaitAnalysisContext
): DiscardTenpaiOption[] {
  if (concealed14.length + melds.length * 3 !== 14) return [];

  const uniqueKinds = Array.from(new Set(concealed14)).sort((a, b) => a - b);
  const results: DiscardTenpaiOption[] = [];

  for (const d of uniqueKinds) {
    const idx = concealed14.indexOf(d);
    const rem13 = [...concealed14];
    rem13.splice(idx, 1);

    const sh = calculateShanten(rem13, melds.length, melds);
    if (sh.shanten > 0) continue;

    const waits = findTenpaiWaits(rem13, melds, ctx);
    if (waits.length === 0) continue;

    const totalRemainingWaits = waits.reduce((acc, w) => acc + w.remainingCount, 0);
    const hasValid8FanWait = waits.some((w) => w.meetsMinimumDiscard || w.meetsMinimumSelfDraw);
    const maxFan = Math.max(
      ...waits.map((w) => Math.max(w.discardScore.totalFan, w.selfDrawScore.totalFan))
    );

    results.push({
      discardKind: d,
      waits,
      totalRemainingWaits,
      hasValid8FanWait,
      maxFan,
    });
  }

  results.sort(
    (a, b) =>
      Number(b.hasValid8FanWait) - Number(a.hasValid8FanWait) ||
      b.totalRemainingWaits - a.totalRemainingWaits ||
      b.maxFan - a.maxFan
  );

  return results;
}
