import { AssetType, SymbolCategory, Timeframe, WatchlistItem } from '@/types/trading';
import { EXTENDED_CRYPTO, EXTENDED_STOCKS } from '@/lib/extendedCatalog';

export const DEFAULT_WATCHLIST: WatchlistItem[] = [
  { symbol: 'AAPL', name: 'Apple Inc.', type: 'stock', exchange: 'NASDAQ', logo: 'A', logoColor: '#8e8e93' },
  { symbol: 'NVDA', name: 'NVIDIA Corp.', type: 'stock', exchange: 'NASDAQ', logo: 'N', logoColor: '#76b900' },
  { symbol: 'TSLA', name: 'Tesla, Inc.', type: 'stock', exchange: 'NASDAQ', logo: 'T', logoColor: '#e82127' },
  { symbol: 'MSFT', name: 'Microsoft Corp.', type: 'stock', exchange: 'NASDAQ', logo: 'M', logoColor: '#00a4ef' },
  { symbol: 'SPY', name: 'SPDR S&P 500 ETF', type: 'stock', exchange: 'NYSE', logo: 'S', logoColor: '#2962ff' },
  { symbol: 'SP500', name: 'S&P Index Cash CFD (USD)', type: 'stock', exchange: 'VANTAGE', logo: '500', logoColor: '#e22329', category: 'Index · Cfd' },
  { symbol: 'ANT', name: 'Anthropic, PBC Class A', type: 'stock', exchange: 'NASDAQ', logo: 'A', logoColor: '#d97757', category: 'Stock · US' },
  { symbol: 'BTCUSDT', name: 'Bitcoin / TetherUS', type: 'crypto', exchange: 'BINANCE', logo: '₿', logoColor: '#f7931a' },
  { symbol: 'ETHUSDT', name: 'Ethereum / TetherUS', type: 'crypto', exchange: 'BINANCE', logo: 'Ξ', logoColor: '#627eea' },
  { symbol: 'SOLUSDT', name: 'Solana / TetherUS', type: 'crypto', exchange: 'BINANCE', logo: 'S', logoColor: '#9945ff' },
  { symbol: 'BNBUSDT', name: 'BNB / TetherUS', type: 'crypto', exchange: 'BINANCE', logo: '◆', logoColor: '#f3ba2f' },
  { symbol: 'XRPUSDT', name: 'XRP / TetherUS', type: 'crypto', exchange: 'BINANCE', logo: 'X', logoColor: '#23292f' },
  { symbol: 'TRXUSDT', name: 'TRON / TetherUS', type: 'crypto', exchange: 'BINANCE', logo: 'T', logoColor: '#eb0029' },
  { symbol: 'ZECUSDT', name: 'Zcash / TetherUS', type: 'crypto', exchange: 'BINANCE', logo: 'Z', logoColor: '#ecb244' },
  { symbol: 'SPCX', name: 'S&P 500 Cash CFD', type: 'stock', exchange: 'VANTAGE', logo: 'S', logoColor: '#2b2b3d', category: 'Index · Cfd' },
  { symbol: 'XAUUSD', name: 'Gold / U.S. Dollar', type: 'stock', exchange: 'VANTAGE', logo: 'Au', logoColor: '#d4af37', category: 'Metal · Cfd' },
  { symbol: 'BTC.D', name: 'Bitcoin Dominance', type: 'stock', exchange: 'CRYPTO', logo: '₿', logoColor: '#f7931a', category: 'Index' },
  { symbol: 'OTHERS.D', name: 'Others Dominance', type: 'stock', exchange: 'CRYPTO', logo: 'O', logoColor: '#8b5cf6', category: 'Index' },
  { symbol: 'USDPH', name: 'USD Philippine Peso', type: 'forex', exchange: 'FX', logo: '$', logoColor: '#2775ca', category: 'Forex' },
];

