import { describe, expect, it } from 'vitest';
import { calculateRoundPayments } from '../index.js';

describe('Dual Scoring Modes (MCR Standard vs Simple/包铳)', () => {
  it('calculates MCR standard self-draw: 3 losers each pay 8 + fan', () => {
    const deltas = calculateRoundPayments({
      mode: 'mcr',
      winners: [{ seat: 1, totalFan: 12, isSelfDraw: true, fromSeat: null }],
    });
    expect(deltas).toEqual([-20, 60, -20, -20]);
    expect(deltas.reduce((a, b) => a + b, 0)).toBe(0);
  });

  it('calculates MCR standard discard win: discarder pays 8 + fan, others pay 8', () => {
    const deltas = calculateRoundPayments({
      mode: 'mcr',
      winners: [{ seat: 2, totalFan: 10, isSelfDraw: false, fromSeat: 0 }],
    });
    // Seat 0 pays 18, seat 1 pays 8, seat 3 pays 8 -> seat 2 gets 34
    expect(deltas).toEqual([-18, -8, 34, -8]);
    expect(deltas.reduce((a, b) => a + b, 0)).toBe(0);
  });

  it('calculates MCR standard multi-hu (一炮多响) zero-sum', () => {
    const deltas = calculateRoundPayments({
      mode: 'mcr',
      winners: [
        { seat: 1, totalFan: 8, isSelfDraw: false, fromSeat: 0 },
        { seat: 2, totalFan: 16, isSelfDraw: false, fromSeat: 0 },
      ],
    });
    // For winner 1: seat0 -16, seat2 -8, seat3 -8, seat1 +32
    // For winner 2: seat0 -24, seat1 -8, seat3 -8, seat2 +40
    expect(deltas).toEqual([-40, 24, 32, -16]);
    expect(deltas.reduce((a, b) => a + b, 0)).toBe(0);
  });

  it('calculates Simple (包铳) self-draw: 3 losers each pay fan', () => {
    const deltas = calculateRoundPayments({
      mode: 'simple',
      winners: [{ seat: 0, totalFan: 15, isSelfDraw: true, fromSeat: null }],
    });
    expect(deltas).toEqual([45, -15, -15, -15]);
    expect(deltas.reduce((a, b) => a + b, 0)).toBe(0);
  });

  it('calculates Simple (包铳) discard win: only discarder pays fan, others pay 0', () => {
    const deltas = calculateRoundPayments({
      mode: 'simple',
      winners: [{ seat: 3, totalFan: 24, isSelfDraw: false, fromSeat: 1 }],
    });
    expect(deltas).toEqual([0, -24, 0, 24]);
    expect(deltas.reduce((a, b) => a + b, 0)).toBe(0);
  });

  it('calculates Simple (包铳) multi-hu: discarder pays every winner, bystanders pay 0', () => {
    const deltas = calculateRoundPayments({
      mode: 'simple',
      winners: [
        { seat: 1, totalFan: 10, isSelfDraw: false, fromSeat: 0 },
        { seat: 3, totalFan: 14, isSelfDraw: false, fromSeat: 0 },
      ],
    });
    expect(deltas).toEqual([-24, 10, 0, 14]);
    expect(deltas.reduce((a, b) => a + b, 0)).toBe(0);
  });
});
