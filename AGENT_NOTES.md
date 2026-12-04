# OpenView — Agent handoff notes

> Purpose: a single place to understand **where features live and how they are wired**, so an
> agent does not have to re-scan the whole project. Keep this file updated when you change the
> architecture. `AGENTS.md` is auto-managed by `next dev` (its `<!-- BEGIN:nextjs-agent-rules -->`
> block is re-created on every run) — do **not** put long-form notes there.

Tech stack: Next.js 16 (App Router, Turbopack, Cache Components), React 19, TypeScript 5,
Tailwind 4, `lightweight-charts` 5.3. Charts are drawn by lightweight-charts; every drawing/
annotation is a **synchronized HTML canvas overlay** on top of the chart pane.

Production files under `src/` carry brief 1–2 sentence comments above non-obvious functions,
effects, state groups and tricky blocks. Keep that style: explain *why*, skip trivial one-liners.

---

## 1. File map (what lives where)

| File | Responsibility |
| --- | --- |
| `src/app/page.tsx` | The entire app shell: state, localStorage persistence, data fetching, live ticks, keyboard shortcuts, drawing history, and all handlers. Nearly every feature is wired here. |
| `src/types/trading.ts` | All shared types: `DrawingTool`, `DrawingType`, `Drawing`, `WatchlistItem`, `NamedWatchlist`, `PriceAlert`, `PaperPosition`, candle/market types. |
| `src/lib/drawingTools.ts` | Tool metadata: `DRAWING_TOOLS`, `DRAWING_GROUP_LABELS`, `getDrawingToolMeta`, `getRequiredPoints`, `isDrawingType`, `getDraftHint`. |
| `src/lib/chartDrawing.ts` | Geometry + canvas rendering for every drawing type: `getDrawingGeometry`, `renderDrawing`, `renderRuler`, `hitTestDrawing`, `pointToPixel`, `clipLine`, `computeSMA`, `computeEMA`, `computeBollingerBands`, `formatDuration`. |
| `src/components/TradingChart.tsx` | Chart instance, series/indicator sync, overlay canvas, magnet snapping, freehand strokes, cursor drag-editing, selection bar positioning, tool hint. |
| `src/components/DrawingToolbar.tsx` | Left rail + grouped tool menu (all groups incl. Fibonacci / Shapes / Annotations / Positions) and the magnet/visibility/layers/undo/redo/delete/clear buttons. `GLYPHS` holds the per-tool SVG icons. |
| `src/components/DrawingSettingsBar.tsx` | Floating bar for a selected drawing: color, line width, line style, lock, delete, deselect. |
| `src/components/DrawingLayersPanel.tsx` | Portal overlay "Objects / layers" tree: show/hide and delete per drawing, click to select. |
| `src/components/WatchlistPanel.tsx` | Watchlist rows, drag reorder, price flashes, filter tabs, and the **named watchlist** dropdown + create/rename/delete/export/import menu. Has optional `onAddAlert` / `alertCounts` props. |
| `src/components/TradingBottomDrawer.tsx` | Bottom drawer with `positions` / `alerts` / `ticket` tabs and order + alert forms. **Created but not yet mounted in `page.tsx`** (see Work state). |
| `src/lib/tradingHelpers.ts` | `computePositionPnl`, `shouldTriggerAlert`. |
| `src/lib/settings.ts` | Theme/font settings: `DEFAULT_SETTINGS`, `SETTINGS_STORAGE_KEY`, `FONT_FAMILY_STACKS`, `applySettings`, `parseSettings`. |
| `src/components/TopToolbar.tsx` | Symbol/timeline/style header and indicator toggles (Volume, SMA 20, EMA 50, BB). |
| `src/components/ChartEventsLayer.tsx` | Dashed event time-lines + bottom event flags. **`mergeNearbyMarkers()` clusters release groups within `MARKER_MIN_GAP` (28px) into one pin with a combined count; clustering is render-time (zoom-dependent), and the popup lists every member event via `EventPinCard`.** |
| `src/components/MarketDetailsPanel.tsx`, `SettingsModal.tsx`, `SymbolSearchModal.tsx`, `EventsCalendarModal.tsx` | Sidebar details, settings, symbol search, event calendar. |

---

## 2. Drawing system — key details

### Types (`src/types/trading.ts`)
- `DrawingTool` is a union of `'cursor' | 'ruler' | ...` plus every persisted tool.
- `DrawingType = Exclude<DrawingTool, 'cursor' | 'ruler'>`.
- New tools added in the last pass: `fibRetracement`, `fibExtension`, `brush`, `highlighter`,
  `rectangle`, `ellipse`, `text`, `callout`, `longPosition`, `shortPosition`.
