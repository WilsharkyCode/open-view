import { describe, expect, it } from 'vitest';
import {
  defaultSessionWindows,
  describeNextEvent,
  formatCountdown,
  getExchangeClock,
  isMarketHoliday,
  resolveMarketState,
  zonedTimeToUnix,
} from '@/lib/marketSession';

describe('marketSession', () => {
  it('detects US market holidays', () => {
    expect(isMarketHoliday('2026-01-01')).toBe(true);
    expect(isMarketHoliday('2026-07-03')).toBe(true);
    expect(isMarketHoliday('2026-07-06')).toBe(false);
  });

  it('converts exchange-local wall-clock time to unix and back', () => {
    // 2026-06-10 is EDT (UTC-4), so 09:30 NY = 13:30 UTC
    const openUnix = zonedTimeToUnix('America/New_York', '2026-06-10', 9, 30);
    expect(openUnix).toBe(Math.floor(Date.UTC(2026, 5, 10, 13, 30) / 1000));

    const clock = getExchangeClock('America/New_York', openUnix);
    expect(clock.dateKey).toBe('2026-06-10');
    expect(clock.weekday).toBe('Wed');
    expect(clock.minutes).toBe(9 * 60 + 30);
  });

  it('resolves stock session states across pre-market, regular, after-hours, weekend, and holiday', () => {
    const refUnix = zonedTimeToUnix('America/New_York', '2026-06-10', 12, 0);
    const windows = defaultSessionWindows('America/New_York', refUnix);

    expect(
      resolveMarketState('stock', 'America/New_York', zonedTimeToUnix('America/New_York', '2026-06-10', 7, 0), windows)
    ).toBe('pre-market');
    expect(
      resolveMarketState('stock', 'America/New_York', zonedTimeToUnix('America/New_York', '2026-06-10', 10, 0), windows)
    ).toBe('open');
    expect(
      resolveMarketState('stock', 'America/New_York', zonedTimeToUnix('America/New_York', '2026-06-10', 17, 0), windows)
    ).toBe('after-hours');
    expect(
      resolveMarketState('stock', 'America/New_York', zonedTimeToUnix('America/New_York', '2026-06-10', 21, 0), windows)
    ).toBe('closed');

    // Weekend (2026-06-13 is Saturday)
    expect(
      resolveMarketState('stock', 'America/New_York', zonedTimeToUnix('America/New_York', '2026-06-13', 12, 0), null)
    ).toBe('closed');

    // Holiday (2026-07-03 is observed Independence Day, Friday)
    expect(
      resolveMarketState('stock', 'America/New_York', zonedTimeToUnix('America/New_York', '2026-07-03', 12, 0), null)
    ).toBe('holiday');
  });

  it('resolves crypto as always open and forex as 24/5', () => {
    const saturday = zonedTimeToUnix('America/New_York', '2026-06-13', 12, 0);
    const wednesday = zonedTimeToUnix('America/New_York', '2026-06-10', 12, 0);

    expect(resolveMarketState('crypto', 'UTC', saturday, null)).toBe('open');
    expect(resolveMarketState('forex', 'America/New_York', saturday, null)).toBe('closed');
    expect(resolveMarketState('forex', 'America/New_York', wednesday, null)).toBe('open');
  });

  it('formats countdowns and next-event descriptions', () => {
    expect(formatCountdown(0)).toBe('0m');
    expect(formatCountdown(45 * 60)).toBe('45m');
    expect(formatCountdown(2 * 3600 + 15 * 60)).toBe('2h 15m');
    expect(formatCountdown(26 * 3600)).toBe('1d 2h');

    const preUnix = zonedTimeToUnix('America/New_York', '2026-06-10', 8, 30);
    const windows = defaultSessionWindows('America/New_York', preUnix);
    expect(describeNextEvent('pre-market', 'America/New_York', windows, preUnix)).toBe(
      'Regular session opens in 1h 0m'
    );
  });
});
