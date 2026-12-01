import { PaperPosition, PriceAlert } from '@/types/trading';

/** Compute unrealized P&L for a paper position at `currentPrice`. */
export function computePositionPnl(pos: PaperPosition, currentPrice: number): number {
  if (!Number.isFinite(currentPrice) || currentPrice <= 0) return 0;
  const diff = pos.side === 'long' ? currentPrice - pos.entry : pos.entry - currentPrice;
  return diff * pos.quantity;
}

/** Return true when an untriggered price alert has crossed its target. */
export function shouldTriggerAlert(alert: PriceAlert, currentPrice: number): boolean {
  if (alert.triggeredAt || !Number.isFinite(currentPrice) || currentPrice <= 0) {
    return false;
  }
  return alert.direction === 'above'
    ? currentPrice >= alert.price
    : currentPrice <= alert.price;
}