- `Drawing` fields: `id`, `type`, `points: ChartPoint[]`, `color`, `lineWidth`, optional
  `lineStyle` (`solid | dashed | dotted`), `locked`, `hidden`, `text`.
- `ChartPoint` = `{ logical: number; price: number; time?: number }`. **Drawings store logical
  (bar-index) coordinates, not timestamps.**

### Tool metadata (`src/lib/drawingTools.ts`)
`DRAWING_TOOLS` entries have `{ id, label, group, points: 1|2|3, shortcut?, freehand? }`.
Groups: `lines`, `channels`, `pitchforks`, `fibonacci`, `shapes`, `annotations`, `positions`.
`brush` and `highlighter` are the only `freehand` tools.

### Geometry & rendering (`src/lib/chartDrawing.ts`)
- `getDrawingGeometry(drawing, opts)` returns `{ segments, polygons, anchors }` in pixel space and
  is the **single source of truth** shared by rendering and hit-testing. If you add a tool, add a
  `case` here first.
- Fib retracement ratios: `[0, .236, .382, .5, .618, .786, 1]`; fib extension:
  `[0, .382, .618, 1, 1.272, 1.618, 2.618]`.
- `rectangle`/`ellipse`/`longPosition`/`shortPosition` produce filled polygons; positions draw
  ENTRY/STOP/TARGET labels at the right edge; `text`/`callout` render a label box.
- `renderDrawing` applies the fill, strokes, dashes, price badge (horizontal), info card
  (`infoLine`), angle read-out (`trendAngle`), Fib labels, and anchor handles when selected/preview.
- `computeBollingerBands(candles, 20, 2)` → `{ middle, upper, lower }`; the band interior fill is
  painted on the overlay canvas in `TradingChart` (`bbFillRef`), not by a series type.

### TradingChart interaction (`src/components/TradingChart.tsx`)
- `stateRef` mirrors props for the 60fps redraw callback; **update both the prop and `stateRef`**
  when adding a new prop used by the canvas.
- Magnet (`clientToChartPoint`): when `magnetEnabled`, snaps to the nearest of
  `[high, low, open, close]` of the nearest bar if `|idx - logical| <= 2` **and** the candidate's
  pixel distance `<= 10px`. Snaps both `logical` and `price`.
- Freehand: `freehandRef` collects points on `mousedown`/`mousemove`, capped at 400; `mouseup`
  commits a drawing with `>= 2` points.
- Cursor editing: capture-phase listeners in a `useEffect` drag either an anchor or the whole
  body; stops propagation so lightweight-charts does not pan. Locked drawings are selectable but
  never enter a drag session.
- Overlay `div` is inset by the price-axis width and time-axis height (set in `redrawOverlay`) so
  both axes remain draggable.
- Pre/post-market level uses `mainSeriesRef.current.createPriceLine(...)`.

### Drawing state & history (`src/app/page.tsx`)
- `drawingsMap: Record<string, Drawing[]>` keyed by `drawingKey`.
- **`drawingKey = shareDrawingsAcrossTimeframes ? activeSymbol : \`${activeSymbol}:${timeframe}\``.**
- `drawingHistoryRef = { past, future }`, capped at 60 entries. `recordDrawingHistory(prev)` pushes
  a snapshot and clears `future`. Undo/redo are exposed through `undoActionRef` / `redoActionRef`
  for the global keyboard handler and called directly by the toolbar.
- Continuous point drags are deliberately **not** recorded (they would flood the stack); style /
  lock / visibility / hidden changes are.
- `loadMoreHistory` prepends bars and shifts every drawing's `logical` by `+added` so drawings stay
  pinned to price/time.

### Earnings data
- `src/lib/marketEvents.ts` acquires a Yahoo session cookie (`fc.yahoo.com`) + crumb
  (`/v1/test/getcrumb`) before calling `v10/finance/quoteSummary`; without them Yahoo
  returns `401 Invalid Crumb` and the app silently falls back to **fabricated** simulated
  numbers. The pair is cached 30 min and refreshed once on 401/403.
- `parseYahooEarnings` prefers `earnings.earningsChart.quarterly` (real `reportedDate`,
  `periodEndDate`, EPS estimate/actual and `surprisePct`) over `earningsHistory`, which
  has no real report dates and forced a guessed 91-day cadence. Revenue actuals come from
  `financialsChart.quarterly`; Yahoo does **not** expose past-quarter revenue estimates,
  so those cells legitimately show `—`. `buildSimulatedEarnings` remains only as fallback.
