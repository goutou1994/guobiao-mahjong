import { FAN_MAP, type FanId } from './fanCatalog.js';
import {
  countTileKinds,
  DRAGON_GREEN,
  DRAGON_RED,
  DRAGON_WHITE,
  getRank,
  getSuitIndex,
  isDragonTile,
  isGreenTile,
  isHonorTile,
  isReversibleTile,
  isSimple,
  isSuitTile,
  isTerminal,
  isTerminalOrHonor,
  isWindTile,
  makeSuitTile,
  THIRTEEN_ORPHANS_KINDS,
  TOTAL_STANDARD_KINDS,
  WIND_EAST,
  type TileKind,
} from './tiles.js';
import type { FanScoreResult, MatchedFan, SimpleMeld, WinContext } from './types.js';

interface ParsedSet {
  kind: 'chow' | 'pung' | 'kong';
  /** For chow: lowest tile; for pung/kong: tile kind */
  tile: TileKind;
  tiles: TileKind[];
  concealed: boolean;
  /** True if this set was completed by a discarded winTile */
  completedByDiscard?: boolean;
}

interface StandardDecomp {
  sets: ParsedSet[];
  pair: TileKind;
  /** Which element received winTile: 'pair' or index in sets */
  winTarget: 'pair' | number;
}

/** 6 assignments of {1,4,7}, {2,5,8}, {3,6,9} to the 3 suits */
const KNITTED_SUIT_PERMS: readonly [number, number, number][] = [
  [1, 2, 3],
  [1, 3, 2],
  [2, 1, 3],
  [2, 3, 1],
  [3, 1, 2],
  [3, 2, 1],
];

export function getKnittedTilesForPerm(perm: readonly [number, number, number]): TileKind[] {
  const res: TileKind[] = [];
  for (let s = 0; s < 3; s++) {
    const start = perm[s];
    res.push(makeSuitTile(s, start), makeSuitTile(s, start + 3), makeSuitTile(s, start + 6));
  }
  return res;
}

/** Check if 14 concealed tiles form Thirteen Orphans */
export function isThirteenOrphans(counts: readonly number[]): boolean {
  let pairs = 0;
  let total = 0;
  for (let i = 0; i < TOTAL_STANDARD_KINDS; i++) {
    if (counts[i] === 0) continue;
    if (!THIRTEEN_ORPHANS_KINDS.includes(i)) return false;
    if (counts[i] > 2) return false;
    if (counts[i] === 2) pairs++;
    total += counts[i];
  }
  return total === 14 && pairs === 1 && THIRTEEN_ORPHANS_KINDS.every((k) => counts[k] >= 1);
}

/** Check if 14 concealed tiles form Seven Pairs */
export function isSevenPairs(counts: readonly number[]): boolean {
  let pairCount = 0;
  for (let i = 0; i < TOTAL_STANDARD_KINDS; i++) {
    if (counts[i] === 0) continue;
    if (counts[i] === 2) pairCount += 1;
    else if (counts[i] === 4) pairCount += 2;
    else return false;
  }
  return pairCount === 7;
}

/** Check if 14 concealed tiles form Knitted & Honors (七星不靠 or 全不靠) */
export function checkKnittedHonors(
  counts: readonly number[]
): { type: 'qi_xing_bu_kao' | 'quan_bu_kao'; hasFullKnittedStraight: boolean } | null {
  let total = 0;
  let honorCount = 0;
  for (let i = 0; i < TOTAL_STANDARD_KINDS; i++) {
    if (counts[i] > 1) return null;
    if (counts[i] === 1) {
      total++;
      if (isHonorTile(i)) honorCount++;
    }
  }
  if (total !== 14 || honorCount < 5) return null;

  for (const perm of KNITTED_SUIT_PERMS) {
    let ok = true;
    let suitCount = 0;
    for (let s = 0; s < 3; s++) {
      const start = perm[s];
      for (let r = 1; r <= 9; r++) {
        const k = makeSuitTile(s, r);
        if (counts[k] === 1) {
          if (r !== start && r !== start + 3 && r !== start + 6) {
            ok = false;
            break;
          }
          suitCount++;
        }
      }
      if (!ok) break;
    }
    if (ok) {
      if (honorCount === 7) {
        return { type: 'qi_xing_bu_kao', hasFullKnittedStraight: false };
      }
      return { type: 'quan_bu_kao', hasFullKnittedStraight: suitCount === 9 };
    }
  }
  return null;
}

/** Enumerate all ways to decompose `counts` (size 3*k) into k concealed sets */
function extractSets(counts: number[], startIdx: number, acc: ParsedSet[], out: ParsedSet[][]): void {
  let idx = startIdx;
  while (idx < TOTAL_STANDARD_KINDS && counts[idx] === 0) idx++;
  if (idx >= TOTAL_STANDARD_KINDS) {
    out.push([...acc]);
    return;
  }

  // Try pung
  if (counts[idx] >= 3) {
    counts[idx] -= 3;
    acc.push({ kind: 'pung', tile: idx, tiles: [idx, idx, idx], concealed: true });
    extractSets(counts, idx, acc, out);
    acc.pop();
    counts[idx] += 3;
  }

  // Try chow (suit tiles rank 1..7)
  if (isSuitTile(idx) && getRank(idx) <= 7) {
    if (counts[idx + 1] > 0 && counts[idx + 2] > 0) {
      counts[idx]--;
      counts[idx + 1]--;
      counts[idx + 2]--;
      acc.push({ kind: 'chow', tile: idx, tiles: [idx, idx + 1, idx + 2], concealed: true });
      extractSets(counts, idx, acc, out);
      acc.pop();
      counts[idx]++;
      counts[idx + 1]++;
      counts[idx + 2]++;
    }
  }
}

