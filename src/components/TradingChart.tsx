'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AreaSeries,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  IChartApi,
  IPriceLine,
  ISeriesApi,
  LineSeries,
  LineStyle,
  Logical,
  SeriesType,
  UTCTimestamp,
  createChart,
} from 'lightweight-charts';
import {
  CandleData,
  ChartPoint,
  ChartStyle,
  Drawing,
  DrawingType,
  DrawingTool,
  EconomicEvent,
  EarningsReport,
  ExtendedPoint,
  PaperPosition,
  PriceAlert,
  RulerMeasurement,
  Timeframe,
} from '@/types/trading';
import {
  computeBollingerBands,
  computeEMA,
  computeRSI,
  computeSMA,
  drawAnchorHandle,
  getDrawingGeometry,
  hitTestDrawing,
  renderDrawing,
  renderRuler,
} from '@/lib/chartDrawing';
import {
  getDraftHint,
  getDrawingToolMeta,
  getRequiredPoints,
  isDrawingType,
} from '@/lib/drawingTools';
import { formatPrice } from '@/lib/symbols';
import { ThemeMode } from '@/lib/settings';
import ChartEventsLayer from '@/components/ChartEventsLayer';

// Resolve the active theme to the colors used by the chart grid, candles and crosshair.
function getChartPalette(theme: ThemeMode) {
  if (theme === 'cyberdeck') {
    return {
      background: '#05070a',
      text: '#8ed6e6',
      gridVert: 'rgba(242, 54, 69, 0.3)',
      gridHorz: 'rgba(242, 54, 69, 0.3)',
      crosshair: '#ff3b46',
      label: '#180c11',
      border: 'rgba(255, 47, 58, 0.45)',
      up: '#089981',
      down: '#f23645',
      volumeUp: 'rgba(8, 153, 129, 0.35)',
      volumeDown: 'rgba(242, 54, 69, 0.35)',
    };
  }
  if (theme === 'light') {
    return {
      background: '#ffffff',
      text: '#374151',
      gridVert: 'rgba(242, 54, 69, 0.2)',
      gridHorz: 'rgba(242, 54, 69, 0.2)',
      crosshair: '#9ca3af',
      label: '#e5e7eb',
      border: '#e5e7eb',
      up: '#089981',
      down: '#f23645',
      volumeUp: 'rgba(8, 153, 129, 0.35)',
      volumeDown: 'rgba(242, 54, 69, 0.35)',
    };
  }
  return {
    background: '#131722',
    text: '#b2b5be',
    gridVert: 'rgba(242, 54, 69, 0.22)',
    gridHorz: 'rgba(242, 54, 69, 0.22)',
    crosshair: '#758696',
    label: '#2a2e39',
    border: '#2a2e39',
    up: '#089981',
    down: '#f23645',
    volumeUp: 'rgba(8, 153, 129, 0.35)',
    volumeDown: 'rgba(242, 54, 69, 0.35)',
  };
}

/** Split a session's points into contiguous runs. A gap larger than two hours
 *  means a new trading day, so each run gets its own line series and the line
 *  never connects across the overnight break. */
function splitExtendedSegments(points: ExtendedPoint[]): ExtendedPoint[][] {
  const sorted = [...points].sort((a, b) => a.time - b.time);
  const segments: ExtendedPoint[][] = [];
  let current: ExtendedPoint[] = [];

  for (const point of sorted) {
    const previous = current[current.length - 1];
    if (previous && point.time - previous.time > 2 * 60 * 60) {
      segments.push(current);
      current = [];
    }
    current.push(point);
  }
  if (current.length > 0) segments.push(current);
  return segments;
}

/** Drag session for re-adjusting an existing drawing with the cursor tool. */
type DrawingDragSession =
  | { kind: 'anchor'; drawingId: string; index: number }
  | { kind: 'body'; drawingId: string; origin: ChartPoint; points: ChartPoint[] };

interface TradingChartProps {
  symbol: string;
  timeframe: Timeframe;
  candles: CandleData[];
  liveCandle: CandleData | null;
  extendedLine: ExtendedPoint[];
  loadingHistory: boolean;
  hasMoreHistory: boolean;
  onLoadMoreHistory: () => void;
  theme: ThemeMode;
  fontStack: string;
  chartStyle: ChartStyle;
  activeTool: DrawingTool;
  drawColor: string;
  showVolume: boolean;
  showSMA20: boolean;
  showEMA50: boolean;
  showBB: boolean;
  showRSI: boolean;
  preMarketPrice: number | null;
  postMarketPrice: number | null;
  marketState: string | null;
  drawings: Drawing[];
  selectedDrawingId: string | null;
  onSelectDrawing: (id: string | null) => void;
  onAddDrawing: (drawing: Drawing) => void;
  onUpdateDrawing: (drawing: Drawing) => void;
  onToolComplete: () => void;
  onSelectionPosition: (pos: { x: number; y: number } | null) => void;
  magnetEnabled: boolean;
  drawingsVisible: boolean;
  alerts?: PriceAlert[];
  positions?: PaperPosition[];
  /** Timestamped macro releases drawn as chart markers. */
  economicEvents?: EconomicEvent[];
  /** Reported/upcoming earnings markers (stocks only). */
  earningsEvents?: EarningsReport[];
  onOpenCalendar?: () => void;
  onCreateAlert?: (price: number) => void;
  onQuickOrder?: (side: 'long' | 'short', price: number) => void;
}

/** Main chart shell: connects lightweight-charts to a canvas drawing overlay,
 *  live ticks, history paging, and chart interaction handlers. */
