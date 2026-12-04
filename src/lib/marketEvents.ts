import {
  AssetType,
  EconomicEvent,
  EarningsReport,
  MarketEventsResponse,
} from '@/types/trading';
import { getExchangeClock, getTimeZoneOffsetSeconds } from '@/lib/marketSession';
import { getSymbolExchange } from '@/lib/symbols';
import {
  filterEconomicEvents,
  isCompanySymbol,
  isRelevantEconomicEvent,
  normalizeImpact,
  normalizeQuarterLabel,
  surprisePercent,
} from '@/lib/eventCalendar';

/**
 * Economic calendar + earnings data for the events panel and the chart markers.
 *
 * Live calendar entries come from the public Forex Factory JSON calendar
 * (current and next week). Earnings dates/estimates come from Yahoo Finance.
 * Both paths degrade to deterministic simulated data so the UI keeps working
 * offline and in CI, mirroring the rest of the market-data layer.
 */

const NY = 'America/New_York';
const YAHOO_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  Accept: 'application/json, text/plain, */*',
};

const CALENDAR_URLS = [
  'https://nfs.faireconomy.media/ff_calendar_thisweek.json',
  'https://nfs.faireconomy.media/ff_calendar_nextweek.json',
];

const CALENDAR_CACHE_TTL_MS = 15 * 60 * 1000;
const EARNINGS_CACHE_TTL_MS = 10 * 60 * 1000;
const CALENDAR_PAST_DAYS = 7;
const CALENDAR_FUTURE_DAYS = 21;

// FNV-1a hash used to seed the deterministic simulated schedules.
function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// Seeded LCG so offline events do not change on every render.
function seededRand(seed: number): () => number {
  let s = seed || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Stable, URL-safe id fragment for a release title.
function slug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
}

/** Wall-clock time in a timezone -> unix seconds. */
function zoneUnix(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone = NY
): number {
  const guess = Math.floor(Date.UTC(year, month - 1, day, hour, minute, 0) / 1000);
  return guess - getTimeZoneOffsetSeconds(timeZone, guess);
}

function textOrNull(value: unknown): string | null {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return null;
}

// Minimal shape of a Forex Factory calendar row (all fields arrive as unknown).
interface ForexFactoryEntry {
  title?: unknown;
  country?: unknown;
  date?: unknown;
  impact?: unknown;
  forecast?: unknown;
  previous?: unknown;
  actual?: unknown;
}

/**
 * Normalize the Forex Factory calendar JSON (`thisweek` / `nextweek` feeds)
 * into timestamped `EconomicEvent` records.
 */
export function parseForexFactoryCalendar(payload: unknown): EconomicEvent[] {
  if (!Array.isArray(payload)) return [];
  const seen = new Set<string>();
  const events: EconomicEvent[] = [];

  payload.forEach((raw) => {
    if (!raw || typeof raw !== 'object') return;
    const entry = raw as ForexFactoryEntry;
    const title = typeof entry.title === 'string' ? entry.title.trim() : '';
    const parsed = typeof entry.date === 'string' ? Date.parse(entry.date) : NaN;
    if (!title || !Number.isFinite(parsed)) return;

    const time = Math.floor(parsed / 1000);
    const country =
      typeof entry.country === 'string' && entry.country.trim()
        ? entry.country.trim().toUpperCase()
        : 'ALL';
    const id = `ff-${time}-${country}-${slug(title)}`;
    if (seen.has(id)) return;
    seen.add(id);

    events.push({
      id,
      title,
      country,
      impact: normalizeImpact(entry.impact),
      time,
      forecast: textOrNull(entry.forecast),
      previous: textOrNull(entry.previous),
      actual: textOrNull(entry.actual),
    });
  });

  return events.sort((a, b) => a.time - b.time);
}

let calendarCache: { fetchedAt: number; events: EconomicEvent[] } | null = null;
let calendarRequest: Promise<EconomicEvent[]> | null = null;

