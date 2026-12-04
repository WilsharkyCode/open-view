'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, Download, GripVertical, Pencil, Plus, RefreshCw, Trash2, Upload, X } from 'lucide-react';
import { AssetType, NamedWatchlist, WatchlistItem } from '@/types/trading';
import WatchlistLogo from '@/components/SymbolLogo';
import { formatPrice } from '@/lib/symbols';

/** Format a price change with the same decimals as the instrument's price. */
function formatChange(value: number, price: number): string {
  const absPrice = Math.abs(price);
  const decimals = absPrice >= 1 ? 2 : absPrice > 0 ? 4 : 2;
  const text = Math.abs(value).toFixed(decimals);
  if (Number(text) === 0 && value !== 0) {
    return Math.abs(value).toPrecision(2);
  }
  return text;
}

interface WatchlistPanelProps {
  items: WatchlistItem[];
  activeSymbol: string;
  onSelectSymbol: (item: WatchlistItem) => void;
  onRemoveSymbol: (symbol: string) => void;
  onReorderItems: (fromIndex: number, toIndex: number) => void;
  onRefreshQuotes: () => void;
  onOpenSearch: () => void;
  refreshingQuotes: boolean;
  watchlists: NamedWatchlist[];
  activeWatchlistId: string;
  onSwitchWatchlist: (id: string) => void;
  onCreateWatchlist: (name: string) => void;
  onRenameWatchlist: (id: string, name: string) => void;
  onDeleteWatchlist: (id: string) => void;
  onExportWatchlists: () => void;
  onImportWatchlists: (file: File) => void;
  onAddAlert?: (symbol: string, price: number) => void;
  alertCounts?: Record<string, number>;
}

