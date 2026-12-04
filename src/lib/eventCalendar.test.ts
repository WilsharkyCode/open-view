import { describe, expect, it } from 'vitest';
import {
  buildChartEventGroups,
  countEventsInHorizon,
  eventDayKey,
  filterEconomicEvents,
  formatCompactMoney,
  formatCountdown,
  formatEventTime,
  formatSignedPercent,
  groupByDay,
  isCompanySymbol,
  isRelevantEconomicEvent,
  latestReportedEarnings,
  maxImpact,
  nextEarningsReport,
  normalizeQuarterLabel,
  selectChartEconomicEvents,
} from '@/lib/eventCalendar';
import {
  buildSimulatedEarnings,
  buildSimulatedEconomicEvents,
  parseForexFactoryCalendar,
  parseGoogleEarnings,
  parseYahooEarnings,
} from '@/lib/marketEvents';
import { EconomicEvent, EarningsReport } from '@/types/trading';

function economic(overrides: Partial<EconomicEvent> = {}): EconomicEvent {
  return {
    id: 'e1',
    title: 'ISM Manufacturing PMI',
    country: 'USD',
    impact: 'medium',
    time: 1_800_000_000,
    forecast: '55.0',
    previous: '55.5',
    actual: null,
    ...overrides,
  };
}

describe('eventCalendar', () => {
  it('parses the Forex Factory feed into timestamped events', () => {
    const parsed = parseForexFactoryCalendar([
      {
        title: 'JOLTS Job Openings',
        country: 'USD',
        date: '2026-12-01T10:00:00-05:00',
        impact: 'Medium',
        forecast: '7.44M',
        previous: '7.52M',
        actual: '7.739M',
      },
      {
        title: 'ISM Manufacturing PMI',
        country: 'USD',
        date: '2026-12-01T10:00:00-05:00',
        impact: 'High',
        forecast: '55.0',
        previous: '55.5',
        actual: '',
      },
      { title: 'Broken entry' },
      null,
    ]);

    expect(parsed).toHaveLength(2);
    // 10:00 New York in December is 15:00 UTC, i.e. 23:00 in Manila.
    expect(formatEventTime(parsed[0].time, 'Asia/Manila')).toBe('23:00');
    expect(parsed[0].actual).toBe('7.739M');
    expect(parsed[1].impact).toBe('high');
    expect(parsed[1].actual).toBeNull();
    expect(eventDayKey(parsed[0].time, 'Asia/Manila')).toBe('2026-12-01');
  });

  it('deduplicates identical calendar rows', () => {
    const row = {
      title: 'Non-Farm Employment Change',
      country: 'USD',
      date: '2026-12-04T08:30:00-05:00',
      impact: 'High',
      forecast: '94K',
      previous: '165K',
    };
    expect(parseForexFactoryCalendar([row, { ...row }])).toHaveLength(1);
  });

  it('scopes calendar entries per asset class', () => {
    const usdLow = economic({ country: 'USD', impact: 'low' });
    const eurMedium = economic({ country: 'EUR', impact: 'medium' });
    const eurHigh = economic({ country: 'EUR', impact: 'high' });

    expect(isRelevantEconomicEvent(usdLow, 'stock')).toBe(true);
    expect(isRelevantEconomicEvent(eurHigh, 'stock')).toBe(false);
    expect(isRelevantEconomicEvent(eurMedium, 'crypto')).toBe(false);
    expect(isRelevantEconomicEvent(eurHigh, 'crypto')).toBe(true);
    expect(isRelevantEconomicEvent(usdLow, 'crypto')).toBe(false);
  });

  it('filters by window, impact and keeps chronological order', () => {
    const events = [
      economic({ id: 'late', time: 300 }),
      economic({ id: 'early', time: 100 }),
      economic({ id: 'low', time: 200, impact: 'low' }),
    ];
    expect(filterEconomicEvents(events, { from: 100, to: 300, minImpact: 'medium' }).map((e) => e.id)).toEqual([
      'early',
      'late',
    ]);
  });

  it('selects only medium+ chart markers for stocks', () => {
    const events = [
      economic({ id: 'low', impact: 'low' }),
      economic({ id: 'high', impact: 'high' }),
      economic({ id: 'eur', country: 'EUR', impact: 'high' }),
    ];
    expect(selectChartEconomicEvents(events, 'stock').map((e) => e.id)).toEqual(['high']);
  });

  it('groups events by calendar day and labels relative days', () => {
    const now = Date.UTC(2026, 11, 1, 15, 0) / 1000; // 2026-12-01 15:00 UTC
    const groups = groupByDay(
      [
        economic({ id: 'a', time: now - 60 * 60 }),
        economic({ id: 'b', time: now + 2 * 86_400 }),
        economic({ id: 'c', time: now + 2 * 86_400 + 3_600 }),
      ],
      now,
      'UTC'
    );

    expect(groups.map((group) => group.key)).toEqual(['2026-12-01', '2026-12-03']);
    expect(groups[0].relativeLabel).toBe('Today');
    expect(groups[1].items).toHaveLength(2);
  });

  it('formats countdowns in both directions', () => {
    expect(formatCountdown(1_000 + 30, 1_000)).toBe('now');
    expect(formatCountdown(1_000 + 2 * 3_600 + 20 * 60, 1_000)).toBe('in 2h 20m');
    expect(formatCountdown(1_000 - 3 * 86_400, 1_000)).toBe('3d ago');
  });

  it('formats money and surprise values compactly', () => {
    expect(formatCompactMoney(115_840_000_000)).toBe('115.84B');
    expect(formatCompactMoney(null)).toBe('—');
    expect(formatSignedPercent(7.6300001)).toBe('+7.63%');
    expect(formatSignedPercent(-2)).toBe('-2.00%');
  });

  it('normalizes quarter labels from provider formats', () => {
    expect(normalizeQuarterLabel('3Q2026')).toBe('Q3 2026');
    expect(normalizeQuarterLabel('Q4 2026')).toBe('Q4 2026');
    expect(normalizeQuarterLabel('')).toBe('—');
  });

  it('knows which tickers report earnings', () => {
    expect(isCompanySymbol('NVDA')).toBe(true);
    expect(isCompanySymbol('SP500')).toBe(false);
    expect(isCompanySymbol('SPY')).toBe(false);
    expect(isCompanySymbol('BTCUSDT')).toBe(false);
    expect(isCompanySymbol('XAUUSD')).toBe(false);
  });

  it('computes the highest impact in a group', () => {
    expect(maxImpact([economic({ impact: 'low' }), economic({ impact: 'high' })])).toBe('high');
    expect(maxImpact([])).toBeNull();
  });

  it('groups a shared release time into one chart flag', () => {
    const t = 1_800_000_000;
    const groups = buildChartEventGroups(
      [
        economic({ id: 'jolts', title: 'JOLTS Job Openings', time: t }),
        economic({ id: 'ism', title: 'ISM Manufacturing PMI', time: t, impact: 'high' }),
        economic({ id: 'later', time: t + 3_600 }),
      ],
      [
        {
          id: 'nvda',
          symbol: 'NVDA',
          quarter: 'Q3 2026',
          reportDate: t + 7_200,
          periodEnd: null,
          epsEstimate: 1.2,
          epsActual: null,
          epsSurprisePercent: null,
          revenueEstimate: null,
          revenueActual: null,
          revenueSurprisePercent: null,
          upcoming: true,
        },
      ]
    );

    expect(groups).toHaveLength(3);
    expect(groups[0].economic).toHaveLength(2);
    expect(groups[0].impact).toBe('high');
    expect(groups[2].kind).toBe('earnings');
    expect(groups[2].earnings?.quarter).toBe('Q3 2026');
  });

  it('counts events inside a horizon', () => {
    const now = 1_000;
    const events = [economic({ time: now - 10 }), economic({ time: now + 100 }), economic({ time: now + 900 })];
    expect(countEventsInHorizon(events, now, 500)).toBe(1);
  });
});

