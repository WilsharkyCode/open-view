'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { IChartApi, Logical } from 'lightweight-charts';
import { BarChart3, ChevronRight, Landmark, X } from 'lucide-react';
import {
  CandleData,
  EconomicEvent,
  EconomicImpact,
  EarningsReport,
} from '@/types/trading';
import {
  ChartEventGroup,
  EARNINGS_TIME_ZONE,
  IMPACT_COLORS,
  IMPACT_RANK,
  buildChartEventGroups,
  formatCompactMoney,
  formatEventDate,
  formatEventDay,
  formatEventTime,
  formatSignedPercent,
} from '@/lib/eventCalendar';

interface ChartEventsLayerProps {
  chart: IChartApi | null;
  candles: CandleData[];
  liveCandle?: CandleData | null;
  economic: EconomicEvent[];
  earnings: EarningsReport[];
  symbol: string;
  onOpenCalendar?: () => void;
}

interface PositionedGroup {
  group: ChartEventGroup;
  x: number;
  row: number;
}

const EARNINGS_COLOR = '#22b8b0';
const MIN_MARKER_IMPACT: EconomicImpact = 'medium';
const POPUP_WIDTH = 340;
const MARKER_MIN_GAP = 28;
const MAX_MARKER_ROWS = 5;

/**
 * Calendar markers drawn over the chart pane: one dashed vertical line and one
 * flag per release time (JOLTS + ISM share a single flag, as on TradingView).
 * Clicking a flag opens the timestamped event card.
 */
