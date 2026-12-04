import { NextRequest, NextResponse } from 'next/server';
import { getMarketEvents } from '@/lib/marketEvents';
import { AssetType } from '@/types/trading';

/** Return timestamped economic/earnings events for a symbol, without caching. */
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const symbol = searchParams.get('symbol') || 'AAPL';
  const rawType = searchParams.get('type');
  const type: AssetType =
    rawType === 'crypto' ? 'crypto' : rawType === 'forex' ? 'forex' : 'stock';

  const data = await getMarketEvents(symbol, type);
  return NextResponse.json(data, {
    headers: { 'Cache-Control': 'no-store' },
  });
}
