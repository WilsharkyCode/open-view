import { NextRequest, NextResponse } from 'next/server';
import { getMarketData } from '@/lib/marketData';
import { AssetType, Timeframe } from '@/types/trading';

const VALID_TIMEFRAMES: Timeframe[] = ['1m', '5m', '15m', '1H', '4H', '1D', '1W'];

/** Return OHLCV candles plus session/quote info, validating timeframe and asset type. */
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const symbol = searchParams.get('symbol') || 'AAPL';
  const tfParam = (searchParams.get('timeframe') || '1D') as Timeframe;
  const typeParam = searchParams.get('type') as AssetType | null;

  const timeframe: Timeframe = VALID_TIMEFRAMES.includes(tfParam) ? tfParam : '1D';
  const explicitType: AssetType | undefined =
    typeParam === 'stock' || typeParam === 'crypto' || typeParam === 'forex'
      ? typeParam
      : undefined;

  const data = await getMarketData(symbol, timeframe, explicitType);
  return NextResponse.json(data);
}
