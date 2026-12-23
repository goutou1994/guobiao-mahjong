import { describe, expect, it } from 'vitest';
import {
  codeToTileKind,
  parseTileCodes,
  type TileInstance,
  type TileKind,
} from '@mahjong/shared';
import { MahjongGameEngine } from '../gameEngine.js';

function makeWallFromHands(
  seatHands13: [TileKind[], TileKind[], TileKind[], TileKind[]],
  dealerExtra: TileKind,
  remainingFront: TileKind[],
  remainingTail: TileKind[] = []
): TileInstance[] {
  const wall: TileInstance[] = [];
  let id = 1;
  // Deal order: 13 rounds of seat 0, 1, 2, 3
  for (let i = 0; i < 13; i++) {
    for (let s = 0; s < 4; s++) {
      wall.push({ id: id++, kind: seatHands13[s][i] });
    }
  }
  // 14th tile for dealer (seat 0)
  wall.push({ id: id++, kind: dealerExtra });
  // Front draws
  for (const k of remainingFront) {
    wall.push({ id: id++, kind: k });
  }
  // Tail draws (popped from end, so push in reverse of desired pop order)
  for (let i = remainingTail.length - 1; i >= 0; i--) {
    wall.push({ id: id++, kind: remainingTail[i] });
  }
  return wall;
}

function setup4PlayerEngine(config?: Parameters<typeof MahjongGameEngine>[0]): MahjongGameEngine {
  const engine = new MahjongGameEngine(config, () => 0.5);
  expect(engine.joinHuman('tok0', '房主').ok).toBe(true);
  expect(engine.joinHuman('tok1', '玩家B').ok).toBe(true);
  expect(engine.joinHuman('tok2', '玩家C').ok).toBe(true);
  expect(engine.joinHuman('tok3', '玩家D').ok).toBe(true);
  return engine;
}

