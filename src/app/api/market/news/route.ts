import { NextRequest, NextResponse } from 'next/server';
import { getNewsAndCalendar } from '@/lib/marketExtras';
import { AssetType } from '@/types/trading';

/** Return news and calendar data for a symbol and asset type. */
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const symbol = searchParams.get('symbol') || 'AAPL';
  const rawType = searchParams.get('type');
  const type: AssetType =
    rawType === 'crypto' ? 'crypto' : rawType === 'forex' ? 'forex' : 'stock';

  const data = await getNewsAndCalendar(symbol, type);
  return NextResponse.json(data);
}
