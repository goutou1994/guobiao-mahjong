import { analyzeCurrentHand, buildVisibleCounts } from './analyzer.js';
import {
  analyzeDiscardTenpai,
  calculateKnittedHonorsShanten,
  calculateKnittedStraightShanten,
  calculateSevenPairsShanten,
  calculateShanten,
  calculateStandardShanten,
  countMeldTiles,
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
  isWindTile,
  TOTAL_STANDARD_KINDS,
  WIND_EAST,
  type TileInstance,
  type TileKind,
} from './tiles.js';
import type {
  AvailableActions,
  Meld,
  PlayerActionPayload,
  SimpleMeld,
  Wind,
} from './types.js';

export interface BotContext {
  seat: number;
  hand: readonly TileInstance[];
  melds: readonly Meld[];
  flowerCount: number;
  prevalentWind: Wind;
  seatWind: Wind;
  wallRemaining: number;
  /** All public visible melds & discards on the table */
  allPublicMelds: readonly (readonly TileKind[])[];
  allDiscards: readonly TileKind[];
  /** Recent discards from opponents (for basic safety check) */
  opponentDiscards: readonly TileKind[];
}

function toSimpleMelds(melds: readonly Meld[]): SimpleMeld[] {
  return melds.map((m) => ({
    type: m.type,
    tiles: [...m.tileKinds],
    concealed: m.type === 'an_kong',
  }));
}

/**
 * Smart local AI bot decision during its own turn (discard / self-hu / an_kong / add_kong).
 * Respects MCR 8-fan minimum awareness (excluding flowers from the 8-fan threshold).
 */