/** Fast boolean check whether 14-tile hand (concealed + melds) is structurally a winning hand */
export function isWinningStructure(concealed: readonly TileKind[], melds: readonly SimpleMeld[]): boolean {
  if (concealed.length + melds.length * 3 !== 14) return false;
  const counts = countTileKinds(concealed);

  if (melds.length === 0) {
    if (isThirteenOrphans(counts)) return true;
    if (isSevenPairs(counts)) return true;
    if (checkKnittedHonors(counts) !== null) return true;
  }

  // Standard 4 sets + 1 pair
  const neededSets = 4 - melds.length;
  for (let p = 0; p < TOTAL_STANDARD_KINDS; p++) {
    if (counts[p] >= 2) {
      counts[p] -= 2;
      if (canFormSets(counts, 0, neededSets)) {
        counts[p] += 2;
        return true;
      }
      counts[p] += 2;
    }
  }

  // Knitted straight (组合龙) + (1 - melds.length) set + 1 pair
  if (melds.length <= 1) {
    for (const perm of KNITTED_SUIT_PERMS) {
      const kTiles = getKnittedTilesForPerm(perm);
      if (kTiles.every((t) => counts[t] >= 1)) {
        for (const t of kTiles) counts[t]--;
        const remSets = 1 - melds.length;
        let found = false;
        for (let p = 0; p < TOTAL_STANDARD_KINDS; p++) {
          if (counts[p] >= 2) {
            counts[p] -= 2;
            if (canFormSets(counts, 0, remSets)) {
              found = true;
              counts[p] += 2;
              break;
            }
            counts[p] += 2;
          }
        }
        for (const t of kTiles) counts[t]++;
        if (found) return true;
      }
    }
  }

  return false;
}

function canFormSets(counts: number[], startIdx: number, needed: number): boolean {
  if (needed === 0) {
    for (let i = startIdx; i < TOTAL_STANDARD_KINDS; i++) {
      if (counts[i] !== 0) return false;
    }
    return true;
  }
  let idx = startIdx;
  while (idx < TOTAL_STANDARD_KINDS && counts[idx] === 0) idx++;
  if (idx >= TOTAL_STANDARD_KINDS) return false;

  if (counts[idx] >= 3) {
    counts[idx] -= 3;
    if (canFormSets(counts, idx, needed - 1)) {
      counts[idx] += 3;
      return true;
    }
    counts[idx] += 3;
  }

  if (isSuitTile(idx) && getRank(idx) <= 7 && counts[idx + 1] > 0 && counts[idx + 2] > 0) {
    counts[idx]--;
    counts[idx + 1]--;
    counts[idx + 2]--;
    if (canFormSets(counts, idx, needed - 1)) {
      counts[idx]++;
      counts[idx + 1]++;
      counts[idx + 2]++;
      return true;
    }
    counts[idx]++;
    counts[idx + 1]++;
    counts[idx + 2]++;
  }
  return false;
}

/** Check if 13-tile hand waits on strictly ONE tile kind */
function countWaitingKinds(concealed13: readonly TileKind[], melds: readonly SimpleMeld[]): number {
  let waits = 0;
  const ownedCounts = countTileKinds(concealed13);
  for (const m of melds) {
    for (const t of m.tiles) {
      if (t >= 0 && t < TOTAL_STANDARD_KINDS) ownedCounts[t]++;
    }
  }
  for (let k = 0; k < TOTAL_STANDARD_KINDS; k++) {
    // Ignore impossible 5th copy when player already owns all 4 copies across hand + melds
    if (ownedCounts[k] >= 4) continue;
    const test = [...concealed13, k];
    if (isWinningStructure(test, melds)) {
      waits++;
      if (waits > 1) return waits;
    }
  }
  return waits;
}

function meldToParsedSet(m: SimpleMeld): ParsedSet {
  const sorted = [...m.tiles].sort((a, b) => a - b);
  if (m.type === 'chi') {
    return { kind: 'chow', tile: sorted[0], tiles: sorted.slice(0, 3), concealed: false };
  }
  if (m.type === 'pong') {
    return { kind: 'pung', tile: sorted[0], tiles: sorted.slice(0, 3), concealed: false };
  }
  // kong (ming_kong, an_kong, add_kong)
  return {
    kind: 'kong',
    tile: sorted[0],
    tiles: sorted.slice(0, 4),
    concealed: m.type === 'an_kong',
  };
}

/**
 * Find max number of valid 2-chow 1-fan combinations respecting BOTH:
 * - 套算一次原则 (acyclic spanning forest with locked 3-chow group merged)
 * - 不得相同原则 (no chow vertex may participate in two chosen edges of the same FanId)
 */
function optimizePairwiseChowFans(
  chows: ParsedSet[],
  lockedGroupIndices: number[], // indices already combined into a 3-chow fan (0 or 3 items)
  excludedFans: Set<FanId>
): FanId[] {
  const n = chows.length;
  if (n < 2) return [];

  interface Edge {
    u: number;
    v: number;
    fan: FanId;
  }

  const edges: Edge[] = [];
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      // Cannot add edge purely within locked 3-chow group
      const iLocked = lockedGroupIndices.includes(i);
      const jLocked = lockedGroupIndices.includes(j);
      if (iLocked && jLocked) continue;

      const a = chows[i];
      const b = chows[j];
      const sa = getSuitIndex(a.tile);
      const sb = getSuitIndex(b.tile);
      const ra = getRank(a.tile);
      const rb = getRank(b.tile);

      if (sa === sb) {
        if (ra === rb) {
          if (!excludedFans.has('yi_ban_gao')) edges.push({ u: i, v: j, fan: 'yi_ban_gao' });
        } else if (Math.abs(ra - rb) === 3) {
          if (!excludedFans.has('lian_liu')) edges.push({ u: i, v: j, fan: 'lian_liu' });
        } else if ((ra === 1 && rb === 7) || (ra === 7 && rb === 1)) {
          if (!excludedFans.has('lao_shao_fu')) edges.push({ u: i, v: j, fan: 'lao_shao_fu' });
        }
      } else if (ra === rb) {
        if (!excludedFans.has('xi_xiang_feng')) edges.push({ u: i, v: j, fan: 'xi_xiang_feng' });
      }
    }
  }

  if (edges.length === 0) return [];

  // Prefer canonical ordering when counts tie (一般高 > 喜相逢 > 连六 > 老少副)
  const fanTieRank: Record<string, number> = {
    yi_ban_gao: 4,
    xi_xiang_feng: 3,
    lian_liu: 2,
    lao_shao_fu: 1,
  };
  edges.sort((a, b) => (fanTieRank[b.fan] ?? 0) - (fanTieRank[a.fan] ?? 0));

  const initComp = Array.from({ length: n }, (_, i) => i);
  if (lockedGroupIndices.length >= 2) {
    for (let k = 1; k < lockedGroupIndices.length; k++) {
      initComp[lockedGroupIndices[k]] = lockedGroupIndices[0];
    }
  }

  // Max possible edges in a forest over n <= 4 vertices with locked group merged
  const maxPossible = n - 1 - Math.max(0, lockedGroupIndices.length - 1);
  const usedFansPerVertex: Set<FanId>[] = Array.from({ length: n }, () => new Set<FanId>());

  let bestChosen: FanId[] = [];
  let bestTieScore = -1;
  const current: FanId[] = [];

  function dfs(idx: number, comp: number[], tieScore: number): void {
    if (
      current.length > bestChosen.length ||
      (current.length === bestChosen.length && tieScore > bestTieScore)
    ) {
      bestChosen = [...current];
      bestTieScore = tieScore;
    }
    if (current.length >= maxPossible || idx >= edges.length) return;
    if (current.length + (edges.length - idx) < bestChosen.length) return;

    const e = edges[idx];
    const cu = comp[e.u];
    const cv = comp[e.v];

    // Branch 1: take edge e if acyclic (套算一次原则) and neither endpoint already used e.fan (不得相同原则)
    if (
      cu !== cv &&
      !usedFansPerVertex[e.u].has(e.fan) &&
      !usedFansPerVertex[e.v].has(e.fan)
    ) {
      const nextComp = comp.map((c) => (c === cv ? cu : c));
      usedFansPerVertex[e.u].add(e.fan);
      usedFansPerVertex[e.v].add(e.fan);
      current.push(e.fan);
      dfs(idx + 1, nextComp, tieScore + (fanTieRank[e.fan] ?? 0));
      current.pop();
      usedFansPerVertex[e.u].delete(e.fan);
      usedFansPerVertex[e.v].delete(e.fan);
    }

    // Branch 2: skip edge e
    dfs(idx + 1, comp, tieScore);
  }

  dfs(0, initComp, 0);
  return bestChosen;
}

