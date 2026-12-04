import {
  AssetType,
  EconomicEvent,
  EconomicImpact,
  EarningsReport,
} from '@/types/trading';

/**
 * Pure helpers shared by the events panel, the chart marker layer and the API
 * routes. Nothing here performs I/O so it is safe to import from client code.
 */

export const IMPACT_RANK: Record<EconomicImpact, number> = {
  high: 3,
  medium: 2,
  low: 1,
  holiday: 0,
};

export const IMPACT_COLORS: Record<EconomicImpact, string> = {
  high: '#f23645',
  medium: '#f59e0b',
  low: '#787b86',
  holiday: '#2962ff',
};

export const IMPACT_LABELS: Record<EconomicImpact, string> = {
  high: 'High',
  medium: 'Medium',
  low: 'Low',
  holiday: 'Holiday',
};

/** Earnings dates are exchange-local; always render them in New York time. */
export const EARNINGS_TIME_ZONE = 'America/New_York';

/** Events that trade next to a company's shares rather than a single stock. */
const NON_COMPANY_SYMBOLS = new Set([
  'SP500',
  'SPCX',
  'XAUUSD',
  'DXY',
  'VIX',
  'US10Y',
  'ES1!',
  'NQ1!',
  'CL1!',
  'GC1!',
  'SPY',
  'QQQ',
  'DIA',
  'IWM',
  'GLD',
  'SLV',
  'USO',
  'TLT',
  'BTC.D',
  'OTHERS.D',
]);

/**
 * True for tickers that file their own earnings reports. Indices, ETFs,
 * futures, FX pairs and dominance tickers are excluded.
 */
export function isCompanySymbol(symbol: string): boolean {
  const upper = symbol.trim().toUpperCase();
  if (!/^[A-Z]{1,5}$/.test(upper)) return false;
  return !NON_COMPANY_SYMBOLS.has(upper);
}

/** Map provider-specific impact strings (or numeric levels) onto our scale. */
export function normalizeImpact(raw: unknown): EconomicImpact {
  if (typeof raw !== 'string') return 'low';
  switch (raw.trim().toLowerCase()) {
    case 'high':
    case '3':
      return 'high';
    case 'medium':
    case 'med':
    case '2':
      return 'medium';
    case 'holiday':
      return 'holiday';
    default:
      return 'low';
  }
}

/** Highest impact found in a set of events, or null for an empty set. */
export function maxImpact(events: EconomicEvent[]): EconomicImpact | null {
  let best: EconomicImpact | null = null;
  for (const event of events) {
    if (best === null || IMPACT_RANK[event.impact] > IMPACT_RANK[best]) best = event.impact;
  }
  return best;
}

/**
 * Calendar scope per asset class:
 * - stocks trade on US data, so only USD releases are relevant;
 * - crypto reacts to USD releases plus high-impact decisions elsewhere
 *   (ECB, BoJ, PBoC prints, ...).
 */
export function isRelevantEconomicEvent(event: EconomicEvent, assetType: AssetType): boolean {
  const country = (event.country ?? '').toUpperCase();
  if (assetType === 'stock') return country === 'USD';
  if (assetType === 'forex') {
    return (country === 'USD' && IMPACT_RANK[event.impact] >= 2) || IMPACT_RANK[event.impact] === 3;
  }
  return (country === 'USD' && IMPACT_RANK[event.impact] >= 2) || IMPACT_RANK[event.impact] === 3;
}

/** Filters applied when narrowing a calendar to a time window and impact. */
export interface EventWindow {
  /** Inclusive lower bound (unix seconds). */
  from?: number;
  /** Inclusive upper bound (unix seconds). */
  to?: number;
  /** Drop events below this impact level. */
  minImpact?: EconomicImpact;
}

/** Filter and sort calendar entries by time window and impact. */
export function filterEconomicEvents(
  events: EconomicEvent[],
  window: EventWindow = {}
): EconomicEvent[] {
  const minRank = window.minImpact ? IMPACT_RANK[window.minImpact] : 0;
  return events
    .filter((event) => {
      if (window.from !== undefined && event.time < window.from) return false;
      if (window.to !== undefined && event.time > window.to) return false;
      return IMPACT_RANK[event.impact] >= minRank;
    })
    .sort((a, b) => a.time - b.time || a.title.localeCompare(b.title));
}

/** Calendar entries that belong on the chart for the given asset type. */
export function selectChartEconomicEvents(
  events: EconomicEvent[],
  assetType: AssetType,
  minImpact: EconomicImpact = 'medium'
): EconomicEvent[] {
  return filterEconomicEvents(
    events.filter((event) => isRelevantEconomicEvent(event, assetType)),
    { minImpact }
  );
}