export function decideBotTurnAction(
  ctx: BotContext,
  actions: AvailableActions
): PlayerActionPayload {
  // 1. Always take a legal self-draw Hu!
  if (actions.canSelfHu) {
    return { type: 'hu' };
  }

  const handKinds = ctx.hand.map((t) => t.kind);
  const simpleMelds = toSimpleMelds(ctx.melds);
  const visibleCounts = buildVisibleCounts(handKinds, ctx.allPublicMelds, ctx.allDiscards);

  // 2. Check if any discard leads directly to valid >= 8 fan Tenpai first
  const tenpaiOptions = analyzeDiscardTenpai(handKinds, simpleMelds, {
    prevalentWind: ctx.prevalentWind,
    seatWind: ctx.seatWind,
    flowerCount: ctx.flowerCount,
    visibleCounts,
  });
  const valid8Tenpai = tenpaiOptions.filter((o) =>
    o.waits.some((w) => (w.meetsMinimumDiscard || w.meetsMinimumSelfDraw) && w.remainingCount > 0)
  );

  // 3. Consider Kong (an_kong / add_kong) if it doesn't break valid 8-fan tenpai or close seven pairs
  if (actions.selfKongs.length > 0 && ctx.wallRemaining >= 6 && valid8Tenpai.length === 0) {
    const beforeBreakdown = calculateShanten(handKinds, simpleMelds.length, simpleMelds);
    const beforeSh = beforeBreakdown.shanten;
    const pursuingSevenPairs = simpleMelds.length === 0 && beforeBreakdown.sevenPairs <= 1 && beforeBreakdown.sevenPairs < beforeBreakdown.standard;
    if (!pursuingSevenPairs) {
      for (const k of actions.selfKongs) {
        if (k.type === 'an_kong') {
          const afterKinds = handKinds.filter((t) => t !== k.tileKind);
          const nextMelds: SimpleMeld[] = [
            ...simpleMelds,
            { type: 'an_kong', tiles: [k.tileKind, k.tileKind, k.tileKind, k.tileKind], concealed: true },
          ];
          const afterSh = calculateShanten(afterKinds, nextMelds.length, nextMelds).shanten;
          if (afterSh <= beforeSh) {
            return { type: 'an_kong', tileKind: k.tileKind };
          }
        } else if (k.type === 'add_kong') {
          const afterKinds = [...handKinds];
          const idx = afterKinds.indexOf(k.tileKind);
          if (idx >= 0) afterKinds.splice(idx, 1);
          const nextMelds: SimpleMeld[] = simpleMelds.map((m) =>
            m.type === 'pong' && m.tiles[0] === k.tileKind
              ? { ...m, type: 'add_kong', tiles: [...m.tiles, k.tileKind] }
              : m
          );
          const afterSh = calculateShanten(afterKinds, nextMelds.length, nextMelds).shanten;
          if (afterSh <= beforeSh) {
            return { type: 'add_kong', tileKind: k.tileKind };
          }
        }
      }
    }
  }

  if (valid8Tenpai.length > 0) {
    // Prefer highest remaining valid wait count, then highest maxFan
    valid8Tenpai.sort((a, b) => {
      const aValidRem = a.waits
        .filter((w) => w.meetsMinimumDiscard || w.meetsMinimumSelfDraw)
        .reduce((s, w) => s + w.remainingCount, 0);
      const bValidRem = b.waits
        .filter((w) => w.meetsMinimumDiscard || w.meetsMinimumSelfDraw)
        .reduce((s, w) => s + w.remainingCount, 0);
      return bValidRem - aValidRem || b.maxFan - a.maxFan;
    });
    const bestDiscardKind = valid8Tenpai[0].discardKind;
    const tileInst = ctx.hand.find((t) => t.kind === bestDiscardKind) ?? ctx.hand[ctx.hand.length - 1];
    return { type: 'discard', tileId: tileInst.id };
  }

  // 4. General discard scoring: shanten + ukeire + 8-fan synergy + basic defense
  const suitCounts = [0, 0, 0];
  for (const k of [...handKinds, ...simpleMelds.flatMap((m) => m.tiles)]) {
    if (isSuitTile(k)) suitCounts[getSuitIndex(k)]++;
  }
  const openTiles = simpleMelds.flatMap((m) => m.tiles);
  const compatibleFlushSuits = [0, 1, 2].filter((s) =>
    openTiles.every((t) => isHonorTile(t) || (isSuitTile(t) && getSuitIndex(t) === s))
  );
  const dominantSuit = compatibleFlushSuits.length
    ? compatibleFlushSuits.reduce((best, s) => (suitCounts[s] > suitCounts[best] ? s : best), compatibleFlushSuits[0])
    : -1;
  const pursuingFlush = dominantSuit >= 0 && suitCounts[dominantSuit] >= 8;

  const opponentSafeSet = new Set<TileKind>(ctx.opponentDiscards);
  const prevalentTile = WIND_EAST + ctx.prevalentWind;
  const seatTile = WIND_EAST + ctx.seatWind;
  const trappedInLowFanTenpai = tenpaiOptions.length > 0 && valid8Tenpai.length === 0 && ctx.wallRemaining > 16;

  const uniqueKinds = Array.from(new Set(handKinds));
  let bestKind = uniqueKinds[0];
  let bestScore = -Infinity;

  // Fast counts-based shanten evaluation (avoids reallocating arrays 400+ times per bot turn)
  const baseCounts = countTileKinds(handKinds);
  const openCount = simpleMelds.length;
  const meldTileCounts = countMeldTiles(simpleMelds);
  const evalShantenFast = (c: number[]): number => {
    let sh = calculateStandardShanten(c, openCount, meldTileCounts);
    if (openCount === 0) {
      sh = Math.min(sh, calculateSevenPairsShanten(c, 0));
      const ko = calculateKnittedHonorsShanten(c, 0);
      if (ko < sh) sh = ko;
    }
    if (openCount <= 1) {
      const ks = calculateKnittedStraightShanten(c, openCount);
      if (ks < sh) sh = ks;
    }
    return sh;
  };

  for (const d of uniqueKinds) {
    baseCounts[d]--;
    const curSh = evalShantenFast(baseCounts);

    // Count effective draws (ukeire)
    let ukeire = 0;
    for (let k = 0; k < TOTAL_STANDARD_KINDS; k++) {
      const avail = Math.max(0, 4 - (visibleCounts[k] ?? 0));
      if (avail === 0) continue;
      baseCounts[k]++;
      if (evalShantenFast(baseCounts) < curSh) ukeire += avail;
      baseCounts[k]--;
    }
    baseCounts[d]++;

    // If every tenpai option is < 8 fan early/mid-game, soften shanten penalty so bot can pivot toward 8-fan hands
    const shantenWeight = trappedInLowFanTenpai ? 35 : 100;
    let score = -curSh * shantenWeight + ukeire * 3.2;

    // 8-fan awareness heuristics:
    // Keep dragons / seat wind / prevalent wind pairs & pungs
    if (isDragonTile(d) || d === prevalentTile || d === seatTile) {
      const copies = baseCounts[d];
      if (copies >= 2) score -= 24;
      else score += 6; // isolated honor can be discarded if not flush
    } else if (isWindTile(d)) {
      const copies = baseCounts[d];
      if (copies === 1) score += 12; // discard isolated guest wind first
    }

    // Flush bonus: strongly prefer discarding off-suit tiles
    if (pursuingFlush) {
      if (isSuitTile(d) && getSuitIndex(d) !== dominantSuit) {
        score += 36;
      } else if (isSuitTile(d) && getSuitIndex(d) === dominantSuit) {
        score -= 18;
      }
    }

    // Prefer keeping central tiles (3..7) over isolated terminals
    if (isTerminal(d)) score += 5;
    if (isSimple(d) && getRank(d) >= 3 && getRank(d) <= 7) score -= 4;

    // Slight defense bonus late game: prefer discarding safe tiles already in discards
    if (ctx.wallRemaining < 45 && opponentSafeSet.has(d)) {
      score += 10;
    }

    if (score > bestScore) {
      bestScore = score;
      bestKind = d;
    }
  }

  const chosen = ctx.hand.find((t) => t.kind === bestKind) ?? ctx.hand[ctx.hand.length - 1];
  return { type: 'discard', tileId: chosen.id };
}