- `EarningsDetails` in `ChartEventsLayer.tsx` renders earnings first in merged pins and
  shows the absolute EPS/revenue surprise next to the percentage.

### Event pins (chart calendar markers)
- `buildChartEventGroups` groups by exact timestamp; `ChartEventsLayer.mergeNearbyMarkers` then
  merges groups whose pins are within 28px into a **single flag** with a summed event count
  (rows are only a fallback for rare wide clusters). Each release keeps its own dashed time line.
- The flag label is `E` when earnings are present (even alongside economic events), otherwise the
  combined event count. Clicking it opens one card with every member event.

### Keyboard shortcuts (global handler in `page.tsx`)
`Ctrl/Cmd+K` search · `Ctrl/Cmd+Z` undo · `Ctrl/Cmd+Shift+Z` / `Ctrl/Cmd+Y` redo ·
`Esc` cancel/cursor · `Del`/`Backspace` delete selection · `R` ruler · `T` trendline ·
`Y` ray · `H` horizontal · `V` vertical · `C` crossline · `I` info line · `E` extended line ·
`Alt+T/H/J/V/C` line variants.

---

## 3. Watchlists — key details

- Legacy single list: `WATCHLIST_STORAGE_KEY = 'openview_watchlist_v1'` (with one-time symbol/meta
  migrations `openview_watchlist_defaults_v2/v4`, `openview_watchlist_meta_v3/v5/v6`).
- Named lists: `NAMED_WATCHLISTS_KEY = 'openview_watchlists_v1'`,
  `ACTIVE_WATCHLIST_KEY = 'openview_active_watchlist_v1'`. On first load with no named-list key,
  the legacy list is migrated to a single `Default` list; otherwise the saved active list's items
  become the visible rows.
- `skipWatchlistSyncRef` prevents a feedback loop: a `watchlist` → active-list sync `useEffect`
  copies visible rows into the active `NamedWatchlist`; switch/create/delete/import handlers set the
  ref so the sync effect skips one pass when they replace `watchlist` directly.
- Export writes `{ version: 1, watchlists, activeWatchlistId }` to a JSON blob; import validates
  that `watchlists` is a non-empty array of `{ id, name, items[] }` objects before applying.
- `WatchlistPanel` props for named lists: `watchlists`, `activeWatchlistId`, `onSwitchWatchlist`,
  `onCreateWatchlist`, `onRenameWatchlist`, `onDeleteWatchlist`, `onExportWatchlists`,
  `onImportWatchlists`. Optional: `onAddAlert`, `alertCounts`.

---

## 4. Persistence keys (all `localStorage`)

| Key | Content |
| --- | --- |
| `openview_watchlist_v1` | Current visible watchlist rows (legacy shape) |
| `openview_watchlists_v1` | `NamedWatchlist[]` |
| `openview_active_watchlist_v1` | Active list id |
| `openview_drawings_v1` | `Record<drawingKey, Drawing[]>` |
| `openview_drawing_prefs_v1` | `{ magnet, visible, share }` |
| `openview_indicators_v1` | `{ volume, sma20, ema50, bb }` |
| `openview_sidebar_width_v1` / `_v2` | Sidebar width / migration flag |
| `SETTINGS_STORAGE_KEY` (see `src/lib/settings.ts`) | Theme + font settings |
| `tradeview_watchlist_v1`, `tradeview_drawings_v1` | Old legacy keys, migrated by `readStored()` |

---

## 5. Alerts, positions, paper trading

- Types: `PriceAlert { id, symbol, price, direction: 'above'|'below', createdAt, triggeredAt? }`,
  `PaperPosition { id, symbol, side: 'long'|'short', quantity, entry, stop, target, openedAt }`.
- `shouldTriggerAlert` and `computePositionPnl` live in `src/lib/tradingHelpers.ts`.
- `TradingBottomDrawer.tsx` already implements the full UI (positions list with live P&L, alerts
  list, order ticket) and is **awaiting wiring in `page.tsx`**: it is not imported or rendered yet,
  and `page.tsx` has no `alerts` / `positions` state or `onAddAlert` prop passed to `WatchlistPanel`.
- Browser `Notification` support and on-chart alert price lines (`createPriceLine`) are not done yet.

---

## 6. Work state

### Completed
- All 10 new drawing tools, grouped tool menu, and glyphs.
- Magnet snap-to-OHLC toggle, global "hide all drawings" toggle, layers/object tree panel.
- Undo/redo stack (60 entries) with `Ctrl+Z` / `Ctrl+Y` / `Ctrl+Shift+Z`.
- Cross-timeframe sharing via `drawingKey`; drawing prefs persisted.
- Named watchlists (create/rename/delete/switch/export/import) with migration + validation.
- Bollinger Bands (20, 2) with overlay fill.
- `TradingBottomDrawer` and `tradingHelpers.ts` created (not yet mounted).