/** Choose optimal 3-chow / 4-chow + 2-chow fan assignment for a set of chows */
function evaluateChowFans(
  chows: ParsedSet[],
  pair: TileKind,
  extraExcludes: Set<FanId>
): FanId[] {
  const n = chows.length;
  if (n < 2) return [];

  const candidates: FanId[][] = [];

  // Check 4-chow patterns
  if (n === 4) {
    const sorted = [...chows].sort((a, b) => a.tile - b.tile);
    const suits = sorted.map((c) => getSuitIndex(c.tile));
    const ranks = sorted.map((c) => getRank(c.tile));

    // 一色双龙会 (64): same suit, 123x2 + 789x2 + 5 pair of same suit
    if (
      suits.every((s) => s === suits[0]) &&
      ranks[0] === 1 &&
      ranks[1] === 1 &&
      ranks[2] === 7 &&
      ranks[3] === 7 &&
      isSuitTile(pair) &&
      getSuitIndex(pair) === suits[0] &&
      getRank(pair) === 5
    ) {
      return ['yi_se_shuang_long_hui'];
    }

    // 一色四同顺 (48)
    if (suits.every((s) => s === suits[0]) && ranks.every((r) => r === ranks[0])) {
      return ['yi_se_si_tong_shun'];
    }

    // 一色四步高 (32): same suit, step 1 or step 2
    if (suits.every((s) => s === suits[0])) {
      const d1 = ranks[1] - ranks[0];
      const d2 = ranks[2] - ranks[1];
      const d3 = ranks[3] - ranks[2];
      if ((d1 === 1 && d2 === 1 && d3 === 1) || (d1 === 2 && d2 === 2 && d3 === 2)) {
        return ['yi_se_si_bu_gao'];
      }
    }

    // 三色双龙会 (16): 2 suits have 123+789, 3rd suit has pair 5
    if (isSuitTile(pair) && getRank(pair) === 5) {
      const pairSuit = getSuitIndex(pair);
      const otherSuits = [0, 1, 2].filter((s) => s !== pairSuit);
      const hasS0 =
        chows.some((c) => getSuitIndex(c.tile) === otherSuits[0] && getRank(c.tile) === 1) &&
        chows.some((c) => getSuitIndex(c.tile) === otherSuits[0] && getRank(c.tile) === 7);
      const hasS1 =
        chows.some((c) => getSuitIndex(c.tile) === otherSuits[1] && getRank(c.tile) === 1) &&
        chows.some((c) => getSuitIndex(c.tile) === otherSuits[1] && getRank(c.tile) === 7);
      if (hasS0 && hasS1) {
        return ['san_se_shuang_long_hui'];
      }
    }
  }

  // Check 3-chow patterns over all subsets of size 3
  if (n >= 3) {
    const triples: [number, number, number][] =
      n === 3
        ? [[0, 1, 2]]
        : [
            [0, 1, 2],
            [0, 1, 3],
            [0, 2, 3],
            [1, 2, 3],
          ];

    for (const tri of triples) {
      const sub = tri.map((i) => chows[i]).sort((a, b) => getRank(a.tile) - getRank(b.tile));
      const s0 = getSuitIndex(sub[0].tile);
      const s1 = getSuitIndex(sub[1].tile);
      const s2 = getSuitIndex(sub[2].tile);
      const r0 = getRank(sub[0].tile);
      const r1 = getRank(sub[1].tile);
      const r2 = getRank(sub[2].tile);

      const sameSuit = s0 === s1 && s1 === s2;
      const threeSuits = s0 !== s1 && s1 !== s2 && s0 !== s2;

      const matched3: FanId[] = [];
      if (sameSuit) {
        if (r0 === r1 && r1 === r2) matched3.push('yi_se_san_tong_shun');
        if (r0 === 1 && r1 === 4 && r2 === 7) matched3.push('qing_long');
        if ((r1 - r0 === 1 && r2 - r1 === 1) || (r1 - r0 === 2 && r2 - r1 === 2)) {
          matched3.push('yi_se_san_bu_gao');
        }
      } else if (threeSuits) {
        if (r0 === 1 && r1 === 4 && r2 === 7) matched3.push('hua_long');
        if (r0 === r1 && r1 === r2) matched3.push('san_se_san_tong_shun');
        if (r1 - r0 === 1 && r2 - r1 === 1) matched3.push('san_se_san_bu_gao');
      }

      for (const f3 of matched3) {
        const localExcl = new Set(extraExcludes);
        const def = FAN_MAP.get(f3);
        if (def) {
          for (const ex of def.excludes) localExcl.add(ex);
        }
        const extras = optimizePairwiseChowFans(chows, [...tri], localExcl);
        candidates.push([f3, ...extras]);
      }
    }
  }

  // Also consider pure 2-chow combinations (without 3-chow fan)
  candidates.push(optimizePairwiseChowFans(chows, [], extraExcludes));

  // Pick highest scoring candidate
  let best: FanId[] = [];
  let bestScore = -1;
  for (const cand of candidates) {
    const score = cand.reduce((sum, id) => sum + (FAN_MAP.get(id)?.points ?? 0), 0);
    if (score > bestScore) {
      bestScore = score;
      best = cand;
    }
  }
  return best;
}