describe('Authoritative MahjongGameEngine State Machine', () => {
  it('supports adding/removing bots, host config, reconnect, and strict view culling', () => {
    const engine = new MahjongGameEngine();
    expect(engine.joinHuman('host1', '老王').ok).toBe(true);
    expect(engine.addBot('host1').ok).toBe(true);
    expect(engine.addBot('host1').ok).toBe(true);
    expect(engine.addBot('host1').ok).toBe(true);
    expect(engine.updateConfig('host1', { scoringMode: 'simple', turnTimeoutSec: 45 }).ok).toBe(true);
    expect(engine.startMatch('host1').ok).toBe(true);

    // View culling check: seat 0 sees own hand, NEVER sees seats 1/2/3 hands
    const view0 = engine.getStateViewForSeat(0);
    expect(view0.players[0]?.hand?.length).toBe(14);
    expect(view0.players[1]?.hand).toBeUndefined();
    expect(view0.players[2]?.hand).toBeUndefined();
    expect(view0.players[3]?.hand).toBeUndefined();

    // Disconnect & reconnect restores exact seat
    expect(engine.disconnectHuman('host1')).toBe(0);
    expect(engine.players[0]?.connected).toBe(false);
    const rejoin = engine.joinHuman('host1', '老王');
    expect(rejoin.ok).toBe(true);
    expect(rejoin.seat).toBe(0);
    expect(engine.players[0]?.connected).toBe(true);
  });

  it('replaces initial and mid-game flower tiles from wall tail', () => {
    const engine = setup4PlayerEngine({ enableFlowers: true });
    const h0 = parseTileCodes('1f 2m 3m 4m 5p 6p 7p 2s 3s 4s 6s 7s 8s');
    const h1 = parseTileCodes('1m 2m 3m 4m 5m 6m 7m 8m 9m 1p 2p 3p 4p');
    const h2 = parseTileCodes('1p 2p 3p 4p 5p 6p 7p 8p 9p 1s 2s 3s 4s');
    const h3 = parseTileCodes('1s 2s 3s 4s 5s 6s 7s 8s 9s 1z 2z 3z 4z');
    // Dealer extra is 5z; seat 1's first draw is flower 2f; tail replacements are 8m (for 1f) and 9m (for 2f)
    const wall = makeWallFromHands(
      [h0, h1, h2, h3],
      codeToTileKind('5z'),
      parseTileCodes('2f 3z 4z 5z'),
      parseTileCodes('8m 9m')
    );

    engine.startMatch('tok0', wall);
    // Initial flower 1f replaced by 8m
    expect(engine.players[0]!.flowers.map((f) => f.kind)).toEqual([codeToTileKind('1f')]);
    expect(engine.players[0]!.hand.some((t) => t.kind === codeToTileKind('1f'))).toBe(false);
    expect(engine.players[0]!.hand.some((t) => t.kind === codeToTileKind('8m'))).toBe(true);
    // Wall head/tail tracking: 53 dealt from head, 1 initial flower replaced from tail
    const viewAfterDeal = engine.getStateViewForSeat(0);
    expect(viewAfterDeal.wallHeadDrawn).toBe(53);
    expect(viewAfterDeal.wallTailDrawn).toBe(1);
    expect(
      (viewAfterDeal.wallHeadDrawn ?? 0) + (viewAfterDeal.wallTailDrawn ?? 0) + viewAfterDeal.wallRemaining
    ).toBe(viewAfterDeal.wallTotal);

    // Seat 0 discards 5z -> seat 1 draws 2f (head +1) -> replaced by 9m (tail +1)!
    const tile5z = engine.players[0]!.hand.find((t) => t.kind === codeToTileKind('5z'))!;
    expect(engine.handleAction(0, { type: 'discard', tileId: tile5z.id }).ok).toBe(true);
    expect(engine.currentTurnSeat).toBe(1);
    expect(engine.players[1]!.flowers.map((f) => f.kind)).toEqual([codeToTileKind('2f')]);
    expect(engine.players[1]!.hand.some((t) => t.kind === codeToTileKind('9m'))).toBe(true);
    const viewAfterMidFlower = engine.getStateViewForSeat(1);
    expect(viewAfterMidFlower.wallHeadDrawn).toBe(54);
    expect(viewAfterMidFlower.wallTailDrawn).toBe(2);
    expect(
      (viewAfterMidFlower.wallHeadDrawn ?? 0) +
        (viewAfterMidFlower.wallTailDrawn ?? 0) +
        viewAfterMidFlower.wallRemaining
    ).toBe(viewAfterMidFlower.wallTotal);
  });

  it('enforces claim priority (Hu > Pong > Chi) and supports multi-hu (一炮多响)', () => {
    const engine = setup4PlayerEngine({ enableFlowers: false, scoringMode: 'simple' });

    // Seat 0 holds 5m to discard
    const h0 = parseTileCodes('1p 1p 2p 3p 4p 5p 6p 7p 8p 9p 1z 2z 3z');
    // Seat 1 (下家) can Chi 5m (holds 4m 6m) AND can Hu? No, let's give Seat 1 Chi only
    const h1 = parseTileCodes('4m 6m 1s 2s 3s 7s 8s 9s 1z 1z 2z 3z 4z');
    // Seat 2 (对家) can Hu on 5m with 清一色 (24 fan)!
    const h2 = parseTileCodes('1m 2m 3m 4m 6m 7m 8m 9m 2m 2m 2m 9m 9m');
    // Seat 3 (上家) can ALSO Hu on 5m with 七对 (24 fan)!
    const h3 = parseTileCodes('1p 1p 3p 3p 7p 7p 2s 2s 8s 8s 5z 5z 5m');

    const wall = makeWallFromHands(
      [h0, h1, h2, h3],
      codeToTileKind('5m'),
      parseTileCodes('1s 2s 3s 4s')
    );

    engine.startMatch('tok0', wall);
    const tile5m = engine.players[0]!.hand.find((t) => t.kind === codeToTileKind('5m'))!;
    engine.handleAction(0, { type: 'discard', tileId: tile5m.id });

    expect(engine.phase).toBe('waiting_claims');
    expect(engine.getAvailableActions(1).chiOptions.length).toBeGreaterThan(0);
    expect(engine.getAvailableActions(2).canClaimHu).toBe(true);
    expect(engine.getAvailableActions(3).canClaimHu).toBe(true);

    // Seat 1 chooses Chi first, but must wait for Hu seats
    expect(engine.handleAction(1, { type: 'chi', useKinds: [codeToTileKind('4m'), codeToTileKind('6m')] }).ok).toBe(true);
    expect(engine.phase).toBe('waiting_claims');

    // Both Seat 2 & Seat 3 choose Hu -> 一炮多响!
    expect(engine.handleAction(2, { type: 'hu' }).ok).toBe(true);
    expect(engine.handleAction(3, { type: 'hu' }).ok).toBe(true);

    expect(engine.phase).toBe('round_end');
    expect(engine.roundSettlement?.winners.map((w) => w.seat)).toEqual([2, 3]);
    // Simple mode: discarder seat 0 pays both winners, seat 1 pays 0!
    expect(engine.roundSettlement?.scoreDeltas[1]).toBe(0);
    expect(engine.roundSettlement?.scoreDeltas[0]).toBeLessThan(0);
  });

  it('enforces same-turn pass-hu lock (同巡过胡) and resets after own draw', () => {
    const engine = setup4PlayerEngine({ enableFlowers: false });
    const h0 = parseTileCodes('1p 2p 3p 4p 5p 6p 7p 8p 9p 1z 2z 3z 4z');
    // Seat 1 is listening on 5m with 七对 (24 fan)
    const h1 = parseTileCodes('1p 1p 3p 3p 7p 7p 2s 2s 8s 8s 5z 5z 5m');
    // Seat 2 also holds a 5m to discard right after!
    const h2 = parseTileCodes('5m 1s 2s 3s 4s 5s 6s 7s 8s 9s 1z 2z 3z');
    const h3 = parseTileCodes('1m 2m 3m 4m 6m 7m 8m 9m 2p 3p 4p 6z 7z');

    const wall = makeWallFromHands(
      [h0, h1, h2, h3],
      codeToTileKind('5m'),
      parseTileCodes('9p 9p 9p 9p')
    );

    engine.startMatch('tok0', wall);
    // Seat 0 discards 5m
    const t5m = engine.players[0]!.hand.find((t) => t.kind === codeToTileKind('5m'))!;
    engine.handleAction(0, { type: 'discard', tileId: t5m.id });
    expect(engine.getAvailableActions(1).canClaimHu).toBe(true);

    // Seat 1 passes Hu -> passedHu becomes true
    engine.handleAction(1, { type: 'pass' });
    // Now seat 1 draws (clears passedHu!), discards 9p; wait let's test pass-hu BEFORE seat 1 draws:
    // So test Seat 2 passing Hu on Seat 0's discard, then Seat 1 discards the same 5m!
    const engine2 = setup4PlayerEngine({ enableFlowers: false });
    const wall2 = makeWallFromHands(
      [h0, h2, h1, h3], // seat 1 has 5m, seat 2 is tenpai on 5m!
      codeToTileKind('5m'),
      parseTileCodes('9p 9p 9p 9p')
    );
    engine2.startMatch('tok0', wall2);
    const s0_5m = engine2.players[0]!.hand.find((t) => t.kind === codeToTileKind('5m'))!;
    engine2.handleAction(0, { type: 'discard', tileId: s0_5m.id });
    expect(engine2.getAvailableActions(2).canClaimHu).toBe(true);
    engine2.handleAction(2, { type: 'pass' });
    expect(engine2.players[2]!.passedHu).toBe(true);

    // Seat 1 draws 9p and discards 5m -> Seat 2 MUST be locked out of Hu on same turn!
    const s1_5m = engine2.players[1]!.hand.find((t) => t.kind === codeToTileKind('5m'))!;
    engine2.handleAction(1, { type: 'discard', tileId: s1_5m.id });
    expect(engine2.getAvailableActions(2).canClaimHu).toBe(false);
    // Now Seat 2 draws -> passedHu resets to false
    expect(engine2.currentTurnSeat).toBe(2);
    expect(engine2.players[2]!.passedHu).toBe(false);
  });

  it('supports robbing kong (抢杠和)', () => {
    const engine = setup4PlayerEngine({ enableFlowers: false });
    const h0 = parseTileCodes('5m 5m 5m 1p 2p 3p 4p 5p 6p 7p 8p 9p 1z');
    // Seat 1 waits on 5m with 七对 (24 fan)
    const h1 = parseTileCodes('1p 1p 3p 3p 7p 7p 2s 2s 8s 8s 5z 5z 5m');
    const h2 = parseTileCodes('1s 2s 3s 4s 5s 6s 7s 8s 9s 1z 2z 3z 4z');
    const h3 = parseTileCodes('1m 2m 3m 4m 6m 7m 8m 9m 2p 3p 4p 6z 7z');
    const wall = makeWallFromHands([h0, h1, h2, h3], codeToTileKind('2z'), parseTileCodes('9s 9s 9s 9s'));

    engine.startMatch('tok0', wall);
    // Set up Seat 0 already having an open Pong of 5m and holding the 4th 5m
    const p0 = engine.players[0]!;
    const three5m = p0.hand.filter((t) => t.kind === codeToTileKind('5m'));
    p0.hand = p0.hand.filter((t) => t.kind !== codeToTileKind('5m'));
    p0.melds.push({
      type: 'pong',
      tiles: three5m,
      tileKinds: three5m.map((t) => t.kind),
      fromSeat: 3,
      calledTile: codeToTileKind('5m'),
    });
    // Replace 2z with 4th 5m
    p0.hand = p0.hand.filter((t) => t.kind !== codeToTileKind('2z'));
    p0.hand.push({ id: 999, kind: codeToTileKind('5m') });

    // Seat 0 declares add_kong on 5m
    expect(engine.handleAction(0, { type: 'add_kong', tileKind: codeToTileKind('5m') }).ok).toBe(true);
    expect(engine.phase).toBe('waiting_claims');
    const avail1 = engine.getAvailableActions(1);
    expect(avail1.canClaimHu).toBe(true);
    expect(avail1.claimHuResult?.fans.map((f) => f.id)).toContain('qiang_gang_he');

    expect(engine.handleAction(1, { type: 'hu' }).ok).toBe(true);
    expect(engine.phase).toBe('round_end');
    expect(engine.roundSettlement?.winners[0].seat).toBe(1);
  });

  it('handles exhaust draw (荒庄流局), timeout safe action, and auto-play hosting (托管)', () => {
    const engine = setup4PlayerEngine({ enableFlowers: false });
    const h0 = parseTileCodes('1m 3m 5m 7m 9m 2p 4p 6p 8p 1s 3s 5s 7s');
    const h1 = parseTileCodes('2m 4m 6m 8m 1p 3p 5p 7p 9p 2s 4s 6s 8s');
    const h2 = parseTileCodes('1m 3m 5m 7m 9m 2p 4p 6p 8p 1s 3s 5s 7s');
    const h3 = parseTileCodes('2m 4m 6m 8m 1p 3p 5p 7p 9p 2s 4s 6s 8s');
    // Only 1 extra tile in wall!
    const wall = makeWallFromHands([h0, h1, h2, h3], codeToTileKind('1z'), [codeToTileKind('2z')]);

    engine.startMatch('tok0', wall);
    // Timeout discards drawn tile (1z)
    expect(engine.executeTimeout()).toBe(true);
    expect(engine.currentTurnSeat).toBe(1);

    // Enable auto-play for seat 1 and execute -> discards 2z -> wall empty -> draw game!
    engine.toggleAutoPlay(1, true);
    expect(engine.executeAutoPlayForSeat(1)).toBe(true);
    expect(engine.phase).toBe('round_end');
    expect(engine.roundSettlement?.isDraw).toBe(true);
  });

  it('supports independent host toggles for recommender/advisor prompt and player avatar upload', () => {
    const engine = new MahjongGameEngine();
    const tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

    expect(engine.joinHuman('hostA', '房主甲', tinyPng).ok).toBe(true);
    expect(engine.joinHuman('guestB', '牌友乙').ok).toBe(true);

    // Host toggles recommender OFF and keeps advisor prompt ON
    expect(engine.updateConfig('hostA', { enableRecommender: false, enableAdvisorPrompt: true }).ok).toBe(true);
    expect(engine.config.enableRecommender).toBe(false);
    expect(engine.config.enableAdvisorPrompt).toBe(true);

    // Non-host cannot modify config
    expect(engine.updateConfig('guestB', { enableRecommender: true }).ok).toBe(false);
    expect(engine.config.enableRecommender).toBe(false);

    // Guest uploads valid avatar & rejects invalid payload
    expect(engine.updateAvatar('guestB', 'javascript:alert(1)').ok).toBe(false);
    expect(engine.updateAvatar('guestB', tinyPng).ok).toBe(true);

    // Both avatars appear in broadcast views for all players
    const viewForGuest = engine.getStateViewForSeat(1);
    expect(viewForGuest.players[0]?.avatar).toBe(tinyPng);
    expect(viewForGuest.players[1]?.avatar).toBe(tinyPng);
    expect(viewForGuest.config.enableRecommender).toBe(false);
    expect(viewForGuest.config.enableAdvisorPrompt).toBe(true);

    // Clearing avatar works cleanly
    expect(engine.updateAvatar('guestB', null).ok).toBe(true);
    expect(engine.getStateViewForSeat(0).players[1]?.avatar).toBeNull();

    // Renaming updates the seat and is visible to all players; empty names are rejected
    expect(engine.updateName('guestB', '  改名乙  ').ok).toBe(true);
    expect(engine.players[1]?.name).toBe('改名乙');
    expect(engine.getStateViewForSeat(0).players[1]?.name).toBe('改名乙');
    expect(engine.updateName('guestB', '   ').ok).toBe(false);
    expect(engine.updateName('unknown', '路人').ok).toBe(false);
    expect(engine.updateName('guestB', '测试超长昵称一二三四五六七八九十').ok).toBe(true);
    expect(engine.players[1]?.name).toBe('测试超长昵称一二三四五六七八');

    // Per-seat tile style sync: changing seat 0 to Kirby does NOT overwrite guestB or bots, and is visible to everyone!
    expect(engine.addBot('hostA').ok).toBe(true);
    expect(engine.updateTileStyle('hostA', 'kirby', '#ec4899').ok).toBe(true);
    expect(engine.updateTileStyle('guestB', 'classic', '#b91c1c').ok).toBe(true);

    const viewFromGuest = engine.getStateViewForSeat(1);
    expect(viewFromGuest.players[0]?.tileTheme).toBe('kirby');
    expect(viewFromGuest.players[1]?.tileTheme).toBe('classic');
    expect(viewFromGuest.players[1]?.customBackColor).toBe('#b91c1c');
    expect(viewFromGuest.players[2]?.tileTheme).toBe('classic'); // AI bot remains independent!
    expect(viewFromGuest.gmMode).toBe(false);

    engine.gmMode = true;
    expect(engine.getStateViewForSeat(0).gmMode).toBe(true);
  });

  it('never allows self-draw Hu immediately after Chi or Pong (must discard instead)', () => {
    const engine = setup4PlayerEngine({ enableFlowers: false });
    const h0 = parseTileCodes('1p 2p 3p 4p 5p 6p 7p 8p 9p 1z 2z 3z 4z');
    // Seat 1 has a complete-on-5m 清一色 hand AND holds two 5m so it can ALSO Pong 5m!
    // 1m 2m 3m 4m 5m 6m 7m 8m 9m 5m 5m 2m 2m (13 tiles) -> on 5m can Hu OR Pong!
    const h1 = parseTileCodes('1m 2m 3m 4m 5m 6m 7m 8m 9m 5m 5m 2m 2m');
    const h2 = parseTileCodes('1s 2s 3s 4s 5s 6s 7s 8s 9s 1z 2z 3z 4z');
    const h3 = parseTileCodes('1p 2p 3p 4p 5p 6p 7p 8p 9p 5z 5z 6z 7z');
    const wall = makeWallFromHands([h0, h1, h2, h3], codeToTileKind('5m'), parseTileCodes('9s 9s 9s 9s'));

    engine.startMatch('tok0', wall);
    const t5m = engine.players[0]!.hand.find((t) => t.kind === codeToTileKind('5m'))!;
    engine.handleAction(0, { type: 'discard', tileId: t5m.id });

    // Seat 1 chooses Pong instead of Hu
    expect(engine.handleAction(1, { type: 'pong' }).ok).toBe(true);
    expect(engine.phase).toBe('playing_turn');
    expect(engine.currentTurnSeat).toBe(1);

    // Seat 1 now has 11 hand tiles + 1 meld = 14 tiles, drawnTileId === null -> MUST NOT be able to self-Hu!
    const avail1 = engine.getAvailableActions(1);
    expect(avail1.canDiscard).toBe(true);
    expect(avail1.canSelfHu).toBe(false);
    expect(engine.handleAction(1, { type: 'hu' }).ok).toBe(false);
  });

  it('preserves 杠上开花 when a kong replacement draws a flower and replaces into a winning tile', () => {
    const engine = setup4PlayerEngine({ enableFlowers: true });
    // Seat 0 holds 4 copies of 5z + 2m 3m 4m 5p 6p 7p 3s 4s 5s + extra 8m (waits on 8m after an_kong 5z!)
    const h0 = parseTileCodes('5z 5z 5z 5z 2m 3m 4m 5p 6p 7p 3s 4s 5s');
    const h1 = parseTileCodes('1m 2m 3m 4m 5m 6m 7m 8m 9m 1p 2p 3p 4p');
    const h2 = parseTileCodes('1p 2p 3p 4p 5p 6p 7p 8p 9p 1s 2s 3s 4s');
    const h3 = parseTileCodes('1s 2s 3s 4s 5s 6s 7s 8s 9s 1z 2z 3z 4z');
    // Tail pop order: first pops 1f (flower!), then pops 8m (winning tile!)
    const wall = makeWallFromHands(
      [h0, h1, h2, h3],
      codeToTileKind('8m'),
      parseTileCodes('9p 9p'),
      parseTileCodes('1f 8m')
    );

    engine.startMatch('tok0', wall);
    expect(engine.handleAction(0, { type: 'an_kong', tileKind: codeToTileKind('5z') }).ok).toBe(true);
    const avail0 = engine.getAvailableActions(0);
    expect(avail0.canSelfHu).toBe(true);
    expect(avail0.selfHuResult?.fans.map((f) => f.id)).toContain('gang_shang_kai_hua');
  });

  it('rejects malformed payloads safely and assigns unique dummy IDs for multiple opponent an_kongs', () => {
    const engine = setup4PlayerEngine({ enableFlowers: false });
    // Malformed config & actions must not throw
    expect(engine.updateConfig('tok0', null as unknown as Record<string, never>).ok).toBe(false);
    expect(
      engine.updateConfig('tok0', {
        scoringMode: 'hacked' as 'mcr',
        matchLength: 'infinite' as 'round',
      }).ok
    ).toBe(true);
    expect(engine.config.scoringMode).toBe('mcr');
    expect(engine.config.matchLength).toBe('round');
    expect(engine.removeBot('tok0', 99).ok).toBe(false);

    const h0 = parseTileCodes('5z 5z 5z 5z 6z 6z 6z 6z 2m 3m 4m 5p 6p');
    const h1 = parseTileCodes('1m 2m 3m 4m 5m 6m 7m 8m 9m 1p 2p 3p 4p');
    const h2 = parseTileCodes('1p 2p 3p 4p 5p 6p 7p 8p 9p 1s 2s 3s 4s');
    const h3 = parseTileCodes('1s 2s 3s 4s 5s 6s 7s 8s 9s 1z 2z 3z 4z');
    const wall = makeWallFromHands([h0, h1, h2, h3], codeToTileKind('7p'), parseTileCodes('9s 9s'), parseTileCodes('8m 9m'));
    engine.startMatch('tok0', wall);

    expect(engine.handleAction(0, null as unknown as never).ok).toBe(false);
    expect(engine.handleAction(0, { type: 'an_kong', tileKind: codeToTileKind('5z') }).ok).toBe(true);
    expect(engine.handleAction(0, { type: 'an_kong', tileKind: codeToTileKind('6z') }).ok).toBe(true);

    // Opponent view must hide tileKinds AND give distinct negative dummy tile IDs across both an_kongs
    const view1 = engine.getStateViewForSeat(1);
    const hiddenIds = view1.players[0]!.melds.flatMap((m) => m.tiles.map((t) => t.id));
    expect(hiddenIds.length).toBe(8);
    expect(new Set(hiddenIds).size).toBe(8);
    expect(view1.players[0]!.melds.every((m) => m.tileKinds.every((k) => k === -1))).toBe(true);
  });

  it('forbids an_kong/add_kong immediately after Chi/Pong (official MCR rule) and clears lastDiscard on claim', () => {
    const engine = setup4PlayerEngine({ enableFlowers: false });
    const h0 = parseTileCodes('1p 2p 3p 4p 5p 6p 7p 8p 9p 1z 2z 3z 4z');
    // Seat 1 holds two 5m (can Pong 5m) AND four 7z (would otherwise be an_kong)
    const h1 = parseTileCodes('5m 5m 7z 7z 7z 7z 2s 3s 4s 6s 7s 8s 9p');
    const h2 = parseTileCodes('1s 2s 3s 4s 5s 6s 7s 8s 9s 1z 2z 3z 4z');
    const h3 = parseTileCodes('1m 2m 3m 4m 6m 7m 8m 9m 2p 3p 4p 5z 6z');
    const wall = makeWallFromHands([h0, h1, h2, h3], codeToTileKind('5m'), parseTileCodes('9s 9s 9s 9s'));

    engine.startMatch('tok0', wall);
    const t5m = engine.players[0]!.hand.find((t) => t.kind === codeToTileKind('5m'))!;
    engine.handleAction(0, { type: 'discard', tileId: t5m.id });
    expect(engine.lastDiscard).not.toBeNull();

    expect(engine.handleAction(1, { type: 'pong' }).ok).toBe(true);
    // Called discard must clear lastDiscard so stale discard cursor is removed
    expect(engine.lastDiscard).toBeNull();
    // Immediately after Pong, drawnTileId is null -> cannot an_kong 7z until next draw!
    const avail1 = engine.getAvailableActions(1);
    expect(avail1.canDiscard).toBe(true);
    expect(avail1.selfKongs).toEqual([]);
    expect(engine.handleAction(1, { type: 'an_kong', tileKind: codeToTileKind('7z') }).ok).toBe(false);
  });

  it('awards both 杠上开花 and 妙手回春 when winning on the last wall tile via kong draw', () => {
    const engine = setup4PlayerEngine({ enableFlowers: false });
    // Seat 0 holds 4x 5z + 234m + 567p + 345s + 8m (after an_kong 5z, waits on 8m)
    const h0 = parseTileCodes('5z 5z 5z 5z 2m 3m 4m 5p 6p 7p 3s 4s 5s');
    const h1 = parseTileCodes('1m 2m 3m 4m 5m 6m 7m 8m 9m 1p 2p 3p 4p');
    const h2 = parseTileCodes('1p 2p 3p 4p 5p 6p 7p 8p 9p 1s 2s 3s 4s');
    const h3 = parseTileCodes('1s 2s 3s 4s 5s 6s 7s 8s 9s 1z 2z 3z 4z');
    // Exactly 1 tile left in wall: 8m!
    const wall = makeWallFromHands([h0, h1, h2, h3], codeToTileKind('8m'), [], parseTileCodes('8m'));

    engine.startMatch('tok0', wall);
    expect(engine.wall.length).toBe(1);
    expect(engine.handleAction(0, { type: 'an_kong', tileKind: codeToTileKind('5z') }).ok).toBe(true);
    expect(engine.wall.length).toBe(0);

    const avail0 = engine.getAvailableActions(0);
    expect(avail0.canSelfHu).toBe(true);
    const fanIds = avail0.selfHuResult!.fans.map((f) => f.id);
    expect(fanIds).toContain('gang_shang_kai_hua');
    expect(fanIds).toContain('miao_shou_hui_chun');
  });

  it('vacates seat immediately on disconnect in lobby, transfers host, and clears offline humans on returnToLobby', () => {
    const engine = new MahjongGameEngine();
    expect(engine.joinHuman('h0', '房主').ok).toBe(true);
    expect(engine.joinHuman('h1', '玩家B').ok).toBe(true);
    expect(engine.joinHuman('h2', '玩家C').ok).toBe(true);

    // Non-host disconnects in lobby -> seat is vacated immediately (no lingering offline ghost)
    expect(engine.disconnectHuman('h2')).toBe(2);
    expect(engine.players[2]).toBeNull();

    // Host disconnects in lobby -> seat 0 is vacated immediately & host transfers to connected human (seat 1)
    expect(engine.disconnectHuman('h0')).toBe(0);
    expect(engine.players[0]).toBeNull();
    expect(engine.players[1]?.isHost).toBe(true);

    // Rejoin into vacated seat 0, fill bots, start match
    expect(engine.joinHuman('h0', '房主').ok).toBe(true);
    expect(engine.players[0]?.token).toBe('h0');
    expect(engine.addBot('h1').ok).toBe(true);
    expect(engine.addBot('h1').ok).toBe(true);
    expect(engine.startMatch('h1').ok).toBe(true);
    expect(engine.roundNumber).toBe(1);

    // Mid-game disconnect preserves seat 0 for reconnect; returning to lobby evicts offline human cleanly
    expect(engine.disconnectHuman('h0')).toBe(0);
    expect(engine.players[0]?.connected).toBe(false);
    expect(engine.returnToLobby('h1').ok).toBe(true);
    expect(engine.phase).toBe('lobby');
    expect(engine.roundNumber).toBe(0);
    expect(engine.wall.length).toBe(0);
    expect(engine.lastEvent).toBeNull();
    expect(engine.players[0]).toBeNull();
    expect(engine.players[1]?.isHost).toBe(true);
  });

  it('prevents room deadlock when host goes offline during match or leaves lobby with bots', () => {
    // 1. Host goes offline during match -> when round ends, host auto-transfers to online human!
    const engine = setup4PlayerEngine({ enableFlowers: false, matchLength: 'round' });
    const h0 = parseTileCodes('1m 3m 5m 7m 9m 2p 4p 6p 8p 1s 3s 5s 7s');
    const h1 = parseTileCodes('2m 4m 6m 8m 1p 3p 5p 7p 9p 2s 4s 6s 8s');
    const h2 = parseTileCodes('1m 3m 5m 7m 9m 2p 4p 6p 8p 1s 3s 5s 7s');
    const h3 = parseTileCodes('2m 4m 6m 8m 1p 3p 5p 7p 9p 2s 4s 6s 8s');
    const wall = makeWallFromHands([h0, h1, h2, h3], codeToTileKind('1z'), []);

    engine.startMatch('tok0', wall);
    expect(engine.players[0]!.isHost).toBe(true);
    engine.disconnectHuman('tok0');

    // Round ends in draw -> lastDiscard cleared & host transfers to connected human seat 1!
    expect(engine.executeTimeout()).toBe(true);
    expect(engine.phase).toBe('round_end');
    expect(engine.lastDiscard).toBeNull();
    expect(engine.players[0]!.isHost).toBe(false);
    expect(engine.players[1]!.isHost).toBe(true);
    // New host (tok1) can proceed to next round without deadlock!
    expect(engine.startNextRound('tok1').ok).toBe(true);
    expect(engine.roundNumber).toBe(2);

    // 2. Sole host leaves lobby -> seat 0 is immediately vacated, so a new human takes seat 0 as host!
    const lobbyEngine = new MahjongGameEngine({ offlineGraceSec: 5 });
    expect(lobbyEngine.joinHuman('oldHost', '旧房主').ok).toBe(true);
    expect(lobbyEngine.disconnectHuman('oldHost')).toBe(0);
    expect(lobbyEngine.players[0]).toBeNull();
    const joinedNew = lobbyEngine.joinHuman('newHuman', '新房主');
    expect(joinedNew.ok).toBe(true);
    expect(joinedNew.seat).toBe(0);
    expect(lobbyEngine.players[0]!.isHost).toBe(true);

    // 3. offlineGraceSec=0 clamps to 5 (not 20)
    expect(lobbyEngine.updateConfig('newHuman', { offlineGraceSec: 0 }).ok).toBe(true);
    expect(lobbyEngine.config.offlineGraceSec).toBe(5);

    // 4. Sole host + 3 bots in lobby: host leaves -> seat 0 is vacated -> new human takes seat 0 & becomes host!
    const fullLobby = new MahjongGameEngine({ offlineGraceSec: 5 });
    expect(fullLobby.joinHuman('goneHost', '离开的房主').ok).toBe(true);
    expect(fullLobby.addBot('goneHost').ok).toBe(true);
    expect(fullLobby.addBot('goneHost').ok).toBe(true);
    expect(fullLobby.addBot('goneHost').ok).toBe(true);
    expect(fullLobby.disconnectHuman('goneHost')).toBe(0);
    expect(fullLobby.players[0]).toBeNull();
    const rescued = fullLobby.joinHuman('freshHuman', '新玩家');
    expect(rescued.ok).toBe(true);
    expect(rescued.seat).toBe(0);
    expect(fullLobby.players[0]?.token).toBe('freshHuman');
    expect(fullLobby.players[0]?.isHost).toBe(true);
  });

  it('falls back to lobby when a settlement is abandoned (solo host + 3 bots) so newcomers are never stuck', () => {
    const makeSoloMatchWithBots = (matchLength: 'single' | 'round') => {
      const engine = new MahjongGameEngine({ enableFlowers: false, matchLength });
      expect(engine.joinHuman('soloHost', '独行房主').ok).toBe(true);
      expect(engine.addBot('soloHost').ok).toBe(true);
      expect(engine.addBot('soloHost').ok).toBe(true);
      expect(engine.addBot('soloHost').ok).toBe(true);

      const h0 = parseTileCodes('1m 3m 5m 7m 9m 2p 4p 6p 8p 1s 3s 5s 7s');
      const h1 = parseTileCodes('2m 4m 6m 8m 1p 3p 5p 7p 9p 2s 4s 6s 8s');
      const h2 = parseTileCodes('1m 3m 5m 7m 9m 2p 4p 6p 8p 1s 3s 5s 7s');
      const h3 = parseTileCodes('2m 4m 6m 8m 1p 3p 5p 7p 9p 2s 4s 6s 8s');
      const wall = makeWallFromHands(
        [h0, h1, h2, h3],
        codeToTileKind('1z'),
        [codeToTileKind('2z')]
      );

      expect(engine.startMatch('soloHost', wall).ok).toBe(true);
      expect(engine.executeTimeout()).toBe(true);
      expect(engine.executeBotForSeat(1)).toBe(true);
      return engine;
    };

    // Still occupied by an online host -> settlement must stay intact
    const active = makeSoloMatchWithBots('single');
    expect(active.phase).toBe('match_end');
    expect(active.resetAbandonedSettlementToLobby()).toBe(false);
    expect(active.joinHuman('intruder', '路人').ok).toBe(false);

    // Host leaves at match_end: reset returns to lobby, keeps bots, evicts offline host
    const engine = makeSoloMatchWithBots('single');
    expect(engine.disconnectHuman('soloHost')).toBe(0);
    expect(engine.resetAbandonedSettlementToLobby()).toBe(true);
    expect(engine.phase).toBe('lobby');
    expect(engine.roundSettlement).toBeNull();
    expect(engine.players[0]).toBeNull();
    expect(engine.players.slice(1).every((p) => p?.isBot)).toBe(true);
    const joined = engine.joinHuman('newHuman', '新玩家');
    expect(joined.ok).toBe(true);
    expect(engine.players[joined.seat!]?.isHost).toBe(true);

    // Newcomer joining directly while abandoned match_end is still on screen revives the room
    const abandoned = makeSoloMatchWithBots('single');
    expect(abandoned.disconnectHuman('soloHost')).toBe(0);
    const revived = abandoned.joinHuman('newHuman2', '新玩家乙');
    expect(revived.ok).toBe(true);
    expect(abandoned.phase).toBe('lobby');
    expect(abandoned.players[revived.seat!]?.isHost).toBe(true);

    // Host leaves at mid-match round settlement (e.g. round 3 of 4): same recovery
    const midReset = makeSoloMatchWithBots('round');
    expect(midReset.phase).toBe('round_end');
    expect(midReset.roundNumber).toBe(1);
    expect(midReset.disconnectHuman('soloHost')).toBe(0);
    expect(midReset.resetAbandonedSettlementToLobby()).toBe(true);
    expect(midReset.phase).toBe('lobby');

    const midJoin = makeSoloMatchWithBots('round');
    expect(midJoin.phase).toBe('round_end');
    expect(midJoin.disconnectHuman('soloHost')).toBe(0);
    const revivedMid = midJoin.joinHuman('midNewcomer', '中途新玩家');
    expect(revivedMid.ok).toBe(true);
    expect(midJoin.phase).toBe('lobby');
    expect(midJoin.players[revivedMid.seat!]?.isHost).toBe(true);

    // Active play (not settlement) is never reset by a random newcomer
    const live = new MahjongGameEngine({ enableFlowers: false });
    expect(live.joinHuman('soloHost', '独行房主').ok).toBe(true);
    expect(live.addBot('soloHost').ok).toBe(true);
    expect(live.addBot('soloHost').ok).toBe(true);
    expect(live.addBot('soloHost').ok).toBe(true);
    expect(live.startMatch('soloHost').ok).toBe(true);
    expect(live.disconnectHuman('soloHost')).toBe(0);
    expect(live.joinHuman('latecomer', '迟到者').ok).toBe(false);
    expect(live.phase).toBe('playing_turn');
  });

  it('preserves full atomic recentEvents batch (an_kong + flower + draw) with strict view culling', () => {
    const engine = setup4PlayerEngine({ enableFlowers: true });
    const h0 = parseTileCodes('5z 5z 5z 5z 2m 3m 4m 5p 6p 7p 3s 4s 5s');
    const h1 = parseTileCodes('1m 2m 3m 4m 5m 6m 7m 8m 9m 1p 2p 3p 4p');
    const h2 = parseTileCodes('1p 2p 3p 4p 5p 6p 7p 8p 9p 1s 2s 3s 4s');
    const h3 = parseTileCodes('1s 2s 3s 4s 5s 6s 7s 8s 9s 1z 2z 3z 4z');
    const wall = makeWallFromHands(
      [h0, h1, h2, h3],
      codeToTileKind('8m'),
      parseTileCodes('9p 9p'),
      parseTileCodes('1f 8m')
    );

    engine.startMatch('tok0', wall);
    expect(engine.handleAction(0, { type: 'an_kong', tileKind: codeToTileKind('5z') }).ok).toBe(true);

    // Self view receives an_kong + flower + draw in order with full tileKind
    const view0 = engine.getStateViewForSeat(0);
    expect(view0.recentEvents?.map((e) => e.type)).toEqual(['an_kong', 'flower', 'draw']);
    expect(view0.recentEvents?.[0].tileKind).toBe(codeToTileKind('5z'));
    expect(view0.recentEvents?.[1].tileKind).toBe(codeToTileKind('1f'));
    expect(view0.recentEvents?.[2].tileKind).toBe(codeToTileKind('8m'));

    // Opponent view also sees event types (for callout banners/VFX) but MUST NOT leak an_kong or draw tileKinds!
    const view1 = engine.getStateViewForSeat(1);
    expect(view1.recentEvents?.map((e) => e.type)).toEqual(['an_kong', 'flower', 'draw']);
    expect(view1.recentEvents?.[0].tileKind).toBeUndefined();
    expect(view1.recentEvents?.[0].tiles).toBeUndefined();
    expect(view1.recentEvents?.[1].tileKind).toBe(codeToTileKind('1f')); // flowers are public
    expect(view1.recentEvents?.[2].tileKind).toBeUndefined();

    // Rejected invalid action must NOT wipe recentEvents
    expect(engine.handleAction(0, { type: 'discard', tileId: -999 }).ok).toBe(false);
    expect(engine.getStateViewForSeat(0).recentEvents?.map((e) => e.type)).toEqual([
      'an_kong',
      'flower',
      'draw',
    ]);
  });

  it('vacates all seats cleanly when all 4 humans leave lobby and rejects autoplay toggle in lobby', () => {
    const engine = new MahjongGameEngine({ offlineGraceSec: 5 });
    expect(engine.joinHuman('u0', '甲').ok).toBe(true);
    expect(engine.joinHuman('u1', '乙').ok).toBe(true);
    expect(engine.joinHuman('u2', '丙').ok).toBe(true);
    expect(engine.joinHuman('u3', '丁').ok).toBe(true);

    // Cannot toggle autoplay while still in lobby
    expect(engine.toggleAutoPlay(0, true)).toBe(false);
    expect(engine.players[0]!.autoPlay).toBe(false);

    // All 4 humans leave lobby -> all seats are immediately vacated
    for (let s = 0; s < 4; s++) {
      expect(engine.disconnectHuman(`u${s}`)).toBe(s);
    }
    expect(engine.players).toEqual([null, null, null, null]);

    // A fresh human joining takes seat 0 and becomes host cleanly
    const joined = engine.joinHuman('u4', '新玩家');
    expect(joined.ok).toBe(true);
    expect(joined.seat).toBe(0);
    expect(engine.players[0]?.token).toBe('u4');
    expect(engine.players[0]?.isHost).toBe(true);
  });

  it('allows host to abort an active match mid-game back to lobby while blocking non-hosts', () => {
    const engine = new MahjongGameEngine({ enableFlowers: false });
    expect(engine.joinHuman('host1', '房主').ok).toBe(true);
    expect(engine.joinHuman('guest1', '嘉宾').ok).toBe(true);
    expect(engine.addBot('host1').ok).toBe(true);
    expect(engine.addBot('host1').ok).toBe(true);
    expect(engine.startMatch('host1').ok).toBe(true);
    expect(engine.phase).toBe('playing_turn');

    // Non-host cannot abort match
    expect(engine.returnToLobby('guest1').ok).toBe(false);
    expect(engine.phase).toBe('playing_turn');

    // Host aborts mid-game cleanly back to lobby
    expect(engine.returnToLobby('host1').ok).toBe(true);
    expect(engine.phase).toBe('lobby');
    expect(engine.turnDeadline).toBeNull();
    expect(engine.getPendingAutomatedSeats()).toEqual([]);
    for (const p of engine.players) {
      expect(p?.hand).toEqual([]);
      expect(p?.melds).toEqual([]);
      expect(p?.discards).toEqual([]);
    }
  });

  it('allows a spectator to take over an AI bot seat mid-match while preserving hand, score, and turn control', () => {
    const engine = new MahjongGameEngine({ enableFlowers: false, turnTimeoutSec: 30, claimTimeoutSec: 15 });
    expect(engine.joinHuman('host1', '房主').ok).toBe(true);
    expect(engine.addBot('host1').ok).toBe(true);
    expect(engine.addBot('host1').ok).toBe(true);
    expect(engine.addBot('host1').ok).toBe(true);

    // Reject takeover while still in lobby
    expect(engine.takeOverBotSeat('spec1', '新朋友').ok).toBe(false);

    expect(engine.startMatch('host1').ok).toBe(true);
    expect(engine.phase).toBe('playing_turn');

    // Snapshot seat 2's hand and score before takeover
    engine.players[2]!.score = 24;
    const prevHandIds = engine.players[2]!.hand.map((t) => t.id);

    // Reject taking over seat 0 (human host)
    expect(engine.takeOverBotSeat('spec1', '新朋友', 0).ok).toBe(false);

    // Spectator takes over specific bot seat 2
    const takeRes = engine.takeOverBotSeat('spec1', '新朋友', 2);
    expect(takeRes.ok).toBe(true);
    expect(takeRes.seat).toBe(2);
    expect(engine.players[2]!.isBot).toBe(false);
    expect(engine.players[2]!.token).toBe('spec1');
    expect(engine.players[2]!.name).toBe('新朋友');
    expect(engine.players[2]!.connected).toBe(true);
    expect(engine.players[2]!.autoPlay).toBe(false);
    expect(engine.players[2]!.score).toBe(24);
    expect(engine.players[2]!.hand.map((t) => t.id)).toEqual(prevHandIds);

    // Spectator view for seat 2 now sees its own hand!
    const view2 = engine.getStateViewForSeat(2);
    expect(view2.mySeat).toBe(2);
    expect(view2.players[2]?.hand?.map((t) => t.id)).toEqual(prevHandIds);
    expect(view2.players[0]?.hand).toBeUndefined();

    // Another spectator takes over remaining bots with auto-selection until no bots left
    expect(engine.takeOverBotSeat('spec2', '玩家B').seat).toBe(1);
    expect(engine.takeOverBotSeat('spec3', '玩家C').seat).toBe(3);
    expect(engine.takeOverBotSeat('spec4', '玩家D').ok).toBe(false);
  });

  it('keeps turnDeadline null (unlimited time) in offline-style 1-human + 3-bot matches when timers are 0', () => {
    const engine = new MahjongGameEngine({
      enableFlowers: false,
      turnTimeoutSec: 0,
      claimTimeoutSec: 0,
    });
    expect(engine.joinHuman('offline_me', '单机雀士').ok).toBe(true);
    expect(engine.addBot('offline_me').ok).toBe(true);
    expect(engine.addBot('offline_me').ok).toBe(true);
    expect(engine.addBot('offline_me').ok).toBe(true);
    expect(engine.startMatch('offline_me').ok).toBe(true);

    expect(engine.phase).toBe('playing_turn');
    expect(engine.turnDeadline).toBeNull();

    // Even after discarding a tile, neither playing_turn nor waiting_claims has a deadline
    const firstTileId = engine.players[0]!.hand[0].id;
    expect(engine.handleAction(0, { type: 'discard', tileId: firstTileId }).ok).toBe(true);
    expect(engine.turnDeadline).toBeNull();
  });

  it('refreshes deadline and clears automated queue when a spectator takes over an active turn or pending claim bot', () => {
    const engine = new MahjongGameEngine({
      enableFlowers: false,
      turnTimeoutSec: 30,
      claimTimeoutSec: 15,
    });
    expect(engine.joinHuman('host1', '房主').ok).toBe(true);
    expect(engine.addBot('host1').ok).toBe(true);
    expect(engine.addBot('host1').ok).toBe(true);
    expect(engine.addBot('host1').ok).toBe(true);
    expect(engine.startMatch('host1').ok).toBe(true);

    // Force seat 2 (bot) to hold two copies of seat 0's first tile so discarding triggers waiting_claims
    const discardTile = engine.players[0]!.hand[0];
    engine.players[2]!.hand[0] = { id: 9001, kind: discardTile.kind };
    engine.players[2]!.hand[1] = { id: 9002, kind: discardTile.kind };
    // Ensure seat 1 and seat 3 cannot claim to isolate seat 2
    const safeKind = discardTile.kind === 31 ? 32 : 31;
    for (let i = 0; i < engine.players[1]!.hand.length; i++) {
      engine.players[1]!.hand[i] = { id: 9100 + i, kind: (safeKind + (i % 2)) % 34 };
    }
    for (let i = 0; i < engine.players[3]!.hand.length; i++) {
      engine.players[3]!.hand[i] = { id: 9300 + i, kind: (safeKind + (i % 2)) % 34 };
    }

    expect(engine.handleAction(0, { type: 'discard', tileId: discardTile.id }).ok).toBe(true);
    expect(engine.phase).toBe('waiting_claims');
    expect(engine.getPendingAutomatedSeats().some((s) => s.seat === 2 && s.kind === 'bot')).toBe(
      true
    );

    // Expire deadline slightly in the past to verify refreshDeadline() issues a fresh future deadline
    engine.turnDeadline = Date.now() - 1000;
    const takeClaimRes = engine.takeOverBotSeat('spec_claim', '抢碰玩家', 2);
    expect(takeClaimRes.ok).toBe(true);
    expect(engine.turnDeadline).not.toBeNull();
    expect(engine.turnDeadline!).toBeGreaterThan(Date.now());
    expect(engine.getPendingAutomatedSeats().some((s) => s.seat === 2)).toBe(false);

    // Seat 2 human now sees Pong available and can act directly
    const view2 = engine.getStateViewForSeat(2);
    expect(view2.availableActions.canClaimPong).toBe(true);
    expect(engine.handleAction(2, { type: 'pong' }).ok).toBe(true);
    expect(engine.phase).toBe('playing_turn');
    expect(engine.currentTurnSeat).toBe(2);

    // Discard to pass turn to bot seat 3, then have another spectator take over active turn bot seat 3
    const seat2Discard = engine.players[2]!.hand[0];
    expect(engine.handleAction(2, { type: 'discard', tileId: seat2Discard.id }).ok).toBe(true);
    // If any claim window opened, pass all pending claims
    if (engine.phase === 'waiting_claims') {
      engine.executeTimeout();
    }
    expect(engine.phase).toBe('playing_turn');
    expect(engine.currentTurnSeat).toBe(3);
    expect(engine.getPendingAutomatedSeats()).toEqual([{ seat: 3, kind: 'bot' }]);

    engine.turnDeadline = Date.now() - 1000;
    const takeTurnRes = engine.takeOverBotSeat('spec_turn', '接管玩家', 3);
    expect(takeTurnRes.ok).toBe(true);
    expect(engine.turnDeadline!).toBeGreaterThan(Date.now());
    expect(engine.getPendingAutomatedSeats()).toEqual([]);
    expect(engine.getStateViewForSeat(3).availableActions.canDiscard).toBe(true);
  });

  it('enforces flower exclusion from 8-fan minimum in engine self-hu and claim-hu, adding flower bonus only after >= 8 base fan', () => {
    const engine = new MahjongGameEngine({ enableFlowers: true });
    expect(engine.joinHuman('h1', '东').ok).toBe(true);
    expect(engine.joinHuman('h2', '南').ok).toBe(true);
    expect(engine.joinHuman('h3', '西').ok).toBe(true);
    expect(engine.joinHuman('h4', '北').ok).toBe(true);
    expect(engine.startMatch('h1').ok).toBe(true);

    const makeTiles = (codes: string, startId: number) =>
      parseTileCodes(codes).map((kind, i) => ({ id: startId + i, kind }));

    // Seat 0: exact 6-fan 混一色 + 3 flowers -> 6 base fan < 8 (even with +1 自摸 = 7 < 8) => CANNOT self-hu
    const p0 = engine.players[0]!;
    p0.melds = [
      { type: 'chi', tiles: makeTiles('1m 2m 3m', 500), tileKinds: parseTileCodes('1m 2m 3m') },
      { type: 'pong', tiles: makeTiles('5m 5m 5m', 510), tileKinds: parseTileCodes('5m 5m 5m') },
      { type: 'pong', tiles: makeTiles('8m 8m 8m', 520), tileKinds: parseTileCodes('8m 8m 8m') },
    ];
    p0.hand = makeTiles('2m 3m 2z 2z 4m', 530);
    p0.drawnTileId = p0.hand[4].id;
    p0.flowers = [
      { id: 600, kind: 34 },
      { id: 601, kind: 35 },
      { id: 602, kind: 36 },
    ];

    const viewBlocked = engine.getStateViewForSeat(0);
    expect(viewBlocked.availableActions.canSelfHu).toBe(false);
    expect(engine.handleAction(0, { type: 'hu' }).ok).toBe(false);

    // Upgrade 8m pong -> 5z (红中 箭刻 +2) => 混一色(6) + 箭刻(2) + 自摸(1) = 9 base fan + 3 flowers = 12 total fan!
    p0.melds[2] = {
      type: 'pong',
      tiles: makeTiles('5z 5z 5z', 540),
      tileKinds: parseTileCodes('5z 5z 5z'),
    };
    const viewAllowed = engine.getStateViewForSeat(0);
    expect(viewAllowed.availableActions.canSelfHu).toBe(true);
    expect(viewAllowed.availableActions.selfHuResult?.baseFan).toBe(9);
    expect(viewAllowed.availableActions.selfHuResult?.flowerFan).toBe(3);
    expect(viewAllowed.availableActions.selfHuResult?.totalFan).toBe(12);
    expect(engine.handleAction(0, { type: 'hu' }).ok).toBe(true);
    expect(engine.roundSettlement?.winners[0].fanResult.totalFan).toBe(12);
  });
});
