'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  CalendarClock,
  CalendarDays,
  Eye,
  EyeOff,
  Landmark,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  AssetType,
  EconomicEvent,
  EarningsReport,
  MarketEventsResponse,
} from '@/types/trading';
import {
  EARNINGS_TIME_ZONE,
  IMPACT_COLORS,
  IMPACT_LABELS,
  IMPACT_RANK,
  countEventsInHorizon,
  formatCompactMoney,
  formatCountdown,
  formatEventDay,
  formatEventTime,
  formatSignedPercent,
  groupByDay,
  nextEarningsReport,
  nextEventAtOrAfter,
} from '@/lib/eventCalendar';

type RangeFilter = 'upcoming' | 'past' | 'all';
type ImpactFilter = 'high' | 'medium' | 'all';

interface EventsCalendarModalProps {
  open: boolean;
  symbol: string;
  symbolName?: string;
  assetType: AssetType;
  data: MarketEventsResponse | null;
  loading: boolean;
  error: string | null;
  showMarkers: boolean;
  onToggleMarkers: () => void;
  onRefresh: () => void;
  onClose: () => void;
}

const RANGE_LABELS: Record<RangeFilter, string> = {
  upcoming: 'Upcoming',
  past: 'Released',
  all: 'All',
};

const IMPACT_FILTER_LABELS: Record<ImpactFilter, string> = {
  high: 'High only',
  medium: 'Medium +',
  all: 'All impacts',
};

