# Builder Dev Notes: 1.0.1

## Changed Files

- `morning_trader_mvp/worker_v3/src/render.ts`

## Implementation Notes

- Added `dateControlRow(...)` to render the live clock immediately before the date form on Dashboard, Intake, Review, and Log.
- Removed the Dashboard header quick row containing phase, Log, and JSON links.
- Removed the Log header quick row containing phase and JSON.
- Added Dashboard side panel shell markup:
  - `data-dashboard-main`
  - `data-side-panel`
  - `data-side-toggle`
  - `side-panel-content`
- Added `initDashboardSidePanel()` to toggle/persist collapsed state with localStorage.
- Added CSS for expanded and collapsed grid states.

## Non-Changes

- No provider logic changed.
- No trading rule thresholds changed.
- No KV schema changed.
- No endpoint removed; `/api/status` still exists.

## Evidence Produced By Builder

- `npm run typecheck`
- Local Worker `/health`
- Local Dashboard HTML checks
- Browser click check through `playwright-core` against system Edge
- Screenshots:
  - `docs/1.0.1/qa/dashboard-expanded.png`
  - `docs/1.0.1/qa/dashboard-collapsed.png`