/** Future events in chronological order. */
export function upcomingEvents(events: EconomicEvent[], nowSec: number): EconomicEvent[] {
  return events.filter((event) => event.time >= nowSec).sort((a, b) => a.time - b.time);
}

/** The first event that has not happened yet, or null. */
export function nextEventAtOrAfter(
  events: EconomicEvent[],
  nowSec: number
): EconomicEvent | null {
  return upcomingEvents(events, nowSec)[0] ?? null;
}

/** How many events fall within the next `horizonSec` seconds. */
export function countEventsInHorizon(
  events: EconomicEvent[],
  nowSec: number,
  horizonSec: number
): number {
  return events.filter((event) => event.time >= nowSec && event.time <= nowSec + horizonSec).length;
}

// Fall back to UTC when a caller supplies an unsupported IANA timezone.
function safeLocaleOptions(options: Intl.DateTimeFormatOptions, timeZone?: string) {
  try {
    return new Intl.DateTimeFormat('en-US', timeZone ? { ...options, timeZone } : options);
  } catch {
    return new Intl.DateTimeFormat('en-US', { ...options, timeZone: 'UTC' });
  }
}

function part(parts: Intl.DateTimeFormatPart[], type: Intl.DateTimeFormatPartTypes): string {
  return parts.find((entry) => entry.type === type)?.value ?? '';
}

/** `YYYY-MM-DD` of an instant in the given timezone (runtime default when omitted). */
export function eventDayKey(time: number, timeZone?: string): string {
  const parts = safeLocaleOptions(
    { year: 'numeric', month: '2-digit', day: '2-digit' },
    timeZone
  ).formatToParts(new Date(time * 1000));
  return `${part(parts, 'year')}-${part(parts, 'month')}-${part(parts, 'day')}`;
}

/** Short day heading such as `Tue, Dec 1`. */
export function formatEventDay(time: number, timeZone?: string): string {
  const parts = safeLocaleOptions(
    { weekday: 'short', month: 'short', day: 'numeric' },
    timeZone
  ).formatToParts(new Date(time * 1000));
  return `${part(parts, 'weekday')}, ${part(parts, 'month')} ${part(parts, 'day')}`;
}

