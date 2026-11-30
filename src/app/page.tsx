'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import TopToolbar from '@/components/TopToolbar';
import DrawingToolbar from '@/components/DrawingToolbar';
import DrawingSettingsBar from '@/components/DrawingSettingsBar';
import TradingChart from '@/components/TradingChart';
import WatchlistPanel from '@/components/WatchlistPanel';
import MarketDetailsPanel from '@/components/MarketDetailsPanel';
import SettingsModal from '@/components/SettingsModal';
import SymbolSearchModal from '@/components/SymbolSearchModal';
import {
  DEFAULT_SETTINGS,
  SETTINGS_STORAGE_KEY,
  FONT_FAMILY_STACKS,
  applySettings,
  parseSettings,
} from '@/lib/settings';
import {
  AssetType,
  CandleData,
  ChartStyle,
  Drawing,
  DrawingTool,
  ExtendedPoint,
  MarketResponse,
  MarketSessionInfo,
  MarketStats,
  Timeframe,
  WatchlistItem,
} from '@/types/trading';
import { DEFAULT_WATCHLIST, formatCryptoSymbolForBinance } from '@/lib/symbols';

const BINANCE_WS_INTERVAL: Record<Timeframe, string> = {
  '1m': '1m',
  '5m': '5m',
  '15m': '15m',
  '1H': '1h',
  '4H': '4h',
  '1D': '1d',
  '1W': '1w',
};

const WATCHLIST_STORAGE_KEY = 'openview_watchlist_v1';
const WATCHLIST_DEFAULTS_V2_KEY = 'openview_watchlist_defaults_v2';
const WATCHLIST_META_V3_KEY = 'openview_watchlist_meta_v3';
const WATCHLIST_DEFAULTS_V4_KEY = 'openview_watchlist_defaults_v4';
const WATCHLIST_META_V5_KEY = 'openview_watchlist_meta_v5';
const WATCHLIST_META_V6_KEY = 'openview_watchlist_meta_v6';
const DRAWINGS_STORAGE_KEY = 'openview_drawings_v1';
const SIDEBAR_WIDTH_KEY = 'openview_sidebar_width_v1';
const SIDEBAR_WIDTH_V2_KEY = 'openview_sidebar_width_v2';
const INDICATORS_STORAGE_KEY = 'openview_indicators_v1';
const DEFAULT_SIDEBAR_WIDTH = 320;
const MIN_SIDEBAR_WIDTH = 260;
const MAX_SIDEBAR_WIDTH = 560;

function maxSidebarWidth(): number {
  if (typeof window === 'undefined') return MAX_SIDEBAR_WIDTH;
  return Math.max(MIN_SIDEBAR_WIDTH, Math.min(MAX_SIDEBAR_WIDTH, window.innerWidth - 260));
}

// Keys used by older builds. Read once so saved layouts survive the rename.
const LEGACY_WATCHLIST_KEY = 'tradeview_watchlist_v1';
const LEGACY_DRAWINGS_KEY = 'tradeview_drawings_v1';

/** Read a stored value, migrating (and cleaning up) a legacy key if present. */
function readStored(key: string, legacyKey: string): string | null {
  const current = localStorage.getItem(key);
  const legacy = localStorage.getItem(legacyKey);
  if (legacy !== null) {
    if (current === null) localStorage.setItem(key, legacy);
    localStorage.removeItem(legacyKey);
  }
  return current ?? legacy;
}

