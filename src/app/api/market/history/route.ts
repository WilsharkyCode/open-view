import { NextRequest, NextResponse } from 'next/server';
import { getHistoryData } from '@/lib/marketData';
import { AssetType, Timeframe } from '@/types/trading';

const VALID_TIMEFRAMES: Timeframe[] = ['1m', '5m', '15m', '1H', '4H', '1D', '1W'];

/** Return older bars preceding a timestamp for infinite-scroll history paging. */
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const symbol = searchParams.get('symbol') || 'AAPL';
  const tfParam = searchParams.get('timeframe') as Timeframe;
  const timeframe: Timeframe = VALID_TIMEFRAMES.includes(tfParam) ? tfParam : '1D';
  const typeParam = searchParams.get('type');
  const type: AssetType = typeParam === 'crypto' ? 'crypto' : typeParam === 'forex' ? 'forex' : 'stock';

  const before = Number(searchParams.get('before'));
  const pages = Number(searchParams.get('pages') ?? '3');
  if (!Number.isFinite(before) || before <= 0) {
    return NextResponse.json({ candles: [], hasMore: false }, { status: 400 });
  }

  const data = await getHistoryData(symbol, timeframe, type, Math.floor(before), pages);
  return NextResponse.json(data);
}
