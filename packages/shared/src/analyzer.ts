import { FAN_MAP, type FanId } from './fanCatalog.js';
import { getKnittedTilesForPerm, scoreHand } from './scorer.js';
import {
  calculateSevenPairsShanten,
  calculateShanten,
  calculateStandardShanten,
  calculateThirteenOrphansShanten,
  countMeldTiles,
  evalStandardNoPair,
  findTenpaiWaits,
  analyzeDiscardTenpai,
  type DiscardTenpaiOption,
  type ShantenBreakdown,
  type WaitTileDetail,
} from './shanten.js';
import {
  countTileKinds,
  getRank,
  getSuitIndex,
  isDragonTile,
  isHonorTile,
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
import type { FanScoreResult, SimpleMeld, Wind } from './types.js';

export interface PublicBoardInput {
  concealed: readonly TileKind[];
  melds: readonly SimpleMeld[];
  flowerCount: number;
  prevalentWind: Wind;
  seatWind: Wind;
  /** Strictly public visible counts (self hand + all melds + all discards) */
  visibleCounts: readonly number[];
  /** Optional newly drawn tile kind during self turn (enables direct self-Hu recommendation) */
  drawnTile?: TileKind | null;
  /** Optional authoritative self-Hu result from server (captures 杠上开花/妙手回春/和绝张) */
  selfHuResult?: FanScoreResult | null;
}

export interface ConfirmedFanItem {
  id: FanId;
  name: string;
  points: number;
  count: number;
}

export interface PotentialTrend {
  id: FanId;
  name: string;
  points: number;
  reason: string;
}

export interface LiveHandAnalysis {
  shanten: ShantenBreakdown;
  confirmedFans: ConfirmedFanItem[];
  confirmedFanTotal: number;
  flowerCount: number;
  neededForEight: number;
  potentialTrends: PotentialTrend[];
  /** Populated when hand has 13 tiles (after discard / waiting) */
  waits: WaitTileDetail[];
  /** Populated when hand has 14 tiles (during player's turn) */
  discardTenpaiOptions: DiscardTenpaiOption[];
  /** Fan IDs relevant to current hand (for 81-fan encyclopedia quick filter) */
  relevantFanIds: FanId[];
}

export interface KeyDrawTile {
  tileKind: TileKind;
  remaining: number;
}

export interface StrategyRecommendation {
  id: string;
  title: string;
  tag: '最快听牌' | '稳达8番' | '高番路线';
  targetFans: string[];
  /** Canonical FanIds referenced by this route (primary target fan first) for inline encyclopedia lookup */
  targetFanIds: FanId[];
  estimatedFan: number;
  shanten: number;
  recommendedDiscards: TileKind[];
  keyDraws: KeyDrawTile[];
  totalKeyDrawRemaining: number;
  explanation: string;
}

const SUIT_NAMES = ['万', '筒', '条'];

function toValidFanIds(ids: readonly string[]): FanId[] {
  const result: FanId[] = [];
  const seen = new Set<string>();
  for (const id of ids) {
    if (!seen.has(id) && FAN_MAP.has(id as FanId)) {
      seen.add(id);
      result.push(id as FanId);
    }
  }
  return result;
}

/**
 * Helper: Build visible counts array (length 34) strictly from public information + own concealed hand.
 */
export function buildVisibleCounts(
  myConcealed: readonly TileKind[],
  allMelds: readonly (readonly TileKind[])[],
  allDiscards: readonly TileKind[]
): number[] {
  const counts = new Array<number>(TOTAL_STANDARD_KINDS).fill(0);
  for (const k of myConcealed) {
    if (k >= 0 && k < TOTAL_STANDARD_KINDS) counts[k]++;
  }
  for (const meldTiles of allMelds) {
    for (const k of meldTiles) {
      if (k >= 0 && k < TOTAL_STANDARD_KINDS) counts[k]++;
    }
  }
  for (const k of allDiscards) {
    if (k >= 0 && k < TOTAL_STANDARD_KINDS) counts[k]++;
  }
  return counts;
}

/** Real-time hand analysis for beginners (works for both 13-tile and 14-tile hands). */
export function analyzeCurrentHand(input: PublicBoardInput): LiveHandAnalysis {
  const { concealed, melds, flowerCount, prevalentWind, seatWind, visibleCounts } = input;
  const counts = countTileKinds(concealed);
  const shanten = calculateShanten(concealed, melds.length, melds);

  const confirmedFans: ConfirmedFanItem[] = [];
  const relevantSet = new Set<FanId>();

  const addConfirmed = (id: FanId, count = 1) => {
    const def = FAN_MAP.get(id);
    if (!def || count <= 0) return;
    confirmedFans.push({ id, name: def.name, points: def.points, count });
    relevantSet.add(id);
  };

  // 1. Flowers do NOT count toward the 8-fan minimum; keep relevant for encyclopedia filter only
  if (flowerCount > 0) {
    relevantSet.add('hua_pai');
  }

  // 2. Collect all confirmed pungs/kongs (from melds or 3+ in concealed)
  const prevalentTile = WIND_EAST + prevalentWind;
  const seatTile = WIND_EAST + seatWind;

  let dragonPungs = 0;
  let dragonPairs = 0;
  let windPungs = 0;
  let windPairs = 0;
  let hasQuanFeng = false;
  let hasMenFeng = false;
  let anKongs = 0;
  let mingKongs = 0;
  let concealedPungs = 0;
  let terminalPungs = 0;
  let guestWindPungs = 0;

  for (const m of melds) {
    const k = m.tiles[0];
    if (m.type === 'an_kong') {
      anKongs++;
      concealedPungs++;
    } else if (m.type === 'ming_kong' || m.type === 'add_kong') {
      mingKongs++;
    }
    if (m.type !== 'chi') {
      if (isDragonTile(k)) dragonPungs++;
      else if (isWindTile(k)) {
        windPungs++;
        if (k === prevalentTile) hasQuanFeng = true;
        if (k === seatTile) hasMenFeng = true;
        if (k !== prevalentTile && k !== seatTile) guestWindPungs++;
      } else if (isTerminal(k)) {
        terminalPungs++;
      }
    }
  }

  for (let k = 0; k < TOTAL_STANDARD_KINDS; k++) {
    if (counts[k] >= 3) {
      concealedPungs++;
      if (isDragonTile(k)) dragonPungs++;
      else if (isWindTile(k)) {
        windPungs++;
        if (k === prevalentTile) hasQuanFeng = true;
        if (k === seatTile) hasMenFeng = true;
        if (k !== prevalentTile && k !== seatTile) guestWindPungs++;
      } else if (isTerminal(k)) {
        terminalPungs++;
      }
    } else if (counts[k] === 2) {
      if (isDragonTile(k)) dragonPairs++;
      else if (isWindTile(k)) windPairs++;
    }
  }

  if (dragonPungs >= 3) addConfirmed('da_san_yuan');
  else if (dragonPungs === 2 && dragonPairs >= 1) addConfirmed('xiao_san_yuan');
  else if (dragonPungs === 2) addConfirmed('shuang_jian_ke');
  else if (dragonPungs === 1) addConfirmed('jian_ke');

  if (windPungs >= 4) addConfirmed('da_si_xi');
  else if (windPungs === 3 && windPairs >= 1) addConfirmed('xiao_si_xi');
  else if (windPungs === 3) addConfirmed('san_feng_ke');

  if (windPungs < 4) {
    if (hasQuanFeng) addConfirmed('quan_feng_ke');
    if (hasMenFeng) addConfirmed('men_feng_ke');
  }

  const totalKongs = anKongs + mingKongs;
  if (totalKongs >= 4) addConfirmed('si_gang');
  else if (totalKongs === 3) addConfirmed('san_gang');
  else if (anKongs === 2) addConfirmed('shuang_an_gang');
  else if (mingKongs === 2) addConfirmed('shuang_ming_gang');
  else {
    if (anKongs === 1) addConfirmed('an_gang');
    if (mingKongs === 1) addConfirmed('ming_gang');
  }

  if (concealedPungs >= 4) addConfirmed('si_an_ke');
  else if (concealedPungs === 3) addConfirmed('san_an_ke');
  else if (concealedPungs === 2 && anKongs < 2) addConfirmed('shuang_an_ke');

  const yaoJiuCount = terminalPungs + (windPungs < 3 ? guestWindPungs : 0);
  if (yaoJiuCount > 0 && windPungs < 4) {
    addConfirmed('yao_jiu_ke', yaoJiuCount);
  }

  const hasOpenMeld = melds.some((m) => m.type !== 'an_kong');
  if (!hasOpenMeld && concealedPungs < 4) {
    addConfirmed('men_qian_qing');
    relevantSet.add('bu_qiu_ren');
  }

  // Confirmed non-flower base fan total (flowers do not count toward 8-fan minimum)
  const confirmedFanTotal = confirmedFans.reduce((sum, f) => sum + f.points * f.count, 0);
  const neededForEight = Math.max(0, 8 - confirmedFanTotal);

  // 3. Detect potential trends
  const potentialTrends: PotentialTrend[] = [];
  const allTiles: TileKind[] = [...concealed];
  for (const m of melds) {
    for (let i = 0; i < Math.min(3, m.tiles.length); i++) allTiles.push(m.tiles[i]);
  }

  const suitCounts = [0, 0, 0];
  let honorCount = 0;
  let simpleCount = 0;
  let termOrHonorCount = 0;
  for (const t of allTiles) {
    if (isSuitTile(t)) {
      suitCounts[getSuitIndex(t)]++;
      if (isSimple(t)) simpleCount++;
    } else if (isHonorTile(t)) {
      honorCount++;
    }
    if (isTerminalOrHonor(t)) termOrHonorCount++;
  }

  const openTilesAll = melds.flatMap((m) => m.tiles);
  const addTrend = (id: FanId, reason: string) => {
    const def = FAN_MAP.get(id);
    if (!def) return;
    potentialTrends.push({ id, name: def.name, points: def.points, reason });
    relevantSet.add(id);
  };

  // Respect open meld suit constraints before recommending 清一色 / 混一色
  let bestFlushSuit = -1;
  let bestFlushType: 'qing_yi_se' | 'hun_yi_se' | null = null;
  let bestFlushTotal = 0;
  for (let s = 0; s < 3; s++) {
    const openOkFull = openTilesAll.every((t) => isSuitTile(t) && getSuitIndex(t) === s);
    const openOkHalf = openTilesAll.every(
      (t) => isHonorTile(t) || (isSuitTile(t) && getSuitIndex(t) === s)
    );
    if (openOkFull && suitCounts[s] >= 9 && honorCount === 0 && suitCounts[s] > bestFlushTotal) {
      bestFlushSuit = s;
      bestFlushType = 'qing_yi_se';
      bestFlushTotal = suitCounts[s];
    } else if (
      openOkHalf &&
      suitCounts[s] + honorCount >= 10 &&
      suitCounts[s] >= 6 &&
      suitCounts[s] + honorCount > bestFlushTotal
    ) {
      bestFlushSuit = s;
      bestFlushType = 'hun_yi_se';
      bestFlushTotal = suitCounts[s] + honorCount;
    }
  }
  if (bestFlushSuit >= 0 && bestFlushType === 'qing_yi_se') {
    addTrend('qing_yi_se', `${SUIT_NAMES[bestFlushSuit]}字牌已达 ${suitCounts[bestFlushSuit]} 张，极有机会冲清一色`);
  } else if (bestFlushSuit >= 0 && bestFlushType === 'hun_yi_se') {
    addTrend(
      'hun_yi_se',
      `${SUIT_NAMES[bestFlushSuit]} + 字牌共 ${suitCounts[bestFlushSuit] + honorCount} 张，稳做混一色`
    );
  }

  // 全求人 (4 open melds, no an_kong)
  if (melds.length === 4 && melds.every((m) => m.type !== 'an_kong')) {
    addTrend('quan_qiu_ren', '已全副露 4 组，单钓别家点炮即计全求人（6番）');
  }

  // 七对 (pure self-draw, no chi/pong: require >=5 pairs [<=1 shanten], or 4 pairs when standard shape is worse)
  if (
    melds.length === 0 &&
    (shanten.sevenPairs <= 1 ||
      (shanten.sevenPairs === 2 &&
        (shanten.sevenPairs < shanten.standard || shanten.standard >= 3)))
  ) {
    const pairs = counts.reduce((acc, c) => acc + Math.floor(c / 2), 0);
    addTrend('qi_dui', `已有 ${pairs} 个对子（七对 ${shanten.sevenPairs} 向听，纯自摸进张）`);
  }

  // 碰碰和
  const hasChiMeld = melds.some((m) => m.type === 'chi');
  const pairAndPungGroups =
    melds.filter((m) => m.type !== 'chi').length +
    counts.reduce((acc, c) => acc + (c >= 2 ? 1 : 0), 0);
  if (!hasChiMeld && pairAndPungGroups >= 4) {
    addTrend('peng_peng_he', `刻子与对子共 ${pairAndPungGroups} 组，适合碰碰和`);
  }

  // 断幺
  const openHasTermOrHonor = melds.some((m) => m.tiles.some(isTerminalOrHonor));
  if (!openHasTermOrHonor && simpleCount >= 10) {
    addTrend('duan_yao', `中张牌（2~8）已达 ${simpleCount} 张，可搭配断幺凑番`);
  }

  // 全带幺 (use real outside-hand shanten instead of raw tile count so normal mid-tile hands don't false-trigger)
  if (
    termOrHonorCount >= 6 &&
    melds.every((m) => m.tiles.some(isTerminalOrHonor)) &&
    outsideHandShanten(counts, melds.length) <= 2
  ) {
    addTrend('quan_dai_yao', `全带幺仅 ${outsideHandShanten(counts, melds.length)} 向听，幺九与字牌结构完整`);
  }

  // 清龙 (include open chi melds in the target suit & verify at most 1 non-dragon open meld)
  for (let s = 0; s < 3; s++) {
    const dragonTargets: [TileKind, TileKind, TileKind][] = [
      [makeSuitTile(s, 1), makeSuitTile(s, 2), makeSuitTile(s, 3)],
      [makeSuitTile(s, 4), makeSuitTile(s, 5), makeSuitTile(s, 6)],
      [makeSuitTile(s, 7), makeSuitTile(s, 8), makeSuitTile(s, 9)],
    ];
    let matchedMelds = 0;
    const rankPresent = new Set<number>();
    for (const tc of dragonTargets) {
      if (
        melds.some((m) => {
          if (m.type !== 'chi' || m.tiles.length < 3) return false;
          const sorted = [...m.tiles].sort((a, b) => a - b);
          return sorted[0] === tc[0] && sorted[1] === tc[1] && sorted[2] === tc[2];
        })
      ) {
        matchedMelds++;
        for (const t of tc) rankPresent.add(getRank(t));
      }
    }
    if (melds.length - matchedMelds > 1) continue;
    for (let r = 1; r <= 9; r++) {
      if (counts[makeSuitTile(s, r)] > 0) rankPresent.add(r);
    }
    if (rankPresent.size >= 6) {
      addTrend('qing_long', `${SUIT_NAMES[s]}已凑齐 ${rankPresent.size}/9 种序数，有望做清龙`);
      break;
    }
  }

  // 组合龙 / 全不靠 / 十三幺 (pure self-draw core tiles -> stricter threshold than callable hands)
  if (melds.length <= 1 && shanten.knittedStraight <= 2) {
    let maxKnittedPresent = 0;
    for (const perm of KNITTED_SUIT_PERMS) {
      const present = getKnittedTilesForPerm(perm).filter((t) => counts[t] > 0).length;
      if (present > maxKnittedPresent) maxKnittedPresent = present;
    }
    if (
      maxKnittedPresent >= 7 &&
      (shanten.knittedStraight <= 1 || shanten.knittedStraight <= shanten.standard)
    ) {
      addTrend(
        'zu_he_long',
        `组合龙已齐 ${maxKnittedPresent}/9 张（${shanten.knittedStraight} 向听），适合作为 12 番主力`
      );
    }
  }
  if (
    melds.length === 0 &&
    (shanten.knittedHonors <= 2 || (shanten.knittedHonors === 3 && shanten.standard >= 4))
  ) {
    addTrend('quan_bu_kao', `全不靠仅 ${shanten.knittedHonors} 向听，烂牌翻盘利器`);
  }
  if (
    melds.length === 0 &&
    (shanten.thirteenOrphans <= 2 || (shanten.thirteenOrphans === 3 && shanten.standard >= 4))
  ) {
    addTrend('shi_san_yao', `十三幺仅 ${shanten.thirteenOrphans} 向听！`);
  }

  // 五门齐 (require real structure in all 5 groups — at least a pair/meld or >=2 tiles per group — not random singletons)
  let windTileCount = 0;
  let dragonTileCount = 0;
  for (const t of allTiles) {
    if (isWindTile(t)) windTileCount++;
    else if (isDragonTile(t)) dragonTileCount++;
  }
  const hasWindPairOrMeld =
    melds.some((m) => isWindTile(m.tiles[0])) ||
    [27, 28, 29, 30].some((k) => counts[k] >= 2);
  const hasDragonPairOrMeld =
    melds.some((m) => isDragonTile(m.tiles[0])) ||
    [31, 32, 33].some((k) => counts[k] >= 2);
  if (
    suitCounts[0] >= 2 &&
    suitCounts[1] >= 2 &&
    suitCounts[2] >= 2 &&
    windTileCount >= 2 &&
    dragonTileCount >= 2 &&
    (hasWindPairOrMeld || hasDragonPairOrMeld)
  ) {
    addTrend('wu_men_qi', '万筒条风箭五门均具雏形，可结合刻子/顺子凑 6 番五门齐');
  }

  // 4. Tenpai / wait analysis
  const waitCtx = { prevalentWind, seatWind, flowerCount, visibleCounts };
  let waits: WaitTileDetail[] = [];
  let discardTenpaiOptions: DiscardTenpaiOption[] = [];

  if (concealed.length + melds.length * 3 === 13) {
    if (shanten.shanten <= 0) {
      waits = findTenpaiWaits(concealed, melds, waitCtx);
      for (const w of waits) {
        for (const f of w.discardScore.fans) relevantSet.add(f.id as FanId);
      }
    }
  } else if (concealed.length + melds.length * 3 === 14) {
    discardTenpaiOptions = analyzeDiscardTenpai(concealed, melds, waitCtx);
    for (const opt of discardTenpaiOptions) {
      for (const w of opt.waits) {
        for (const f of w.discardScore.fans) relevantSet.add(f.id as FanId);
      }
    }
  }

  return {
    shanten,
    confirmedFans,
    confirmedFanTotal,
    flowerCount,
    neededForEight,
    potentialTrends: potentialTrends.slice(0, 5),
    waits,
    discardTenpaiOptions,
    relevantFanIds: Array.from(relevantSet),
  };
}

/**
 * Compute effective draws (ukeire) for a 13-tile hand using a custom shanten function,
 * strictly using visibleCounts (no peeking at hidden wall or opponent hands!).
 */
function findEffectiveDraws(
  concealed13: readonly TileKind[],
  shantenFn: (counts: number[]) => number,
  visibleCounts: readonly number[]
): { currentShanten: number; draws: KeyDrawTile[]; totalRemaining: number } {
  const counts = countTileKinds(concealed13);
  const currentShanten = shantenFn(counts);
  const draws: KeyDrawTile[] = [];
  let totalRemaining = 0;

  for (let k = 0; k < TOTAL_STANDARD_KINDS; k++) {
    const remaining = Math.max(0, 4 - (visibleCounts[k] ?? 0));
    if (remaining === 0) continue;
    counts[k]++;
    const nextSh = shantenFn(counts);
    counts[k]--;
    if (nextSh < currentShanten) {
      draws.push({ tileKind: k, remaining });
      totalRemaining += remaining;
    }
  }

  draws.sort((a, b) => b.remaining - a.remaining || a.tileKind - b.tileKind);
  return { currentShanten, draws, totalRemaining };
}

/**
 * Given a 13- or 14-tile hand and a custom shanten function, finds the best 1~2 discards
 * and resulting effective draws. Optional `discardPriority(k)` breaks ties (higher = discard earlier).
 */
function evaluateRouteWithShantenFn(
  concealed: readonly TileKind[],
  shantenFn: (counts: number[]) => number,
  visibleCounts: readonly number[],
  discardPriority?: (k: TileKind) => number
): {
  bestShanten: number;
  recommendedDiscards: TileKind[];
  keyDraws: KeyDrawTile[];
  totalKeyDrawRemaining: number;
} {
  if (concealed.length % 3 === 1) {
    // 13-tile hand (not discarding right now)
    const { currentShanten, draws, totalRemaining } = findEffectiveDraws(
      concealed,
      shantenFn,
      visibleCounts
    );
    return {
      bestShanten: currentShanten,
      recommendedDiscards: [],
      keyDraws: draws.slice(0, 6),
      totalKeyDrawRemaining: totalRemaining,
    };
  }

  // 14-tile hand: try each unique discard
  const unique = Array.from(new Set(concealed));
  interface Cand {
    discard: TileKind;
    shanten: number;
    draws: KeyDrawTile[];
    totalRemaining: number;
    priority: number;
  }
  const cands: Cand[] = [];

  for (const d of unique) {
    const rem = [...concealed];
    rem.splice(rem.indexOf(d), 1);
    const { currentShanten, draws, totalRemaining } = findEffectiveDraws(
      rem,
      shantenFn,
      visibleCounts
    );
    cands.push({
      discard: d,
      shanten: currentShanten,
      draws,
      totalRemaining,
      priority: discardPriority ? discardPriority(d) : 0,
    });
  }

  cands.sort(
    (a, b) =>
      Number(b.totalRemaining > 0) - Number(a.totalRemaining > 0) ||
      a.shanten - b.shanten ||
      b.totalRemaining - a.totalRemaining ||
      b.priority - a.priority ||
      a.discard - b.discard
  );

  const best = cands[0];
  if (!best) {
    return { bestShanten: 8, recommendedDiscards: [], keyDraws: [], totalKeyDrawRemaining: 0 };
  }
  const recommendedDiscards = cands
    .filter((c) => c.shanten === best.shanten && (best.totalRemaining === 0 || c.totalRemaining > 0))
    .slice(0, 2)
    .map((c) => c.discard);

  return {
    bestShanten: best.shanten,
    recommendedDiscards,
    keyDraws: best.draws.slice(0, 6),
    totalKeyDrawRemaining: best.totalRemaining,
  };
}

/** Restricted shanten: only tiles satisfying `allow(tile)` may be kept; other tiles are treated as dead. */
function filteredStandardShanten(
  counts: readonly number[],
  openMelds: number,
  allow: (k: TileKind) => boolean,
  meldTileCounts?: readonly number[]
): number {
  const filtered = new Array<number>(TOTAL_STANDARD_KINDS).fill(0);
  for (let k = 0; k < TOTAL_STANDARD_KINDS; k++) {
    if (allow(k)) filtered[k] = counts[k];
  }
  return calculateStandardShanten(filtered, openMelds, meldTileCounts);
}

/** Half-flush (混一色) exact shanten: requires at least 1 honor pair or honor pung if no honor is already in open melds. */
function halfFlushShanten(
  counts: readonly number[],
  openMelds: number,
  suit: number,
  openHasHonor: boolean,
  meldTileCounts?: readonly number[]
): number {
  const filtered = new Array<number>(TOTAL_STANDARD_KINDS).fill(0);
  for (let k = 0; k < TOTAL_STANDARD_KINDS; k++) {
    if (isHonorTile(k) || (isSuitTile(k) && getSuitIndex(k) === suit)) {
      filtered[k] = counts[k];
    }
  }
  if (openHasHonor) {
    return calculateStandardShanten(filtered, openMelds, meldTileCounts);
  }

  let best = 8;
  let checkedZeroPair = false;
  // Option A: winning hand uses an honor tile (27..33) as the pair
  for (let h = 27; h < TOTAL_STANDARD_KINDS; h++) {
    const have = filtered[h];
    if (have >= 2) {
      // If holding all 4 copies of an honor, the remaining 2 cannot form a pung (no 5th copy exists)
      const removeForEval = have >= 4 ? have : 2;
      filtered[h] -= removeForEval;
      const sh = evalStandardNoPair(filtered, openMelds) - 1;
      if (sh < best) best = sh;
      filtered[h] += removeForEval;
    } else if (have === 1) {
      filtered[h] -= 1;
      const sh = evalStandardNoPair(filtered, openMelds);
      if (sh < best) best = sh;
      filtered[h] += 1;
    } else if (!checkedZeroPair) {
      checkedZeroPair = true;
      const sh = evalStandardNoPair(filtered, openMelds) + 1;
      if (sh < best) best = sh;
    }
  }

  // Option B: winning hand uses an honor tile (27..33) as a pung (meld)
  if (openMelds < 4) {
    let checkedZeroPung = false;
    for (let h = 27; h < TOTAL_STANDARD_KINDS; h++) {
      const used = Math.min(3, filtered[h]);
      if (used === 0) {
        if (checkedZeroPung) continue;
        checkedZeroPung = true;
      }
      const missing = 3 - used;
      // If holding 4 copies of h, the 4th copy cannot form a pair (no 5th copy exists)
      const removeForEval = filtered[h] >= 4 ? filtered[h] : used;
      filtered[h] -= removeForEval;
      const sh = calculateStandardShanten(filtered, openMelds + 1, meldTileCounts) + missing;
      if (sh < best) best = sh;
      filtered[h] += removeForEval;
    }
  }

  return best;
}

const KNITTED_SUIT_PERMS: readonly [number, number, number][] = [
  [1, 2, 3],
  [1, 3, 2],
  [2, 1, 3],
  [2, 3, 1],
  [3, 1, 2],
  [3, 2, 1],
];

/** Max copies of tileKind obtainable from hand + unseen pool (strictly public info). */
function maxObtainableCopies(
  k: TileKind,
  concealedCounts: readonly number[],
  visibleCounts: readonly number[]
): number {
  return (concealedCounts[k] ?? 0) + Math.max(0, 4 - (visibleCounts[k] ?? 0));
}

/** Check if target 3 fixed chows are still obtainable given publicly visible dead tiles. */
function isFixedThreeChowsObtainable(
  concealedCounts: readonly number[],
  melds: readonly SimpleMeld[],
  targetChows: readonly [TileKind, TileKind, TileKind][],
  visibleCounts: readonly number[]
): boolean {
  const usedOpenIdx = new Set<number>();
  const reqCounts = new Map<TileKind, number>();

  for (const tc of targetChows) {
    let matchedIdx = -1;
    for (let i = 0; i < melds.length; i++) {
      if (usedOpenIdx.has(i)) continue;
      const m = melds[i];
      if (m.type !== 'chi' || m.tiles.length < 3) continue;
      const sorted = [...m.tiles].sort((a, b) => a - b);
      if (sorted[0] === tc[0] && sorted[1] === tc[1] && sorted[2] === tc[2]) {
        matchedIdx = i;
        break;
      }
    }
    if (matchedIdx >= 0) {
      usedOpenIdx.add(matchedIdx);
    } else {
      for (const t of tc) {
        reqCounts.set(t, (reqCounts.get(t) ?? 0) + 1);
      }
    }
  }

  if (melds.length - usedOpenIdx.size > 1) return false;

  for (const [t, needed] of reqCounts.entries()) {
    if (maxObtainableCopies(t, concealedCounts, visibleCounts) < needed) {
      return false;
    }
  }
  return true;
}

/** Check if a specific 组合龙 permutation has all 9 required tiles still obtainable. */
function isKnittedPermObtainable(
  perm: readonly [number, number, number],
  concealedCounts: readonly number[],
  visibleCounts: readonly number[]
): boolean {
  const kTiles = getKnittedTilesForPerm(perm);
  return kTiles.every((t) => maxObtainableCopies(t, concealedCounts, visibleCounts) >= 1);
}

/** Shanten for 组合龙 restricted to still-obtainable permutations. */
function obtainableKnittedStraightShanten(
  counts: readonly number[],
  openMelds: number,
  obtainablePerms: readonly [number, number, number][]
): number {
  if (openMelds > 1 || obtainablePerms.length === 0) return 99;
  let best = 99;
  for (const perm of obtainablePerms) {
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

/** Return the knitted permutations where 全不靠 / 七星不靠 is still obtainable (>= 14 distinct obtainable tiles with >= 5 honors). */
function getObtainableKnittedHonorsPerms(
  concealedCounts: readonly number[],
  visibleCounts: readonly number[]
): [number, number, number][] {
  let obtainableHonors = 0;
  for (let h = 27; h < TOTAL_STANDARD_KINDS; h++) {
    if (maxObtainableCopies(h, concealedCounts, visibleCounts) >= 1) obtainableHonors++;
  }
  if (obtainableHonors < 5) return [];
  const perms: [number, number, number][] = [];
  for (const perm of KNITTED_SUIT_PERMS) {
    const kTiles = getKnittedTilesForPerm(perm);
    let obtainableSuit = 0;
    for (const t of kTiles) {
      if (maxObtainableCopies(t, concealedCounts, visibleCounts) >= 1) obtainableSuit++;
    }
    if (obtainableHonors + obtainableSuit >= 14) {
      perms.push(perm);
    }
  }
  return perms;
}

/** Shanten for 全不靠 / 七星不靠 restricted to still-obtainable knitted permutations. */
function obtainableKnittedHonorsShanten(
  counts: readonly number[],
  obtainablePerms: readonly [number, number, number][]
): number {
  if (obtainablePerms.length === 0) return 99;
  let honorUnique = 0;
  for (let i = 27; i < 34; i++) {
    if (counts[i] >= 1) honorUnique++;
  }
  let best = 99;
  for (const perm of obtainablePerms) {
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

/** Check if 十三幺 is still obtainable (all 13 kinds obtainable >= 1, and at least one obtainable >= 2 for the pair). */
function canObtainThirteenOrphans(
  concealedCounts: readonly number[],
  visibleCounts: readonly number[]
): boolean {
  let hasPairCandidate = false;
  for (const k of THIRTEEN_ORPHANS_KINDS) {
    const maxCap = maxObtainableCopies(k, concealedCounts, visibleCounts);
    if (maxCap < 1) return false;
    if (maxCap >= 2) hasPairCandidate = true;
  }
  return hasPairCandidate;
}

/** Pung-only (碰碰和) shanten */
function allPungsShanten(
  counts: readonly number[],
  openMelds: number,
  meldTileCounts?: readonly number[]
): number {
  let pungs = openMelds;
  let pairs = 0;
  let validSingles = 0;
  for (let k = 0; k < TOTAL_STANDARD_KINDS; k++) {
    if (counts[k] >= 3) pungs++;
    else if (counts[k] === 2) pairs++;
    else if (counts[k] === 1 && counts[k] + (meldTileCounts?.[k] ?? 0) < 4) validSingles++;
  }
  const hasPair = pairs > 0 ? 1 : 0;
  const cappedPungs = Math.min(4, pungs);
  const usablePairs = Math.min(4 - cappedPungs, Math.max(0, pairs - hasPair));
  let sh = Math.max(-1, 8 - 2 * cappedPungs - usablePairs - hasPair);
  // If 4 pungs are complete with 0 pairs and NO legal single tile (e.g. 4th copy of an existing pung/meld),
  // we cannot pair the 4th copy (5th tile doesn't exist), so we need 2 draws (1-shanten), not 1!
  if (cappedPungs === 4 && hasPair === 0 && validSingles === 0) {
    sh = Math.max(sh, 1);
  }
  return sh;
}

/** Exact shanten for target 3 fixed chows (e.g. 清龙 / 三色三同顺 / 花龙) + 1 standard meld + 1 pair */
function fixedThreeChowsShanten(
  counts: readonly number[],
  melds: readonly SimpleMeld[],
  targetChows: readonly [TileKind, TileKind, TileKind][]
): number {
  const remainingTargets: [TileKind, TileKind, TileKind][] = [];
  const usedOpenIdx = new Set<number>();

  for (const tc of targetChows) {
    let matchedIdx = -1;
    for (let i = 0; i < melds.length; i++) {
      if (usedOpenIdx.has(i)) continue;
      const m = melds[i];
      if (m.type !== 'chi' || m.tiles.length < 3) continue;
      const sorted = [...m.tiles].sort((a, b) => a - b);
      if (sorted[0] === tc[0] && sorted[1] === tc[1] && sorted[2] === tc[2]) {
        matchedIdx = i;
        break;
      }
    }
    if (matchedIdx >= 0) {
      usedOpenIdx.add(matchedIdx);
    } else {
      remainingTargets.push(tc);
    }
  }

  const otherOpenMelds = melds.length - usedOpenIdx.size;
  if (otherOpenMelds > 1) return 99;

  const rem = [...counts];
  let missing = 0;
  for (const tc of remainingTargets) {
    for (const t of tc) {
      if (rem[t] > 0) rem[t]--;
      else missing++;
    }
  }

  const restShanten = calculateStandardShanten(rem, 3 + otherOpenMelds);
  return missing + restShanten;
}

const FLOWER_DRAGON_PERMS: readonly [number, number, number][] = [
  [1, 4, 7],
  [1, 7, 4],
  [4, 1, 7],
  [4, 7, 1],
  [7, 1, 4],
  [7, 4, 1],
];

/** Exact shanten for 全带幺 (every chow is 123 or 789, every pung/pair is 1/9/honor) */
function outsideHandShanten(counts: readonly number[], openMelds: number): number {
  function evalNoPair(c: number[]): number {
    let bestMelds = 0;
    let bestTaatsu = 0;

    // Honors: only pungs (3) and pairs (2)
    let honorMelds = 0;
    let honorTaatsu = 0;
    for (let i = 27; i < 34; i++) {
      if (c[i] >= 3) honorMelds++;
      else if (c[i] === 2) honorTaatsu++;
    }

    // Each suit splits cleanly into low side (1,2,3) and high side (7,8,9); 4,5,6 are dead
    let suitTable = [-1, -1, -1, -1, -1];
    suitTable[0] = 0;

    const combine = (a: number[], b: number[]): number[] => {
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
    };

    // Analyze one terminal half (t0 = terminal 1 or 9, t1 = 2 or 8, t2 = 3 or 7)
    const analyzeHalf = (n0: number, n1: number, n2: number): number[] => {
      const res = [-1, -1, -1, -1, -1];
      const maxPung = n0 >= 3 ? 1 : 0;
      for (let p = 0; p <= maxPung; p++) {
        const r0 = n0 - p * 3;
        const maxChow = Math.min(r0, n1, n2);
        for (let ch = 0; ch <= maxChow; ch++) {
          const m = p + ch;
          if (m > 4) continue;
          const l0 = r0 - ch;
          const l1 = n1 - ch;
          const l2 = n2 - ch;
          // Remaining valid outside taatsu from (l0, l1, l2):
          // pair (0,0), or (0,1), (0,2), (1,2)
          let maxT = 0;
          const maxPair0 = Math.floor(l0 / 2);
          for (let pr = 0; pr <= maxPair0; pr++) {
            const a0 = l0 - pr * 2;
            const max01 = Math.min(a0, l1);
            for (let t01 = 0; t01 <= max01; t01++) {
              const b0 = a0 - t01;
              const b1 = l1 - t01;
              const t02 = Math.min(b0, l2);
              const t12 = Math.min(b1, l2 - t02);
              const tot = pr + t01 + t02 + t12;
              if (tot > maxT) maxT = tot;
            }
          }
          if (maxT > res[m]) res[m] = maxT;
        }
      }
      return res;
    };

    for (let s = 0; s < 3; s++) {
      const low = analyzeHalf(c[s * 9 + 0], c[s * 9 + 1], c[s * 9 + 2]);
      const high = analyzeHalf(c[s * 9 + 8], c[s * 9 + 7], c[s * 9 + 6]);
      suitTable = combine(combine(suitTable, low), high);
    }

    let best = 8;
    for (let m = 0; m <= 4; m++) {
      if (suitTable[m] < 0) continue;
      bestMelds = Math.min(4, openMelds + m + honorMelds);
      bestTaatsu = Math.min(4 - bestMelds, suitTable[m] + honorTaatsu);
      const sh = 8 - 2 * bestMelds - bestTaatsu;
      if (sh < best) best = sh;
    }
    return best;
  }

  const c = [...counts];
  let best = evalNoPair(c);
  for (let p = 0; p < TOTAL_STANDARD_KINDS; p++) {
    if (isTerminalOrHonor(p) && c[p] >= 2) {
      c[p] -= 2;
      const sh = evalNoPair(c) - 1;
      if (sh < best) best = sh;
      c[p] += 2;
    }
  }
  return best;
}

/**
 * Local fair strategy recommender (strictly uses public visible info + own hand/melds/flowers).
 * Outputs Top 3~5 actionable routes within milliseconds.
 * Pass `precomputedLive` when `analyzeCurrentHand(input)` has already been computed to avoid duplicate work.
 */
export function recommendStrategies(
  input: PublicBoardInput,
  precomputedLive?: LiveHandAnalysis
): StrategyRecommendation[] {
  const { concealed, melds, flowerCount, visibleCounts } = input;
  const openCount = melds.length;
  const hasChiMeld = melds.some((m) => m.type === 'chi');
  const canPingHe = melds.every((m) => m.type === 'chi');
  const openTiles = melds.flatMap((m) => m.tiles);
  const live = precomputedLive ?? analyzeCurrentHand(input);
  const prevalentTile = WIND_EAST + input.prevalentWind;
  const seatTile = WIND_EAST + input.seatWind;
  const isClosed = melds.every((m) => m.type === 'an_kong');
  const concealedCounts = countTileKinds(concealed);
  const meldTileCounts = countMeldTiles(melds);
  const hasConfirmedPungOrKong = live.confirmedFans.some((f) =>
    [
      'da_san_yuan',
      'xiao_san_yuan',
      'shuang_jian_ke',
      'jian_ke',
      'da_si_xi',
      'xiao_si_xi',
      'san_feng_ke',
      'quan_feng_ke',
      'men_feng_ke',
      'yao_jiu_ke',
      'si_gang',
      'san_gang',
      'shuang_an_gang',
      'shuang_ming_gang',
      'an_gang',
      'ming_gang',
      'si_an_ke',
      'san_an_ke',
      'shuang_an_ke',
    ].includes(f.id)
  );
  // Extra confirmed fans from a single non-target 4th set (e.g. open 箭刻/风刻/明杠/暗杠) compatible with 3-chow routes
  const fourthSetConfirmedFans = (): number => {
    const allowed = new Set<FanId>([
      'jian_ke',
      'quan_feng_ke',
      'men_feng_ke',
      'yao_jiu_ke',
      'an_gang',
      'ming_gang',
    ]);
    let sum = 0;
    for (const f of live.confirmedFans) {
      if (allowed.has(f.id)) sum += f.points * f.count;
    }
    // At most 1 remaining set outside the 3 chows, so cap duplicate yao_jiu_ke to 1
    return Math.min(sum, 6);
  };

  // Default discard tie-breaker: discard isolated guest winds & terminals before middle suit tiles & value honors
  const generalDiscardPriority = (k: TileKind): number => {
    const copies = concealedCounts[k] ?? 0;
    if (isWindTile(k) && k !== prevalentTile && k !== seatTile) return copies === 1 ? 50 : 20;
    if (isDragonTile(k) || k === prevalentTile || k === seatTile) return copies === 1 ? 15 : -25;
    if (isTerminal(k)) return copies === 1 ? 30 : 5;
    const r = getRank(k);
    if (r === 2 || r === 8) return 10;
    return -5;
  };

  // Helper: flowers only add onto total fan AFTER base fan reaches >= 8
  const withFlowerBonus = (baseEst: number): number =>
    baseEst >= 8 ? baseEst + flowerCount : baseEst;

  // Sum confirmed fans excluding flower & men_qian_qing & optionally excluding honor/terminal fans
  const confirmedNonFlower = (opts: { includeClosed?: boolean; includeHonorTerm?: boolean } = {}): number => {
    const { includeClosed = true, includeHonorTerm = true } = opts;
    const honorTermIds = new Set<FanId>([
      'da_san_yuan',
      'xiao_san_yuan',
      'shuang_jian_ke',
      'jian_ke',
      'da_si_xi',
      'xiao_si_xi',
      'san_feng_ke',
      'quan_feng_ke',
      'men_feng_ke',
      'yao_jiu_ke',
    ]);
    let sum = 0;
    for (const f of live.confirmedFans) {
      if (f.id === 'hua_pai') continue;
      if (!includeClosed && f.id === 'men_qian_qing') continue;
      if (!includeHonorTerm && honorTermIds.has(f.id)) continue;
      sum += f.points * f.count;
    }
    return sum;
  };

  const routes: StrategyRecommendation[] = [];

  // Route 0: Direct Self-Draw Hu check (when 14 tiles and newly drawn tile completes >= 8 fan)
  if (
    concealed.length + openCount * 3 === 14 &&
    ((input.selfHuResult && input.selfHuResult.valid && input.selfHuResult.meetsMinimum) ||
      (input.drawnTile !== undefined && input.drawnTile !== null && live.shanten.shanten < 0))
  ) {
    let selfHu: FanScoreResult | null =
      input.selfHuResult && input.selfHuResult.valid && input.selfHuResult.meetsMinimum
        ? input.selfHuResult
        : null;
    if (!selfHu && input.drawnTile !== undefined && input.drawnTile !== null) {
      const k = input.drawnTile;
      const ownAnKongK = melds.reduce(
        (acc, m) => acc + (m.type === 'an_kong' ? m.tiles.filter((t) => t === k).length : 0),
        0
      );
      const publicRevealed = Math.max(0, (visibleCounts[k] ?? 0) - (concealedCounts[k] ?? 0) - ownAnKongK);
      const computed = scoreHand(concealed, melds, {
        isSelfDraw: true,
        winTile: k,
        prevalentWind: input.prevalentWind,
        seatWind: input.seatWind,
        flowerCount,
        isLastTileOfKind: publicRevealed >= 3,
      });
      if (computed.valid && computed.meetsMinimum) {
        selfHu = computed;
      }
    }
    if (selfHu && selfHu.valid && selfHu.meetsMinimum) {
      routes.push({
        id: 'direct_self_hu',
        title: '当前可直接自摸和牌！',
        tag: '稳达8番',
        targetFans: selfHu.fans.slice(0, 4).map((f) => `${f.name}(${f.points * f.count}番)`),
        targetFanIds: toValidFanIds(selfHu.fans.slice(0, 4).map((f) => f.id)),
        estimatedFan: selfHu.totalFan,
        shanten: -1,
        recommendedDiscards: [],
        keyDraws: [],
        totalKeyDrawRemaining: 0,
        explanation: `当前手牌已经满足 ${selfHu.totalFan} 番自摸成和条件，直接点击“胡牌”即可拿下本盘！`,
      });
    }
  }

  // Route 1: Fastest Tenpai / Direct Valid >= 8 Fan Tenpai
  {
    const validDiscardTenpai = live.discardTenpaiOptions.filter((o) =>
      o.waits.some((w) => (w.meetsMinimumDiscard || w.meetsMinimumSelfDraw) && w.remainingCount > 0)
    );
    const validDirectWaits = live.waits.filter(
      (w) => (w.meetsMinimumDiscard || w.meetsMinimumSelfDraw) && w.remainingCount > 0
    );

    if (concealed.length + openCount * 3 === 14 && validDiscardTenpai.length > 0) {
      // Strictly recommend discards that preserve >= 8-fan valid Tenpai!
      validDiscardTenpai.sort((a, b) => {
        const aValidRem = a.waits
          .filter((w) => w.meetsMinimumDiscard || w.meetsMinimumSelfDraw)
          .reduce((s, w) => s + w.remainingCount, 0);
        const bValidRem = b.waits
          .filter((w) => w.meetsMinimumDiscard || w.meetsMinimumSelfDraw)
          .reduce((s, w) => s + w.remainingCount, 0);
        return bValidRem - aValidRem || b.maxFan - a.maxFan;
      });
      const bestOpt = validDiscardTenpai[0];
      const bestValidWaits = bestOpt.waits
        .filter((w) => (w.meetsMinimumDiscard || w.meetsMinimumSelfDraw) && w.remainingCount > 0)
        .sort((a, b) => b.remainingCount - a.remainingCount || b.selfDrawScore.totalFan - a.selfDrawScore.totalFan);
      const liveMaxFan = Math.max(
        ...bestValidWaits.map((w) => Math.max(w.discardScore.totalFan, w.selfDrawScore.totalFan))
      );
      const bestWaitFans = bestValidWaits[0]?.discardScore.meetsMinimum
        ? bestValidWaits[0].discardScore.fans
        : bestValidWaits[0]?.selfDrawScore.fans ?? [];
      const topFans = bestWaitFans
        .slice(0, 3)
        .map((f) => `${f.name}(${f.points * f.count}番)`);
      const topFanIds = toValidFanIds(bestWaitFans.slice(0, 4).map((f) => f.id));

      routes.push({
        id: 'fastest',
        title: '直接听牌起和',
        tag: '稳达8番',
        targetFans: topFans.length ? topFans : ['已达 8 番起和听牌'],
        targetFanIds: topFanIds,
        estimatedFan: liveMaxFan,
        shanten: 0,
        recommendedDiscards: validDiscardTenpai.slice(0, 2).map((o) => o.discardKind),
        keyDraws: bestValidWaits.slice(0, 6).map((w) => ({
          tileKind: w.tileKind,
          remaining: w.remainingCount,
        })),
        totalKeyDrawRemaining: bestValidWaits.reduce((s, w) => s + w.remainingCount, 0),
        explanation: `打出推荐牌后即可直接进入满足 8 番起和的有效听牌（最高 ${liveMaxFan} 番），优先锁定高剩余张数听口。`,
      });
    } else if (concealed.length + openCount * 3 === 13 && validDirectWaits.length > 0) {
      const sortedWaits = [...validDirectWaits].sort(
        (a, b) => b.remainingCount - a.remainingCount || b.selfDrawScore.totalFan - a.selfDrawScore.totalFan
      );
      const maxFan = Math.max(
        ...sortedWaits.map((w) => Math.max(w.discardScore.totalFan, w.selfDrawScore.totalFan))
      );
      const bestWaitFans = sortedWaits[0].discardScore.meetsMinimum
        ? sortedWaits[0].discardScore.fans
        : sortedWaits[0].selfDrawScore.fans;
      const topFans = bestWaitFans
        .slice(0, 3)
        .map((f) => `${f.name}(${f.points * f.count}番)`);
      const topFanIds = toValidFanIds(bestWaitFans.slice(0, 4).map((f) => f.id));

      routes.push({
        id: 'fastest',
        title: '当前已有效听牌',
        tag: '稳达8番',
        targetFans: topFans.length ? topFans : ['已达 8 番起和听牌'],
        targetFanIds: topFanIds,
        estimatedFan: maxFan,
        shanten: 0,
        recommendedDiscards: [],
        keyDraws: sortedWaits.slice(0, 6).map((w) => ({
          tileKind: w.tileKind,
          remaining: w.remainingCount,
        })),
        totalKeyDrawRemaining: sortedWaits.reduce((s, w) => s + w.remainingCount, 0),
        explanation: `当前已处于满足 8 番起和的有效听牌状态（最高 ${maxFan} 番），保持牌型等待荣和或自摸即可。`,
      });
    } else {
      const useSevenPairsForFast =
        openCount === 0 && live.shanten.sevenPairs < live.shanten.standard && live.shanten.sevenPairs <= 1;
      const evalFast = evaluateRouteWithShantenFn(
        concealed,
        useSevenPairsForFast
          ? (c) => calculateSevenPairsShanten(c, 0)
          : (c) => calculateStandardShanten(c, openCount, meldTileCounts),
        visibleCounts,
        generalDiscardPriority
      );
      const estBase = Math.max(live.confirmedFanTotal, isClosed ? 4 : 2);
      const hasAnyTenpai = live.discardTenpaiOptions.length > 0 || live.waits.length > 0;
      const hasDeadValidTenpai =
        live.discardTenpaiOptions.some((o) => o.hasValid8FanWait) ||
        live.waits.some((w) => w.meetsMinimumDiscard || w.meetsMinimumSelfDraw);
      const maxTenpaiFan = live.discardTenpaiOptions.length
        ? Math.max(...live.discardTenpaiOptions.map((o) => o.maxFan))
        : live.waits.length
          ? Math.max(
              ...live.waits.map((w) => Math.max(w.discardScore.totalFan, w.selfDrawScore.totalFan))
            )
          : withFlowerBonus(estBase);
      const fastestEstimatedFan =
        hasAnyTenpai && !hasDeadValidTenpai
          ? maxTenpaiFan
          : Math.max(withFlowerBonus(estBase), maxTenpaiFan);

      routes.push({
        id: 'fastest',
        title: hasDeadValidTenpai
          ? '听口已绝张（建议换听）'
          : hasAnyTenpai
            ? '快速听牌（需补足8番）'
            : '最快听牌进张',
        tag: '最快听牌',
        targetFans: live.confirmedFans.length
          ? live.confirmedFans.slice(0, 3).map((f) => f.name)
          : ['平和/断幺/门前清组合'],
        targetFanIds: live.confirmedFans.length
          ? Array.from(new Set(live.confirmedFans.slice(0, 4).map((f) => f.id)))
          : useSevenPairsForFast
            ? ['qi_dui']
            : ['ping_he', 'duan_yao', 'men_qian_qing'],
        estimatedFan: fastestEstimatedFan,
        shanten: evalFast.bestShanten,
        recommendedDiscards: evalFast.recommendedDiscards,
        keyDraws: evalFast.keyDraws,
        totalKeyDrawRemaining: evalFast.totalKeyDrawRemaining,
        explanation: hasDeadValidTenpai
          ? '当前满足 8 番的听口在场上已全部见光（剩余 0 张），建议拆牌换听或结合下方路线改做活张听口。'
          : hasAnyTenpai
            ? '虽然已接近听牌，但当前听口基础番不足 8 番（花牌不计入起和），建议转听高番牌型或结合下方路线做番。'
            : `优先减少向听数（当前 ${evalFast.bestShanten} 向听），配合已有基础番种与做牌路线凑够 8 番起和。`,
      });
    }
  }

  // Route 2: Compatible Suit 混一色 / 清一色 (check ALL 3 suits compatible with open melds!)
  {
    const allSuitCounts = [0, 0, 0];
    let totalHonorCount = 0;
    for (const t of [...concealed, ...openTiles]) {
      if (isSuitTile(t)) allSuitCounts[getSuitIndex(t)]++;
      else if (isHonorTile(t)) totalHonorCount++;
    }
    const openHasHonor = openTiles.some(isHonorTile);

    let bestHalfSuit = -1;
    let bestHalfEval: ReturnType<typeof evaluateRouteWithShantenFn> | null = null;
    let bestFullSuit = -1;
    let bestFullEval: ReturnType<typeof evaluateRouteWithShantenFn> | null = null;

    for (let s = 0; s < 3; s++) {
      const openMatchesHalf = openTiles.every(
        (t) => isHonorTile(t) || (isSuitTile(t) && getSuitIndex(t) === s)
      );
      if (
        openMatchesHalf &&
        allSuitCounts[s] >= 5 &&
        totalHonorCount >= 1 &&
        halfFlushShanten(concealedCounts, openCount, s, openHasHonor, meldTileCounts) <= 4
      ) {
        const ev = evaluateRouteWithShantenFn(
          concealed,
          (c) => halfFlushShanten(c, openCount, s, openHasHonor, meldTileCounts),
          visibleCounts,
          (k) => {
            if (isSuitTile(k) && getSuitIndex(k) !== s) return 100 + generalDiscardPriority(k);
            return generalDiscardPriority(k);
          }
        );
        if (
          ev.bestShanten <= 4 &&
          ev.totalKeyDrawRemaining > 0 &&
          (!bestHalfEval ||
            ev.bestShanten < bestHalfEval.bestShanten ||
            (ev.bestShanten === bestHalfEval.bestShanten &&
              ev.totalKeyDrawRemaining > bestHalfEval.totalKeyDrawRemaining))
        ) {
          bestHalfSuit = s;
          bestHalfEval = ev;
        }
      }

      const openMatchesFull = openTiles.every(
        (t) => isSuitTile(t) && getSuitIndex(t) === s
      );
      if (
        openMatchesFull &&
        allSuitCounts[s] >= 7 &&
        filteredStandardShanten(
          concealedCounts,
          openCount,
          (k) => isSuitTile(k) && getSuitIndex(k) === s,
          meldTileCounts
        ) <= 4
      ) {
        const ev = evaluateRouteWithShantenFn(
          concealed,
          (c) =>
            filteredStandardShanten(
              c,
              openCount,
              (k) => isSuitTile(k) && getSuitIndex(k) === s,
              meldTileCounts
            ),
          visibleCounts,
          (k) => {
            if (!isSuitTile(k) || getSuitIndex(k) !== s) return 100 + generalDiscardPriority(k);
            return generalDiscardPriority(k);
          }
        );
        if (
          ev.bestShanten <= 4 &&
          ev.totalKeyDrawRemaining > 0 &&
          (!bestFullEval ||
            ev.bestShanten < bestFullEval.bestShanten ||
            (ev.bestShanten === bestFullEval.bestShanten &&
              ev.totalKeyDrawRemaining > bestFullEval.totalKeyDrawRemaining))
        ) {
          bestFullSuit = s;
          bestFullEval = ev;
        }
      }
    }

    if (bestHalfEval && bestHalfSuit >= 0) {
      // Only count confirmed fans compatible with bestHalfSuit + honors (respecting MCR exclusions)
      let compatibleExtra = isClosed ? 2 : 0;
      const halfSuitSet = new Set<TileKind>();
      let hAnKongs = 0;
      let hMingKongs = 0;
      let hConcealedPungs = 0;
      for (const m of melds) {
        if (m.type === 'an_kong') {
          hAnKongs++;
          hConcealedPungs++;
        } else if (m.type === 'ming_kong' || m.type === 'add_kong') {
          hMingKongs++;
        }
        if (m.type !== 'chi') halfSuitSet.add(m.tiles[0]);
      }
      const hTotalKongs = hAnKongs + hMingKongs;
      if (hTotalKongs >= 4) compatibleExtra += 88;
      else if (hTotalKongs === 3) compatibleExtra += 32;
      else if (hAnKongs === 2) compatibleExtra += 6;
      else if (hMingKongs === 2) compatibleExtra += 4;
      else {
        if (hAnKongs === 1) compatibleExtra += 2;
        if (hMingKongs === 1) compatibleExtra += 1;
      }

      let hDragonPairs = 0;
      let hWindPairs = 0;
      for (let k = 0; k < TOTAL_STANDARD_KINDS; k++) {
        if (concealedCounts[k] >= 3 && (isHonorTile(k) || (isSuitTile(k) && getSuitIndex(k) === bestHalfSuit))) {
          halfSuitSet.add(k);
          hConcealedPungs++;
        } else if (concealedCounts[k] === 2) {
          if (isDragonTile(k)) hDragonPairs++;
          else if (isWindTile(k)) hWindPairs++;
        }
      }
      if (hConcealedPungs >= 4) {
        compatibleExtra += 64;
        if (isClosed) compatibleExtra -= 2; // 四暗刻 excludes 门前清
      } else if (hConcealedPungs === 3) {
        compatibleExtra += 16;
      } else if (hConcealedPungs === 2 && hAnKongs < 2) {
        compatibleExtra += 2;
      }
      let hDragons = 0;
      let hWinds = 0;
      let hHasQuanFeng = false;
      let hHasMenFeng = false;
      let hGuestWinds = 0;
      let hTerminals = 0;
      for (const k of halfSuitSet) {
        if (isDragonTile(k)) hDragons++;
        else if (isWindTile(k)) {
          hWinds++;
          if (k === prevalentTile) hHasQuanFeng = true;
          if (k === seatTile) hHasMenFeng = true;
          if (k !== prevalentTile && k !== seatTile) hGuestWinds++;
        } else if (isTerminal(k)) {
          hTerminals++;
        }
      }
      if (hDragons >= 3) compatibleExtra += 88;
      else if (hDragons === 2 && hDragonPairs >= 1) compatibleExtra += 64;
      else if (hDragons === 2) compatibleExtra += 6;
      else if (hDragons === 1) compatibleExtra += 2;

      if (hWinds >= 4) {
        compatibleExtra += 88; // 大四喜 excludes 圈风刻/门风刻/幺九刻
      } else {
        if (hWinds === 3 && hWindPairs >= 1) compatibleExtra += 64;
        else if (hWinds === 3) compatibleExtra += 12; // 三风刻 excludes guest wind 幺九刻, keeps 圈/门风刻 & terminal 幺九刻
        if (hHasQuanFeng) compatibleExtra += 2;
        if (hHasMenFeng) compatibleExtra += 2;
        if (hWinds < 3) compatibleExtra += hGuestWinds;
        compatibleExtra += hTerminals;
      }

      const baseEst = 6 + compatibleExtra;
      const est = withFlowerBonus(baseEst);
      routes.push({
        id: `half_flush_${bestHalfSuit}`,
        title: `${SUIT_NAMES[bestHalfSuit]}混一色路线`,
        tag: baseEst >= 8 ? '稳达8番' : '高番路线',
        targetFans: ['混一色(6番)', '箭刻/风刻/门清凑番'],
        targetFanIds: ['hun_yi_se', 'jian_ke', 'quan_feng_ke', 'men_feng_ke'],
        estimatedFan: est,
        shanten: bestHalfEval.bestShanten,
        recommendedDiscards: bestHalfEval.recommendedDiscards,
        keyDraws: bestHalfEval.keyDraws,
        totalKeyDrawRemaining: bestHalfEval.totalKeyDrawRemaining,
        explanation:
          baseEst >= 8
            ? `只留${SUIT_NAMES[bestHalfSuit]}牌与字牌，清理其余两门散牌；混一色 6 番加上已有基础番种已稳达 8 番${flowerCount > 0 ? `（成和后另加花牌 ${flowerCount} 番）` : ''}。`
            : `只留${SUIT_NAMES[bestHalfSuit]}牌与字牌，清理其余两门散牌；混一色 6 番还需补 1 组箭刻/风刻或门清/自摸凑足 8 番起和。`,
      });
    }

    if (bestFullEval && bestFullSuit >= 0) {
      let fullExtra = isClosed ? 2 : 0;
      let fAnKongs = 0;
      let fMingKongs = 0;
      let fConcealedPungs = 0;
      for (const m of melds) {
        if (m.type === 'an_kong') {
          fAnKongs++;
          fConcealedPungs++;
        } else if (m.type === 'ming_kong' || m.type === 'add_kong') {
          fMingKongs++;
        }
      }
      for (let r = 1; r <= 9; r++) {
        if (concealedCounts[makeSuitTile(bestFullSuit, r)] >= 3) fConcealedPungs++;
      }
      const fTotalKongs = fAnKongs + fMingKongs;
      if (fTotalKongs >= 4) fullExtra += 88;
      else if (fTotalKongs === 3) fullExtra += 32;
      else if (fAnKongs === 2) fullExtra += 6;
      else if (fMingKongs === 2) fullExtra += 4;
      else {
        if (fAnKongs === 1) fullExtra += 2;
        if (fMingKongs === 1) fullExtra += 1;
      }
      if (fConcealedPungs >= 4) {
        fullExtra += 64;
        if (isClosed) fullExtra -= 2;
      } else if (fConcealedPungs === 3) {
        fullExtra += 16;
      } else if (fConcealedPungs === 2 && fAnKongs < 2) {
        fullExtra += 2;
      }

      routes.push({
        id: `full_flush_${bestFullSuit}`,
        title: `${SUIT_NAMES[bestFullSuit]}清一色冲高番`,
        tag: '高番路线',
        targetFans: ['清一色(24番)'],
        targetFanIds: ['qing_yi_se'],
        estimatedFan: 24 + flowerCount + fullExtra,
        shanten: bestFullEval.bestShanten,
        recommendedDiscards: bestFullEval.recommendedDiscards,
        keyDraws: bestFullEval.keyDraws,
        totalKeyDrawRemaining: bestFullEval.totalKeyDrawRemaining,
        explanation: `${SUIT_NAMES[bestFullSuit]}牌集中度高，果断弃掉杂色与字牌，成型直接 24 番起跳。`,
      });
    }
  }

  // Helper for fixed-3-chow route priority: prefer discarding tiles NOT in the target chows
  const makeFixedChowsPriority = (target: [TileKind, TileKind, TileKind][]) => {
    const needed = new Set<TileKind>(target.flat());
    return (k: TileKind) => (needed.has(k) ? -40 : 60) + generalDiscardPriority(k);
  };

  /**
   * Mathematically lossless pruning for fixed-3-chow pattern families (清龙 / 三色三同顺 / 花龙 / 一色三步高 / 三色三步高):
   * Since discarding 1 tile can never decrease shanten, we sort obtainable patterns by raw baseSh ascending
   * and only run expensive discard/ukeire search on patterns whose baseSh <= bestFoundShanten!
   */
  const selectBestFixedChowsPattern = <M>(
    candidates: Array<{ meta: M; target: [TileKind, TileKind, TileKind][]; baseSh: number }>,
    maxShanten: number
  ): { meta: M; ev: ReturnType<typeof evaluateRouteWithShantenFn> } | null => {
    if (candidates.length === 0) return null;
    candidates.sort((a, b) => a.baseSh - b.baseSh);
    let bestMeta: M | null = null;
    let bestEval: ReturnType<typeof evaluateRouteWithShantenFn> | null = null;
    for (const cand of candidates) {
      if (cand.baseSh > maxShanten) break;
      if (bestEval && cand.baseSh > bestEval.bestShanten) break;
      const ev = evaluateRouteWithShantenFn(
        concealed,
        (c) => fixedThreeChowsShanten(c, melds, cand.target),
        visibleCounts,
        makeFixedChowsPriority(cand.target)
      );
      if (
        ev.bestShanten <= maxShanten &&
        ev.totalKeyDrawRemaining > 0 &&
        (!bestEval ||
          ev.bestShanten < bestEval.bestShanten ||
          (ev.bestShanten === bestEval.bestShanten &&
            ev.totalKeyDrawRemaining > bestEval.totalKeyDrawRemaining))
      ) {
        bestMeta = cand.meta;
        bestEval = ev;
      }
    }
    return bestMeta !== null && bestEval !== null ? { meta: bestMeta, ev: bestEval } : null;
  };

  // Route 2B: 清龙 (16番, 123+456+789 in one suit)
  {
    const cands: Array<{ meta: number; target: [TileKind, TileKind, TileKind][]; baseSh: number }> = [];
    for (let s = 0; s < 3; s++) {
      const target: [TileKind, TileKind, TileKind][] = [
        [makeSuitTile(s, 1), makeSuitTile(s, 2), makeSuitTile(s, 3)],
        [makeSuitTile(s, 4), makeSuitTile(s, 5), makeSuitTile(s, 6)],
        [makeSuitTile(s, 7), makeSuitTile(s, 8), makeSuitTile(s, 9)],
      ];
      if (!isFixedThreeChowsObtainable(concealedCounts, melds, target, visibleCounts)) continue;
      const baseSh = fixedThreeChowsShanten(concealedCounts, melds, target);
      if (baseSh <= 3) cands.push({ meta: s, target, baseSh });
    }
    const picked = selectBestFixedChowsPattern(cands, 3);
    if (picked) {
      const bestDragonSuit = picked.meta;
      const bestDragonEval = picked.ev;
      const extra4th = fourthSetConfirmedFans();
      routes.push({
        id: `pure_straight_${bestDragonSuit}`,
        title: `${SUIT_NAMES[bestDragonSuit]}清龙（16番）`,
        tag: bestDragonEval.bestShanten <= 1 ? '稳达8番' : '高番路线',
        targetFans: ['清龙(16番)'],
        targetFanIds: ['qing_long'],
        estimatedFan: 16 + flowerCount + (isClosed ? 2 : 0) + (canPingHe && !hasConfirmedPungOrKong ? 2 : extra4th),
        shanten: bestDragonEval.bestShanten,
        recommendedDiscards: bestDragonEval.recommendedDiscards,
        keyDraws: bestDragonEval.keyDraws,
        totalKeyDrawRemaining: bestDragonEval.totalKeyDrawRemaining,
        explanation: `${SUIT_NAMES[bestDragonSuit]} 1~9 顺子骨架完整（${bestDragonEval.bestShanten} 向听），凑齐一条龙自带 16 番远超起和线。`,
      });
    }
  }

  // Route 2C: 三色三同顺 (8番, same sequence across all 3 suits)
  {
    const cands: Array<{ meta: number; target: [TileKind, TileKind, TileKind][]; baseSh: number }> = [];
    for (let r = 1; r <= 7; r++) {
      const target: [TileKind, TileKind, TileKind][] = [
        [makeSuitTile(0, r), makeSuitTile(0, r + 1), makeSuitTile(0, r + 2)],
        [makeSuitTile(1, r), makeSuitTile(1, r + 1), makeSuitTile(1, r + 2)],
        [makeSuitTile(2, r), makeSuitTile(2, r + 1), makeSuitTile(2, r + 2)],
      ];
      if (!isFixedThreeChowsObtainable(concealedCounts, melds, target, visibleCounts)) continue;
      const baseSh = fixedThreeChowsShanten(concealedCounts, melds, target);
      if (baseSh <= 2) cands.push({ meta: r, target, baseSh });
    }
    const picked = selectBestFixedChowsPattern(cands, 2);
    if (picked) {
      const bestRank = picked.meta;
      const bestMixedEval = picked.ev;
      const extra4th = fourthSetConfirmedFans();
      routes.push({
        id: `mixed_triple_chow_${bestRank}`,
        title: `三色三同顺 ${bestRank}${bestRank + 1}${bestRank + 2}（8番）`,
        tag: '稳达8番',
        targetFans: ['三色三同顺(8番)', '平和/断幺/花牌'],
        targetFanIds: ['san_se_san_tong_shun', 'ping_he', 'duan_yao'],
        estimatedFan: 8 + flowerCount + (canPingHe && !hasConfirmedPungOrKong ? 2 : extra4th) + (isClosed ? 2 : 0),
        shanten: bestMixedEval.bestShanten,
        recommendedDiscards: bestMixedEval.recommendedDiscards,
        keyDraws: bestMixedEval.keyDraws,
        totalKeyDrawRemaining: bestMixedEval.totalKeyDrawRemaining,
        explanation: `万筒条三门 ${bestRank}${bestRank + 1}${bestRank + 2} 顺子齐备度高（${bestMixedEval.bestShanten} 向听），一组即满 8 番。`,
      });
    }
  }

  // Route 2D: 花龙 (8番, 123 + 456 + 789 across 3 different suits)
  {
    const cands: Array<{
      meta: [number, number, number];
      target: [TileKind, TileKind, TileKind][];
      baseSh: number;
    }> = [];
    for (const perm of FLOWER_DRAGON_PERMS) {
      const target: [TileKind, TileKind, TileKind][] = [
        [makeSuitTile(0, perm[0]), makeSuitTile(0, perm[0] + 1), makeSuitTile(0, perm[0] + 2)],
        [makeSuitTile(1, perm[1]), makeSuitTile(1, perm[1] + 1), makeSuitTile(1, perm[1] + 2)],
        [makeSuitTile(2, perm[2]), makeSuitTile(2, perm[2] + 1), makeSuitTile(2, perm[2] + 2)],
      ];
      if (!isFixedThreeChowsObtainable(concealedCounts, melds, target, visibleCounts)) continue;
      const baseSh = fixedThreeChowsShanten(concealedCounts, melds, target);
      if (baseSh <= 2) cands.push({ meta: perm, target, baseSh });
    }
    const picked = selectBestFixedChowsPattern(cands, 2);
    if (picked) {
      const bestPerm = picked.meta;
      const bestHuaEval = picked.ev;
      const desc = `${bestPerm[0]}${bestPerm[0] + 1}${bestPerm[0] + 2}万 + ${bestPerm[1]}${bestPerm[1] + 1}${bestPerm[1] + 2}筒 + ${bestPerm[2]}${bestPerm[2] + 1}${bestPerm[2] + 2}条`;
      const extra4th = fourthSetConfirmedFans();
      routes.push({
        id: `hua_long_${bestPerm.join('')}`,
        title: '花龙三色一条龙（8番）',
        tag: '稳达8番',
        targetFans: ['花龙(8番)', '平和/门清/花牌'],
        targetFanIds: ['hua_long', 'ping_he', 'men_qian_qing'],
        estimatedFan: 8 + flowerCount + (canPingHe && !hasConfirmedPungOrKong ? 2 : extra4th) + (isClosed ? 2 : 0),
        shanten: bestHuaEval.bestShanten,
        recommendedDiscards: bestHuaEval.recommendedDiscards,
        keyDraws: bestHuaEval.keyDraws,
        totalKeyDrawRemaining: bestHuaEval.totalKeyDrawRemaining,
        explanation: `按 ${desc} 拼出三色花龙（${bestHuaEval.bestShanten} 向听），成牌即达 8 番起和。`,
      });
    }
  }

  // Route 2E: 一色三步高 (16番, 3 shifted chows in 1 suit, step 1 or 2)
  {
    const stepPatterns: [number, number, number][] = [
      [1, 2, 3],
      [2, 3, 4],
      [3, 4, 5],
      [4, 5, 6],
      [5, 6, 7],
      [1, 3, 5],
      [2, 4, 6],
      [3, 5, 7],
    ];
    const cands: Array<{
      meta: { suit: number; ranks: [number, number, number] };
      target: [TileKind, TileKind, TileKind][];
      baseSh: number;
    }> = [];
    for (let s = 0; s < 3; s++) {
      for (const pat of stepPatterns) {
        const target: [TileKind, TileKind, TileKind][] = [
          [makeSuitTile(s, pat[0]), makeSuitTile(s, pat[0] + 1), makeSuitTile(s, pat[0] + 2)],
          [makeSuitTile(s, pat[1]), makeSuitTile(s, pat[1] + 1), makeSuitTile(s, pat[1] + 2)],
          [makeSuitTile(s, pat[2]), makeSuitTile(s, pat[2] + 1), makeSuitTile(s, pat[2] + 2)],
        ];
        if (!isFixedThreeChowsObtainable(concealedCounts, melds, target, visibleCounts)) continue;
        const baseSh = fixedThreeChowsShanten(concealedCounts, melds, target);
        if (baseSh <= 2) cands.push({ meta: { suit: s, ranks: pat }, target, baseSh });
      }
    }
    const picked = selectBestFixedChowsPattern(cands, 2);
    if (picked) {
      const bestInfo = picked.meta;
      const bestStepEval = picked.ev;
      const rDesc = bestInfo.ranks.map((r) => `${r}${r + 1}${r + 2}`).join('/');
      const extra4th = fourthSetConfirmedFans();
      routes.push({
        id: `pure_shifted_${bestInfo.suit}_${bestInfo.ranks.join('')}`,
        title: `${SUIT_NAMES[bestInfo.suit]}一色三步高（16番）`,
        tag: bestStepEval.bestShanten <= 1 ? '稳达8番' : '高番路线',
        targetFans: ['一色三步高(16番)', '平和/断幺/花牌'],
        targetFanIds: ['yi_se_san_bu_gao', 'ping_he', 'duan_yao'],
        estimatedFan: 16 + flowerCount + (canPingHe && !hasConfirmedPungOrKong ? 2 : extra4th) + (isClosed ? 2 : 0),
        shanten: bestStepEval.bestShanten,
        recommendedDiscards: bestStepEval.recommendedDiscards,
        keyDraws: bestStepEval.keyDraws,
        totalKeyDrawRemaining: bestStepEval.totalKeyDrawRemaining,
        explanation: `${SUIT_NAMES[bestInfo.suit]}按 ${rDesc} 递进成三步高（${bestStepEval.bestShanten} 向听），自带 16 番且进张灵活。`,
      });
    }
  }

  // Route 2F: 三色三步高 (6番, 3 consecutive-rank chows across all 3 suits)
  {
    const suitPerms: [number, number, number][] = [
      [0, 1, 2],
      [0, 2, 1],
      [1, 0, 2],
      [1, 2, 0],
      [2, 0, 1],
      [2, 1, 0],
    ];
    const cands: Array<{
      meta: { baseRank: number; perm: [number, number, number] };
      target: [TileKind, TileKind, TileKind][];
      baseSh: number;
    }> = [];
    for (let r = 1; r <= 5; r++) {
      for (const perm of suitPerms) {
        const target: [TileKind, TileKind, TileKind][] = [
          [makeSuitTile(perm[0], r), makeSuitTile(perm[0], r + 1), makeSuitTile(perm[0], r + 2)],
          [makeSuitTile(perm[1], r + 1), makeSuitTile(perm[1], r + 2), makeSuitTile(perm[1], r + 3)],
          [makeSuitTile(perm[2], r + 2), makeSuitTile(perm[2], r + 3), makeSuitTile(perm[2], r + 4)],
        ];
        if (!isFixedThreeChowsObtainable(concealedCounts, melds, target, visibleCounts)) continue;
        const baseSh = fixedThreeChowsShanten(concealedCounts, melds, target);
        if (baseSh <= 2) cands.push({ meta: { baseRank: r, perm }, target, baseSh });
      }
    }
    const picked = selectBestFixedChowsPattern(cands, 2);
    if (picked) {
      const { baseRank: r, perm } = picked.meta;
      const bestMixedStepEval = picked.ev;
      const desc = `${r}${r + 1}${r + 2}${SUIT_NAMES[perm[0]]} + ${r + 1}${r + 2}${r + 3}${SUIT_NAMES[perm[1]]} + ${r + 2}${r + 3}${r + 4}${SUIT_NAMES[perm[2]]}`;
      const extra4th = fourthSetConfirmedFans();
      const baseEst = 6 + (canPingHe && !hasConfirmedPungOrKong ? 2 : extra4th) + (isClosed ? 2 : 0);
      const est = withFlowerBonus(baseEst);
      routes.push({
        id: `mixed_shifted_${r}_${perm.join('')}`,
        title: '三色三步高（6番+）',
        tag: baseEst >= 8 ? '稳达8番' : '最快听牌',
        targetFans: ['三色三步高(6番)', '平和/断幺/门清'],
        targetFanIds: ['san_se_san_bu_gao', 'ping_he', 'duan_yao', 'men_qian_qing'],
        estimatedFan: est,
        shanten: bestMixedStepEval.bestShanten,
        recommendedDiscards: bestMixedStepEval.recommendedDiscards,
        keyDraws: bestMixedStepEval.keyDraws,
        totalKeyDrawRemaining: bestMixedStepEval.totalKeyDrawRemaining,
        explanation: `按 ${desc} 构成三色三步高（${bestMixedStepEval.bestShanten} 向听），隐蔽性极强，搭配平和/门清/断幺轻松破 8 番起和。`,
      });
    }
  }

  // Route 3: 七对 (24 番) — pure self-draw (no chi/pong), so require <=1 shanten (>=5 pairs)
  // or 2-shanten (4 pairs) only when standard hand shape is clearly slower (>=3 shanten or worse than 7-pairs)
  const stdShanten = live.shanten.standard;
  if (openCount === 0 && calculateSevenPairsShanten(concealedCounts, 0) <= 2) {
    const eval7 = evaluateRouteWithShantenFn(
      concealed,
      (c) => calculateSevenPairsShanten(c, 0),
      visibleCounts,
      (k) => {
        const copies = concealedCounts[k] ?? 0;
        const rem = Math.max(0, 4 - (visibleCounts[k] ?? 0));
        // For seven pairs, strongly prefer discarding singles with fewer remaining copies (dead singles first!)
        if (copies === 1) return 80 + (3 - rem) * 15 + generalDiscardPriority(k) * 0.2;
        if (copies === 3) return 40 + (3 - rem) * 10;
        return -50;
      }
    );
    const sevenPairsQualified =
      eval7.bestShanten <= 1 ||
      (eval7.bestShanten === 2 && (eval7.bestShanten < stdShanten || stdShanten >= 3));
    if (sevenPairsQualified && eval7.totalKeyDrawRemaining > 0) {
      routes.push({
        id: 'seven_pairs',
        title: '七对子（24番）',
        tag: eval7.bestShanten <= 1 ? '稳达8番' : '高番路线',
        targetFans: ['七对(24番)'],
        targetFanIds: ['qi_dui'],
        estimatedFan: 24 + flowerCount,
        shanten: eval7.bestShanten,
        recommendedDiscards: eval7.recommendedDiscards,
        keyDraws: eval7.keyDraws,
        totalKeyDrawRemaining: eval7.totalKeyDrawRemaining,
        explanation: `当前七对已达 ${eval7.bestShanten} 向听，不吃不碰纯自摸凑 7 个对子，成型即 24 番大牌。`,
      });
    }
  }

  // Route 4: 碰碰和 (6番 + 刻/花 >= 8番)
  if (!hasChiMeld && allPungsShanten(concealedCounts, openCount, meldTileCounts) <= 3) {
    const evalPung = evaluateRouteWithShantenFn(
      concealed,
      (c) => allPungsShanten(c, openCount, meldTileCounts),
      visibleCounts,
      (k) => {
        const copies = concealedCounts[k] ?? 0;
        if (copies === 1) return 80 + generalDiscardPriority(k);
        if (copies === 2) return 10 + generalDiscardPriority(k);
        return -50;
      }
    );
    if (evalPung.bestShanten <= 3 && evalPung.totalKeyDrawRemaining > 0) {
      // Do NOT count men_qian_qing since 碰碰和 usually opens via pong; count flowers + confirmed pung/honor fans
      const extraPungFans = confirmedNonFlower({ includeClosed: false, includeHonorTerm: true });
      const excludesPengPengHe = live.confirmedFans.some(
        (f) => f.id === 'da_si_xi' || f.id === 'si_gang' || f.id === 'si_an_ke'
      );
      const baseEst = (excludesPengPengHe ? 0 : 6) + extraPungFans;
      const est = withFlowerBonus(baseEst);
      routes.push({
        id: 'all_pungs',
        title: '碰碰和路线',
        tag: baseEst >= 8 ? '稳达8番' : '高番路线',
        targetFans: ['碰碰和(6番)', '双暗刻/箭刻/幺九刻'],
        targetFanIds: ['peng_peng_he', 'shuang_an_ke', 'jian_ke', 'yao_jiu_ke'],
        estimatedFan: est,
        shanten: evalPung.bestShanten,
        recommendedDiscards: evalPung.recommendedDiscards,
        keyDraws: evalPung.keyDraws,
        totalKeyDrawRemaining: evalPung.totalKeyDrawRemaining,
        explanation:
          baseEst >= 8
            ? `对子刻子较多（${evalPung.bestShanten} 向听），积极碰牌做碰碰和，搭配已有刻子已达 8 番起和${flowerCount > 0 ? `（成和后另加花牌 ${flowerCount} 番）` : ''}。`
            : `对子刻子较多（${evalPung.bestShanten} 向听），积极碰牌做碰碰和（6番），再补箭刻/风刻/幺九刻或双暗刻凑足 8 番起和。`,
      });
    }
  }

  // Route 5: 断幺 (2番) + 平和/门清/花牌路线
  if (
    !openTiles.some(isTerminalOrHonor) &&
    filteredStandardShanten(concealedCounts, openCount, isSimple, meldTileCounts) <= 3
  ) {
    const evalSimple = evaluateRouteWithShantenFn(
      concealed,
      (c) => filteredStandardShanten(c, openCount, isSimple, meldTileCounts),
      visibleCounts,
      (k) => (!isSimple(k) ? 100 : 0) + generalDiscardPriority(k)
    );
    if (evalSimple.bestShanten <= 3 && evalSimple.totalKeyDrawRemaining > 0) {
      // Exclude honor/terminal confirmed fans because 断幺 discards all honors & 1/9!
      const compatibleConfirmed = confirmedNonFlower({ includeClosed: true, includeHonorTerm: false });
      const pingHeCompatible = canPingHe && !hasConfirmedPungOrKong;
      const baseEst = 2 + (pingHeCompatible ? 2 : 0) + compatibleConfirmed;
      const est = withFlowerBonus(baseEst);
      routes.push({
        id: 'all_simples',
        title: pingHeCompatible ? '断幺平和稳健路线' : '断幺中张路线',
        tag: baseEst >= 8 ? '稳达8番' : '最快听牌',
        targetFans: pingHeCompatible
          ? ['断幺(2番)', '平和(2番)', '门前清/不求人/一般高']
          : ['断幺(2番)', '碰碰和/双暗刻'],
        targetFanIds: pingHeCompatible
          ? ['duan_yao', 'ping_he', 'men_qian_qing', 'yi_ban_gao']
          : ['duan_yao', 'peng_peng_he', 'shuang_an_ke'],
        estimatedFan: est,
        shanten: evalSimple.bestShanten,
        recommendedDiscards: evalSimple.recommendedDiscards,
        keyDraws: evalSimple.keyDraws,
        totalKeyDrawRemaining: evalSimple.totalKeyDrawRemaining,
        explanation: pingHeCompatible
          ? '清掉幺九与字牌保留 2~8 中张，靠断幺 + 平和 + 门清/不求人/顺子番凑足 8 番起和。'
          : '清掉幺九与字牌保留 2~8 中张，用断幺叠加已有刻子或高番牌型凑足 8 番起和。',
      });
    }
  }

  // Route 5B: 全带幺 (4番 + 幺九刻/箭刻/花牌)
  if (
    melds.every((m) => m.tiles.some(isTerminalOrHonor)) &&
    outsideHandShanten(concealedCounts, openCount) <= 2
  ) {
    const evalOutside = evaluateRouteWithShantenFn(
      concealed,
      (c) => outsideHandShanten(c, openCount),
      visibleCounts,
      (k) => {
        if (isSuitTile(k)) {
          const r = getRank(k);
          if (r >= 4 && r <= 6) return 100; // 4,5,6 are completely dead for 全带幺
          if (r === 2 || r === 3 || r === 7 || r === 8) return 20;
        }
        return generalDiscardPriority(k);
      }
    );
    if (evalOutside.bestShanten <= 2 && evalOutside.totalKeyDrawRemaining > 0) {
      const baseEst = 4 + confirmedNonFlower({ includeClosed: isClosed, includeHonorTerm: true });
      const est = withFlowerBonus(baseEst);
      routes.push({
        id: 'outside_hand',
        title: '全带幺路线（4番+）',
        tag: baseEst >= 8 ? '稳达8番' : '最快听牌',
        targetFans: ['全带幺(4番)', '箭刻/风刻/幺九刻'],
        targetFanIds: ['quan_dai_yao', 'jian_ke', 'yao_jiu_ke'],
        estimatedFan: est,
        shanten: evalOutside.bestShanten,
        recommendedDiscards: evalOutside.recommendedDiscards,
        keyDraws: evalOutside.keyDraws,
        totalKeyDrawRemaining: evalOutside.totalKeyDrawRemaining,
        explanation: `每组面子与将牌均带幺九或字牌（${evalOutside.bestShanten} 向听），搭配箭刻、风刻或幺九刻凑够 8 番起和。`,
      });
    }
  }

  // Route 6: 组合龙 (12番) — 9 knitted core tiles cannot be called via chi/pong (self-draw only),
  // so require at least 7/9 core tiles already in hand and <=2 shanten (and if 2-shanten, not slower than standard)
  if (openCount <= 1) {
    const obtainablePerms = KNITTED_SUIT_PERMS.filter((perm) =>
      isKnittedPermObtainable(perm, concealedCounts, visibleCounts)
    );
    if (
      obtainablePerms.length > 0 &&
      obtainableKnittedStraightShanten(concealedCounts, openCount, obtainablePerms) <= 2
    ) {
      // Find the best obtainable knitted permutation for discard tie-breaking & core completion check
      let bestPerm = obtainablePerms[0];
      let bestPermPresent = -1;
      for (const perm of obtainablePerms) {
        const present = getKnittedTilesForPerm(perm).filter((t) => concealedCounts[t] > 0).length;
        if (present > bestPermPresent) {
          bestPermPresent = present;
          bestPerm = perm;
        }
      }
      if (bestPermPresent >= 7) {
        const bestKnittedSet = new Set<TileKind>(getKnittedTilesForPerm(bestPerm));
        const evalKnitted = evaluateRouteWithShantenFn(
          concealed,
          (c) => obtainableKnittedStraightShanten(c, openCount, obtainablePerms),
          visibleCounts,
          (k) => {
            if (bestKnittedSet.has(k) && concealedCounts[k] === 1) return -40;
            return (bestKnittedSet.has(k) ? 10 : 50) + generalDiscardPriority(k) * 0.3;
          }
        );
        const knittedQualified =
          evalKnitted.bestShanten <= 1 ||
          (evalKnitted.bestShanten === 2 && evalKnitted.bestShanten <= stdShanten);
        if (knittedQualified && evalKnitted.totalKeyDrawRemaining > 0) {
          const extra4th = fourthSetConfirmedFans();
          routes.push({
            id: 'knitted_straight',
            title: '组合龙（12番）',
            tag: evalKnitted.bestShanten <= 1 ? '稳达8番' : '高番路线',
            targetFans: ['组合龙(12番)'],
            targetFanIds: ['zu_he_long'],
            estimatedFan: 12 + flowerCount + (isClosed ? 2 : 0) + (canPingHe && !hasConfirmedPungOrKong ? 2 : extra4th),
            shanten: evalKnitted.bestShanten,
            recommendedDiscards: evalKnitted.recommendedDiscards,
            keyDraws: evalKnitted.keyDraws,
            totalKeyDrawRemaining: evalKnitted.totalKeyDrawRemaining,
            explanation: `三色 147/258/369 组合龙已齐 ${bestPermPresent}/9 张（${evalKnitted.bestShanten} 向听，核心牌仅靠自摸），自带 12 番直接满足起和要求。`,
          });
        }
      }
    }
  }

  // Route 7: 全不靠 (12番) / 七星不靠 (24番) — pure self-draw; require <=2 shanten, or 3-shanten only on wrecked hands
  if (openCount === 0) {
    const obtainableHonorsPerms = getObtainableKnittedHonorsPerms(concealedCounts, visibleCounts);
    const baseBukaSh =
      obtainableHonorsPerms.length > 0
        ? obtainableKnittedHonorsShanten(concealedCounts, obtainableHonorsPerms)
        : 99;
    if (baseBukaSh <= 2 || (baseBukaSh === 3 && stdShanten >= 4)) {
      const evalBuka = evaluateRouteWithShantenFn(
        concealed,
        (c) => obtainableKnittedHonorsShanten(c, obtainableHonorsPerms),
        visibleCounts,
        (k) => ((concealedCounts[k] ?? 0) >= 2 ? 60 : 0) + (isHonorTile(k) ? -40 : 10)
      );
      const bukaQualified =
        evalBuka.bestShanten <= 2 || (evalBuka.bestShanten === 3 && stdShanten >= 4);
      if (bukaQualified && evalBuka.totalKeyDrawRemaining > 0) {
        routes.push({
          id: 'knitted_honors',
          title: '全不靠 / 七星不靠',
          tag: '高番路线',
          targetFans: ['全不靠(12番)', '七星不靠(24番)'],
          targetFanIds: ['quan_bu_kao', 'qi_xing_bu_kao'],
          estimatedFan: 12 + flowerCount,
          shanten: evalBuka.bestShanten,
          recommendedDiscards: evalBuka.recommendedDiscards,
          keyDraws: evalBuka.keyDraws,
          totalKeyDrawRemaining: evalBuka.totalKeyDrawRemaining,
          explanation: `散牌与单张字牌多（${evalBuka.bestShanten} 向听，纯自摸进张），留三色错位 147/258/369 与单张字牌可反败为胜。`,
        });
      }
    }
  }

  // Route 8: 十三幺 (88番) — pure self-draw; require <=2 shanten, or 3-shanten only on wrecked hands
  const base13Sh = openCount === 0 ? calculateThirteenOrphansShanten(concealedCounts, 0) : 99;
  if (
    openCount === 0 &&
    canObtainThirteenOrphans(concealedCounts, visibleCounts) &&
    (base13Sh <= 2 || (base13Sh === 3 && stdShanten >= 4))
  ) {
    const orphanSet = new Set<TileKind>(THIRTEEN_ORPHANS_KINDS);
    const eval13 = evaluateRouteWithShantenFn(
      concealed,
      (c) => calculateThirteenOrphansShanten(c, 0),
      visibleCounts,
      (k) => (!orphanSet.has(k) ? 100 : (concealedCounts[k] ?? 0) >= 3 ? 60 : -40)
    );
    const orphansQualified =
      eval13.bestShanten <= 2 || (eval13.bestShanten === 3 && stdShanten >= 4);
    if (orphansQualified && eval13.totalKeyDrawRemaining > 0) {
      routes.push({
        id: 'thirteen_orphans',
        title: '十三幺（88番）',
        tag: '高番路线',
        targetFans: ['十三幺(88番)'],
        targetFanIds: ['shi_san_yao'],
        estimatedFan: 88 + flowerCount,
        shanten: eval13.bestShanten,
        recommendedDiscards: eval13.recommendedDiscards,
        keyDraws: eval13.keyDraws,
        totalKeyDrawRemaining: eval13.totalKeyDrawRemaining,
        explanation: `幺九与字牌种类极全，距十三幺仅 ${eval13.bestShanten} 向听，果断搏 88 番大牌！`,
      });
    }
  }

  // Sort routes: prioritize direct self-hu, then achievable 8-fan & low shanten & high effective draws.
  // Self-draw-only routes (cannot chi/pong core tiles) carry a real-game speed penalty when shanten > 0.
  const SELF_DRAW_ONLY_ROUTE_IDS = new Set([
    'seven_pairs',
    'knitted_straight',
    'knitted_honors',
    'thirteen_orphans',
  ]);
  const qualifiesEightFanBonus = (r: StrategyRecommendation): boolean => {
    if (r.estimatedFan < 8) return false;
    if (r.id === 'fastest' && r.tag !== '稳达8番' && r.title.includes('绝张')) return false;
    return r.shanten < 0 || r.totalKeyDrawRemaining > 0;
  };
  const scoreRoute = (r: StrategyRecommendation): number => {
    const selfDrawOnly = SELF_DRAW_ONLY_ROUTE_IDS.has(r.id);
    const drawFactor = selfDrawOnly && r.shanten > 0 ? 0.65 : 1;
    const selfDrawPenalty = selfDrawOnly && r.shanten > 0 ? r.shanten * 7 : 0;
    return (
      (qualifiesEightFanBonus(r) ? 30 : 0) -
      r.shanten * 14 -
      selfDrawPenalty +
      Math.min(20, r.totalKeyDrawRemaining * drawFactor) +
      Math.min(18, r.estimatedFan * 0.5)
    );
  };
  routes.sort((a, b) => {
    if (a.shanten < 0 && b.shanten >= 0) return -1;
    if (b.shanten < 0 && a.shanten >= 0) return 1;
    return scoreRoute(b) - scoreRoute(a);
  });

  // Always keep Top 3~5 diverse routes
  return routes.slice(0, 5);
}
