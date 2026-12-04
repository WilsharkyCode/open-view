<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# AGENTS.md

## Commands (run from the repo root)
- Install: `pnpm install`
- Dev server: `pnpm dev`
- Build: `pnpm build`
- Test, all: `pnpm test`
- Test, one file: `pnpm vitest run path/to/file.test.ts`
- Lint and fix: `pnpm lint --fix`
- Typecheck: `pnpm tsc --noEmit`
Run lint, typecheck and the tests for files you touched before you call a task done.

## Stack
Next.js 16 App Router (Turbopack, Cache Components), React 19, TypeScript 5 (strict), Tailwind 4, lightweight-charts 5. No database: state persists in `localStorage`. Package manager is pnpm. Never use npm or yarn.

## Code style (only what the linter does not enforce)
- Default exports stay where they already are (`src/components/*`, `src/app/page.tsx`, `src/app/layout.tsx`); use named exports for new modules elsewhere.
- Server Components by default. Add `'use client'` only for hooks or event handlers. This app's chart shell (`src/app/page.tsx`) is already a Client Component — do not convert it.
- Fetch in the page (or a Next.js API route) and pass data down as props. Components under `src/components/` must never fetch.
- The chart overlay redraws at 60fps: keep high-frequency interaction state in refs (`stateRef`, `draftRef`, etc.) and React state only for UI that renders.
- SVG tool glyphs are inline in `DrawingToolbar.tsx`; icon imports come from `lucide-react`.

## Architecture
- `src/app/` routes + API routes · `src/components/` shared UI · `src/lib/` business logic · `src/types/` shared TypeScript types.
- `src/lib/` must never import from `src/app/`.
- Charts render with lightweight-charts; drawings and annotations are a synchronized canvas overlay (`TradingChart.tsx` + `lib/chartDrawing.ts` + `lib/drawingTools.ts`).
- `src/app/page.tsx` owns nearly all state, persistence, live ticks, keyboard shortcuts and handlers; read it before changing a feature's wiring.
- Detailed feature map, persistence keys, and work status: see `AGENT_NOTES.md`.

## Boundaries
- Never edit `node_modules/`, `.next/`, or the generated Next.js rule block above. Put custom agent notes in this file below the block, or in `AGENT_NOTES.md`.
- Never commit `.env*` or any file containing a key.
- Ask before adding a dependency, changing CI, or touching `Dockerfile` / `docker-compose.yml`.

## Git
- Conventional commits: `feat:`, `fix:`, `chore:`, `docs:`. Branch: `type/short-description`.
- One PR per change. In the PR description say what changed and how you tested it.

## Nested files
A package with its own rules carries its own AGENTS.md next to its code. The nearest file wins.
