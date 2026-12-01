import { describe, expect, it } from 'vitest';
import {
  computeBollingerBands,
  computeEMA,
  computeRSI,
  computeSMA,
  formatDuration,
  getDrawingGeometry,
  hitTestDrawing,
  type DrawingRenderOptions,
} from '@/lib/chartDrawing';
import { CandleData, Drawing } from '@/types/trading';

const sampleCandles: CandleData[] = [
  { time: 1, open: 10, high: 12, low: 9, close: 10, volume: 100 },
  { time: 2, open: 10, high: 13, low: 10, close: 12, volume: 120 },
  { time: 3, open: 12, high: 15, low: 11, close: 14, volume: 150 },
  { time: 4, open: 14, high: 17, low: 13, close: 16, volume: 180 },
  { time: 5, open: 16, high: 19, low: 15, close: 18, volume: 200 },
];

const renderOpts: DrawingRenderOptions = {
  width: 800,
  height: 400,
  logicalToX: (logical) => logical * 20,
  priceToY: (price) => 400 - price * 2,
};

describe('chartDrawing indicators', () => {
  it('computes SMA accurately', () => {
    const sma = computeSMA(sampleCandles, 3);
    expect(sma).toEqual([
      { time: 3, value: 12 },
      { time: 4, value: 14 },
      { time: 5, value: 16 },
    ]);
  });

  it('computes EMA starting from first close', () => {
    const ema = computeEMA(sampleCandles, 3);
    expect(ema).toHaveLength(3);
    expect(ema[0].time).toBe(3);
    expect(ema[0].value).toBeCloseTo(12.5, 5);
    expect(ema[2].value).toBeCloseTo(16.125, 5);
  });

  it('computes Bollinger Bands with upper > middle > lower', () => {
    const bb = computeBollingerBands(sampleCandles, 3, 2);
    expect(bb.middle).toHaveLength(3);
    expect(bb.middle[0].value).toBeCloseTo(12, 5);
    // Stddev of [10, 12, 14] is sqrt(8/3)
    const expectedDev = Math.sqrt(8 / 3) * 2;
    expect(bb.upper[0].value).toBeCloseTo(12 + expectedDev, 5);
    expect(bb.lower[0].value).toBeCloseTo(12 - expectedDev, 5);
  });

  it('computes Wilder RSI bounded between 0 and 100', () => {
    // Strictly rising series -> RSI = 100
    const rising = computeRSI(sampleCandles, 3);
    expect(rising).toHaveLength(2);
    expect(rising[0].time).toBe(4);
    expect(rising[0].value).toBe(100);
    expect(rising[1].value).toBe(100);

    // Mixed series -> RSI strictly between 0 and 100
    const mixedCandles: CandleData[] = [
      { time: 1, open: 10, high: 10, low: 10, close: 10, volume: 10 },
      { time: 2, open: 12, high: 12, low: 12, close: 12, volume: 10 },
      { time: 3, open: 11, high: 11, low: 11, close: 11, volume: 10 },
      { time: 4, open: 13, high: 13, low: 13, close: 13, volume: 10 },
      { time: 5, open: 12, high: 12, low: 12, close: 12, volume: 10 },
    ];
    const mixed = computeRSI(mixedCandles, 3);
    expect(mixed).toHaveLength(2);
    expect(mixed[0].value).toBeGreaterThan(50);
    expect(mixed[0].value).toBeLessThan(100);
  });
});

describe('chartDrawing geometry and hit-testing', () => {
  it('formats durations cleanly', () => {
    expect(formatDuration(45)).toBe('45s');
    expect(formatDuration(300)).toBe('5m');
    expect(formatDuration(5400)).toBe('1h 30m');
    expect(formatDuration(90000)).toBe('1d 1h');
  });

  it('builds trendline geometry and hit-tests near segment and anchors', () => {
    const trendline: Drawing = {
      id: 'd1',
      type: 'trendline',
      points: [
        { logical: 5, price: 50 },  // x=100, y=300
        { logical: 15, price: 100 }, // x=300, y=200
      ],
      color: '#2962ff',
      lineWidth: 2,
    };

    const geom = getDrawingGeometry(trendline, renderOpts);
    expect(geom?.anchors).toEqual([
      { x: 100, y: 300 },
      { x: 300, y: 200 },
    ]);
    expect(geom?.segments).toHaveLength(1);

    // Midpoint (200, 250) should hit
    expect(hitTestDrawing(200, 250, [trendline], renderOpts)).toBe('d1');
    // Slightly off-line within threshold
    expect(hitTestDrawing(200, 254, [trendline], renderOpts)).toBe('d1');
    // Far away should miss
    expect(hitTestDrawing(200, 100, [trendline], renderOpts)).toBeNull();
  });

  it('hit-tests horizontal lines across the viewport', () => {
    const hline: Drawing = {
      id: 'h1',
      type: 'horizontal',
      points: [{ logical: 10, price: 100 }], // y=200
      color: '#f23645',
      lineWidth: 1,
    };

    expect(hitTestDrawing(650, 200, [hline], renderOpts)).toBe('h1');
    expect(hitTestDrawing(650, 220, [hline], renderOpts)).toBeNull();
  });
});