/** `23:00` style clock label in the given timezone. */
export function formatEventTime(time: number, timeZone?: string): string {
  const parts = safeLocaleOptions(
    { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' },
    timeZone
  ).formatToParts(new Date(time * 1000));
  return `${part(parts, 'hour')}:${part(parts, 'minute')}`;
}

/** `Tue, Nov 17 2026` style date label. */
export function formatEventDate(time: number, timeZone?: string): string {
  const parts = safeLocaleOptions(
    { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' },
    timeZone
  ).formatToParts(new Date(time * 1000));
  return `${part(parts, 'weekday')}, ${part(parts, 'month')} ${part(parts, 'day')} ${part(parts, 'year')}`;
}

/** `Nov 2026` style month label (used for fiscal period ends). */
export function formatEventMonth(time: number, timeZone?: string): string {
  const parts = safeLocaleOptions({ month: 'short', year: 'numeric' }, timeZone).formatToParts(
    new Date(time * 1000)
  );
  return `${part(parts, 'month')} ${part(parts, 'year')}`;
}

/** `Today` / `Tomorrow` / `Yesterday`, or `null` for any other day. */
export function relativeDayLabel(time: number, nowSec: number, timeZone?: string): string | null {
  const key = eventDayKey(time, timeZone);
  if (key === eventDayKey(nowSec, timeZone)) return 'Today';
  if (key === eventDayKey(nowSec + 86_400, timeZone)) return 'Tomorrow';
  if (key === eventDayKey(nowSec - 86_400, timeZone)) return 'Yesterday';
  return null;
}

function compactDuration(seconds: number): string {
  const abs = Math.abs(Math.round(seconds));
  if (abs < 60) return `${abs}s`;
  if (abs < 3_600) return `${Math.floor(abs / 60)}m`;
  if (abs < 86_400) {
    const hours = Math.floor(abs / 3_600);
    const minutes = Math.floor((abs % 3_600) / 60);
    return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
  }
  const days = Math.floor(abs / 86_400);
  const hours = Math.floor((abs % 86_400) / 3_600);
  return days < 7 && hours > 0 ? `${days}d ${hours}h` : `${days}d`;
}

/** `in 2h 20m` / `now` / `2h ago` label relative to `nowSec`. */
export function formatCountdown(targetTime: number, nowSec: number): string {
  const diff = targetTime - nowSec;
  if (Math.abs(diff) < 45) return 'now';
  return diff > 0 ? `in ${compactDuration(diff)}` : `${compactDuration(diff)} ago`;
}

/** Compact money label such as `115.84B`. */
export function formatCompactMoney(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  if (abs >= 1e12) return `${(value / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `${(value / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${(value / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${(value / 1e3).toFixed(1)}K`;
  return value.toFixed(2);
}

/** `+7.63%` style label for surprises. */
export function formatSignedPercent(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '—';
  return `${value >= 0 ? '+' : ''}${value.toFixed(2)}%`;
}

export interface DayGroup<T> {
  /** `YYYY-MM-DD` key in the requested timezone. */
  key: string;
  /** `Tue, Dec 1` heading. */
  label: string;
  /** `Today` / `Tomorrow` when applicable. */
  relativeLabel: string | null;
  items: T[];
}

/** Group time-stamped items into calendar days, keeping chronological order. */
export function groupByDay<T extends { time: number }>(
  items: T[],
  nowSec: number,
  timeZone?: string
): DayGroup<T>[] {
  const groups = new Map<string, DayGroup<T>>();
  for (const item of [...items].sort((a, b) => a.time - b.time)) {
    const key = eventDayKey(item.time, timeZone);
    let group = groups.get(key);
    if (!group) {
      group = {
        key,
        label: formatEventDay(item.time, timeZone),
        relativeLabel: relativeDayLabel(item.time, nowSec, timeZone),
        items: [],
      };
      groups.set(key, group);
    }
    group.items.push(item);
  }
  return [...groups.values()];
}

/**
 * Normalize the fiscal quarter labels different providers use
 * (`3Q2025`, `Q3 2025`, `Q3`) into `Q3 2025` when a year is available.
 */
export function normalizeQuarterLabel(raw: string | null | undefined, fallbackYear?: number): string {
  const value = (raw ?? '').trim();
  if (!value) return '—';
  const match = value.match(/^Q?([1-4])\s*Q?\s*(\d{4})?$/i) ?? value.match(/^([1-4])Q(\d{4})$/i);
  if (match) {
    const quarter = match[1];
    const year = match[2] ? Number(match[2]) : fallbackYear;
    return year ? `Q${quarter} ${year}` : `Q${quarter}`;
  }
  return value;
}

/** Total revenue / EPS surprises are percentages of the estimate. */
export function surprisePercent(
  actual: number | null | undefined,
  estimate: number | null | undefined
): number | null {
  if (actual == null || estimate == null || !Number.isFinite(actual) || !Number.isFinite(estimate)) {
    return null;
  }
  if (estimate === 0) return null;
  return Number((((actual - estimate) / Math.abs(estimate)) * 100).toFixed(2));
}

export interface ChartEventGroup {
  /** Stable key, e.g. `economic-1767225600` or `earnings-1763337600`. */
  key: string;
  time: number;
  kind: 'economic' | 'earnings';
  /** Release times are grouped so one flag can hold JOLTS + ISM together. */
  economic: EconomicEvent[];
  earnings: EarningsReport | null;
  /** Highest impact inside the group (null for earnings). */
  impact: EconomicImpact | null;
}

/**
 * Flatten calendar + earnings data into one marker per timestamp so the chart
 * renders a single flag when several releases land at the same minute.
 */
export function buildChartEventGroups(
  economic: EconomicEvent[],
  earnings: EarningsReport[]
): ChartEventGroup[] {
  const groups: ChartEventGroup[] = [];
  const byTime = new Map<number, ChartEventGroup>();

  for (const event of [...economic].sort((a, b) => a.time - b.time)) {
    let group = byTime.get(event.time);
    if (!group) {
      group = {
        key: `economic-${event.time}`,
        time: event.time,
        kind: 'economic',
        economic: [],
        earnings: null,
        impact: null,
      };
      byTime.set(event.time, group);
      groups.push(group);
    }
    group.economic.push(event);
    group.impact = maxImpact(group.economic);
  }

  for (const report of earnings) {
    groups.push({
      key: `earnings-${report.reportDate}`,
      time: report.reportDate,
      kind: 'earnings',
      economic: [],
      earnings: report,
      impact: null,
    });
  }

  return groups.sort((a, b) => a.time - b.time);
}

/** The most recent report that already happened (or null). */
export function latestReportedEarnings(
  earnings: EarningsReport[],
  nowSec: number
): EarningsReport | null {
  const past = earnings
    .filter((report) => !report.upcoming && report.reportDate <= nowSec)
    .sort((a, b) => b.reportDate - a.reportDate);
  return past[0] ?? null;
}

/** The next scheduled report (or null). */
export function nextEarningsReport(
  earnings: EarningsReport[],
  nowSec: number
): EarningsReport | null {
  const upcoming = earnings
    .filter((report) => report.upcoming || report.reportDate > nowSec)
    .sort((a, b) => a.reportDate - b.reportDate);
  return upcoming[0] ?? null;
}
