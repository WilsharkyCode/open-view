'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Calendar,
  ChevronDown,
  ExternalLink,
  GripHorizontal,
  Info,
  LayoutGrid,
  MoreHorizontal,
  Newspaper,
  Pencil,
} from 'lucide-react';
import {
  CryptoDepthResponse,
  MarketNewsAndCalendar,
  MarketSessionInfo,
  MarketStats,
  SessionQuote,
} from '@/types/trading';
import SymbolLogo from '@/components/SymbolLogo';
import { formatPrice } from '@/lib/symbols';
import {
  MARKET_STATE_COLORS,
  MARKET_STATE_LABELS,
  describeNextEvent,
  formatExchangeTime,
  getTimeZoneOffsetSeconds,
} from '@/lib/marketSession';

const HEIGHT_KEY = 'openview_details_height_v1';
const DEFAULT_HEIGHT = 280;
const MIN_HEIGHT = 132;

interface MarketDetailsPanelProps {
  session: MarketSessionInfo | null;
  name?: string;
  logo?: string;
  logoColor?: string;
  category?: string;
  exchange?: string;
  stats: MarketStats | null;
  lastPrice: number;
  change: number;
  changePercent: number;
  loading: boolean;
}

// Clamp a value to a range, tolerating a reversed min/max pair.
function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

// Abbreviate large volumes/caps with B/M/K suffixes.
function formatVolume(value: number | null): string {
  if (value == null || !Number.isFinite(value)) return '—';
  if (value >= 1e9) return `${(value / 1e9).toFixed(2)}B`;
  if (value >= 1e6) return `${(value / 1e6).toFixed(2)}M`;
  if (value >= 1e3) return `${(value / 1e3).toFixed(1)}K`;
  return value.toLocaleString('en-US');
}

// Format a number with an explicit plus sign for non-negative values.
function signed(value: number, suffix = ''): string {
  return `${value >= 0 ? '+' : ''}${value.toFixed(2)}${suffix}`;
}

// Map a 0-100 technicals score to a point on the semicircular gauge.
function gaugePoint(cx: number, cy: number, r: number, score: number) {
  const angle = Math.PI * (1 - Math.max(0, Math.min(100, score)) / 100);
  return { x: cx + r * Math.cos(angle), y: cy - r * Math.sin(angle) };
}

// SVG path for one colored segment of the technicals gauge.
function gaugeArc(cx: number, cy: number, r: number, from: number, to: number): string {
  const a = gaugePoint(cx, cy, r, from);
  const b = gaugePoint(cx, cy, r, to);
  return `M ${a.x} ${a.y} A ${r} ${r} 0 0 1 ${b.x} ${b.y}`;
}

// Label an exchange's current UTC offset, e.g. GMT-4 or GMT+5.5.
function gmtLabel(timeZone: string, now: number): string {
  const hours = getTimeZoneOffsetSeconds(timeZone, now) / 3600;
  const rounded = Number.isInteger(hours) ? hours : Number(hours.toFixed(1));
  return `GMT${rounded >= 0 ? '+' : ''}${rounded}`;
}

