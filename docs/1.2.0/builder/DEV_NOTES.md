# Builder Dev Notes

## 1. Implemented Scope

| SPEC ID | Status | Notes |
|---|---|---|
| FR-120 | Implemented | `setup_type` normalized to enum: `low_absorb`, `weak_to_strong`, `trend_pullback`, `front_switch_board`, `reboard`, `momentum_confirm`, `unknown`. |
| FR-121 | Implemented | Rule engine now routes executable stocks through setup-specific logic after shared risk/category/sector gates. |
| FR-122 | Implemented | Old executable YAML without `setup_type` falls back to `low_absorb`; non-executable empty setup uses `unknown`. |
| FR-123 | Implemented | `weak_to_strong` route no longer requires low-absorb pullback shape. |
| FR-124 | Implemented | `trend_pullback` route uses `entry_zone_low`, `entry_zone_high`, and `invalid_price`. |
| FR-125 | Implemented | `front_switch_board`, `reboard`, and `momentum_confirm` share a conservative confirmation route. |
| FR-126 | Implemented | Dashboard shows route, setup stage, first blocker, and manual check fields. |
| FR-127 | Implemented | Category gate still blocks benchmark/observe/forbidden before setup routing. |
| FR-128 | Implemented | Added reusable setup-router fixture and `npm test` script. |
| FR-129 | Pending Later Stages | Release documentation remains for later QualityIteration phases. |

## 2. Changed Files

| File | Change | Reason | Related SPEC ID |
|---|---|---|---|
| `combined_a_share_review_and_plan_prompt.md` | Updated setup enum and removed `no_trade` from executable setup types; added `momentum_confirm`. | Align prompt output with Worker routes. | FR-120 |
| `morning_trader_mvp/PLAN_YAML_CONTRACT.md` | Updated setup enum and fallback language. | Keep YAML contract consistent with prompt and parser. | FR-120 |
| `morning_trader_mvp/worker_v3/package.json` | Bumped version to 1.2.0 and added `npm test`. | Provide formal local gate. | FR-128 |
| `morning_trader_mvp/worker_v3/package-lock.json` | Bumped package version metadata. | Keep lock metadata aligned. | FR-128 |
| `morning_trader_mvp/worker_v3/src/types.ts` | Added `SetupType`; added setup explanation fields to `Decision`. | Type setup routing and dashboard explanation. | FR-120, FR-126 |
| `morning_trader_mvp/worker_v3/src/plan.ts` | Normalized setup type with executable-only fallback. | Preserve old YAML while avoiding misleading non-executable route labels. | FR-120, FR-122 |
| `morning_trader_mvp/worker_v3/src/engine.ts` | Added setup router and setup-specific route functions. | Make decisions setup-aware after shared gates. | FR-121 through FR-127 |
| `morning_trader_mvp/worker_v3/src/render.ts` | Rendered route/stage/first-blocker/manual-check fields. | Improve operator actionability. | FR-126 |
| `morning_trader_mvp/worker_v3/samples/setup_router_plan.yaml` | Added reusable setup-router fixture. | Support repeatable smoke coverage. | FR-128 |
| `morning_trader_mvp/worker_v3/scripts/plan_render_smoke.mjs` | Rewrote smoke test to parse old/new YAML, run `runRuleEngine`, and render Dashboard. | Cover setup routing and category safety. | FR-122, FR-123, FR-124, FR-127, FR-128 |

## 3. API Changes

- No route or endpoint change.
- `Decision` now carries additional fields:
  - `setup_type`
  - `setup_stage`
  - `first_blocker`
  - `next_manual_check`

These fields are additive for `/api/status` consumers.

## 4. UI Changes

- Plan execution table now labels setup explanation as:
  - `路由`
  - `阶段`
  - `首阻断`
  - `人工`
- Existing entry zone, low-absorb zone, VWAP, invalid price, and first-reduce price columns remain.

## 5. Data Model / Migration Changes

- No KV migration.
- Old YAML remains valid.
- Missing executable `setup_type` defaults to `low_absorb`.
- Missing non-executable `setup_type` defaults to `unknown`.
- Unknown setup strings normalize to `unknown` and never auto-buy.

## 6. Developer Tests Added

- Added `morning_trader_mvp/worker_v3/samples/setup_router_plan.yaml`.
- Updated `npm run smoke` to verify:
  - old YAML compatibility
  - setup type parsing
  - unknown setup normalization
  - 9:25 no-buy behavior
  - `weak_to_strong` BUY_SMALL at 9:35
  - `trend_pullback` entry-zone routing
  - benchmark no-buy safety
  - dashboard render labels and priority filtering
- Added `npm test` as `npm run typecheck && npm run smoke`.

## 7. Assumptions

- `low_absorb` remains the default route for old executable YAML.
- `weak_to_strong` can use recovery above open/VWAP and plan condition evidence instead of low-absorb pullback.
- `front_switch_board`, `reboard`, and `momentum_confirm` should be conservative confirmation routes in this iteration.
- Live pool risk remains a prerequisite for buy-like actions.

## 8. Known Limitations

- Setup thresholds are conservative heuristics and require real-market review after several trading days.
- Route smoke tests use synthetic quotes/live pool data; QA should still run local Worker upload/render checks.
- Dashboard table remains dense on small viewports.
- Cloudflare deployment and deployed health smoke remain later-stage responsibilities.

## 9. Handoff to Dev Self-Check

Suggested commands:

```bash
cd morning_trader_mvp/worker_v3
npm run typecheck
npm run smoke
npm test
npm audit --omit=dev --audit-level=high
```

Suggested static scans:

```bash
rg -n "东方财富|自动交易|下单|broker|order" src package.json scripts samples
rg -n "TODO|FIXME|debugger" src scripts
```
