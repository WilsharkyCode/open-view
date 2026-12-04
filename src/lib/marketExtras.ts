import {
  AssetType,
  CryptoDepthResponse,
  EarningsEvent,
  MarketNewsAndCalendar,
  NewsItem,
  OrderBookLevel,
  OrderBookSnapshot,
  RecentTrade,
} from '@/types/trading';
import { formatCryptoSymbolForBinance } from '@/lib/symbols';

const YAHOO_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (compatible; OpenView/0.1)',
};

const YAHOO_NEWS_OVERRIDES: Record<string, string> = {
  SP500: '^GSPC',
  SPCX: '^GSPC',
  XAUUSD: 'GC=F',
  DXY: 'DX-Y.NYB',
  VIX: '^VIX',
  US10Y: '^TNX',
};

// FNV-1a hash used to derive a stable seed for simulated data.
function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// Seeded LCG so simulated payloads stay identical between reloads.
function seededRand(seed: number): () => number {
  let s = seed || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Convert raw `[price, qty]` tuples into cumulative depth levels. */
export function buildOrderBookLevels(
  rawLevels: Array<[string | number, string | number]>,
  limit = 10
): OrderBookLevel[] {
  const levels: OrderBookLevel[] = [];
  let runningTotal = 0;

  for (const [rawPrice, rawQty] of rawLevels.slice(0, limit)) {
    const price = Number(rawPrice);
    const quantity = Number(rawQty);
    if (!Number.isFinite(price) || !Number.isFinite(quantity) || price <= 0 || quantity <= 0) {
      continue;
    }
    runningTotal += quantity;
    levels.push({
      price,
      quantity,
      total: runningTotal,
    });
  }

  return levels;
}

/** Compute best ask minus best bid and spread percentage relative to best ask. */
export function computeSpread(
  bids: OrderBookLevel[],
  asks: OrderBookLevel[]
): { spread: number; spreadPercent: number } {
  const bestBid = bids[0]?.price ?? 0;
  const bestAsk = asks[0]?.price ?? 0;
  if (bestBid <= 0 || bestAsk <= 0 || bestAsk < bestBid) {
    return { spread: 0, spreadPercent: 0 };
  }
  const spread = bestAsk - bestBid;
  return {
    spread,
    spreadPercent: (spread / bestAsk) * 100,
  };
}

// Deterministic placeholder headlines/earnings when the feed is unavailable.
function buildSimulatedNewsAndCalendar(
  symbol: string,
  assetType: AssetType
): MarketNewsAndCalendar {
  const nowSec = Math.floor(Date.now() / 1000);
  const rand = seededRand(hashSeed(`${symbol}:${assetType}:news`));

  const templates =
    assetType === 'crypto'
      ? [
          `${symbol} liquidity deepens across spot venues as volume steadies`,
          `On-chain flows show steady accumulation near key ${symbol} levels`,
          `Derivatives open interest shifts ahead of weekly ${symbol} settlement`,
          `Market wrap: ${symbol} holds range amid broader digital asset rotation`,
        ]
      : [
          `${symbol} trades in focus ahead of upcoming quarterly updates`,
          `Analysts weigh margin trends and guidance outlook for ${symbol}`,
          `Institutional volume ticks higher in ${symbol} during active session`,
          `Sector note: ${symbol} tracks broader benchmark momentum`,
        ];

  const publishers = ['MarketWire', 'Global Desk', 'OpenView Feed', 'StreetPulse'];
  const news: NewsItem[] = templates.map((title, idx) => ({
    id: `sim-news-${symbol}-${idx}`,
    title,
    publisher: publishers[idx % publishers.length],
    link: '',
    publishedAt: nowSec - (idx + 1) * 3600 * (2 + Math.floor(rand() * 4)),
  }));

  const earnings: EarningsEvent[] = [];
  let nextEarningsDate: number | null = null;

  if (assetType === 'stock') {
    const daysOut = 14 + Math.floor(rand() * 45);
    nextEarningsDate = nowSec + daysOut * 86400;
    const baseEps = 1.2 + rand() * 2.5;
    for (let q = 0; q < 4; q++) {
      const est = Number((baseEps - q * 0.08).toFixed(2));
      const surprise = Number(((rand() - 0.3) * 12).toFixed(2));
      const actual = Number((est * (1 + surprise / 100)).toFixed(2));
      earnings.push({
        date: nowSec - (q + 1) * 90 * 86400,
        quarter: `Q${4 - q}`,
        epsEstimate: est,
        epsActual: actual,
        surprisePercent: surprise,
      });
    }
  }

  return {
    symbol,
    source: 'simulated',
    news,
    earnings,
    nextEarningsDate,
  };
}

// Minimal shapes of the Yahoo search/quoteSummary responses we actually read.
interface YahooSearchNews {
  uuid?: string;
  title?: string;
  publisher?: string;
  link?: string;
  providerPublishTime?: number;
}

interface YahooEarningsHistoryItem {
  quarter?: { raw?: number; fmt?: string };
  epsEstimate?: { raw?: number };
  epsActual?: { raw?: number };
  surprisePercent?: { raw?: number };
}

interface YahooQuoteSummaryResponse {
  quoteSummary?: {
    result?: Array<{
      calendarEvents?: {
        earnings?: {
          earningsDate?: Array<{ raw?: number }>;
        };
      };
      earningsHistory?: {
        history?: YahooEarningsHistoryItem[];
      };
    }>;
  };
}

/**
 * Fetch recent news headlines and (for stocks) earnings calendar/history.
 * Falls back to deterministic simulated items when Yahoo Finance is unavailable.
 */
export async function getNewsAndCalendar(
  symbol: string,
  assetType: AssetType
): Promise<MarketNewsAndCalendar> {
  const ySymbol = YAHOO_NEWS_OVERRIDES[symbol] ?? symbol;
  const searchQuery = assetType === 'crypto' ? symbol.replace(/USDT$/i, '-USD') : ySymbol;

  try {
    const newsPromise = fetch(
      `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(searchQuery)}&newsCount=6&quotesCount=0`,
      { headers: YAHOO_HEADERS, signal: AbortSignal.timeout(5000) }
    );

    const summaryPromise =
      assetType === 'stock'
        ? fetch(
            `https://query1.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(ySymbol)}?modules=calendarEvents,earningsHistory`,
            { headers: YAHOO_HEADERS, signal: AbortSignal.timeout(5000) }
          )
        : Promise.resolve(null);

    const [newsRes, summaryRes] = await Promise.all([newsPromise, summaryPromise]);

    const news: NewsItem[] = [];
    if (newsRes.ok) {
      const data = (await newsRes.json()) as { news?: YahooSearchNews[] };
      for (const item of data.news ?? []) {
        if (!item.title) continue;
        news.push({
          id: item.uuid ?? `${item.providerPublishTime ?? 0}-${item.title.slice(0, 16)}`,
          title: item.title,
          publisher: item.publisher ?? 'Yahoo Finance',
          link: item.link ?? '',
          publishedAt: item.providerPublishTime ?? Math.floor(Date.now() / 1000),
        });
      }
    }

    const earnings: EarningsEvent[] = [];
    let nextEarningsDate: number | null = null;
    if (summaryRes && summaryRes.ok) {
      const summaryData = (await summaryRes.json()) as YahooQuoteSummaryResponse;
      const result = summaryData.quoteSummary?.result?.[0];
      const nextRaw = result?.calendarEvents?.earnings?.earningsDate?.[0]?.raw;
      if (typeof nextRaw === 'number' && Number.isFinite(nextRaw)) {
        nextEarningsDate = nextRaw;
      }
      for (const h of (result?.earningsHistory?.history ?? []).slice(-4).reverse()) {
        if (!h.quarter?.raw) continue;
        earnings.push({
          date: h.quarter.raw,
          quarter: h.quarter.fmt ?? '',
          epsEstimate: h.epsEstimate?.raw ?? null,
          epsActual: h.epsActual?.raw ?? null,
          surprisePercent:
            typeof h.surprisePercent?.raw === 'number'
              ? Number((h.surprisePercent.raw * 100).toFixed(2))
              : null,
        });
      }
    }

    if (news.length > 0 || earnings.length > 0 || nextEarningsDate !== null) {
      return {
        symbol,
        source: 'live',
        news,
        earnings,
        nextEarningsDate,
      };
    }
  } catch {
    // Fall through to simulated data
  }

  return buildSimulatedNewsAndCalendar(symbol, assetType);
}

// Fabricate a plausible book and tape around the last known price.
function buildSimulatedDepthAndTrades(
  symbol: string,
  referencePrice: number
): CryptoDepthResponse {
  const mid = referencePrice > 0 ? referencePrice : 100;
  const tick = mid >= 1000 ? 0.5 : mid >= 10 ? 0.02 : mid >= 1 ? 0.001 : 0.0001;
  const rand = seededRand(hashSeed(`${symbol}:${Math.floor(Date.now() / 5000)}`));

  const rawBids: Array<[number, number]> = [];
  const rawAsks: Array<[number, number]> = [];
  for (let i = 0; i < 10; i++) {
    const bidPrice = Number((mid - (i + 1) * tick).toFixed(6));
    const askPrice = Number((mid + (i + 1) * tick).toFixed(6));
    const bidQty = Number((0.2 + rand() * 3.5).toFixed(4));
    const askQty = Number((0.2 + rand() * 3.5).toFixed(4));
    rawBids.push([bidPrice, bidQty]);
    rawAsks.push([askPrice, askQty]);
  }

  const bids = buildOrderBookLevels(rawBids, 10);
  const asks = buildOrderBookLevels(rawAsks, 10);
  const { spread, spreadPercent } = computeSpread(bids, asks);

  const nowMs = Date.now();
  const trades: RecentTrade[] = Array.from({ length: 16 }, (_, idx) => {
    const isBuyerMaker = rand() > 0.5;
    const price = Number((mid + (isBuyerMaker ? -1 : 1) * tick * (1 + Math.floor(rand() * 3))).toFixed(6));
    return {
      id: `sim-trade-${idx}`,
      price,
      quantity: Number((0.01 + rand() * 1.8).toFixed(4)),
      time: nowMs - idx * 1800,
      isBuyerMaker,
    };
  });

  return {
    orderBook: {
      symbol,
      source: 'simulated',
      lastUpdateId: Math.floor(nowMs / 1000),
      bids,
      asks,
      spread,
      spreadPercent,
    },
    trades,
  };
}

// Wire shapes for the Binance depth and trades endpoints we consume.
interface BinanceDepthPayload {
  lastUpdateId?: number;
  bids?: [string, string][];
  asks?: [string, string][];
}

interface BinanceTradePayload {
  id: number;
  price: string;
  qty: string;
  time: number;
  isBuyerMaker: boolean;
}

/**
 * Fetch live Binance L2 order book depth and recent trades for a crypto symbol,
 * falling back to simulated depth/trades if Binance is unavailable.
 */
export async function getCryptoDepthAndTrades(
  symbol: string,
  referencePrice = 0
): Promise<CryptoDepthResponse> {
  const pair = formatCryptoSymbolForBinance(symbol);
  try {
    const [depthRes, tradesRes] = await Promise.all([
      fetch(`https://api.binance.com/api/v3/depth?symbol=${encodeURIComponent(pair)}&limit=12`, {
        signal: AbortSignal.timeout(4000),
      }),
      fetch(`https://api.binance.com/api/v3/trades?symbol=${encodeURIComponent(pair)}&limit=20`, {
        signal: AbortSignal.timeout(4000),
      }),
    ]);

    if (depthRes.ok && tradesRes.ok) {
      const depthData = (await depthRes.json()) as BinanceDepthPayload;
      const tradesData = (await tradesRes.json()) as BinanceTradePayload[];
      const bids = buildOrderBookLevels(depthData.bids ?? [], 10);
      const asks = buildOrderBookLevels(depthData.asks ?? [], 10);

      if (bids.length > 0 && asks.length > 0) {
        const { spread, spreadPercent } = computeSpread(bids, asks);
        const orderBook: OrderBookSnapshot = {
          symbol,
          source: 'live',
          lastUpdateId: depthData.lastUpdateId ?? Date.now(),
          bids,
          asks,
          spread,
          spreadPercent,
        };
        const trades: RecentTrade[] = [...tradesData]
          .reverse()
          .slice(0, 20)
          .map((t) => ({
            id: String(t.id),
            price: Number(t.price),
            quantity: Number(t.qty),
            time: t.time,
            isBuyerMaker: t.isBuyerMaker,
          }));

        return { orderBook, trades };
      }
    }
  } catch {
    // Fall through to simulated depth/trades
  }

  return buildSimulatedDepthAndTrades(symbol, referencePrice);
}