/** Evaluate pung/kong rank-combination fans (节高, 同刻) */
function evaluatePungComboFans(pungs: ParsedSet[]): FanId[] {
  const suitPungs = pungs.filter((p) => isSuitTile(p.tile));
  const n = suitPungs.length;
  if (n < 2) return [];

  // Check 4-pung: 一色四节高 (48)
  if (n === 4) {
    const sorted = [...suitPungs].sort((a, b) => a.tile - b.tile);
    const sameSuit = sorted.every((p) => getSuitIndex(p.tile) === getSuitIndex(sorted[0].tile));
    if (
      sameSuit &&
      getRank(sorted[1].tile) - getRank(sorted[0].tile) === 1 &&
      getRank(sorted[2].tile) - getRank(sorted[1].tile) === 1 &&
      getRank(sorted[3].tile) - getRank(sorted[2].tile) === 1
    ) {
      return ['yi_se_si_jie_gao'];
    }
  }

  const findPairwiseShuangTongKe = (lockedTriple: number[] | null): FanId[] => {
    const out: FanId[] = [];
    const usedPairIdx = new Set<number>();
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        if (lockedTriple && lockedTriple.includes(i) && lockedTriple.includes(j)) continue;
        if (usedPairIdx.has(i) || usedPairIdx.has(j)) continue;
        if (
          getSuitIndex(suitPungs[i].tile) !== getSuitIndex(suitPungs[j].tile) &&
          getRank(suitPungs[i].tile) === getRank(suitPungs[j].tile)
        ) {
          out.push('shuang_tong_ke');
          usedPairIdx.add(i);
          usedPairIdx.add(j);
        }
      }
    }
    return out;
  };

  const candidates: FanId[][] = [];

  if (n >= 3) {
    const triples: [number, number, number][] =
      n === 3
        ? [[0, 1, 2]]
        : [
            [0, 1, 2],
            [0, 1, 3],
            [0, 2, 3],
            [1, 2, 3],
          ];

    for (const tri of triples) {
      const sub = tri.map((i) => suitPungs[i]).sort((a, b) => getRank(a.tile) - getRank(b.tile));
      const s0 = getSuitIndex(sub[0].tile);
      const s1 = getSuitIndex(sub[1].tile);
      const s2 = getSuitIndex(sub[2].tile);
      const r0 = getRank(sub[0].tile);
      const r1 = getRank(sub[1].tile);
      const r2 = getRank(sub[2].tile);

      if (s0 === s1 && s1 === s2 && r1 - r0 === 1 && r2 - r1 === 1) {
        candidates.push(['yi_se_san_jie_gao', ...findPairwiseShuangTongKe(tri)]);
      } else if (s0 !== s1 && s1 !== s2 && s0 !== s2) {
        if (r0 === r1 && r1 === r2) {
          candidates.push(['san_tong_ke']);
        } else if (r1 - r0 === 1 && r2 - r1 === 1) {
          candidates.push(['san_se_san_jie_gao', ...findPairwiseShuangTongKe(tri)]);
        }
      }
    }
  }

  candidates.push(findPairwiseShuangTongKe(null));

  let best: FanId[] = [];
  let bestScore = -1;
  for (const cand of candidates) {
    const score = cand.reduce((sum, id) => sum + (FAN_MAP.get(id)?.points ?? 0), 0);
    if (score > bestScore) {
      bestScore = score;
      best = cand;
    }
  }
  return best;
}

/** Check Nine Gates (九莲宝灯): concealed hand in 1 suit, before win tile has 1112345678999 */
function isNineGates(
  concealed: readonly TileKind[],
  melds: readonly SimpleMeld[],
  winTile: TileKind
): boolean {
  if (melds.length > 0 || concealed.length !== 14) return false;
  if (!isSuitTile(winTile)) return false;
  const suit = getSuitIndex(winTile);
  const rankCounts = new Array<number>(10).fill(0);
  for (const t of concealed) {
    if (!isSuitTile(t) || getSuitIndex(t) !== suit) return false;
    rankCounts[getRank(t)]++;
  }
  const wr = getRank(winTile);
  if (rankCounts[wr] <= 0) return false;
  rankCounts[wr]--;
  const required = [0, 3, 1, 1, 1, 1, 1, 1, 1, 3];
  for (let r = 1; r <= 9; r++) {
    if (rankCounts[r] !== required[r]) return false;
  }
  return true;
}

/**
 * Fans whose catalog `excludes` lists `yao_jiu_ke` ONLY for the specific dragon/wind pung(s)
 * they cover, NOT for unrelated terminal/guest-wind pungs in other sets of the same hand.
 */
const SET_SCOPED_YAO_JIU_EXCLUSIONS = new Set<FanId>([
  'da_san_yuan',
  'xiao_san_yuan',
  'shuang_jian_ke',
  'jian_ke',
  'xiao_si_xi',
  'san_feng_ke',
  'quan_feng_ke',
  'men_feng_ke',
]);

