import { AssetType, MarketState, SessionWindows } from '@/types/trading';

/**
 * Full-day US equity market closures (NYSE / Nasdaq). Used to tell a holiday
 * apart from an ordinary overnight or weekend close. Keep this list current.
 */
const US_MARKET_HOLIDAYS: Record<number, string[]> = {
  2025: [
    '2025-01-01', // New Year's Day
    '2025-01-20', // Martin Luther King Jr. Day
    '2025-02-17', // Washington's Birthday
    '2025-04-18', // Good Friday
    '2025-05-26', // Memorial Day
    '2025-06-19', // Juneteenth
    '2025-07-04', // Independence Day
    '2025-09-01', // Labor Day
    '2025-11-27', // Thanksgiving Day
    '2025-12-25', // Christmas Day
  ],
  2026: [
    '2026-01-01',
    '2026-01-19',
    '2026-02-16',
    '2026-04-03',
    '2026-05-25',
    '2026-06-19',
    '2026-07-03', // Independence Day (observed)
    '2026-09-07',
    '2026-11-26',
    '2026-12-25',
  ],
  2027: [
    '2027-01-01',
    '2027-01-18',
    '2027-02-15',
    '2027-03-26',
    '2027-05-31',
    '2027-06-18', // Juneteenth (observed)
    '2027-07-05', // Independence Day (observed)
    '2027-09-06',
    '2027-11-25',
    '2027-12-24', // Christmas Day (observed)
  ],
};

/** True when the exchange date is a full-day US equity market closure. */
export function isMarketHoliday(dateKey: string): boolean {
  const year = Number(dateKey.slice(0, 4));
  return US_MARKET_HOLIDAYS[year]?.includes(dateKey) ?? false;
}

export interface ExchangeClock {
  /** Exchange-local calendar date, `YYYY-MM-DD`. */
  dateKey: string;
  /** Short weekday name, e.g. `Mon`. */
  weekday: string;
  /** Minutes since exchange-local midnight. */
  minutes: number;
}

/** Wall-clock reading of an instant in an exchange's timezone. */
export function getExchangeClock(timeZone: string, epochSeconds: number): ExchangeClock {
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour12: false,
      weekday: 'short',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).formatToParts(new Date(epochSeconds * 1000));
  } catch {
    parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'UTC',
      hour12: false,
      weekday: 'short',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).formatToParts(new Date(epochSeconds * 1000));
  }

  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? '';

  const hour = Number(get('hour')) % 24;
  return {
    dateKey: `${get('year')}-${get('month')}-${get('day')}`,
    weekday: get('weekday'),
    minutes: hour * 60 + Number(get('minute')),
  };
}

/**
 * Resolve the live market state. Session windows come from the data provider
 * and are authoritative when the instant falls inside one of them; otherwise
 * the exchange calendar decides between closed, weekend and holiday.
 */
export function resolveMarketState(
  assetType: AssetType,
  timeZone: string,
  epochSeconds: number,
  windows: SessionWindows | null
): MarketState {
  if (assetType === 'crypto') return 'open';
  if (assetType === 'forex') {
    // FX trades around the clock on weekdays only.
    const clock = getExchangeClock(timeZone, epochSeconds);
    return clock.weekday === 'Sat' || clock.weekday === 'Sun' ? 'closed' : 'open';
  }

  // The calendar wins over clock windows: a holiday is never a pre-market
  // session, and weekends never show intraday states.
  const clock = getExchangeClock(timeZone, epochSeconds);
  if (clock.weekday === 'Sat' || clock.weekday === 'Sun') return 'closed';
  if (isMarketHoliday(clock.dateKey)) return 'holiday';

  if (windows) {
    if (epochSeconds >= windows.regularStart && epochSeconds < windows.regularEnd) return 'open';
    if (epochSeconds >= windows.preStart && epochSeconds < windows.preEnd) return 'pre-market';
    if (epochSeconds >= windows.postStart && epochSeconds < windows.postEnd) return 'after-hours';
  }

  return 'closed';
}

export const MARKET_STATE_LABELS: Record<MarketState, string> = {
  'pre-market': 'Pre-market',
  open: 'Market open',
  'after-hours': 'After hours',
  closed: 'Market closed',
  holiday: 'Market holiday',
};

/** Accent colour for a market state, matching the chart palette. */
export const MARKET_STATE_COLORS: Record<MarketState, string> = {
  'pre-market': '#f59e0b',
  open: '#089981',
  'after-hours': '#a855f7',
  closed: '#787b86',
  holiday: '#787b86',
};

