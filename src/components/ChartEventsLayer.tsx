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
  maxImpact,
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
}

/**
 * One flag representing every release group that landed within MARKER_MIN_GAP.
 * Merging happens in screen space (not in `buildChartEventGroups`) because the
 * distance that counts as "overlapping" changes with zoom level.
 */
interface EventPin {
  /** Stable composite key so selection survives pan/zoom. */
  key: string;
  x: number;
  row: number;
  members: PositionedGroup[];
  economic: EconomicEvent[];
  earningsReports: EarningsReport[];
  impact: EconomicImpact | null;
  color: string;
  time: number;
}

const EARNINGS_COLOR = '#22b8b0';
const MIN_MARKER_IMPACT: EconomicImpact = 'medium';
const POPUP_WIDTH = 380;
const MARKER_MIN_GAP = 28;
const MAX_MARKER_ROWS = 5;

/**
 * Cluster release groups that fall within `gap` pixels of one another into a
 * single pin. Groups are sorted by x, and a cluster absorbs every following
 * group whose x is less than `gap` past the cluster's rightmost member, so a
 * chain of close releases collapses into one flag.
 */
function mergeNearbyMarkers(markers: PositionedGroup[], gap: number): EventPin[] {
  const sorted = [...markers].sort((a, b) => a.x - b.x);
  const pins: EventPin[] = [];
  let cluster: PositionedGroup[] = [];
  let rightmost = -Infinity;

  const flush = () => {
    if (cluster.length === 0) return;
    const economic = cluster
      .flatMap((member) => member.group.economic)
      .sort((a, b) => a.time - b.time);
    const earningsReports = cluster
      .map((member) => member.group.earnings)
      .filter((report): report is EarningsReport => report !== null);
    const impact = maxImpact(economic);

    pins.push({
      key: cluster.map((member) => member.group.key).sort().join('|'),
      x: Math.round(
        cluster.reduce((sum, member) => sum + member.x, 0) / cluster.length
      ),
      row: 0,
      members: cluster,
      economic,
      earningsReports,
      impact,
      color:
        earningsReports.length > 0
          ? EARNINGS_COLOR
          : IMPACT_COLORS[impact ?? 'low'],
      time: Math.min(...cluster.map((member) => member.group.time)),
    });

    cluster = [];
    rightmost = -Infinity;
  };

  for (const marker of sorted) {
    if (cluster.length > 0 && marker.x - rightmost >= gap) flush();
    cluster.push(marker);
    rightmost = Math.max(rightmost, marker.x);
  }
  flush();

  // A cluster that spans a wide x range can leave its averaged pin close to a
  // neighbour's, so stack only those rare leftovers (never overlap a flag).
  const rows: number[] = [];
  for (const pin of pins) {
    let row = 0;
    while (row < rows.length && pin.x - rows[row] < gap) row += 1;
    rows[row] = pin.x;
    pin.row = Math.min(row, MAX_MARKER_ROWS - 1);
  }

  return pins;
}