function buildFinalResult(
  rawFans: FanId[],
  flowerCount: number,
  handType: FanScoreResult['handType']
): FanScoreResult {
  // Apply exclusion rules (不重复原则) strictly in descending point order so an
  // already-excluded fan (e.g. 不求人 excluded by 四暗刻) cannot cascade-exclude
  // an unrelated valid fan (e.g. 自摸).
  const uniqueSorted = Array.from(new Set<FanId>(rawFans)).sort(
    (a, b) => (FAN_MAP.get(b)?.points ?? 0) - (FAN_MAP.get(a)?.points ?? 0)
  );
  const excluded = new Set<FanId>();

  for (const fid of uniqueSorted) {
    if (excluded.has(fid)) continue;
    const def = FAN_MAP.get(fid);
    if (!def) continue;
    for (const ex of def.excludes) {
      if (ex === 'yao_jiu_ke' && SET_SCOPED_YAO_JIU_EXCLUSIONS.has(fid)) {
        continue;
      }
      excluded.add(ex);
    }
  }

  // Filter out excluded fans
  const kept = rawFans.filter((fid) => !excluded.has(fid));

  // If no pattern fans at all -> 无番和 (8 fan)!
  if (kept.length === 0) {
    kept.push('wu_fan_he');
  }

  // Group identical repeatable fans (e.g. 一般高 x2, 幺九刻 x2, 四归一 x2)
  const counts = new Map<FanId, number>();
  for (const fid of kept) {
    counts.set(fid, (counts.get(fid) ?? 0) + 1);
  }

  const matched: MatchedFan[] = [];
  let baseFan = 0;
  for (const [id, count] of counts.entries()) {
    const def = FAN_MAP.get(id)!;
    matched.push({ id, name: def.name, points: def.points, count });
    baseFan += def.points * count;
  }

  // Sort matched fans descending by points
  matched.sort((a, b) => b.points - a.points || a.name.localeCompare(b.name, 'zh-CN'));

  // Standard MCR rule: flowers do NOT count toward the 8-fan minimum;
  // flower bonus (+1 each) is only added once baseFan >= 8.
  const meetsMinimum = baseFan >= 8;
  const flowerFan = meetsMinimum ? Math.max(0, flowerCount) : 0;
  if (flowerFan > 0) {
    const fDef = FAN_MAP.get('hua_pai')!;
    matched.push({ id: 'hua_pai', name: fDef.name, points: 1, count: flowerFan });
  }

  const totalFan = baseFan + flowerFan;
  return {
    valid: true,
    baseFan,
    flowerFan,
    totalFan,
    meetsMinimum,
    fans: matched,
    handType,
  };
}

/** Common situational fans (自摸, 妙手回春, 海底捞月, 杠上开花, 抢杠和, 和绝张) */
function addSituationalFans(fans: FanId[], ctx: WinContext): void {
  if (ctx.isKongBloom) fans.push('gang_shang_kai_hua');
  if (ctx.isLastTileDraw) fans.push('miao_shou_hui_chun');
  if (ctx.isLastTileDiscard) fans.push('hai_di_lao_yue');
  if (ctx.isRobbingKong) fans.push('qiang_gang_he');
  if (ctx.isLastTileOfKind) fans.push('he_jue_zhang');
  if (ctx.isSelfDraw) fans.push('zi_mo');
}

/** Add tile-property fans applicable to any 14-tile hand (colors, ranges, honors, etc.) */
function evaluateTilePropertyFans(allTiles: readonly TileKind[], fans: FanId[]): void {
  const suitsPresent = new Set<number>();
  let hasWind = false;
  let hasDragon = false;

  for (const t of allTiles) {
    if (isSuitTile(t)) suitsPresent.add(getSuitIndex(t));
    else if (isWindTile(t)) hasWind = true;
    else if (isDragonTile(t)) hasDragon = true;
  }

  const hasHonor = hasWind || hasDragon;
  const suitCount = suitsPresent.size;

  // 绿一色 (88)
  if (allTiles.every(isGreenTile)) {
    fans.push('lv_yi_se');
  }

  // 字一色 (64)
  if (suitCount === 0 && hasHonor) {
    fans.push('zi_yi_se');
  } else if (suitCount === 1 && !hasHonor) {
    // 清一色 (24)
    fans.push('qing_yi_se');
  } else if (suitCount === 1 && hasHonor) {
    // 混一色 (6)
    fans.push('hun_yi_se');
  } else if (suitCount === 2) {
    // 缺一门 (1)
    fans.push('que_yi_men');
  }

  // 推不倒 (8)
  if (allTiles.every(isReversibleTile)) {
    fans.push('tui_bu_dao');
  }

  // 五门齐 (6)
  if (suitCount === 3 && hasWind && hasDragon) {
    fans.push('wu_men_qi');
  }

  // 无字 (1)
  if (!hasHonor) {
    fans.push('wu_zi');
  }

  // 数段牌型 (only when no honors)
  if (!hasHonor) {
    const ranks = allTiles.map(getRank);
    if (ranks.every((r) => r >= 7)) fans.push('quan_da');
    else if (ranks.every((r) => r >= 6)) fans.push('da_yu_wu');

    if (ranks.every((r) => r >= 4 && r <= 6)) fans.push('quan_zhong');

    if (ranks.every((r) => r <= 3)) fans.push('quan_xiao');
    else if (ranks.every((r) => r <= 4)) fans.push('xiao_yu_wu');

    if (allTiles.every(isSimple)) fans.push('duan_yao');
  }
}

