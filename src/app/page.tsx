'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import TopToolbar from '@/components/TopToolbar';
import DrawingToolbar from '@/components/DrawingToolbar';
import DrawingSettingsBar from '@/components/DrawingSettingsBar';
import DrawingLayersPanel from '@/components/DrawingLayersPanel';
import TradingChart from '@/components/TradingChart';
import WatchlistPanel from '@/components/WatchlistPanel';
import MarketDetailsPanel from '@/components/MarketDetailsPanel';
import SettingsModal from '@/components/SettingsModal';
import SymbolSearchModal from '@/components/SymbolSearchModal';
import TradingBottomDrawer from '@/components/TradingBottomDrawer';
import EventsCalendarModal from '@/components/EventsCalendarModal';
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
  MarketEventsResponse,
  NamedWatchlist,
  PaperPosition,
  PriceAlert,
  Timeframe,
  WatchlistItem,
} from '@/types/trading';
import { DEFAULT_WATCHLIST, formatCryptoSymbolForBinance, formatPrice } from '@/lib/symbols';
import { shouldTriggerAlert } from '@/lib/tradingHelpers';
import { filterEconomicEvents } from '@/lib/eventCalendar';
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
const NAMED_WATCHLISTS_KEY = 'openview_watchlists_v1';
const ACTIVE_WATCHLIST_KEY = 'openview_active_watchlist_v1';
const WATCHLIST_DEFAULTS_V2_KEY = 'openview_watchlist_defaults_v2';
const WATCHLIST_META_V3_KEY = 'openview_watchlist_meta_v3';
const WATCHLIST_DEFAULTS_V4_KEY = 'openview_watchlist_defaults_v4';
const WATCHLIST_META_V5_KEY = 'openview_watchlist_meta_v5';
const WATCHLIST_META_V6_KEY = 'openview_watchlist_meta_v6';
const DRAWINGS_STORAGE_KEY = 'openview_drawings_v1';
const DRAWING_PREFS_KEY = 'openview_drawing_prefs_v1';
const ALERTS_STORAGE_KEY = 'openview_alerts_v1';
const PAPER_POSITIONS_KEY = 'openview_paper_positions_v1';
const EVENT_MARKERS_KEY = 'openview_event_markers_v1';
const SIDEBAR_WIDTH_KEY = 'openview_sidebar_width_v1';
const SIDEBAR_WIDTH_V2_KEY = 'openview_sidebar_width_v2';
const INDICATORS_STORAGE_KEY = 'openview_indicators_v1';
const DEFAULT_SIDEBAR_WIDTH = 320;
const MIN_SIDEBAR_WIDTH = 260;
const MAX_SIDEBAR_WIDTH = 560;