/** Fetch and cache the live two-week calendar; empty array when unavailable. */
export async function fetchLiveEconomicEvents(): Promise<EconomicEvent[]> {
  const now = Date.now();
  if (calendarCache && now - calendarCache.fetchedAt < CALENDAR_CACHE_TTL_MS) {
    return calendarCache.events;
  }
  if (calendarRequest) return calendarRequest;

  calendarRequest = (async () => {
    const pages = await Promise.all(
      CALENDAR_URLS.map(async (url) => {
        try {
          const res = await fetch(url, {
            headers: { ...YAHOO_HEADERS, Accept: 'application/json' },
            signal: AbortSignal.timeout(6000),
            cache: 'no-store',
          });
          if (!res.ok) return [] as EconomicEvent[];
          return parseForexFactoryCalendar(await res.json());
        } catch {
          return [] as EconomicEvent[];
        }
      })
    );

    const merged = new Map<string, EconomicEvent>();
    for (const event of pages.flat()) {
      if (!merged.has(event.id)) merged.set(event.id, event);
    }
    const events = [...merged.values()].sort((a, b) => a.time - b.time);
    if (events.length > 0) calendarCache = { fetchedAt: now, events };
    return events;
  })().finally(() => {
    calendarRequest = null;
  });

  return calendarRequest;
}

/* ------------------------------------------------------------------ */
/* Simulated fallback calendar                                         */
/* ------------------------------------------------------------------ */

const SIM_EVENT_PROFILES = {
  nfp: { title: 'Non-Farm Employment Change', impact: 'high', forecast: '145K', previous: '119K' },
  unemployment: { title: 'Unemployment Rate', impact: 'medium', forecast: '4.2%', previous: '4.3%' },
  earnings: { title: 'Average Hourly Earnings m/m', impact: 'medium', forecast: '0.3%', previous: '0.2%' },
  claims: { title: 'Unemployment Claims', impact: 'medium', forecast: '212K', previous: '205K' },
  cpi: { title: 'CPI m/m', impact: 'high', forecast: '0.2%', previous: '0.3%' },
  coreCpi: { title: 'Core CPI m/m', impact: 'high', forecast: '0.2%', previous: '0.2%' },
  ppi: { title: 'PPI m/m', impact: 'medium', forecast: '0.2%', previous: '0.1%' },
  retail: { title: 'Retail Sales m/m', impact: 'high', forecast: '0.3%', previous: '0.1%' },
  ismMfg: { title: 'ISM Manufacturing PMI', impact: 'medium', forecast: '50.3', previous: '49.8' },
  ismServices: { title: 'ISM Services PMI', impact: 'medium', forecast: '52.4', previous: '53.1' },
  jolts: { title: 'JOLTS Job Openings', impact: 'medium', forecast: '7.45M', previous: '7.53M' },
  adp: { title: 'ADP Non-Farm Employment Change', impact: 'low', forecast: '96K', previous: '88K' },
  uom: { title: 'Prelim UoM Consumer Sentiment', impact: 'medium', forecast: '52.8', previous: '51.0' },
  fomc: { title: 'FOMC Statement', impact: 'high', forecast: '4.25%', previous: '4.25%' },
  pce: { title: 'Core PCE Price Index m/m', impact: 'medium', forecast: '0.2%', previous: '0.2%' },
  chicago: { title: 'Chicago PMI', impact: 'low', forecast: '48.9', previous: '49.5' },
  crude: { title: 'Crude Oil Inventories', impact: 'low', forecast: '-1.2M', previous: '2.1M' },
  gas: { title: 'Natural Gas Storage', impact: 'low', forecast: '-18B', previous: '-24B' },
  ecb: { title: 'ECB Interest Rate Decision', impact: 'high', forecast: '2.15%', previous: '2.15%' },
  chinaPmi: { title: 'China Manufacturing PMI', impact: 'medium', forecast: '49.8', previous: '49.4' },
  eurCpi: { title: 'CPI Flash Estimate y/y', impact: 'medium', forecast: '2.4%', previous: '2.6%' },
} as const;

type SimEventKey = keyof typeof SIM_EVENT_PROFILES;

/** FOMC decision days (statement at 14:00 ET) for the simulated calendar. */
const FOMC_DECISION_DAYS = new Set([
  '2026-01-28',
  '2026-03-18',
  '2026-04-29',
  '2026-06-17',
  '2026-07-29',
  '2026-09-16',
  '2026-10-28',
  '2026-12-09',
  '2027-01-27',
  '2027-03-17',
  '2027-04-28',
  '2027-06-16',
  '2027-07-28',
  '2027-09-22',
  '2027-10-27',
  '2027-12-15',
]);

// Jitter a forecast string slightly to fabricate a plausible actual value.
function perturbValue(value: string | null, rand: () => number): string | null {
  if (!value) return null;
  const suffixMatch = value.match(/^(-?\d+(?:\.\d+)?)([KMB%])$/);
  if (!suffixMatch) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return value;
    return (numeric * (0.97 + rand() * 0.06)).toFixed(1);
  }
  const numeric = Number(suffixMatch[1]);
  const suffix = suffixMatch[2];
  const drifted = numeric * (0.96 + rand() * 0.09);
  const decimals = suffix === '%' ? 1 : numeric >= 100 ? 0 : 2;
  return `${drifted.toFixed(decimals)}${suffix}`;
}

