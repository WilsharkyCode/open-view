# OpenView

![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind-4-06B6D4?logo=tailwindcss&logoColor=white)
![lightweight-charts](https://img.shields.io/badge/lightweight--charts-5.3-2962FF)

An open charting workspace for stocks, crypto, forex and indices. OpenView combines
a TradingView-style chart with a live watchlist, drawing tools, extended-hours
price levels and a resizable market-details panel — without any branded assets.

## Features

### Charting

- Candlestick, hollow candle, line and area styles with adjustable timeframes
  (`1m` → `1W`)
- Indicators dropdown: **Volume**, **SMA 20**, **EMA 50** and **Bollinger Bands
  (20, 2)** with a filled band and teal middle line
- Drag the price axis to stretch the chart vertically; drag the time axis to
  show more or fewer bars. Drawings and overlays stay attached while scaling
- Infinite history: scroll to the left edge to page in older bars (up to 5,000
  per fetch). BTC 1H reaches Binance's 2017 listing; Yahoo daily data reaches
  back decades
- Amber pre-market and purple after-hours dotted lines on intraday stock charts,
  plus a dashed horizontal level with a `Pre` / `Post` price-axis label on every
  timeframe
- Ruler measurement with price change, bar count and elapsed time

### Drawing tools

Trendline, ray, info line, extended line, trend angle, horizontal line, horizontal
ray, vertical line, crossline, parallel channel, regression trend, flat top/bottom,
disjoint channel, pitchfork, Schiff pitchfork, modified Schiff pitchfork and inside
pitchfork.

- Click a drawing to select it; a movable settings bar opens next to it with
  color, line width (1–4 px), line style (solid / dashed / dotted), lock, delete
  and deselect
- Drag a handle to move a point or drag the body to move the whole shape; locked
  drawings can still be selected and unlocked but cannot be edited
- Right-click cancels an unfinished shape, `Del` deletes the selection

### Watchlist & details

- Drag-and-drop reordering, flashing green/red last prices with ▲/▼ arrows, and
  10-second quote refreshes
- Symbol / Last / Chg / Chg% columns with real company and crypto logos
- Filter tabs appear only for categories actually in the watchlist
- Resizable market-details panel: market state (open / closed / holiday /
  pre-market / after-hours), per-session quotes, countdown, key facts, volume vs
  30-day average, key stats, performance, seasonals and technicals
- The whole sidebar (watchlist + details) is horizontally resizable

### Catalog, search & appearance

- Asset categories: stocks, funds, futures, forex, crypto, indices, bonds and
  economy; forex pairs show a 24/5 market state
- Searchable catalog of 270+ US equities/ETFs, crypto pairs and FX pairs; unknown
  tickers can still be added directly
- Dark, light and neon **cyberdeck** themes, font size and font family, all saved
  across reloads
- Red chart grid, green/red candles, and per-theme palettes

## Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| `Alt+T` | Trendline |
| `Alt+H` | Horizontal line |
| `Alt+J` | Horizontal ray |
| `Alt+V` | Vertical line |
| `Alt+C` | Crossline |
| `R` | Ruler |
| `Esc` | Cancel draft / back to cursor |
| `Del` | Delete selected drawing |
| `Ctrl/Cmd+K` | Symbol search |

## Getting started

```bash
pnpm install
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

## Scripts

| Command | Description |
| --- | --- |
| `pnpm dev` | Start the development server |
| `pnpm build` | Create a production build |
| `pnpm start` | Serve the production build |
| `pnpm lint` | Run ESLint |

## Data sources

Live candles and metadata come from Binance (crypto) and Yahoo Finance (stocks,
ETFs, forex, futures and indices) through local Next.js API routes. When a
provider is rate-limited or unavailable, the app falls back to deterministic
simulated data so the UI remains usable. Pre/post-market prices on daily charts
come from a small intraday quote slice fetched alongside the daily bars.

Watchlist quotes, drawings, indicator toggles, sidebar sizes and appearance
settings are persisted in `localStorage`.

## Project layout

- `src/app` — page shell, API routes and global styles
- `src/components` — toolbar, chart, drawing toolbar/settings bar, watchlist,
  details panel and modals
- `src/lib` — market data, drawing geometry/rendering, settings, symbol catalog
  and logo URLs
- `src/types` — shared TypeScript types

Charts are rendered with [lightweight-charts](https://github.com/tradingview/lightweight-charts)
(Apache-2.0). OpenView is an independent project and is not affiliated with or
endorsed by TradingView.
