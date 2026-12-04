'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Search, Star, TrendingUp, X } from 'lucide-react';
import SymbolLogo from '@/components/SymbolLogo';
import {
  SymbolCategory,
  WatchlistItem,
} from '@/types/trading';
import { getSymbolGroup, POPULAR_CATALOG, resolveWatchlistEntry } from '@/lib/symbols';

const CATEGORY_TAGS: Record<SymbolCategory, string> = {
  stocks: 'STOCK',
  funds: 'FUND',
  futures: 'FUTURE',
  forex: 'FOREX',
  crypto: 'CRYPTO',
  indices: 'INDEX',
  bonds: 'BOND',
  economy: 'ECONOMY',
  options: 'OPTION',
};

interface SymbolSearchModalProps {
  open: boolean;
  watchlistSymbols: Set<string>;
  onClose: () => void;
  onSelectSymbol: (item: WatchlistItem) => void;
  onAddToWatchlist: (item: WatchlistItem) => void;
}

/** Symbol search palette with category filters and keyboard navigation. */
export default function SymbolSearchModal({
  open,
  watchlistSymbols,
  onClose,
  onSelectSymbol,
  onAddToWatchlist,
}: SymbolSearchModalProps) {
  // Refs shared with the inner component for input focus and list scrolling.
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // Use key-based remounting to reset state cleanly on each open
  // The parent will render this conditionally or we just guard with `open`
  if (!open) return null;

  return (
    <SymbolSearchInner
      inputRef={inputRef}
      listRef={listRef}
      watchlistSymbols={watchlistSymbols}
      onClose={onClose}
      onSelectSymbol={onSelectSymbol}
      onAddToWatchlist={onAddToWatchlist}
    />
  );
}

interface InnerProps {
  inputRef: React.RefObject<HTMLInputElement | null>;
  listRef: React.RefObject<HTMLDivElement | null>;
  watchlistSymbols: Set<string>;
  onClose: () => void;
  onSelectSymbol: (item: WatchlistItem) => void;
  onAddToWatchlist: (item: WatchlistItem) => void;
}

