import {
  AssetType,
  CandleData,
  ExtendedPoint,
  MarketDetails,
  MarketResponse,
  MarketSessionInfo,
  MarketStats,
  PerformancePeriod,
  SeasonalSeries,
  SessionQuote,
  SessionWindows,
  Timeframe,
} from '@/types/trading';
import {
  defaultSessionWindows,
  getExchangeClock,
  resolveMarketState,
} from '@/lib/marketSession';
import {
  detectAssetType,
  formatCryptoSymbolForBinance,
  getTimeframeSeconds,
} from '@/lib/symbols';

const BASE_PRICES: Record<string, number> = {
  AAPL: 229.5,
  NVDA: 138.2,
  TSLA: 342.8,
  MSFT: 426.4,
  SPY: 598.1,
  SP500: 7297.49,
  ANT: 91.88,
  AMZN: 211.3,
  GOOGL: 174.6,
  META: 576.9,
  AMD: 141.7,
  NFLX: 882.4,
  QQQ: 509.2,
  COIN: 304.5,
  PLTR: 65.8,
  BTCUSDT: 96450.0,
  ETHUSDT: 3425.0,
  SOLUSDT: 238.4,
  BNBUSDT: 648.2,
  XRPUSDT: 1.48,
  TRXUSDT: 0.12,
  ZECUSDT: 751.3,
  ENAUSDT: 0.1025,
  SPCX: 7297.49,
  XAUUSD: 3654.085,
  'BTC.D': 59.06,
  'OTHERS.D': 8.23,
  USDPH: 63.68,
  EURUSD: 1.09,
  GBPUSD: 1.28,
  USDJPY: 152.4,
  AUDUSD: 0.66,
  USDCAD: 1.36,
  'ES1!': 5980,
  'NQ1!': 21450,
  'CL1!': 71.4,
  'GC1!': 2650,
  DXY: 106.4,
  VIX: 18.4,
  US10Y: 4.32,
  DOGEUSDT: 0.395,
  ADAUSDT: 1.02,
  AVAXUSDT: 42.6,
  LINKUSDT: 18.4,
  SUIUSDT: 3.42,
};

const YAHOO_SYMBOL_OVERRIDES: Record<string, string> = {
  SP500: '^GSPC',
  SPCX: '^GSPC',
  XAUUSD: 'GC=F',
  USDPH: 'USDPHP=X',
  EURUSD: 'EURUSD=X',
  GBPUSD: 'GBPUSD=X',
  USDJPY: 'USDJPY=X',
  AUDUSD: 'AUDUSD=X',
  USDCAD: 'USDCAD=X',
  'ES1!': 'ES=F',
  'NQ1!': 'NQ=F',
  'CL1!': 'CL=F',
  'GC1!': 'GC=F',
  DXY: 'DX-Y.NYB',
  VIX: '^VIX',
  US10Y: '^TNX',
};

// Map app symbols to the ticker Yahoo actually serves (indices, futures, FX).
function yahooSymbol(symbol: string): string {
  return YAHOO_SYMBOL_OVERRIDES[symbol] ?? symbol;
}