// Clamp the sidebar so the chart keeps a minimum usable width on narrow screens.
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
  // Watchlist state; skipWatchlistSyncRef suppresses the sync effect when switching/creating lists so their items aren't written back to the list just left.
  const [watchlist, setWatchlist] = useState<WatchlistItem[]>(DEFAULT_WATCHLIST);
  const [watchlists, setWatchlists] = useState<NamedWatchlist[]>([]);
  const [activeWatchlistId, setActiveWatchlistId] = useState('default');
  const skipWatchlistSyncRef = useRef(false);
  const [watchlistLoaded, setWatchlistLoaded] = useState(false);
  const [sidebarWidth, setSidebarWidth] = useState(DEFAULT_SIDEBAR_WIDTH);
  // Gates persistence until the saved width has been restored (avoids writing the default first).
  const sidebarRestoredRef = useRef(false);

  const [activeSymbol, setActiveSymbol] = useState<string>('AAPL');
  const [activeType, setActiveType] = useState<AssetType>('stock');
  const [timeframe, setTimeframe] = useState<Timeframe>('1D');
  const [chartStyle, setChartStyle] = useState<ChartStyle>('candles');

  // Overlay indicator toggles; indicatorsRestoredRef gates persistence until saved values load.
  const [showVolume, setShowVolume] = useState(true);
  const [showSMA20, setShowSMA20] = useState(false);
  const [showEMA50, setShowEMA50] = useState(false);
  const [showBB, setShowBB] = useState(false);
  const [showRSI, setShowRSI] = useState(false);
  const indicatorsRestoredRef = useRef(false);

  // Drawing state: per-symbol/timeframe maps plus ref-backed undo/redo and action callbacks for keyboard shortcuts.
  const [activeTool, setActiveTool] = useState<DrawingTool>('cursor');
  // New drawings start blue; per-drawing colors are set from the selection bar.
  const drawColor = '#2962ff';
  const [drawingsMap, setDrawingsMap] = useState<Record<string, Drawing[]>>({});
  const [selectedDrawingId, setSelectedDrawingId] = useState<string | null>(null);
  const [drawingBarPos, setDrawingBarPos] = useState<{ x: number; y: number } | null>(null);
  const [magnetEnabled, setMagnetEnabled] = useState(false);
  const [drawingsVisible, setDrawingsVisible] = useState(true);
  const [shareDrawingsAcrossTimeframes, setShareDrawingsAcrossTimeframes] = useState(false);
  const [layersOpen, setLayersOpen] = useState(false);
  const drawingHistoryRef = useRef<{
    past: Record<string, Drawing[]>[];
    future: Record<string, Drawing[]>[];
  }>({ past: [], future: [] });
  const undoActionRef = useRef<() => void>(() => {});
  const redoActionRef = useRef<() => void>(() => {});
  const deleteSelectedRef = useRef<() => void>(() => {});

  // Chart data and live-price state; prevCloseRef anchors change math and the history refs keep paginated loads from mixing symbols/timeframes.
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
  // Alerts and paper positions; tradingRestoredRef prevents overwriting storage with empty defaults before restore.
  const [alerts, setAlerts] = useState<PriceAlert[]>([]);
  const [positions, setPositions] = useState<PaperPosition[]>([]);
  const [alertToast, setAlertToast] = useState<string | null>(null);
  const tradingRestoredRef = useRef(false);

  // Timestamped economic/earnings events for the active symbol
  const [eventsData, setEventsData] = useState<MarketEventsResponse | null>(null);
  const [eventsLoading, setEventsLoading] = useState(false);
  const [eventsError, setEventsError] = useState<string | null>(null);
  const [eventsOpen, setEventsOpen] = useState(false);
  const [showEventMarkers, setShowEventMarkers] = useState(true);
  // Monotonic id so a slow events response can't overwrite data for a newer symbol/type.
  const eventsRequestRef = useRef(0);

  // Drawings are keyed by symbol alone (shared) or by symbol + timeframe, per the preference.
  const drawingKey = shareDrawingsAcrossTimeframes ? activeSymbol : `${activeSymbol}:${timeframe}`;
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
        // Named watchlists (newer builds); migrate the legacy single list once.
        try {
          const rawLists = localStorage.getItem(NAMED_WATCHLISTS_KEY);
          if (rawLists) {
            const parsedLists = JSON.parse(rawLists) as NamedWatchlist[];
            if (
              Array.isArray(parsedLists) &&
              parsedLists.length > 0 &&
              parsedLists.every((list) => typeof list.id === 'string' && Array.isArray(list.items))
            ) {
              setWatchlists(parsedLists);
              const savedActive = localStorage.getItem(ACTIVE_WATCHLIST_KEY);
              if (savedActive && parsedLists.some((list) => list.id === savedActive)) {
                setActiveWatchlistId(savedActive);
                const activeItems = parsedLists.find((list) => list.id === savedActive)?.items;
                if (activeItems && activeItems.length > 0) loadedWatchlist = activeItems;
              }
            }
          } else {
            setWatchlists([{ id: 'default', name: 'Default', items: loadedWatchlist }]);
          }
        } catch {
          setWatchlists([{ id: 'default', name: 'Default', items: loadedWatchlist }]);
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

  // Keep the active named list in sync with the visible rows.
  useEffect(() => {
    if (!watchlistLoaded || skipWatchlistSyncRef.current) {
      skipWatchlistSyncRef.current = false;
      return;
    }
    const stripped = watchlist.map(
      ({ symbol, name, type, exchange, logo, logoColor, category }) => ({
        symbol,
        name,
        type,
        exchange,
        logo,
        logoColor,
        category,
      })
    );
    setWatchlists((prev) =>
      prev.map((list) =>
        list.id === activeWatchlistId ? { ...list, items: stripped } : list
      )
    );
  }, [watchlist, watchlistLoaded, activeWatchlistId]);

  // Persist named lists and the active selection once the watchlist has loaded.
  useEffect(() => {
    if (!watchlistLoaded || watchlists.length === 0) return;
    try {
      localStorage.setItem(NAMED_WATCHLISTS_KEY, JSON.stringify(watchlists));
      localStorage.setItem(ACTIVE_WATCHLIST_KEY, activeWatchlistId);
    } catch {
      // ignore
    }
  }, [watchlists, activeWatchlistId, watchlistLoaded]);

  // Persist drawings
  useEffect(() => {
    if (!watchlistLoaded) return;
    try {
      localStorage.setItem(DRAWINGS_STORAGE_KEY, JSON.stringify(drawingsMap));
    } catch {
      // ignore
    }
  }, [drawingsMap, watchlistLoaded]);

  // Drawing preferences (magnet, visibility, cross-timeframe sharing)
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      try {
        const raw = localStorage.getItem(DRAWING_PREFS_KEY);
        if (raw) {
          const saved = JSON.parse(raw) as {
            magnet?: boolean;
            visible?: boolean;
            share?: boolean;
          };
          if (typeof saved.magnet === 'boolean') setMagnetEnabled(saved.magnet);
          if (typeof saved.visible === 'boolean') setDrawingsVisible(saved.visible);
          if (typeof saved.share === 'boolean') setShareDrawingsAcrossTimeframes(saved.share);
        }
      } catch {
        // ignore
      }
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  // Persist drawing preferences once they have been restored.
  useEffect(() => {
    try {
      localStorage.setItem(
        DRAWING_PREFS_KEY,
        JSON.stringify({
          magnet: magnetEnabled,
          visible: drawingsVisible,
          share: shareDrawingsAcrossTimeframes,
        })
      );
    } catch {
      // ignore
    }
  }, [magnetEnabled, drawingsVisible, shareDrawingsAcrossTimeframes]);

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
            rsi?: unknown;
          };
          if (typeof saved.volume === 'boolean') setShowVolume(saved.volume);
          if (typeof saved.sma20 === 'boolean') setShowSMA20(saved.sma20);
          if (typeof saved.ema50 === 'boolean') setShowEMA50(saved.ema50);
          if (typeof saved.bb === 'boolean') setShowBB(saved.bb);
          if (typeof saved.rsi === 'boolean') setShowRSI(saved.rsi);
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
        JSON.stringify({ volume: showVolume, sma20: showSMA20, ema50: showEMA50, bb: showBB, rsi: showRSI })
      );
    } catch {
      // ignore
    }
  }, [showVolume, showSMA20, showEMA50, showBB, showRSI]);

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

  // Apply appearance settings to the document root whenever they change.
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

  // Pointer-driven resize: drag listeners live on window and are removed on release.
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

  // Reload chart data on symbol/timeframe changes; `cancelled` discards responses from a stale selection.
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

  // Timestamped events: economic calendar for every asset class, earnings for stocks
  const loadEvents = useCallback(async () => {
    const requestId = ++eventsRequestRef.current;
    setEventsLoading(true);
    try {
      const params = new URLSearchParams({ symbol: activeSymbol, type: activeType });
      const res = await fetch(`/api/market/events?${params.toString()}`);
      if (!res.ok) throw new Error('events request failed');
      const payload = (await res.json()) as MarketEventsResponse;
      if (requestId !== eventsRequestRef.current) return;
      setEventsData(payload);
      setEventsError(null);
    } catch {
      if (requestId === eventsRequestRef.current) {
        setEventsError('Unable to load the event calendar right now.');
      }
    } finally {
      if (requestId === eventsRequestRef.current) setEventsLoading(false);
    }
  }, [activeSymbol, activeType]);

  // Load events immediately and refresh them every 5 minutes for the active symbol/type.
  useEffect(() => {
    loadEvents();
    const timer = window.setInterval(loadEvents, 5 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [loadEvents]);

  // Restore the "show markers on chart" preference.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      try {
        if (localStorage.getItem(EVENT_MARKERS_KEY) === '0') setShowEventMarkers(false);
      } catch {
        // ignore
      }
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  // Persist the event-marker visibility preference.
  useEffect(() => {
    try {
      localStorage.setItem(EVENT_MARKERS_KEY, showEventMarkers ? '1' : '0');
    } catch {
      // ignore
    }
  }, [showEventMarkers]);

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

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redoActionRef.current();
        else undoActionRef.current();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redoActionRef.current();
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
        deleteSelectedRef.current();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [drawingKey, selectedDrawingId]);

  // Reset history paging guards when the chart switches symbols so stale bars aren't prepended.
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

  // Named-list management; skipWatchlistSyncRef keeps the sync effect from writing the newly shown items into the list we just left.
  const handleSwitchWatchlist = (id: string) => {
    const target = watchlists.find((list) => list.id === id);
    if (!target || id === activeWatchlistId) return;
    skipWatchlistSyncRef.current = true;
    setActiveWatchlistId(id);
    setWatchlist(target.items);
    setSelectedDrawingId(null);
  };

  const handleCreateWatchlist = (name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const id = `wl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setWatchlists((prev) => [...prev, { id, name: trimmed, items: [] }]);
    skipWatchlistSyncRef.current = true;
    setActiveWatchlistId(id);
    setWatchlist([]);
  };

  const handleRenameWatchlist = (id: string, name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    setWatchlists((prev) =>
      prev.map((list) => (list.id === id ? { ...list, name: trimmed } : list))
    );
  };

  const handleDeleteWatchlist = (id: string) => {
    if (watchlists.length <= 1) return;
    const remaining = watchlists.filter((list) => list.id !== id);
    setWatchlists(remaining);
    if (id === activeWatchlistId) {
      skipWatchlistSyncRef.current = true;
      setActiveWatchlistId(remaining[0].id);
      setWatchlist(remaining[0].items);
    }
  };

  const handleExportWatchlists = () => {
    const payload = JSON.stringify(
      { version: 1, watchlists, activeWatchlistId },
      null,
      2
    );
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'openview-watchlists.json';
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const handleImportWatchlists = (file: File) => {
    file.text().then((text) => {
      try {
        const parsed = JSON.parse(text) as {
          watchlists?: NamedWatchlist[];
          activeWatchlistId?: string;
        };
        if (
          !Array.isArray(parsed.watchlists) ||
          parsed.watchlists.length === 0 ||
          !parsed.watchlists.every(
            (list) => typeof list.id === 'string' && typeof list.name === 'string' && Array.isArray(list.items)
          )
        ) {
          return;
        }
        setWatchlists(parsed.watchlists);
        const nextActive = parsed.watchlists.some((l) => l.id === parsed.activeWatchlistId)
          ? (parsed.activeWatchlistId as string)
          : parsed.watchlists[0].id;
        skipWatchlistSyncRef.current = true;
        setActiveWatchlistId(nextActive);
        setWatchlist(parsed.watchlists.find((l) => l.id === nextActive)?.items ?? []);
      } catch {
        // ignore invalid files
      }
    });
  };

  // Snapshot drawings onto the undo stack (capped at 60) and clear the redo stack.
  const recordDrawingHistory = (map: Record<string, Drawing[]>) => {
    const past = drawingHistoryRef.current.past;
    past.push(map);
    if (past.length > 60) past.shift();
    drawingHistoryRef.current.future = [];
  };

  const handleAddDrawing = useCallback(
    (drawing: Drawing) => {
      setDrawingsMap((prev) => {
        recordDrawingHistory(prev);
        return {
          ...prev,
          [drawingKey]: [...(prev[drawingKey] ?? []), drawing],
        };
      });
    },
    [drawingKey]
  );

  // Live update while a drawing's anchor point (or its whole body) is dragged
  const handleUpdateDrawing = useCallback(
    (drawing: Drawing) => {
      setDrawingsMap((prev) => {
        const list = prev[drawingKey] ?? [];
        const old = list.find((d) => d.id === drawing.id);
        if (!old) return prev;
        // Style/lock/visibility changes are undoable; continuous point drags
        // are not (they would flood the history stack).
        const pointsChanged =
          JSON.stringify(old.points) !== JSON.stringify(drawing.points);
        if (!pointsChanged) recordDrawingHistory(prev);
        return {
          ...prev,
          [drawingKey]: list.map((d) => (d.id === drawing.id ? drawing : d)),
        };
      });
    },
    [drawingKey]
  );

  const applyDrawingSnapshot = useCallback((snapshot: Record<string, Drawing[]>) => {
    setDrawingsMap(snapshot);
    setSelectedDrawingId(null);
  }, []);

  // Undo/redo move snapshots between the past and future stacks.
  const handleUndoDrawing = useCallback(() => {
    const { past, future } = drawingHistoryRef.current;
    const previous = past.pop();
    if (!previous) return;
    future.push(drawingsMap);
    applyDrawingSnapshot(previous);
  }, [drawingsMap, applyDrawingSnapshot]);

  const handleRedoDrawing = useCallback(() => {
    const { past, future } = drawingHistoryRef.current;
    const next = future.pop();
    if (!next) return;
    past.push(drawingsMap);
    applyDrawingSnapshot(next);
  }, [drawingsMap, applyDrawingSnapshot]);

  const handleDeleteDrawing = useCallback(
    (id: string) => {
      setDrawingsMap((prev) => {
        recordDrawingHistory(prev);
        return {
          ...prev,
          [drawingKey]: (prev[drawingKey] ?? []).filter((d) => d.id !== id),
        };
      });
      if (selectedDrawingId === id) setSelectedDrawingId(null);
    },
    [drawingKey, selectedDrawingId]
  );

  const handleDeleteSelected = useCallback(() => {
    if (!selectedDrawingId) return;
    handleDeleteDrawing(selectedDrawingId);
  }, [selectedDrawingId, handleDeleteDrawing]);

  const handleClearDrawings = useCallback(() => {
    setDrawingsMap((prev) => {
      recordDrawingHistory(prev);
      return { ...prev, [drawingKey]: [] };
    });
    setSelectedDrawingId(null);
  }, [drawingKey]);

  const handleToggleDrawingHidden = useCallback(
    (id: string) => {
      setDrawingsMap((prev) => {
        recordDrawingHistory(prev);
        return {
          ...prev,
          [drawingKey]: (prev[drawingKey] ?? []).map((d) =>
            d.id === id ? { ...d, hidden: !d.hidden } : d
          ),
        };
      });
      if (selectedDrawingId === id) setSelectedDrawingId(null);
    },
    [drawingKey, selectedDrawingId]
  );

  // Keep ref-backed action callbacks current so global keyboard shortcuts hit the latest handlers.
  useEffect(() => {
    undoActionRef.current = handleUndoDrawing;
    redoActionRef.current = handleRedoDrawing;
    deleteSelectedRef.current = handleDeleteSelected;
  }, [handleUndoDrawing, handleRedoDrawing, handleDeleteSelected]);

  const watchlistSet = useMemo(
    () => new Set(watchlist.map((w) => w.symbol)),
    [watchlist]
  );

  // Restore and persist alerts & paper positions
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      try {
        const rawAlerts = localStorage.getItem(ALERTS_STORAGE_KEY);
        if (rawAlerts) {
          const parsed = JSON.parse(rawAlerts) as PriceAlert[];
          if (Array.isArray(parsed)) setAlerts(parsed);
        }
        const rawPositions = localStorage.getItem(PAPER_POSITIONS_KEY);
        if (rawPositions) {
          const parsed = JSON.parse(rawPositions) as PaperPosition[];
          if (Array.isArray(parsed)) setPositions(parsed);
        }
      } catch {
        // ignore
      } finally {
        tradingRestoredRef.current = true;
      }
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (!tradingRestoredRef.current) return;
    try {
      localStorage.setItem(ALERTS_STORAGE_KEY, JSON.stringify(alerts));
    } catch {
      // ignore
    }
  }, [alerts]);

  useEffect(() => {
    if (!tradingRestoredRef.current) return;
    try {
      localStorage.setItem(PAPER_POSITIONS_KEY, JSON.stringify(positions));
    } catch {
      // ignore
    }
  }, [positions]);

  // Merge watchlist quotes with the active symbol's live price for alert/position evaluation.
  const priceLookup = useMemo(() => {
    const map: Record<string, number> = {};
    for (const item of watchlist) {
      if (item.price !== undefined && item.price > 0) map[item.symbol] = item.price;
    }
    if (lastPrice > 0) map[activeSymbol] = lastPrice;
    return map;
  }, [watchlist, activeSymbol, lastPrice]);

  // Evaluate active alerts whenever prices update
  useEffect(() => {
    if (alerts.length === 0) return;
    const triggeredMessages: string[] = [];
    const now = Date.now();
    let changed = false;

    const next = alerts.map((alert) => {
      const px = priceLookup[alert.symbol];
      if (px !== undefined && shouldTriggerAlert(alert, px)) {
        changed = true;
        triggeredMessages.push(
          `${alert.symbol} crossed ${alert.direction} ${formatPrice(alert.price)} (now ${formatPrice(px)})`
        );
        return { ...alert, triggeredAt: now };
      }
      return alert;
    });

    if (changed) {
      const frame = requestAnimationFrame(() => {
        setAlerts(next);
        const msg = triggeredMessages[0];
        if (msg) {
          setAlertToast(msg);
          if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
            new Notification('OpenView Price Alert', { body: msg });
          }
        }
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [alerts, priceLookup]);

  // Auto-dismiss an alert toast after 6 seconds.
  useEffect(() => {
    if (!alertToast) return;
    const timer = window.setTimeout(() => setAlertToast(null), 6000);
    return () => window.clearTimeout(timer);
  }, [alertToast]);

  // Create an alert, inferring its direction when omitted and requesting notification permission once.
  const handleCreateAlert = useCallback(
    (symbol: string, price: number, direction?: 'above' | 'below') => {
      const current = priceLookup[symbol] ?? price;
      const resolvedDirection = direction ?? (price >= current ? 'above' : 'below');
      const next: PriceAlert = {
        id: `alert-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        symbol,
        price,
        direction: resolvedDirection,
        createdAt: Date.now(),
      };
      setAlerts((prev) => [next, ...prev]);
      if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
        Notification.requestPermission().catch(() => {});
      }
    },
    [priceLookup]
  );

  const handleDeleteAlert = useCallback((id: string) => {
    setAlerts((prev) => prev.filter((a) => a.id !== id));
  }, []);

  const handleOpenPosition = useCallback(
    (input: {
      symbol: string;
      side: 'long' | 'short';
      quantity: number;
      entry: number;
      stop: number | null;
      target: number | null;
    }) => {
      const next: PaperPosition = {
        id: `pos-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        ...input,
        openedAt: Date.now(),
      };
      setPositions((prev) => [next, ...prev]);
    },
    []
  );

  const handleClosePosition = useCallback((id: string) => {
    setPositions((prev) => prev.filter((p) => p.id !== id));
  }, []);

  const activeSymbolAlerts = useMemo(
    () => alerts.filter((a) => a.symbol === activeSymbol),
    [alerts, activeSymbol]
  );

  const activeSymbolPositions = useMemo(
    () => positions.filter((p) => p.symbol === activeSymbol),
    [positions, activeSymbol]
  );

  // Count only untriggered alerts per symbol for watchlist badges.
  const alertCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const a of alerts) {
      if (!a.triggeredAt) counts[a.symbol] = (counts[a.symbol] ?? 0) + 1;
    }
    return counts;
  }, [alerts]);

  // Events from a previous symbol must never leak onto the new chart while the
  // next payload is still in flight.
  const activeEvents =
    eventsData && eventsData.symbol === activeSymbol && eventsData.assetType === activeType
      ? eventsData
      : null;

  // Count notable economic and earnings events in the next 7 days for the toolbar badge.
  const upcomingEventCount = useMemo(() => {
    if (!activeEvents) return 0;
    const horizon = 7 * 86_400;
    const notable = filterEconomicEvents(activeEvents.economic, {
      from: activeEvents.generatedAt,
      to: activeEvents.generatedAt + horizon,
      minImpact: 'medium',
    }).length;
    const earnings = activeEvents.earnings.filter(
      (report) => report.upcoming && report.reportDate <= activeEvents.generatedAt + horizon
    ).length;
    return notable + earnings;
  }, [activeEvents]);

  const chartEconomicEvents = showEventMarkers ? activeEvents?.economic ?? [] : [];
  const chartEarningsEvents = showEventMarkers ? activeEvents?.earnings ?? [] : [];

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
        showRSI={showRSI}
        upcomingEventCount={upcomingEventCount}
        eventMarkersVisible={showEventMarkers}
        eventsLoading={eventsLoading}
        onOpenEvents={() => setEventsOpen(true)}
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
        onToggleRSI={() => setShowRSI((v) => !v)}
        onRefresh={fetchChartData}
      />

      <div className="flex flex-1 min-h-0">
        <DrawingToolbar
          activeTool={activeTool}
          drawingsCount={currentDrawings.length}
          hasSelection={selectedDrawingId !== null}
          magnetEnabled={magnetEnabled}
          drawingsVisible={drawingsVisible}
          layersOpen={layersOpen}
          shareDrawingsAcrossTimeframes={shareDrawingsAcrossTimeframes}
          onToggleMagnet={() => setMagnetEnabled((v) => !v)}
          onToggleDrawingsVisible={() => setDrawingsVisible((v) => !v)}
          onToggleLayers={() => setLayersOpen((v) => !v)}
          onToggleShareDrawings={() => setShareDrawingsAcrossTimeframes((v) => !v)}
          onSelectTool={setActiveTool}
          onUndo={handleUndoDrawing}
          onRedo={handleRedoDrawing}
          onDeleteSelected={handleDeleteSelected}
          onClearAll={handleClearDrawings}
        />

        <div className="flex flex-1 flex-col min-w-0 min-h-0">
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
              showRSI={showRSI}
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
              magnetEnabled={magnetEnabled}
              drawingsVisible={drawingsVisible}
              alerts={activeSymbolAlerts}
              positions={activeSymbolPositions}
              economicEvents={chartEconomicEvents}
              earningsEvents={chartEarningsEvents}
              onOpenCalendar={() => setEventsOpen(true)}
              onCreateAlert={(price) => handleCreateAlert(activeSymbol, price)}
              onQuickOrder={(side, price) =>
                handleOpenPosition({
                  symbol: activeSymbol,
                  side,
                  quantity: 1,
                  entry: price,
                  stop: null,
                  target: null,
                })
              }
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
            {alertToast && (
              <div className="absolute right-3 top-3 z-30 flex items-center gap-2 rounded-md border border-[#f59e0b]/50 bg-[#1e222d]/95 px-3 py-2 text-xs text-white shadow-xl">
                <span className="h-2 w-2 rounded-full bg-[#f59e0b]" />
                <span>{alertToast}</span>
                <button
                  type="button"
                  onClick={() => setAlertToast(null)}
                  className="ml-1 text-[#787b86] hover:text-white"
                >
                  ×
                </button>
              </div>
            )}
          </main>
          <TradingBottomDrawer
            activeSymbol={activeSymbol}
            lastPrice={lastPrice}
            priceLookup={priceLookup}
            positions={positions}
            alerts={alerts}
            onOpenPosition={handleOpenPosition}
            onClosePosition={handleClosePosition}
            onCreateAlert={handleCreateAlert}
            onDeleteAlert={handleDeleteAlert}
          />
        </div>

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
              watchlists={watchlists}
              activeWatchlistId={activeWatchlistId}
              onSwitchWatchlist={handleSwitchWatchlist}
              onCreateWatchlist={handleCreateWatchlist}
              onRenameWatchlist={handleRenameWatchlist}
              onDeleteWatchlist={handleDeleteWatchlist}
              onExportWatchlists={handleExportWatchlists}
              onImportWatchlists={handleImportWatchlists}
              onAddAlert={(symbol, price) => handleCreateAlert(symbol, price)}
              alertCounts={alertCounts}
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

      {layersOpen && (
        <DrawingLayersPanel
          drawings={currentDrawings}
          activeId={selectedDrawingId}
          onSelect={(id) => {
            setDrawingBarPos(null);
            setSelectedDrawingId(id);
          }}
          onToggleHidden={handleToggleDrawingHidden}
          onDelete={handleDeleteDrawing}
          onClose={() => setLayersOpen(false)}
        />
      )}

      <SettingsModal
        open={settingsOpen}
        settings={settings}
        onChange={setSettings}
        onClose={() => setSettingsOpen(false)}
      />

      <EventsCalendarModal
        key={`${activeSymbol}-${activeType}`}
        open={eventsOpen}
        symbol={activeSymbol}
        symbolName={watchlist.find((item) => item.symbol === activeSymbol)?.name}
        assetType={activeType}
        data={activeEvents}
        loading={eventsLoading}
        error={eventsError}
        showMarkers={showEventMarkers}
        onToggleMarkers={() => setShowEventMarkers((value) => !value)}
        onRefresh={loadEvents}
        onClose={() => setEventsOpen(false)}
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