function scoreStandardDecomp(
  decomp: StandardDecomp,
  concealed: readonly TileKind[],
  melds: readonly SimpleMeld[],
  ctx: WinContext,
  singleWait: boolean
): FanScoreResult {
  const fans: FanId[] = [];
  const { sets, pair, winTarget } = decomp;

  // Collect all tiles (note: kongs have 4 tiles; for tile-property checks every tile kind matters)
  const allTiles: TileKind[] = [pair, pair];
  for (const s of sets) {
    for (const t of s.tiles) allTiles.push(t);
  }

  // 1. Nine Gates (official MCR: only 九莲宝灯 + situational fans + flowers)
  if (isNineGates(concealed, melds, ctx.winTile)) {
    const ngFans: FanId[] = ['jiu_lian_bao_deng'];
    addSituationalFans(ngFans, ctx);
    return buildFinalResult(ngFans, ctx.flowerCount, 'standard');
  }

  // 2. Tile property fans
  evaluateTilePropertyFans(allTiles, fans);

  // 3. Classify sets
  const chows = sets.filter((s) => s.kind === 'chow');
  const pungs = sets.filter((s) => s.kind === 'pung' || s.kind === 'kong');
  const kongs = sets.filter((s) => s.kind === 'kong');
  const anKongs = kongs.filter((s) => s.concealed);
  const mingKongs = kongs.filter((s) => !s.concealed);
  const concealedPungs = pungs.filter((s) => s.concealed);

  // 4. Wind & Dragon pungs/pairs
  const windPungs = pungs.filter((s) => isWindTile(s.tile));
  const dragonPungs = pungs.filter((s) => isDragonTile(s.tile));

  if (windPungs.length === 4) {
    fans.push('da_si_xi');
  } else if (windPungs.length === 3 && isWindTile(pair)) {
    fans.push('xiao_si_xi');
  } else if (windPungs.length === 3) {
    fans.push('san_feng_ke');
  }

  if (dragonPungs.length === 3) {
    fans.push('da_san_yuan');
  } else if (dragonPungs.length === 2 && isDragonTile(pair)) {
    fans.push('xiao_san_yuan');
  } else if (dragonPungs.length === 2) {
    fans.push('shuang_jian_ke');
  } else if (dragonPungs.length === 1) {
    fans.push('jian_ke');
  }

  // 圈风刻 & 门风刻
  const prevalentTile = WIND_EAST + ctx.prevalentWind;
  const seatTile = WIND_EAST + ctx.seatWind;
  const hasQuanFeng = windPungs.some((s) => s.tile === prevalentTile);
  const hasMenFeng = windPungs.some((s) => s.tile === seatTile);
  if (hasQuanFeng) fans.push('quan_feng_ke');
  if (hasMenFeng) fans.push('men_feng_ke');

  // 5. All Pungs / Terminal & Honor Pungs / All Even Pungs
  if (pungs.length === 4) {
    fans.push('peng_peng_he');
    const allTerminals = pungs.every((s) => isTerminal(s.tile)) && isTerminal(pair);
    const allTermOrHonor = pungs.every((s) => isTerminalOrHonor(s.tile)) && isTerminalOrHonor(pair);
    const hasHonor = pungs.some((s) => isHonorTile(s.tile)) || isHonorTile(pair);
    const hasTerminal = pungs.some((s) => isTerminal(s.tile)) || isTerminal(pair);

    if (allTerminals) {
      fans.push('qing_yao_jiu');
    } else if (allTermOrHonor && hasHonor && hasTerminal) {
      fans.push('hun_yao_jiu');
    }

    const allEven =
      pungs.every((s) => isSuitTile(s.tile) && getRank(s.tile) % 2 === 0) &&
      isSuitTile(pair) &&
      getRank(pair) % 2 === 0;
    if (allEven) {
      fans.push('quan_shuang_ke');
    }
  }

  // 6. 全带幺 & 全带五
  const allSetsHaveYaoJiu =
    sets.every((s) => s.tiles.some(isTerminalOrHonor)) && isTerminalOrHonor(pair);
  if (allSetsHaveYaoJiu) {
    fans.push('quan_dai_yao');
  }

  const allSetsHaveFive =
    sets.every((s) => s.tiles.some((t) => isSuitTile(t) && getRank(t) === 5)) &&
    isSuitTile(pair) &&
    getRank(pair) === 5;
  if (allSetsHaveFive) {
    fans.push('quan_dai_wu');
  }

  // 7. 平和 (4 chows + suit pair)
  if (chows.length === 4 && isSuitTile(pair)) {
    fans.push('ping_he');
  }

  // 8. Kong fans
  if (kongs.length === 4) {
    fans.push('si_gang');
  } else if (kongs.length === 3) {
    fans.push('san_gang');
  } else if (kongs.length === 2) {
    if (anKongs.length === 2) fans.push('shuang_an_gang');
    else if (mingKongs.length === 2) fans.push('shuang_ming_gang');
    else {
      fans.push('an_gang');
      fans.push('ming_gang');
    }
  } else if (kongs.length === 1) {
    if (anKongs.length === 1) fans.push('an_gang');
    else fans.push('ming_gang');
  }

  // 9. Concealed pung fans
  if (concealedPungs.length === 4) fans.push('si_an_ke');
  else if (concealedPungs.length === 3) fans.push('san_an_ke');
  else if (concealedPungs.length === 2) fans.push('shuang_an_ke');

  // 10. Chow & Pung sequence/rank combination fans
  const preExcludes = new Set<FanId>();
  for (const f of fans) {
    for (const ex of FAN_MAP.get(f)?.excludes ?? []) preExcludes.add(ex);
  }
  const chowFans = evaluateChowFans(chows, pair, preExcludes);
  fans.push(...chowFans);

  const pungComboFans = evaluatePungComboFans(pungs);
  fans.push(...pungComboFans);

  // 11. 幺九刻 (per qualifying terminal or non-round/non-seat wind pung/kong)
  // Note: dragon pungs are covered by 箭刻/双箭刻/小三元/大三元; wind pungs when windPungs >= 3
  // are covered by 三风刻/小四喜/大四喜; prevalent/seat wind pungs are covered by 圈风刻/门风刻.
  // Any OTHER terminal (1/9) or guest wind pung still counts 幺九刻 (unless 大四喜/清幺九/混幺九/字一色/九莲宝灯).
  for (const p of pungs) {
    if (isTerminal(p.tile)) {
      fans.push('yao_jiu_ke');
    } else if (
      windPungs.length < 3 &&
      isWindTile(p.tile) &&
      p.tile !== prevalentTile &&
      p.tile !== seatTile
    ) {
      fans.push('yao_jiu_ke');
    }
  }

  // 12. 四归一 (4 copies of a tile kind in hand NOT in a kong)
  const tileTotal = countTileKinds(allTiles);
  const kongKinds = new Set(kongs.map((k) => k.tile));
  for (let k = 0; k < TOTAL_STANDARD_KINDS; k++) {
    if (tileTotal[k] === 4 && !kongKinds.has(k)) {
      fans.push('si_gui_yi');
    }
  }

  // 13. 门前清 / 不求人 / 全求人
  const hasOpenMeld = melds.some((m) => m.type !== 'an_kong');
  const allFourOpenMelds = melds.length === 4 && melds.every((m) => m.type !== 'an_kong');

  if (!hasOpenMeld) {
    if (ctx.isSelfDraw) fans.push('bu_qiu_ren');
    else fans.push('men_qian_qing');
  } else if (allFourOpenMelds && !ctx.isSelfDraw) {
    fans.push('quan_qiu_ren');
  }

  // 14. Wait type fans (边张 / 嵌张 / 单钓将) - only if strictly single wait!
  if (singleWait) {
    if (winTarget === 'pair') {
      fans.push('dan_diao_jiang');
    } else {
      const targetSet = sets[winTarget];
      if (targetSet && targetSet.kind === 'chow') {
        const startRank = getRank(targetSet.tile);
        const winRank = getRank(ctx.winTile);
        if (winRank === startRank + 1) {
          fans.push('qian_zhang');
        } else if ((startRank === 1 && winRank === 3) || (startRank === 7 && winRank === 7)) {
          fans.push('bian_zhang');
        }
      }
    }
  }

  // 15. Situational fans
  addSituationalFans(fans, ctx);

  return buildFinalResult(fans, ctx.flowerCount, 'standard');
}

