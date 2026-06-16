# Builder Dev Notes

## 1. Implemented Scope

| SPEC ID | Status | Notes |
|---|---|---|
| FR-130 | Implemented | Prompt and YAML contract now document optional `promotion_conditions` for observe stocks. |
| FR-131 | Implemented | Parser normalizes missing or non-list `promotion_conditions` to `[]`. |
| FR-132 | Implemented | Worker evaluates observe promotion as `candidate`, `watch`, or `blocked` without changing action from `WAIT`. |
| FR-133 | Implemented | Category safety remains enforced: observe, benchmark, and forbidden cannot emit BUY. |
| FR-134 | Implemented | Dashboard side panel includes `可晋级观察` candidate list. |
| FR-135 | Implemented | Observe rows expose `PROMOTE_CANDIDATE`, `OBSERVE_WATCH`, or `OBSERVE_BLOCKED` via the existing stage/blocker/manual columns. |
| FR-136 | Implemented | Prompt states promotion is manual review only and cannot place observe names into `priority_next_morning`. |
| FR-137 | Implemented | Added 1.3 observe-promotion fixture and expanded smoke coverage. |

## 2. Changed Files

| File | Change | Reason | Related SPEC ID |
|---|---|---|---|
| `combined_a_share_review_and_plan_prompt.md` | Added `promotion_conditions` generation rules, observe safety language, and YAML skeleton field. | Keep ChatGPT-generated YAML aligned with Worker 1.3. | FR-130, FR-136 |
| `morning_trader_mvp/PLAN_YAML_CONTRACT.md` | Added contract constraints for observe promotion conditions. | Document 1.3 YAML contract and safety boundary. | FR-130, FR-136 |
| `morning_trader_mvp/worker_v3/src/types.ts` | Added `PromotionStatus`, `StockPlan.promotion_conditions`, and decision promotion fields. | Carry promotion state through parser, engine, and UI. | FR-131, FR-132 |
| `morning_trader_mvp/worker_v3/src/plan.ts` | Parses `promotion_conditions` with existing list normalizer. | Backward-compatible YAML handling. | FR-131 |
| `morning_trader_mvp/worker_v3/src/engine.ts` | Added observe promotion evaluator and trace step; observe remains `WAIT/0`. | Surface candidate/watch/blocked observe states safely. | FR-132, FR-133, FR-135 |
| `morning_trader_mvp/worker_v3/src/render.ts` | Added `可晋级观察` side-card and promotion stage styles. | Make promoted observe candidates visible without changing trade actions. | FR-134, FR-135 |
| `morning_trader_mvp/worker_v3/samples/observe_promotion_plan.yaml` | Added 1.3 smoke fixture. | Exercise promoted observe, blocked observe, benchmark, forbidden, and priority filtering. | FR-137 |
| `morning_trader_mvp/worker_v3/scripts/plan_render_smoke.mjs` | Expanded smoke assertions for 1.3 fixture and 9:25 safety. | Developer-side regression coverage. | FR-131, FR-137 |
| `morning_trader_mvp/worker_v3/package.json` | Bumped package version to `1.3.0`. | Release version alignment. | FR-139 |
| `morning_trader_mvp/worker_v3/package-lock.json` | Bumped lockfile package version to `1.3.0`. | Release version alignment. | FR-139 |

## 3. API Changes

- `StockPlan` now includes `promotion_conditions: string[]`.
- `Decision` now includes:
  - `promotion_status: "none" | "candidate" | "watch" | "blocked"`
  - `promotion_reason: string`
- Existing routes and request/response endpoints are unchanged.

## 4. UI Changes

- Dashboard side panel now includes a `可晋级观察` card.
- Candidate observe rows keep `WAIT` styling and show `PROMOTE_CANDIDATE` in the stage column.
- Watch/blocked observe rows show `OBSERVE_WATCH` or `OBSERVE_BLOCKED` in the stage column.

## 5. Data Model / Migration Changes

- No KV migration is required.
- Old YAML remains valid; missing `promotion_conditions` becomes `[]`.

## 6. Developer Tests Added

- `scripts/plan_render_smoke.mjs` now verifies:
  - old YAML defaults `promotion_conditions` to `[]`
  - 1.3 fixture parses observe promotion conditions
  - promoted observe becomes `promotion_status=candidate`
  - promoted observe remains `WAIT/0`
  - blocked observe does not appear in `可晋级观察`
  - benchmark/forbidden do not emit BUY
  - priority queue filters observe/benchmark/forbidden
  - 9:25 emits no BUY and never promotes observe to candidate
  - Dashboard contains `可晋级观察` and `PROMOTE_CANDIDATE`

## 7. Assumptions

- Observe promotion is a UI/watchlist state only.
- Candidate heuristics use conservative evidence: no global risk, no sector failure, not 9:25, not nuked, not high-open-low-go, sector confirmation, and at least one condition/route/live hint.
- Human operators must revise a future plan to `category: executable` before any trade route can evaluate BUY.

## 8. Known Limitations

- Promotion thresholds are synthetic and need real trading-day feedback before tuning.
- Candidate status is not persisted separately; it is recomputed from the uploaded plan plus current quote/live context.
- If live minute context is unavailable, the evaluator can still use quote/sector/prompt conditions, but confidence is lower.

## 9. Handoff to Dev Self-Check

Recommended commands:

```bash
cd morning_trader_mvp/worker_v3
npm run typecheck
npm run smoke
npm test
npm audit --omit=dev --audit-level=high
```