/** Exchange-local `HH:MM` label for a timestamp, e.g. `09:30`. */
export function formatExchangeTime(timeZone: string, epochSeconds: number): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(epochSeconds * 1000));
  } catch {
    return '--:--';
  }
}

/** Offset of a timezone from UTC, in seconds, at the given instant. */
export function getTimeZoneOffsetSeconds(timeZone: string, epochSeconds: number): number {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour12: false,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).formatToParts(new Date(epochSeconds * 1000));
    const get = (type: Intl.DateTimeFormatPartTypes) =>
      Number(parts.find((part) => part.type === type)?.value ?? 0);
    const asUTC = Date.UTC(
      get('year'),
      get('month') - 1,
      get('day'),
      get('hour') % 24,
      get('minute'),
      get('second')
    );
    return Math.floor(asUTC / 1000) - epochSeconds;
  } catch {
    return 0;
  }
}

/** Convert an exchange-local wall-clock time into a unix timestamp. */
export function zonedTimeToUnix(
  timeZone: string,
  dateKey: string,
  hour: number,
  minute: number
): number {
  const [year, month, day] = dateKey.split('-').map(Number);
  const utcGuess = Math.floor(Date.UTC(year, month - 1, day, hour, minute) / 1000);
  // Re-resolve at the guessed instant so the offset is correct across DST changes.
  const firstOffset = getTimeZoneOffsetSeconds(timeZone, utcGuess);
  const firstResult = utcGuess - firstOffset;
  const secondOffset = getTimeZoneOffsetSeconds(timeZone, firstResult);
  return utcGuess - secondOffset;
}

/** Standard US equity session windows for the exchange date of `epochSeconds`. */
export function defaultSessionWindows(timeZone: string, epochSeconds: number): SessionWindows {
  const { dateKey } = getExchangeClock(timeZone, epochSeconds);
  return {
    preStart: zonedTimeToUnix(timeZone, dateKey, 4, 0),
    preEnd: zonedTimeToUnix(timeZone, dateKey, 9, 30),
    regularStart: zonedTimeToUnix(timeZone, dateKey, 9, 30),
    regularEnd: zonedTimeToUnix(timeZone, dateKey, 16, 0),
    postStart: zonedTimeToUnix(timeZone, dateKey, 16, 0),
    postEnd: zonedTimeToUnix(timeZone, dateKey, 20, 0),
  };
}

/** Unix timestamp of the next regular-session open after `epochSeconds`. */
export function getNextTradingOpen(timeZone: string, epochSeconds: number): number | null {
  const clock = getExchangeClock(timeZone, epochSeconds);
  const [year, month, day] = clock.dateKey.split('-').map(Number);
  const base = Date.UTC(year, month - 1, day);

  for (let offset = 0; offset <= 10; offset++) {
    const candidate = new Date(base + offset * 86_400_000);
    const dateKey = candidate.toISOString().slice(0, 10);
    const weekday = candidate.getUTCDay();
    if (weekday === 0 || weekday === 6 || isMarketHoliday(dateKey)) continue;
    const open = zonedTimeToUnix(timeZone, dateKey, 9, 30);
    if (open > epochSeconds) return open;
  }
  return null;
}

/** Short human countdown such as `2h 14m` or `45m`. */
export function formatCountdown(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0m';
  const totalMinutes = Math.floor(seconds / 60);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

/** "Opens in …" / "Closes in …" line for the live market state. */
export function describeNextEvent(
  state: MarketState,
  timeZone: string,
  windows: SessionWindows | null,
  epochSeconds: number
): string | null {
  if (state === 'pre-market' && windows) {
    return `Regular session opens in ${formatCountdown(windows.regularStart - epochSeconds)}`;
  }
  if (state === 'open' && windows) {
    return `Regular session closes in ${formatCountdown(windows.regularEnd - epochSeconds)}`;
  }
  if (state === 'after-hours' && windows) {
    return `After hours end in ${formatCountdown(windows.postEnd - epochSeconds)}`;
  }
  const nextOpen = getNextTradingOpen(timeZone, epochSeconds);
  if (nextOpen) {
    const clock = getExchangeClock(timeZone, nextOpen);
    return `Next open ${clock.weekday} ${formatExchangeTime(timeZone, nextOpen)} in ${formatCountdown(
      nextOpen - epochSeconds
    )}`;
  }
  return null;
}