function dayNumberOf(dateKey: string): number {
  const [year, month, day] = dateKey.split('-').map(Number);
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
}

function isWeekend(weekday: string): boolean {
  return weekday === 'Sat' || weekday === 'Sun';
}

/** 1-based index of the date among the month's business days. */
function businessDayIndex(dateKey: string, weekday: string): number {
  if (isWeekend(weekday)) return 0;
  const [year, month, day] = dateKey.split('-').map(Number);
  let count = 0;
  for (let d = 1; d <= day; d++) {
    const probe = new Date(Date.UTC(year, month - 1, d));
    const dow = probe.getUTCDay();
    if (dow !== 0 && dow !== 6) count++;
  }
  return count;
}

function isLastDayOfMonth(dateKey: string): boolean {
  const [year, month, day] = dateKey.split('-').map(Number);
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return day === last;
}

/**
 * Deterministic macro calendar for the fallback path. The schedule follows the
 * usual US release cadence (weekly claims, first-Friday payrolls, mid-month
 * CPI/retail sales, ISM on the first business day, ...) so the markers look
 * plausible offline; every event is flagged as simulated by the response.
 */
export function buildSimulatedEconomicEvents(nowSec: number): EconomicEvent[] {
  const events: EconomicEvent[] = [];
  const seen = new Set<string>();
  const start = nowSec - CALENDAR_PAST_DAYS * 86_400;
  const end = nowSec + CALENDAR_FUTURE_DAYS * 86_400;
  const rand = seededRand(hashSeed('openview-simulated-economic-calendar'));

  const push = (key: SimEventKey, time: number, country = 'USD') => {
    if (time < start || time > end) return;
    const profile = SIM_EVENT_PROFILES[key];
    const id = `sim-econ-${time}-${key}`;
    if (seen.has(id)) return;
    seen.add(id);
    const past = time <= nowSec;
    events.push({
      id,
      title: profile.title,
      country,
      impact: profile.impact,
      time,
      forecast: profile.forecast,
      previous: profile.previous,
      actual: past ? perturbValue(profile.forecast, rand) : null,
    });
  };

  const ecbAnchor = dayNumberOf('2026-01-22');

  const first = getExchangeClock(NY, start);
  const [startYear, startMonth, startDay] = first.dateKey.split('-').map(Number);
  const cursorStart = Date.UTC(startYear, startMonth - 1, startDay, 12, 0, 0);
  const days = Math.ceil((end - start) / 86_400) + 2;

  for (let i = 0; i < days; i++) {
    const instant = Math.floor(cursorStart / 1000) + i * 86_400;
    const clock = getExchangeClock(NY, instant);
    const [year, month, day] = clock.dateKey.split('-').map(Number);
    const weekday = clock.weekday;
    const bIndex = businessDayIndex(clock.dateKey, weekday);
    const at = (hour: number, minute = 0) => zoneUnix(year, month, day, hour, minute);
    const dayNumber = dayNumberOf(clock.dateKey);

    // Weekly releases.
    if (weekday === 'Thu') {
      push('claims', at(8, 30));
      push('gas', at(10, 30));
    }
    if (weekday === 'Wed') push('crude', at(10, 30));

    // First business day of the month: ISM manufacturing PMI.
    if (bIndex === 1) {
      push('ismMfg', at(10, 0));
      push('eurCpi', at(5, 0), 'EUR');
    }
    // Third business day: ISM services PMI.
    if (bIndex === 3) push('ismServices', at(10, 0));

    // First Tuesday: JOLTS. First Wednesday: ADP. First Friday: payrolls.
    if (weekday === 'Tue' && day <= 7) push('jolts', at(10, 0));
    if (weekday === 'Wed' && day <= 7) push('adp', at(8, 15));
    if (weekday === 'Fri' && day <= 7) {
      push('nfp', at(8, 30));
      push('unemployment', at(8, 30));
      push('earnings', at(8, 30));
    }

    // Mid-month: CPI (second Wednesday) and PPI the following day.
    if (weekday === 'Wed' && day >= 8 && day <= 14) {
      push('cpi', at(8, 30));
      push('coreCpi', at(8, 30));
    }
    if (weekday === 'Thu' && day >= 9 && day <= 15) push('ppi', at(8, 30));

    // Retail sales (third Wednesday) and UoM sentiment (third Friday).
    if (weekday === 'Wed' && day >= 15 && day <= 21) push('retail', at(8, 30));
    if (weekday === 'Fri' && day >= 15 && day <= 21) push('uom', at(10, 0));

    // FOMC decisions use the published schedule; the ECB keeps a six-week
    // cadence anchored in January 2026 (this is the offline fallback).
    if (FOMC_DECISION_DAYS.has(clock.dateKey)) push('fomc', at(14, 0));
    if ((dayNumber - ecbAnchor) % 42 === 0) push('ecb', at(8, 15), 'EUR');

    // Month-end releases.
    if (isLastDayOfMonth(clock.dateKey)) {
      push('chicago', at(9, 45));
      push('chinaPmi', at(20, 30), 'CNY');
    }
    if (weekday === 'Fri' && day >= 23) push('pce', at(8, 30));
  }

  return events.sort((a, b) => a.time - b.time);
}

