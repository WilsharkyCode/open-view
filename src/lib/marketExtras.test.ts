import { describe, expect, it } from 'vitest';
import { buildOrderBookLevels, computeSpread } from '@/lib/marketExtras';

describe('marketExtras', () => {
  it('builds cumulative order book levels and skips invalid rows', () => {
    const levels = buildOrderBookLevels(
      [
        ['100.5', '2.0'],
        ['100.0', '3.5'],
        ['0', '5.0'],
        ['99.5', '-1'],
        ['99.0', '1.5'],
      ],
      10
    );

    expect(levels).toEqual([
      { price: 100.5, quantity: 2, total: 2 },
      { price: 100, quantity: 3.5, total: 5.5 },
      { price: 99, quantity: 1.5, total: 7 },
    ]);
  });

  it('respects level limit', () => {
    const levels = buildOrderBookLevels(
      [
        [10, 1],
        [9, 2],
        [8, 3],
      ],
      2
    );
    expect(levels).toHaveLength(2);
    expect(levels[1].total).toBe(3);
  });

  it('computes spread and spread percentage from best bid and ask', () => {
    const bids = buildOrderBookLevels([[99.5, 1]]);
    const asks = buildOrderBookLevels([[100, 1]]);
    const { spread, spreadPercent } = computeSpread(bids, asks);

    expect(spread).toBeCloseTo(0.5, 6);
    expect(spreadPercent).toBeCloseTo(0.5, 6);
  });

  it('returns zero spread when book is empty or crossed', () => {
    expect(computeSpread([], [])).toEqual({ spread: 0, spreadPercent: 0 });
    const crossedBids = buildOrderBookLevels([[101, 1]]);
    const crossedAsks = buildOrderBookLevels([[100, 1]]);
    expect(computeSpread(crossedBids, crossedAsks)).toEqual({ spread: 0, spreadPercent: 0 });
  });
});