export default function ChartEventsLayer({
  chart,
  candles,
  liveCandle,
  economic,
  earnings,
  symbol,
  onOpenCalendar,
}: ChartEventsLayerProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const popupRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [visibleRange, setVisibleRange] = useState<{ from: number; to: number } | null>(null);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  // Keep marker positions glued to the visible range while panning/zooming.
  useEffect(() => {
    if (!chart) return;
    let frame = 0;
    const schedule = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        try {
          const range = chart.timeScale().getVisibleLogicalRange();
          setVisibleRange(range ? { from: range.from, to: range.to } : null);
        } catch {
          // chart disposed between the frame request and the callback
        }
      });
    };
    schedule();
    chart.timeScale().subscribeVisibleLogicalRangeChange(schedule);
    return () => {
      try {
        chart.timeScale().unsubscribeVisibleLogicalRangeChange(schedule);
      } catch {
        // chart already removed
      }
      if (frame) cancelAnimationFrame(frame);
    };
  }, [chart]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const observer = new ResizeObserver(() => {
      setSize({ width: host.clientWidth, height: host.clientHeight });
    });
    observer.observe(host);
    return () => observer.disconnect();
  }, []);

  const layout = useMemo(() => {
    if (!chart || size.width === 0 || !visibleRange) {
      return { markers: [] as PositionedGroup[], paneWidth: 0, paneHeight: 0, right: 0, bottom: 0 };
    }

    let right = 0;
    let bottom = 0;
    try {
      right = Math.max(0, Math.round(chart.priceScale('right').width()));
      bottom = Math.max(0, Math.round(chart.timeScale().height()));
    } catch {
      // chart torn down between frames
    }
    const paneWidth = Math.max(0, size.width - right);
    const paneHeight = Math.max(0, size.height - bottom);
    const visibleSpan = visibleRange.to - visibleRange.from;
    if (visibleSpan <= 0) {
      return { markers: [] as PositionedGroup[], paneWidth, paneHeight, right, bottom };
    }
    const groups = buildChartEventGroups(economic, earnings);
    const series = liveCandle ? [...candles, liveCandle] : candles;
    const rows: number[] = [];
    const markers: PositionedGroup[] = [];

    for (const group of groups) {
      if (group.kind === 'economic') {
        if (!group.impact || IMPACT_RANK[group.impact] < IMPACT_RANK[MIN_MARKER_IMPACT]) continue;
      }
      const x = timeToPaneX(chart, series, group.time);
      if (x === null || x < -10 || x > paneWidth + 10) continue;

      let row = 0;
      while (row < rows.length && x - rows[row] < MARKER_MIN_GAP) row += 1;
      rows[row] = x;
      markers.push({ group, x, row: Math.min(row, MAX_MARKER_ROWS - 1) });
    }

    // The bounds check above already discards groups that fall outside the
    // visible range, so the layout stays cheap while panning.
    return { markers, paneWidth, paneHeight, right, bottom };
  }, [
    chart,
    candles,
    liveCandle,
    economic,
    earnings,
    size.height,
    size.width,
    visibleRange,
  ]);

  useEffect(() => {
    if (!selectedKey) return;
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (target && popupRef.current?.contains(target)) return;
      if (target instanceof Element && target.closest('[data-chart-event-flag]')) return;
      setSelectedKey(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSelectedKey(null);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [selectedKey]);

  // A marker can scroll out of view; the card disappears with it.
  const selected = layout.markers.find((marker) => marker.group.key === selectedKey) ?? null;

  if (layout.markers.length === 0) {
    return <div ref={hostRef} className="pointer-events-none absolute inset-0 z-20" />;
  }

  const popupWidth = Math.min(POPUP_WIDTH, Math.max(220, layout.paneWidth - 16));

  return (
    <div ref={hostRef} className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
      <div
        className="absolute left-0 top-0"
        style={{ right: layout.right, bottom: layout.bottom }}
      >
        {layout.markers.map(({ group, x, row }) => {
          const color =
            group.kind === 'earnings' ? EARNINGS_COLOR : IMPACT_COLORS[group.impact ?? 'low'];
          const active = group.key === selectedKey;
          return (
            <React.Fragment key={group.key}>
              <div
                className="absolute top-0 bottom-0 border-l border-dashed"
                style={{ left: x, borderColor: color, opacity: active ? 0.9 : 0.38 }}
              />
              <button
                type="button"
                data-chart-event-flag
                title={markerTitle(group)}
                onMouseDown={(event) => event.stopPropagation()}
                onMouseUp={(event) => event.stopPropagation()}
                onClick={(event) => {
                  event.stopPropagation();
                  setSelectedKey(active ? null : group.key);
                }}
                className="pointer-events-auto absolute -translate-x-1/2 rounded-sm border px-1 py-0.5 text-[9px] font-bold leading-none shadow-sm transition-transform hover:scale-110"
                style={{
                  left: Math.max(14, Math.min(x, layout.paneWidth - 14)),
                  bottom: 6 + row * 18,
                  borderColor: color,
                  color,
                  backgroundColor: active ? `${color}33` : 'rgba(19, 23, 34, 0.85)',
                }}
              >
                {group.kind === 'earnings' ? 'E' : group.economic.length > 1 ? group.economic.length : '!'}
              </button>
            </React.Fragment>
          );
        })}
      </div>

      {selected && (
        <div
          ref={popupRef}
          onMouseDown={(event) => event.stopPropagation()}
          onMouseUp={(event) => event.stopPropagation()}
          className="pointer-events-auto absolute z-30 overflow-hidden rounded-md border border-[#2a2e39] bg-[#1e222d] text-[#d1d4dc] shadow-2xl"
          style={{
            left: Math.max(6, Math.min(selected.x - 40, Math.max(6, layout.paneWidth - popupWidth - 6))),
            bottom: layout.bottom + 32 + selected.row * 18,
            width: popupWidth,
          }}
        >
          {selected.group.kind === 'economic' ? (
            <EconomicCard
              group={selected.group}
              onClose={() => setSelectedKey(null)}
              onSeeAll={() => {
                setSelectedKey(null);
                onOpenCalendar?.();
              }}
            />
          ) : (
            <EarningsCard
              report={selected.group.earnings}
              symbol={symbol}
              onClose={() => setSelectedKey(null)}
              onSeeAll={() => {
                setSelectedKey(null);
                onOpenCalendar?.();
              }}
            />
          )}
        </div>
      )}
    </div>
  );
}

/**
 * x coordinate of an arbitrary timestamp inside the chart pane.
 *
 * `timeScale().timeToCoordinate()` only resolves timestamps that are actual
 * bars, and `logicalToCoordinate()` returns 0 for non-integer logical indexes,
 * so calendar stamps are mapped through the bar index and interpolated between
 * the two neighbouring bars.
 */
function timeToPaneX(chart: IChartApi, candles: CandleData[], time: number): number | null {
  if (candles.length === 0) return null;

  const first = candles[0].time;
  const last = candles[candles.length - 1].time;
  const tailWindow = Math.min(50, candles.length - 1);
  const tailSpacing =
    tailWindow > 0 ? (last - candles[candles.length - 1 - tailWindow].time) / tailWindow : 0;
  const headWindow = Math.min(50, candles.length - 1);
  const headSpacing =
    headWindow > 0 ? (candles[headWindow].time - first) / headWindow : 0;

  let logical: number;
  if (time <= first) {
    if (headSpacing <= 0) return null;
    logical = (time - first) / headSpacing;
  } else if (time >= last) {
    if (tailSpacing <= 0) return null;
    logical = candles.length - 1 + (time - last) / tailSpacing;
  } else {
    let low = 0;
    let high = candles.length - 1;
    while (high - low > 1) {
      const mid = (low + high) >> 1;
      if (candles[mid].time <= time) low = mid;
      else high = mid;
    }
    const span = candles[high].time - candles[low].time;
    logical = low + (span > 0 ? (time - candles[low].time) / span : 0);
  }

  const lower = Math.floor(logical);
  const fraction = logical - lower;
  try {
    const timeScale = chart.timeScale();
    const x0 = timeScale.logicalToCoordinate(lower as Logical);
    if (x0 === null || !Number.isFinite(x0)) return null;
    if (fraction === 0) return x0;
    const x1 = timeScale.logicalToCoordinate((lower + 1) as Logical);
    if (x1 === null || !Number.isFinite(x1)) return x0;
    return x0 + (x1 - x0) * fraction;
  } catch {
    return null;
  }
}

function markerTitle(group: ChartEventGroup): string {
  if (group.kind === 'earnings') {
    return `${group.earnings?.symbol ?? ''} earnings · ${formatEventDate(
      group.time,
      EARNINGS_TIME_ZONE
    )} ET`;
  }
  return `${group.economic.map((event) => event.title).join(' · ')} · ${formatEventDay(
    group.time
  )} ${formatEventTime(group.time)}`;
}

function EconomicCard({
  group,
  onClose,
  onSeeAll,
}: {
  group: ChartEventGroup;
  onClose: () => void;
  onSeeAll: () => void;
}) {
  const impact = group.impact ?? 'medium';
  const color = IMPACT_COLORS[impact];
  return (
    <>
      <div className="flex items-center justify-between gap-2 border-b border-[#2a2e39] px-3 py-2">
        <div className="flex items-center gap-1.5 text-[12px] font-semibold text-white">
          <Landmark className="h-3.5 w-3.5" style={{ color }} />
          Economic events
        </div>
        <div className="flex items-center gap-2 text-[10px] text-[#787b86]">
          <span>
            {formatEventDay(group.time)} · {formatEventTime(group.time)}
          </span>
          <button
            type="button"
            onClick={onClose}
            title="Close"
            className="rounded p-0.5 text-[#787b86] hover:bg-[#2a2e39] hover:text-white"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      </div>

      <div className="space-y-2.5 px-3 py-2.5">
        {group.economic.map((event) => (
          <div key={event.id}>
            <div className="flex items-center gap-1.5">
              <span
                className="rounded px-1 py-px text-[8px] font-semibold uppercase"
                style={{ backgroundColor: `${IMPACT_COLORS[event.impact]}22`, color: IMPACT_COLORS[event.impact] }}
              >
                {event.country || 'ALL'}
              </span>
              <span className="min-w-0 flex-1 truncate text-[11px] text-[#d1d4dc]">{event.title}</span>
            </div>
            <div className="mt-1 grid grid-cols-3 gap-1 text-center">
              <ValueCell label="Actual" value={event.actual ?? '—'} emphasis />
              <ValueCell label="Forecast" value={event.forecast ?? '—'} />
              <ValueCell label="Prior" value={event.previous ?? '—'} />
            </div>
          </div>
        ))}
      </div>

      <button
        type="button"
        onClick={onSeeAll}
        className="flex w-full items-center justify-between border-t border-[#2a2e39] px-3 py-2 text-[10px] font-medium text-[#2962ff] hover:bg-[#2a2e39]"
      >
        <span>See all economic events</span>
        <ChevronRight className="h-3 w-3" />
      </button>
    </>
  );
}

function EarningsCard({
  report,
  symbol,
  onClose,
  onSeeAll,
}: {
  report: EarningsReport | null;
  symbol: string;
  onClose: () => void;
  onSeeAll: () => void;
}) {
  if (!report) return null;
  const epsColor =
    report.epsSurprisePercent == null
      ? '#d1d4dc'
      : report.epsSurprisePercent >= 0
        ? '#089981'
        : '#f23645';
  const revenueColor =
    report.revenueSurprisePercent == null
      ? '#d1d4dc'
      : report.revenueSurprisePercent >= 0
        ? '#089981'
        : '#f23645';

  return (
    <>
      <div className="flex items-center justify-between gap-2 border-b border-[#2a2e39] px-3 py-2">
        <div className="flex items-center gap-1.5 text-[12px] font-semibold text-white">
          <BarChart3 className="h-3.5 w-3.5" style={{ color: EARNINGS_COLOR }} />
          Earnings &amp; Revenue
        </div>
        <div className="flex items-center gap-2 text-[10px] text-[#787b86]">
          <span>{report.upcoming ? 'Scheduled' : 'Reported'}</span>
          <button
            type="button"
            onClick={onClose}
            title="Close"
            className="rounded p-0.5 text-[#787b86] hover:bg-[#2a2e39] hover:text-white"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      </div>

      <div className="space-y-1 px-3 py-2 text-[10px]">
        <div className="flex justify-between gap-2">
          <span className="text-[#9598a1]">{report.upcoming ? 'Report date' : 'Reported on'}</span>
          <span className="font-mono text-[#d1d4dc]">
            {formatEventDate(report.reportDate, EARNINGS_TIME_ZONE)}{' '}
            <span className="text-[#787b86]">ET</span>
          </span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-[#9598a1]">Period ended</span>
          <span className="font-mono text-[#d1d4dc]">
            {formatEventDay(report.periodEnd ?? report.reportDate, EARNINGS_TIME_ZONE)}{' '}
            <span className="text-[#787b86]">ET</span>
          </span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-[#9598a1]">Quarter</span>
          <span className="font-mono text-[#d1d4dc]">{report.quarter}</span>
        </div>
      </div>

      <div className="border-t border-[#2a2e39] px-3 py-2">
        <div className="text-[8px] font-semibold uppercase tracking-wide text-[#787b86]">
          Earnings {report.upcoming ? '(estimates)' : ''}
        </div>
        <div className="mt-1 grid grid-cols-3 gap-1 text-center">
          <ValueCell label="Estimate" value={report.epsEstimate != null ? report.epsEstimate.toFixed(2) : '—'} />
          <ValueCell label="Reported" value={report.epsActual != null ? report.epsActual.toFixed(2) : '—'} emphasis />
          <ValueCell
            label="Surprise"
            value={formatSignedPercent(report.epsSurprisePercent)}
            color={epsColor}
          />
        </div>
      </div>

      <div className="border-t border-[#2a2e39] px-3 py-2">
        <div className="text-[8px] font-semibold uppercase tracking-wide text-[#787b86]">Revenue</div>
        <div className="mt-1 grid grid-cols-3 gap-1 text-center">
          <ValueCell label="Estimate" value={formatCompactMoney(report.revenueEstimate)} />
          <ValueCell label="Reported" value={formatCompactMoney(report.revenueActual)} emphasis />
          <ValueCell
            label="Surprise"
            value={formatSignedPercent(report.revenueSurprisePercent)}
            color={revenueColor}
          />
        </div>
      </div>

      <button
        type="button"
        onClick={onSeeAll}
        className="flex w-full items-center justify-between border-t border-[#2a2e39] px-3 py-2 text-[10px] font-medium text-[#2962ff] hover:bg-[#2a2e39]"
      >
        <span>See all {symbol} earnings</span>
        <ChevronRight className="h-3 w-3" />
      </button>
    </>
  );
}

function ValueCell({
  label,
  value,
  emphasis,
  color,
}: {
  label: string;
  value: string;
  emphasis?: boolean;
  color?: string;
}) {
  return (
    <div>
      <div className="text-[8px] uppercase tracking-wide text-[#787b86]">{label}</div>
      <div
        className={`truncate font-mono text-[11px] ${emphasis ? 'font-semibold' : ''}`}
        style={{ color: color ?? (emphasis ? '#ffffff' : '#b2b5be') }}
      >
        {value}
      </div>
    </div>
  );
}
