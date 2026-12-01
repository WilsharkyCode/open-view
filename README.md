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

### Events & calendar

- Timestamped economic releases drawn straight on the chart: a dashed line and
  a flag at every release time (JOLTS + ISM at the same minute share one flag),
  coloured by impact (red = high, amber = medium)
- Click a flag for the TradingView-style event card with **Actual / Forecast /
  Prior**, or the **Earnings & Revenue** card for a stock's earnings call
- Upcoming and recently released events grouped by day in the calendar modal,
  with local-time stamps, countdowns and a **High only / Medium + / All**
  impact filter
- Stocks get earnings calls (next report date, EPS and revenue estimates, last
  reported quarter with surprises) plus US economic events; crypto gets
  economic events only — USD medium/high releases plus high-impact decisions
  elsewhere
- Event markers can be hidden from the calendar modal; the toolbar calendar
  button shows how many notable events land in the next seven days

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
ETFs, forex, futures and indices) through local Next.js API routes. Economic
calendar entries come from the public Forex Factory JSON feed (current and next
week); earnings dates and estimates come from Yahoo Finance. When a provider is
rate-limited or unavailable, the app falls back to deterministic simulated data
so the UI remains usable — event payloads carry a per-section `live` /
`simulated` flag so the calendar can label a fallback. Pre/post-market prices on
daily charts come from a small intraday quote slice fetched alongside the daily
bars.

Watchlist quotes, drawings, indicator toggles, sidebar sizes and appearance
settings are persisted in `localStorage`.

## Docker

The production image uses Next.js standalone output and runs as a non-root user
on port 3000. Docker Engine / Docker Desktop must be running.

### Run with Docker Compose (recommended)

```bash
docker compose up --build
```

Then open [http://localhost:3000](http://localhost:3000). To stop it:

```bash
docker compose down
```

Follow logs with `docker compose logs -f`. After changing app code, rebuild with
`docker compose up --build` again.

### Run with plain Docker

```bash
docker build -t openview .
docker run --rm -p 3000:3000 openview
```

To use a different host port, for example 8080:

```bash
docker run --rm -p 8080:8080 -e PORT=8080 openview
```

Stop a running container with `docker ps`, then `docker stop <container-id>`.

> Note: `next dev` also uses port 3000. Stop the dev server before starting the
> container, or map a different host port as shown above.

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