function scoreKnittedStraightDecomp(
  knittedTiles: TileKind[],
  remSet: ParsedSet,
  pair: TileKind,
  melds: readonly SimpleMeld[],
  ctx: WinContext,
  singleWait: boolean,
  winTarget: 'knitted' | 'set' | 'pair'
): FanScoreResult {
  const fans: FanId[] = ['zu_he_long'];
  const allTiles: TileKind[] = [...knittedTiles, ...remSet.tiles, pair, pair];

  const hasWind = allTiles.some(isWindTile);
  const hasDragon = allTiles.some(isDragonTile);
  const hasHonor = hasWind || hasDragon;

  if (hasWind && hasDragon) fans.push('wu_men_qi');
  if (!hasHonor) fans.push('wu_zi');

  // Remaining set check
  if (remSet.kind === 'chow' && isSuitTile(pair)) {
    fans.push('ping_he');
  }

  if (remSet.kind === 'pung' || remSet.kind === 'kong') {
    if (isDragonTile(remSet.tile)) {
      fans.push('jian_ke');
    } else if (isWindTile(remSet.tile)) {
      const prevalentTile = WIND_EAST + ctx.prevalentWind;
      const seatTile = WIND_EAST + ctx.seatWind;
      let countedWind = false;
      if (remSet.tile === prevalentTile) {
        fans.push('quan_feng_ke');
        countedWind = true;
      }
      if (remSet.tile === seatTile) {
        fans.push('men_feng_ke');
        countedWind = true;
      }
      if (!countedWind) fans.push('yao_jiu_ke');
    } else if (isTerminal(remSet.tile)) {
      fans.push('yao_jiu_ke');
    }
  }

  if (remSet.kind === 'kong') {
    fans.push(remSet.concealed ? 'an_gang' : 'ming_gang');
  }

  // 四归一
  const tileTotal = countTileKinds(allTiles);
  for (let k = 0; k < TOTAL_STANDARD_KINDS; k++) {
    if (tileTotal[k] === 4 && !(remSet.kind === 'kong' && remSet.tile === k)) {
      fans.push('si_gui_yi');
    }
  }

  // 门前清 / 不求人
  const hasOpenMeld = melds.some((m) => m.type !== 'an_kong');
  if (!hasOpenMeld) {
    if (ctx.isSelfDraw) fans.push('bu_qiu_ren');
    else fans.push('men_qian_qing');
  }

  // Wait type (only on single wait)
  if (singleWait) {
    if (winTarget === 'pair') {
      fans.push('dan_diao_jiang');
    } else if (winTarget === 'set' && remSet.kind === 'chow') {
      const sr = getRank(remSet.tile);
      const wr = getRank(ctx.winTile);
      if (wr === sr + 1) fans.push('qian_zhang');
      else if ((sr === 1 && wr === 3) || (sr === 7 && wr === 7)) fans.push('bian_zhang');
    }
  }

  addSituationalFans(fans, ctx);
  return buildFinalResult(fans, ctx.flowerCount, 'knitted_straight');
}

/**
 * Full Chinese Official Mahjong (MCR) 81-Fan Scorer.
 * - `concealed` MUST include `ctx.winTile` (total concealed + melds*3 === 14).
 * - Flower tiles (`ctx.flowerCount`) do NOT count toward the 8-fan minimum; they add 1 fan each only once baseFan >= 8.
 */