export default function TradingChart({
  symbol,
  timeframe,
  candles,
  liveCandle,
  extendedLine,
  loadingHistory,
  hasMoreHistory,
  onLoadMoreHistory,
  theme,
  fontStack,
  chartStyle,
  activeTool,
  drawColor,
  showVolume,
  showSMA20,
  showEMA50,
  showBB,
  showRSI,
  preMarketPrice,
  postMarketPrice,
  marketState,
  drawings,
  selectedDrawingId,
  onSelectDrawing,
  onAddDrawing,
  onUpdateDrawing,
  onToolComplete,
  onSelectionPosition,
  magnetEnabled,
  drawingsVisible,
  alerts = [],
  positions = [],
  economicEvents = [],
  earningsEvents = [],
  onOpenCalendar,
  onCreateAlert,
  onQuickOrder,
}: TradingChartProps) {
  // DOM refs for the chart and overlay; chartApi state enables the event layer.
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const chartContainerRef = useRef<HTMLDivElement | null>(null);
  const overlayWrapRef = useRef<HTMLDivElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [chartApi, setChartApi] = useState<IChartApi | null>(null);

  // Series handles kept in refs so redraw callbacks never read stale values.
  const chartRef = useRef<IChartApi | null>(null);
  const mainSeriesRef = useRef<ISeriesApi<SeriesType> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const smaSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const emaSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const bbUpperRef = useRef<ISeriesApi<'Line'> | null>(null);
  const bbMiddleRef = useRef<ISeriesApi<'Line'> | null>(null);
  const bbLowerRef = useRef<ISeriesApi<'Line'> | null>(null);
  const rsiSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  // Band interior is filled on the overlay canvas since lightweight-charts has
  // no "fill between two series" type.
  const bbFillRef = useRef<{
    upper: { time: number; value: number }[];
    lower: { time: number; value: number }[];
  } | null>(null);
  const extendedSeriesRefs = useRef<ISeriesApi<'Line'>[]>([]);
  const dynamicPriceLinesRef = useRef<IPriceLine[]>([]);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    price: number;
  } | null>(null);

  // Latest history-paging props, read from the visible-range callback
  const historyCallbackRef = useRef(onLoadMoreHistory);
  const historyFlagsRef = useRef({ loading: loadingHistory, hasMore: hasMoreHistory });
  const lastDataRef = useRef<{ firstTime: number; length: number; symbol: string; timeframe: Timeframe } | null>(null);

  useEffect(() => {
    historyCallbackRef.current = onLoadMoreHistory;
  }, [onLoadMoreHistory]);

  useEffect(() => {
    historyFlagsRef.current = { loading: loadingHistory, hasMore: hasMoreHistory };
  }, [loadingHistory, hasMoreHistory]);

  // Latest appearance values used by the chart callbacks
  const paletteRef = useRef(getChartPalette(theme));
  useEffect(() => {
    paletteRef.current = getChartPalette(theme);
  }, [theme]);

  // Interaction state stored in refs for 60fps canvas rendering + state for UI hints
  const draftRef = useRef<{
    tool: DrawingTool;
    symbol: string;
    timeframe: Timeframe;
    points: ChartPoint[];
  } | null>(null);
  const hoverPointRef = useRef<ChartPoint | null>(null);
  const freehandRef = useRef<{
    tool: DrawingTool;
    points: ChartPoint[];
  } | null>(null);
  const pinnedRulerRef = useRef<RulerMeasurement | null>(null);
  const mouseDownPosRef = useRef<{ x: number; y: number } | null>(null);
  const lastFitDataRef = useRef<CandleData[] | null>(null);
  const dragSessionRef = useRef<DrawingDragSession | null>(null);
  const rsiByTimeRef = useRef<Map<number, number>>(new Map());
  const [hoveredRsi, setHoveredRsi] = useState<number | null>(null);
  const [latestRsi, setLatestRsi] = useState<number | null>(null);
  const [rsiOverlay, setRsiOverlay] = useState<{ top: number; y70: number; y30: number } | null>(null);

  const [draft, setDraft] = useState<{
    tool: DrawingTool;
    symbol: string;
    timeframe: Timeframe;
    points: ChartPoint[];
  } | null>(null);
  const [hoveredBar, setHoveredBar] = useState<CandleData | null>(null);

  const isDraftInScope =
    draft !== null &&
    draft.tool === activeTool &&
    draft.symbol === symbol &&
    draft.timeframe === timeframe;
  const draftCount = isDraftInScope ? draft.points.length : 0;

  // Latest state refs so canvas redraw callback never sees stale closures
  const stateRef = useRef({
    drawings,
    selectedDrawingId,
    activeTool,
    drawColor,
    candles,
    timeframe,
    symbol,
    magnetEnabled,
    drawingsVisible,
  });
  useEffect(() => {
    stateRef.current = {
      drawings,
      selectedDrawingId,
      activeTool,
      drawColor,
      candles,
      timeframe,
      symbol,
      magnetEnabled,
      drawingsVisible,
    };
  }, [drawings, selectedDrawingId, activeTool, drawColor, candles, timeframe, symbol, magnetEnabled, drawingsVisible]);

  // Repaint the drawing overlay in device pixels; live values come from refs.
  const redrawOverlay = useCallback(() => {
    const canvas = overlayCanvasRef.current;
    const chart = chartRef.current;
    const series = mainSeriesRef.current;
    if (!canvas || !chart || !series) return;

    // Keep the drawing surface aligned to the pane so both axes stay draggable
    const overlay = overlayWrapRef.current;
    if (overlay) {
      const priceAxisWidth = Math.max(0, Math.round(chart.priceScale('right').width()));
      const timeAxisHeight = Math.max(0, Math.round(chart.timeScale().height()));
      const right = `${priceAxisWidth}px`;
      const bottom = `${timeAxisHeight}px`;
      if (overlay.style.right !== right) overlay.style.right = right;
      if (overlay.style.bottom !== bottom) overlay.style.bottom = bottom;
    }

    const dpr = window.devicePixelRatio || 1;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width === 0 || height === 0) return;

    if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const timeScale = chart.timeScale();
    const logicalToX = (logical: number) => timeScale.logicalToCoordinate(logical as Logical);
    const priceToY = (price: number) => series.priceToCoordinate(price);

    // Bollinger band fill: a translucent polygon between the two bands.
    const bands = bbFillRef.current;
    if (bands && bands.upper.length > 1) {
      ctx.save();
      ctx.beginPath();
      let started = false;
      const addPoint = (point: { time: number; value: number }) => {
        const x = timeScale.timeToCoordinate(point.time as UTCTimestamp);
        const y = priceToY(point.value);
        if (x === null || y === null || !Number.isFinite(x) || !Number.isFinite(y)) return;
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
      };
      for (const point of bands.upper) addPoint(point);
      for (let i = bands.lower.length - 1; i >= 0; i--) addPoint(bands.lower[i]);
      ctx.closePath();
      ctx.fillStyle = 'rgba(41, 82, 110, 0.35)';
      ctx.fill();
      ctx.restore();
    }

    const {
      drawings: currentDrawings,
      selectedDrawingId: selId,
      activeTool: tool,
      drawColor: color,
      candles: currentCandles,
      timeframe: tf,
      symbol: currentSymbol,
    } = stateRef.current;

    const renderOpts = (extra: { selected?: boolean; preview?: boolean } = {}) => ({
      width,
      height,
      logicalToX,
      priceToY,
      candles: currentCandles,
      timeframe: tf,
      ...extra,
    });

    for (const d of currentDrawings) {
      if (d.hidden || !stateRef.current.drawingsVisible) continue;
      renderDrawing(ctx, d, renderOpts({ selected: d.id === selId }));
    }

    // Freehand stroke preview
    const stroke = freehandRef.current;
    if (stroke && stroke.points.length > 1) {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.globalAlpha = stroke.tool === 'highlighter' ? 0.35 : 1;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      stroke.points.forEach((point, index) => {
        const x = logicalToX(point.logical);
        const y = priceToY(point.price);
        if (x === null || y === null) return;
        if (index === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
      ctx.restore();
    }

    // Live preview while a multi-point drawing is being placed
    const draftState = draftRef.current;
    const draft =
      draftState &&
      draftState.tool === tool &&
      draftState.symbol === currentSymbol &&
      draftState.timeframe === tf
        ? draftState.points
        : [];
    const hover = hoverPointRef.current;

    if (draft.length > 0 && isDrawingType(tool)) {
      const required = getRequiredPoints(tool);
      const points = hover ? [...draft, hover].slice(0, required) : draft;

      if (points.length >= required && points.length >= 2) {
        renderDrawing(
          ctx,
          { id: '__preview__', type: tool, points, color, lineWidth: 2 },
          renderOpts({ preview: true })
        );
      } else if (points.length === 2) {
        // Rubber band while the remaining anchors are still being placed
        renderDrawing(
          ctx,
          { id: '__preview__', type: 'trendline', points, color, lineWidth: 2 },
          renderOpts({ preview: true })
        );
      }

      for (const point of draft) {
        const px = logicalToX(point.logical);
        const py = priceToY(point.price);
        if (px !== null && py !== null && Number.isFinite(px) && Number.isFinite(py)) {
          drawAnchorHandle(ctx, px, py, color);
        }
      }
    }

    if (tool === 'ruler') {
      const anchor = draft[0];
      if (anchor && hover) {
        renderRuler(
          ctx,
          { p1: anchor, p2: hover },
          width,
          height,
          logicalToX,
          priceToY,
          currentCandles,
          tf
        );
      } else if (pinnedRulerRef.current) {
        renderRuler(
          ctx,
          pinnedRulerRef.current,
          width,
          height,
          logicalToX,
          priceToY,
          currentCandles,
          tf
        );
      }
    }
  }, []);

  // The RSI readout lives in an HTML overlay, so it must follow the RSI pane
  // whenever the chart is resized or the pane divider is dragged.
  const updateRsiOverlay = useCallback(() => {
    const wrapEl = wrapperRef.current;
    const chart = chartRef.current;
    const series = rsiSeriesRef.current;
    if (!wrapEl || !chart || !series) return;

    const paneEl = chart.panes()[1]?.getHTMLElement();
    const y70 = series.priceToCoordinate(70);
    const y30 = series.priceToCoordinate(30);
    if (!paneEl || y70 === null || y30 === null) return;

    const wrapRect = wrapEl.getBoundingClientRect();
    const paneRect = paneEl.getBoundingClientRect();
    const top = paneRect.top - wrapRect.top;
    setRsiOverlay((prev) =>
      prev && prev.top === top && prev.y70 === y70 && prev.y30 === y30
        ? prev
        : { top, y70, y30 }
    );
  }, []);

  // Reset draft anchor & pinned ruler when switching tools
  const prevScopeRef = useRef({ symbol, timeframe });

  // Abandon any half-finished shape when the drawing scope changes
  useEffect(() => {
    const scopeChanged =
      prevScopeRef.current.symbol !== symbol || prevScopeRef.current.timeframe !== timeframe;
    prevScopeRef.current = { symbol, timeframe };

    draftRef.current = null;
    hoverPointRef.current = null;
    if (scopeChanged || (activeTool !== 'ruler' && activeTool !== 'cursor')) {
      pinnedRulerRef.current = null;
    }
    setDraft(null);
    redrawOverlay();
  }, [activeTool, symbol, timeframe, redrawOverlay]);

  // Initialize lightweight-charts instance once
  useEffect(() => {
    const container = chartContainerRef.current;
    if (!container) return;

    const palette = paletteRef.current;

    const chart = createChart(container, {
      layout: {
        background: { type: ColorType.Solid, color: palette.background },
        textColor: palette.text,
        fontFamily: fontStack,
        attributionLogo: false,
      },
      grid: {
        vertLines: { color: palette.gridVert },
        horzLines: { color: palette.gridHorz },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: palette.crosshair,
          width: 1,
          style: 2,
          labelBackgroundColor: palette.label,
        },
        horzLine: {
          color: palette.crosshair,
          width: 1,
          style: 2,
          labelBackgroundColor: palette.label,
        },
      },
      rightPriceScale: {
        borderColor: palette.border,
        scaleMargins: { top: 0.1, bottom: 0.22 },
      },
      timeScale: {
        borderColor: palette.border,
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 10,
      },
      handleScroll: {
        mouseWheel: true,
        pressedMouseMove: true,
        horzTouchDrag: true,
        vertTouchDrag: true,
      },
      handleScale: {
        axisPressedMouseMove: { time: true, price: true },
        axisDoubleClickReset: { time: true, price: true },
        mouseWheel: true,
        pinch: true,
      },
    });

    chartRef.current = chart;
    // A fresh chart instance needs its data laid out again.
    lastFitDataRef.current = null;
    const chartReadyFrame = requestAnimationFrame(() => setChartApi(chart));

    let redrawFrame = 0;
    // Coalesce redraw requests into at most one animation frame per tick.
    const scheduleOverlayRedraw = () => {
      if (redrawFrame) return;
      redrawFrame = requestAnimationFrame(() => {
        redrawFrame = 0;
        redrawOverlay();
        updateRsiOverlay();
      });
    };

    // Page in older history when the view nears the start of loaded data.
    const handleVisibleRange = () => {
      scheduleOverlayRedraw();
      const range = chart.timeScale().getVisibleLogicalRange();
      const flags = historyFlagsRef.current;
      if (range && range.from <= 3 && flags.hasMore && !flags.loading) {
        historyCallbackRef.current();
      }
    };
    chart.timeScale().subscribeVisibleLogicalRangeChange(handleVisibleRange);

    // Track the hovered bar and its RSI value for the legend readouts.
    chart.subscribeCrosshairMove((param) => {
      // The overlay (drawings + band fill) has to follow price-scale changes
      // too; lightweight-charts has no event for vertical axis stretching.
      scheduleOverlayRedraw();
      const currentCandles = stateRef.current.candles;
      if (!param.time || currentCandles.length === 0) {
        setHoveredBar(null);
        setHoveredRsi(null);
        return;
      }
      const t = Number(param.time);
      const found = currentCandles.find((c) => c.time === t);
      setHoveredBar(found ?? null);
      setHoveredRsi(rsiByTimeRef.current.get(t) ?? null);
    });

    // Resize the chart with its container and repaint the overlay.
    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) {
          chart.applyOptions({ width, height });
          scheduleOverlayRedraw();
        }
      }
    });
    resizeObserver.observe(container);

    // While a price axis is being dragged the chart does not emit a range or
    // crosshair event, so keep the overlay in sync with pointer movement.
    document.addEventListener('mousemove', scheduleOverlayRedraw);

    return () => {
      resizeObserver.disconnect();
      document.removeEventListener('mousemove', scheduleOverlayRedraw);
      if (redrawFrame) cancelAnimationFrame(redrawFrame);
      cancelAnimationFrame(chartReadyFrame);
      chart.timeScale().unsubscribeVisibleLogicalRangeChange(handleVisibleRange);
      chart.remove();
      chartRef.current = null;
      setChartApi(null);
      mainSeriesRef.current = null;
      volumeSeriesRef.current = null;
      smaSeriesRef.current = null;
      emaSeriesRef.current = null;
      bbUpperRef.current = null;
      bbMiddleRef.current = null;
      bbLowerRef.current = null;
      rsiSeriesRef.current = null;
      for (const series of extendedSeriesRefs.current) chart.removeSeries(series);
      extendedSeriesRefs.current = [];
    };
  }, [redrawOverlay, updateRsiOverlay, theme, fontStack]);

  // Sync series & data whenever candles, style, or indicators change
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

    // Remember the view and detect prepended history before rebuilding series.
    const rangeBefore = chart.timeScale().getVisibleLogicalRange();
    const previousData = lastDataRef.current;
    const prepended =
      previousData &&
      previousData.symbol === symbol &&
      previousData.timeframe === timeframe &&
      candles.length > previousData.length &&
      (candles[0]?.time ?? 0) < previousData.firstTime
        ? candles.length - previousData.length
        : 0;

    // Remove previous series safely
    if (mainSeriesRef.current) {
      chart.removeSeries(mainSeriesRef.current);
      mainSeriesRef.current = null;
    }
    if (volumeSeriesRef.current) {
      chart.removeSeries(volumeSeriesRef.current);
      volumeSeriesRef.current = null;
    }
    if (smaSeriesRef.current) {
      chart.removeSeries(smaSeriesRef.current);
      smaSeriesRef.current = null;
    }
    if (emaSeriesRef.current) {
      chart.removeSeries(emaSeriesRef.current);
      emaSeriesRef.current = null;
    }
    if (bbUpperRef.current) {
      chart.removeSeries(bbUpperRef.current);
      bbUpperRef.current = null;
    }
    if (bbMiddleRef.current) {
      chart.removeSeries(bbMiddleRef.current);
      bbMiddleRef.current = null;
    }
    if (bbLowerRef.current) {
      chart.removeSeries(bbLowerRef.current);
      bbLowerRef.current = null;
    }
    if (rsiSeriesRef.current) {
      chart.removeSeries(rsiSeriesRef.current);
      rsiSeriesRef.current = null;
    }
    for (const series of extendedSeriesRefs.current) chart.removeSeries(series);
    extendedSeriesRefs.current = [];

    // Main price series
    if (chartStyle === 'candles' || chartStyle === 'hollow') {
      const isHollow = chartStyle === 'hollow';
      const colors = paletteRef.current;
      const series = chart.addSeries(CandlestickSeries, {
        upColor: isHollow ? 'transparent' : colors.up,
        downColor: colors.down,
        borderUpColor: colors.up,
        borderDownColor: colors.down,
        wickUpColor: colors.up,
        wickDownColor: colors.down,
      });
      series.setData(
        candles.map((c) => ({
          time: c.time as UTCTimestamp,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
        }))
      );
      mainSeriesRef.current = series;
    } else if (chartStyle === 'line') {
      const series = chart.addSeries(LineSeries, {
        color: '#2962ff',
        lineWidth: 2,
      });
      series.setData(
        candles.map((c) => ({
          time: c.time as UTCTimestamp,
          value: c.close,
        }))
      );
      mainSeriesRef.current = series;
    } else {
      const series = chart.addSeries(AreaSeries, {
        lineColor: '#2962ff',
        topColor: 'rgba(41, 98, 255, 0.35)',
        bottomColor: 'rgba(41, 98, 255, 0.02)',
        lineWidth: 2,
      });
      series.setData(
        candles.map((c) => ({
          time: c.time as UTCTimestamp,
          value: c.close,
        }))
      );
      mainSeriesRef.current = series;
    }

    // TradingView-style extended-hours level: a dashed horizontal line with an
    // axis label ("Pre 358.22" / "Post 96.40") at the latest off-hours print.
    const extendedLevel =
      marketState === 'pre-market' && preMarketPrice != null
        ? { price: preMarketPrice, title: 'Pre', color: '#f59e0b' }
        : marketState === 'after-hours' && postMarketPrice != null
          ? { price: postMarketPrice, title: 'Post', color: '#a855f7' }
          : null;
    if (extendedLevel && mainSeriesRef.current) {
      mainSeriesRef.current.createPriceLine({
        price: extendedLevel.price,
        color: extendedLevel.color,
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: extendedLevel.title,
      });
    }

    // Volume histogram
    if (showVolume && candles.length > 0) {
      const volSeries = chart.addSeries(HistogramSeries, {
        priceFormat: { type: 'volume' },
        priceScaleId: 'volume',
      });
      chart.priceScale('volume').applyOptions({
        scaleMargins: { top: 0.82, bottom: 0 },
      });
      const volumeColors = paletteRef.current;
      volSeries.setData(
        candles.map((c) => ({
          time: c.time as UTCTimestamp,
          value: c.volume,
          color: c.close >= c.open ? volumeColors.volumeUp : volumeColors.volumeDown,
        }))
      );
      volumeSeriesRef.current = volSeries;
    }

    // SMA 20
    if (showSMA20 && candles.length >= 20) {
      const smaSeries = chart.addSeries(LineSeries, {
        color: '#f59e0b',
        lineWidth: 1,
        priceLineVisible: false,
        lastValueVisible: false,
      });
      smaSeries.setData(
        computeSMA(candles, 20).map((p) => ({
          time: p.time as UTCTimestamp,
          value: p.value,
        }))
      );
      smaSeriesRef.current = smaSeries;
    }

    // EMA 50
    if (showEMA50 && candles.length >= 50) {
      const emaSeries = chart.addSeries(LineSeries, {
        color: '#a855f7',
        lineWidth: 1,
        priceLineVisible: false,
        lastValueVisible: false,
      });
      emaSeries.setData(
        computeEMA(candles, 50).map((p) => ({
          time: p.time as UTCTimestamp,
          value: p.value,
        }))
      );
      emaSeriesRef.current = emaSeries;
    }

    // Bollinger Bands (20, 2)
    if (showBB && candles.length >= 20) {
      const bands = computeBollingerBands(candles, 20, 2);
      // Add one Bollinger line series without a price line or last-value label.
      const addBand = (
        data: { time: number; value: number }[],
        color: string,
        lineWidth: 1 | 2
      ) => {
        const series = chart.addSeries(LineSeries, {
          color,
          lineWidth,
          priceLineVisible: false,
          lastValueVisible: false,
        });
        series.setData(
          data.map((p) => ({ time: p.time as UTCTimestamp, value: p.value }))
        );
        return series;
      };
      bbUpperRef.current = addBand(bands.upper, '#96a0ad', 1);
      bbMiddleRef.current = addBand(bands.middle, '#22b8b0', 1);
      bbLowerRef.current = addBand(bands.lower, '#96a0ad', 1);
      bbFillRef.current = { upper: bands.upper, lower: bands.lower };
    } else {
      bbFillRef.current = null;
    }

    // RSI (14) in sub-pane
    if (showRSI && candles.length > 14) {
      const rsiSeries = chart.addSeries(
        LineSeries,
        {
          color: '#f0b90b',
          lineWidth: 2,
          priceLineVisible: false,
          lastValueVisible: true,
          autoscaleInfoProvider: () => ({
            priceRange: { minValue: 0, maxValue: 100 },
          }),
        },
        1
      );
      rsiSeries.priceScale().applyOptions({
        scaleMargins: { top: 0.12, bottom: 0.12 },
        ticksVisible: false,
        borderVisible: false,
      });
      const rsiValues = computeRSI(candles, 14);
      const rsiMap = new Map<number, number>();
      for (const p of rsiValues) rsiMap.set(p.time, p.value);
      rsiByTimeRef.current = rsiMap;
      const lastVal = rsiValues.length > 0 ? rsiValues[rsiValues.length - 1].value : null;

      rsiSeries.setData(
        rsiValues.map((p) => ({
          time: p.time as UTCTimestamp,
          value: p.value,
        }))
      );
      rsiSeries.createPriceLine({
        price: 70,
        color: 'rgba(209, 212, 220, 0.45)',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: false,
        title: '',
      });
      rsiSeries.createPriceLine({
        price: 30,
        color: 'rgba(209, 212, 220, 0.45)',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: false,
        title: '',
      });
      const panes = chart.panes();
      if (panes.length >= 2) {
        panes[0].setStretchFactor(0.75);
        panes[1].setStretchFactor(0.25);
      }
      rsiSeriesRef.current = rsiSeries;

      requestAnimationFrame(() => {
        setLatestRsi(lastVal);
        updateRsiOverlay();
      });
    } else {
      rsiByTimeRef.current = new Map();
      requestAnimationFrame(() => {
        setLatestRsi(null);
        setRsiOverlay(null);
      });
    }

    // Extended-hours line series: amber pre-market, purple after hours. Each
    // contiguous session run gets its own series so the line stops at the
    // overnight break instead of drawing a diagonal across the chart.
    const prePoints = extendedLine.filter((p) => p.session === 'pre');
    const postPoints = extendedLine.filter((p) => p.session === 'post');

    const addExtendedSegments = (points: ExtendedPoint[], color: string) => {
      for (const segment of splitExtendedSegments(points)) {
        const series = chart.addSeries(LineSeries, {
          color,
          lineWidth: 1,
          lineStyle: LineStyle.Dotted,
          priceLineVisible: false,
          lastValueVisible: false,
          crosshairMarkerVisible: false,
        });
        series.setData(
          segment.map((point) => ({
            time: point.time as UTCTimestamp,
            value: point.value,
          }))
        );
        extendedSeriesRefs.current.push(series);
      }
    };

    addExtendedSegments(prePoints, '#f59e0b');
    addExtendedSegments(postPoints, '#a855f7');

    // Only refit when the data set itself changes, so toggling indicators or
    // stretching the axes does not throw away the user's zoom. When older bars
    // were prepended, shift the visible logical range instead of refitting.
    if (prepended > 0 && rangeBefore) {
      chart.timeScale().setVisibleLogicalRange({
        from: rangeBefore.from + prepended,
        to: rangeBefore.to + prepended,
      });
    } else if (lastFitDataRef.current !== candles) {
      chart.timeScale().fitContent();
    }
    lastFitDataRef.current = candles;
    lastDataRef.current = {
      firstTime: candles[0]?.time ?? 0,
      length: candles.length,
      symbol,
      timeframe,
    };
    requestAnimationFrame(redrawOverlay);
  }, [candles, extendedLine, chartStyle, showVolume, showSMA20, showEMA50, showBB, showRSI, preMarketPrice, postMarketPrice, marketState, symbol, timeframe, theme, fontStack, redrawOverlay, updateRsiOverlay]);

  // Apply real-time tick updates smoothly without resetting zoom/pan
  useEffect(() => {
    if (!liveCandle || !mainSeriesRef.current) return;
    const series = mainSeriesRef.current;

    try {
      if (chartStyle === 'candles' || chartStyle === 'hollow') {
        series.update({
          time: liveCandle.time as UTCTimestamp,
          open: liveCandle.open,
          high: liveCandle.high,
          low: liveCandle.low,
          close: liveCandle.close,
        });
      } else {
        series.update({
          time: liveCandle.time as UTCTimestamp,
          value: liveCandle.close,
        });
      }

      if (showVolume && volumeSeriesRef.current) {
        const colors = paletteRef.current;
        volumeSeriesRef.current.update({
          time: liveCandle.time as UTCTimestamp,
          value: liveCandle.volume,
          color:
            liveCandle.close >= liveCandle.open
              ? colors.volumeUp
              : colors.volumeDown,
        });
      }
    } catch {
      // Ignore out-of-order timestamp edge case during rapid symbol switch
    }
  }, [liveCandle, chartStyle, showVolume]);

  // Redraw overlay whenever drawings or selection change
  useEffect(() => {
    redrawOverlay();
  }, [drawings, selectedDrawingId, redrawOverlay]);

  // Shared render options for geometry / hit testing on the overlay canvas
  const getRenderOpts = useCallback(() => {
    const canvas = overlayCanvasRef.current;
    const chart = chartRef.current;
    const series = mainSeriesRef.current;
    if (!canvas || !chart || !series) return null;
    return {
      width: canvas.clientWidth,
      height: canvas.clientHeight,
      logicalToX: (logical: number) => chart.timeScale().logicalToCoordinate(logical as Logical),
      priceToY: (price: number) => series.priceToCoordinate(price),
      candles: stateRef.current.candles,
      timeframe: stateRef.current.timeframe,
    };
  }, []);

  // Place the drawing settings bar close to the selected shape. The chart owns
  // the pixel geometry, so the position is reported up to the page shell.
  useEffect(() => {
    if (!selectedDrawingId) {
      onSelectionPosition(null);
      return;
    }
    const frame = requestAnimationFrame(() => {
      const drawing = stateRef.current.drawings.find((d) => d.id === selectedDrawingId);
      const opts = getRenderOpts();
      const canvas = overlayCanvasRef.current;
      if (!drawing || !opts || !canvas) return;
      const geometry = getDrawingGeometry(drawing, opts);
      if (!geometry) return;
      const points = [
        ...geometry.anchors,
        ...geometry.segments.flatMap((segment) => [segment.a, segment.b]),
      ];
      if (points.length === 0) return;
      const xs = points.map((p) => p.x).filter((v) => Number.isFinite(v));
      const ys = points.map((p) => p.y).filter((v) => Number.isFinite(v));
      if (xs.length === 0 || ys.length === 0) return;
      const minX = Math.min(...xs);
      const maxY = Math.max(...ys);
      const rect = canvas.getBoundingClientRect();
      const above = rect.top + Math.min(...ys) - 58;
      onSelectionPosition({
        x: Math.max(8, Math.min(Math.round(rect.left + minX), window.innerWidth - 290)),
        y: Math.max(
          8,
          Math.round(above > 8 ? above : rect.top + maxY + 14),
        ),
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [selectedDrawingId, getRenderOpts, onSelectionPosition]);

  // Convert viewport coordinates to a chart point
  const clientToChartPoint = useCallback((clientX: number, clientY: number): ChartPoint | null => {
    const canvas = overlayCanvasRef.current;
    const chart = chartRef.current;
    const series = mainSeriesRef.current;
    if (!canvas || !chart || !series) return null;

    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;

    const logical = chart.timeScale().coordinateToLogical(x);
    const price = series.coordinateToPrice(y);
    if (logical === null || price === null || !Number.isFinite(price)) return null;

    let snappedLogical = Number(logical);
    let snappedPrice = Number(price);
    // Magnet mode snaps to the nearest OHLC price of the closest bar.
    if (stateRef.current.magnetEnabled) {
      const idx = Math.round(logical);
      const bar = stateRef.current.candles[idx];
      if (bar && Math.abs(idx - logical) <= 2) {
        const candidates = [bar.high, bar.low, bar.open, bar.close];
        let best = candidates[0];
        let bestDist = Infinity;
        for (const candidate of candidates) {
          const cy = series.priceToCoordinate(candidate);
          if (cy === null) continue;
          const dist = Math.abs(cy - y);
          if (dist < bestDist) {
            bestDist = dist;
            best = candidate;
          }
        }
        if (bestDist <= 10) {
          snappedPrice = best;
          snappedLogical = idx;
        }
      }
    }

    return {
      logical: snappedLogical,
      price: snappedPrice,
      time: stateRef.current.candles[Math.round(snappedLogical)]?.time,
    };
  }, []);

  // Convert pointer event to ChartPoint
  const eventToChartPoint = useCallback(
    (e: { clientX: number; clientY: number }) => clientToChartPoint(e.clientX, e.clientY),
    [clientToChartPoint]
  );

  // Clear an unfinished shape and repaint.
  const cancelDraft = useCallback(() => {
    draftRef.current = null;
    hoverPointRef.current = null;
    setDraft(null);
    redrawOverlay();
  }, [redrawOverlay]);

  // Place anchors on click; commit the drawing once the required point count is met.
  const handleOverlayMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return;
    const pt = eventToChartPoint(e);
    if (!pt) return;

    if (isDrawingType(activeTool) && getDrawingToolMeta(activeTool).freehand) {
      freehandRef.current = { tool: activeTool, points: [pt] };
      hoverPointRef.current = null;
      redrawOverlay();
      return;
    }

    if (activeTool === 'ruler') {
      const current = draftRef.current;
      if (!current) {
        pinnedRulerRef.current = null;
        draftRef.current = { tool: activeTool, symbol, timeframe, points: [pt] };
        setDraft(draftRef.current);
        hoverPointRef.current = pt;
      } else {
        pinnedRulerRef.current = { p1: current.points[0], p2: pt };
        draftRef.current = null;
        setDraft(null);
        hoverPointRef.current = null;
      }
      redrawOverlay();
      return;
    }

    if (!isDrawingType(activeTool)) return;

    const required = getRequiredPoints(activeTool);
    const currentPoints = draftRef.current?.points ?? [];
    const nextPoints = [...currentPoints, pt];

    if (nextPoints.length < required) {
      draftRef.current = { tool: activeTool, symbol, timeframe, points: nextPoints };
      setDraft(draftRef.current);
      hoverPointRef.current = pt;
      redrawOverlay();
      return;
    }

    onAddDrawing({
      id: `${activeTool}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type: activeTool,
      points: nextPoints.slice(0, required),
      color: drawColor,
      lineWidth: 2,
    });
    draftRef.current = null;
    setDraft(null);
    hoverPointRef.current = null;
    onToolComplete();
    redrawOverlay();
  };

  // Track the rubber-band endpoint while a shape is being placed.
  const handleOverlayMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!draftRef.current) return;
    const pt = eventToChartPoint(e);
    if (!pt) return;
    hoverPointRef.current = pt;
    requestAnimationFrame(redrawOverlay);
  };

  /**
   * Right click disengages whatever is in progress, in order of specificity:
   * cancel an unfinished shape (point B / C not placed yet), drop a pinned
   * ruler, deselect a drawing, then leave the active tool.
   */
  const handleContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();

    if (freehandRef.current) {
      freehandRef.current = null;
      redrawOverlay();
      return;
    }

    if (draftRef.current) {
      cancelDraft();
      return;
    }

    if (pinnedRulerRef.current) {
      pinnedRulerRef.current = null;
      redrawOverlay();
      return;
    }

    if (selectedDrawingId) {
      onSelectDrawing(null);
      return;
    }

    if (activeTool !== 'cursor') {
      onToolComplete();
      return;
    }

    const rect = wrapperRef.current?.getBoundingClientRect();
    const series = mainSeriesRef.current;
    if (rect && series && (onCreateAlert || onQuickOrder)) {
      const y = e.clientY - rect.top;
      const x = e.clientX - rect.left;
      const price = series.coordinateToPrice(y);
      if (price !== null && Number.isFinite(price)) {
        setContextMenu({
          x: Math.min(x, Math.max(8, rect.width - 196)),
          y: Math.min(y, Math.max(8, rect.height - 130)),
          price,
        });
      }
    }
  };

  // Rebuild alert and paper-position price lines when those collections change.
  useEffect(() => {
    const series = mainSeriesRef.current;
    if (!series) return;

    for (const line of dynamicPriceLinesRef.current) {
      try {
        series.removePriceLine(line);
      } catch {
        // series may have been replaced
      }
    }
    dynamicPriceLinesRef.current = [];

    for (const alert of alerts) {
      const triggered = Boolean(alert.triggeredAt);
      const line = series.createPriceLine({
        price: alert.price,
        color: triggered ? '#787b86' : '#f59e0b',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: triggered ? 'Alert ✓' : `Alert ${alert.direction === 'above' ? '▲' : '▼'}`,
      });
      dynamicPriceLinesRef.current.push(line);
    }

    for (const pos of positions) {
      const isLong = pos.side === 'long';
      dynamicPriceLinesRef.current.push(
        series.createPriceLine({
          price: pos.entry,
          color: '#2962ff',
          lineWidth: 1,
          lineStyle: LineStyle.Solid,
          axisLabelVisible: true,
          title: `${isLong ? 'LONG' : 'SHORT'} ${pos.quantity}`,
        })
      );
      if (pos.stop !== null) {
        dynamicPriceLinesRef.current.push(
          series.createPriceLine({
            price: pos.stop,
            color: '#f23645',
            lineWidth: 1,
            lineStyle: LineStyle.Dotted,
            axisLabelVisible: true,
            title: 'SL',
          })
        );
      }
      if (pos.target !== null) {
        dynamicPriceLinesRef.current.push(
          series.createPriceLine({
            price: pos.target,
            color: '#089981',
            lineWidth: 1,
            lineStyle: LineStyle.Dotted,
            axisLabelVisible: true,
            title: 'TP',
          })
        );
      }
    }

    return () => {
      for (const line of dynamicPriceLinesRef.current) {
        try {
          series.removePriceLine(line);
        } catch {
          // ignore
        }
      }
      dynamicPriceLinesRef.current = [];
    };
  }, [alerts, positions, candles, chartStyle]);

  // In cursor mode, allow clicking a drawing to select it (without interfering with pan/zoom)
  const handleWrapperMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (contextMenu) setContextMenu(null);
    if (activeTool !== 'cursor' || e.button !== 0) return;
    mouseDownPosRef.current = { x: e.clientX, y: e.clientY };
  };

  // Treat a near-stationary press as a click and hit-test the drawings.
  const handleWrapperMouseUp = (e: React.MouseEvent<HTMLDivElement>) => {
    if (activeTool !== 'cursor' || !mouseDownPosRef.current) return;
    const dx = Math.abs(e.clientX - mouseDownPosRef.current.x);
    const dy = Math.abs(e.clientY - mouseDownPosRef.current.y);
    mouseDownPosRef.current = null;

    if (dx > 4 || dy > 4) return; // user was panning

    const canvas = overlayCanvasRef.current;
    const opts = getRenderOpts();
    if (!canvas || !opts) return;

    const rect = canvas.getBoundingClientRect();
    const selectable = stateRef.current.drawingsVisible
      ? drawings.filter((d) => !d.hidden)
      : [];
    const hitId = hitTestDrawing(
      e.clientX - rect.left,
      e.clientY - rect.top,
      selectable,
      opts
    );
    onSelectDrawing(hitId);
    if (!hitId && pinnedRulerRef.current) {
      pinnedRulerRef.current = null;
      redrawOverlay();
    }
  };

  /**
   * Cursor-mode editing: grab an anchor handle of a selected drawing (or any
   * drawing's handle) to re-position that point, or drag a drawing's body to
   * move the whole shape. Runs in the capture phase and stops propagation so
   * the chart does not pan underneath the drag.
   */
  useEffect(() => {
    const wrap = wrapperRef.current;
    if (!wrap) return;

    // Find the nearest unlocked handle, preferring the selected drawing.
    const findAnchor = (px: number, py: number) => {
      const opts = getRenderOpts();
      if (!opts) return null;
      const { drawings: all, selectedDrawingId: selectedId } = stateRef.current;
      const unlocked = all.filter((d) => !d.locked);
      const ordered = selectedId
        ? [...unlocked.filter((d) => d.id !== selectedId), ...unlocked.filter((d) => d.id === selectedId)]
        : unlocked;

      for (let i = ordered.length - 1; i >= 0; i--) {
        const geometry = getDrawingGeometry(ordered[i], opts);
        if (!geometry) continue;
        for (let k = 0; k < geometry.anchors.length; k++) {
          const anchor = geometry.anchors[k];
          if (Math.hypot(px - anchor.x, py - anchor.y) <= 9) {
            return { drawing: ordered[i], index: k };
          }
        }
      }
      return null;
    };

    // Begin an anchor/body drag and consume the event so the chart cannot pan.
    const onDownCapture = (e: MouseEvent) => {
      if (e.button !== 0) return;
      if (stateRef.current.activeTool !== 'cursor') return;

      const canvas = overlayCanvasRef.current;
      const opts = getRenderOpts();
      if (!canvas || !opts) return;

      const rect = canvas.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      if (px < 0 || py < 0 || px > rect.width || py > rect.height) return;

      const anchor = findAnchor(px, py);
      const selectable = stateRef.current.drawingsVisible
        ? stateRef.current.drawings.filter((d) => !d.hidden)
        : [];
      const bodyId = anchor ? null : hitTestDrawing(px, py, selectable, opts);
      if (!anchor && !bodyId) return; // empty space: let the chart pan/zoom

      // Consume the event so lightweight-charts does not start a pan
      e.stopPropagation();
      e.preventDefault();

      if (anchor) {
        dragSessionRef.current = {
          kind: 'anchor',
          drawingId: anchor.drawing.id,
          index: anchor.index,
        };
        onSelectDrawing(anchor.drawing.id);
        return;
      }

      const drawing = stateRef.current.drawings.find((d) => d.id === bodyId);
      const origin = clientToChartPoint(e.clientX, e.clientY);
      if (!drawing || !origin) return;
      // A locked drawing is still selectable (so its toolbar can be opened to
      // unlock it), but it must never enter a drag session.
      if (drawing.locked) {
        onSelectDrawing(drawing.id);
        return;
      }

      dragSessionRef.current = {
        kind: 'body',
        drawingId: drawing.id,
        origin,
        points: drawing.points.map((p) => ({ ...p })),
      };
      onSelectDrawing(drawing.id);
    };

    // Apply the pointer delta to the dragged drawing's points.
    const onMoveCapture = (e: MouseEvent) => {
      const session = dragSessionRef.current;
      if (!session) return;
      e.preventDefault();

      const drawing = stateRef.current.drawings.find((d) => d.id === session.drawingId);
      const pt = clientToChartPoint(e.clientX, e.clientY);
      if (!drawing || !pt) return;

      let points: ChartPoint[];
      if (session.kind === 'anchor') {
        points = drawing.points.map((p, i) =>
          i === session.index ? { ...p, logical: pt.logical, price: pt.price } : p
        );
      } else {
        const dLogical = pt.logical - session.origin.logical;
        const dPrice = pt.price - session.origin.price;
        points = session.points.map((p) => ({
          ...p,
          logical: p.logical + dLogical,
          price: p.price + dPrice,
        }));
      }

      onUpdateDrawing({ ...drawing, points });
    };

    const onUpCapture = () => {
      if (!dragSessionRef.current) return;
      dragSessionRef.current = null;
      redrawOverlay();
    };

    wrap.addEventListener('mousedown', onDownCapture, true);
    window.addEventListener('mousemove', onMoveCapture, true);
    window.addEventListener('mouseup', onUpCapture, true);

    return () => {
      wrap.removeEventListener('mousedown', onDownCapture, true);
      window.removeEventListener('mousemove', onMoveCapture, true);
      window.removeEventListener('mouseup', onUpCapture, true);
    };
  }, [getRenderOpts, clientToChartPoint, onSelectDrawing, onUpdateDrawing, redrawOverlay]);

  // Freehand tools (brush / highlighter) collect a polyline while dragging.
  useEffect(() => {
    // Sample the stroke while dragging, capping the polyline length.
    const onMove = (event: MouseEvent) => {
      const stroke = freehandRef.current;
      if (!stroke) return;
      const point = clientToChartPoint(event.clientX, event.clientY);
      if (!point) return;
      const last = stroke.points[stroke.points.length - 1];
      if (last && Math.abs(last.logical - point.logical) < 0.05 && Math.abs(last.price - point.price) < 0.000001) {
        return;
      }
      stroke.points.push(point);
      if (stroke.points.length > 400) stroke.points.shift();
      redrawOverlay();
    };
    // Commit the stroke as a drawing when the pointer is released.
    const onUp = () => {
      const stroke = freehandRef.current;
      if (!stroke) return;
      freehandRef.current = null;
      if (stroke.points.length >= 2) {
        onAddDrawing({
          id: `${stroke.tool}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          type: stroke.tool as DrawingType,
          points: stroke.points,
          color: drawColor,
          lineWidth: 2,
        });
        onToolComplete();
      }
      redrawOverlay();
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [clientToChartPoint, drawColor, onAddDrawing, onToolComplete, redrawOverlay]);

  // Legend follows the hovered bar, falling back to the latest candle.
  const latestBar = liveCandle ?? candles[candles.length - 1] ?? null;
  const displayBar = hoveredBar ?? latestBar;
  const isBarUp = displayBar ? displayBar.close >= displayBar.open : true;

  // Hint text for the active tool or the current selection.
  const toolHint =
    activeTool === 'ruler'
      ? draftCount > 0
        ? 'Ruler: Click point B to lock measurement (right-click to cancel)'
        : 'Ruler: Click point A on the chart to start measuring'
      : isDrawingType(activeTool)
        ? `${getDraftHint(activeTool, draftCount)}${draftCount > 0 ? ' (right-click to cancel)' : ''}`
        : selectedDrawingId
          ? 'Drag a handle to adjust · drag the line to move · Del to delete'
          : null;

  return (
    <div
      ref={wrapperRef}
      onMouseDown={handleWrapperMouseDown}
      onMouseUp={handleWrapperMouseUp}
      onContextMenu={handleContextMenu}
      className="relative w-full h-full bg-[#131722] select-none overflow-hidden"
    >
      {/* OHLCV Legend */}
      {displayBar && (
        <div className="pointer-events-none absolute top-2.5 left-3 z-20 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          <div className="flex items-center gap-1.5 font-semibold text-[#d1d4dc]">
            <span>{symbol}</span>
            <span className="text-[#787b86]">·</span>
            <span className="text-[#9598a1]">{timeframe}</span>
          </div>
          <div className="flex items-center gap-2.5 font-mono text-[11px]">
            <span className="text-[#787b86]">
              O <span className={isBarUp ? 'text-[#089981]' : 'text-[#f23645]'}>{formatPrice(displayBar.open)}</span>
            </span>
            <span className="text-[#787b86]">
              H <span className={isBarUp ? 'text-[#089981]' : 'text-[#f23645]'}>{formatPrice(displayBar.high)}</span>
            </span>
            <span className="text-[#787b86]">
              L <span className={isBarUp ? 'text-[#089981]' : 'text-[#f23645]'}>{formatPrice(displayBar.low)}</span>
            </span>
            <span className="text-[#787b86]">
              C <span className={isBarUp ? 'text-[#089981]' : 'text-[#f23645]'}>{formatPrice(displayBar.close)}</span>
            </span>
            <span className="text-[#787b86]">
              Vol <span className="text-[#b2b5be]">{displayBar.volume.toLocaleString()}</span>
            </span>
          </div>
        </div>
      )}

      {/* Extended-hours legend */}
      {extendedLine.length > 0 && (
        <div className="pointer-events-none absolute left-3 top-10 z-20 flex items-center gap-3 text-[10px]">
          {extendedLine.some((p) => p.session === 'pre') && (
            <span className="flex items-center gap-1 text-[#f59e0b]">
              <span className="h-px w-3 border-t border-dashed border-[#f59e0b]" />
              Pre-market
            </span>
          )}
          {extendedLine.some((p) => p.session === 'post') && (
            <span className="flex items-center gap-1 text-[#a855f7]">
              <span className="h-px w-3 border-t border-dashed border-[#a855f7]" />
              After hours
            </span>
          )}
        </div>
      )}

      {/* Active Drawing / Ruler Hint Pill */}
      {toolHint && (
        <div className="pointer-events-none absolute bottom-10 left-1/2 -translate-x-1/2 z-20 rounded-md border border-[#2a2e39] bg-[#1e222d]/95 px-3 py-1.5 text-xs font-medium text-[#d1d4dc] shadow-lg backdrop-blur">
          {toolHint}
        </div>
      )}

      {/* Chart Context Menu */}
      {contextMenu && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          style={{ left: contextMenu.x, top: contextMenu.y }}
          className="absolute z-30 w-48 overflow-hidden rounded-md border border-[#2a2e39] bg-[#1e222d] py-1 text-xs text-[#d1d4dc] shadow-xl"
        >
          <div className="border-b border-[#2a2e39] px-3 py-1 font-mono text-[10px] text-[#787b86]">
            {symbol} @ {formatPrice(contextMenu.price)}
          </div>
          {onCreateAlert && (
            <button
              type="button"
              onClick={() => {
                onCreateAlert(contextMenu.price);
                setContextMenu(null);
              }}
              className="flex w-full items-center justify-between px-3 py-1.5 text-left hover:bg-[#2a2e39] hover:text-white"
            >
              <span>Add alert at {formatPrice(contextMenu.price)}</span>
            </button>
          )}
          {onQuickOrder && (
            <>
              <button
                type="button"
                onClick={() => {
                  onQuickOrder('long', contextMenu.price);
                  setContextMenu(null);
                }}
                className="flex w-full items-center justify-between px-3 py-1.5 text-left text-[#089981] hover:bg-[#2a2e39]"
              >
                <span>Paper Buy @ {formatPrice(contextMenu.price)}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onQuickOrder('short', contextMenu.price);
                  setContextMenu(null);
                }}
                className="flex w-full items-center justify-between px-3 py-1.5 text-left text-[#f23645] hover:bg-[#2a2e39]"
              >
                <span>Paper Sell @ {formatPrice(contextMenu.price)}</span>
              </button>
            </>
          )}
        </div>
      )}

      {/* Lightweight Charts Container */}
      <div ref={chartContainerRef} className="w-full h-full" />

      {/* Timestamped economic / earnings markers with their event cards */}
      <ChartEventsLayer
        chart={chartApi}
        candles={candles}
        liveCandle={liveCandle}
        economic={economicEvents}
        earnings={earningsEvents}
        symbol={symbol}
        onOpenCalendar={onOpenCalendar}
      />

      {/* RSI(14) readout & 70/30 threshold labels */}
      {showRSI && rsiOverlay && (hoveredRsi ?? latestRsi) !== null && (
        <div className="pointer-events-none absolute inset-x-0 z-20" style={{ top: rsiOverlay.top }}>
          <div className="px-3 pt-1.5 font-mono text-xs font-medium text-[#f0b90b]">
            RSI(14): {(hoveredRsi ?? latestRsi)!.toFixed(2)}
          </div>
          <div
            className="absolute right-2 -translate-y-1/2 font-mono text-[11px] text-[#9598a1]"
            style={{ top: rsiOverlay.y70 }}
          >
            70.0
          </div>
          <div
            className="absolute right-2 -translate-y-1/2 font-mono text-[11px] text-[#9598a1]"
            style={{ top: rsiOverlay.y30 }}
          >
            30.0
          </div>
        </div>
      )}

      {/* Synchronized Canvas Overlay for Drawings & Ruler (sized to the pane, axes stay draggable) */}
      <div
        ref={overlayWrapRef}
        style={{ right: 0, bottom: 0 }}
        className="pointer-events-none absolute left-0 top-0 z-10"
      >
        <canvas
          ref={overlayCanvasRef}
          onMouseDown={handleOverlayMouseDown}
          onMouseMove={handleOverlayMouseMove}
          className={`h-full w-full ${
            activeTool === 'cursor' ? 'pointer-events-none' : 'pointer-events-auto cursor-crosshair'
          }`}
        />
      </div>
    </div>
  );
}