### Active / not finished
- Wire `TradingBottomDrawer` into `page.tsx`: add `alerts` / `positions` state + persistence,
  pass the handlers, and evaluate `shouldTriggerAlert` on every price update.
- Browser notifications + on-chart alert lines.
- Pass `onAddAlert` / `alertCounts` through to `WatchlistPanel` and polish that workflow.
- Fine-tune magnet proximity / bar selection; verify drag-reorder between named lists.
- Full test pass: `npx tsc --noEmit` and `npx eslint src`.

### Gotchas worth remembering
- Adding a drawing tool means touching **four** places: the type union (`trading.ts`), the meta
  array (`drawingTools.ts`), a `case` in `getDrawingGeometry` (`chartDrawing.ts`), and a `GLYPHS`
  entry (`DrawingToolbar.tsx`); optional labels go in `renderDrawing`.
- `AGENTS.md` is regenerated by `next dev` — custom agent notes belong here, not there.
- Dev server may fall back to port 3001 when a Docker container already owns 3000.

---

## 7. Verification commands

```bash
pnpm tsc --noEmit    # type check
pnpm lint            # lint
pnpm test            # vitest
pnpm build           # production build (standalone output for Docker)
```

### RSI pane
- RSI is a second lightweight-charts pane (`addSeries(..., 1)`) with a 0–100 autoscale and stretch
  factor 0.25. Its HTML readout (`rsiOverlay` in `TradingChart.tsx`) is recomputed by
  `updateRsiOverlay()` on every scheduled redraw (resize / pan / crosshair) so it tracks the pane.
- Keep the RSI series price scale **visible** (hiding it with `priceScale().applyOptions({
  visible: false })` makes lightweight-charts throw `ensureNotNull` in `adjustSizeImpl` and freeze
  the pane). `autoscaleInfoProvider` pins the pane to 0–100. `ticksVisible:false` +
  `borderVisible:false` are used; the 70/30 lines and readout are on top.

### Status bar clock
- `TradingBottomDrawer.tsx` shows a 24h `HH:MM:SS UTC±H` clock in the bottom strip beside Alerts.
  The time-zone picker (`src/lib/timeZones.ts`, key `openview_clock_zone_v1`) offers local, UTC,
  exchange and several IANA zones. The `Date` is set only inside `useEffect` — `new Date()` in a
  `useState` initializer breaks Next 16's prerender check.

### Appearance notes
- `src/app/globals.css` owns theme + font-size overrides. `--ov-text-scale` is 1 / 1.3 / 1.5
  for small / medium / large; the `text-[8px]`…`text-[26px]` tiers scale with it. Watchlist
  cells have their own `.ov-watch-*` sizes so they stay readable at medium.
- Cyberdeck theme: topbar/sidebar buttons have a **transparent background when idle/unselected**
  with blue/cyan text; hover shows a dark plate, and active buttons are yellow with dark text.
  Inactive watchlist rows have a light-blue outline; the selected row stays yellow. Keep the
  blue text and transparent idle background on those buttons. Active buttons in the top bar,
  sidebar and details (`Overview` / `News` / `Book`) tabs use yellow text on a translucent yellow
  plate. The left drawing rail stacks all buttons at the top (`justify-start`), not split top/bottom.
- The watchlist and details scroll containers share `.ov-hover-scroll`: scrollbars are hidden until
  the panel is hovered (CSS in `globals.css`, themed thumb colours included).

### Lint config note
- `eslint.config.mjs` disables the experimental React Compiler rules from
  `eslint-plugin-react-hooks` (everything except `rules-of-hooks` and
  `exhaustive-deps`). `react-hooks/purity` and siblings grow unbounded on
  `src/app/page.tsx` and OOM Node even with a 6 GB heap. The disable list is
  derived from `eslint-config-next/core-web-vitals`, so upgrades pick up new
  compiler rules automatically. Do not re-enable them without fixing that.
- `.shots/**` (local browser profiles) is globally ignored — otherwise lint
  reports tens of thousands of problems from minified extension bundles.

Manual UI checks that have worked before: open the tool menu, place a Fib retracement and a Brush
stroke, check `localStorage['openview_drawings_v1']`, toggle the object tree, then `Ctrl+Z` /
`Ctrl+Y` and confirm the drawing count changes.
