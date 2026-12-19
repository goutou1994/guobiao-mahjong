import {
  MahjongGameEngine,
  type GameStateView,
  type PlayerActionPayload,
  type RoomConfig,
  type TileThemeId,
} from '@mahjong/shared';

export interface OfflineStartOptions {
  token: string;
  name: string;
  avatar: string | null;
  tileTheme: TileThemeId;
  customBackColor: string;
  config?: Partial<RoomConfig>;
  onState: (view: GameStateView) => void;
  onError: (msg: string) => void;
}

/**
 * Pure client-side offline controller powered by the shared MahjongGameEngine.
 * Always enforces unlimited turn & claim timers (turnTimeoutSec = 0, claimTimeoutSec = 0).
 */
export class OfflineGameController {
  private readonly engine: MahjongGameEngine;
  private readonly token: string;
  private readonly onState: (view: GameStateView) => void;
  private readonly onError: (msg: string) => void;

  private autoActionTimer: ReturnType<typeof setTimeout> | null = null;
  private scheduledAutoKey: string | null = null;
  private disposed = false;

  constructor(opts: OfflineStartOptions) {
    this.token = opts.token;
    this.onState = opts.onState;
    this.onError = opts.onError;

    this.engine = new MahjongGameEngine({
      ...opts.config,
      // Offline mode: no turn or claim time limits, all beginner helpers enabled
      turnTimeoutSec: 0,
      claimTimeoutSec: 0,
      enableRecommender: true,
      enableAdvisorPrompt: true,
    });

    const cleanName = opts.name.trim() || '麻友';
    this.engine.joinHuman(
      this.token,
      cleanName,
      opts.avatar,
      opts.tileTheme,
      opts.customBackColor
    );
    for (let i = 0; i < 3; i++) {
      this.engine.addBot(this.token);
    }
  }

  public enterLobby(): void {
    this.emitState();
  }

  public startImmediateMatch(): void {
    if (this.disposed) return;
    const res = this.engine.startMatch(this.token);
    if (!res.ok) {
      this.onError(res.error ?? '启动离线对局失败。');
      return;
    }
    this.emitState();
  }

  public getStateView(): GameStateView {
    const seat = this.engine.findSeatByToken(this.token);
    return this.engine.getStateViewForSeat(seat);
  }

  public sendAction(action: PlayerActionPayload): void {
    if (this.disposed) return;
    const seat = this.engine.findSeatByToken(this.token);
    if (seat === null) return;
    const res = this.engine.handleAction(seat, action);
    if (!res.ok) {
      this.onError(res.error ?? '操作无效。');
      return;
    }
    this.emitState();
  }

  public toggleAutoPlay(enabled?: boolean): void {
    if (this.disposed) return;
    const seat = this.engine.findSeatByToken(this.token);
    if (seat === null) return;
    this.engine.toggleAutoPlay(seat, enabled);
    this.emitState();
  }

  public startGame(): void {
    if (this.disposed) return;
    // Ensure 3 bots are present if returning from offline lobby
    while (this.engine.players.some((p) => p === null)) {
      const addRes = this.engine.addBot(this.token);
      if (!addRes.ok) break;
    }
    const res = this.engine.startMatch(this.token);
    if (!res.ok) {
      this.onError(res.error ?? '开始对局失败。');
      return;
    }
    this.emitState();
  }

  public nextRound(): void {
    if (this.disposed) return;
    const res = this.engine.startNextRound(this.token);
    if (!res.ok) {
      this.onError(res.error ?? '无法开始下一盘。');
      return;
    }
    this.emitState();
  }

  public returnLobby(): void {
    if (this.disposed) return;
    const res = this.engine.returnToLobby(this.token);
    if (!res.ok) {
      this.onError(res.error ?? '返回大厅失败。');
      return;
    }
    this.emitState();
  }

  public updateConfig(patch: Partial<RoomConfig>): void {
    if (this.disposed) return;
    const res = this.engine.updateConfig(this.token, {
      ...patch,
      // Always keep timers unlimited in offline mode
      turnTimeoutSec: 0,
      claimTimeoutSec: 0,
    });
    if (!res.ok) {
      this.onError(res.error ?? '修改配置失败。');
      return;
    }
    this.emitState();
  }

