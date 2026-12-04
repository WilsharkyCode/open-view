import { NextRequest, NextResponse } from 'next/server';
import { getMarketStats } from '@/lib/marketData';
import { AssetType } from '@/types/trading';

/** Return long-range statistics for a symbol, independent of the chart timeframe. */
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const symbol = searchParams.get('symbol') || 'AAPL';
  const type: AssetType = searchParams.get('type') === 'crypto' ? 'crypto' : searchParams.get('type') === 'forex' ? 'forex' : 'stock';
  const price = Number(searchParams.get('price') ?? '0');

  const stats = await getMarketStats(symbol, type, Number.isFinite(price) ? price : 0);
  return NextResponse.json(stats);
}