describe('marketEvents', () => {
  const now = Date.UTC(2026, 11, 1, 15, 37) / 1000; // Tue 2026-12-01 15:37 UTC

  it('builds a deterministic simulated calendar window', () => {
    const first = buildSimulatedEconomicEvents(now);
    const second = buildSimulatedEconomicEvents(now);

    expect(first.length).toBeGreaterThan(8);
    expect(first.map((event) => event.id)).toEqual(second.map((event) => event.id));
    for (const event of first) {
      expect(event.time).toBeGreaterThanOrEqual(now - 7 * 86_400);
      expect(event.time).toBeLessThanOrEqual(now + 21 * 86_400);
      expect(event.actual === null).toBe(event.time > now);
    }
    const times = first.map((event) => event.time);
    expect([...times].sort((a, b) => a - b)).toEqual(times);
    // The simulated schedule must include US data points.
    expect(first.some((event) => event.country === 'USD' && event.impact === 'high')).toBe(true);
  });

  it('builds plausible simulated earnings with an upcoming call', () => {
    const reports = buildSimulatedEarnings('NVDA', now);
    expect(reports.length).toBeGreaterThan(0);
    expect(reports.map((report) => report.reportDate)).toEqual(
      [...reports].map((report) => report.reportDate).sort((a, b) => a - b)
    );
    const next = nextEarningsReport(reports, now);
    expect(next).not.toBeNull();
    expect(next!.upcoming).toBe(true);
    expect(next!.reportDate).toBeGreaterThan(now);
    const latest = latestReportedEarnings(reports, now);
    expect(latest).not.toBeNull();
    expect(latest!.epsActual).not.toBeNull();
    expect(latest!.revenueActual).not.toBeNull();
    expect(buildSimulatedEarnings('NVDA', now)[0].epsEstimate).toBe(reports[0].epsEstimate);
  });

  it('parses Yahoo quoteSummary earnings into reports', () => {
    const payload = {
      quoteSummary: {
        result: [
          {
            calendarEvents: { earnings: { earningsDate: [{ raw: 1_798_000_000 }] } },
            earningsHistory: {
              history: [
                {
                  quarter: { raw: 1_790_000_000, fmt: '3Q2026' },
                  epsEstimate: { raw: 2.49 },
                  epsActual: { raw: 2.68 },
                  surprisePercent: { raw: 0.0763 },
                },
              ],
            },
            earnings: {
              financialsChart: {
                quarterly: [
                  { date: '3Q2026', revenue: { raw: 115_840_000_000 } },
                  { date: '2Q2026', revenue: { raw: 109_000_000_000 } },
                ],
              },
            },
            earningsTrend: {
              trend: [
                {
                  period: '0q',
                  endDate: '2026-12-31',
                  earningsEstimate: { avg: { raw: 3.1 } },
                  revenueEstimate: { avg: { raw: 120_000_000_000 } },
                },
              ],
            },
          },
        ],
      },
    };

    const reports = parseYahooEarnings('NVDA', payload, now);
    expect(reports.length).toBe(2);
    const reported = reports.find((report) => !report.upcoming);
    expect(reported?.quarter).toBe('Q3 2026');
    expect(reported?.epsActual).toBe(2.68);
    expect(reported?.revenueActual).toBe(115_840_000_000);
    const upcoming = reports.find((report) => report.upcoming);
    expect(upcoming?.quarter).toBe('Q4 2026');
    expect(upcoming?.epsEstimate).toBe(3.1);
    expect(upcoming?.revenueEstimate).toBe(120_000_000_000);
  });

  it('prefers earningsChart data with real report dates and surprises', () => {
    const payload = {
      quoteSummary: {
        result: [
          {
            calendarEvents: { earnings: { earningsDate: [{ raw: 1_798_000_000 }] } },
            earnings: {
              earningsChart: {
                quarterly: [
                  {
                    date: '3Q2026',
                    calendarQuarter: '3Q2026',
                    actual: { raw: 2.68 },
                    estimate: { raw: 2.47 },
                    surprisePct: '8.36',
                    periodEndDate: { raw: 1_790_000_000 },
                    reportedDate: { raw: 1_793_000_000 },
                  },
                ],
              },
              financialsChart: {
                quarterly: [{ date: '3Q2026', revenue: { raw: 115_840_000_000 } }],
              },
            },
          },
        ],
      },
    };

    const reports = parseYahooEarnings('NVDA', payload, now);
    const reported = reports.find((report) => !report.upcoming);
    expect(reported?.quarter).toBe('Q3 2026');
    expect(reported?.reportDate).toBe(1_793_000_000);
    expect(reported?.periodEnd).toBe(1_790_000_000);
    expect(reported?.epsActual).toBe(2.68);
    expect(reported?.epsEstimate).toBe(2.47);
    expect(reported?.epsSurprisePercent).toBe(8.36);
    expect(reported?.revenueActual).toBe(115_840_000_000);
  });

  it('parses Google Finance revenue estimate and surprise from the report card', () => {
    const html = `
      <div>Last report Nov 18, 2026 Fiscal period Q3 2027</div>
      <div class="h1iDC">$2.68 / $2.47 +8.36% beat</div>
      <div class="BlP9gf"><div class="ySQujc">Revenue / Est. (USD)</div>
      <div class="h1iDC">115.84B / 108.71B +6.56% beat</div></div>
    `;
    const result = parseGoogleEarnings(html, now);
    expect(result?.epsActual).toBe(2.68);
    expect(result?.epsEstimate).toBe(2.47);
    expect(result?.epsSurprisePercent).toBe(8.36);
    expect(result?.revenueActual).toBe(115_840_000_000);
    expect(result?.revenueEstimate).toBe(108_710_000_000);
    expect(result?.revenueSurprisePercent).toBe(6.56);
    expect(parseGoogleEarnings('<div>no report card</div>', now)).toBeNull();
  });

  it('ignores empty Yahoo payloads', () => {
    expect(parseYahooEarnings('NVDA', {}, now)).toEqual([]);
  });

  it('keeps earnings typing compatible with chart groups', () => {
    const reports: EarningsReport[] = buildSimulatedEarnings('AAPL', now);
    const groups = buildChartEventGroups([], reports.filter((report) => report.upcoming));
    expect(groups).toHaveLength(1);
  });
});