/** Watchlist sidebar with filters, named lists, drag reordering and quote flashes. */
export default function WatchlistPanel({
  items,
  activeSymbol,
  onSelectSymbol,
  onRemoveSymbol,
  onReorderItems,
  onRefreshQuotes,
  onOpenSearch,
  refreshingQuotes,
  watchlists,
  activeWatchlistId,
  onSwitchWatchlist,
  onCreateWatchlist,
  onRenameWatchlist,
  onDeleteWatchlist,
  onExportWatchlists,
  onImportWatchlists,
  onAddAlert,
  alertCounts = {},
}: WatchlistPanelProps) {
  // Filter tab and named-list menu / import UI state.
  const [filter, setFilter] = useState<'all' | AssetType>('all');
  const [listMenuOpen, setListMenuOpen] = useState(false);
  const [newListName, setNewListName] = useState('');
  const importRef = useRef<HTMLInputElement | null>(null);
  // Track price changes so affected rows can flash green or red briefly.
  const [flashes, setFlashes] = useState<Record<string, 'up' | 'down'>>({});
  const prevPricesRef = useRef<Record<string, number>>({});
  const flashTimersRef = useRef<Record<string, number>>({});
  const quotesInitializedRef = useRef(false);

  // Drag state
  const [dragSymbol, setDragSymbol] = useState<string | null>(null);
  const [dropTargetSymbol, setDropTargetSymbol] = useState<string | null>(null);
  const [dropPosition, setDropPosition] = useState<'above' | 'below' | null>(null);
  const [dropAtEnd, setDropAtEnd] = useState(false);
  // Mirror of dragSymbol for event handlers that can fire before React re-renders.
  const dragSymbolRef = useRef<string | null>(null);
  const dropRef = useRef<{ symbol: string; position: 'above' | 'below' } | null>(null);

  // Only show category tabs that actually have watched symbols, and fall back
  // to "All" when the selected category becomes empty.
  const visibleTabs = (['all', 'stock', 'crypto', 'forex'] as const).filter(
    (tab) => tab === 'all' || items.some((item) => item.type === tab)
  );
  const activeFilter =
    filter !== 'all' && !visibleTabs.includes(filter) ? 'all' : filter;
  const filteredItems = items.filter((item) =>
    activeFilter === 'all' ? true : item.type === activeFilter
  );

  // Map filtered index → full items index
  const getFullIndex = useCallback(
    (symbol: string) => items.findIndex((it) => it.symbol === symbol),
    [items]
  );

  // Clear drag state and its mirror refs after a drop or cancelled drag.
  const resetDragState = useCallback(() => {
    dragSymbolRef.current = null;
    dropRef.current = null;
    setDragSymbol(null);
    setDropTargetSymbol(null);
    setDropPosition(null);
    setDropAtEnd(false);
  }, []);

  /**
   * Translate a drop relative to `targetSymbol` into the final index the dragged
   * row should occupy after it has been spliced out of the list.
   */
  const resolveDropIndex = useCallback(
    (fromIdx: number, targetIdx: number, below: boolean) => {
      // Removing the dragged row shifts every later target one slot up.
      const targetAfterRemoval = fromIdx < targetIdx ? targetIdx - 1 : targetIdx;
      return below ? targetAfterRemoval + 1 : targetAfterRemoval;
    },
    []
  );

  // Reorder using full-list indices, then clear all drag state.
  const moveDraggedItem = useCallback(
    (fromIdx: number, toIdx: number) => {
      if (fromIdx !== toIdx) onReorderItems(fromIdx, toIdx);
      resetDragState();
    },
    [onReorderItems, resetDragState]
  );

  // Seed both state and ref so drag handlers see the symbol before re-render.
  const handleDragStart = useCallback(
    (e: React.DragEvent<HTMLDivElement>, symbol: string) => {
      dragSymbolRef.current = symbol;
      setDragSymbol(symbol);
      setDropAtEnd(false);
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', symbol);
      // Use the row itself as the drag image (it is still fully opaque here).
      e.dataTransfer.setDragImage(e.currentTarget, 20, e.currentTarget.offsetHeight / 2);
    },
    []
  );

  // Show an above/below insertion marker based on cursor position in the row.
  const handleDragOver = useCallback(
    (e: React.DragEvent<HTMLDivElement>, symbol: string) => {
      const dragged = dragSymbolRef.current;
      if (!dragged) return;
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = 'move';
      setDropAtEnd(false);

      if (symbol === dragged) {
        dropRef.current = null;
        setDropTargetSymbol(null);
        setDropPosition(null);
        return;
      }

      // Above/below is decided by which half of the row the cursor is over.
      const rect = e.currentTarget.getBoundingClientRect();
      const midY = rect.top + rect.height / 2;
      const position = e.clientY < midY ? 'above' : 'below';
      dropRef.current = { symbol, position };
      setDropTargetSymbol(symbol);
      setDropPosition(position);
    },
    []
  );

  // Hide the insertion marker when the cursor leaves the hovered row.
  const handleDragLeave = useCallback(
    (e: React.DragEvent<HTMLDivElement>, symbol: string) => {
      // Ignore moves between children of the same row.
      if (e.relatedTarget && e.currentTarget.contains(e.relatedTarget as Node)) return;
      if (dropRef.current?.symbol !== symbol) return;
      dropRef.current = null;
      setDropTargetSymbol(null);
      setDropPosition(null);
    },
    []
  );

  // Convert the insertion marker into a reorder on the full item list.
  const handleDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>, targetSymbol: string) => {
      e.preventDefault();
      e.stopPropagation();

      const dragged = dragSymbolRef.current;
      const fromIdx = dragged ? getFullIndex(dragged) : -1;
      const targetIdx = getFullIndex(targetSymbol);
      if (fromIdx === -1 || targetIdx === -1 || dragged === targetSymbol) {
        resetDragState();
        return;
      }

      const below = dropRef.current?.position === 'below';
      moveDraggedItem(fromIdx, resolveDropIndex(fromIdx, targetIdx, below));
    },
    [getFullIndex, moveDraggedItem, resetDragState, resolveDropIndex]
  );

  // Dropping on empty space below the last row appends to the end of the view.
  const handleListDragOver = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      if (!dragSymbolRef.current) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      dropRef.current = null;
      setDropTargetSymbol(null);
      setDropPosition(null);
      setDropAtEnd(true);
    },
    []
  );

  // Dropping in the empty area moves the row after the last visible item.
  const handleListDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      const lastItem = filteredItems[filteredItems.length - 1];
      const dragged = dragSymbolRef.current;
      const fromIdx = dragged ? getFullIndex(dragged) : -1;
      const lastIdx = lastItem ? getFullIndex(lastItem.symbol) : -1;
      // Already at the end of this view — nothing to do.
      if (fromIdx === -1 || lastIdx === -1 || fromIdx === lastIdx) {
        resetDragState();
        return;
      }
      moveDraggedItem(fromIdx, resolveDropIndex(fromIdx, lastIdx, true));
    },
    [filteredItems, getFullIndex, moveDraggedItem, resetDragState, resolveDropIndex]
  );

  // Hide the end-of-list indicator when leaving the container.
  const handleListDragLeave = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    if (e.relatedTarget && e.currentTarget.contains(e.relatedTarget as Node)) return;
    dropRef.current = null;
    setDropTargetSymbol(null);
    setDropPosition(null);
    setDropAtEnd(false);
  }, []);

  // Flash the last price green/red whenever a fresh quote moves it.
  useEffect(() => {
    if (!quotesInitializedRef.current) {
      quotesInitializedRef.current = true;
      for (const item of items) {
        if (item.price != null) prevPricesRef.current[item.symbol] = item.price;
      }
      return;
    }

    const moved: Record<string, 'up' | 'down'> = {};
    for (const item of items) {
      if (item.price == null) continue;
      const previous = prevPricesRef.current[item.symbol];
      if (previous != null && item.price !== previous) {
        moved[item.symbol] = item.price > previous ? 'up' : 'down';
      }
      prevPricesRef.current[item.symbol] = item.price;
    }
    const symbols = Object.keys(moved);
    if (symbols.length === 0) return;

    const frame = requestAnimationFrame(() => {
      setFlashes((old) => ({ ...old, ...moved }));
      for (const symbol of symbols) {
        if (flashTimersRef.current[symbol]) window.clearTimeout(flashTimersRef.current[symbol]);
        flashTimersRef.current[symbol] = window.setTimeout(() => {
          setFlashes((old) => {
            const next = { ...old };
            delete next[symbol];
            return next;
          });
          delete flashTimersRef.current[symbol];
        }, 950);
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [items]);

  // Cancel pending flash timers on unmount.
  useEffect(() => {
    const timers = flashTimersRef.current;
    return () => {
      for (const timer of Object.values(timers)) window.clearTimeout(timer);
    };
  }, []);

  return (
    <aside className="flex h-full min-h-0 w-full flex-col bg-[#131722] text-[#d1d4dc]">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-[#2a2e39] px-3 py-2.5">
        <span className="text-xs font-semibold uppercase tracking-wider text-[#b2b5be]">
          Watchlist
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onRefreshQuotes}
            disabled={refreshingQuotes}
            title="Refresh Watchlist Quotes"
            className="rounded p-1 text-[#787b86] hover:bg-[#2a2e39] hover:text-white transition-colors"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshingQuotes ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={onOpenSearch}
            title="Add Stock or Crypto (Ctrl+K)"
            className="rounded p-1 text-[#b2b5be] hover:bg-[#2a2e39] hover:text-white transition-colors"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Named watchlists */}
      <div className="relative flex items-center gap-1 border-b border-[#2a2e39]/60 px-2 py-1.5">
        <select
          value={activeWatchlistId}
          onChange={(event) => onSwitchWatchlist(event.target.value)}
          title="Switch watchlist"
          className="min-w-0 flex-1 rounded border border-[#2a2e39] bg-[#1e222d] px-1.5 py-1 text-[11px] text-[#d1d4dc] outline-none focus:border-[#2962ff]"
        >
          {watchlists.map((list) => (
            <option key={list.id} value={list.id}>
              {list.name} ({list.items.length})
            </option>
          ))}
        </select>
        <button
          type="button"
          title="Watchlist options"
          onClick={() => setListMenuOpen((open) => !open)}
          className="rounded px-1.5 py-1 text-[11px] text-[#787b86] hover:bg-[#2a2e39] hover:text-white"
        >
          •••
        </button>
        {listMenuOpen && (
          <div className="absolute right-2 top-full z-30 mt-1 w-[190px] rounded-md border border-[#363a45] bg-[#1e222d] p-2 shadow-xl">
            <div className="flex gap-1">
              <input
                value={newListName}
                onChange={(event) => setNewListName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    onCreateWatchlist(newListName);
                    setNewListName('');
                    setListMenuOpen(false);
                  }
                }}
                placeholder="New list name"
                className="min-w-0 flex-1 rounded border border-[#363a45] bg-[#131722] px-2 py-1 text-[11px] text-white outline-none focus:border-[#2962ff]"
              />
              <button
                type="button"
                title="Create watchlist"
                onClick={() => {
                  onCreateWatchlist(newListName);
                  setNewListName('');
                  setListMenuOpen(false);
                }}
                className="rounded p-1 text-[#b2b5be] hover:bg-[#2a2e39] hover:text-white"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="mt-1.5 flex items-center gap-1 border-t border-[#2a2e39] pt-1.5">
              <button
                type="button"
                onClick={() => {
                  const name = window.prompt('Rename watchlist', watchlists.find((l) => l.id === activeWatchlistId)?.name ?? '');
                  if (name) onRenameWatchlist(activeWatchlistId, name);
                  setListMenuOpen(false);
                }}
                className="flex items-center gap-1 rounded px-2 py-1 text-[11px] text-[#b2b5be] hover:bg-[#2a2e39] hover:text-white"
              >
                <Pencil className="h-3 w-3" /> Rename
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteWatchlist(activeWatchlistId);
                  setListMenuOpen(false);
                }}
                className="flex items-center gap-1 rounded px-2 py-1 text-[11px] text-[#b2b5be] hover:bg-[#2a2e39] hover:text-[#f23645]"
              >
                <Trash2 className="h-3 w-3" /> Delete
              </button>
            </div>
            <div className="mt-1 flex items-center gap-1 border-t border-[#2a2e39] pt-1.5">
              <button
                type="button"
                onClick={() => {
                  onExportWatchlists();
                  setListMenuOpen(false);
                }}
                className="flex items-center gap-1 rounded px-2 py-1 text-[11px] text-[#b2b5be] hover:bg-[#2a2e39] hover:text-white"
              >
                <Download className="h-3 w-3" /> Export
              </button>
              <button
                type="button"
                onClick={() => importRef.current?.click()}
                className="flex items-center gap-1 rounded px-2 py-1 text-[11px] text-[#b2b5be] hover:bg-[#2a2e39] hover:text-white"
              >
                <Upload className="h-3 w-3" /> Import
              </button>
            </div>
          </div>
        )}
        <input
          ref={importRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) onImportWatchlists(file);
            event.target.value = '';
            setListMenuOpen(false);
          }}
        />
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center gap-1 border-b border-[#2a2e39] px-2 py-1.5 text-[11px]">
        {visibleTabs.map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setFilter(tab)}
            className={`rounded px-2.5 py-1 font-medium capitalize transition-colors ${
              activeFilter === tab
                ? 'bg-[#2a2e39] text-white'
                : 'text-[#787b86] hover:text-[#d1d4dc]'
            }`}
          >
            {tab === 'all' ? `All (${items.length})` : tab === 'stock' ? 'Stocks' : tab === 'crypto' ? 'Crypto' : 'Forex'}
          </button>
        ))}
      </div>

      {/* Column Headers */}
      <div className="grid grid-cols-[10px_minmax(0,1fr)_auto_auto_auto] gap-1.5 border-b border-[#2a2e39]/60 px-2 py-1.5 text-[10px] font-medium uppercase tracking-wider text-[#787b86]">
        <span className="w-2.5" />
        <span>Symbol</span>
        <span className="text-right">Last</span>
        <span className="text-right">Chg</span>
        <span className="text-right">Chg%</span>
      </div>

      {/* Watchlist Items */}
      <div
        className="ov-hover-scroll flex-1 overflow-y-auto"
        onDragOver={handleListDragOver}
        onDragLeave={handleListDragLeave}
        onDrop={handleListDrop}
      >
        {filteredItems.length === 0 ? (
          <div className="flex flex-col items-center gap-2 p-6 text-center text-xs text-[#787b86]">
            <p>No symbols in this view.</p>
            <button
              type="button"
              onClick={onOpenSearch}
              className="flex items-center gap-1 rounded bg-[#2962ff] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1e53e5] transition-colors"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Symbol
            </button>
          </div>
        ) : (
          <>
            {filteredItems.map((item) => {
              const isActive = item.symbol === activeSymbol;
              const pct = item.changePercent ?? 0;
              const isUp = pct >= 0;
              const isDragging = dragSymbol === item.symbol;
              const isDropTarget = dropTargetSymbol === item.symbol;
              const flash = flashes[item.symbol];

              return (
                <div key={item.symbol} className="ov-watch-row-wrap" data-active={isActive ? 'true' : 'false'}>
                <div
                  draggable
                  onDragStart={(e) => handleDragStart(e, item.symbol)}
                  onDragOver={(e) => handleDragOver(e, item.symbol)}
                  onDragLeave={(e) => handleDragLeave(e, item.symbol)}
                  onDrop={(e) => handleDrop(e, item.symbol)}
                  onDragEnd={resetDragState}
                  onClick={() => onSelectSymbol(item)}
                  className={`ov-watch-row group relative grid cursor-pointer select-none grid-cols-[10px_minmax(0,1fr)_auto_auto_auto] items-center gap-1.5 px-2 py-2.5 border-b border-[#2a2e39]/30 transition-all ${
                    isDragging
                      ? 'opacity-40'
                      : isActive
                        ? 'bg-[#2962ff]/12'
                        : 'hover:bg-[#1e222d]'
                  }`}
                  data-active={isActive ? 'true' : 'false'}
                >
                  {/* Drop indicator line */}
                  {isDropTarget && dropPosition === 'above' && (
                    <span className="absolute left-2 right-2 top-0 h-0.5 rounded-full bg-[#2962ff] z-10" />
                  )}
                  {isDropTarget && dropPosition === 'below' && (
                    <span className="absolute left-2 right-2 bottom-0 h-0.5 rounded-full bg-[#2962ff] z-10" />
                  )}

                  {isActive && (
                    <span className="absolute left-0 top-0 bottom-0 w-0.5 bg-[#2962ff]" />
                  )}

                  {/* Drag handle */}
                  <div className="flex w-2.5 items-center justify-center text-[#363a45] transition-colors group-hover:text-[#787b86]" title="Drag to reorder">
                    <GripVertical className="h-3 w-3 cursor-grab active:cursor-grabbing" />
                  </div>

                <div className="min-w-0">
                  <div className="flex items-center gap-1">
                    <WatchlistLogo
                      key={`${item.symbol}-${item.type}`}
                      symbol={item.symbol}
                      logo={item.logo}
                      color={item.logoColor}
                      type={item.type}
                      size={16}
                    />
                    <span className="ov-watch-ticker truncate text-[11px] font-semibold text-white">
                      {item.symbol}
                    </span>
                  </div>
                  <div className="ov-watch-name truncate text-[10px] text-[#787b86]">
                    {item.name}
                  </div>
                </div>

                <div className="ov-watch-price whitespace-nowrap text-right font-mono text-[9px] tabular-nums text-[#d1d4dc]">
                  {item.price !== undefined ? (
                    <span
                      className={`inline-flex items-center justify-end gap-1 rounded px-1 ${
                        flash === 'up'
                          ? 'ov-tick-up text-[#089981]'
                          : flash === 'down'
                            ? 'ov-tick-down text-[#f23645]'
                            : ''
                      }`}
                    >
                      {flash && (
                        <span className={`ov-tick-arrow ${flash === 'up' ? 'text-[#089981]' : 'text-[#f23645]'}`}>
                          {flash === 'up' ? '▲' : '▼'}
                        </span>
                      )}
                      {formatPrice(item.price)}
                    </span>
                  ) : (
                    '—'
                  )}
                </div>

                <div className="ov-watch-change whitespace-nowrap text-right font-mono text-[9px] tabular-nums font-medium">
                  {item.change === undefined ? (
                    <span className="text-[#787b86]">—</span>
                  ) : (
                    <span className={item.change >= 0 ? 'text-[#089981]' : 'text-[#f23645]'}>
                      {item.change >= 0 ? '+' : '-'}
                      {formatChange(item.change, item.price ?? 0)}
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-end gap-0.5">
                  <span
                    className={`ov-watch-chg whitespace-nowrap font-mono text-[9px] tabular-nums font-medium ${
                      item.changePercent === undefined
                        ? 'text-[#787b86]'
                        : isUp
                          ? 'text-[#089981]'
                          : 'text-[#f23645]'
                    }`}
                  >
                    {item.changePercent !== undefined
                      ? `${isUp ? '+' : ''}${pct.toFixed(2)}%`
                      : '—'}
                  </span>
                  {onAddAlert && item.price !== undefined && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onAddAlert(item.symbol, item.price as number);
                      }}
                      title={
                        alertCounts[item.symbol]
                          ? `${alertCounts[item.symbol]} active alert(s) — click to add`
                          : `Set price alert for ${item.symbol}`
                      }
                      className={`${
                        alertCounts[item.symbol] ? 'flex text-[#f59e0b]' : 'hidden group-hover:flex text-[#787b86]'
                      } h-3.5 w-3.5 shrink-0 items-center justify-center rounded hover:bg-[#2a2e39] hover:text-[#f59e0b]`}
                    >
                      <Bell className="h-3 w-3" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemoveSymbol(item.symbol);
                    }}
                    title={`Remove ${item.symbol}`}
                    className="hidden h-3.5 w-3.5 shrink-0 items-center justify-center rounded text-[#787b86] hover:bg-[#2a2e39] hover:text-[#f23645] group-hover:flex"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              </div>
              </div>
              );
            })}

            {/* Drop zone: dropping below the last row appends to the end */}
            <div
              className={`flex min-h-6 items-center justify-center transition-colors ${
                dropAtEnd ? 'text-[#2962ff]' : 'text-transparent'
              }`}
            >
              {dropAtEnd && (
                <span className="w-full border-t-2 border-[#2962ff]" aria-hidden />
              )}
            </div>
          </>
        )}
      </div>
    </aside>
  );
}