export function scoreHand(
  concealed: readonly TileKind[],
  melds: readonly SimpleMeld[],
  ctx: WinContext
): FanScoreResult {
  const invalid: FanScoreResult = {
    valid: false,
    baseFan: 0,
    flowerFan: 0,
    totalFan: 0,
    meetsMinimum: false,
    fans: [],
    handType: 'invalid',
  };

  if (concealed.length + melds.length * 3 !== 14) return invalid;
  if (ctx.winTile < 0 || ctx.winTile >= TOTAL_STANDARD_KINDS) return invalid;
  for (const t of concealed) {
    if (t < 0 || t >= TOTAL_STANDARD_KINDS) return invalid;
  }
  for (const m of melds) {
    for (const t of m.tiles) {
      if (t < 0 || t >= TOTAL_STANDARD_KINDS) return invalid;
    }
  }
  const counts = countTileKinds(concealed);
  if (counts[ctx.winTile] <= 0) return invalid;

  // Validate no tile kind exceeds 4 total copies across concealed + melds
  const totalCopies = [...counts];
  for (const m of melds) {
    for (const t of m.tiles) {
      if (t >= 0 && t < TOTAL_STANDARD_KINDS) {
        totalCopies[t]++;
        if (totalCopies[t] > 4) return invalid;
      }
    }
  }

  // Determine single wait status
  let concealed13: TileKind[];
  if (ctx.concealedBeforeWin && ctx.concealedBeforeWin.length === concealed.length - 1) {
    concealed13 = [...ctx.concealedBeforeWin];
  } else {
    concealed13 = [...concealed];
    const wi = concealed13.indexOf(ctx.winTile);
    if (wi >= 0) concealed13.splice(wi, 1);
  }
  const singleWait = countWaitingKinds(concealed13, melds) === 1;

  const results: FanScoreResult[] = [];

  // ============ 1. Special Hands (when melds.length === 0) ============
  if (melds.length === 0) {
    // 十三幺
    if (isThirteenOrphans(counts)) {
      const fans: FanId[] = ['shi_san_yao'];
      addSituationalFans(fans, ctx);
      results.push(buildFinalResult(fans, ctx.flowerCount, 'thirteen_orphans'));
    }

    // 七对 & 连七对
    if (isSevenPairs(counts)) {
      const fans: FanId[] = [];
      const pairKinds: TileKind[] = [];
      for (let i = 0; i < TOTAL_STANDARD_KINDS; i++) {
        if (counts[i] === 2) pairKinds.push(i);
        else if (counts[i] === 4) {
          pairKinds.push(i, i);
          fans.push('si_gui_yi');
        }
      }

      // Check 连七对 (7 distinct consecutive ranks in same suit)
      const isShifted7 =
        pairKinds.length === 7 &&
        isSuitTile(pairKinds[0]) &&
        pairKinds.every((k, idx) => idx === 0 || (getSuitIndex(k) === getSuitIndex(pairKinds[0]) && k === pairKinds[idx - 1] + 1));

      if (isShifted7) {
        fans.push('lian_qi_dui');
      } else {
        fans.push('qi_dui');
      }

      evaluateTilePropertyFans(concealed, fans);
      addSituationalFans(fans, ctx);
      results.push(buildFinalResult(fans, ctx.flowerCount, 'seven_pairs'));
    }

    // 七星不靠 & 全不靠
    const kh = checkKnittedHonors(counts);
    if (kh) {
      const fans: FanId[] = [kh.type];
      if (kh.type === 'quan_bu_kao' && kh.hasFullKnittedStraight) {
        fans.push('zu_he_long');
      }
      addSituationalFans(fans, ctx);
      results.push(buildFinalResult(fans, ctx.flowerCount, 'knitted_honors'));
    }
  }

  // ============ 2. 组合龙 (Knitted Straight) ============
  if (melds.length <= 1) {
    const fixedSets = melds.map(meldToParsedSet);
    for (const perm of KNITTED_SUIT_PERMS) {
      const kTiles = getKnittedTilesForPerm(perm);
      if (!kTiles.every((t) => counts[t] >= 1)) continue;

      const remCounts = [...counts];
      for (const t of kTiles) remCounts[t]--;

      for (let p = 0; p < TOTAL_STANDARD_KINDS; p++) {
        if (remCounts[p] < 2) continue;
        remCounts[p] -= 2;

        const subSetsList: ParsedSet[][] = [];
        extractSets(remCounts, 0, [], subSetsList);

        for (const subSets of subSetsList) {
          const allSets = [...fixedSets, ...subSets];
          if (allSets.length !== 1) continue;
          const theSet = allSets[0];

          // Try winTarget placements
          if (kTiles.includes(ctx.winTile)) {
            results.push(
              scoreKnittedStraightDecomp(kTiles, theSet, p, melds, ctx, singleWait, 'knitted')
            );
          }
          if (p === ctx.winTile) {
            results.push(
              scoreKnittedStraightDecomp(kTiles, theSet, p, melds, ctx, singleWait, 'pair')
            );
          }
          if (subSets.length === 1 && subSets[0].tiles.includes(ctx.winTile)) {
            const setCopy: ParsedSet = {
              ...subSets[0],
              concealed: ctx.isSelfDraw ? true : subSets[0].kind !== 'pung',
            };
            results.push(
              scoreKnittedStraightDecomp(kTiles, setCopy, p, melds, ctx, singleWait, 'set')
            );
          }
        }

        remCounts[p] += 2;
      }
    }
  }

  // ============ 3. Standard 4-Set + 1-Pair Decompositions ============
  const openSets = melds.map(meldToParsedSet);
  for (let p = 0; p < TOTAL_STANDARD_KINDS; p++) {
    if (counts[p] < 2) continue;
    counts[p] -= 2;

    const concealedSetsList: ParsedSet[][] = [];
    extractSets(counts, 0, [], concealedSetsList);

    for (const cSets of concealedSetsList) {
      if (cSets.length + openSets.length !== 4) continue;

      // Enumerate which concealed part received ctx.winTile
      if (p === ctx.winTile) {
        const allSets = [...openSets, ...cSets.map((s) => ({ ...s }))];
        results.push(
          scoreStandardDecomp(
            { sets: allSets, pair: p, winTarget: 'pair' },
            concealed,
            melds,
            ctx,
            singleWait
          )
        );
      }

      const triedSetKeys = new Set<string>();
      for (let i = 0; i < cSets.length; i++) {
        if (!cSets[i].tiles.includes(ctx.winTile)) continue;
        const key = `${cSets[i].kind}:${cSets[i].tile}`;
        if (triedSetKeys.has(key)) continue;
        triedSetKeys.add(key);

        const clonedCSets = cSets.map((s, idx) => {
          if (idx === i && !ctx.isSelfDraw && s.kind === 'pung') {
            return { ...s, concealed: false, completedByDiscard: true };
          }
          return { ...s };
        });
        const allSets = [...openSets, ...clonedCSets];
        results.push(
          scoreStandardDecomp(
            { sets: allSets, pair: p, winTarget: openSets.length + i },
            concealed,
            melds,
            ctx,
            singleWait
          )
        );
      }
    }

    counts[p] += 2;
  }

  if (results.length === 0) return invalid;

  // Official MCR 无番和 rule: 无番和 (8 fan) only applies when NO valid decomposition produces
  // any non-flower pattern fan. If another decomposition has genuine pattern fans, exclude 无番和 results.
  const nonWuFanResults = results.filter((r) => !r.fans.some((f) => f.id === 'wu_fan_he'));
  const pool = nonWuFanResults.length > 0 ? nonWuFanResults : results;

  // 就高不就低原则: prefer decompositions meeting 8-fan minimum, then highest totalFan
  pool.sort(
    (a, b) =>
      Number(b.meetsMinimum) - Number(a.meetsMinimum) ||
      b.totalFan - a.totalFan ||
      b.baseFan - a.baseFan
  );
  return pool[0];
}