/* ------------------------------------------------------------------ */
/* Earnings                                                            */
/* ------------------------------------------------------------------ */

// Fields of Yahoo's quoteSummary payload used to reconstruct earnings history.
interface YahooQuoteSummaryEarnings {
  quoteSummary?: {
    result?: Array<{
      calendarEvents?: {
        earnings?: { earningsDate?: Array<{ raw?: number }> };
      };
      earningsHistory?: {
        history?: Array<{
          quarter?: { raw?: number; fmt?: string };
          epsEstimate?: { raw?: number };
          epsActual?: { raw?: number };
          surprisePercent?: { raw?: number };
        }>;
      };
      earnings?: {
        financialsChart?: {
          quarterly?: Array<{
            date?: string | number;
            revenue?: { raw?: number };
            earnings?: { raw?: number };
          }>;
        };
        /** Reported quarters with the real report date and surprise values. */
        earningsChart?: {
          quarterly?: Array<{
            date?: string;
            calendarQuarter?: string;
            fiscalQuarter?: string;
            actual?: { raw?: number };
            estimate?: { raw?: number };
            surprisePct?: string;
            periodEndDate?: { raw?: number };
            reportedDate?: { raw?: number };
          }>;
        };
      };
      earningsTrend?: {
        trend?: Array<{
          period?: string;
          endDate?: string;
          earningsEstimate?: { avg?: { raw?: number } };
          revenueEstimate?: { avg?: { raw?: number } };
        }>;
      };
    }>;
  };
}

/** Anchor an earnings date on 16:00 New York (typical after-close report). */
function anchorEarningsDate(unixSeconds: number): number {
  const clock = getExchangeClock(NY, unixSeconds);
  const [year, month, day] = clock.dateKey.split('-').map(Number);
  return zoneUnix(year, month, day, 16, 0);
}

function financialsKey(date: string | number | undefined): string {
  if (typeof date === 'string') return normalizeQuarterLabel(date);
  return '';
}