// Short local clock label used by the calendar's "as of" indicator.
function formatClock(now: number): string {
  return new Date(now * 1000).toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

// Colored dot representing an economic event's impact level.
function impactDot(impact: EconomicEvent['impact']) {
  return (
    <span
      className="inline-block h-1.5 w-1.5 shrink-0 rounded-full"
      style={{ backgroundColor: IMPACT_COLORS[impact] }}
    />
  );
}

/** Timestamped macro calendar + earnings view for the active symbol. */
export default function EventsCalendarModal({
  open,
  symbol,
  symbolName,
  assetType,
  data,
  loading,
  error,
  showMarkers,
  onToggleMarkers,
  onRefresh,
  onClose,
}: EventsCalendarModalProps) {
  // Filters for event time range and minimum impact level.
  const [range, setRange] = useState<RangeFilter>('upcoming');
  const [impact, setImpact] = useState<ImpactFilter>('medium');
  // Filled in on open (and refreshed every 30s) so the server prerender never
  // reads the clock — Next 16 rejects `Date.now()` during prerendering.
  const [now, setNow] = useState(0);

  // Advance the clock and wire Escape-to-close while the modal is open.
  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => setNow(Math.floor(Date.now() / 1000)));
    const timer = window.setInterval(() => setNow(Math.floor(Date.now() / 1000)), 30_000);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      cancelAnimationFrame(frame);
      window.clearInterval(timer);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  const isCryptoSymbol = assetType === 'crypto';
  const isStock = assetType === 'stock';
  // Split the response into macro events and earnings lists.
  const events = useMemo(() => data?.economic ?? [], [data]);
  const earnings = useMemo(() => data?.earnings ?? [], [data]);

  const minImpact = impact === 'all' ? 0 : IMPACT_RANK[impact];
  const impactEvents = useMemo(
    () => events.filter((event) => IMPACT_RANK[event.impact] >= minImpact),
    [events, minImpact]
  );
  // Apply impact/range filters, then sort chronologically (newest first for past).
  const visibleEvents = useMemo(() => {
    return impactEvents
      .filter((event) => {
        if (range === 'upcoming') return event.time >= now;
        if (range === 'past') return event.time < now;
        return true;
      })
      .sort((a, b) =>
        range === 'upcoming' || range === 'all' ? a.time - b.time : b.time - a.time
      );
  }, [impactEvents, now, range]);

  // Group filtered events into day sections for rendering.
  const dayGroups = useMemo(() => groupByDay(visibleEvents, now), [visibleEvents, now]);
  const nextEvent = nextEventAtOrAfter(impactEvents, now);
  const nextEarnings = nextEarningsReport(earnings, now);
  // Most recent released earnings report that has an actual EPS.
  const latestReport = useMemo(
    () =>
      [...earnings]
        .filter((report) => !report.upcoming && report.epsActual != null)
        .sort((a, b) => b.reportDate - a.reportDate)[0] ?? null,
    [earnings]
  );

  const next24h = countEventsInHorizon(impactEvents, now, 86_400);
  const next7d = countEventsInHorizon(impactEvents, now, 7 * 86_400);
  // Label the calendar/earnings data as live, partially simulated, or fallback.
  const sourceLabel = !data
    ? 'Loading…'
    : data.economicSource === 'live'
      ? data.earningsSource === 'live' || !isStock
        ? 'Live calendar'
        : 'Live calendar · simulated earnings'
      : 'Simulated fallback';

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Events calendar for ${symbol}`}
        className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-[#2a2e39] bg-[#131722] text-[#d1d4dc] shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#2a2e39] px-4 py-3">
          <div className="flex items-start gap-2.5">
            <div className="rounded-md bg-[#2962ff]/15 p-1.5">
              <CalendarClock className="h-4 w-4 text-[#2962ff]" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">Events &amp; calendar</h2>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[10px] text-[#9598a1]">
                <span className="font-semibold text-[#d1d4dc]">{symbol}</span>
                {symbolName && <span className="truncate">{symbolName}</span>}
                <span className="text-[#787b86]">
                  {isCryptoSymbol
                    ? 'crypto · economic events only'
                    : isStock
                      ? 'stock · earnings + economic events'
                      : 'forex · economic events only'}
                </span>
                <span className="rounded bg-[#2a2e39] px-1.5 py-0.5 text-[9px] text-[#9598a1]">
                  times in {Intl.DateTimeFormat().resolvedOptions().timeZone || 'local time'}
                </span>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            title="Close"
            className="rounded p-1 text-[#787b86] hover:bg-[#2a2e39] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Summary strip */}
        <div className="grid gap-2 border-b border-[#2a2e39] px-4 py-2.5 sm:grid-cols-3">
          <div className="rounded border border-[#2a2e39] bg-[#181c26] px-2.5 py-2">
            <div className="flex items-center gap-1.5 text-[9px] font-semibold uppercase tracking-wide text-[#787b86]">
              <Landmark className="h-3 w-3" /> Next economic event
            </div>
            {nextEvent ? (
              <>
                <div className="mt-1 truncate text-[11px] font-medium text-[#d1d4dc]">
                  {nextEvent.title}
                </div>
                <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[10px] text-[#9598a1]">
                  {impactDot(nextEvent.impact)}
                  <span>
                    {formatEventDay(nextEvent.time)} · {formatEventTime(nextEvent.time)}
                  </span>
                  <span className="text-[#2962ff]">{formatCountdown(nextEvent.time, now)}</span>
                </div>
              </>
            ) : (
              <div className="mt-1 text-[11px] text-[#787b86]">No further events in the window.</div>
            )}
          </div>

          <div className="rounded border border-[#2a2e39] bg-[#181c26] px-2.5 py-2">
            <div className="flex items-center gap-1.5 text-[9px] font-semibold uppercase tracking-wide text-[#787b86]">
              <BarChart3 className="h-3 w-3" /> Next earnings call
            </div>
            {isStock && nextEarnings ? (
              <>
                <div className="mt-1 truncate text-[11px] font-medium text-[#d1d4dc]">
                  {symbolName ?? symbol} · {nextEarnings.quarter}
                </div>
                <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[10px] text-[#9598a1]">
                  <span>
                    {formatEventDay(nextEarnings.reportDate, EARNINGS_TIME_ZONE)}{' '}
                    <span className="text-[#787b86]">ET</span>
                  </span>
                  <span className="text-[#22b8b0]">
                    {formatCountdown(nextEarnings.reportDate, now)}
                  </span>
                </div>
              </>
            ) : (
              <div className="mt-1 text-[11px] text-[#787b86]">
                {isStock
                  ? 'No scheduled earnings for this ticker.'
                  : 'Crypto has no earnings — macro events only.'}
              </div>
            )}
          </div>

          <div className="rounded border border-[#2a2e39] bg-[#181c26] px-2.5 py-2">
            <div className="text-[9px] font-semibold uppercase tracking-wide text-[#787b86]">
              Calendar load
            </div>
            <div className="mt-1 flex items-baseline gap-3 font-mono">
              <span className="text-sm font-semibold text-white">{next24h}</span>
              <span className="text-[10px] text-[#9598a1]">in 24h</span>
              <span className="text-sm font-semibold text-white">{next7d}</span>
              <span className="text-[10px] text-[#9598a1]">in 7d</span>
            </div>
            <div className="mt-0.5 text-[9px] text-[#787b86]">
              {sourceLabel} · as of {formatClock(data?.generatedAt ?? now)}
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
          {loading && !data ? (
            <div className="space-y-2">
              <div className="h-16 animate-pulse rounded bg-[#1e222d]" />
              <div className="h-16 animate-pulse rounded bg-[#1e222d]" />
              <div className="h-16 animate-pulse rounded bg-[#1e222d]" />
            </div>
          ) : error && !data ? (
            <div className="flex items-center justify-between rounded border border-[#f23645]/40 bg-[#f23645]/10 px-3 py-2 text-[11px] text-[#f23645]">
              <span>{error}</span>
              <button
                type="button"
                onClick={onRefresh}
                className="rounded bg-[#f23645] px-2 py-1 text-[10px] font-semibold text-white"
              >
                Retry
              </button>
            </div>
          ) : (
            <>
              {isStock && (nextEarnings || latestReport) && (
                <EarningsSection
                  symbol={symbol}
                  next={nextEarnings}
                  latest={latestReport}
                  now={now}
                  simulated={data?.earningsSource === 'simulated'}
                />
              )}

              {/* Filters */}
              <div className="mt-1 flex flex-wrap items-center justify-between gap-2 border-b border-[#2a2e39] pb-2">
                <div className="flex items-center gap-1.5">
                  <Landmark className="h-3.5 w-3.5 text-[#2962ff]" />
                  <span className="text-[11px] font-semibold text-[#d1d4dc]">Economic events</span>
                  <span className="rounded bg-[#2a2e39] px-1.5 py-0.5 text-[9px] text-[#9598a1]">
                    {visibleEvents.length}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  {(Object.keys(RANGE_LABELS) as RangeFilter[]).map((value) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setRange(value)}
                      className={`rounded px-2 py-0.5 text-[10px] font-medium transition-colors ${
                        range === value
                          ? 'bg-[#2962ff]/20 text-[#2962ff]'
                          : 'text-[#787b86] hover:bg-[#1e222d] hover:text-[#d1d4dc]'
                      }`}
                    >
                      {RANGE_LABELS[value]}
                    </button>
                  ))}
                  <span className="mx-1 h-3 w-px bg-[#2a2e39]" />
                  {(Object.keys(IMPACT_FILTER_LABELS) as ImpactFilter[]).map((value) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setImpact(value)}
                      className={`rounded px-2 py-0.5 text-[10px] font-medium transition-colors ${
                        impact === value
                          ? 'bg-[#2962ff]/20 text-[#2962ff]'
                          : 'text-[#787b86] hover:bg-[#1e222d] hover:text-[#d1d4dc]'
                      }`}
                    >
                      {IMPACT_FILTER_LABELS[value]}
                    </button>
                  ))}
                </div>
              </div>

              {dayGroups.length === 0 ? (
                <div className="py-6 text-center text-[11px] text-[#787b86]">
                  No {range === 'upcoming' ? 'upcoming' : range === 'past' ? 'released' : ''} events
                  match these filters.
                </div>
              ) : (
                <div className="mt-2 space-y-3">
                  {dayGroups.map((group) => (
                    <section key={group.key}>
                      <div className="sticky top-0 z-10 flex items-center gap-2 bg-[#131722] py-1">
                        <span className="text-[10px] font-semibold uppercase tracking-wide text-[#b2b5be]">
                          {group.relativeLabel ?? group.label}
                        </span>
                        {group.relativeLabel && (
                          <span className="text-[9px] text-[#787b86]">{group.label}</span>
                        )}
                        <span className="h-px flex-1 bg-[#2a2e39]" />
                      </div>
                      <div className="grid grid-cols-[66px_1fr_168px] gap-2 px-1 pb-1 text-[8px] uppercase tracking-wide text-[#787b86]">
                        <span>Time</span>
                        <span>Event</span>
                        <span className="grid grid-cols-3 gap-2 text-right">
                          <span>Actual</span>
                          <span>Forecast</span>
                          <span>Prior</span>
                        </span>
                      </div>
                      <div className="divide-y divide-[#2a2e39]/60">
                        {group.items.map((event) => (
                          <EventRow key={event.id} event={event} now={now} />
                        ))}
                      </div>
                    </section>
                  ))}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#2a2e39] px-4 py-2.5">
          <div className="flex items-center gap-2 text-[9px] text-[#787b86]">
            <span>
              {sourceLabel} ·{' '}
              {data?.economicSource === 'live'
                ? 'Forex Factory calendar'
                : 'deterministic schedule'}
              {isStock && data?.earningsSource === 'live' ? ' · Yahoo Finance earnings' : ''}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleMarkers}
              title="Toggle event markers on the chart"
              className={`flex items-center gap-1.5 rounded border px-2 py-1 text-[10px] font-medium transition-colors ${
                showMarkers
                  ? 'border-[#2962ff]/50 bg-[#2962ff]/15 text-[#2962ff]'
                  : 'border-[#2a2e39] text-[#9598a1] hover:bg-[#2a2e39]'
              }`}
            >
              {showMarkers ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
              Chart markers
            </button>
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="flex items-center gap-1.5 rounded border border-[#2a2e39] px-2 py-1 text-[10px] font-medium text-[#b2b5be] hover:bg-[#2a2e39] hover:text-white disabled:opacity-50"
            >
              <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded bg-[#2962ff] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#1e53e5]"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// One economic event row with time, impact and actual/forecast/prior figures.
function EventRow({ event, now }: { event: EconomicEvent; now: number }) {
  return (
    <div className="grid grid-cols-[66px_1fr_168px] items-center gap-2 px-1 py-1.5 hover:bg-[#1a1f2b]">
      <div>
        <div className="font-mono text-[11px] text-[#d1d4dc]">{formatEventTime(event.time)}</div>
        <div className="whitespace-nowrap text-[8px] text-[#787b86]">
          {formatCountdown(event.time, now)}
        </div>
      </div>
      <div className="min-w-0">
        <div className="flex items-center gap-1.5">
          {impactDot(event.impact)}
          <span className="truncate text-[11px] text-[#d1d4dc]">{event.title}</span>
          <span
            className="shrink-0 rounded px-1 text-[8px] font-semibold"
            style={{
              backgroundColor: `${IMPACT_COLORS[event.impact]}20`,
              color: IMPACT_COLORS[event.impact],
            }}
          >
            {event.country}
          </span>
          {event.impact === 'high' && (
            <span className="shrink-0 text-[8px] uppercase tracking-wide text-[#f23645]">High</span>
          )}
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2 text-right font-mono text-[10px]">
        <span className={event.actual ? 'font-semibold text-white' : 'text-[#787b86]'}>
          {event.actual ?? '—'}
        </span>
        <span className="text-[#b2b5be]">{event.forecast ?? '—'}</span>
        <span className="text-[#787b86]">{event.previous ?? '—'}</span>
      </div>
    </div>
  );
}

// Earnings summary showing the next call and the latest reported numbers.
function EarningsSection({
  symbol,
  next,
  latest,
  now,
  simulated,
}: {
  symbol: string;
  next: EarningsReport | null;
  latest: EarningsReport | null;
  now: number;
  simulated: boolean;
}) {
  return (
    <section className="mb-3 rounded-md border border-[#2a2e39] bg-[#181c26]">
      <div className="flex items-center justify-between border-b border-[#2a2e39] px-3 py-2">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#d1d4dc]">
          <BarChart3 className="h-3.5 w-3.5 text-[#22b8b0]" />
          {symbol} earnings
        </div>
        <div className="flex items-center gap-1.5 text-[9px] text-[#787b86]">
          <CalendarDays className="h-3 w-3" />
          {next ? (
            <>
              next call {formatEventDay(next.reportDate, EARNINGS_TIME_ZONE)} ET ·{' '}
              {formatCountdown(next.reportDate, now)}
            </>
          ) : (
            'no scheduled call'
          )}
          {simulated && (
            <span className="rounded bg-[#2a2e39] px-1.5 py-0.5 text-[8px] uppercase">Simulated</span>
          )}
        </div>
      </div>

      <div className="grid gap-3 px-3 py-2 sm:grid-cols-2">
        {next && (
          <div>
            <div className="text-[9px] font-semibold uppercase tracking-wide text-[#787b86]">
              Next earnings call · {next.quarter}
            </div>
            <div className="mt-1 flex items-center justify-between text-[10px]">
              <span className="text-[#9598a1]">Date</span>
              <span className="font-mono text-[#d1d4dc]">
                {formatEventDay(next.reportDate, EARNINGS_TIME_ZONE)}{' '}
                <span className="text-[#787b86]">ET</span>
              </span>
            </div>
            <div className="flex items-center justify-between text-[10px]">
              <span className="text-[#9598a1]">EPS estimate</span>
              <span className="font-mono text-[#d1d4dc]">
                {next.epsEstimate != null ? next.epsEstimate.toFixed(2) : '—'}
              </span>
            </div>
            <div className="flex items-center justify-between text-[10px]">
              <span className="text-[#9598a1]">Revenue estimate</span>
              <span className="font-mono text-[#d1d4dc]">
                {formatCompactMoney(next.revenueEstimate)}
              </span>
            </div>
          </div>
        )}

        {latest && (
          <div>
            <div className="text-[9px] font-semibold uppercase tracking-wide text-[#787b86]">
              Latest report · {latest.quarter}
            </div>
            <div className="mt-1 flex items-center justify-between text-[10px]">
              <span className="text-[#9598a1]">Period ended</span>
              <span className="font-mono text-[#d1d4dc]">
                {formatEventDay(latest.periodEnd ?? latest.reportDate, EARNINGS_TIME_ZONE)}{' '}
                <span className="text-[#787b86]">ET</span>
              </span>
            </div>
            <div className="flex items-center justify-between text-[10px]">
              <span className="text-[#9598a1]">EPS est / reported</span>
              <span className="font-mono text-[#d1d4dc]">
                {latest.epsEstimate != null ? latest.epsEstimate.toFixed(2) : '—'} /{' '}
                {latest.epsActual != null ? latest.epsActual.toFixed(2) : '—'}{' '}
                <span
                  className={
                    (latest.epsSurprisePercent ?? 0) >= 0 ? 'text-[#089981]' : 'text-[#f23645]'
                  }
                >
                  {formatSignedPercent(latest.epsSurprisePercent)}
                </span>
              </span>
            </div>
            <div className="flex items-center justify-between text-[10px]">
              <span className="text-[#9598a1]">Revenue est / reported</span>
              <span className="font-mono text-[#d1d4dc]">
                {formatCompactMoney(latest.revenueEstimate)} /{' '}
                {formatCompactMoney(latest.revenueActual)}{' '}
                <span
                  className={
                    (latest.revenueSurprisePercent ?? 0) >= 0
                      ? 'text-[#089981]'
                      : 'text-[#f23645]'
                  }
                >
                  {formatSignedPercent(latest.revenueSurprisePercent)}
                </span>
              </span>
            </div>
          </div>
        )}
      </div>

      <div className="border-t border-[#2a2e39] px-3 py-1.5 text-[9px] text-[#787b86]">
        Earnings calls are timestamped on the chart with a teal <span className="text-[#22b8b0]">E</span>{' '}
        flag. {IMPACT_LABELS.high}-impact economic releases are flagged in red, medium in amber.
      </div>
    </section>
  );
}
