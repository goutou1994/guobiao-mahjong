import type { ScoringMode } from './types.js';

export interface WinPaymentInput {
  mode: ScoringMode;
  winners: Array<{
    seat: number;
    totalFan: number;
    isSelfDraw: boolean;
    fromSeat: number | null;
  }>;
}

/**
 * Computes score deltas for all 4 seats (length 4, zero-sum).
 *
 * 1. MCR Standard ('mcr'):
 *    - Base score = 8.
 *    - Self-draw: each of the other 3 players pays `8 + totalFan` to the winner.
 *    - Discard win: discarder pays `8 + totalFan` to the winner; each of the other 2 players pays `8` to the winner.
 *    - Multi-hu (一炮多响): each winner is settled independently against the other 3 seats (discarder pays `8 + fan` to each winner; non-discarding seats pay `8` to each winner other than themselves).
 *
 * 2. Simple Mode ('simple' / 包铳模式):
 *    - Self-draw: each of the other 3 players pays `totalFan` to the winner.
 *    - Discard win (including multi-hu): ONLY the discarder pays `totalFan` to each winner; other players pay 0.
 */
export function calculateRoundPayments(input: WinPaymentInput): number[] {
  const deltas = [0, 0, 0, 0];
  const { mode, winners } = input;
  if (winners.length === 0) return deltas;

  const base = mode === 'mcr' ? 8 : 0;

  for (const w of winners) {
    if (w.isSelfDraw) {
      const eachPay = base + w.totalFan;
      for (let s = 0; s < 4; s++) {
        if (s === w.seat) continue;
        deltas[s] -= eachPay;
        deltas[w.seat] += eachPay;
      }
    } else {
      const discarder = w.fromSeat;
      if (discarder === null || discarder < 0 || discarder > 3) continue;

      if (mode === 'mcr') {
        const discarderPay = base + w.totalFan;
        deltas[discarder] -= discarderPay;
        deltas[w.seat] += discarderPay;

        for (let s = 0; s < 4; s++) {
          if (s === w.seat || s === discarder) continue;
          deltas[s] -= base;
          deltas[w.seat] += base;
        }
      } else {
        // Simple mode (包铳): only discarder pays
        const discarderPay = w.totalFan;
        deltas[discarder] -= discarderPay;
        deltas[w.seat] += discarderPay;
      }
    }
  }

  return deltas;
}