/** Parse the Yahoo quoteSummary payload into reported + upcoming quarters. */
export function parseYahooEarnings(
  symbol: string,
  payload: YahooQuoteSummaryEarnings,
  nowSec: number
): EarningsReport[] {
  const result = payload.quoteSummary?.result?.[0];
  if (!result) return [];

  const revenueByQuarter = new Map<string, number>();
  for (const row of result.earnings?.financialsChart?.quarterly ?? []) {
    const key = financialsKey(row.date);
    const revenue = row.revenue?.raw;
    if (key && typeof revenue === 'number' && Number.isFinite(revenue)) {
      revenueByQuarter.set(key, revenue);
    }
  }

  const nextRaw = result.calendarEvents?.earnings?.earningsDate?.[0]?.raw;
  const nextReportDate =
    typeof nextRaw === 'number' && Number.isFinite(nextRaw) ? anchorEarningsDate(nextRaw) : null;

  // Yahoo only exposes fiscal period ends for past quarters. When the next
  // report date is known, estimate each past report date from the quarterly
  // cadence so chart markers sit near the actual earnings call.
  const history = [...(result.earningsHistory?.history ?? [])]
    .filter((entry) => typeof entry.quarter?.raw === 'number')
    .sort((a, b) => (b.quarter?.raw ?? 0) - (a.quarter?.raw ?? 0));

  const reports: EarningsReport[] = [];
  const chartRows = result.earnings?.earningsChart?.quarterly ?? [];

  if (chartRows.length > 0) {
    // Preferred path: earningsChart carries the actual report date, EPS
    // estimate, and surprise — no need to guess dates from a 91-day cadence.
    for (const row of chartRows) {
      const periodEnd =
        typeof row.periodEndDate?.raw === 'number' ? row.periodEndDate.raw : null;
      const reported = typeof row.reportedDate?.raw === 'number' ? row.reportedDate.raw : null;
      const reportDate = reported ?? periodEnd;
      if (reportDate === null) continue;

      const year = new Date(reportDate * 1000).getUTCFullYear();
      const quarter = normalizeQuarterLabel(
        row.calendarQuarter ?? row.fiscalQuarter ?? row.date,
        year
      );
      const epsActual = typeof row.actual?.raw === 'number' ? row.actual.raw : null;
      const epsEstimate = typeof row.estimate?.raw === 'number' ? row.estimate.raw : null;
      const surprise = Number(row.surprisePct);
      const key = financialsKey(row.date);

      reports.push({
        id: `${symbol}-${quarter}-${reportDate}`,
        symbol,
        quarter,
        reportDate,
        periodEnd,
        epsEstimate,
        epsActual,
        epsSurprisePercent: Number.isFinite(surprise)
          ? surprise
          : surprisePercent(epsActual, epsEstimate),
        revenueEstimate: null,
        revenueActual: key ? revenueByQuarter.get(key) ?? null : null,
        revenueSurprisePercent: null,
        upcoming: false,
      });
    }
  } else {
    // Fallback when Yahoo omits earningsChart: derive report dates from the
    // quarterly cadence around the next known call.
    history.forEach((entry, index) => {
      const periodEnd = entry.quarter?.raw as number;
      const year = new Date(periodEnd * 1000).getUTCFullYear();
      const quarter = normalizeQuarterLabel(entry.quarter?.fmt, year);
      const epsActual = entry.epsActual?.raw ?? null;
      const epsEstimate = entry.epsEstimate?.raw ?? null;
      const reportedSurprise =
        typeof entry.surprisePercent?.raw === 'number'
          ? Number((entry.surprisePercent.raw * 100).toFixed(2))
          : surprisePercent(epsActual, epsEstimate);
      const revenueActual = revenueByQuarter.get(quarter) ?? null;
      const reportDate =
        nextReportDate !== null ? nextReportDate - (index + 1) * 91 * 86_400 : periodEnd;

      reports.push({
        id: `${symbol}-${quarter}`,
        symbol,
        quarter,
        reportDate,
        periodEnd,
        epsEstimate,
        epsActual,
        epsSurprisePercent: reportedSurprise,
        revenueEstimate: null,
        revenueActual,
        revenueSurprisePercent: null,
        upcoming: false,
      });
    });
  }

  if (nextReportDate !== null) {
    const reportDate = nextReportDate;
    const trend = result.earningsTrend?.trend?.find((entry) => entry.period === '0q');
    const endDate = trend?.endDate ? Date.parse(trend.endDate) : NaN;
    const year = Number.isFinite(endDate)
      ? new Date(endDate).getUTCFullYear()
      : new Date(reportDate * 1000).getUTCFullYear();
    const quarterFromEnd = Number.isFinite(endDate)
      ? `Q${Math.floor(new Date(endDate).getUTCMonth() / 3) + 1} ${year}`
      : normalizeQuarterLabel(null, year);
    reports.push({
      id: `${symbol}-next-${reportDate}`,
      symbol,
      quarter: quarterFromEnd,
      reportDate,
      periodEnd: Number.isFinite(endDate) ? Math.floor(endDate / 1000) : null,
      epsEstimate: trend?.earningsEstimate?.avg?.raw ?? null,
      epsActual: null,
      epsSurprisePercent: null,
      revenueEstimate: trend?.revenueEstimate?.avg?.raw ?? null,
      revenueActual: null,
      revenueSurprisePercent: null,
      upcoming: reportDate > nowSec,
    });
  }

  const sorted = reports
    .filter((report) => report.reportDate >= nowSec - 400 * 86_400)
    .sort((a, b) => a.reportDate - b.reportDate)
    .slice(-6);
  const reported = sorted.filter((report) => report.reportDate <= nowSec);
  const next = sorted.find((report) => report.reportDate > nowSec) ?? null;
  return next ? [...reported, next] : reported;
}