export const POPULAR_CATALOG: WatchlistItem[] = ([
  ...DEFAULT_WATCHLIST,
  { symbol: 'AMZN', name: 'Amazon.com, Inc.', type: 'stock', exchange: 'NASDAQ', logo: 'a', logoColor: '#ff9900' },
  { symbol: 'GOOGL', name: 'Alphabet Inc.', type: 'stock', exchange: 'NASDAQ', logo: 'G', logoColor: '#4285f4' },
  { symbol: 'META', name: 'Meta Platforms, Inc.', type: 'stock', exchange: 'NASDAQ', logo: '∞', logoColor: '#0866ff' },
  { symbol: 'AMD', name: 'Advanced Micro Devices', type: 'stock', exchange: 'NASDAQ', logo: 'A', logoColor: '#ed1c24' },
  { symbol: 'NFLX', name: 'Netflix, Inc.', type: 'stock', exchange: 'NASDAQ', logo: 'N', logoColor: '#e50914' },
  { symbol: 'QQQ', name: 'Invesco QQQ Trust', type: 'stock', exchange: 'NASDAQ', logo: 'Q', logoColor: '#5c6ac4' },
  { symbol: 'COIN', name: 'Coinbase Global, Inc.', type: 'stock', exchange: 'NASDAQ', logo: 'C', logoColor: '#0052ff' },
  { symbol: 'PLTR', name: 'Palantir Technologies', type: 'stock', exchange: 'NYSE', logo: 'P', logoColor: '#1c1c1c' },
  { symbol: 'DOGEUSDT', name: 'Dogecoin / TetherUS', type: 'crypto', exchange: 'BINANCE', logo: 'Ð', logoColor: '#c2a633' },
  { symbol: 'ADAUSDT', name: 'Cardano / TetherUS', type: 'crypto', exchange: 'BINANCE', logo: 'A', logoColor: '#0033ad' },
  { symbol: 'AVAXUSDT', name: 'Avalanche / TetherUS', type: 'crypto', exchange: 'BINANCE', logo: 'A', logoColor: '#e84142' },
  { symbol: 'LINKUSDT', name: 'Chainlink / TetherUS', type: 'crypto', exchange: 'BINANCE', logo: '⬡', logoColor: '#2a5ada' },
  { symbol: 'SUIUSDT', name: 'Sui / TetherUS', type: 'crypto', exchange: 'BINANCE', logo: 'S', logoColor: '#4da2ff' },
  { symbol: 'ENAUSDT', name: 'Ethena / TetherUS', type: 'crypto', exchange: 'BINANCE', logo: 'E', logoColor: '#c7f969' },
  { symbol: 'EURUSD', name: 'Euro / U.S. Dollar', type: 'forex', exchange: 'FX', logo: '€', logoColor: '#1f4e9c', category: 'Forex' },
  { symbol: 'GBPUSD', name: 'British Pound / U.S. Dollar', type: 'forex', exchange: 'FX', logo: '£', logoColor: '#2e5c9e', category: 'Forex' },
  { symbol: 'USDJPY', name: 'U.S. Dollar / Japanese Yen', type: 'forex', exchange: 'FX', logo: '¥', logoColor: '#b8303a', category: 'Forex' },
  { symbol: 'AUDUSD', name: 'Australian Dollar / U.S. Dollar', type: 'forex', exchange: 'FX', logo: 'A$', logoColor: '#e2902b', category: 'Forex' },
  { symbol: 'USDCAD', name: 'U.S. Dollar / Canadian Dollar', type: 'forex', exchange: 'FX', logo: 'C$', logoColor: '#c0392b', category: 'Forex' },
  { symbol: 'ES1!', name: 'S&P 500 Futures', type: 'stock', exchange: 'CME', logo: 'ES', logoColor: '#f59e0b', category: 'Future', group: 'futures' },
  { symbol: 'NQ1!', name: 'Nasdaq 100 Futures', type: 'stock', exchange: 'CME', logo: 'NQ', logoColor: '#2962ff', category: 'Future', group: 'futures' },
  { symbol: 'CL1!', name: 'Crude Oil Futures', type: 'stock', exchange: 'NYMEX', logo: 'CL', logoColor: '#1f2937', category: 'Future', group: 'futures' },
  { symbol: 'GC1!', name: 'Gold Futures', type: 'stock', exchange: 'COMEX', logo: 'Au', logoColor: '#d4af37', category: 'Future', group: 'futures' },
  { symbol: 'DXY', name: 'U.S. Dollar Index', type: 'stock', exchange: 'ICE', logo: '$', logoColor: '#2775ca', category: 'Economy', group: 'economy' },
  { symbol: 'VIX', name: 'CBOE Volatility Index', type: 'stock', exchange: 'CBOE', logo: 'V', logoColor: '#f23645', category: 'Economy', group: 'economy' },
  { symbol: 'US10Y', name: 'US 10-Year Treasury Yield', type: 'stock', exchange: 'US', logo: '%', logoColor: '#089981', category: 'Economy', group: 'economy' },
  ...EXTENDED_STOCKS,
  ...EXTENDED_CRYPTO,
// Drop duplicate symbols pulled in from the extended catalogs.
] as WatchlistItem[]).filter((item, index, all) => all.findIndex((entry) => entry.symbol === item.symbol) === index);

const KNOWN_CRYPTO_PREFIXES = [
  'BTC', 'ETH', 'SOL', 'BNB', 'XRP', 'DOGE', 'ADA', 'AVAX', 'LINK', 'SUI',
  'DOT', 'MATIC', 'POL', 'LTC', 'UNI', 'ATOM', 'NEAR', 'APT', 'ARB', 'OP',
  'PEPE', 'SHIB', 'TON', 'TRX',
];

