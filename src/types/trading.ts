export type AssetType = 'stock' | 'crypto' | 'forex';

export type SymbolCategory =
  | 'stocks'
  | 'funds'
  | 'futures'
  | 'forex'
  | 'crypto'
  | 'indices'
  | 'bonds'
  | 'economy'
  | 'options';

export type Timeframe = '1m' | '5m' | '15m' | '1H' | '4H' | '1D' | '1W';

export type ChartStyle = 'candles' | 'hollow' | 'line' | 'area';

export type DrawingTool =
  | 'cursor'
  | 'ruler'
  | 'trendline'
  | 'ray'
  | 'infoLine'
  | 'extendedLine'
  | 'trendAngle'
  | 'horizontal'
  | 'horizontalRay'
  | 'vertical'
  | 'crossline'
  | 'parallelChannel'
  | 'regressionTrend'
  | 'flatTopBottom'
  | 'disjointChannel'
  | 'pitchfork'
  | 'schiffPitchfork'
  | 'modifiedSchiffPitchfork'
  | 'insidePitchfork';

/** Every tool that produces a persisted drawing (i.e. everything but the cursor and ruler). */
export type DrawingType = Exclude<DrawingTool, 'cursor' | 'ruler'>;

export interface WatchlistItem {
  symbol: string;
  name: string;
  type: AssetType;
  exchange: string;
  price?: number;
  change?: number;
  changePercent?: number;
  /** Short mark shown in the symbol badge, e.g. "500" for the S&P 500. */
  logo?: string;
  logoColor?: string;
  /** Display category such as "Index · Cfd". */
  category?: string;
  /** Search-modal category tab. */
  group?: SymbolCategory;
}

export interface CandleData {
  time: number; // Unix timestamp in seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface ChartPoint {
  logical: number;
  price: number;
  time?: number;
}

export interface Drawing {
  id: string;
  type: DrawingType;
  points: ChartPoint[];
  color: string;
  lineWidth: number;
  /** Dash pattern used when rendering the drawing. */
  lineStyle?: 'solid' | 'dashed' | 'dotted';
  /** Locked drawings cannot be selected or dragged. */
  locked?: boolean;
}

export interface RulerMeasurement {
  p1: ChartPoint;
  p2: ChartPoint;
}

export interface MarketResponse {
  symbol: string;
  type: AssetType;
  timeframe: Timeframe;
  source: 'live' | 'simulated';
  candles: CandleData[];
  lastPrice: number;
  change: number;
  changePercent: number;
  /** Pre-market / after-hours closes, only for intraday stock timeframes. */
  extendedLine: ExtendedPoint[];
  /** Live session/quote detail for the market-details panel. */
  session: MarketSessionInfo | null;
}

/** A single point on the extended-hours line series. */
export interface ExtendedPoint {
  time: number;
  value: number;
  session: 'pre' | 'post';
}

export type MarketState = 'pre-market' | 'open' | 'after-hours' | 'closed' | 'holiday';

export interface SessionQuote {
  price: number;
  change: number;
  changePercent: number;
  time: number;
}

export interface SessionWindows {
  preStart: number;
  preEnd: number;
  regularStart: number;
  regularEnd: number;
  postStart: number;
  postEnd: number;
}

export interface MarketDetails {
  name: string;
  currency: string;
  previousClose: number | null;
  open: number | null;
  dayHigh: number | null;
  dayLow: number | null;
  fiftyTwoWeekHigh: number | null;
  fiftyTwoWeekLow: number | null;
  volume: number | null;
}

export interface PerformancePeriod {
  label: string;
  value: number;
}

export interface SeasonalSeries {
  label: string;
  color: string;
  /** Twelve month-end values normalised to a 0–100 scale. */
  values: number[];
}

export interface MarketStats {
  avgVolume30d: number | null;
  tradingVolume24h: number | null;
  marketCap: number | null;
  fullyDilutedMarketCap: number | null;
  volumeMarketCap: number | null;
  circulatingSupply: number | null;
  openInterest: number | null;
  liquidations24h: number | null;
  fundingRate: number | null;
  performance: PerformancePeriod[];
  seasonals: SeasonalSeries[];
  technicals: { score: number; label: string };
}

export interface MarketSessionInfo {
  symbol: string;
  assetType: AssetType;
  exchange: string;
  /** IANA timezone of the listing exchange. */
  timezone: string;
  /** Live state resolved from the session windows and the exchange calendar. */
  state: MarketState;
  /** Session windows (unix seconds) for the current/last trading day. */
  windows: SessionWindows | null;
  /** Unix seconds of the most recent print. */
  lastUpdate: number | null;
  regular: SessionQuote | null;
  preMarket: SessionQuote | null;
  afterHours: SessionQuote | null;
  hasExtendedHours: boolean;
  details: MarketDetails;
}

export interface NewsItem {
  id: string;
  title: string;
  publisher: string;
  link: string;
  publishedAt: number; // Unix seconds
}

export interface EarningsEvent {
  date: number; // Unix seconds
  quarter: string;
  epsEstimate: number | null;
  epsActual: number | null;
  surprisePercent: number | null;
}

export interface MarketNewsAndCalendar {
  symbol: string;
  source: 'live' | 'simulated';
  news: NewsItem[];
  earnings: EarningsEvent[];
  nextEarningsDate: number | null;
}

export interface OrderBookLevel {
  price: number;
  quantity: number;
  total: number;
}

export interface OrderBookSnapshot {
  symbol: string;
  source: 'live' | 'simulated';
  lastUpdateId: number;
  bids: OrderBookLevel[];
  asks: OrderBookLevel[];
  spread: number;
  spreadPercent: number;
}

export interface RecentTrade {
  id: string;
  price: number;
  quantity: number;
  time: number; // Unix ms
  isBuyerMaker: boolean;
}

export interface CryptoDepthResponse {
  orderBook: OrderBookSnapshot;
  trades: RecentTrade[];
}
