import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GameStateView, MahjongGameEngine } from '@mahjong/shared';
import { OfflineGameController } from '../offlineController.js';

describe('OfflineGameController', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  function createController(onState: (v: GameStateView) => void, onError = vi.fn()) {
    return new OfflineGameController({
      token: 'offline_test_token',
      name: '单机雀士',
      avatar: null,
      tileTheme: 'classic',
      customBackColor: '#16805f',
      onState,
      onError,
    });
  }

  it('always enforces unlimited timers even after updateConfig patches timers', () => {
    const states: GameStateView[] = [];
    const ctrl = createController((v) => states.push(v));
    ctrl.enterLobby();

    expect(states[states.length - 1].phase).toBe('lobby');
    expect(states[states.length - 1].config.turnTimeoutSec).toBe(0);
    expect(states[states.length - 1].config.claimTimeoutSec).toBe(0);

    ctrl.updateConfig({
      enableFlowers: false,
      scoringMode: 'simple',
      turnTimeoutSec: 30,
      claimTimeoutSec: 15,
    });
    const updated = states[states.length - 1];
    expect(updated.config.enableFlowers).toBe(false);
    expect(updated.config.scoringMode).toBe('simple');
    expect(updated.config.turnTimeoutSec).toBe(0);
    expect(updated.config.claimTimeoutSec).toBe(0);

    ctrl.startGame();
    const started = states[states.length - 1];
    expect(started.phase).toBe('playing_turn');
    expect(started.turnDeadline).toBeNull();
    ctrl.dispose();
  });

  it('waits for opening ceremony (~3350ms) before dealer bot discards on round_start', () => {
    vi.useFakeTimers();
    const states: GameStateView[] = [];
    const ctrl = createController((v) => states.push(v));
    ctrl.updateConfig({ enableFlowers: false });
    ctrl.startGame();

    // Force round 2 where bot seat 1 is dealer and emits round_start
    const engine = (ctrl as unknown as { engine: MahjongGameEngine }).engine;
    engine.phase = 'round_end';
    ctrl.nextRound();

    const afterNextRound = states[states.length - 1];
    expect(afterNextRound.dealerSeat).toBe(1);
    expect(afterNextRound.lastEvent?.type).toBe('round_start');
    const countBefore = states.length;

    // At 1000ms the bot must still be waiting for the opening ceremony
    vi.advanceTimersByTime(1000);
    expect(states.length).toBe(countBefore);

    // After 3350ms total, the bot acts and emits a new state
    vi.advanceTimersByTime(2400);
    expect(states.length).toBeGreaterThan(countBefore);
    ctrl.dispose();
  });

  it('recovers without deadlocking if executeBotForSeat throws an unexpected error', () => {
    vi.useFakeTimers();
    const states: GameStateView[] = [];
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const ctrl = createController((v) => states.push(v));
    ctrl.updateConfig({ enableFlowers: false });
    ctrl.startGame();

    const engine = (ctrl as unknown as { engine: MahjongGameEngine }).engine;
    // Simulate bot throwing on its turn after human discards
    vi.spyOn(engine, 'executeBotForSeat').mockImplementationOnce(() => {
      throw new Error('simulated bot crash');
    });

    const myFirstTile = states[states.length - 1].players[0]!.hand![0].id;
    ctrl.sendAction({ type: 'discard', tileId: myFirstTile });
    const seqBeforeFallback = states[states.length - 1].lastEvent?.seq ?? 0;

    // Advance timers so the throwing bot turn triggers fallback discard/pass and advances the game
    vi.advanceTimersByTime(1000);
    expect(errorSpy).toHaveBeenCalled();
    expect(states[states.length - 1].lastEvent?.seq ?? 0).toBeGreaterThan(seqBeforeFallback);
    ctrl.dispose();
  });

  it('cancels scheduled automated actions cleanly when returning to lobby or disposing', () => {
    vi.useFakeTimers();
    const states: GameStateView[] = [];
    const ctrl = createController((v) => states.push(v));
    ctrl.updateConfig({ enableFlowers: false });
    ctrl.startGame();

    // Discard so a bot turn/claim timer is scheduled
    const myFirstTile = states[states.length - 1].players[0]!.hand![0].id;
    ctrl.sendAction({ type: 'discard', tileId: myFirstTile });

    ctrl.returnLobby();
    const countAfterLobby = states.length;
    expect(states[states.length - 1].phase).toBe('lobby');

    vi.advanceTimersByTime(5000);
    expect(states.length).toBe(countAfterLobby);
    ctrl.dispose();
  });

  it('updates offline player profile cleanly and ignores startImmediateMatch after dispose', () => {
    const states: GameStateView[] = [];
    const ctrl = createController((v) => states.push(v));
    ctrl.enterLobby();

    ctrl.updateProfile('自定义雀士', null, 'classic', '#1d6fa5');
    const updated = states[states.length - 1];
    expect(updated.players[0]?.name).toBe('自定义雀士');
    expect(updated.players[0]?.customBackColor).toBe('#1d6fa5');
    expect(updated.config.turnTimeoutSec).toBe(0);
    expect(updated.config.claimTimeoutSec).toBe(0);

    const countBeforeDispose = states.length;
    ctrl.dispose();
    ctrl.startImmediateMatch();
    expect(states.length).toBe(countBeforeDispose);
  });
});
