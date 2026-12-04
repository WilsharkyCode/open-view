import { NextRequest, NextResponse } from 'next/server';
import { getCryptoDepthAndTrades } from '@/lib/marketExtras';

/** Return crypto order-book depth and recent trades for a symbol. */
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const symbol = searchParams.get('symbol') || 'BTCUSDT';
  const price = Number(searchParams.get('price') ?? '0');

  const data = await getCryptoDepthAndTrades(symbol, Number.isFinite(price) ? price : 0);
  return NextResponse.json(data);
}
