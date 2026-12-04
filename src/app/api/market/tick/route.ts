import { NextRequest, NextResponse } from 'next/server';
import { getLatestCandleTick } from '@/lib/marketData';
import { AssetType, Timeframe } from '@/types/trading';

const VALID_TIMEFRAMES: Timeframe[] = ['1m', '5m', '15m', '1H', '4H', '1D', '1W'];

/** Return the latest live/simulated candle tick, or { tick: null } when unavailable. */
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const symbol = searchParams.get('symbol') || 'AAPL';
  const tfParam = (searchParams.get('timeframe') || '1D') as Timeframe;
  const typeParam = searchParams.get('type') as AssetType | null;

  const timeframe: Timeframe = VALID_TIMEFRAMES.includes(tfParam) ? tfParam : '1D';
  const explicitType: AssetType | undefined =
    typeParam === 'stock' || typeParam === 'crypto' ? typeParam : undefined;

  const tick = await getLatestCandleTick(symbol, timeframe, explicitType);
  if (!tick) {
    return NextResponse.json({ tick: null }, { status: 200 });
  }
  return NextResponse.json({ tick });
}