// Render a published timestamp as a compact "time ago" label.
function formatRelativeTime(epochSeconds: number): string {
  const diff = Math.max(0, Math.floor(Date.now() / 1000) - epochSeconds);
  if (diff < 60) return 'just now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

// Short calendar date used by earnings and headline rows.
function formatShortDate(epochSeconds: number): string {
  return new Date(epochSeconds * 1000).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

// 24-hour clock format for recent trade prints.
function formatTradeTime(epochMs: number): string {
  return new Date(epochMs).toLocaleTimeString('en-US', {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

type DetailsTab = 'overview' | 'news' | 'book';

// Compact quote tile for one trading session (pre-market, regular, after hours).
function QuoteCard({
  label,
  quote,
  active,
  note,
}: {
  label: string;
  quote: SessionQuote | null;
  active: boolean;
  note?: string;
}) {
  const up = (quote?.change ?? 0) >= 0;
  return (
    <div
      className={`rounded border px-2 py-1.5 ${
        active ? 'border-[#2962ff]/60 bg-[#2962ff]/10' : 'border-[#2a2e39] bg-[#181c26]'
      }`}
    >
      <div className="flex items-center gap-1.5">
        {active && <span className="h-1.5 w-1.5 rounded-full bg-[#2962ff]" />}
        <span className="truncate text-[10px] font-semibold uppercase tracking-wide text-[#9598a1]">
          {label}
        </span>
      </div>
      <div className="mt-1 font-mono text-xs text-[#d1d4dc]">
        {quote ? formatPrice(quote.price) : '—'}
      </div>
      <div className={`font-mono text-[10px] ${quote ? (up ? 'text-[#089981]' : 'text-[#f23645]') : 'text-[#787b86]'}`}>
        {quote ? `${signed(quote.change)} (${signed(quote.changePercent, '%')})` : note ?? '—'}
      </div>
    </div>
  );
}

/** Vertically resizable market/symbol details tab beneath the watchlist. */
export default function MarketDetailsPanel({
  session,
  name,
  logo,
  logoColor,
  category,
  exchange,
  stats,
  lastPrice,
  change,
  changePercent,
  loading,
}: MarketDetailsPanelProps) {
  // Panel height, clock, selected tab and data for the async tabs.
  const [height, setHeight] = useState(DEFAULT_HEIGHT);
  const restoredRef = useRef(false);
  const [now, setNow] = useState(0);
  const [activeTab, setActiveTab] = useState<DetailsTab>('overview');
  const [newsData, setNewsData] = useState<MarketNewsAndCalendar | null>(null);
  const [loadingNews, setLoadingNews] = useState(false);
  const [depthData, setDepthData] = useState<CryptoDepthResponse | null>(null);
  const [loadingDepth, setLoadingDepth] = useState(false);

  // Restore the persisted panel height once the initial render has hydrated.
  useEffect(() => {
    // Defer to a frame so the initial (server-rendered) height hydrates first.
    const frame = requestAnimationFrame(() => {
      try {
        const saved = Number(localStorage.getItem(HEIGHT_KEY));
        if (Number.isFinite(saved) && saved >= MIN_HEIGHT) setHeight(saved);
      } catch {
        // ignore
      }
      restoredRef.current = true;
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  // Seed the clock after hydration so prerendering never reads Date.now().
  useEffect(() => {
    const frame = requestAnimationFrame(() => setNow(Math.floor(Date.now() / 1000)));
    return () => cancelAnimationFrame(frame);
  }, []);

  // Refresh the clock so session state and countdown labels stay accurate.
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Math.floor(Date.now() / 1000)), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  // Resize by tracking pointer movement on window until the drag ends.
  const startResize = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const startY = event.clientY;
    const startHeight = height;
    const maxHeight = Math.max(MIN_HEIGHT, window.innerHeight - 180);

    const onMove = (e: PointerEvent) => {
      setHeight(clamp(startHeight + (startY - e.clientY), MIN_HEIGHT, maxHeight));
    };
    const finish = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', finish);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };

    document.body.style.cursor = 'ns-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', finish);
  };

  // Persist height changes, but only after the saved value was restored.
  useEffect(() => {
    if (!restoredRef.current) return;
    try {
      localStorage.setItem(HEIGHT_KEY, String(Math.round(height)));
    } catch {
      // ignore
    }
  }, [height]);

  const symbol = session?.symbol ?? '—';
  const assetType = session?.assetType ?? 'stock';
  const isCrypto = assetType === 'crypto';
  const isForex = assetType === 'forex';
  const isStock = assetType === 'stock';
  // The order-book tab only applies to crypto; others fall back to Overview.
  const effectiveTab: DetailsTab = !isCrypto && activeTab === 'book' ? 'overview' : activeTab;

  // Load news and earnings lazily the first time the News tab is displayed.
  useEffect(() => {
    if (effectiveTab !== 'news' || symbol === '—') return;
    let cancelled = false;
    const frame = requestAnimationFrame(() => setLoadingNews(true));
    fetch(`/api/market/news?symbol=${encodeURIComponent(symbol)}&type=${encodeURIComponent(assetType)}`)
      .then((res) => (res.ok ? (res.json() as Promise<MarketNewsAndCalendar>) : null))
      .then((data) => {
        if (!cancelled && data) setNewsData(data);
      })
      .catch(() => {
        // ignore network errors
      })
      .finally(() => {
        if (!cancelled) setLoadingNews(false);
      });
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
    };
  }, [effectiveTab, symbol, assetType]);

  // Poll the order book every few seconds while the crypto Book tab is active.
  useEffect(() => {
    if (effectiveTab !== 'book' || !isCrypto || symbol === '—') return;
    let cancelled = false;
    const loadDepth = (initial: boolean) => {
      if (initial) setLoadingDepth(true);
      fetch(`/api/market/depth?symbol=${encodeURIComponent(symbol)}&price=${encodeURIComponent(String(lastPrice))}`)
        .then((res) => (res.ok ? (res.json() as Promise<CryptoDepthResponse>) : null))
        .then((data) => {
          if (!cancelled && data) setDepthData(data);
        })
        .catch(() => {
          // ignore network errors
        })
        .finally(() => {
          if (!cancelled && initial) setLoadingDepth(false);
        });
    };
    const frame = requestAnimationFrame(() => loadDepth(true));
    const timer = window.setInterval(() => loadDepth(false), 3000);
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      window.clearInterval(timer);
    };
  }, [effectiveTab, isCrypto, symbol, lastPrice]);
  // Derive market-state labels, colors and countdowns for the current symbol.
  const state = session?.state ?? 'closed';
  const timezone = session?.timezone ?? 'America/New_York';
  const stateLabel = isCrypto ? '24/7 market' : isForex ? '24/5 forex market' : MARKET_STATE_LABELS[state];
  const stateColor = isCrypto || isForex
    ? state === 'closed' ? MARKET_STATE_COLORS.closed : MARKET_STATE_COLORS.open
    : MARKET_STATE_COLORS[state];
  const details = session?.details;
  const up = change >= 0;
  const countdown = now > 0 && session && isStock
    ? describeNextEvent(state, timezone, session.windows, now)
    : null;
  const timeLabel = session?.lastUpdate
    ? formatExchangeTime(timezone, session.lastUpdate)
    : '--:--';
  const zoneClock = now > 0 ? now : session?.lastUpdate ?? 0;

  return (
    <section
      className="flex w-full shrink-0 flex-col overflow-hidden border-t border-[#2a2e39] bg-[#131722] text-[#d1d4dc]"
      style={{ height }}
    >
      {/* Drag handle */}
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize market details"
        onPointerDown={startResize}
        title="Drag to resize details"
        className="group flex h-3 shrink-0 cursor-ns-resize items-center justify-center border-b border-transparent bg-[#1e222d] transition-colors hover:border-[#2a2e39]"
      >
        <GripHorizontal className="h-3 w-4 rotate-90 text-[#4c5060] group-hover:text-[#9598a1]" />
      </div>

      <div className="ov-hover-scroll min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-3 pb-3">
        {/* Identity */}
        <div className="flex items-start gap-2 pt-2.5">
          <SymbolLogo
            key={`${symbol}-${assetType}`}
            symbol={symbol}
            logo={logo}
            color={logoColor}
            type={assetType}
            size={32}
            className="rounded-full"
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="truncate font-semibold text-sm text-white">{symbol}</span>
              <ExternalLink className="h-3 w-3 shrink-0 text-[#626875]" />
            </div>
            <div className="flex items-center gap-1 text-[10px] text-[#9598a1]">
              <span className="truncate">{name ?? details?.name ?? symbol}</span>
            </div>
            <div className="truncate text-[10px] text-[#787b86]">
              {category ?? (isCrypto ? 'Crypto' : isForex ? 'Forex' : 'Stock')} · {exchange ?? session?.exchange ?? '—'} · {details?.currency ?? 'USD'}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-0.5 text-[#787b86]">
            <button type="button" title="Layout" className="rounded p-1 hover:bg-[#2a2e39] hover:text-[#d1d4dc]">
              <LayoutGrid className="h-3.5 w-3.5" />
            </button>
            <button type="button" title="Notes" className="rounded p-1 hover:bg-[#2a2e39] hover:text-[#d1d4dc]">
              <Pencil className="h-3.5 w-3.5" />
            </button>
            <button type="button" title="More" className="rounded p-1 hover:bg-[#2a2e39] hover:text-[#d1d4dc]">
              <MoreHorizontal className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Panel tabs */}
        <div className="mt-2.5 flex items-center gap-1 border-b border-[#2a2e39] pb-1.5 text-[11px]">
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className={`rounded px-2 py-1 font-medium transition-colors ${
              effectiveTab === 'overview'
                ? 'bg-[#2962ff]/20 text-[#2962ff]'
                : 'text-[#787b86] hover:bg-[#1e222d] hover:text-[#d1d4dc]'
            }`}
          >
            Overview
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('news')}
            className={`flex items-center gap-1 rounded px-2 py-1 font-medium transition-colors ${
              effectiveTab === 'news'
                ? 'bg-[#2962ff]/20 text-[#2962ff]'
                : 'text-[#787b86] hover:bg-[#1e222d] hover:text-[#d1d4dc]'
            }`}
          >
            <Newspaper className="h-3 w-3" />
            <span>{isStock ? 'News & Earnings' : 'News'}</span>
          </button>
          {isCrypto && (
            <button
              type="button"
              onClick={() => setActiveTab('book')}
              className={`flex items-center gap-1 rounded px-2 py-1 font-medium transition-colors ${
                effectiveTab === 'book'
                  ? 'bg-[#2962ff]/20 text-[#2962ff]'
                  : 'text-[#787b86] hover:bg-[#1e222d] hover:text-[#d1d4dc]'
              }`}
            >
              <BookOpen className="h-3 w-3" />
              <span>Book & Trades</span>
            </button>
          )}
        </div>

        {effectiveTab === 'overview' && (
          <>
        {/* Headline quote */}
        <div className="mt-3">
          {loading && lastPrice === 0 ? (
            <div className="h-8 w-32 animate-pulse rounded bg-[#2a2e39]" />
          ) : (
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="font-mono text-[26px] font-semibold leading-none text-white">
                {formatPrice(lastPrice)}
              </span>
              <span className="text-[11px] text-[#9598a1]">{details?.currency ?? 'USD'}</span>
              <span className={`font-mono text-sm font-medium ${up ? 'text-[#089981]' : 'text-[#f23645]'}`}>
                {signed(change)}
              </span>
              <span className={`font-mono text-sm font-medium ${up ? 'text-[#089981]' : 'text-[#f23645]'}`}>
                {signed(changePercent, '%')}
              </span>
            </div>
          )}
          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px]">
            <span className="inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-medium"
              style={{ color: stateColor, borderColor: `${stateColor}66`, backgroundColor: `${stateColor}1a` }}>
              <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: stateColor }} />
              {stateLabel}
            </span>
            <span className="text-[#787b86]">Last update at {timeLabel} {gmtLabel(timezone, zoneClock)}</span>
          </div>
          {countdown && (
            <div className="mt-1 flex items-center gap-1 text-[10px] text-[#9598a1]">
              <ChevronDown className="h-3 w-3" />
              <span>{countdown}</span>
            </div>
          )}
        </div>

        {/* Session quotes */}
        {isStock && (
          <div className="mt-3 grid grid-cols-3 gap-1.5">
            <QuoteCard
              label="Pre-market"
              quote={session?.preMarket ?? null}
              active={state === 'pre-market'}
              note="No data"
            />
            <QuoteCard
              label="Regular"
              quote={session?.regular ?? null}
              active={state === 'open'}
              note="No data"
            />
            <QuoteCard
              label="After hours"
              quote={session?.afterHours ?? null}
              active={state === 'after-hours'}
              note="No data"
            />
          </div>
        )}

        {/* Key facts */}
        <div className="mt-3 rounded-md border border-[#2a2e39] bg-[#1e222d] p-2.5">
          <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-[#b2b5be]">
            <Info className="h-3 w-3 text-[#2962ff]" />
            Key facts
          </div>
          <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2 text-[11px]">
            <div>
              <div className="text-[#787b86]">Previous close</div>
              <div className="font-mono text-[#d1d4dc]">
                {details?.previousClose != null ? formatPrice(details.previousClose) : '—'}
              </div>
            </div>
            <div>
              <div className="text-[#787b86]">Open</div>
              <div className="font-mono text-[#d1d4dc]">
                {details?.open != null ? formatPrice(details.open) : '—'}
              </div>
            </div>
            <div>
              <div className="text-[#787b86]">Day range</div>
              <div className="font-mono text-[#d1d4dc]">
                {details?.dayLow != null && details?.dayHigh != null
                  ? `${formatPrice(details.dayLow)} – ${formatPrice(details.dayHigh)}`
                  : '—'}
              </div>
            </div>
            <div>
              <div className="text-[#787b86]">52-week range</div>
              <div className="font-mono text-[#d1d4dc]">
                {details?.fiftyTwoWeekLow != null && details?.fiftyTwoWeekHigh != null
                  ? `${formatPrice(details.fiftyTwoWeekLow)} – ${formatPrice(details.fiftyTwoWeekHigh)}`
                  : '—'}
              </div>
            </div>
            <div>
              <div className="text-[#787b86]">Volume</div>
              <div className="font-mono text-[#d1d4dc]">{formatVolume(details?.volume ?? null)}</div>
            </div>
            <div>
              <div className="text-[#787b86]">Session</div>
              <div className="font-mono text-[10px] text-[#d1d4dc]">
                {isCrypto
                  ? '24 hours'
                  : isForex
                    ? '24h weekdays'
                    : session?.windows
                    ? `${formatExchangeTime(timezone, session.windows.preStart)}–${formatExchangeTime(timezone, session.windows.regularEnd)}`
                    : '—'}
              </div>
            </div>
          </div>
          {isStock && session?.hasExtendedHours && (
            <div className="mt-2 border-t border-[#2a2e39] pt-2 text-[10px] leading-relaxed text-[#9598a1]">
              Amber line = pre-market · Purple line = after hours. Extended-hours prints can be thin and volatile.
            </div>
          )}
        </div>

        {stats && (
          <>
            {/* Volume vs 30-day average */}
            <div className="mt-3">
              <div className="flex justify-between text-[10px] text-[#787b86]">
                <span>Volume</span>
                <span>Avg. volume (30D)</span>
              </div>
              <div className="flex justify-between font-mono text-xs text-[#d1d4dc]">
                <span>{formatVolume(stats.tradingVolume24h)}</span>
                <span>{formatVolume(stats.avgVolume30d)}</span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#2a2e39]">
                <div
                  className="h-full rounded-full bg-[#2962ff]"
                  style={{
                    width: `${stats.avgVolume30d && stats.avgVolume30d > 0
                      ? Math.min(100, ((stats.tradingVolume24h ?? 0) / stats.avgVolume30d) * 60)
                      : 0}%`,
                  }}
                />
              </div>
            </div>

            {/* Key stats */}
            <div className="mt-3">
              <div className="mb-1.5 text-[11px] font-semibold text-[#d1d4dc]">Key stats</div>
              <div className="space-y-1 text-[11px]">
                {([
                  ['Trading volume 24h', stats.tradingVolume24h != null ? formatVolume(stats.tradingVolume24h) : null],
                  ['Market capitalization', stats.marketCap != null ? `$${formatVolume(stats.marketCap)}` : null],
                  ['Fully diluted market cap', stats.fullyDilutedMarketCap != null ? `$${formatVolume(stats.fullyDilutedMarketCap)}` : null],
                  ['Volume / Market Cap', stats.volumeMarketCap != null ? stats.volumeMarketCap.toFixed(4) : null],
                  ['Circulating supply', stats.circulatingSupply != null ? formatVolume(stats.circulatingSupply) : null],
                  ['Open interest', stats.openInterest != null ? `$${formatVolume(stats.openInterest)}` : null],
                  ['Liquidations 24h', stats.liquidations24h != null ? `$${formatVolume(stats.liquidations24h)}` : null],
                  ['Funding rate', stats.fundingRate != null ? `${(stats.fundingRate * 100).toFixed(4)}%` : null],
                ] as Array<[string, string | null]>).map(([label, value]) => (
                  <div key={label} className="flex justify-between gap-2">
                    <span className="text-[#9598a1]">{label}</span>
                    <span className="shrink-0 font-mono text-[#d1d4dc]">{value ?? '—'}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Performance */}
            {stats.performance.length > 0 && (
              <div className="mt-3">
                <div className="mb-1.5 text-[11px] font-semibold text-[#d1d4dc]">Performance</div>
                <div className="grid grid-cols-3 gap-1">
                  {stats.performance.map((period) => (
                    <div
                      key={period.label}
                      className={`rounded px-1 py-1.5 text-center ${
                        period.value >= 0
                          ? 'bg-[#089981]/15 text-[#089981]'
                          : 'bg-[#f23645]/15 text-[#f23645]'
                      }`}
                    >
                      <div className="text-[9px] opacity-80">{period.label}</div>
                      <div className="font-mono text-[11px] font-semibold">{signed(period.value, '%')}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Seasonals */}
            {stats.seasonals.length > 0 && (
              <div className="mt-3">
                <div className="mb-1.5 text-[11px] font-semibold text-[#d1d4dc]">Seasonals</div>
                <svg viewBox="0 0 260 72" preserveAspectRatio="none" className="h-20 w-full">
                  {[18, 36, 54].map((y) => (
                    <line key={y} x1="0" x2="260" y1={y} y2={y} stroke="#2a2e39" strokeDasharray="2 3" />
                  ))}
                  {stats.seasonals.map((series) => (
                    <polyline
                      key={series.label}
                      points={series.values
                        .map((value, index) => `${(index / 11) * 260},${72 - (value / 100) * 72}`)
                        .join(' ')}
                      fill="none"
                      stroke={series.color}
                      strokeWidth="1.3"
                    />
                  ))}
                </svg>
                <div className="flex justify-between text-[9px] text-[#787b86]">
                  <span>Jan</span><span>May</span><span>Sep</span>
                </div>
                <div className="mt-1 flex flex-wrap justify-center gap-3">
                  {stats.seasonals.map((series) => (
                    <span key={series.label} className="flex items-center gap-1 text-[9px] text-[#9598a1]">
                      <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: series.color }} />
                      {series.label}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Technicals */}
            <div className="mt-3">
              <div className="mb-1.5 text-[11px] font-semibold text-[#d1d4dc]">Technicals</div>
              <div className="flex flex-col items-center">
                <svg viewBox="0 0 160 90" className="h-24 w-40">
                  <path d={gaugeArc(80, 75, 55, 0, 30)} stroke="#f23645" strokeWidth="7" fill="none" strokeLinecap="round" />
                  <path d={gaugeArc(80, 75, 55, 30, 70)} stroke="#787b86" strokeWidth="7" fill="none" />
                  <path d={gaugeArc(80, 75, 55, 70, 100)} stroke="#2962ff" strokeWidth="7" fill="none" strokeLinecap="round" />
                  <line
                    x1="80"
                    y1="75"
                    x2={gaugePoint(80, 75, 46, stats.technicals.score).x}
                    y2={gaugePoint(80, 75, 46, stats.technicals.score).y}
                    stroke="#d1d4dc"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                  <circle cx="80" cy="75" r="3.5" fill="#d1d4dc" />
                </svg>
                <div className="-mt-2 text-sm font-semibold text-[#d1d4dc]">{stats.technicals.label}</div>
              </div>
            </div>
          </>
        )}

        {/* Sessions reference strip */}
        {isStock && session?.windows && (
          <div className="mt-2 grid grid-cols-3 gap-1 text-center text-[9px] text-[#787b86]">
            <div className="rounded bg-[#181c26] py-1">
              PRE {formatExchangeTime(timezone, session.windows.preStart)}–
              {formatExchangeTime(timezone, session.windows.preEnd)}
            </div>
            <div className="rounded bg-[#181c26] py-1">
              REG {formatExchangeTime(timezone, session.windows.regularStart)}–
              {formatExchangeTime(timezone, session.windows.regularEnd)}
            </div>
            <div className="rounded bg-[#181c26] py-1">
              POST {formatExchangeTime(timezone, session.windows.postStart)}–
              {formatExchangeTime(timezone, session.windows.postEnd)}
            </div>
          </div>
        )}
          </>
        )}

        {effectiveTab === 'news' && (
          <div className="mt-2.5 space-y-3">
            {loadingNews && !newsData ? (
              <div className="space-y-2">
                <div className="h-12 animate-pulse rounded bg-[#1e222d]" />
                <div className="h-12 animate-pulse rounded bg-[#1e222d]" />
              </div>
            ) : newsData ? (
              <>
                {isStock && (newsData.nextEarningsDate || newsData.earnings.length > 0) && (
                  <div className="rounded border border-[#2a2e39] bg-[#181c26] p-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#d1d4dc]">
                        <Calendar className="h-3.5 w-3.5 text-[#2962ff]" />
                        <span>Earnings Calendar</span>
                      </div>
                      {newsData.source === 'simulated' && (
                        <span className="rounded bg-[#2a2e39] px-1.5 py-0.5 text-[9px] text-[#787b86]">
                          Simulated
                        </span>
                      )}
                    </div>
                    {newsData.nextEarningsDate && (
                      <div className="mt-1.5 flex items-center justify-between text-[11px]">
                        <span className="text-[#9598a1]">Next report</span>
                        <span className="font-mono font-medium text-white">
                          {formatShortDate(newsData.nextEarningsDate)}
                        </span>
                      </div>
                    )}
                    {newsData.earnings.length > 0 && (
                      <div className="mt-2 border-t border-[#2a2e39] pt-1.5">
                        <div className="grid grid-cols-4 text-[9px] text-[#787b86]">
                          <span>Period</span>
                          <span className="text-right">Est</span>
                          <span className="text-right">Actual</span>
                          <span className="text-right">Surprise</span>
                        </div>
                        <div className="mt-1 space-y-1">
                          {newsData.earnings.map((item, idx) => {
                            const beat = (item.surprisePercent ?? 0) >= 0;
                            return (
                              <div key={`${item.date}-${idx}`} className="grid grid-cols-4 font-mono text-[10px]">
                                <span className="text-[#9598a1]">{item.quarter || formatShortDate(item.date)}</span>
                                <span className="text-right text-[#d1d4dc]">
                                  {item.epsEstimate != null ? item.epsEstimate.toFixed(2) : '—'}
                                </span>
                                <span className="text-right text-white">
                                  {item.epsActual != null ? item.epsActual.toFixed(2) : '—'}
                                </span>
                                <span className={`text-right ${beat ? 'text-[#089981]' : 'text-[#f23645]'}`}>
                                  {item.surprisePercent != null ? signed(item.surprisePercent, '%') : '—'}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-[#d1d4dc]">Headlines</span>
                    {!isStock && newsData.source === 'simulated' && (
                      <span className="rounded bg-[#2a2e39] px-1.5 py-0.5 text-[9px] text-[#787b86]">
                        Simulated
                      </span>
                    )}
                  </div>
                  {newsData.news.length === 0 ? (
                    <div className="text-[11px] text-[#787b86]">No recent headlines found.</div>
                  ) : (
                    <div className="space-y-1.5">
                      {newsData.news.map((item) => {
                        const content = (
                          <div className="rounded border border-[#2a2e39]/80 bg-[#181c26] p-2 transition-colors hover:border-[#363a45] hover:bg-[#1e222d]">
                            <div className="line-clamp-2 text-[11px] font-medium leading-snug text-[#d1d4dc]">
                              {item.title}
                            </div>
                            <div className="mt-1 flex items-center justify-between text-[9px] text-[#787b86]">
                              <span>{item.publisher}</span>
                              <span>{formatRelativeTime(item.publishedAt)}</span>
                            </div>
                          </div>
                        );
                        return item.link ? (
                          <a
                            key={item.id}
                            href={item.link}
                            target="_blank"
                            rel="noreferrer"
                            className="block"
                          >
                            {content}
                          </a>
                        ) : (
                          <div key={item.id}>{content}</div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="text-[11px] text-[#787b86]">Unable to load news right now.</div>
            )}
          </div>
        )}

        {effectiveTab === 'book' && isCrypto && (
          <div className="mt-2.5 space-y-3">
            {loadingDepth && !depthData ? (
              <div className="space-y-2">
                <div className="h-24 animate-pulse rounded bg-[#1e222d]" />
                <div className="h-20 animate-pulse rounded bg-[#1e222d]" />
              </div>
            ) : depthData ? (
              <>
                {/* Order Book */}
                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-[#d1d4dc]">Order Book</span>
                    <span className="text-[9px] text-[#787b86]">
                      {depthData.orderBook.source === 'live' ? 'Binance L2' : 'Simulated'}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 pb-1 text-[9px] text-[#787b86]">
                    <span>Price</span>
                    <span className="text-right">Size</span>
                    <span className="text-right">Total</span>
                  </div>

                  {/* Asks (reversed so lowest ask is closest to spread) */}
                  {(() => {
                    const asks = depthData.orderBook.asks.slice(0, 8);
                    const bids = depthData.orderBook.bids.slice(0, 8);
                    const maxAskTotal = asks[asks.length - 1]?.total || 1;
                    const maxBidTotal = bids[bids.length - 1]?.total || 1;
                    const maxTotal = Math.max(maxAskTotal, maxBidTotal, 1e-9);

                    return (
                      <>
                        <div className="space-y-0.5">
                          {[...asks].reverse().map((level, idx) => (
                            <div
                              key={`ask-${idx}`}
                              className="relative grid grid-cols-3 overflow-hidden rounded-sm px-1 py-0.5 font-mono text-[10px]"
                            >
                              <div
                                className="pointer-events-none absolute inset-y-0 right-0 bg-[#f23645]/15"
                                style={{ width: `${Math.min(100, (level.total / maxTotal) * 100)}%` }}
                              />
                              <span className="relative text-[#f23645]">{formatPrice(level.price)}</span>
                              <span className="relative text-right text-[#d1d4dc]">{level.quantity.toFixed(4)}</span>
                              <span className="relative text-right text-[#9598a1]">{level.total.toFixed(3)}</span>
                            </div>
                          ))}
                        </div>

                        <div className="my-1 flex items-center justify-between rounded bg-[#181c26] px-2 py-1 font-mono text-[10px]">
                          <span className="text-[#787b86]">Spread</span>
                          <span className="text-[#d1d4dc]">
                            {formatPrice(depthData.orderBook.spread)} ({depthData.orderBook.spreadPercent.toFixed(3)}%)
                          </span>
                        </div>

                        <div className="space-y-0.5">
                          {bids.map((level, idx) => (
                            <div
                              key={`bid-${idx}`}
                              className="relative grid grid-cols-3 overflow-hidden rounded-sm px-1 py-0.5 font-mono text-[10px]"
                            >
                              <div
                                className="pointer-events-none absolute inset-y-0 right-0 bg-[#089981]/15"
                                style={{ width: `${Math.min(100, (level.total / maxTotal) * 100)}%` }}
                              />
                              <span className="relative text-[#089981]">{formatPrice(level.price)}</span>
                              <span className="relative text-right text-[#d1d4dc]">{level.quantity.toFixed(4)}</span>
                              <span className="relative text-right text-[#9598a1]">{level.total.toFixed(3)}</span>
                            </div>
                          ))}
                        </div>
                      </>
                    );
                  })()}
                </div>

                {/* Recent Trades */}
                <div>
                  <div className="mb-1 text-[11px] font-semibold text-[#d1d4dc]">Recent Trades</div>
                  <div className="grid grid-cols-3 pb-1 text-[9px] text-[#787b86]">
                    <span>Price</span>
                    <span className="text-right">Size</span>
                    <span className="text-right">Time</span>
                  </div>
                  <div className="space-y-0.5">
                    {depthData.trades.slice(0, 12).map((trade) => (
                      <div key={trade.id} className="grid grid-cols-3 px-1 py-0.5 font-mono text-[10px]">
                        <span className={trade.isBuyerMaker ? 'text-[#f23645]' : 'text-[#089981]'}>
                          {formatPrice(trade.price)}
                        </span>
                        <span className="text-right text-[#d1d4dc]">{trade.quantity.toFixed(4)}</span>
                        <span className="text-right text-[#787b86]">{formatTradeTime(trade.time)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            ) : (
              <div className="text-[11px] text-[#787b86]">Unable to load order book right now.</div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
