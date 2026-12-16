# Draft Room Web SPA

Static single-page application for Cloud9 Kia's Fearless Draft preparation platform.

## Stack

- **Build tool:** Vite 7
- **UI framework:** React 19
- **Language:** TypeScript (strict, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, no `any`, no `@ts-ignore`, zero type assertions enforced by ESLint)
- **State management:** Zustand
- **Styling:** CSS Modules with a dark broadcast theme and bundled `@fontsource-variable/inter` (no runtime CDN fonts)
- **Linting:** ESLint 9 flat config with `typescript-eslint` strict type-checked rules and `eslint-plugin-react-hooks`
- **Unit testing:** Vitest with `@vitest/coverage-v8`
- **End-to-end testing:** Playwright (Chromium)

## Architecture

- `src/core/rules/`: Pure TypeScript Fearless Draft rules engine (no DOM, no React, no fetch). Implements the 20-action pro draft order, `none`/`team`/`global` Fearless variants, undo/redo across action and game boundaries, remaining comfort pools, pool warnings, and JSON serialization.
- `src/core/data.ts`: Runtime loader for `/data/*.json` exports with typed schemas for every pipeline dataset and a built-in dev fixture fallback when exports are absent.
- `src/store/draftStore.ts`: Zustand store connecting the Fearless rules engine, series context, and loaded data.
- `src/components/`: Reusable accessible UI primitives (`SideBadge`, `ChampionIcon`, `WinProbabilityBar`, `ContextBar`, `ComingSoonPanel`).
- `src/views/draft/`: Full 20-action draft board, searchable keyboard-navigable champion picker, series strip (G1 to G5), and remaining comfort pools panel.
- `tests/e2e/`: Playwright end-to-end specs.

## Commands

```bash
pnpm install
pnpm dev
pnpm lint
pnpm test
pnpm test:coverage
pnpm build
pnpm preview
pnpm test:e2e
```

## Offline and Data Policy

- Runs entirely as a static SPA with no server, no database, no analytics, and no runtime API keys.
- Champion square icons load from Riot Data Dragon at runtime and fall back to text badges offline.
- Only aggregate statistics and model parameters belong in `public/data/`.
