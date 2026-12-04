'use client';

import React, { useState } from 'react';
import { AssetType } from '@/types/trading';
import { getLogoUrl } from '@/lib/logoUrls';

interface SymbolLogoProps {
  symbol: string;
  logo?: string;
  color?: string;
  type?: AssetType;
  size?: number;
  className?: string;
}

/** Small brand-inspired marks for the most common symbols, with a letter/badge
 *  fallback for everything else. Pure SVG so it works offline. */
export default function SymbolLogo({
  symbol,
  logo,
  color,
  type,
  size = 16,
  className = '',
}: SymbolLogoProps) {
  // Remember a failed remote load so we fall back to the inline glyph.
  const [failed, setFailed] = useState(false);
  const remoteUrl = type ? getLogoUrl(symbol, type) : null;
  const style = { width: size, height: size };

  // Real brand marks from free public logo sources; fall back to the inline
  // glyphs below only if the image cannot be loaded.
  if (remoteUrl && !failed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- tiny third-party logo, no optimisation needed
      <img
        src={remoteUrl}
        alt=""
        width={size}
        height={size}
        style={{ ...style, objectFit: 'contain' }}
        onError={() => setFailed(true)}
        className={`shrink-0 rounded-full ${className}`}
      />
    );
  }

  const s = symbol.toUpperCase();

  // Inline brand-like SVG marks for common tickers, so no network is needed.
  if (s === 'BTCUSDT' || s === 'BTC' || s === 'BTC.D') {
    return (
      <svg viewBox="0 0 24 24" style={style} className={`shrink-0 ${className}`} aria-hidden>
        <circle cx="12" cy="12" r="11" fill="#f7931a" />
        <text x="12" y="16.6" textAnchor="middle" fontSize="13" fontWeight="700" fill="#fff">₿</text>
      </svg>
    );
  }

  if (s === 'ETHUSDT' || s === 'ETH') {
    return (
      <svg viewBox="0 0 24 24" style={style} className={`shrink-0 ${className}`} aria-hidden>
        <circle cx="12" cy="12" r="11" fill="#627eea" />
        <path d="M12 3.5 7.2 12l4.8 2.7 4.8-2.7L12 3.5Z" fill="#fff" opacity=".9" />
        <path d="M12 15.4 7.2 12.7 12 20.5l4.8-7.8L12 15.4Z" fill="#fff" opacity=".65" />
      </svg>
    );
  }

  if (s === 'SOLUSDT' || s === 'SOL') {
    return (
      <svg viewBox="0 0 24 24" style={style} className={`shrink-0 ${className}`} aria-hidden>
        <circle cx="12" cy="12" r="11" fill="#1a1526" />
        <path d="M6.6 6.4h11l-2.6 2.8h-11l2.6-2.8Z" fill="#14f195" />
        <path d="M6.6 10.6h11l-2.6 2.8h-11l2.6-2.8Z" fill="#80e0ff" />
        <path d="M6.6 14.8h11l-2.6 2.8h-11l2.6-2.8Z" fill="#9945ff" />
      </svg>
    );
  }

  if (s === 'BNBUSDT' || s === 'BNB') {
    return (
      <svg viewBox="0 0 24 24" style={style} className={`shrink-0 ${className}`} aria-hidden>
        <circle cx="12" cy="12" r="11" fill="#f3ba2f" />
        <path d="m12 5 2.2 2.2L12 9.4 9.8 7.2 12 5Zm-4.4 4.4 2.2 2.2-2.2 2.2L5.4 11.6 7.6 9.4Zm8.8 0 2.2 2.2-2.2 2.2-2.2-2.2 2.2-2.2ZM12 13.8l2.2 2.2L12 18.2l-2.2-2.2 2.2-2.2Zm0-4.4 2.2 2.2L12 13.8 9.8 11.6 12 9.4Z" fill="#fff" />
      </svg>
    );
  }

  if (s === 'XRPUSDT' || s === 'XRP') {
    return (
      <svg viewBox="0 0 24 24" style={style} className={`shrink-0 ${className}`} aria-hidden>
        <circle cx="12" cy="12" r="11" fill="#23292f" />
        <path d="M5.6 6.5c3 .3 5.2 1.5 6.4 3.2 1.2-1.7 3.4-2.9 6.4-3.2M6.2 18c2.6-.5 4.5-1.6 5.8-3.4 1.3 1.8 3.2 2.9 5.8 3.4M8.7 9.4c1.2 1.6 2.2 3.6 3.3 5.2 1.1-1.6 2.1-3.6 3.3-5.2" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" fill="none" />
      </svg>
    );
  }

  if (s === 'ADAUSDT' || s === 'ADA') {
    return (
      <svg viewBox="0 0 24 24" style={style} className={`shrink-0 ${className}`} aria-hidden>
        <circle cx="12" cy="12" r="11" fill="#0033ad" />
        <circle cx="12" cy="12" r="6.5" stroke="#fff" strokeWidth="1.2" fill="none" />
        {[0, 60, 120, 180, 240, 300].map((deg) => {
          const a = (deg * Math.PI) / 180;
          return <circle key={deg} cx={12 + 6.5 * Math.cos(a)} cy={12 + 6.5 * Math.sin(a)} r="1.2" fill="#fff" />;
        })}
        <circle cx="12" cy="12" r="2.6" fill="#fff" />
      </svg>
    );
  }

  if (s === 'AVAXUSDT' || s === 'AVAX') {
    return (
      <svg viewBox="0 0 24 24" style={style} className={`shrink-0 ${className}`} aria-hidden>
        <circle cx="12" cy="12" r="11" fill="#e84142" />
        <path d="M11 5.5h2.4l5.2 9h-2.5L11 5.5Zm-1.2 6.3h2.6l1.9 3.2h-2.5L9.8 11.8Zm-2.6 4.4h2.5l1.1 1.9H8.3l-1.1-1.9Z" fill="#fff" />
      </svg>
    );
  }

  if (s === 'LINKUSDT' || s === 'LINK') {
    return (
      <svg viewBox="0 0 24 24" style={style} className={`shrink-0 ${className}`} aria-hidden>
        <circle cx="12" cy="12" r="11" fill="#2a5ada" />
        <path d="m12 5.5 5.5 3.2v6.6L12 18.5 6.5 15.3V8.7L12 5.5Z" stroke="#fff" strokeWidth="1.6" fill="none" strokeLinejoin="round" />
      </svg>
    );
  }

  if (s === 'DOGEUSDT' || s === 'DOGE') {
    return (
      <svg viewBox="0 0 24 24" style={style} className={`shrink-0 ${className}`} aria-hidden>
        <circle cx="12" cy="12" r="11" fill="#c2a633" />
        <text x="12" y="16.4" textAnchor="middle" fontSize="12.5" fontWeight="700" fill="#fff">Ð</text>
      </svg>
    );
  }

  if (s === 'TRXUSDT' || s === 'TRX') {
    return (
      <svg viewBox="0 0 24 24" style={style} className={`shrink-0 ${className}`} aria-hidden>
        <circle cx="12" cy="12" r="11" fill="#eb0029" />
        <path d="M5 6.5 19 8.2l-7.6 9.5L5 6.5Zm5.4 3.2 3.9 3.7-3.9-3.7Zm4.2 4 1.9-2.4-1.9 2.4Z" fill="#fff" />
      </svg>
    );
  }

  if (s === 'ZECUSDT' || s === 'ZEC') {
    return (
      <svg viewBox="0 0 24 24" style={style} className={`shrink-0 ${className}`} aria-hidden>
        <circle cx="12" cy="12" r="11" fill="#ecb244" />
        <text x="12" y="16.6" textAnchor="middle" fontSize="12" fontWeight="700" fill="#fff">Z</text>
        <path d="M6 17.5h12" stroke="#fff" strokeWidth="1.2" />
      </svg>
    );
  }

  if (s === 'AAPL') {
    return (
      <svg viewBox="0 0 24 24" style={style} className={`shrink-0 ${className}`} aria-hidden>
        <circle cx="12" cy="12" r="11" fill="#8e8e93" />
        <path d="M15.5 12.6c0-2 1.6-3 1.7-3.1-.9-1.4-2.4-1.6-2.9-1.6-1.2-.1-2.3.7-2.9.7-.6 0-1.5-.7-2.5-.7-1.3 0-2.5.8-3.2 2-1.4 2.4-.4 5.9 1 7.8.7 1 1.5 2.1 2.6 2 1-.1 1.4-.7 2.6-.7 1.2 0 1.6.7 2.7.6 1.1 0 1.8-1 2.5-2 .8-1.1 1.1-2.2 1.1-2.3-.1 0-2.7-1-2.7-3.7Zm-2-5.7c.5-.7.9-1.6.8-2.6-.8 0-1.8.5-2.4 1.2-.5.6-1 1.6-.8 2.5.9.1 1.8-.4 2.4-1.1Z" fill="#fff" />
      </svg>
    );
  }

  if (s === 'NVDA') {
    return (
      <svg viewBox="0 0 24 24" style={style} className={`shrink-0 ${className}`} aria-hidden>
        <circle cx="12" cy="12" r="11" fill="#76b900" />
        <path d="M6 8.3c2.8-1.7 8.8-2 12.1.3-1.8 3.6-5.4 6.6-9.7 7.6C8.8 14.7 7 11.7 6 8.3Z" fill="#fff" opacity=".92" />
        <circle cx="12" cy="11.6" r="1.6" fill="#76b900" />
      </svg>
    );
  }

  if (s === 'MSFT') {
    return (
      <svg viewBox="0 0 24 24" style={style} className={`shrink-0 ${className}`} aria-hidden>
        <circle cx="12" cy="12" r="11" fill="#f3f4f6" />
        <rect x="5" y="5" width="6.3" height="6.3" fill="#f25022" />
        <rect x="12.7" y="5" width="6.3" height="6.3" fill="#7fba00" />
        <rect x="5" y="12.7" width="6.3" height="6.3" fill="#00a4ef" />
        <rect x="12.7" y="12.7" width="6.3" height="6.3" fill="#ffb900" />
      </svg>
    );
  }

  if (s === 'TSLA') {
    return (
      <svg viewBox="0 0 24 24" style={style} className={`shrink-0 ${className}`} aria-hidden>
        <circle cx="12" cy="12" r="11" fill="#e82127" />
        <path d="M5 7h14v2.2h-5.6v9.3H10.4V9.2H5V7Z" fill="#fff" />
        <path d="M12.8 9.2h2.4l3.8 9.3h-2.5l-3.7-9.3Z" fill="#fff" opacity=".75" />
      </svg>
    );
  }

  if (s === 'ANT') {
    return (
      <svg viewBox="0 0 24 24" style={style} className={`shrink-0 ${className}`} aria-hidden>
        <circle cx="12" cy="12" r="11" fill="#d97757" />
        <path d="M12 5.5 19 18.5H5L12 5.5Zm0 4.4-3.5 6.5h7L12 9.9Z" fill="#fff" />
      </svg>
    );
  }

  // Generic letter/badge fallback for symbols without a known mark.
  return (
    <span
      className={`flex shrink-0 items-center justify-center rounded-full font-bold leading-none text-white ${className}`}
      style={{ width: size, height: size, backgroundColor: color ?? '#2a2e39', fontSize: Math.max(6, size * 0.42) }}
      aria-hidden
    >
      {logo ?? symbol.slice(0, 2)}
    </span>
  );
}