/** Sanitize user input into the uppercase symbol form used throughout the app. */
export function normalizeSymbol(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9.-]/g, '');
}

/** Exchange for a catalog ticker, used to build provider-specific URLs. */
export function getSymbolExchange(symbol: string): string | null {
  return POPULAR_CATALOG.find((item) => item.symbol === normalizeSymbol(symbol))?.exchange ?? null;
}

/** Infer the asset class from the catalog or symbol shape (FX/crypto suffixes). */
export function detectAssetType(symbol: string, explicitType?: AssetType): AssetType {
  if (explicitType) return explicitType;
  const upper = symbol.toUpperCase();
  const inCatalog = POPULAR_CATALOG.find((item) => item.symbol === upper);
  if (inCatalog) return inCatalog.type;
  // Common 6-letter FX pairs such as EURUSD or USDJPY (not USDT crypto pairs).
  if (/^[A-Z]{6}$/.test(upper) && upper.includes('USD') && !upper.endsWith('USDT')) {
    return 'forex';
  }
  if (
    upper.endsWith('USDT') ||
    upper.endsWith('BUSD') ||
    upper.endsWith('USDC') ||
    upper.includes('-USD')
  ) {
    return 'crypto';
  }
  if (KNOWN_CRYPTO_PREFIXES.includes(upper)) {
    return 'crypto';
  }
  return 'stock';
}

/** Which category tab a catalog entry belongs to in symbol search. */
export function getSymbolGroup(item: WatchlistItem): SymbolCategory {
  if (item.group) return item.group;
  if (item.type === 'crypto') return 'crypto';
  if (item.type === 'forex') return 'forex';
  const name = item.name.toLowerCase();
  if (/\b(etf|fund|trust|index fund)\b/.test(name)) return 'funds';
  if (/\b(bond|treasury|t-bill)\b/.test(name)) return 'bonds';
  if (/\bfutures?\b/.test(name)) return 'futures';
  if ((item.category ?? '').toLowerCase().includes('index')) return 'indices';
  if (/\b(volatility|dollar index|yield)\b/.test(name)) return 'economy';
  return 'stocks';
}

/** Normalize a pair symbol into the `BASEUSDT` form Binance expects. */
export function formatCryptoSymbolForBinance(symbol: string): string {
  const upper = symbol.toUpperCase().replace('-', '');
  if (upper.endsWith('USDT') || upper.endsWith('USDC') || upper.endsWith('BUSD')) {
    return upper;
  }
  if (upper.endsWith('USD')) {
    return `${upper.slice(0, -3)}USDT`;
  }
  return `${upper}USDT`;
}

/** Look up a catalog entry, or synthesize a minimal one for an unknown symbol. */
export function resolveWatchlistEntry(rawSymbol: string, explicitType?: AssetType): WatchlistItem {
  const clean = normalizeSymbol(rawSymbol);
  const catalogMatch = POPULAR_CATALOG.find((item) => item.symbol === clean);
  if (catalogMatch) return catalogMatch;

  const type = detectAssetType(clean, explicitType);
  const symbol = type === 'crypto' && !clean.endsWith('USDT') && !clean.endsWith('USD')
    ? `${clean}USDT`
    : clean;

  return {
    symbol,
    name: type === 'crypto' ? `${symbol.replace(/USDT$/, '')} / TetherUS` : `${symbol} Corp.`,
    type,
    exchange: type === 'crypto' ? 'BINANCE' : 'US',
  };
}

export const TIMEFRAMES: { value: Timeframe; label: string; seconds: number }[] = [
  { value: '1m', label: '1m', seconds: 60 },
  { value: '5m', label: '5m', seconds: 300 },
  { value: '15m', label: '15m', seconds: 900 },
  { value: '1H', label: '1H', seconds: 3600 },
  { value: '4H', label: '4H', seconds: 14400 },
  { value: '1D', label: '1D', seconds: 86400 },
  { value: '1W', label: '1W', seconds: 604800 },
];

export function getTimeframeSeconds(tf: Timeframe): number {
  return TIMEFRAMES.find((t) => t.value === tf)?.seconds ?? 86400;
}

/** Precision-aware price label: more decimals for sub-dollar assets. */
export function formatPrice(price: number): string {
  if (!Number.isFinite(price)) return '0.00';
  const abs = Math.abs(price);
  if (abs >= 1000) return price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (abs >= 1) return price.toFixed(2);
  if (abs >= 0.01) return price.toFixed(4);
  return price.toFixed(6);
}
