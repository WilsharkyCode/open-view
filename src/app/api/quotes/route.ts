import { NextRequest, NextResponse } from 'next/server';
import { getMarketData } from '@/lib/marketData';

/** Batch quote lookup for watchlist symbols (capped at 40) using daily market data. */
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const raw = searchParams.get('symbols') || '';
  const symbols = raw
    .split(',')
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean)
    .slice(0, 40);

  const results = await Promise.all(
    symbols.map(async (symbol) => {
      const data = await getMarketData(symbol, '1D');
      return {
        symbol: data.symbol,
        type: data.type,
        price: data.lastPrice,
        change: data.change,
        changePercent: data.changePercent,
        source: data.source,
      };
    })
  );

  return NextResponse.json({ quotes: results });
}