/** Deterministic quarterly reports used when Yahoo is unavailable. */
export function buildSimulatedEarnings(symbol: string, nowSec: number): EarningsReport[] {
  const rand = seededRand(hashSeed(`${symbol}:earnings`));
  const baseEps = Number((0.55 + rand() * 4.2).toFixed(2));
  const baseRevenue = 1.8e9 + rand() * 1.1e11;
  const growth = 0.985 + rand() * 0.05;

  const clock = getExchangeClock(NY, nowSec);
  const currentYear = Number(clock.dateKey.slice(0, 4));
  const quarterEnds: Array<{ end: number; quarter: string }> = [];
  for (const year of [currentYear - 1, currentYear, currentYear + 1]) {
    for (const month of [3, 6, 9, 12]) {
      const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
      quarterEnds.push({
        end: zoneUnix(year, month, lastDay, 16, 0),
        quarter: `Q${month / 3} ${year}`,
      });
    }
  }
  quarterEnds.sort((a, b) => a.end - b.end);

  const reports: EarningsReport[] = [];
  let index = 0;
  for (const { end, quarter } of quarterEnds) {
    const reportDate = end + 42 * 86_400;
    if (reportDate < nowSec - 400 * 86_400 || reportDate > nowSec + 200 * 86_400) continue;
    index += 1;
    const epsEstimate = Number((baseEps * Math.pow(growth, index)).toFixed(2));
    const revenueEstimate = Math.round(baseRevenue * Math.pow(growth, index));
    const upcoming = reportDate > nowSec;
    const epsSurprise = Number(((rand() - 0.35) * 14).toFixed(2));
    const revenueSurprise = Number(((rand() - 0.4) * 8).toFixed(2));
    const epsActual = upcoming
      ? null
      : Number((epsEstimate * (1 + epsSurprise / 100)).toFixed(2));
    const revenueActual = upcoming
      ? null
      : Math.round(revenueEstimate * (1 + revenueSurprise / 100));

    reports.push({
      id: `${symbol}-${quarter}`,
      symbol,
      quarter,
      reportDate,
      periodEnd: end,
      epsEstimate,
      epsActual,
      epsSurprisePercent: upcoming ? null : surprisePercent(epsActual, epsEstimate),
      revenueEstimate,
      revenueActual,
      revenueSurprisePercent: upcoming ? null : surprisePercent(revenueActual, revenueEstimate),
      upcoming,
    });
  }

  // Keep the reported history plus the single next earnings call.
  const sorted = reports.sort((a, b) => a.reportDate - b.reportDate);
  const reported = sorted.filter((report) => report.reportDate <= nowSec).slice(-4);
  const next = sorted.find((report) => report.reportDate > nowSec) ?? null;
  return next ? [...reported, next] : reported;
}

// Extra report-card fields scraped from Google Finance to fill Yahoo's gaps.
interface EarningsSupplement {
  reportDate: number;
  epsActual: number | null;
  epsEstimate: number | null;
  epsSurprisePercent: number | null;
  revenueActual: number | null;
  revenueEstimate: number | null;
  revenueSurprisePercent: number | null;
}

// Parse compact money strings such as `1.5B` into raw numbers.
function parseCompactValue(raw: string): number | null {
  const match = raw.trim().match(/^([+-]?[\d,.]+)\s*([BMK])?$/i);
  if (!match) return null;
  const value = Number(match[1].replace(/,/g, ''));
  if (!Number.isFinite(value)) return null;
  const suffix = match[2]?.toUpperCase();
  const multiplier = suffix === 'B' ? 1e9 : suffix === 'M' ? 1e6 : suffix === 'K' ? 1e3 : 1;
  return value * multiplier;
}

/**
 * Google Finance embeds the latest report card (EPS + revenue actual / estimate
 * / surprise) in its server-rendered HTML. Yahoo has revenue actuals but no
 * historical revenue consensus, so this fills the missing cells.
 */
export function parseGoogleEarnings(
  html: string,
  nowSec: number
): EarningsSupplement | null {
  const marker = html.indexOf('Revenue / Est.');
  if (marker < 0) return null;

  const text = html
    .slice(Math.max(0, marker - 8000), marker + 800)
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ');

  const dateMatch = text.match(/Last report ([A-Z][a-z]{2} \d{1,2}, \d{4})/);
  const reportDate = dateMatch
    ? Date.parse(`${dateMatch[1]} 16:00:00 GMT`) / 1000
    : NaN;
  if (!Number.isFinite(reportDate) || reportDate > nowSec + 86_400) return null;

  const eps = text.match(/\$([\d.]+)\s*\/\s*\$([\d.]+)\s*([+-][\d.]+)%/);
  const revenue = text.match(
    /([\d.]+[BMK])\s*\/\s*([\d.]+[BMK])\s*([+-][\d.]+)%/
  );
  const result: EarningsSupplement = {
    reportDate,
    epsActual: eps ? Number(eps[1]) : null,
    epsEstimate: eps ? Number(eps[2]) : null,
    epsSurprisePercent: eps ? Number(eps[3]) : null,
    revenueActual: revenue ? parseCompactValue(revenue[1]) : null,
    revenueEstimate: revenue ? parseCompactValue(revenue[2]) : null,
    revenueSurprisePercent: revenue ? Number(revenue[3]) : null,
  };
  if (
    result.epsActual === null &&
    result.revenueActual === null &&
    result.revenueEstimate === null
  ) {
    return null;
  }
  return result;
}