  public updateProfile(
    name: string,
    avatar: string | null,
    tileTheme: TileThemeId,
    customBackColor: string
  ): void {
    if (this.disposed) return;
    const seat = this.engine.findSeatByToken(this.token);
    if (seat !== null) {
      this.engine.joinHuman(this.token, name, avatar, tileTheme, customBackColor);
      this.emitState();
    }
  }

  public updateAvatar(avatar: string | null): void {
    if (this.disposed) return;
    const res = this.engine.updateAvatar(this.token, avatar);
    if (!res.ok) {
      this.onError(res.error ?? '头像更新失败。');
      return;
    }
    this.emitState();
  }

  public updateTileStyle(tileTheme: TileThemeId, customBackColor: string): void {
    if (this.disposed) return;
    const res = this.engine.updateTileStyle(this.token, tileTheme, customBackColor);
    if (!res.ok) {
      this.onError(res.error ?? '麻将风格更新失败。');
      return;
    }
    this.emitState();
  }

  public dispose(): void {
    this.disposed = true;
    this.clearAutoTimer();
  }

  private clearAutoTimer(): void {
    if (this.autoActionTimer !== null) {
      clearTimeout(this.autoActionTimer);
      this.autoActionTimer = null;
    }
    this.scheduledAutoKey = null;
  }

  private emitState(): void {
    if (this.disposed) return;
    this.onState(this.getStateView());
    this.scheduleAutomatedActions();
  }

  private scheduleAutomatedActions(): void {
    if (this.disposed) return;
    const pendingAuto = this.engine.getPendingAutomatedSeats();
    if (pendingAuto.length === 0) {
      this.clearAutoTimer();
      return;
    }

    const first = pendingAuto[0];
    const autoKey = `${this.engine.phase}:${this.engine.roundNumber}:${this.engine.currentTurnSeat}:${this.engine.lastEvent?.seq ?? 0}:${first.seat}:${first.kind}`;
    if (this.autoActionTimer !== null && this.scheduledAutoKey === autoKey) {
      return;
    }
    this.clearAutoTimer();
    this.scheduledAutoKey = autoKey;

    const isRoundOpening = this.engine.lastEvent?.type === 'round_start';
    const isClaim = this.engine.phase === 'waiting_claims';
    const delayMs = isRoundOpening
      ? 3350
      : first.kind === 'bot'
        ? isClaim
          ? 380 + Math.floor(Math.random() * 240)
          : 440 + Math.floor(Math.random() * 280)
        : isClaim
          ? 240
          : 400;

    this.autoActionTimer = setTimeout(() => {
      this.autoActionTimer = null;
      this.scheduledAutoKey = null;
      if (this.disposed) return;
      try {
        let ok =
          first.kind === 'bot'
            ? this.engine.executeBotForSeat(first.seat)
            : this.engine.executeAutoPlayForSeat(first.seat);
        if (!ok) {
          if (this.engine.phase === 'waiting_claims') {
            ok = this.engine.handleAction(first.seat, { type: 'pass' }).ok;
          } else if (
            this.engine.phase === 'playing_turn' &&
            this.engine.currentTurnSeat === first.seat
          ) {
            ok = this.engine.executeTimeout();
          }
        }
        if (ok) {
          this.emitState();
        } else {
          this.scheduleAutomatedActions();
        }
      } catch (err) {
        console.error('[mahjong-offline] automated action error:', err);
        // Safe fallback so an unexpected bot/autoplay error can never deadlock unlimited-time offline play
        try {
          if (this.engine.phase === 'waiting_claims') {
            if (this.engine.handleAction(first.seat, { type: 'pass' }).ok) {
              this.emitState();
            }
          } else if (
            this.engine.phase === 'playing_turn' &&
            this.engine.currentTurnSeat === first.seat
          ) {
            if (this.engine.executeTimeout()) {
              this.emitState();
            }
          }
        } catch (fallbackErr) {
          console.error('[mahjong-offline] automated fallback error:', fallbackErr);
        }
      }
    }, delayMs);
  }
}
