'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Bell, ChevronDown, ChevronUp, Clock, Plus, Trash2, TrendingDown, TrendingUp, X } from 'lucide-react';
import { PaperPosition, PriceAlert } from '@/types/trading';
import { formatPrice } from '@/lib/symbols';
import { computePositionPnl } from '@/lib/tradingHelpers';
import {
  TIME_ZONE_OPTIONS,
  TIME_ZONE_STORAGE_KEY,
  formatClock,
} from '@/lib/timeZones';

interface TradingBottomDrawerProps {
  activeSymbol: string;
  lastPrice: number;
  priceLookup: Record<string, number>;
  positions: PaperPosition[];
  alerts: PriceAlert[];
  onOpenPosition: (input: {
    symbol: string;
    side: 'long' | 'short';
    quantity: number;
    entry: number;
    stop: number | null;
    target: number | null;
  }) => void;
  onClosePosition: (id: string) => void;
  onCreateAlert: (symbol: string, price: number, direction?: 'above' | 'below') => void;
  onDeleteAlert: (id: string) => void;
}

type DrawerTab = 'positions' | 'alerts' | 'ticket';

/** Collapsible drawer for paper positions, price alerts and the order ticket. */
export default function TradingBottomDrawer({
  activeSymbol,
  lastPrice,
  priceLookup,
  positions,
  alerts,
  onOpenPosition,
  onClosePosition,
  onCreateAlert,
  onDeleteAlert,
}: TradingBottomDrawerProps) {
  // Drawer open/closed state and the currently selected tab.
  const [expanded, setExpanded] = useState(false);
  const [tab, setTab] = useState<DrawerTab>('positions');

  // Paper order ticket form state
  const [side, setSide] = useState<'long' | 'short'>('long');
  const [qtyText, setQtyText] = useState('1');
  const [entryText, setEntryText] = useState('');
  const [stopText, setStopText] = useState('');
  const [targetText, setTargetText] = useState('');

  // Quick alert form state
  const [alertPriceText, setAlertPriceText] = useState('');
  const [alertDirection, setAlertDirection] = useState<'above' | 'below'>('above');

  // Status-bar clock with a selectable time zone.
  const [now, setNow] = useState<Date | null>(null);
  const [zoneId, setZoneId] = useState('local');
  const [zoneMenuOpen, setZoneMenuOpen] = useState(false);
  const zoneMenuRef = useRef<HTMLDivElement | null>(null);

  // Mark positions to the live price when available, otherwise the cached price or entry.
  const totalPnl = positions.reduce((sum, pos) => {
    const px = pos.symbol === activeSymbol ? lastPrice : (priceLookup[pos.symbol] ?? pos.entry);
    return sum + computePositionPnl(pos, px);
  }, 0);

  const activeAlertsCount = alerts.filter((a) => !a.triggeredAt).length;

  // Advance the status-bar clock once per second.
  useEffect(() => {
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Restore a previously chosen time zone from localStorage.
  useEffect(() => {
    try {
      const saved = localStorage.getItem(TIME_ZONE_STORAGE_KEY);
      if (saved && TIME_ZONE_OPTIONS.some((option) => option.id === saved)) {
        setZoneId(saved);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  // Dismiss the time-zone menu on an outside click or Escape.
  useEffect(() => {
    if (!zoneMenuOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (zoneMenuRef.current && !zoneMenuRef.current.contains(event.target as Node)) {
        setZoneMenuOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setZoneMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [zoneMenuOpen]);

  const selectedZone =
    TIME_ZONE_OPTIONS.find((option) => option.id === zoneId) ?? TIME_ZONE_OPTIONS[0];
  const clockText = now ? formatClock(now, selectedZone.zone) : '--:--:--';

  // Persist the chosen zone and close the menu.
  const selectZone = (id: string) => {
    setZoneId(id);
    setZoneMenuOpen(false);
    try {
      localStorage.setItem(TIME_ZONE_STORAGE_KEY, id);
    } catch {
      // ignore storage errors
    }
  };

  // Validate the ticket, defaulting a blank entry to the live price, then submit.
  const handleSubmitOrder = (e: React.FormEvent) => {
    e.preventDefault();
    const quantity = Number(qtyText);
    const entry = entryText.trim() ? Number(entryText) : lastPrice;
    const stop = stopText.trim() ? Number(stopText) : null;
    const target = targetText.trim() ? Number(targetText) : null;
    if (!Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(entry) || entry <= 0) {
      return;
    }
    onOpenPosition({
      symbol: activeSymbol,
      side,
      quantity,
      entry,
      stop: stop !== null && Number.isFinite(stop) && stop > 0 ? stop : null,
      target: target !== null && Number.isFinite(target) && target > 0 ? target : null,
    });
    setStopText('');
    setTargetText('');
    setEntryText('');
    setTab('positions');
  };

  // Create an alert, defaulting a blank price to the current market price.
  const handleSubmitAlert = (e: React.FormEvent) => {
    e.preventDefault();
    const price = alertPriceText.trim() ? Number(alertPriceText) : lastPrice;
    if (!Number.isFinite(price) || price <= 0) return;
    onCreateAlert(activeSymbol, price, alertDirection);
    setAlertPriceText('');
  };

  return (
    <div className="shrink-0 border-t border-[#2a2e39] bg-[#131722] text-[#d1d4dc]">
      {/* Header strip */}
      <div className="flex h-8 items-center justify-between px-3 text-[11px]">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setTab('positions');
              setExpanded(true);
            }}
            className={`rounded px-2 py-1 font-medium transition-colors ${
              expanded && tab === 'positions'
                ? 'bg-[#2962ff]/20 text-[#2962ff]'
                : 'text-[#9598a1] hover:bg-[#1e222d] hover:text-white'
            }`}
          >
            Positions ({positions.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('alerts');
              setExpanded(true);
            }}
            className={`flex items-center gap-1 rounded px-2 py-1 font-medium transition-colors ${
              expanded && tab === 'alerts'
                ? 'bg-[#2962ff]/20 text-[#2962ff]'
                : 'text-[#9598a1] hover:bg-[#1e222d] hover:text-white'
            }`}
          >
            <Bell className="h-3 w-3" />
            <span>Alerts ({activeAlertsCount})</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('ticket');
              setExpanded(true);
            }}
            className={`flex items-center gap-1 rounded px-2 py-1 font-medium transition-colors ${
              expanded && tab === 'ticket'
                ? 'bg-[#2962ff]/20 text-[#2962ff]'
                : 'text-[#9598a1] hover:bg-[#1e222d] hover:text-white'
            }`}
          >
            <Plus className="h-3 w-3" />
            <span>Paper Order</span>
          </button>
        </div>

        <div className="flex items-center gap-3">
          <div className="relative shrink-0" ref={zoneMenuRef}>
            <button
              type="button"
              onClick={() => setZoneMenuOpen((open) => !open)}
              title="Time zone"
              aria-haspopup="menu"
              aria-expanded={zoneMenuOpen}
              className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded px-2 py-1 font-mono text-[11px] tabular-nums text-[#d1d4dc] transition-colors hover:bg-[#2a2e39] hover:text-white"
            >
              <Clock className="h-3 w-3 text-[#787b86]" />
              <span>{clockText}</span>
              <ChevronDown
                className={`h-3 w-3 text-[#787b86] transition-transform ${
                  zoneMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>
            {zoneMenuOpen && (
              <div
                role="menu"
                className="absolute bottom-full right-0 z-50 mb-1 w-56 overflow-hidden rounded-md border border-[#363a45] bg-[#1e222d] py-1 text-[11px] shadow-2xl"
              >
                <div className="px-3 py-1.5 text-[9px] font-semibold uppercase tracking-wider text-[#787b86]">
                  Time zone
                </div>
                {TIME_ZONE_OPTIONS.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={option.id === zoneId}
                    onClick={() => selectZone(option.id)}
                    className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[#b2b5be] transition-colors hover:bg-[#2a2e39] hover:text-white"
                  >
                    <span className="w-3 shrink-0 text-[#2962ff]">
                      {option.id === zoneId ? '✓' : ''}
                    </span>
                    <span className="truncate">{option.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {positions.length > 0 && (
            <span className="font-mono text-[11px]">
              P&amp;L:{' '}
              <span className={totalPnl >= 0 ? 'text-[#089981]' : 'text-[#f23645]'}>
                {totalPnl >= 0 ? '+' : '-'}${Math.abs(totalPnl).toFixed(2)}
              </span>
            </span>
          )}
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            title={expanded ? 'Collapse drawer' : 'Expand drawer'}
            className="rounded p-1 text-[#787b86] hover:bg-[#2a2e39] hover:text-white"
          >
            {expanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {/* Body */}
      {expanded && (
        <div className="max-h-48 overflow-y-auto border-t border-[#2a2e39] px-3 py-2 text-xs">
          {tab === 'positions' && (
            positions.length === 0 ? (
              <div className="flex items-center justify-between py-3 text-[11px] text-[#787b86]">
                <span>No open paper positions. Right-click the chart or open Paper Order to place a simulated trade.</span>
                <button
                  type="button"
                  onClick={() => setTab('ticket')}
                  className="rounded bg-[#2962ff] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#1e4fd8]"
                >
                  New Order
                </button>
              </div>
            ) : (
              <table className="w-full text-left font-mono text-[11px]">
                <thead className="text-[10px] text-[#787b86]">
                  <tr className="border-b border-[#2a2e39]">
                    <th className="py-1 font-medium">Symbol</th>
                    <th className="py-1 font-medium">Side</th>
                    <th className="py-1 text-right font-medium">Qty</th>
                    <th className="py-1 text-right font-medium">Entry</th>
                    <th className="py-1 text-right font-medium">Last</th>
                    <th className="py-1 text-right font-medium">SL / TP</th>
                    <th className="py-1 text-right font-medium">P&amp;L</th>
                    <th className="py-1 text-right font-medium" />
                  </tr>
                </thead>
                <tbody>
                  {positions.map((pos) => {
                    const mark = pos.symbol === activeSymbol ? lastPrice : (priceLookup[pos.symbol] ?? pos.entry);
                    const pnl = computePositionPnl(pos, mark);
                    return (
                      <tr key={pos.id} className="border-b border-[#2a2e39]/50">
                        <td className="py-1.5 font-semibold text-white">{pos.symbol}</td>
                        <td className={`py-1.5 uppercase ${pos.side === 'long' ? 'text-[#089981]' : 'text-[#f23645]'}`}>
                          {pos.side}
                        </td>
                        <td className="py-1.5 text-right">{pos.quantity}</td>
                        <td className="py-1.5 text-right">{formatPrice(pos.entry)}</td>
                        <td className="py-1.5 text-right">{formatPrice(mark)}</td>
                        <td className="py-1.5 text-right text-[#9598a1]">
                          {pos.stop ? formatPrice(pos.stop) : '—'} / {pos.target ? formatPrice(pos.target) : '—'}
                        </td>
                        <td className={`py-1.5 text-right font-semibold ${pnl >= 0 ? 'text-[#089981]' : 'text-[#f23645]'}`}>
                          {pnl >= 0 ? '+' : '-'}${Math.abs(pnl).toFixed(2)}
                        </td>
                        <td className="py-1.5 text-right">
                          <button
                            type="button"
                            onClick={() => onClosePosition(pos.id)}
                            title="Close position"
                            className="rounded px-1.5 py-0.5 text-[10px] text-[#9598a1] hover:bg-[#2a2e39] hover:text-white"
                          >
                            Close
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )
          )}

          {tab === 'ticket' && (
            <form onSubmit={handleSubmitOrder} className="flex flex-wrap items-end gap-2 py-1">
              <div className="flex overflow-hidden rounded border border-[#2a2e39]">
                <button
                  type="button"
                  onClick={() => setSide('long')}
                  className={`flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium ${
                    side === 'long' ? 'bg-[#089981] text-white' : 'bg-[#1e222d] text-[#9598a1]'
                  }`}
                >
                  <TrendingUp className="h-3 w-3" />
                  Buy
                </button>
                <button
                  type="button"
                  onClick={() => setSide('short')}
                  className={`flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium ${
                    side === 'short' ? 'bg-[#f23645] text-white' : 'bg-[#1e222d] text-[#9598a1]'
                  }`}
                >
                  <TrendingDown className="h-3 w-3" />
                  Sell
                </button>
              </div>

              <label className="flex flex-col gap-0.5 text-[10px] text-[#787b86]">
                <span>Qty ({activeSymbol})</span>
                <input
                  type="number"
                  step="any"
                  min="0.0001"
                  value={qtyText}
                  onChange={(e) => setQtyText(e.target.value)}
                  className="w-20 rounded border border-[#2a2e39] bg-[#1e222d] px-2 py-1 font-mono text-xs text-white focus:border-[#2962ff] focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-[10px] text-[#787b86]">
                <span>Entry (blank = market)</span>
                <input
                  type="number"
                  step="any"
                  placeholder={lastPrice > 0 ? formatPrice(lastPrice) : '0.00'}
                  value={entryText}
                  onChange={(e) => setEntryText(e.target.value)}
                  className="w-28 rounded border border-[#2a2e39] bg-[#1e222d] px-2 py-1 font-mono text-xs text-white focus:border-[#2962ff] focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-[10px] text-[#787b86]">
                <span>Stop Loss</span>
                <input
                  type="number"
                  step="any"
                  placeholder="Optional"
                  value={stopText}
                  onChange={(e) => setStopText(e.target.value)}
                  className="w-24 rounded border border-[#2a2e39] bg-[#1e222d] px-2 py-1 font-mono text-xs text-white focus:border-[#2962ff] focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-[10px] text-[#787b86]">
                <span>Take Profit</span>
                <input
                  type="number"
                  step="any"
                  placeholder="Optional"
                  value={targetText}
                  onChange={(e) => setTargetText(e.target.value)}
                  className="w-24 rounded border border-[#2a2e39] bg-[#1e222d] px-2 py-1 font-mono text-xs text-white focus:border-[#2962ff] focus:outline-none"
                />
              </label>

              <button
                type="submit"
                className={`rounded px-3 py-1.5 text-[11px] font-semibold text-white ${
                  side === 'long' ? 'bg-[#089981] hover:bg-[#07806c]' : 'bg-[#f23645] hover:bg-[#d92b3a]'
                }`}
              >
                Place {side === 'long' ? 'Buy' : 'Sell'}
              </button>
            </form>
          )}

          {tab === 'alerts' && (
            <div className="space-y-2">
              <form onSubmit={handleSubmitAlert} className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-medium text-white">{activeSymbol}</span>
                <select
                  value={alertDirection}
                  onChange={(e) => setAlertDirection(e.target.value as 'above' | 'below')}
                  className="rounded border border-[#2a2e39] bg-[#1e222d] px-2 py-1 text-[11px] text-white focus:outline-none"
                >
                  <option value="above">Crosses Above</option>
                  <option value="below">Crosses Below</option>
                </select>
                <input
                  type="number"
                  step="any"
                  placeholder={lastPrice > 0 ? formatPrice(lastPrice) : 'Target price'}
                  value={alertPriceText}
                  onChange={(e) => setAlertPriceText(e.target.value)}
                  className="w-28 rounded border border-[#2a2e39] bg-[#1e222d] px-2 py-1 font-mono text-xs text-white focus:border-[#2962ff] focus:outline-none"
                />
                <button
                  type="submit"
                  className="rounded bg-[#f59e0b] px-2.5 py-1 text-[11px] font-semibold text-black hover:bg-[#d97706]"
                >
                  Add Alert
                </button>
              </form>

              {alerts.length === 0 ? (
                <div className="text-[11px] text-[#787b86]">
                  No alerts yet. Right-click the chart or click the bell icon in the watchlist.
                </div>
              ) : (
                <div className="space-y-1">
                  {alerts.map((alert) => (
                    <div
                      key={alert.id}
                      className="flex items-center justify-between rounded bg-[#181c26] px-2.5 py-1 font-mono text-[11px]"
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-white">{alert.symbol}</span>
                        <span className="text-[#9598a1]">
                          {alert.direction === 'above' ? '▲ Above' : '▼ Below'} {formatPrice(alert.price)}
                        </span>
                        {alert.triggeredAt ? (
                          <span className="rounded bg-[#2a2e39] px-1.5 py-0.5 text-[9px] text-[#787b86]">
                            Triggered
                          </span>
                        ) : (
                          <span className="rounded bg-[#f59e0b]/20 px-1.5 py-0.5 text-[9px] text-[#f59e0b]">
                            Active
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => onDeleteAlert(alert.id)}
                        title="Delete alert"
                        className="rounded p-1 text-[#787b86] hover:bg-[#2a2e39] hover:text-[#f23645]"
                      >
                        {alert.triggeredAt ? <X className="h-3 w-3" /> : <Trash2 className="h-3 w-3" />}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