// Try both US listing venues; Google may only serve one of them.
async function fetchGoogleEarningsSupplement(
  symbol: string,
  nowSec: number
): Promise<EarningsSupplement | null> {
  const primary = getSymbolExchange(symbol);
  const exchanges =
    primary === 'NYSE' ? ['NYSE', 'NASDAQ'] : ['NASDAQ', 'NYSE'];
  for (const exchange of exchanges) {
    try {
      const res = await fetch(
        `https://www.google.com/finance/quote/${encodeURIComponent(symbol)}:${exchange}`,
        {
          headers: { 'User-Agent': 'Mozilla/5.0 (compatible; OpenView/0.1)' },
          signal: AbortSignal.timeout(6000),
          cache: 'no-store',
        }
      );
      if (!res.ok) continue;
      const parsed = parseGoogleEarnings(await res.text(), nowSec);
      if (parsed) return parsed;
    } catch {
      // Try the other listing venue.
    }
  }
  return null;
}

/** Fill only missing fields on the matching reported quarter. */
function applyEarningsSupplement(
  reports: EarningsReport[],
  supplement: EarningsSupplement
): EarningsReport[] {
  const near = reports
    .filter(
      (report) =>
        !report.upcoming &&
        Math.abs(report.reportDate - supplement.reportDate) <= 14 * 86_400
    )
    .sort((a, b) => b.reportDate - a.reportDate)[0];
  if (!near) return reports;

  return reports.map((report) =>
    report.id === near.id
      ? {
          ...report,
          epsActual: report.epsActual ?? supplement.epsActual,
          epsEstimate: report.epsEstimate ?? supplement.epsEstimate,
          epsSurprisePercent: report.epsSurprisePercent ?? supplement.epsSurprisePercent,
          revenueActual: report.revenueActual ?? supplement.revenueActual,
          revenueEstimate: report.revenueEstimate ?? supplement.revenueEstimate,
          revenueSurprisePercent:
            report.revenueSurprisePercent ?? supplement.revenueSurprisePercent,
        }
      : report
  );
}

const earningsCache = new Map<
  string,
  { fetchedAt: number; reports: EarningsReport[]; source: 'live' | 'simulated' }
>();

interface YahooAuth {
  cookie: string;
  crumb: string;
  fetchedAt: number;
}

let yahooAuth: YahooAuth | null = null;
const YAHOO_AUTH_TTL_MS = 30 * 60 * 1000;

/**
 * Yahoo's quoteSummary API now requires a session cookie plus a crumb. Without
 * them every request returns 401 "Invalid Crumb" and the caller silently falls
 * back to fabricated earnings, so acquire the pair once and reuse it.
 */
async function getYahooAuth(): Promise<YahooAuth | null> {
  if (yahooAuth && Date.now() - yahooAuth.fetchedAt < YAHOO_AUTH_TTL_MS) {
    return yahooAuth;
  }
  try {
    const boot = await fetch('https://fc.yahoo.com', {
      headers: YAHOO_HEADERS,
      redirect: 'manual',
      signal: AbortSignal.timeout(5000),
      cache: 'no-store',
    });
    const cookie = (boot.headers.get('set-cookie') ?? '').split(';')[0];
    if (!cookie) return null;

    const crumbRes = await fetch('https://query1.finance.yahoo.com/v1/test/getcrumb', {
      headers: { ...YAHOO_HEADERS, Cookie: cookie },
      signal: AbortSignal.timeout(5000),
      cache: 'no-store',
    });
    if (!crumbRes.ok) return null;
    const crumb = (await crumbRes.text()).trim();
    if (!crumb) return null;

    yahooAuth = { cookie, crumb, fetchedAt: Date.now() };
    return yahooAuth;
  } catch {
    return null;
  }
}

function clearYahooAuth(): void {
  yahooAuth = null;
}

