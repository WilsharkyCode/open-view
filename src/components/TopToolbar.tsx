'use client';

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Activity,
  BarChart2,
  CalendarClock,
  CandlestickChart,
  Check,
  ChevronDown,
  LineChart,
  RefreshCw,
  Search,
  Settings2,
} from 'lucide-react';
import { AssetType, ChartStyle, Timeframe } from '@/types/trading';
import { TIMEFRAMES, formatPrice } from '@/lib/symbols';

interface TopToolbarProps {
  symbol: string;
  assetType: AssetType;
  timeframe: Timeframe;
  chartStyle: ChartStyle;
  lastPrice: number;
  change: number;
  changePercent: number;
  dataSource: 'live' | 'simulated';
  loading: boolean;
  showVolume: boolean;
  showSMA20: boolean;
  showEMA50: boolean;
  showBB: boolean;
  showRSI: boolean;
  /** Upcoming economic/earnings events in the next week (badge on the calendar button). */
  upcomingEventCount?: number;
  eventMarkersVisible?: boolean;
  eventsLoading?: boolean;
  onOpenEvents?: () => void;
  onOpenSearch: () => void;
  onOpenSettings: () => void;
  onTimeframeChange: (tf: Timeframe) => void;
  onChartStyleChange: (style: ChartStyle) => void;
  onToggleVolume: () => void;
  onToggleSMA20: () => void;
  onToggleEMA50: () => void;
  onToggleBB: () => void;
  onToggleRSI: () => void;
  onRefresh: () => void;
}

/** OpenView app mark: an open view frame with a rising line inside. */
function OpenViewMark() {
  return (
    <div className="flex h-7 w-7 items-center justify-center rounded-md bg-gradient-to-br from-[#2962ff] to-[#1e4fd8] text-white shadow-sm">
      <svg
        viewBox="0 0 24 24"
        className="h-[18px] w-[18px]"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        <path d="M4 8.5V6a2 2 0 0 1 2-2h2.5" />
        <path d="M15.5 4H18a2 2 0 0 1 2 2v2.5" />
        <path d="M20 15.5V18a2 2 0 0 1-2 2h-2.5" />
        <path d="M8.5 20H6a2 2 0 0 1-2-2v-2.5" />
        <path d="M7.5 15 11 11.2l2.6 2.1L17 8.6" />
      </svg>
    </div>
  );
}