// FNV-1a hash: a stable seed so simulations look the same across reloads.
function hashSymbol(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// Small linear-congruential PRNG seeded from the symbol.
function createRng(seed: number) {
  let s = seed || 123456789;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Deterministic seeded OHLCV fallback for symbols/providers without live data. */
export function generateSyntheticOHLCV(
  symbol: string,
  timeframe: Timeframe,
  count = 260
): CandleData[] {
  const upper = symbol.toUpperCase();
  const stepSec = getTimeframeSeconds(timeframe);
  const nowSec = Math.floor(Date.now() / 1000);
  const alignedEnd = Math.floor(nowSec / stepSec) * stepSec;
  const startSec = alignedEnd - (count - 1) * stepSec;

  const seed = hashSymbol(`${upper}:${timeframe}`);
  const rng = createRng(seed);

  const knownBase = BASE_PRICES[upper];
  const basePrice = knownBase ?? 25 + (hashSymbol(upper) % 380);
  const isCrypto = detectAssetType(upper) === 'crypto';
  const intradayFactor = Math.sqrt(Math.min(stepSec, 3600) / 3600);
  const dailyFactor = Math.sqrt(Math.max(1, stepSec) / 86400);
  const volatility = (isCrypto ? 0.014 : 0.009) * intradayFactor * dailyFactor;
  const clampedVol = Math.max(0.0008, Math.min(0.035, volatility));

  let price = basePrice * (0.86 + rng() * 0.12);
  let trend = (rng() - 0.48) * 0.0015;
  const candles: CandleData[] = [];

  for (let i = 0; i < count; i++) {
    if (i % 24 === 0) {
      trend = (rng() - 0.48) * 0.002;
    }
    const open = price;
    const shock = (rng() - 0.49) * 2 * clampedVol;
    const close = Math.max(open * 0.5, open * (1 + trend + shock));
    const bodyMax = Math.max(open, close);
    const bodyMin = Math.min(open, close);
    const wickUp = bodyMax * (rng() * clampedVol * 0.75);
    const wickDown = bodyMin * (rng() * clampedVol * 0.75);

    const high = bodyMax + wickUp;
    const low = Math.max(0.0001, bodyMin - wickDown);
    const baseVol = isCrypto ? 4500 : 1_800_000;
    const volume = Math.round(baseVol * (0.4 + rng() * 1.8) * (1 + Math.abs(shock) * 20));

    candles.push({
      time: startSec + i * stepSec,
      open: Number(open.toPrecision(6)),
      high: Number(high.toPrecision(6)),
      low: Number(low.toPrecision(6)),
      close: Number(close.toPrecision(6)),
      volume,
    });

    price = close;
  }

  return candles;
}

export const BINANCE_INTERVAL: Record<Timeframe, string> = {
  '1m': '1m',
  '5m': '5m',
  '15m': '15m',
  '1H': '1h',
  '4H': '4h',
  '1D': '1d',
  '1W': '1w',
};

// Binance klines with a hard timeout; any failure yields null for fallback.
async function fetchBinanceKlines(
  symbol: string,
  timeframe: Timeframe,
  limit = 260
): Promise<CandleData[] | null> {
  const pair = formatCryptoSymbolForBinance(symbol);
  const interval = BINANCE_INTERVAL[timeframe];
  const url = `https://api.binance.com/api/v3/klines?symbol=${encodeURIComponent(pair)}&interval=${interval}&limit=${limit}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const raw = (await res.json()) as unknown;
    if (!Array.isArray(raw) || raw.length === 0) return null;

    return raw.map((k: unknown[]) => ({
      time: Math.floor(Number(k[0]) / 1000),
      open: Number(k[1]),
      high: Number(k[2]),
      low: Number(k[3]),
      close: Number(k[4]),
      volume: Number(k[5]),
    }));
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const YAHOO_PARAMS: Record<Timeframe, { interval: string; range: string }> = {
  '1m': { interval: '1m', range: '1d' },
  '5m': { interval: '5m', range: '5d' },
  '15m': { interval: '15m', range: '5d' },
  '1H': { interval: '60m', range: '1mo' },
  '4H': { interval: '60m', range: '3mo' },
  '1D': { interval: '1d', range: '1y' },
  '1W': { interval: '1wk', range: '5y' },
};

interface YahooTradingPeriod {
  start?: number;
  end?: number;
}

interface YahooMeta {
  currency?: string;
  symbol?: string;
  exchangeName?: string;
  fullExchangeName?: string;
  regularMarketTime?: number;
  hasPrePostMarketData?: boolean;
  exchangeTimezoneName?: string;
  regularMarketPrice?: number;
  fiftyTwoWeekHigh?: number;
  fiftyTwoWeekLow?: number;
  regularMarketDayHigh?: number;
  regularMarketDayLow?: number;
  regularMarketVolume?: number;
  longName?: string;
  shortName?: string;
  chartPreviousClose?: number;
  previousClose?: number;
  currentTradingPeriod?: {
    pre?: YahooTradingPeriod;
    regular?: YahooTradingPeriod;
    post?: YahooTradingPeriod;
  };
}

interface YahooChartResult {
  candles: CandleData[];
  meta: YahooMeta | null;
}

const INTRADAY_TIMEFRAMES: Timeframe[] = ['1m', '5m', '15m', '1H'];

/** Which part of the trading day an exchange-local minute-of-day belongs to. */
function classifySession(minutes: number): 'pre' | 'regular' | 'post' | 'other' {
  if (minutes >= 4 * 60 && minutes < 9 * 60 + 30) return 'pre';
  if (minutes >= 9 * 60 + 30 && minutes < 16 * 60) return 'regular';
  if (minutes >= 16 * 60 && minutes < 20 * 60) return 'post';
  return 'other';
}

// Extract aligned OHLC arrays from Yahoo's JSON, skipping null-valued bars.
function parseYahooCandles(json: unknown): CandleData[] {
  const result = (json as { chart?: { result?: unknown[] } })?.chart?.result?.[0] as
    | {
        timestamp?: number[];
        indicators?: { quote?: Array<Record<string, (number | null)[] | undefined>> };
      }
    | undefined;
  const timestamps = result?.timestamp;
  const quote = result?.indicators?.quote?.[0];
  if (!timestamps || !quote || timestamps.length === 0) return [];

  const candles: CandleData[] = [];
  for (let i = 0; i < timestamps.length; i++) {
    const o = quote.open?.[i];
    const h = quote.high?.[i];
    const l = quote.low?.[i];
    const c = quote.close?.[i];
    const v = quote.volume?.[i] ?? 0;
    if (o == null || h == null || l == null || c == null) continue;
    candles.push({
      time: timestamps[i],
      open: Number(o),
      high: Number(h),
      low: Number(l),
      close: Number(c),
      volume: Number(v),
    });
  }

  // Deduplicate ascending timestamps for lightweight-charts
  const deduped: CandleData[] = [];
  let lastTime = -1;
  for (const bar of candles) {
    if (bar.time > lastTime) {
      deduped.push(bar);
      lastTime = bar.time;
    }
  }
  return deduped;
}

// Fetch Yahoo bars together with metadata (timezone, quotes, session info).
async function fetchYahooChartResult(
  symbol: string,
  timeframe: Timeframe,
  rangeOverride?: string,
  includeExtended?: boolean
): Promise<YahooChartResult | null> {
  const { interval, range } = YAHOO_PARAMS[timeframe];
  const effectiveRange = rangeOverride ?? range;
  const includePrePost = includeExtended ?? INTRADAY_TIMEFRAMES.includes(timeframe);
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=${interval}&range=${effectiveRange}&includePrePost=${includePrePost}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0',
      },
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const json = await res.json();
    const candles = parseYahooCandles(json);
    if (candles.length === 0) return null;
    const result = json?.chart?.result?.[0];
    return { candles, meta: (result?.meta as YahooMeta | undefined) ?? null };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchYahooChart(
  symbol: string,
  timeframe: Timeframe,
  rangeOverride?: string
): Promise<CandleData[] | null> {
  const result = await fetchYahooChartResult(symbol, timeframe, rangeOverride);
  return result?.candles ?? null;
}

/** A page of older candles plus whether more back-history may exist. */
export interface HistoryPage {
  candles: CandleData[];
  hasMore: boolean;
}

const HISTORY_PAGE_SIZE = 1000;

// One Binance history page ending at `endTimeMs`.
async function fetchBinancePage(
  pair: string,
  interval: string,
  endTimeMs: number
): Promise<CandleData[]> {
  const url = `https://api.binance.com/api/v3/klines?symbol=${encodeURIComponent(pair)}&interval=${interval}&limit=${HISTORY_PAGE_SIZE}&endTime=${endTimeMs}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(url, { signal: controller.signal, cache: 'no-store' });
    if (!res.ok) return [];
    const raw = (await res.json()) as unknown;
    if (!Array.isArray(raw)) return [];
    return raw.map((k: unknown[]) => ({
      time: Math.floor(Number(k[0]) / 1000),
      open: Number(k[1]),
      high: Number(k[2]),
      low: Number(k[3]),
      close: Number(k[4]),
      volume: Number(k[5]),
    }));
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

// Walk backwards page by page until a short page signals the start of history.
async function fetchBinanceHistory(
  symbol: string,
  timeframe: Timeframe,
  beforeSec: number,
  pages: number
): Promise<CandleData[]> {
  const pair = formatCryptoSymbolForBinance(symbol);
  const interval = BINANCE_INTERVAL[timeframe];
  let endTime = beforeSec * 1000 - 1;
  const collected: CandleData[] = [];

  for (let i = 0; i < pages; i++) {
    const page = await fetchBinancePage(pair, interval, endTime);
    if (page.length === 0) break;
    collected.unshift(...page);
    const oldest = page[0].time;
    if (page.length < HISTORY_PAGE_SIZE || oldest <= 0) break;
    endTime = oldest * 1000 - 1;
  }
  return collected;
}

// One Yahoo history window bounded by explicit start/end timestamps.
async function fetchYahooWindow(
  symbol: string,
  timeframe: Timeframe,
  startSec: number,
  endSec: number
): Promise<CandleData[]> {
  const { interval } = YAHOO_PARAMS[timeframe];
  const includePrePost = INTRADAY_TIMEFRAMES.includes(timeframe);
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?period1=${startSec}&period2=${endSec}&interval=${interval}&includePrePost=${includePrePost}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'Mozilla/5.0' },
      cache: 'no-store',
    });
    if (!res.ok) return [];
    return parseYahooCandles(await res.json());
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

// Back-fill Yahoo bars by shifting the window earlier until a gap appears.
async function fetchYahooHistory(
  symbol: string,
  timeframe: Timeframe,
  beforeSec: number,
  pages: number
): Promise<CandleData[]> {
  const step = getTimeframeSeconds(timeframe);
  const windowSec = step * HISTORY_PAGE_SIZE;
  let end = beforeSec;
  const collected: CandleData[] = [];

  for (let i = 0; i < pages; i++) {
    const start = Math.max(0, end - windowSec);
    const page = await fetchYahooWindow(symbol, timeframe, start, end);
    if (page.length === 0) break;
    collected.unshift(...page);
    const oldest = page[0].time;
    // If the page fills its window there may be more history before it.
    if (oldest <= start + step * 2) {
      end = oldest - 1;
      continue;
    }
    break;
  }
  return collected;
}

/** Fetch older bars in pages so the chart can back-scroll to the beginning
 *  of the available history (Binance: 2017 for BTCUSDT, Yahoo daily: decades). */
export async function getHistoryData(
  rawSymbol: string,
  timeframe: Timeframe,
  type: AssetType,
  beforeSec: number,
  pages = 3
): Promise<HistoryPage> {
  const symbol = rawSymbol.trim().toUpperCase();
  const clampedPages = Math.max(1, Math.min(5, Math.floor(pages)));
  const candles =
    type === 'crypto'
      ? await fetchBinanceHistory(symbol, timeframe, beforeSec, clampedPages)
      : await fetchYahooHistory(yahooSymbol(symbol), timeframe, beforeSec, clampedPages);
  return { candles, hasMore: candles.length > 0 };
}

const KNOWN_CIRCULATING_SUPPLY: Record<string, number> = {
  BTCUSDT: 19_800_000,
  ETHUSDT: 120_700_000,
  SOLUSDT: 540_000_000,
  BNBUSDT: 145_900_000,
  XRPUSDT: 58_000_000_000,
  DOGEUSDT: 148_000_000_000,
  ADAUSDT: 36_000_000_000,
};

// Known crypto supplies where available; otherwise a stable deterministic value.
function circulatingSupply(symbol: string, type: AssetType): number {
  if (type === 'crypto') {
    return KNOWN_CIRCULATING_SUPPLY[symbol] ?? 1_000_000 + (hashSymbol(symbol) % 900) * 1_000_000;
  }
  return 50_000_000 + (hashSymbol(symbol) % 400) * 10_000_000;
}

// Percent change from the last close at or before `targetTime` to `lastPrice`.
function performanceSince(candles: CandleData[], lastPrice: number, targetTime: number): number {
  let base = candles[0]?.close ?? lastPrice;
  for (const candle of candles) {
    if (candle.time <= targetTime) base = candle.close;
    else break;
  }
  return base > 0 ? ((lastPrice - base) / base) * 100 : 0;
}

// Month-end prices for the last 3 years, normalised to a 0-100 comparison scale.
function buildSeasonals(candles: CandleData[]): SeasonalSeries[] {
  const years = [...new Set(candles.map((c) => new Date(c.time * 1000).getUTCFullYear()))]
    .sort((a, b) => b - a)
    .slice(0, 3)
    .reverse();

  const colors = ['#2962ff', '#089981', '#f59e0b'];
  const labels = years.map(String);

  return years.map((year, seriesIndex) => {
    const yearCandles = candles.filter((c) => new Date(c.time * 1000).getUTCFullYear() === year);
    const monthly: number[] = [];
    let lastClose = yearCandles[0]?.close ?? 0;
    for (let month = 0; month < 12; month++) {
      const inMonth = yearCandles.filter((c) => new Date(c.time * 1000).getUTCMonth() === month);
      if (inMonth.length > 0) lastClose = inMonth[inMonth.length - 1].close;
      monthly.push(lastClose);
    }
    const base = monthly.find((v) => v > 0) ?? 1;
    const values = monthly.map((value) =>
      Math.max(0, Math.min(100, 50 + ((value - base) / base) * 120))
    );
    return { label: labels[seriesIndex], color: colors[seriesIndex] ?? '#2962ff', values };
  });
}

// RSI over the last 14 closes mapped onto a buy/sell label.
function technicalRating(candles: CandleData[]): { score: number; label: string } {
  const closes = candles.slice(-60).map((c) => c.close);
  if (closes.length < 15) return { score: 50, label: 'Neutral' };
  const recent = closes.slice(-15);
  let gains = 0;
  let losses = 0;
  for (let i = 1; i < recent.length; i++) {
    const change = recent[i] - recent[i - 1];
    if (change >= 0) gains += change;
    else losses -= change;
  }
  const avgGain = gains / 14;
  const avgLoss = losses / 14;
  const rsi = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  const score = Math.max(0, Math.min(100, Math.round(rsi)));
  const label =
    score >= 70 ? 'Strong Buy' : score >= 55 ? 'Buy' : score >= 45 ? 'Neutral' : score >= 30 ? 'Sell' : 'Strong Sell';
  return { score, label };
}

/** Extended statistics for the info tab, derived from long-range daily bars. */
export async function getMarketStats(
  rawSymbol: string,
  type: AssetType,
  lastPrice: number
): Promise<MarketStats> {
  const symbol = rawSymbol.trim().toUpperCase();
  let daily =
    type === 'crypto'
      ? await fetchBinanceKlines(symbol, '1D', 1000)
      : await fetchYahooChart(yahooSymbol(symbol), '1D', '5y');
  if (!daily || daily.length < 30) {
    daily = type === 'crypto'
      ? await fetchBinanceKlines(symbol, '1D', 260)
      : await fetchYahooChart(yahooSymbol(symbol), '1D', '1y');
  }
  if (!daily || daily.length === 0) {
    return {
      avgVolume30d: null,
      tradingVolume24h: null,
      marketCap: null,
      fullyDilutedMarketCap: null,
      volumeMarketCap: null,
      circulatingSupply: null,
      openInterest: null,
      liquidations24h: null,
      fundingRate: null,
      performance: [],
      seasonals: [],
      technicals: { score: 50, label: 'Neutral' },
    };
  }

  const latest = daily[daily.length - 1];
  const price = lastPrice > 0 ? lastPrice : latest.close;
  const last30 = daily.slice(-30);
  const avgRawVolume = last30.reduce((sum, c) => sum + c.volume, 0) / last30.length;
  const avgVolume30d = type === 'crypto' ? avgRawVolume * price : avgRawVolume;
  const tradingVolume24h = type === 'crypto' ? latest.volume * price : latest.volume;
  const supply = circulatingSupply(symbol, type);
  const marketCap = supply * price;
  const seed = hashSymbol(symbol);
  const now = Math.floor(Date.now() / 1000);
  const yearStart = Math.floor(Date.UTC(new Date().getUTCFullYear(), 0, 1) / 1000);

  const performance: PerformancePeriod[] = [
    { label: '1W', value: performanceSince(daily, price, now - 7 * 86400) },
    { label: '1M', value: performanceSince(daily, price, now - 30 * 86400) },
    { label: '3M', value: performanceSince(daily, price, now - 90 * 86400) },
    { label: '6M', value: performanceSince(daily, price, now - 180 * 86400) },
    { label: 'YTD', value: performanceSince(daily, price, yearStart) },
    { label: '1Y', value: performanceSince(daily, price, now - 365 * 86400) },
  ];

  return {
    avgVolume30d,
    tradingVolume24h,
    marketCap,
    fullyDilutedMarketCap: marketCap * (1.1 + (seed % 30) / 100),
    volumeMarketCap: marketCap > 0 ? tradingVolume24h / marketCap : null,
    circulatingSupply: supply,
    openInterest: type === 'crypto' ? tradingVolume24h * (0.25 + (seed % 100) / 400) : null,
    liquidations24h: type === 'crypto' ? tradingVolume24h * (0.01 + (seed % 50) / 2500) : null,
    fundingRate: type === 'crypto' ? ((seed % 100) - 40) / 1_000_000 : null,
    performance,
    seasonals: buildSeasonals(daily),
    technicals: technicalRating(daily),
  };
}

/** Pre-market and after-hours closes, tagged so the chart can draw both lines. */
function buildExtendedPoints(candles: CandleData[], timezone: string): ExtendedPoint[] {
  const points: ExtendedPoint[] = [];
  for (const candle of candles) {
    const clock = getExchangeClock(timezone, candle.time);
    if (clock.weekday === 'Sat' || clock.weekday === 'Sun') continue;
    const session = classifySession(clock.minutes);
    if (session === 'pre' || session === 'post') {
      points.push({ time: candle.time, value: candle.close, session });
    }
  }
  return points;
}

interface SessionBuildInput {
  symbol: string;
  type: AssetType;
  timeframe: Timeframe;
  exchange: string;
  timezone: string;
  meta: YahooMeta | null;
  candles: CandleData[];
  quoteCandles?: CandleData[] | null;
  lastPrice: number;
  now: number;
}

interface SessionBuildResult {
  session: MarketSessionInfo;
  lastPrice: number;
  change: number;
  changePercent: number;
}

// Build a quote and its change from a price plus its reference close.
function makeQuote(price: number | null, base: number | null, time: number | null): SessionQuote | null {
  if (price == null || !Number.isFinite(price)) return null;
  const reference = base ?? price;
  const change = price - reference;
  return {
    price,
    change,
    changePercent: reference !== 0 ? (change / reference) * 100 : 0,
    time: time ?? 0,
  };
}

/**
 * Derive the live market state, per-session quotes and the panel's key stats
 * from the provider metadata plus the raw candles. Extended-hours prints are
 * separated from regular-session bars using the exchange-local clock.
 */
function buildSession(input: SessionBuildInput): SessionBuildResult {
  const { symbol, type, timeframe, exchange, timezone, meta, candles, quoteCandles, now } = input;
  const lastCandle = candles[candles.length - 1] ?? null;
  const prevCandle = candles.length > 1 ? candles[candles.length - 2] : null;
  const isIntraday = type === 'stock' && INTRADAY_TIMEFRAMES.includes(timeframe);

  const windows: SessionWindows | null =
    type === 'stock' ? defaultSessionWindows(timezone, now) : null;
  const state = resolveMarketState(type, timezone, now, windows);

  // Yahoo's `chartPreviousClose` is the close at the START of the requested
  // range (a year ago on 1D), not yesterday's close, so prefer candles.
  let previousClose = meta?.previousClose ?? null;
  const referenceClose = (candle: CandleData) => candle.close;

  if (previousClose == null && isIntraday) {
    let latestRegularDate = '';
    for (const candle of candles) {
      const clock = getExchangeClock(timezone, candle.time);
      if (classifySession(clock.minutes) === 'regular') latestRegularDate = clock.dateKey;
    }

    if (state === 'open' || state === 'after-hours') {
      for (let i = candles.length - 1; i >= 0; i--) {
        const candle = candles[i];
        const clock = getExchangeClock(timezone, candle.time);
        if (clock.weekday === 'Sat' || clock.weekday === 'Sun') continue;
        if (classifySession(clock.minutes) !== 'regular') continue;
        if (clock.dateKey === latestRegularDate) continue;
        previousClose = referenceClose(candle);
        break;
      }
    } else if (latestRegularDate) {
      for (let i = candles.length - 1; i >= 0; i--) {
        const candle = candles[i];
        const clock = getExchangeClock(timezone, candle.time);
        if (clock.dateKey !== latestRegularDate) continue;
        if (classifySession(clock.minutes) !== 'regular') continue;
        previousClose = referenceClose(candle);
        break;
      }
    }
  }

  if (previousClose == null) {
    previousClose = prevCandle?.close ?? lastCandle?.open ?? input.lastPrice;
  }

  let preLast: CandleData | null = null;
  let regularLast: CandleData | null = null;
  let postLast: CandleData | null = null;
  let dayOpen: number | null = null;
  let dayHigh: number | null = null;
  let dayLow: number | null = null;
  let dayVolume: number | null = null;

  if (isIntraday && lastCandle) {
    const latestDate = getExchangeClock(timezone, lastCandle.time).dateKey;
    for (const candle of candles) {
      const clock = getExchangeClock(timezone, candle.time);
      if (clock.dateKey !== latestDate) continue;
      const part = classifySession(clock.minutes);
      if (part === 'pre') {
        preLast = candle;
      } else if (part === 'regular') {
        regularLast = candle;
        if (dayOpen == null) dayOpen = candle.open;
        dayHigh = dayHigh == null ? candle.high : Math.max(dayHigh, candle.high);
        dayLow = dayLow == null ? candle.low : Math.min(dayLow, candle.low);
        dayVolume = (dayVolume ?? 0) + candle.volume;
      } else if (part === 'post') {
        postLast = candle;
      }
    }
  }

  // Daily+ bars never contain pre/post prints; the intraday quote slice above
  // supplies them so the session cards and the chart's extended price line work
  // on every timeframe.
  if (!isIntraday && quoteCandles && quoteCandles.length > 0) {
    const latestQuote = quoteCandles[quoteCandles.length - 1];
    const latestDate = getExchangeClock(timezone, latestQuote.time).dateKey;
    for (const candle of quoteCandles) {
      const clock = getExchangeClock(timezone, candle.time);
      if (clock.dateKey !== latestDate) continue;
      const part = classifySession(clock.minutes);
      if (part === 'pre') preLast = candle;
      else if (part === 'post') postLast = candle;
    }
  }

  const regularPrice =
    (isIntraday ? regularLast?.close : meta?.regularMarketPrice) ??
    meta?.regularMarketPrice ??
    lastCandle?.close ??
    input.lastPrice;

  const nowDate = getExchangeClock(timezone, now).dateKey;
  const latestExtended = [...candles]
    .reverse()
    .find((candle) => {
      const clock = getExchangeClock(timezone, candle.time);
      if (clock.dateKey !== nowDate) return false;
      const part = classifySession(clock.minutes);
      return part === 'pre' || part === 'post';
    });

  // During pre-market / after-hours the headline price should follow the
  // extended print; otherwise the regular session price wins.
  let displayPrice = regularPrice;
  if (state === 'pre-market' || state === 'after-hours') {
    if (latestExtended) displayPrice = latestExtended.close;
    else if (state === 'pre-market' && preLast) displayPrice = preLast.close;
    else if (state === 'after-hours' && postLast) displayPrice = postLast.close;
  }

  const changeBase = state === 'after-hours' ? regularPrice : previousClose;
  const change = displayPrice - changeBase;
  const changePercent = changeBase !== 0 ? (change / changeBase) * 100 : 0;

  const prePrice = preLast?.close ?? null;
  const postPrice = postLast?.close ?? null;

  const regularQuote = makeQuote(
    regularPrice,
    previousClose,
    regularLast?.time ?? meta?.regularMarketTime ?? lastCandle?.time ?? null
  );
  const preQuote = makeQuote(prePrice, previousClose, preLast?.time ?? null);
  const postQuote = makeQuote(postPrice, regularPrice, postLast?.time ?? null);

  const details: MarketDetails = {
    name: meta?.longName ?? meta?.shortName ?? symbol,
    currency: meta?.currency ?? 'USD',
    previousClose,
    open: dayOpen ?? lastCandle?.open ?? null,
    dayHigh: meta?.regularMarketDayHigh ?? dayHigh ?? lastCandle?.high ?? null,
    dayLow: meta?.regularMarketDayLow ?? dayLow ?? lastCandle?.low ?? null,
    fiftyTwoWeekHigh: meta?.fiftyTwoWeekHigh ?? null,
    fiftyTwoWeekLow: meta?.fiftyTwoWeekLow ?? null,
    volume: meta?.regularMarketVolume ?? dayVolume ?? lastCandle?.volume ?? null,
  };

  const session: MarketSessionInfo = {
    symbol,
    assetType: type,
    exchange,
    timezone,
    state,
    windows,
    lastUpdate: lastCandle?.time ?? meta?.regularMarketTime ?? null,
    regular: regularQuote,
    preMarket: preQuote,
    afterHours: postQuote,
    hasExtendedHours: type === 'stock' && (meta?.hasPrePostMarketData ?? false),
    details,
  };

  return { session, lastPrice: displayPrice, change, changePercent };
}

/** Fetch (or simulate) candles and derive the headline quote plus session state. */
export async function getMarketData(
  rawSymbol: string,
  timeframe: Timeframe,
  explicitType?: AssetType
): Promise<MarketResponse> {
  const symbol = rawSymbol.trim().toUpperCase();
  const type = detectAssetType(symbol, explicitType);
  const now = Math.floor(Date.now() / 1000);

  let candles: CandleData[] | null = null;
  let meta: YahooMeta | null = null;
  let quoteCandles: CandleData[] | null = null;
  if (type === 'crypto') {
    candles = await fetchBinanceKlines(symbol, timeframe);
  } else {
    const isIntraday = INTRADAY_TIMEFRAMES.includes(timeframe);
    const [result, quoteResult] = await Promise.all([
      fetchYahooChartResult(yahooSymbol(symbol), timeframe),
      // Daily+ bars never contain pre/post prints, so pull a small intraday
      // slice as well to know the latest extended-hours price.
      isIntraday
        ? Promise.resolve(null)
        : fetchYahooChartResult(yahooSymbol(symbol), '5m', '1d', true),
    ]);
    candles = result?.candles ?? null;
    meta = result?.meta ?? null;
    quoteCandles = quoteResult?.candles ?? null;
  }

  const source: 'live' | 'simulated' = candles && candles.length > 5 ? 'live' : 'simulated';
  if (!candles || candles.length <= 5) {
    candles = generateSyntheticOHLCV(symbol, timeframe);
    meta = null;
  }

  const timezone =
    meta?.exchangeTimezoneName ?? (type === 'crypto' ? 'UTC' : 'America/New_York');
  const exchange =
    meta?.fullExchangeName ??
    meta?.exchangeName ??
    (type === 'crypto' ? 'BINANCE' : 'US');

  const extendedLine: ExtendedPoint[] =
    source === 'live' && type === 'stock' && INTRADAY_TIMEFRAMES.includes(timeframe)
      ? buildExtendedPoints(candles, timezone)
      : [];

  const built = buildSession({
    symbol,
    type,
    timeframe,
    exchange,
    timezone,
    meta,
    candles,
    quoteCandles,
    lastPrice: candles[candles.length - 1]?.close ?? 0,
    now,
  });

  return {
    symbol,
    type,
    timeframe,
    source,
    candles,
    lastPrice: built.lastPrice,
    change: built.change,
    changePercent: built.changePercent,
    extendedLine,
    session: built.session,
  };
}

/** Lightweight poll of just the newest bar and previous close for live ticks. */
export async function getLatestCandleTick(
  rawSymbol: string,
  timeframe: Timeframe,
  explicitType?: AssetType
): Promise<{
  symbol: string;
  source: 'live' | 'simulated';
  candle: CandleData;
  prevClose: number;
} | null> {
  const symbol = rawSymbol.trim().toUpperCase();
  const type = detectAssetType(symbol, explicitType);

  if (type === 'crypto') {
    const klines = await fetchBinanceKlines(symbol, timeframe, 2);
    if (klines && klines.length > 0) {
      const candle = klines[klines.length - 1];
      const prevClose = klines.length > 1 ? klines[klines.length - 2].close : candle.open;
      return { symbol, source: 'live', candle, prevClose };
    }
    return null;
  }

  const bars = await fetchYahooChart(yahooSymbol(symbol), timeframe, timeframe === '1W' ? '1mo' : '5d');
  if (bars && bars.length > 0) {
    const candle = bars[bars.length - 1];
    const prevClose = bars.length > 1 ? bars[bars.length - 2].close : candle.open;
    return { symbol, source: 'live', candle, prevClose };
  }
  return null;
}