/**
 * Calendar markers drawn over the chart pane: one dashed vertical line per
 * release time and one flag per cluster of overlapping releases (all events in
 * a cluster share the flag). Clicking a flag opens the timestamped event card.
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
  // Element refs plus view state used to place markers and the event card.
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

  // Track host dimensions so marker coordinates can be recomputed.
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const observer = new ResizeObserver(() => {
      setSize({ width: host.clientWidth, height: host.clientHeight });
    });
    observer.observe(host);
    return () => observer.disconnect();
  }, []);

  // Project release groups into screen space and cluster overlapping flags.
  const layout = useMemo(() => {
    if (!chart || size.width === 0 || !visibleRange) {
      return {
        markers: [] as PositionedGroup[],
        pins: [] as EventPin[],
        paneWidth: 0,
        paneHeight: 0,
        right: 0,
        bottom: 0,
      };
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
      return { markers: [] as PositionedGroup[], pins: [] as EventPin[], paneWidth, paneHeight, right, bottom };
    }
    const groups = buildChartEventGroups(economic, earnings);
    const series = liveCandle ? [...candles, liveCandle] : candles;
    const markers: PositionedGroup[] = [];

    for (const group of groups) {
      if (group.kind === 'economic') {
        if (!group.impact || IMPACT_RANK[group.impact] < IMPACT_RANK[MIN_MARKER_IMPACT]) continue;
      }
      const x = timeToPaneX(chart, series, group.time);
      if (x === null || x < -10 || x > paneWidth + 10) continue;

      markers.push({ group, x });
    }

    // Keep one dashed line per release time, but collapse overlapping pins.
    const pins = mergeNearbyMarkers(markers, MARKER_MIN_GAP);

    // The bounds check above already discards groups that fall outside the
    // visible range, so the layout stays cheap while panning.
    return { markers, pins, paneWidth, paneHeight, right, bottom };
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

  // Dismiss the event card on an outside click or Escape.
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

  // A pin can scroll out of view; the card disappears with it.
  const selected = layout.pins.find((pin) => pin.key === selectedKey) ?? null;

  if (layout.pins.length === 0) {
    return <div ref={hostRef} className="pointer-events-none absolute inset-0 z-20" />;
  }

  const popupWidth = Math.min(POPUP_WIDTH, Math.max(280, layout.paneWidth - 16));

  return (
    <div ref={hostRef} className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
      <div
        className="absolute left-0 top-0"
        style={{ right: layout.right, bottom: layout.bottom }}
      >
        {/* Every release keeps its own dashed time line. */}
        {layout.markers.map(({ group, x }) => {
          const color =
            group.kind === 'earnings' ? EARNINGS_COLOR : IMPACT_COLORS[group.impact ?? 'low'];
          const active =
            selected !== null &&
            selected.members.some((member) => member.group.key === group.key);
          return (
            <div
              key={group.key}
              className="absolute top-0 bottom-0 border-l border-dashed"
              style={{ left: x, borderColor: color, opacity: active ? 0.9 : 0.38 }}
            />
          );
        })}

        {/* Overlapping releases share one flag with a combined event count. */}
        {layout.pins.map((pin) => {
          const active = pin.key === selectedKey;
          const label =
            pin.earningsReports.length > 0
              ? 'E'
              : pin.economic.length > 1
                ? String(pin.economic.length)
                : '!';
          return (
            <button
              key={pin.key}
              type="button"
              data-chart-event-flag
              title={pinTitle(pin)}
              onMouseDown={(event) => event.stopPropagation()}
              onMouseUp={(event) => event.stopPropagation()}
              onClick={(event) => {
                event.stopPropagation();
                setSelectedKey(active ? null : pin.key);
              }}
              className="pointer-events-auto absolute -translate-x-1/2 rounded-sm border px-1 py-0.5 text-[9px] font-bold leading-none shadow-sm transition-transform hover:scale-110"
              style={{
                left: Math.max(14, Math.min(pin.x, layout.paneWidth - 14)),
                bottom: 6 + pin.row * 18,
                borderColor: pin.color,
                color: pin.color,
                backgroundColor: active ? `${pin.color}33` : 'rgba(19, 23, 34, 0.85)',
              }}
            >
              {label}
            </button>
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
          <EventPinCard
            pin={selected}
            symbol={symbol}
            onClose={() => setSelectedKey(null)}
            onSeeAll={() => {
              setSelectedKey(null);
              onOpenCalendar?.();
            }}
          />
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

// Tooltip listing every release contained in a pin.
function pinTitle(pin: EventPin): string {
  const parts: string[] = [];
  for (const report of pin.earningsReports) {
    parts.push(
      `${report.symbol} earnings · ${formatEventDate(report.reportDate, EARNINGS_TIME_ZONE)} ET`
    );
  }
  if (pin.economic.length > 0) {
    const titles = pin.economic.map((event) => event.title);
    const summary =
      titles.length > 3
        ? `${titles.slice(0, 3).join(' · ')} · +${titles.length - 3} more`
        : titles.join(' · ');
    parts.push(`${summary} · ${formatEventDay(pin.time)} ${formatEventTime(pin.time)}`);
  }
  return parts.join('\n');
}

/** Card shown for a (possibly merged) pin: every member event in one place. */
function EventPinCard({
  pin,
  symbol,
  onClose,
  onSeeAll,
}: {
  pin: EventPin;
  symbol: string;
  onClose: () => void;
  onSeeAll: () => void;
}) {
  const hasEconomic = pin.economic.length > 0;
  const hasEarnings = pin.earningsReports.length > 0;
  const title =
    hasEconomic && hasEarnings
      ? 'Events'
      : hasEconomic
        ? 'Economic events'
        : 'Earnings & Revenue';
  const timeLabel = hasEconomic
    ? `${formatEventDay(pin.time)} · ${formatEventTime(pin.time)}`
    : pin.earningsReports[0]?.upcoming
      ? 'Scheduled'
      : 'Reported';
  const seeAllLabel =
    hasEconomic && hasEarnings
      ? 'See all events'
      : hasEconomic
        ? 'See all economic events'
        : `See all ${symbol} earnings`;

  return (
    <>
      <div className="flex items-center justify-between gap-2 border-b border-[#2a2e39] px-3 py-2">
        <div className="flex items-center gap-1.5 text-[12px] font-semibold text-white">
          {hasEconomic ? (
            <Landmark className="h-3.5 w-3.5" style={{ color: pin.color }} />
          ) : (
            <BarChart3 className="h-3.5 w-3.5" style={{ color: EARNINGS_COLOR }} />
          )}
          {title}
        </div>
        <div className="flex items-center gap-2 text-[10px] text-[#787b86]">
          <span>{timeLabel}</span>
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

      <div className="max-h-[320px] space-y-2.5 overflow-y-auto px-3 py-2.5">
        {/* Earnings first: the `E` flag is the reason most users open this card. */}
        {pin.earningsReports.map((report, index) => (
          <div
            key={report.id}
            className={index > 0 ? 'border-t border-[#2a2e39] pt-2.5' : undefined}
          >
            <EarningsDetails report={report} />
          </div>
        ))}
        {hasEconomic && (
          <div
            className={
              hasEarnings
                ? 'space-y-2.5 border-t border-[#2a2e39] pt-2.5'
                : 'space-y-2.5'
            }
          >
            {pin.economic.map((event, index) => {
              const day = formatEventDay(event.time);
              const previousDay =
                index > 0 ? formatEventDay(pin.economic[index - 1].time) : null;
              return (
                <React.Fragment key={event.id}>
                  {day !== previousDay && (
                    <div className="flex items-center gap-2 pt-1 text-[9px] font-semibold uppercase tracking-wide text-[#787b86]">
                      <span className="shrink-0">{day}</span>
                      <span className="h-px flex-1 bg-[#2a2e39]" />
                    </div>
                  )}
                  <EconomicEventRow event={event} />
                </React.Fragment>
              );
            })}
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={onSeeAll}
        className="flex w-full items-center justify-between border-t border-[#2a2e39] px-3 py-2 text-[10px] font-medium text-[#2962ff] hover:bg-[#2a2e39]"
      >
        <span>{seeAllLabel}</span>
        <ChevronRight className="h-3 w-3" />
      </button>
    </>
  );
}

// One economic release with its impact badge and actual/forecast/prior values.
function EconomicEventRow({ event }: { event: EconomicEvent }) {
  return (
    <div>
      <div className="flex items-center gap-1.5">
        <span
          className="rounded px-1.5 py-0.5 text-[8px] font-semibold uppercase"
          style={{
            backgroundColor: `${IMPACT_COLORS[event.impact]}22`,
            color: IMPACT_COLORS[event.impact],
          }}
        >
          {event.country || 'ALL'}
        </span>
        <span className="min-w-0 flex-1 truncate text-[11px] text-[#d1d4dc]">{event.title}</span>
      </div>
      <div className="mt-1 grid grid-cols-[repeat(auto-fit,minmax(80px,1fr))] gap-1 text-center">
        <ValueCell label="Actual" value={event.actual ?? '—'} emphasis />
        <ValueCell label="Forecast" value={event.forecast ?? '—'} />
        <ValueCell label="Prior" value={event.previous ?? '—'} />
      </div>
    </div>
  );
}

// Earnings card showing reported vs estimated EPS/revenue and their surprises.
function EarningsDetails({ report }: { report: EarningsReport }) {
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
  // Yahoo reports the surprise as a percent; the absolute beat/miss is more
  // useful next to it and is derived from the same real estimate + actual.
  const epsDiff =
    report.epsActual != null && report.epsEstimate != null
      ? report.epsActual - report.epsEstimate
      : null;
  const revenueDiff =
    report.revenueActual != null && report.revenueEstimate != null
      ? report.revenueActual - report.revenueEstimate
      : null;
  const signedMoney = (value: number) =>
    `${value >= 0 ? '+' : ''}${formatCompactMoney(value)}`;

  return (
    <>
      <div className="space-y-1 text-[10px]">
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

      <div className="mt-2 border-t border-[#2a2e39] px-0 py-2">
        <div className="text-[8px] font-semibold uppercase tracking-wide text-[#787b86]">
          Earnings {report.upcoming ? '(estimates)' : ''}
        </div>
        <div className="mt-1 grid grid-cols-[repeat(auto-fit,minmax(80px,1fr))] gap-1 text-center">
          <ValueCell label="Estimate" value={report.epsEstimate != null ? report.epsEstimate.toFixed(2) : '—'} />
          <ValueCell label="Reported" value={report.epsActual != null ? report.epsActual.toFixed(2) : '—'} emphasis />
          <ValueCell label="Surprise" value={formatSignedPercent(report.epsSurprisePercent)} color={epsColor} />
        </div>
        {epsDiff !== null && (
          <div className="mt-1.5 flex justify-between gap-2 text-[10px]">
            <span className="text-[#9598a1]">EPS surprise value</span>
            <span className="font-mono" style={{ color: epsColor }}>
              {epsDiff >= 0 ? '+' : ''}
              {epsDiff.toFixed(2)}
            </span>
          </div>
        )}
      </div>

      <div className="border-t border-[#2a2e39] py-2">
        <div className="text-[8px] font-semibold uppercase tracking-wide text-[#787b86]">Revenue</div>
        <div className="mt-1 grid grid-cols-[repeat(auto-fit,minmax(80px,1fr))] gap-1 text-center">
          <ValueCell label="Estimate" value={formatCompactMoney(report.revenueEstimate)} />
          <ValueCell label="Reported" value={formatCompactMoney(report.revenueActual)} emphasis />
          <ValueCell label="Surprise" value={formatSignedPercent(report.revenueSurprisePercent)} color={revenueColor} />
        </div>
        {revenueDiff !== null && (
          <div className="mt-1.5 flex justify-between gap-2 text-[10px]">
            <span className="text-[#9598a1]">Revenue surprise value</span>
            <span className="font-mono" style={{ color: revenueColor }}>
              {signedMoney(revenueDiff)}
            </span>
          </div>
        )}
      </div>
    </>
  );
}

// Compact label/value cell reused by both event-card variants.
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