/** Header bar: symbol search, timeframe/style controls, indicator menu, and feed status. */
export default function TopToolbar({
  symbol,
  assetType,
  timeframe,
  chartStyle,
  lastPrice,
  change,
  changePercent,
  dataSource,
  loading,
  showVolume,
  showSMA20,
  showEMA50,
  showBB,
  showRSI,
  upcomingEventCount = 0,
  eventMarkersVisible = false,
  eventsLoading = false,
  onOpenEvents,
  onOpenSearch,
  onOpenSettings,
  onTimeframeChange,
  onChartStyleChange,
  onToggleVolume,
  onToggleSMA20,
  onToggleEMA50,
  onToggleBB,
  onToggleRSI,
  onRefresh,
}: TopToolbarProps) {
  const isUp = change >= 0;
  // Menu open state, portal position, and refs to the button/menu elements.
  const [indicatorsOpen, setIndicatorsOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number } | null>(null);
  const indicatorButtonRef = useRef<HTMLButtonElement | null>(null);
  const indicatorMenuRef = useRef<HTMLDivElement | null>(null);

  // Badge count of the currently enabled overlays/oscillators.
  const activeIndicatorCount = [showVolume, showSMA20, showEMA50, showBB, showRSI].filter(Boolean).length;

  // Anchor the dropdown to the button just before opening it.
  const toggleIndicators = () => {
    if (!indicatorsOpen) {
      const rect = indicatorButtonRef.current?.getBoundingClientRect();
      if (rect) {
        setMenuPos({
          top: rect.bottom + 6,
          left: Math.max(8, Math.min(rect.left, window.innerWidth - 228)),
        });
      }
    }
    setIndicatorsOpen(!indicatorsOpen);
  };

  // Keep the menu glued to the button, including after a hot reload where
  // React may preserve stale position state, and while the toolbar scrolls.
  useEffect(() => {
    if (!indicatorsOpen) return;
    const syncPosition = () => {
      const rect = indicatorButtonRef.current?.getBoundingClientRect();
      if (rect) {
        setMenuPos({
          top: rect.bottom + 6,
          left: Math.max(8, Math.min(rect.left, window.innerWidth - 228)),
        });
      }
    };
    syncPosition();
    window.addEventListener('scroll', syncPosition, true);
    window.addEventListener('resize', syncPosition);
    return () => {
      window.removeEventListener('scroll', syncPosition, true);
      window.removeEventListener('resize', syncPosition);
    };
  }, [indicatorsOpen]);

  // Close the indicator menu on an outside click or Escape.
  useEffect(() => {
    if (!indicatorsOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (indicatorButtonRef.current?.contains(target)) return;
      if (indicatorMenuRef.current?.contains(target)) return;
      setIndicatorsOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIndicatorsOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [indicatorsOpen]);

  return (
    <header className="flex h-12 shrink-0 items-center justify-between border-b border-[#2a2e39] bg-[#131722] px-3 text-xs text-[#d1d4dc]">
      {/* Left: Brand + Symbol Search + Timeframes */}
      <div className="flex items-center gap-2 overflow-x-auto">
        <div className="flex items-center gap-2 pr-2 border-r border-[#2a2e39]">
          <OpenViewMark />
          <span className="hidden sm:inline font-bold tracking-tight text-sm text-white">
            OpenView
          </span>
        </div>

        {/* Symbol Search Trigger */}
        <button
          type="button"
          onClick={onOpenSearch}
          className="flex items-center gap-2 rounded px-2.5 py-1.5 hover:bg-[#2a2e39] transition-colors"
          title="Search Symbol (Ctrl+K)"
        >
          <Search className="h-3.5 w-3.5 text-[#787b86]" />
          <span className="font-bold text-sm text-white">{symbol}</span>
          <span
            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
              assetType === 'crypto'
                ? 'bg-amber-500/15 text-amber-400'
                : 'bg-sky-500/15 text-sky-400'
            }`}
          >
            {assetType}
          </span>
        </button>

        <div className="h-5 w-px bg-[#2a2e39]" />

        {/* Timeframe Selector */}
        <div className="flex items-center gap-0.5">
          {TIMEFRAMES.map((tf) => (
            <button
              key={tf.value}
              type="button"
              onClick={() => onTimeframeChange(tf.value)}
              className={`rounded px-2 py-1 text-xs font-medium transition-colors ${
                timeframe === tf.value
                  ? 'bg-[#2962ff]/20 text-[#2962ff]'
                  : 'text-[#b2b5be] hover:bg-[#2a2e39] hover:text-white'
              }`}
            >
              {tf.label}
            </button>
          ))}
        </div>

        <div className="h-5 w-px bg-[#2a2e39]" />

        {/* Chart Style */}
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => onChartStyleChange('candles')}
            title="Candles"
            className={`rounded p-1.5 transition-colors ${
              chartStyle === 'candles'
                ? 'bg-[#2962ff]/20 text-[#2962ff]'
                : 'text-[#b2b5be] hover:bg-[#2a2e39]'
            }`}
          >
            <CandlestickChart className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => onChartStyleChange('hollow')}
            title="Hollow Candles"
            className={`rounded px-1.5 py-1 text-[11px] font-medium transition-colors ${
              chartStyle === 'hollow'
                ? 'bg-[#2962ff]/20 text-[#2962ff]'
                : 'text-[#b2b5be] hover:bg-[#2a2e39]'
            }`}
          >
            Hollow
          </button>
          <button
            type="button"
            onClick={() => onChartStyleChange('line')}
            title="Line Chart"
            className={`rounded p-1.5 transition-colors ${
              chartStyle === 'line'
                ? 'bg-[#2962ff]/20 text-[#2962ff]'
                : 'text-[#b2b5be] hover:bg-[#2a2e39]'
            }`}
          >
            <LineChart className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => onChartStyleChange('area')}
            title="Area Chart"
            className={`rounded p-1.5 transition-colors ${
              chartStyle === 'area'
                ? 'bg-[#2962ff]/20 text-[#2962ff]'
                : 'text-[#b2b5be] hover:bg-[#2a2e39]'
            }`}
          >
            <Activity className="h-4 w-4" />
          </button>
          <span className="mx-1 h-4 w-px shrink-0 bg-[#2a2e39]" aria-hidden />
          <button
            ref={indicatorButtonRef}
            type="button"
            onClick={toggleIndicators}
            aria-haspopup="menu"
            aria-expanded={indicatorsOpen}
            title="Indicators"
            className={`flex shrink-0 items-center gap-1.5 rounded px-2 py-1 text-[11px] font-medium transition-colors ${
              indicatorsOpen || activeIndicatorCount > 0
                ? 'bg-[#2962ff]/20 text-[#2962ff]'
                : 'text-[#b2b5be] hover:bg-[#2a2e39]'
            }`}
          >
            <BarChart2 className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">Indicators</span>
            {activeIndicatorCount > 0 && (
              <span className="rounded bg-[#2962ff]/25 px-1 text-[9px] font-semibold">
                {activeIndicatorCount}
              </span>
            )}
            <ChevronDown
              className={`h-3 w-3 transition-transform ${indicatorsOpen ? 'rotate-180' : ''}`}
            />
          </button>
        </div>

        <div className="hidden md:block h-5 w-px bg-[#2a2e39]" />
      </div>

      {/* Indicators dropdown */}
      {indicatorsOpen && menuPos && typeof document !== 'undefined' && createPortal(
        <div
          ref={indicatorMenuRef}
          role="menu"
          className="fixed z-[9999] w-[220px] overflow-hidden rounded-lg border border-[#2a2e39] bg-[#1e222d] py-1 text-[11px] text-[#d1d4dc] shadow-2xl"
          style={{ top: menuPos.top, left: menuPos.left }}
        >
          <div className="px-3 py-1.5 text-[9px] font-semibold uppercase tracking-wider text-[#787b86]">
            Overlays
          </div>
          {[
            { label: 'Volume', color: '#5b8def', active: showVolume, toggle: onToggleVolume },
            { label: 'SMA 20', color: '#f59e0b', active: showSMA20, toggle: onToggleSMA20 },
            { label: 'EMA 50', color: '#a855f7', active: showEMA50, toggle: onToggleEMA50 },
            { label: 'Bollinger Bands', color: '#22b8b0', active: showBB, toggle: onToggleBB },
          ].map((indicator) => (
            <button
              key={indicator.label}
              type="button"
              role="menuitemcheckbox"
              aria-checked={indicator.active}
              onClick={indicator.toggle}
              className="flex w-full items-center gap-2 px-3 py-1.5 text-left transition-colors hover:bg-[#2a2e39]"
            >
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: indicator.color }}
              />
              <span className="flex-1">{indicator.label}</span>
              {indicator.active && <Check className="h-3.5 w-3.5 text-[#2962ff]" />}
            </button>
          ))}
          <div className="mt-1 border-t border-[#2a2e39] px-3 py-1.5 text-[9px] font-semibold uppercase tracking-wider text-[#787b86]">
            Oscillators
          </div>
          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={showRSI}
            onClick={onToggleRSI}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left transition-colors hover:bg-[#2a2e39]"
          >
            <span className="h-2 w-2 shrink-0 rounded-full bg-[#f0b90b]" />
            <span className="flex-1">RSI (14)</span>
            {showRSI && <Check className="h-3.5 w-3.5 text-[#2962ff]" />}
          </button>
        </div>,
        document.body
      )}

      {/* Right: Live Price + Feed Status + Refresh */}
      <div className="flex items-center gap-3 shrink-0 pl-2">
        <div className="hidden sm:flex items-center gap-2 font-mono">
          <span className="text-sm font-semibold text-white">
            {formatPrice(lastPrice)}
          </span>
          <span
            className={`text-xs font-medium ${
              isUp ? 'text-[#089981]' : 'text-[#f23645]'
            }`}
          >
            {isUp ? '+' : ''}
            {formatPrice(change)} ({isUp ? '+' : ''}
            {changePercent.toFixed(2)}%)
          </span>
        </div>

        <span
          className={`hidden lg:inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${
            dataSource === 'live'
              ? 'bg-[#089981]/15 text-[#089981]'
              : 'bg-[#787b86]/20 text-[#b2b5be]'
          }`}
          title={
            dataSource === 'live'
              ? 'Live market feed'
              : 'Deterministic simulated market data (offline/rate-limited fallback)'
          }
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              dataSource === 'live' ? 'bg-[#089981]' : 'bg-[#b2b5be]'
            }`}
          />
          {dataSource === 'live' ? 'LIVE' : 'SIM'}
        </span>

        {onOpenEvents && (
          <button
            type="button"
            onClick={onOpenEvents}
            title={
              upcomingEventCount > 0
                ? `Events calendar — ${upcomingEventCount} upcoming events this week`
                : 'Events calendar'
            }
            className={`relative rounded p-1.5 transition-colors hover:bg-[#2a2e39] hover:text-white ${
              eventMarkersVisible ? 'text-[#22b8b0]' : 'text-[#b2b5be]'
            }`}
          >
            <CalendarClock className={`h-4 w-4 ${eventsLoading ? 'animate-pulse' : ''}`} />
            {upcomingEventCount > 0 && (
              <span className="absolute -right-0.5 -top-0.5 min-w-[13px] rounded-full bg-[#f23645] px-1 text-center text-[8px] font-semibold leading-[13px] text-white">
                {upcomingEventCount > 9 ? '9+' : upcomingEventCount}
              </span>
            )}
            {eventMarkersVisible && (
              <span className="absolute bottom-0.5 right-0.5 h-1 w-1 rounded-full bg-[#22b8b0]" />
            )}
          </button>
        )}

        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          title="Refresh Chart Data"
          className="rounded p-1.5 text-[#b2b5be] hover:bg-[#2a2e39] hover:text-white disabled:opacity-50 transition-colors"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
        </button>

        <button
          type="button"
          onClick={onOpenSettings}
          title="Appearance settings"
          className="rounded p-1.5 text-[#b2b5be] hover:bg-[#2a2e39] hover:text-white transition-colors"
        >
          <Settings2 className="h-4 w-4" />
        </button>
      </div>
    </header>
  );
}
