import { describe, expect, it } from 'vitest';
import { computePositionPnl, shouldTriggerAlert } from '@/lib/tradingHelpers';
import { PaperPosition, PriceAlert } from '@/types/trading';

describe('tradingHelpers', () => {
  it('computes unrealized P&L for long and short positions', () => {
    const longPos: PaperPosition = {
      id: 'p1',
      symbol: 'AAPL',
      side: 'long',
      quantity: 10,
      entry: 200,
      stop: 190,
      target: 220,
      openedAt: 1,
    };
    expect(computePositionPnl(longPos, 210)).toBe(100);
    expect(computePositionPnl(longPos, 195)).toBe(-50);

    const shortPos: PaperPosition = { ...longPos, id: 'p2', side: 'short' };
    expect(computePositionPnl(shortPos, 190)).toBe(100);
    expect(computePositionPnl(shortPos, 205)).toBe(-50);
  });

  it('evaluates above/below alerts and skips already triggered ones', () => {
    const above: PriceAlert = {
      id: 'a1',
      symbol: 'BTCUSDT',
      price: 100000,
      direction: 'above',
      createdAt: 1,
    };
    expect(shouldTriggerAlert(above, 99999)).toBe(false);
    expect(shouldTriggerAlert(above, 100000)).toBe(true);

    const below: PriceAlert = { ...above, id: 'a2', direction: 'below' };
    expect(shouldTriggerAlert(below, 100001)).toBe(false);
    expect(shouldTriggerAlert(below, 99500)).toBe(true);

    const triggered: PriceAlert = { ...above, triggeredAt: 12345 };
    expect(shouldTriggerAlert(triggered, 105000)).toBe(false);
  });
});
