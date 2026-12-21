import { describe, expect, it } from 'vitest';
import {
  analyzeCurrentHand,
  analyzeDiscardTenpai,
  buildVisibleCounts,
  calculateShanten,
  codeToTileKind,
  decideBotClaimAction,
  findTenpaiWaits,
  generateAdvisorPrompt,
  parseTileCodes,
  recommendStrategies,
  DEFAULT_ROOM_CONFIG,
  FAN_MAP,
  type GameStateView,
} from '../index.js';

describe('Shanten, Tenpai, Recommender & Advisor Prompt', () => {
  it('computes exact shanten for standard, seven pairs, thirteen orphans, and knitted hands', () => {
    // Complete standard hand -> -1
    const winStd = parseTileCodes('1m 2m 3m 4p 5p 6p 7s 8s 9s 5z 5z 5z 2m 2m');
    expect(calculateShanten(winStd, 0).standard).toBe(-1);

    // Tenpai standard hand (waiting 1m/4m) -> 0
    const tenpaiStd = parseTileCodes('2m 3m 4p 5p 6p 7s 8s 9s 5z 5z 5z 8p 8p');
    expect(calculateShanten(tenpaiStd, 0).shanten).toBe(0);

    // Tenpai seven pairs (6 pairs + 1 single) -> 0
    const tenpai7 = parseTileCodes('1m 1m 3m 3m 5p 5p 7p 7p 2s 2s 9s 9s 5z');
    expect(calculateShanten(tenpai7, 0).sevenPairs).toBe(0);

    // Tenpai thirteen orphans (12 unique + 1 pair) -> 0
    const tenpai13 = parseTileCodes('1m 9m 1p 9p 1s 9s 1z 2z 3z 4z 5z 6z 1m');
    expect(calculateShanten(tenpai13, 0).thirteenOrphans).toBe(0);

    // Tenpai knitted straight (8/9 knitted + 1 meld + 1 pair) -> 0
    const tenpaiKnitted = parseTileCodes('1m 4m 7m 2p 5p 8p 3s 6s 4s 5s 6s 5z 5z');
    expect(calculateShanten(tenpaiKnitted, 0).knittedStraight).toBe(0);
  });

  it('finds all tenpai waits with accurate remaining visible counts & 8-fan eligibility', () => {
    // 13-tile pure flush tenpai waiting on 1m, 4m, 7m
    const hand13 = parseTileCodes('2m 3m 4m 5m 6m 6m 6m 7m 8m 9m 5m 5m 5m');
    // Suppose two 4m are already in discards
    const visible = buildVisibleCounts(hand13, [], parseTileCodes('4m 4m'));
    const waits = findTenpaiWaits(hand13, [], {
      prevalentWind: 0,
      seatWind: 0,
      flowerCount: 0,
      visibleCounts: visible,
    });

    const waitKinds = waits.map((w) => w.tileKind);
    expect(waitKinds).toContain(codeToTileKind('1m'));
    expect(waitKinds).toContain(codeToTileKind('4m'));

    const wait4m = waits.find((w) => w.tileKind === codeToTileKind('4m'))!;
    // 1 in hand + 2 in discards = 3 visible -> 1 remaining
    expect(wait4m.remainingCount).toBe(1);
    expect(wait4m.meetsMinimumDiscard).toBe(true);
    expect(wait4m.discardScore.totalFan).toBeGreaterThanOrEqual(24);
  });

  it('analyzes discard-to-tenpai options for a 14-tile hand', () => {
    // 14-tile hand: discard 9p to listen on 1m/4m with 清一色? No, mix with 9p
    const hand14 = parseTileCodes('2m 3m 4m 5m 6m 7m 8m 9m 2m 2m 2m 6m 6m 9p');
    const visible = buildVisibleCounts(hand14, [], []);
    const opts = analyzeDiscardTenpai(hand14, [], {
      prevalentWind: 0,
      seatWind: 0,
      flowerCount: 1,
      visibleCounts: visible,
    });
    expect(opts.length).toBeGreaterThan(0);
    expect(opts[0].discardKind).toBe(codeToTileKind('9p'));
    expect(opts[0].hasValid8FanWait).toBe(true);
  });

  it('recommends fair Top 3~5 routes using strictly public visible info', () => {
    const hand14 = parseTileCodes('1m 2m 3m 5m 6m 8m 9m 5z 5z 6z 6z 2p 8s 4s');
    // Mark all 4 copies of 7m as visible in discards so recommender cannot claim 7m has remaining draws
    const visible = buildVisibleCounts(hand14, [], parseTileCodes('7m 7m 7m 7m'));
    const routes = recommendStrategies({
      concealed: hand14,
      melds: [],
      flowerCount: 2,
      prevalentWind: 0,
      seatWind: 0,
      visibleCounts: visible,
    });

    expect(routes.length).toBeGreaterThanOrEqual(2);
    expect(routes.length).toBeLessThanOrEqual(5);
    // Verify 7m (0 remaining visible) never appears as a positive-remaining key draw
    for (const r of routes) {
      for (const kd of r.keyDraws) {
        if (kd.tileKind === codeToTileKind('7m')) {
          expect(kd.remaining).toBe(0);
        }
      }
    }
    // Live hand analysis reports confirmed base fan EXCLUDING flowers (flowers only add after reaching 8 fan)
    const live = analyzeCurrentHand({
      concealed: hand14,
      melds: [],
      flowerCount: 2,
      prevalentWind: 0,
      seatWind: 0,
      visibleCounts: visible,
    });
    expect(live.flowerCount).toBe(2);
    expect(live.confirmedFanTotal).toBe(2); // 门前清(2) only; flowers do not count toward 8-fan minimum
    expect(live.neededForEight).toBe(6);
  });

  it('generates structured Chinese LLM advisor prompt with all required sections', () => {
    const mockState: GameStateView = {
      phase: 'playing_turn',
      config: { ...DEFAULT_ROOM_CONFIG, scoringMode: 'simple' },
      mySeat: 0,
      roundNumber: 1,
      totalRounds: 4,
      prevalentWind: 0,
      dealerSeat: 0,
      currentTurnSeat: 0,
      wallRemaining: 68,
      wallTotal: 144,
      dice: [3, 5],
      players: [
        {
          seat: 0,
          name: '新手玩家',
          tileTheme: 'classic',
          customBackColor: '#16805f',
          isBot: false,
          isHost: true,
          connected: true,
          ready: true,
          autoPlay: false,
          score: 0,
          seatWind: 0,
          handCount: 14,
          hand: parseTileCodes('1m 2m 3m 4p 5p 6p 7s 8s 9s 5z 5z 2m 3m 9p').map((k, i) => ({
            id: i,
            kind: k,
          })),
          drawnTileId: 13,
          melds: [],
          flowers: [{ id: 136, kind: 34 }],
          discards: [{ tile: { id: 200, kind: codeToTileKind('1z') }, called: false }],
        },
        {
          seat: 1,
          name: '青龙AI',
          tileTheme: 'classic',
          customBackColor: '#1d6fa5',
          isBot: true,
          isHost: false,
          connected: true,
          ready: true,
          autoPlay: false,
          score: 0,
          seatWind: 1,
          handCount: 13,
          melds: [],
          flowers: [],
          discards: [{ tile: { id: 201, kind: codeToTileKind('9s') }, called: false }],
        },
        {
          seat: 2,
          name: '白虎AI',
          tileTheme: 'classic',
          customBackColor: '#9f2d2d',
          isBot: true,
          isHost: false,
          connected: true,
          ready: true,
          autoPlay: false,
          score: 0,
          seatWind: 2,
          handCount: 13,
          melds: [],
          flowers: [],
          discards: [],
        },
        {
          seat: 3,
          name: '朱雀AI',
          tileTheme: 'classic',
          customBackColor: '#5b4b8a',
          isBot: true,
          isHost: false,
          connected: true,
          ready: true,
          autoPlay: false,
          score: 0,
          seatWind: 3,
          handCount: 13,
          melds: [],
          flowers: [],
          discards: [],
        },
      ],
      lastDiscard: null,
      availableActions: {
        canDiscard: true,
        canSelfHu: false,
        selfKongs: [],
        canClaimHu: false,
        canClaimPong: false,
        canClaimMingKong: false,
        chiOptions: [],
        canPass: false,
      },
      turnDeadline: null,
      lastEvent: null,
      roundSettlement: null,
      serverAddresses: [],
    };

    const prompt = generateAdvisorPrompt(mockState);
    expect(prompt).toContain('8 番起和，花牌不计入 8 番起和门槛');
    expect(prompt).toContain('花牌仅在达 8 番后加分');
    expect(prompt).not.toContain('利用花牌');
    expect(prompt).toContain('普通包铳模式');
    expect(prompt).toContain('一万');
    expect(prompt).toContain('红中');
    expect(prompt).toContain('春(花)');
    expect(prompt).toContain('四家牌河与副露明细');
    expect(prompt).toContain('点炮防守与读牌分析');
  });

  it('detects 和绝张 (+4 fan) in findTenpaiWaits and excludes impossible 5th-copy waits', () => {
    // Open pong of 5z (箭刻 2) + open pong of 1z (圈风刻 2) + 234p + 78s + 88p (missing 万 -> 缺一门 1)
    // Normally 箭刻(2) + 圈风刻(2) + 缺一门(1) = 5 base fan (< 8 even with 2 flowers!).
    // If 3 copies of 9s are already publicly discarded, winning on 9s adds 和绝张 (+4) -> 9 base fan + 2 flowers = 11!
    const melds = [
      { type: 'pong' as const, tiles: parseTileCodes('5z 5z 5z'), concealed: false },
      { type: 'pong' as const, tiles: parseTileCodes('1z 1z 1z'), concealed: false },
    ];
    // Hand13 (7 tiles + 2 melds = 13): 2p 3p 4p 7s 8s 8p 8p -> waits on 6s and 9s
    const hand13 = parseTileCodes('2p 3p 4p 7s 8s 8p 8p');
    const visible = buildVisibleCounts(
      hand13,
      melds.map((m) => m.tiles),
      parseTileCodes('9s 9s 9s')
    );
    const waits = findTenpaiWaits(hand13, melds, {
      prevalentWind: 0,
      seatWind: 1,
      flowerCount: 2,
      visibleCounts: visible,
    });

    const wait6s = waits.find((w) => w.tileKind === codeToTileKind('6s'))!;
    expect(wait6s).toBeDefined();
    expect(wait6s.meetsMinimumDiscard).toBe(false); // 5 base fan < 8 even with 2 flowers
    expect(wait6s.discardScore.totalFan).toBe(5); // flowers not added before reaching 8 base fan

    const wait9s = waits.find((w) => w.tileKind === codeToTileKind('9s'))!;
    expect(wait9s).toBeDefined();
    expect(wait9s.remainingCount).toBe(1);
    expect(wait9s.discardScore.fans.map((f) => f.id)).toContain('he_jue_zhang');
    expect(wait9s.meetsMinimumDiscard).toBe(true); // 箭刻(2) + 圈风刻(2) + 缺一门(1) + 和绝张(4) = 9 base fan!
    expect(wait9s.discardScore.totalFan).toBe(11); // 9 base + 2 flowers = 11!

    // Also verify 4-copy exclusion across melds + concealed:
    // Meld pong 3m (3 copies) + hand 3m 4m 5m 6m 2p 3p 4p 7s 8s 9s -> 3m MUST NOT appear in waits!
    const meldsOne = [{ type: 'pong' as const, tiles: parseTileCodes('3m 3m 3m'), concealed: false }];
    const hand3m = parseTileCodes('3m 4m 5m 6m 2p 3p 4p 7s 8s 9s');
    const vis3m = buildVisibleCounts(hand3m, meldsOne.map((m) => m.tiles), []);
    const waits3m = findTenpaiWaits(hand3m, meldsOne, {
      prevalentWind: 0,
      seatWind: 0,
      flowerCount: 0,
      visibleCounts: vis3m,
    });
    expect(waits3m.map((w) => w.tileKind)).not.toContain(codeToTileKind('3m'));
    expect(waits3m.map((w) => w.tileKind)).toContain(codeToTileKind('6m'));
  });

  it('recommends valid >= 8 fan discard over invalid < 8 fan tenpai and recognizes 清龙 / 三色三同顺 / 花龙', () => {
    // Open meld 789s (no 门前清/不求人/断幺). Concealed 11 tiles: 456m 456p 56s 22m + 7m
    // - Discard 4m (kind 3) -> waits 4s/7s (7 remaining, ONLY 2~3 fan < 8, CANNOT HU!)
    // - Discard 7m (kind 6) -> waits 4s (三色三同顺 8 + 平和 2 = 10 fan >= 8, VALID!) & 7s
    // Pure shanten/ukeire tie-breaker would wrongly pick 4m (lower TileKind); Route 1 MUST pick 7m!
    const meldsOpen = [{ type: 'chi' as const, tiles: parseTileCodes('7s 8s 9s'), concealed: false }];
    const handChoice = parseTileCodes('4m 5m 6m 4p 5p 6p 5s 6s 2m 2m 7m');
    const visChoice = buildVisibleCounts(handChoice, meldsOpen.map((m) => m.tiles), []);
    const routesChoice = recommendStrategies({
      concealed: handChoice,
      melds: meldsOpen,
      flowerCount: 0,
      prevalentWind: 0,
      seatWind: 0,
      visibleCounts: visChoice,
    });
    const fastest = routesChoice.find((r) => r.id === 'fastest')!;
    expect(fastest.title).toBe('直接听牌起和');
    expect(fastest.shanten).toBe(0);
    expect(fastest.recommendedDiscards).toEqual([codeToTileKind('7m')]);

    // Hand close to 清龙 (12345678m + 234p + 88s + 1p)
    const handDragon = parseTileCodes('1m 2m 3m 4m 5m 6m 7m 8m 2p 3p 4p 8s 8s 1p');
    const visDragon = buildVisibleCounts(handDragon, [], []);
    const routesDragon = recommendStrategies({
      concealed: handDragon,
      melds: [],
      flowerCount: 0,
      prevalentWind: 0,
      seatWind: 0,
      visibleCounts: visDragon,
    });
    expect(routesDragon.some((r) => r.id.startsWith('pure_straight_'))).toBe(true);

    // Hand close to 三色三同顺 (456m 456p 45s + 222m + 9p 9p + 1z)
    const handMixed = parseTileCodes('4m 5m 6m 4p 5p 6p 4s 5s 2m 2m 2m 9p 9p 1z');
    const visMixed = buildVisibleCounts(handMixed, [], []);
    const routesMixed = recommendStrategies({
      concealed: handMixed,
      melds: [],
      flowerCount: 0,
      prevalentWind: 0,
      seatWind: 0,
      visibleCounts: visMixed,
    });
    expect(routesMixed.some((r) => r.id === 'mixed_triple_chow_4')).toBe(true);

    // Hand close to 花龙 (123m 456p 78s + 222p + 9m 9m + 1z)
    const handHua = parseTileCodes('1m 2m 3m 4p 5p 6p 7s 8s 2p 2p 2p 9m 9m 1z');
    const visHua = buildVisibleCounts(handHua, [], []);
    const routesHua = recommendStrategies({
      concealed: handHua,
      melds: [],
      flowerCount: 0,
      prevalentWind: 0,
      seatWind: 0,
      visibleCounts: visHua,
    });
    expect(routesHua.some((r) => r.id.startsWith('hua_long_'))).toBe(true);
  });

  it('does not double-count called discards in generateAdvisorPrompt remaining wait counts', () => {
    const baseState: GameStateView = {
      phase: 'playing_turn',
      config: { ...DEFAULT_ROOM_CONFIG },
      mySeat: 0,
      roundNumber: 1,
      totalRounds: 4,
      prevalentWind: 0,
      dealerSeat: 0,
      currentTurnSeat: 0,
      wallRemaining: 60,
      wallTotal: 144,
      dice: [2, 4],
      players: [
        {
          seat: 0,
          name: '本家',
          tileTheme: 'classic',
          customBackColor: '#16805f',
          isBot: false,
          isHost: true,
          connected: true,
          ready: true,
          autoPlay: false,
          score: 0,
          seatWind: 0,
          handCount: 13,
          // Pure flush tenpai waiting on 9m
          hand: parseTileCodes('1m 2m 3m 4m 5m 6m 7m 8m 2m 2m 2m 5m 5m').map((k, i) => ({
            id: i,
            kind: k,
          })),
          drawnTileId: null,
          melds: [],
          flowers: [],
          discards: [{ tile: { id: 100, kind: codeToTileKind('9m') }, called: true }],
        },
        {
          seat: 1,
          name: '下家',
          tileTheme: 'classic',
          customBackColor: '#1d6fa5',
          isBot: true,
          isHost: false,
          connected: true,
          ready: true,
          autoPlay: false,
          score: 0,
          seatWind: 1,
          handCount: 10,
          melds: [
            {
              type: 'pong',
              tiles: [
                { id: 100, kind: codeToTileKind('9m') },
                { id: 101, kind: codeToTileKind('9m') },
                { id: 102, kind: codeToTileKind('9m') },
              ],
              tileKinds: [codeToTileKind('9m'), codeToTileKind('9m'), codeToTileKind('9m')],
              fromSeat: 0,
              calledTile: codeToTileKind('9m'),
            },
          ],
          flowers: [],
          discards: [],
        },
        {
          seat: 2,
          name: '对家',
          tileTheme: 'classic',
          customBackColor: '#9f2d2d',
          isBot: true,
          isHost: false,
          connected: true,
          ready: true,
          autoPlay: false,
          score: 0,
          seatWind: 2,
          handCount: 13,
          melds: [],
          flowers: [],
          discards: [],
        },
        {
          seat: 3,
          name: '上家',
          tileTheme: 'classic',
          customBackColor: '#5b4b8a',
          isBot: true,
          isHost: false,
          connected: true,
          ready: true,
          autoPlay: false,
          score: 0,
          seatWind: 3,
          handCount: 13,
          melds: [],
          flowers: [],
          discards: [],
        },
      ],
      lastDiscard: null,
      availableActions: {
        canDiscard: false,
        canSelfHu: false,
        selfKongs: [],
        canClaimHu: false,
        canClaimPong: false,
        canClaimMingKong: false,
        chiOptions: [],
        canPass: false,
      },
      turnDeadline: null,
      lastEvent: null,
      roundSettlement: null,
      serverAddresses: [],
    };

    // 3 copies of 9m are in seat 1's pong (1 of which was seat 0's called discard) -> 1 copy MUST remain, NOT 0!
    const prompt = generateAdvisorPrompt(baseState);
    expect(prompt).toContain('九万');
    expect(prompt).toContain('剩1张');
  });

  it('recommends direct self-Hu, filters dead routes, respects open meld suit in 混一色, and finds 三色三步高/一色三步高', () => {
    // 1. Direct self-Hu when drawnTile completes a valid >= 8 fan hand
    const win14 = parseTileCodes('1m 2m 3m 4m 5m 6m 7m 8m 9m 2p 3p 4p 8s 8s');
    const visWin = buildVisibleCounts(win14, [], []);
    const routesWin = recommendStrategies({
      concealed: win14,
      melds: [],
      flowerCount: 0,
      prevalentWind: 0,
      seatWind: 0,
      visibleCounts: visWin,
      drawnTile: codeToTileKind('9m'),
    });
    expect(routesWin[0].id).toBe('direct_self_hu');
    expect(routesWin[0].shanten).toBe(-1);
    expect(routesWin[0].estimatedFan).toBeGreaterThanOrEqual(16);

    // 2. Dead route filtering: 清龙 missing 9m, but ALL 4 copies of 9m are already discarded -> must NOT recommend 清龙!
    const deadDragon13 = parseTileCodes('1m 2m 3m 4m 5m 6m 7m 8m 2p 3p 4p 8s 8s');
    const visDead = buildVisibleCounts(deadDragon13, [], parseTileCodes('9m 9m 9m 9m'));
    const routesDead = recommendStrategies({
      concealed: deadDragon13,
      melds: [],
      flowerCount: 0,
      prevalentWind: 0,
      seatWind: 0,
      visibleCounts: visDead,
    });
    expect(routesDead.some((r) => r.id === 'pure_straight_0')).toBe(false);

    // 3. Compatible suit for 混一色 when open meld is 筒 (even though hand has more 万: 6万 vs 5筒)
    const openTong = [{ type: 'chi' as const, tiles: parseTileCodes('1p 2p 3p'), concealed: false }];
    const handMixedSuit = parseTileCodes('5p 5p 6z 6z 6z 1m 2m 3m 5m 7m 9m');
    const visMixedSuit = buildVisibleCounts(handMixedSuit, openTong.map((m) => m.tiles), []);
    const routesHalf = recommendStrategies({
      concealed: handMixedSuit,
      melds: openTong,
      flowerCount: 2,
      prevalentWind: 0,
      seatWind: 0,
      visibleCounts: visMixedSuit,
    });
    const tongHalf = routesHalf.find((r) => r.id === 'half_flush_1');
    expect(tongHalf).toBeDefined();
    expect(tongHalf!.recommendedDiscards.every((k) => k < 9)).toBe(true); // recommends discarding off-suit 万!

    // 3b. 混一色 must NEVER recommend discarding the player's ONLY honor tile
    const handOneHonor = parseTileCodes('1m 2m 3m 4m 5m 6m 7m 8m 9m 2m 2m 5m 5m 1z');
    const visOneHonor = buildVisibleCounts(handOneHonor, [], []);
    const routesOneHonor = recommendStrategies({
      concealed: handOneHonor,
      melds: [],
      flowerCount: 0,
      prevalentWind: 0,
      seatWind: 0,
      visibleCounts: visOneHonor,
    });
    const wanHalf = routesOneHonor.find((r) => r.id === 'half_flush_0');
    if (wanHalf) {
      expect(wanHalf.recommendedDiscards).not.toContain(codeToTileKind('1z'));
    }

    // 4. 三色三步高 (234m + 345p + 45s waiting 6s)
    const handMixedShift = parseTileCodes('2m 3m 4m 3p 4p 5p 4s 5s 7m 8m 9m 8p 8p 1z');
    const visMixedShift = buildVisibleCounts(handMixedShift, [], []);
    const routesMixedShift = recommendStrategies({
      concealed: handMixedShift,
      melds: [],
      flowerCount: 0,
      prevalentWind: 0,
      seatWind: 0,
      visibleCounts: visMixedShift,
    });
    expect(routesMixedShift.some((r) => r.id.startsWith('mixed_shifted_'))).toBe(true);

    // 5. 一色三步高 (234m + 345m + 45m waiting 6m)
    const handPureShift = parseTileCodes('2m 3m 4m 3m 4m 5m 4m 5m 6p 7p 8p 9s 9s 1z');
    const visPureShift = buildVisibleCounts(handPureShift, [], []);
    const routesPureShift = recommendStrategies({
      concealed: handPureShift,
      melds: [],
      flowerCount: 0,
      prevalentWind: 0,
      seatWind: 0,
      visibleCounts: visPureShift,
    });
    expect(routesPureShift.some((r) => r.id.startsWith('pure_shifted_0_'))).toBe(true);
  });

  it('guards 4-copy quadruple shanten and prunes dead 1-shanten routes (清龙/组合龙/十三幺)', () => {
    // 1. 4 copies of 1m + 3 complete melds (13 tiles) CANNOT win on any tile -> 1-shanten, NOT 0!
    const deadQuad13 = parseTileCodes('1m 1m 1m 1m 2p 3p 4p 5s 6s 7s 5z 5z 5z');
    expect(calculateShanten(deadQuad13, 0).standard).toBe(1);

    // But 123m + 4444m + 567p + 888s (13 tiles) CAN win on 1m (234m + 444m + 11m) -> 0-shanten!
    const validQuad13 = parseTileCodes('1m 2m 3m 4m 4m 4m 4m 5p 6p 7p 8s 8s 8s');
    expect(calculateShanten(validQuad13, 0).standard).toBe(0);

    // 2. 1-shanten 清龙 missing 9m AND missing 1p/4p: even though 1p/4p are alive,
    // all 4 copies of 9m are discarded -> 清龙 is 100% impossible and MUST be pruned!
    const deadDragon1Shanten = parseTileCodes('1m 2m 3m 4m 5m 6m 7m 8m 2p 3p 8s 8s 1z');
    const visDead9m = buildVisibleCounts(deadDragon1Shanten, [], parseTileCodes('9m 9m 9m 9m'));
    const routesDeadDragon = recommendStrategies({
      concealed: deadDragon1Shanten,
      melds: [],
      flowerCount: 0,
      prevalentWind: 0,
      seatWind: 0,
      visibleCounts: visDead9m,
    });
    expect(routesDeadDragon.some((r) => r.id === 'pure_straight_0')).toBe(false);

    // 3. 1-shanten 组合龙 missing 9s AND missing pair: all 4 copies of 9s discarded -> MUST prune 组合龙!
    const deadKnitted = parseTileCodes('1m 4m 7m 2p 5p 8p 3s 6s 4s 5s 6s 5z 1z');
    const visDead9s = buildVisibleCounts(deadKnitted, [], parseTileCodes('9s 9s 9s 9s'));
    const routesDeadKnitted = recommendStrategies({
      concealed: deadKnitted,
      melds: [],
      flowerCount: 0,
      prevalentWind: 0,
      seatWind: 0,
      visibleCounts: visDead9s,
    });
    expect(routesDeadKnitted.some((r) => r.id === 'knitted_straight')).toBe(false);

    // 4. 十三幺 missing 7z when all 4 copies of 7z are discarded -> MUST prune 十三幺!
    const dead13 = parseTileCodes('1m 9m 1p 9p 1s 9s 1z 2z 3z 4z 5z 6z 2m');
    const visDead7z = buildVisibleCounts(dead13, [], parseTileCodes('7z 7z 7z 7z'));
    const routesDead13 = recommendStrategies({
      concealed: dead13,
      melds: [],
      flowerCount: 0,
      prevalentWind: 0,
      seatWind: 0,
      visibleCounts: visDead7z,
    });
    expect(routesDead13.some((r) => r.id === 'thirteen_orphans')).toBe(false);

    // 5. Dead 0-remaining 8-fan tenpai must NOT show as "直接听牌起和" and should clearly advise changing waits
    const deadWait14 = parseTileCodes('1m 1m 3m 3m 5p 5p 7p 7p 2s 2s 9s 9s 5z 6z');
    const visDead5z6z = buildVisibleCounts(deadWait14, [], parseTileCodes('5z 5z 5z 6z 6z 6z'));
    const routesDeadWait = recommendStrategies({
      concealed: deadWait14,
      melds: [],
      flowerCount: 0,
      prevalentWind: 0,
      seatWind: 0,
      visibleCounts: visDead5z6z,
    });
    const fastestDead = routesDeadWait.find((r) => r.id === 'fastest');
    expect(fastestDead?.title).toBe('听口已绝张（建议换听）');
    expect(fastestDead?.explanation).toContain('剩余 0 张');

    // 6. 全不靠 prunes dead knitted permutations instead of recommending a dead permutation
    // Hand matches perm [1,2,3] (147m 258p 369s) with 5 honors (1z..5z), but 6z & 7z AND 8p & 9s are all dead (0 remaining)!
    // So perm [1,2,3] only has 5 obtainable honors + 7 obtainable suit tiles = 12 < 14 (DEAD!),
    // while another perm [3,1,2] has 5 + 9 = 14 obtainable -> route must NOT report 0/1-shanten on dead perm [1,2,3]!
    const deadBuka13 = parseTileCodes('1m 4m 7m 2p 5p 3s 6s 1z 2z 3z 4z 5z 9m');
    const visDeadBuka = buildVisibleCounts(
      deadBuka13,
      [],
      parseTileCodes('6z 6z 6z 6z 7z 7z 7z 7z 8p 8p 8p 8p 9s 9s 9s 9s')
    );
    const routesBuka = recommendStrategies({
      concealed: deadBuka13,
      melds: [],
      flowerCount: 0,
      prevalentWind: 0,
      seatWind: 0,
      visibleCounts: visDeadBuka,
    });
    const bukaRoute = routesBuka.find((r) => r.id === 'knitted_honors');
    // Dead perm [1,2,3] would have claimed 1-shanten; alive perms are >= 5 shanten -> pruned!
    expect(bukaRoute).toBeUndefined();

    // 7. 混一色 estimatedFan with 三风刻 must NOT double-count guest wind 幺九刻
    const windHalfMelds = [
      { type: 'pong' as const, tiles: parseTileCodes('1z 1z 1z'), concealed: false },
      { type: 'pong' as const, tiles: parseTileCodes('2z 2z 2z'), concealed: false },
      { type: 'pong' as const, tiles: parseTileCodes('3z 3z 3z'), concealed: false },
    ];
    const windHalfHand = parseTileCodes('2m 3m 5m 6m 8m');
    const visWindHalf = buildVisibleCounts(
      windHalfHand,
      windHalfMelds.map((m) => m.tiles),
      []
    );
    const routesWindHalf = recommendStrategies({
      concealed: windHalfHand,
      melds: windHalfMelds,
      flowerCount: 0,
      prevalentWind: 0,
      seatWind: 0,
      visibleCounts: visWindHalf,
    });
    const wanWindHalf = routesWindHalf.find((r) => r.id === 'half_flush_0');
    expect(wanWindHalf).toBeDefined();
    // 混一色(6) + 三风刻(12) + 圈风刻(2) + 门风刻(2) = 22 (NOT 24 from guest winds 2z/3z!)
    expect(wanWindHalf!.estimatedFan).toBe(22);
  });

  it('guards cross-meld 4-copy dead wait in shanten, respects 和绝张/selfHuResult in Route 0, and protects bot routes on claim', () => {
    // 1. Open pong of 3m (3 copies) + isolated 4th 3m in hand + 3 completed melds = 13 tiles
    // Cannot wait on a 5th 3m -> shanten MUST be 1, NOT 0!
    const meld3m = [{ type: 'pong' as const, tiles: parseTileCodes('3m 3m 3m'), concealed: false }];
    const deadMeldQuad10 = parseTileCodes('1p 2p 3p 4s 5s 6s 7s 8s 9s 3m');
    expect(calculateShanten(deadMeldQuad10, meld3m.length, meld3m).standard).toBe(1);
    const liveDead = analyzeCurrentHand({
      concealed: deadMeldQuad10,
      melds: meld3m,
      flowerCount: 0,
      prevalentWind: 0,
      seatWind: 0,
      visibleCounts: buildVisibleCounts(deadMeldQuad10, [meld3m[0].tiles], []),
    });
    expect(liveDead.shanten.shanten).toBe(1);
    expect(liveDead.waits).toEqual([]);

    // 2. Route 0 recognizes direct self-Hu enabled by 和绝张 (+4 fan) from visibleCounts
    // Open pong 5z (箭刻 2) + open pong 9m (幺九刻 1) + 234p + 789s + 88m (self-draw 9s as 4th copy -> 箭刻2 + 幺九刻1 + 和绝张4 + 自摸1 = 8 base + 1 flower = 9!)
    const meldsJue = [
      { type: 'pong' as const, tiles: parseTileCodes('5z 5z 5z'), concealed: false },
      { type: 'pong' as const, tiles: parseTileCodes('9m 9m 9m'), concealed: false },
    ];
    const handJue14 = parseTileCodes('2p 3p 4p 7s 8s 9s 8m 8m');
    const visJue = buildVisibleCounts(
      handJue14,
      meldsJue.map((m) => m.tiles),
      parseTileCodes('9s 9s 9s')
    );
    const routesJue = recommendStrategies({
      concealed: handJue14,
      melds: meldsJue,
      flowerCount: 1,
      prevalentWind: 0,
      seatWind: 1,
      visibleCounts: visJue,
      drawnTile: codeToTileKind('9s'),
    });
    expect(routesJue[0].id).toBe('direct_self_hu');
    expect(routesJue[0].estimatedFan).toBe(9);

    // 3. 三色三步高 (6) + open 箭刻 (2) = 8 fan -> tagged 稳达8番 (NOT 6 fan!)
    const openDragon = [{ type: 'pong' as const, tiles: parseTileCodes('5z 5z 5z'), concealed: false }];
    const handStepWithDragon = parseTileCodes('2m 3m 4m 3p 4p 5p 4s 5s 8m 8m 1z');
    const routesStepDragon = recommendStrategies({
      concealed: handStepWithDragon,
      melds: openDragon,
      flowerCount: 0,
      prevalentWind: 0,
      seatWind: 1,
      visibleCounts: buildVisibleCounts(handStepWithDragon, [openDragon[0].tiles], []),
    });
    const stepRoute = routesStepDragon.find((r) => r.id.startsWith('mixed_shifted_'));
    expect(stepRoute).toBeDefined();
    expect(stepRoute!.estimatedFan).toBeGreaterThanOrEqual(8);
    expect(stepRoute!.tag).toBe('稳达8番');

    // 4. Bot pursuing 混一色 (万 + honors) must NOT blindly chi an off-suit 筒 tile when it doesn't reach 8-fan tenpai
    const botHand = parseTileCodes('1m 2m 3m 5m 7m 8m 8m 5z 5z 6z 7z 5p 6p').map((k, i) => ({
      id: i + 1,
      kind: k,
    }));
    const botAct = decideBotClaimAction(
      {
        seat: 1,
        hand: botHand,
        melds: [],
        flowerCount: 3,
        prevalentWind: 0,
        seatWind: 1,
        wallRemaining: 50,
        allPublicMelds: [],
        allDiscards: [codeToTileKind('4p')],
        opponentDiscards: [codeToTileKind('4p')],
      },
      {
        canDiscard: false,
        canSelfHu: false,
        selfKongs: [],
        canClaimHu: false,
        canClaimPong: false,
        canClaimMingKong: false,
        chiOptions: [
          {
            useKinds: [codeToTileKind('5p'), codeToTileKind('6p')],
            sequence: [codeToTileKind('4p'), codeToTileKind('5p'), codeToTileKind('6p')],
          },
        ],
        canPass: true,
        claimTile: { id: 99, kind: codeToTileKind('4p') },
        claimFromSeat: 0,
      }
    );
    expect(botAct.type).toBe('pass');
  });

  it('attaches valid canonical targetFanIds from FAN_MAP to every recommended strategy route', () => {
    const sampleHands = [
      parseTileCodes('1m 2m 3m 4p 5p 6p 7s 8s 9s 2m 3m 5z 5z 8p'),
      parseTileCodes('1m 4m 7m 2p 5p 8p 3s 6s 9s 1z 2z 3z 4z 5z'),
      parseTileCodes('2m 2m 4m 4m 5p 5p 7p 7p 3s 3s 8s 8s 5z 9m'),
      parseTileCodes('1m 2m 3m 5m 6m 7m 8m 8m 5z 5z 6z 7z 2p 9s'),
    ];
    for (const hand of sampleHands) {
      const routes = recommendStrategies({
        concealed: hand,
        melds: [],
        flowerCount: 1,
        prevalentWind: 0,
        seatWind: 0,
        visibleCounts: buildVisibleCounts(hand, [], []),
      });
      expect(routes.length).toBeGreaterThan(0);
      for (const route of routes) {
        expect(route.targetFanIds.length).toBeGreaterThan(0);
        for (const id of route.targetFanIds) {
          expect(FAN_MAP.has(id)).toBe(true);
        }
      }
    }
  });

  it('excludes dead 0-remaining waits from direct tenpai keyDraws and estimatedFan, and keeps fanCatalog tips consistent with flower rules', () => {
    // 1. Hand discarding 9p waits on 1m (dead: 0 remaining, higher fan via 老少副/清一色 etc.) and 4m (live)
    // Open pong 5z (箭刻 2) + open pong 6z (双箭刻 6 total) + concealed 123m 23m 555m 2z 2z 9p:
    // Discarding 9p -> 混一色(6) + 双箭刻(6) = 12 base fan on both 1m and 4m;
    // Wait on 1m has 123m+123m 一般高 (+1 = 13 fan) and 4m has 123m+234m (12 fan).
    // Mark all 4 copies of 1m visible so 1m is dead (0 remaining) while 4m is still live.
    const melds = [
      { type: 'pong' as const, tiles: parseTileCodes('5z 5z 5z'), concealed: false },
      { type: 'pong' as const, tiles: parseTileCodes('6z 6z 6z'), concealed: false },
    ];
    const hand14 = parseTileCodes('1m 2m 3m 2m 3m 2z 2z 9p');
    const vis = buildVisibleCounts(hand14, [melds[0].tiles, melds[1].tiles], [
      codeToTileKind('1m'),
      codeToTileKind('1m'),
      codeToTileKind('1m'),
    ]);
    const routes = recommendStrategies({
      concealed: hand14,
      melds,
      flowerCount: 0,
      prevalentWind: 0,
      seatWind: 1,
      visibleCounts: vis,
    });
    const fastest = routes.find((r) => r.id === 'fastest');
    expect(fastest).toBeDefined();
    expect(fastest!.title).toBe('直接听牌起和');
    expect(fastest!.keyDraws.every((kd) => kd.remaining > 0)).toBe(true);
    expect(fastest!.keyDraws.some((kd) => kd.tileKind === codeToTileKind('1m'))).toBe(false);
    expect(fastest!.keyDraws.some((kd) => kd.tileKind === codeToTileKind('4m'))).toBe(true);

    // 2. Non-flower fan tips must not mislead beginners into thinking flowers count toward 8-fan minimum
    for (const def of FAN_MAP.values()) {
      if (def.id === 'hua_pai' || !def.tip) continue;
      expect(def.tip).not.toMatch(/或花牌即满|箭刻\/花牌|平和\/花牌/);
    }
  });

  it('applies stricter thresholds and self-draw penalties for seven pairs & knitted straight routes', () => {
    // 1. Ordinary hand with 3 pairs (sevenPairs=3, standard=2) must NOT recommend 七对子
    const threePairsHand = parseTileCodes('2m 2m 3m 4m 5p 5p 6p 7p 3s 4s 8s 8s 1z 9m');
    const routes3Pairs = recommendStrategies({
      concealed: threePairsHand,
      melds: [],
      flowerCount: 0,
      prevalentWind: 0,
      seatWind: 0,
      visibleCounts: buildVisibleCounts(threePairsHand, [], []),
    });
    expect(routes3Pairs.some((r) => r.id === 'seven_pairs')).toBe(false);

    // 2. Hand with 4 pairs AND solid 2-shanten standard shape (chows/taatsu) must NOT spam 七对子
    const fourPairsGoodStd = parseTileCodes('2m 2m 3m 4m 5m 5m 6p 6p 7p 8p 3s 3s 4s 9s');
    const routes4PairsGoodStd = recommendStrategies({
      concealed: fourPairsGoodStd,
      melds: [],
      flowerCount: 0,
      prevalentWind: 0,
      seatWind: 0,
      visibleCounts: buildVisibleCounts(fourPairsGoodStd, [], []),
    });
    expect(routes4PairsGoodStd.some((r) => r.id === 'seven_pairs')).toBe(false);

    // 3. Hand with 5 pairs (1-shanten seven pairs) MUST still recommend 七对子
    const fivePairsHand = parseTileCodes('1m 1m 4m 4m 6p 6p 9p 9p 2s 2s 5z 6z 7z 3s');
    const routes5Pairs = recommendStrategies({
      concealed: fivePairsHand,
      melds: [],
      flowerCount: 0,
      prevalentWind: 0,
      seatWind: 0,
      visibleCounts: buildVisibleCounts(fivePairsHand, [], []),
    });
    expect(routes5Pairs.some((r) => r.id === 'seven_pairs')).toBe(true);

    // 4. Hand with only 6/9 knitted tiles + meld + pair (missing 3 specific self-draw tiles) must NOT recommend 组合龙
    const sixKnittedHand = parseTileCodes('1m 4m 7m 2p 5p 3s 2s 3s 4s 5z 5z 6p 7p 8m');
    const routes6Knitted = recommendStrategies({
      concealed: sixKnittedHand,
      melds: [],
      flowerCount: 0,
      prevalentWind: 0,
      seatWind: 0,
      visibleCounts: buildVisibleCounts(sixKnittedHand, [], []),
    });
    expect(routes6Knitted.some((r) => r.id === 'knitted_straight')).toBe(false);

    // 5. Hand with 8/9 knitted tiles + meld + pair (1-shanten 组合龙) MUST still recommend 组合龙
    const eightKnittedHand = parseTileCodes('1m 4m 7m 2p 5p 8p 3s 6s 2m 3m 4m 5z 5z 9m');
    const routes8Knitted = recommendStrategies({
      concealed: eightKnittedHand,
      melds: [],
      flowerCount: 0,
      prevalentWind: 0,
      seatWind: 0,
      visibleCounts: buildVisibleCounts(eightKnittedHand, [], []),
    });
    expect(routes8Knitted.some((r) => r.id === 'knitted_straight')).toBe(true);
  });
});