export default function HomePage() {
  const [watchlist, setWatchlist] = useState<WatchlistItem[]>(DEFAULT_WATCHLIST);
  const [watchlistLoaded, setWatchlistLoaded] = useState(false);
  const [sidebarWidth, setSidebarWidth] = useState(DEFAULT_SIDEBAR_WIDTH);
  const sidebarRestoredRef = useRef(false);

  const [activeSymbol, setActiveSymbol] = useState<string>('AAPL');
  const [activeType, setActiveType] = useState<AssetType>('stock');
  const [timeframe, setTimeframe] = useState<Timeframe>('1D');
  const [chartStyle, setChartStyle] = useState<ChartStyle>('candles');

  const [showVolume, setShowVolume] = useState(true);
  const [showSMA20, setShowSMA20] = useState(false);
  const [showEMA50, setShowEMA50] = useState(false);
  const [showBB, setShowBB] = useState(false);
  const indicatorsRestoredRef = useRef(false);

  const [activeTool, setActiveTool] = useState<DrawingTool>('cursor');
  // New drawings start blue; per-drawing colors are set from the selection bar.
  const drawColor = '#2962ff';
  const [drawingsMap, setDrawingsMap] = useState<Record<string, Drawing[]>>({});
  const [selectedDrawingId, setSelectedDrawingId] = useState<string | null>(null);
  const [drawingBarPos, setDrawingBarPos] = useState<{ x: number; y: number } | null>(null);

  const [candles, setCandles] = useState<CandleData[]>([]);
  const [extendedLine, setExtendedLine] = useState<ExtendedPoint[]>([]);
  const [session, setSession] = useState<MarketSessionInfo | null>(null);
  const [stats, setStats] = useState<MarketStats | null>(null);
  const [liveCandle, setLiveCandle] = useState<CandleData | null>(null);
  const prevCloseRef = useRef<number>(0);
  const [lastPrice, setLastPrice] = useState<number>(0);
  const [change, setChange] = useState<number>(0);
  const [changePercent, setChangePercent] = useState<number>(0);
  const [dataSource, setDataSource] = useState<'live' | 'simulated'>('simulated');
  const [loadingChart, setLoadingChart] = useState<boolean>(true);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [hasMoreHistory, setHasMoreHistory] = useState(true);
  const historyLoadingRef = useRef(false);
  const historyGenerationRef = useRef(0);
  const oldestTimeRef = useRef<number | null>(null);
  const [refreshingQuotes, setRefreshingQuotes] = useState<boolean>(false);
  const [searchOpen, setSearchOpen] = useState<boolean>(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const settingsRestoredRef = useRef(false);

  const drawingKey = `${activeSymbol}:${timeframe}`;
  const currentDrawings = drawingsMap[drawingKey] ?? [];
  const selectedDrawing =
    currentDrawings.find((d) => d.id === selectedDrawingId) ?? null;

  // Load persisted watchlist & drawings from localStorage
  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      try {
        const savedWl = readStored(WATCHLIST_STORAGE_KEY, LEGACY_WATCHLIST_KEY);
        let loadedWatchlist = DEFAULT_WATCHLIST;
        if (savedWl) {
          const parsed = JSON.parse(savedWl) as WatchlistItem[];
          if (Array.isArray(parsed) && parsed.length > 0) loadedWatchlist = parsed;
        }

        // One-time merge of symbols added in later builds.
        try {
          if (!localStorage.getItem(WATCHLIST_DEFAULTS_V2_KEY)) {
            const known = new Set(loadedWatchlist.map((item) => item.symbol));
            const additions = DEFAULT_WATCHLIST.filter((item) => !known.has(item.symbol));
            if (additions.length > 0) loadedWatchlist = [...loadedWatchlist, ...additions];
            localStorage.setItem(WATCHLIST_DEFAULTS_V2_KEY, '1');
          }
        } catch {
          // ignore
        }
        // One-time refresh of symbol metadata (logos, names, categories).
        try {
          if (!localStorage.getItem(WATCHLIST_META_V3_KEY)) {
            loadedWatchlist = loadedWatchlist.map((item) => {
              const def = DEFAULT_WATCHLIST.find((entry) => entry.symbol === item.symbol);
              return def
                ? { ...item, name: def.name, exchange: def.exchange, logo: def.logo, logoColor: def.logoColor, category: def.category }
                : item;
            });
            localStorage.setItem(WATCHLIST_META_V3_KEY, '1');
          }
        } catch {
          // ignore
        }
        // One-time merge of symbols added in later builds.
        try {
          if (!localStorage.getItem(WATCHLIST_DEFAULTS_V4_KEY)) {
            const known = new Set(loadedWatchlist.map((item) => item.symbol));
            const additions = DEFAULT_WATCHLIST.filter((item) => !known.has(item.symbol));
            if (additions.length > 0) loadedWatchlist = [...loadedWatchlist, ...additions];
            localStorage.setItem(WATCHLIST_DEFAULTS_V4_KEY, '1');
          }
        } catch {
          // ignore
        }
        // Refresh symbol marks introduced in later builds.
        try {
          if (!localStorage.getItem(WATCHLIST_META_V5_KEY)) {
            loadedWatchlist = loadedWatchlist.map((item) => {
              const def = DEFAULT_WATCHLIST.find((entry) => entry.symbol === item.symbol);
              return def ? { ...item, logo: def.logo, logoColor: def.logoColor, category: def.category } : item;
            });
            localStorage.setItem(WATCHLIST_META_V5_KEY, '1');
          }
        } catch {
          // ignore
        }
        // Refresh asset types introduced by the forex category.
        try {
          if (!localStorage.getItem(WATCHLIST_META_V6_KEY)) {
            loadedWatchlist = loadedWatchlist.map((item) => {
              const def = DEFAULT_WATCHLIST.find((entry) => entry.symbol === item.symbol);
              return def ? { ...item, type: def.type } : item;
            });
            localStorage.setItem(WATCHLIST_META_V6_KEY, '1');
          }
        } catch {
          // ignore
        }
        setWatchlist(loadedWatchlist);
        const savedDrawings = readStored(DRAWINGS_STORAGE_KEY, LEGACY_DRAWINGS_KEY);
        if (savedDrawings) {
          const parsed = JSON.parse(savedDrawings) as Record<string, Drawing[]>;
          if (parsed && typeof parsed === 'object') {
            setDrawingsMap(parsed);
          }
        }
      } catch {
        // ignore storage errors
      } finally {
        setWatchlistLoaded(true);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Persist watchlist
  useEffect(() => {
    if (!watchlistLoaded) return;
    try {
      const stripped = watchlist.map(({ symbol, name, type, exchange, logo, logoColor, category }) => ({
        symbol,
        name,
        type,
        exchange,
        logo,
        logoColor,
        category,
      }));
      localStorage.setItem(WATCHLIST_STORAGE_KEY, JSON.stringify(stripped));
    } catch {
      // ignore
    }
  }, [watchlist, watchlistLoaded]);

  // Persist drawings
  useEffect(() => {
    if (!watchlistLoaded) return;
    try {
      localStorage.setItem(DRAWINGS_STORAGE_KEY, JSON.stringify(drawingsMap));
    } catch {
      // ignore
    }
  }, [drawingsMap, watchlistLoaded]);

  // Restore/persist the width of the watchlist + details sidebar
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      try {
        const saved = Number(localStorage.getItem(SIDEBAR_WIDTH_KEY));
        if (Number.isFinite(saved) && saved >= MIN_SIDEBAR_WIDTH) {
          let width = Math.min(saved, maxSidebarWidth());
          if (!localStorage.getItem(SIDEBAR_WIDTH_V2_KEY) && width < DEFAULT_SIDEBAR_WIDTH) {
            width = Math.min(DEFAULT_SIDEBAR_WIDTH, maxSidebarWidth());
            localStorage.setItem(SIDEBAR_WIDTH_V2_KEY, '1');
          }
          setSidebarWidth(width);
        }
      } catch {
        // ignore
      }
      sidebarRestoredRef.current = true;
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (!sidebarRestoredRef.current) return;
    try {
      localStorage.setItem(SIDEBAR_WIDTH_KEY, String(Math.round(sidebarWidth)));
    } catch {
      // ignore
    }
  }, [sidebarWidth]);

  // Restore/persist overlay indicator toggles (Volume, SMA 20, EMA 50)
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      try {
        const raw = localStorage.getItem(INDICATORS_STORAGE_KEY);
        if (raw) {
          const saved = JSON.parse(raw) as {
            volume?: unknown;
            sma20?: unknown;
            ema50?: unknown;
            bb?: unknown;
          };
          if (typeof saved.volume === 'boolean') setShowVolume(saved.volume);
          if (typeof saved.sma20 === 'boolean') setShowSMA20(saved.sma20);
          if (typeof saved.ema50 === 'boolean') setShowEMA50(saved.ema50);
          if (typeof saved.bb === 'boolean') setShowBB(saved.bb);
        }
      } catch {
        // ignore
      }
      indicatorsRestoredRef.current = true;
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (!indicatorsRestoredRef.current) return;
    try {
      localStorage.setItem(
        INDICATORS_STORAGE_KEY,
        JSON.stringify({ volume: showVolume, sma20: showSMA20, ema50: showEMA50, bb: showBB })
      );
    } catch {
      // ignore
    }
  }, [showVolume, showSMA20, showEMA50, showBB]);

  // Restore/persist appearance settings and apply them to the document
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      try {
        const saved = parseSettings(localStorage.getItem(SETTINGS_STORAGE_KEY));
        if (saved) setSettings(saved);
      } catch {
        // ignore
      }
      settingsRestoredRef.current = true;
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    applySettings(settings);
  }, [settings]);

  useEffect(() => {
    if (!settingsRestoredRef.current) return;
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // ignore
    }
  }, [settings]);

  const startSidebarResize = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = sidebarWidth;
    const maxWidth = maxSidebarWidth();

    const onMove = (e: PointerEvent) => {
      const next = Math.min(
        Math.max(startWidth + (startX - e.clientX), MIN_SIDEBAR_WIDTH),
        maxWidth
      );
      setSidebarWidth(next);
    };
    const finish = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', finish);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };

    document.body.style.cursor = 'ew-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', finish);
  };

  // Fetch chart OHLCV data
  const fetchChartData = useCallback(async () => {
    historyGenerationRef.current++;
    setLoadingChart(true);
    try {
      const res = await fetch(
        `/api/market?symbol=${encodeURIComponent(activeSymbol)}&timeframe=${encodeURIComponent(timeframe)}&type=${activeType}`
      );
      if (!res.ok) return;
      const data = (await res.json()) as MarketResponse;
      setCandles(data.candles);
      oldestTimeRef.current = data.candles[0]?.time ?? null;
      setHasMoreHistory(data.source === 'live');
      setLiveCandle(null);
      const len = data.candles.length;
      prevCloseRef.current =
        len > 1 ? data.candles[len - 2].close : data.candles[0]?.open ?? data.lastPrice;
      setLastPrice(data.lastPrice);
      setChange(data.change);
      setChangePercent(data.changePercent);
      setDataSource(data.source);
    } catch {
      // ignore
    } finally {
      setLoadingChart(false);
    }
  }, [activeSymbol, activeType, timeframe]);

  // Page in older bars when the user scrolls to the left edge of the chart.
  const loadMoreHistory = useCallback(async () => {
    const before = oldestTimeRef.current;
    if (historyLoadingRef.current || !hasMoreHistory || before == null) return;

    const generation = historyGenerationRef.current;
    historyLoadingRef.current = true;
    setLoadingHistory(true);
    try {
      const params = new URLSearchParams({
        symbol: activeSymbol,
        timeframe,
        type: activeType,
        before: String(before),
        pages: '5',
      });
      const res = await fetch(`/api/market/history?${params.toString()}`);
      if (!res.ok) return;
      const result = (await res.json()) as { candles: CandleData[]; hasMore: boolean };
      // A symbol/timeframe switch while the request was in flight makes these
      // bars belong to the previous chart — never merge them.
      if (generation !== historyGenerationRef.current) return;
      const older = result.candles.filter((candle) => candle.time < before);
      if (older.length === 0) {
        setHasMoreHistory(false);
        return;
      }

      oldestTimeRef.current = older[0].time;
      setHasMoreHistory(result.hasMore);
      setCandles((prev) => {
        const known = new Set(prev.map((c) => c.time));
        return [...older.filter((c) => !known.has(c.time)), ...prev];
      });

      // Drawings store logical (bar-index) coordinates, so they must move with
      // the newly prepended bars to stay pinned to the same time/price.
      const added = older.length;
      setDrawingsMap((prev) => ({
        ...prev,
        [drawingKey]: (prev[drawingKey] ?? []).map((drawing) => ({
          ...drawing,
          points: drawing.points.map((point) => ({ ...point, logical: point.logical + added })),
        })),
      }));
    } catch {
      // ignore
    } finally {
      historyLoadingRef.current = false;
      setLoadingHistory(false);
    }
  }, [activeSymbol, activeType, timeframe, drawingKey, hasMoreHistory]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      historyGenerationRef.current++;
      try {
        const res = await fetch(
          `/api/market?symbol=${encodeURIComponent(activeSymbol)}&timeframe=${encodeURIComponent(timeframe)}&type=${activeType}`
        );
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as MarketResponse;
        if (cancelled) return;
        setCandles(data.candles);
        oldestTimeRef.current = data.candles[0]?.time ?? null;
        setHasMoreHistory(data.source === 'live');
        setExtendedLine(data.extendedLine ?? []);
        setSession(data.session ?? null);
        setLiveCandle(null);
        const len = data.candles.length;
        prevCloseRef.current =
          len > 1 ? data.candles[len - 2].close : data.candles[0]?.open ?? data.lastPrice;
        setLastPrice(data.lastPrice);
        setChange(data.change);
        setChangePercent(data.changePercent);
        setDataSource(data.source);
      } catch {
        // ignore
      } finally {
        if (!cancelled) setLoadingChart(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [activeSymbol, activeType, timeframe]);

  // Long-range stats for the info tab, independent of the chart timeframe
  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const params = new URLSearchParams({ symbol: activeSymbol, type: activeType });
        const res = await fetch(`/api/market/stats?${params.toString()}`);
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as MarketStats;
        if (!cancelled) setStats(data);
      } catch {
        // ignore
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [activeSymbol, activeType]);

  // Helper to apply a real-time candle tick
  const applyLiveTick = useCallback(
    (tickCandle: CandleData, prevCloseOverride?: number) => {
      setLiveCandle(tickCandle);
      const baseClose = prevCloseOverride ?? (prevCloseRef.current || tickCandle.open);
      const diff = tickCandle.close - baseClose;
      const pct = baseClose !== 0 ? (diff / baseClose) * 100 : 0;
      setLastPrice(tickCandle.close);
      setChange(diff);
      setChangePercent(pct);
      setDataSource('live');

      setWatchlist((prev) =>
        prev.map((item) =>
          item.symbol === activeSymbol
            ? { ...item, price: tickCandle.close, change: diff, changePercent: pct }
            : item
        )
      );
    },
    [activeSymbol]
  );

  // Real-time streaming: Binance WebSocket for crypto + 2s live tick polling fallback/stocks
  useEffect(() => {
    if (candles.length === 0) return;

    let ws: WebSocket | null = null;
    let wsConnected = false;
    let cancelled = false;

    if (activeType === 'crypto') {
      const pair = formatCryptoSymbolForBinance(activeSymbol).toLowerCase();
      const interval = BINANCE_WS_INTERVAL[timeframe];
      try {
        ws = new WebSocket(`wss://stream.binance.com:9443/ws/${pair}@kline_${interval}`);
        ws.onopen = () => {
          wsConnected = true;
        };
        ws.onmessage = (event) => {
          if (cancelled) return;
          try {
            const payload = JSON.parse(event.data as string);
            const k = payload?.k;
            if (!k) return;
            const tickCandle: CandleData = {
              time: Math.floor(Number(k.t) / 1000),
              open: Number(k.o),
              high: Number(k.h),
              low: Number(k.l),
              close: Number(k.c),
              volume: Number(k.v),
            };
            applyLiveTick(tickCandle);
          } catch {
            // ignore malformed WS frame
          }
        };
        ws.onerror = () => {
          wsConnected = false;
        };
        ws.onclose = () => {
          wsConnected = false;
        };
      } catch {
        wsConnected = false;
      }
    }

    const pollIntervalMs = activeType === 'crypto' ? 3000 : 2000;
    const pollTimer = setInterval(async () => {
      if (cancelled || wsConnected) return;
      try {
        const res = await fetch(
          `/api/market/tick?symbol=${encodeURIComponent(activeSymbol)}&timeframe=${encodeURIComponent(timeframe)}&type=${activeType}`,
          { cache: 'no-store' }
        );
        if (!res.ok || cancelled) return;
        const json = (await res.json()) as {
          tick: {
            symbol: string;
            source: 'live' | 'simulated';
            candle: CandleData;
            prevClose: number;
          } | null;
        };
        if (json.tick && !cancelled) {
          applyLiveTick(json.tick.candle, json.tick.prevClose);
        }
      } catch {
        // ignore transient poll error
      }
    }, pollIntervalMs);

    return () => {
      cancelled = true;
      clearInterval(pollTimer);
      if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
        ws.close();
      }
    };
  }, [activeSymbol, activeType, timeframe, candles.length, applyLiveTick]);

  // Fetch watchlist quotes
  const refreshQuotes = useCallback(async (itemsToFetch?: WatchlistItem[]) => {
    const target = itemsToFetch ?? watchlist;
    if (target.length === 0) return;
    setRefreshingQuotes(true);
    try {
      const symbolsParam = target.map((i) => i.symbol).join(',');
      const res = await fetch(`/api/quotes?symbols=${encodeURIComponent(symbolsParam)}`);
      if (!res.ok) return;
      const json = (await res.json()) as {
        quotes: {
          symbol: string;
          price: number;
          change: number;
          changePercent: number;
        }[];
      };
      const quoteBySymbol = new Map(json.quotes.map((q) => [q.symbol, q]));
      setWatchlist((prev) =>
        prev.map((item) => {
          const q = quoteBySymbol.get(item.symbol);
          return q
            ? {
                ...item,
                price: q.price,
                change: q.change,
                changePercent: q.changePercent,
              }
            : item;
        })
      );
    } catch {
      // ignore
    } finally {
      setRefreshingQuotes(false);
    }
  }, [watchlist]);

  // Initial quote fetch + 10s background refresh once watchlist is loaded
  useEffect(() => {
    if (!watchlistLoaded) return;
    const timer = setTimeout(() => {
      refreshQuotes();
    }, 0);
    const interval = setInterval(() => {
      refreshQuotes();
    }, 10000);
    return () => {
      clearTimeout(timer);
      clearInterval(interval);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [watchlistLoaded]);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
        return;
      }

      if (isInput) return;

      const key = e.key.toLowerCase();

      // Alt shortcuts for the line tools
      if (e.altKey) {
        const altTool =
          key === 't'
            ? 'trendline'
            : key === 'h'
              ? 'horizontal'
              : key === 'j'
                ? 'horizontalRay'
                : key === 'v'
                  ? 'vertical'
                  : key === 'c'
                    ? 'crossline'
                    : null;
        if (altTool) {
          e.preventDefault();
          setActiveTool(altTool);
          return;
        }
      }

      if (e.key === 'Escape') {
        setActiveTool('cursor');
        setSelectedDrawingId(null);
        setSearchOpen(false);
      } else if (key === 'r') {
        setActiveTool('ruler');
      } else if (key === 't') {
        setActiveTool('trendline');
      } else if (key === 'y') {
        setActiveTool('ray');
      } else if (key === 'h') {
        setActiveTool('horizontal');
      } else if (key === 'v') {
        setActiveTool('vertical');
      } else if (key === 'c') {
        setActiveTool('crossline');
      } else if (key === 'i') {
        setActiveTool('infoLine');
      } else if (key === 'e') {
        setActiveTool('extendedLine');
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedDrawingId) {
        setDrawingsMap((prev) => ({
          ...prev,
          [drawingKey]: (prev[drawingKey] ?? []).filter((d) => d.id !== selectedDrawingId),
        }));
        setSelectedDrawingId(null);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [drawingKey, selectedDrawingId]);

  const handleSelectSymbol = (item: WatchlistItem) => {
    historyGenerationRef.current++;
    historyLoadingRef.current = false;
    oldestTimeRef.current = null;
    setLoadingHistory(false);
    setHasMoreHistory(true);
    setActiveSymbol(item.symbol);
    setActiveType(item.type);
    setSelectedDrawingId(null);
  };

  const handleAddToWatchlist = (item: WatchlistItem) => {
    setWatchlist((prev) => {
      if (prev.some((existing) => existing.symbol === item.symbol)) {
        return prev;
      }
      const next = [item, ...prev];
      refreshQuotes([item]);
      return next;
    });
  };

  const handleRemoveFromWatchlist = (symbol: string) => {
    setWatchlist((prev) => prev.filter((item) => item.symbol !== symbol));
  };

  // Move the item at `fromIndex` so it ends up at `toIndex` (splice semantics).
  const handleReorderWatchlist = useCallback((fromIndex: number, toIndex: number) => {
    setWatchlist((prev) => {
      if (
        fromIndex === toIndex ||
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= prev.length ||
        toIndex > prev.length - 1
      ) {
        return prev;
      }
      const next = [...prev];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return next;
    });
  }, []);

  const handleAddDrawing = (drawing: Drawing) => {
    setDrawingsMap((prev) => ({
      ...prev,
      [drawingKey]: [...(prev[drawingKey] ?? []), drawing],
    }));
  };

  // Live update while a drawing's anchor point (or its whole body) is dragged
  const handleUpdateDrawing = useCallback(
    (drawing: Drawing) => {
      setDrawingsMap((prev) => {
        const list = prev[drawingKey] ?? [];
        if (!list.some((d) => d.id === drawing.id)) return prev;
        return {
          ...prev,
          [drawingKey]: list.map((d) => (d.id === drawing.id ? drawing : d)),
        };
      });
    },
    [drawingKey]
  );

  const handleUndoDrawing = () => {
    setDrawingsMap((prev) => {
      const list = prev[drawingKey] ?? [];
      if (list.length === 0) return prev;
      return {
        ...prev,
        [drawingKey]: list.slice(0, -1),
      };
    });
    setSelectedDrawingId(null);
  };

  const handleDeleteSelected = () => {
    if (!selectedDrawingId) return;
    setDrawingsMap((prev) => ({
      ...prev,
      [drawingKey]: (prev[drawingKey] ?? []).filter((d) => d.id !== selectedDrawingId),
    }));
    setSelectedDrawingId(null);
  };

  const handleClearDrawings = () => {
    setDrawingsMap((prev) => ({
      ...prev,
      [drawingKey]: [],
    }));
    setSelectedDrawingId(null);
  };

  const watchlistSet = useMemo(
    () => new Set(watchlist.map((w) => w.symbol)),
    [watchlist]
  );

  return (
    <div className="flex h-screen w-screen flex-col bg-[#131722] overflow-hidden">
      <TopToolbar
        symbol={activeSymbol}
        assetType={activeType}
        timeframe={timeframe}
        chartStyle={chartStyle}
        lastPrice={lastPrice}
        change={change}
        changePercent={changePercent}
        dataSource={dataSource}
        loading={loadingChart}
        showVolume={showVolume}
        showSMA20={showSMA20}
        showEMA50={showEMA50}
        showBB={showBB}
        onOpenSearch={() => setSearchOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        onTimeframeChange={(tf) => {
          historyGenerationRef.current++;
          historyLoadingRef.current = false;
          oldestTimeRef.current = null;
          setLoadingHistory(false);
          setTimeframe(tf);
        }}
        onChartStyleChange={setChartStyle}
        onToggleVolume={() => setShowVolume((v) => !v)}
        onToggleSMA20={() => setShowSMA20((v) => !v)}
        onToggleEMA50={() => setShowEMA50((v) => !v)}
        onToggleBB={() => setShowBB((v) => !v)}
        onRefresh={fetchChartData}
      />

      <div className="flex flex-1 min-h-0">
        <DrawingToolbar
          activeTool={activeTool}
          drawingsCount={currentDrawings.length}
          hasSelection={selectedDrawingId !== null}
          onSelectTool={setActiveTool}
          onUndo={handleUndoDrawing}
          onDeleteSelected={handleDeleteSelected}
          onClearAll={handleClearDrawings}
        />

        <main className="relative flex-1 min-w-0 min-h-0">
          <TradingChart
            symbol={activeSymbol}
            timeframe={timeframe}
            candles={candles}
            liveCandle={liveCandle}
            extendedLine={extendedLine}
            loadingHistory={loadingHistory}
            hasMoreHistory={hasMoreHistory}
            onLoadMoreHistory={loadMoreHistory}
            theme={settings.theme}
            fontStack={FONT_FAMILY_STACKS[settings.fontFamily]}
            chartStyle={chartStyle}
            activeTool={activeTool}
            drawColor={drawColor}
            showVolume={showVolume}
            showSMA20={showSMA20}
            showEMA50={showEMA50}
            showBB={showBB}
            preMarketPrice={session?.preMarket?.price ?? null}
            postMarketPrice={session?.afterHours?.price ?? null}
            marketState={session?.state ?? null}
            drawings={currentDrawings}
            selectedDrawingId={selectedDrawingId}
            onSelectDrawing={(id) => {
              setDrawingBarPos(null);
              setSelectedDrawingId(id);
            }}
            onAddDrawing={handleAddDrawing}
            onUpdateDrawing={handleUpdateDrawing}
            onToolComplete={() => setActiveTool('cursor')}
            onSelectionPosition={setDrawingBarPos}
          />
          {selectedDrawing && drawingBarPos && (
            <DrawingSettingsBar
              key={selectedDrawing.id}
              initialPosition={drawingBarPos ?? { x: 62, y: 60 }}
              drawing={selectedDrawing}
              onChange={handleUpdateDrawing}
              onDelete={handleDeleteSelected}
              onDeselect={() => setSelectedDrawingId(null)}
            />
          )}
        </main>

        <aside
          className="relative flex shrink-0 flex-col border-l border-[#2a2e39]"
          style={{ width: sidebarWidth }}
        >
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize watchlist panel"
            onPointerDown={startSidebarResize}
            title="Drag to resize panel"
            className="group absolute -left-1 top-0 z-30 h-full w-2 cursor-ew-resize"
          >
            <div className="mx-auto h-full w-px bg-transparent transition-colors group-hover:bg-[#2962ff]" />
          </div>
          <div className="min-h-0 flex-1">
            <WatchlistPanel
              items={watchlist}
              activeSymbol={activeSymbol}
              onSelectSymbol={handleSelectSymbol}
              onRemoveSymbol={handleRemoveFromWatchlist}
              onReorderItems={handleReorderWatchlist}
              onRefreshQuotes={() => refreshQuotes()}
              onOpenSearch={() => setSearchOpen(true)}
              refreshingQuotes={refreshingQuotes}
            />
          </div>
          <MarketDetailsPanel
            session={session}
            stats={stats}
            name={watchlist.find((item) => item.symbol === activeSymbol)?.name}
            logo={watchlist.find((item) => item.symbol === activeSymbol)?.logo}
            logoColor={watchlist.find((item) => item.symbol === activeSymbol)?.logoColor}
            category={watchlist.find((item) => item.symbol === activeSymbol)?.category}
            exchange={watchlist.find((item) => item.symbol === activeSymbol)?.exchange}
            lastPrice={lastPrice}
            change={change}
            changePercent={changePercent}
            loading={loadingChart}
          />
        </aside>
      </div>

      <SettingsModal
        open={settingsOpen}
        settings={settings}
        onChange={setSettings}
        onClose={() => setSettingsOpen(false)}
      />

      <SymbolSearchModal
        open={searchOpen}
        watchlistSymbols={watchlistSet}
        onClose={() => setSearchOpen(false)}
        onSelectSymbol={handleSelectSymbol}
        onAddToWatchlist={handleAddToWatchlist}
      />
    </div>
  );
}