// Actual search UI; remounting it on each open resets the input and filters.
function SymbolSearchInner({
  inputRef,
  listRef,
  watchlistSymbols,
  onClose,
  onSelectSymbol,
  onAddToWatchlist,
}: InnerProps) {
  // Query, active category and currently highlighted result index.
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<'all' | SymbolCategory>('all');
  const [highlightIndex, setHighlightIndex] = useState(0);

  // Focus input on mount
  useEffect(() => {
    const timer = setTimeout(() => inputRef.current?.focus(), 50);
    return () => clearTimeout(timer);
  }, [inputRef]);

  // Build the results list
  const { results, customEntry } = useMemo(() => {
    const q = query.trim().toUpperCase();

    const catalogResults = POPULAR_CATALOG.filter((item) => {
      if (tab !== 'all' && getSymbolGroup(item) !== tab) return false;
      if (!q) return true;
      return (
        item.symbol.includes(q) ||
        item.name.toUpperCase().includes(q) ||
        item.exchange.toUpperCase().includes(q)
      );
    });

    // Sort: exact symbol match first, then prefix match, then contains
    if (q) {
      catalogResults.sort((a, b) => {
        const aExact = a.symbol === q ? 0 : 1;
        const bExact = b.symbol === q ? 0 : 1;
        if (aExact !== bExact) return aExact - bExact;
        const aPrefix = a.symbol.startsWith(q) ? 0 : 1;
        const bPrefix = b.symbol.startsWith(q) ? 0 : 1;
        if (aPrefix !== bPrefix) return aPrefix - bPrefix;
        return 0;
      });
    }

    const customType = tab === 'crypto' ? 'crypto' : tab === 'forex' ? 'forex' : tab === 'all' ? undefined : 'stock';
    const custom = q
      ? resolveWatchlistEntry(q, customType)
      : null;

    const exactMatchExists =
      custom &&
      catalogResults.some(
        (r) => r.symbol.toUpperCase() === custom.symbol.toUpperCase()
      );

    return {
      results: catalogResults,
      customEntry: custom && !exactMatchExists ? custom : null,
    };
  }, [query, tab]);

  const totalItems = results.length + (customEntry ? 1 : 0);

  // Update the query and reset the keyboard highlight to the first result.
  const handleQueryChange = useCallback((value: string) => {
    setQuery(value);
    setHighlightIndex(0);
  }, []);

  // Switch category and reset the keyboard highlight to the first result.
  const handleTabChange = useCallback((t: 'all' | SymbolCategory) => {
    setTab(t);
    setHighlightIndex(0);
  }, []);

  // Scroll highlighted item into view
  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const el = list.children[highlightIndex] as HTMLElement | undefined;
    el?.scrollIntoView({ block: 'nearest' });
  }, [highlightIndex, listRef]);

  // Optionally add to the watchlist, chart the symbol and close the palette.
  const handleSelect = useCallback(
    (item: WatchlistItem, addToWatchlist: boolean) => {
      if (addToWatchlist) {
        onAddToWatchlist(item);
      }
      onSelectSymbol(item);
      onClose();
    },
    [onAddToWatchlist, onSelectSymbol, onClose]
  );

  // Arrow keys move the highlight, Enter selects and Escape closes.
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightIndex((prev) => (prev + 1) % Math.max(1, totalItems));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightIndex((prev) => (prev - 1 + Math.max(1, totalItems)) % Math.max(1, totalItems));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (customEntry && highlightIndex === results.length) {
        handleSelect(customEntry, true);
        return;
      }
      if (results[highlightIndex]) {
        const item = results[highlightIndex];
        const inWatchlist = watchlistSymbols.has(item.symbol);
        handleSelect(item, !inWatchlist);
      } else if (customEntry) {
        handleSelect(customEntry, true);
      }
    } else if (e.key === 'Escape') {
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-2xl border border-[#363a45] bg-[#1e222d] shadow-2xl shadow-black/50 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Input */}
        <div className="flex items-center gap-3 border-b border-[#2a2e39] px-5 py-4">
          <Search className="h-5 w-5 shrink-0 text-[#787b86]" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => handleQueryChange(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Search stocks, crypto, ETFs… (e.g. AAPL, BTC, Tesla)"
            autoFocus
            className="flex-1 bg-transparent text-[15px] text-white placeholder-[#787b86] focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => handleQueryChange('')}
              className="rounded p-0.5 text-[#787b86] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          )}
          <kbd className="hidden sm:inline-flex shrink-0 items-center rounded border border-[#2a2e39] bg-[#131722] px-1.5 py-0.5 text-[10px] font-medium text-[#787b86]">
            ESC
          </kbd>
        </div>

        {/* Category Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto border-b border-[#2a2e39] px-5 py-2.5">
          {([
            ['all', 'All'],
            ['stocks', 'Stocks'],
            ['funds', 'Funds'],
            ['futures', 'Futures'],
            ['forex', 'Forex'],
            ['crypto', 'Crypto'],
            ['indices', 'Indices'],
            ['bonds', 'Bonds'],
            ['economy', 'Economy'],
            ['options', 'Options'],
          ] as Array<['all' | SymbolCategory, string]>).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => handleTabChange(value)}
              className={`shrink-0 rounded-full px-3.5 py-1 text-xs font-semibold transition-colors ${
                tab === value
                  ? 'bg-[#2962ff] text-white'
                  : 'text-[#787b86] hover:bg-[#2a2e39] hover:text-[#d1d4dc]'
              }`}
            >
              {label}
            </button>
          ))}
          <span className="ml-auto text-[11px] text-[#787b86]">
            {totalItems} {totalItems === 1 ? 'result' : 'results'}
          </span>
        </div>

        {/* Results */}
        <div ref={listRef} className="max-h-[380px] overflow-y-auto">
          {totalItems === 0 && (
            <div className="flex flex-col items-center justify-center gap-2 py-12 text-[#787b86]">
              <Search className="h-8 w-8 opacity-40" />
              <p className="text-sm">No results found</p>
              <p className="text-xs">Try a different symbol or name</p>
            </div>
          )}

          {results.map((item, idx) => {
            const inWatchlist = watchlistSymbols.has(item.symbol);
            const isHighlighted = idx === highlightIndex;

            return (
              <div
                key={item.symbol}
                onClick={() => handleSelect(item, false)}
                onMouseEnter={() => setHighlightIndex(idx)}
                className={`group flex cursor-pointer items-center justify-between gap-3 px-5 py-3 transition-colors ${
                  isHighlighted
                    ? 'bg-[#2962ff]/12'
                    : 'hover:bg-[#2a2e39]/60'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <SymbolLogo
                    key={`${item.symbol}-${item.type}`}
                    symbol={item.symbol}
                    logo={item.logo}
                    color={item.logoColor}
                    type={item.type}
                    size={36}
                    className="rounded-lg"
                  />

                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-white">
                        {item.symbol}
                      </span>
                      <span
                        className={`ml-1 rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                          item.type === 'crypto'
                            ? 'bg-amber-500/10 text-amber-400/80'
                            : 'bg-sky-500/10 text-sky-400/80'
                        }`}
                      >
                        {CATEGORY_TAGS[getSymbolGroup(item)]}
                      </span>
                      {inWatchlist && (
                        <Star className="h-3 w-3 fill-[#f59e0b] text-[#f59e0b]" />
                      )}
                    </div>
                    <p className="truncate text-xs text-[#787b86]">
                      {item.name} · {item.exchange}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {inWatchlist ? (
                    <span className="rounded border border-[#2a2e39] bg-[#131722] px-2.5 py-1 text-[10px] font-medium text-[#787b86]">
                      In Watchlist
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onAddToWatchlist(item);
                      }}
                      className="flex items-center gap-1 rounded-lg border border-[#2962ff]/40 bg-[#2962ff]/10 px-2.5 py-1 text-[11px] font-medium text-[#2962ff] hover:bg-[#2962ff] hover:text-white transition-colors"
                    >
                      <Plus className="h-3 w-3" />
                      Add
                    </button>
                  )}
                </div>
              </div>
            );
          })}

          {/* Custom symbol entry if no catalog match */}
          {customEntry && (
            <div
              onClick={() => handleSelect(customEntry, true)}
              onMouseEnter={() => setHighlightIndex(results.length)}
              className={`group flex cursor-pointer items-center justify-between gap-3 border-t border-[#2a2e39]/50 px-5 py-3 transition-colors ${
                highlightIndex === results.length
                  ? 'bg-[#2962ff]/12'
                  : 'hover:bg-[#2a2e39]/60'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#2962ff]/15 text-[#2962ff]">
                  <TrendingUp className="h-4 w-4" />
                </div>

                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-white">
                      {customEntry.symbol}
                    </span>
                    <span className="rounded bg-[#2962ff]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#2962ff]">
                      CUSTOM
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                        customEntry.type === 'crypto'
                          ? 'bg-amber-500/10 text-amber-400/80'
                          : 'bg-sky-500/10 text-sky-400/80'
                      }`}
                    >
                      {customEntry.type}
                    </span>
                  </div>
                  <p className="truncate text-xs text-[#787b86]">
                    {customEntry.name} · {customEntry.exchange}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleSelect(customEntry, true);
                }}
                className="flex items-center gap-1 rounded-lg bg-[#2962ff] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1e53e5] transition-colors"
              >
                <Plus className="h-3.5 w-3.5" />
                Add & Chart
              </button>
            </div>
          )}
        </div>

        {/* Footer hint */}
        <div className="flex items-center gap-4 border-t border-[#2a2e39] px-5 py-2.5 text-[11px] text-[#787b86]">
          <span className="flex items-center gap-1">
            <kbd className="rounded border border-[#2a2e39] bg-[#131722] px-1 py-0.5 text-[10px]">↑↓</kbd>
            Navigate
          </span>
          <span className="flex items-center gap-1">
            <kbd className="rounded border border-[#2a2e39] bg-[#131722] px-1 py-0.5 text-[10px]">Enter</kbd>
            Select
          </span>
          <span className="flex items-center gap-1">
            <kbd className="rounded border border-[#2a2e39] bg-[#131722] px-1 py-0.5 text-[10px]">Esc</kbd>
            Close
          </span>
          <span className="ml-auto flex items-center gap-1">
            <kbd className="rounded border border-[#2a2e39] bg-[#131722] px-1 py-0.5 text-[10px]">Ctrl+K</kbd>
            Quick search
          </span>
        </div>
      </div>
    </div>
  );
}