// Authenticated quoteSummary request carrying the cached cookie and crumb.
async function requestQuoteSummary(
  symbol: string,
  auth: YahooAuth
): Promise<Response> {
  const modules = 'calendarEvents,earningsHistory,earnings,earningsTrend';
  const url = `https://query1.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(
    symbol
  )}?modules=${modules}&crumb=${encodeURIComponent(auth.crumb)}`;
  return fetch(url, {
    headers: { ...YAHOO_HEADERS, Cookie: auth.cookie },
    signal: AbortSignal.timeout(6000),
    cache: 'no-store',
  });
}

// Refresh the crumb once on 401/403, then fall back to simulated data.
async function fetchYahooEarnings(symbol: string, nowSec: number): Promise<EarningsReport[]> {
  let auth = await getYahooAuth();
  if (!auth) return [];

  let res = await requestQuoteSummary(symbol, auth);
  if (res.status === 401 || res.status === 403) {
    // A rotated crumb invalidates the cached pair — refresh and retry once.
    clearYahooAuth();
    auth = await getYahooAuth();
    if (!auth) return [];
    res = await requestQuoteSummary(symbol, auth);
  }
  if (!res.ok) return [];

  const payload = (await res.json()) as YahooQuoteSummaryEarnings;
  return parseYahooEarnings(symbol, payload, nowSec);
}

/**
 * Reports for one ticker: reported quarters plus the next earnings call.
 * Non-company tickers (indices, ETFs, futures, FX) yield no earnings.
 */
export async function getEarningsReports(
  symbol: string,
  assetType: AssetType,
  nowSec: number
): Promise<{ reports: EarningsReport[]; source: 'live' | 'simulated' }> {
  if (assetType !== 'stock' || !isCompanySymbol(symbol)) {
    return { reports: [], source: 'simulated' };
  }

  const cached = earningsCache.get(symbol);
  if (cached && Date.now() - cached.fetchedAt < EARNINGS_CACHE_TTL_MS) {
    return { reports: cached.reports, source: cached.source };
  }

  try {
    const live = await fetchYahooEarnings(symbol, nowSec);
    if (live.length > 0) {
      const supplement = await fetchGoogleEarningsSupplement(symbol, nowSec);
      const reports = supplement ? applyEarningsSupplement(live, supplement) : live;
      earningsCache.set(symbol, { fetchedAt: Date.now(), reports, source: 'live' });
      return { reports, source: 'live' };
    }
  } catch {
    // Fall through to the simulated schedule.
  }

  const reports = buildSimulatedEarnings(symbol, nowSec);
  earningsCache.set(symbol, { fetchedAt: Date.now(), reports, source: 'simulated' });
  return { reports, source: 'simulated' };
}

/* ------------------------------------------------------------------ */
/* Composition                                                         */
/* ------------------------------------------------------------------ */

/** Live two-week macro calendar, or the simulated schedule when unavailable. */
export async function getEconomicCalendar(
  nowSec: number
): Promise<{ events: EconomicEvent[]; source: 'live' | 'simulated' }> {
  try {
    const live = await fetchLiveEconomicEvents();
    if (live.length > 0) {
      return {
        events: filterEconomicEvents(live, {
          from: nowSec - CALENDAR_PAST_DAYS * 86_400,
          to: nowSec + CALENDAR_FUTURE_DAYS * 86_400,
        }),
        source: 'live',
      };
    }
  } catch {
    // Fall through to the simulated schedule.
  }

  return {
    events: buildSimulatedEconomicEvents(nowSec),
    source: 'simulated',
  };
}

/** Everything the events panel and chart markers need for one symbol. */
export async function getMarketEvents(
  symbol: string,
  assetType: AssetType,
  nowSec = Math.floor(Date.now() / 1000)
): Promise<MarketEventsResponse> {
  const [calendar, earnings] = await Promise.all([
    getEconomicCalendar(nowSec),
    getEarningsReports(symbol, assetType, nowSec),
  ]);

  const economic = calendar.events
    .filter((event) => isRelevantEconomicEvent(event, assetType))
    .sort((a, b) => a.time - b.time);

  return {
    symbol,
    assetType,
    source:
      calendar.source === 'live' && earnings.source === 'live' ? 'live' : 'simulated',
    economicSource: calendar.source,
    earningsSource: earnings.source,
    generatedAt: nowSec,
    economic,
    earnings: assetType === 'stock' ? earnings.reports : [],
  };
}

/** Exposed for tests: reset the in-process caches. */
export function __resetEventCaches(): void {
  calendarCache = null;
  calendarRequest = null;
  earningsCache.clear();
}