/**
 * Smart local AI bot decision during a claim window (hu / ming_kong / pong / chi / pass).
 */
export function decideBotClaimAction(
  ctx: BotContext,
  actions: AvailableActions
): PlayerActionPayload {
  // 1. Always Hu if legal!
  if (actions.canClaimHu) {
    return { type: 'hu' };
  }

  const claimKind = actions.claimTile?.kind;
  if (claimKind === undefined) return { type: 'pass' };

  const handKinds = ctx.hand.map((t) => t.kind);
  const simpleMelds = toSimpleMelds(ctx.melds);
  const visibleCounts = buildVisibleCounts(handKinds, ctx.allPublicMelds, ctx.allDiscards);
  const live = analyzeCurrentHand({
    concealed: handKinds,
    melds: simpleMelds,
    flowerCount: ctx.flowerCount,
    prevalentWind: ctx.prevalentWind,
    seatWind: ctx.seatWind,
    visibleCounts,
  });
  const curShanten = live.shanten.shanten;
  const hasStrongFanBase = live.confirmedFanTotal >= 4;
  const alreadyValidTenpai = live.waits.some(
    (w) => (w.meetsMinimumDiscard || w.meetsMinimumSelfDraw) && w.remainingCount > 0
  );
  const pursuingSevenPairs =
    simpleMelds.length === 0 &&
    live.shanten.sevenPairs <= 1 &&
    live.shanten.sevenPairs < live.shanten.standard;
  const pursuingPungHand =
    !simpleMelds.some((m) => m.type === 'chi') &&
    live.potentialTrends.some((t) => t.id === 'peng_peng_he');

  // Detect active flush suit so bot doesn't blindly chi/pong off-suit tiles and ruin 混一色/清一色
  const allOwnTiles = [...handKinds, ...simpleMelds.flatMap((m) => m.tiles)];
  const openTiles = simpleMelds.flatMap((m) => m.tiles);
  let activeFlushSuit = -1;
  for (let s = 0; s < 3; s++) {
    const openOk = openTiles.every((t) => isHonorTile(t) || (isSuitTile(t) && getSuitIndex(t) === s));
    if (!openOk) continue;
    const suitCount = allOwnTiles.filter((t) => isSuitTile(t) && getSuitIndex(t) === s).length;
    const honorCount = allOwnTiles.filter(isHonorTile).length;
    if (suitCount >= 8 || (suitCount >= 6 && suitCount + honorCount >= 10)) {
      activeFlushSuit = s;
      break;
    }
  }
  const fitsActiveFlush = (k: TileKind): boolean =>
    activeFlushSuit < 0 || isHonorTile(k) || (isSuitTile(k) && getSuitIndex(k) === activeFlushSuit);

  // Fair 13-tile post-discard shanten after claiming into a 14-tile hand
  const bestPostDiscardShanten = (hand14: readonly TileKind[], meldsAfter: readonly SimpleMeld[]): number => {
    let best = 99;
    const seen = new Set<TileKind>();
    for (let i = 0; i < hand14.length; i++) {
      const k = hand14[i];
      if (seen.has(k)) continue;
      seen.add(k);
      const rem13 = [...hand14];
      rem13.splice(i, 1);
      const sh = calculateShanten(rem13, meldsAfter.length, meldsAfter).shanten;
      if (sh < best) best = sh;
    }
    return best;
  };

  const prevalentTile = WIND_EAST + ctx.prevalentWind;
  const seatTile = WIND_EAST + ctx.seatWind;

  // 2. Ming Kong: take if dragon/wind or already have fan base AND doesn't break valid 8-fan tenpai / seven pairs / flush
  if (actions.canClaimMingKong && ctx.wallRemaining >= 8 && !alreadyValidTenpai && !pursuingSevenPairs && fitsActiveFlush(claimKind)) {
    const isValuableHonor =
      isDragonTile(claimKind) || claimKind === prevalentTile || claimKind === seatTile;
    const afterHand = [...handKinds];
    for (let i = 0; i < 3; i++) {
      const idx = afterHand.indexOf(claimKind);
      if (idx >= 0) afterHand.splice(idx, 1);
    }
    const nextMelds: SimpleMeld[] = [
      ...simpleMelds,
      { type: 'ming_kong', tiles: [claimKind, claimKind, claimKind, claimKind], concealed: false },
    ];
    const afterShanten = calculateShanten(afterHand, nextMelds.length, nextMelds).shanten;
    if ((isValuableHonor || hasStrongFanBase) && afterShanten <= curShanten) {
      return { type: 'ming_kong' };
    }
  }

  // 3. Pong: take if reaches valid >= 8-fan tenpai, or valuable honor / pung/flush synergy that genuinely improves post-discard shanten
  if (actions.canClaimPong) {
    const isValuableHonor =
      isDragonTile(claimKind) || claimKind === prevalentTile || claimKind === seatTile;

    // Simulate hand after pong
    const afterHand = [...handKinds];
    for (let i = 0; i < 2; i++) {
      const idx = afterHand.indexOf(claimKind);
      if (idx >= 0) afterHand.splice(idx, 1);
    }
    const nextMelds: SimpleMeld[] = [
      ...simpleMelds,
      { type: 'pong', tiles: [claimKind, claimKind, claimKind], concealed: false },
    ];
    const afterTenpai = analyzeDiscardTenpai(afterHand, nextMelds, {
      prevalentWind: ctx.prevalentWind,
      seatWind: ctx.seatWind,
      flowerCount: ctx.flowerCount,
      visibleCounts,
    });
    if (
      afterTenpai.some((o) =>
        o.waits.some((w) => (w.meetsMinimumDiscard || w.meetsMinimumSelfDraw) && w.remainingCount > 0)
      )
    ) {
      return { type: 'pong' };
    }

    if (!alreadyValidTenpai && !pursuingSevenPairs && fitsActiveFlush(claimKind)) {
      const afterShanten = bestPostDiscardShanten(afterHand, nextMelds);
      const isPungTrend = live.potentialTrends.some(
        (t) => t.id === 'peng_peng_he' || t.id === 'hun_yi_se' || t.id === 'qing_yi_se'
      );

      if (isValuableHonor && afterShanten <= curShanten) {
        return { type: 'pong' };
      }
      if ((isPungTrend || hasStrongFanBase) && afterShanten < curShanten) {
        return { type: 'pong' };
      }
    }
  }

  // 4. Chi: be selective so we don't destroy 门前清/七对/碰碰和/混清一色 unless it gives valid >= 8-fan tenpai
  if (actions.chiOptions.length > 0) {
    for (const chi of actions.chiOptions) {
      const afterHand = [...handKinds];
      for (const uk of chi.useKinds) {
        const idx = afterHand.indexOf(uk);
        if (idx >= 0) afterHand.splice(idx, 1);
      }
      const nextMelds: SimpleMeld[] = [
        ...simpleMelds,
        { type: 'chi', tiles: [...chi.sequence], concealed: false },
      ];

      // Always chi if it reaches >= 8 fan tenpai immediately!
      const afterTenpai = analyzeDiscardTenpai(afterHand, nextMelds, {
        prevalentWind: ctx.prevalentWind,
        seatWind: ctx.seatWind,
        flowerCount: ctx.flowerCount,
        visibleCounts,
      });
      if (
        afterTenpai.some((o) =>
          o.waits.some((w) => (w.meetsMinimumDiscard || w.meetsMinimumSelfDraw) && w.remainingCount > 0)
        )
      ) {
        return { type: 'chi', useKinds: chi.useKinds };
      }

      if (alreadyValidTenpai || pursuingSevenPairs || pursuingPungHand || !fitsActiveFlush(claimKind)) {
        continue;
      }

      // Otherwise only chi if already open or strong fan base AND strictly improves post-discard 13-tile shanten
      const afterShanten = bestPostDiscardShanten(afterHand, nextMelds);
      const alreadyOpen = ctx.melds.some((m) => m.type !== 'an_kong');
      if ((alreadyOpen || hasStrongFanBase) && afterShanten < curShanten) {
        return { type: 'chi', useKinds: chi.useKinds };
      }
    }
  }

  return { type: 'pass' };
}
