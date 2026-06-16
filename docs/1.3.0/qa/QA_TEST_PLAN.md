# QA Test Plan

## 1. Test Scope

Version 1.3.0 QA covers observe promotion from prompt/contract through Worker parsing, rule evaluation, Dashboard rendering, local upload flow, and release safety:

- `promotion_conditions` prompt and YAML contract.
- Parser backward compatibility for old YAML and 1.3 YAML.
- Observe promotion states: `candidate`, `watch`, `blocked`.
- Category safety: observe/benchmark/forbidden never emit BUY.
- 9:25 phase safety.
- Dashboard `可晋级观察`, row stage/blocker/manual display, priority filtering.
- Local Worker upload/render/review/log navigation.
- Dirty YAML rejection and repeated upload behavior.
- Static no-auto-trading boundary.

## 2. Out of Scope

- Real trading profitability and threshold calibration: SPEC explicitly excludes profit validation.
- Oriental Fortune or broker automation: SPEC excludes automatic trading/order/account APIs.
- New auth/RBAC: Worker has no user authentication in this iteration.
- KV migration testing: no migration is required.
- External market-data correctness: only Worker behavior with available/synthetic data is in scope.

## 3. Test Strategy

- Static inspection: prompt/contract fields and forbidden auto-trading surface.
- Developer automated regression: `npm test` smoke coverage for parser, engine, and HTML render.
- Integration: run Worker locally with Wrangler, upload 1.3 fixture, inspect Dashboard/Review/Log routes.
- Negative testing: dirty YAML, empty/missing plan, priority pollution, 9:25 no-buy.
- Manual exploratory: browser refresh, navigation, duplicate submit, and local KV persistence.

## 4. Test Matrix

| Module | Scenario | Role | Input | Expected | Risk | Test Type | Priority |
|---|---|---|---|---|---|---|---|
| Prompt | `promotion_conditions` documented | Maintainer | Prompt file | Field exists and states observe remains non-tradable | ChatGPT emits unsafe YAML | Static | P0 |
| Contract | YAML contract documents 1.3 field | Maintainer | Contract file | Field is list-only, observe-only, non-BUY | Prompt/runtime drift | Static | P0 |
| Parser | Old YAML without field | Viewer | Existing sample | Parses with `promotion_conditions=[]` | Backward incompatibility | Automated | P0 |
| Parser | 1.3 fixture | Viewer | `observe_promotion_plan.yaml` | Observe conditions parse as arrays | New field ignored/malformed | Automated | P0 |
| Engine | Observe promotion candidate | Viewer | Candidate quote/live context | `promotion_status=candidate`, action `WAIT`, position 0 | Candidate mistaken as BUY | Automated | P0 |
| Engine | Blocked observe | Viewer | Nuke/high-risk quote | `promotion_status=blocked`, not in side list | Risk stock surfaced as candidate | Automated | P0 |
| Engine | 9:25 phase | Viewer | 1.3 fixture, phase `925` | No BUY; observe not candidate | Premarket unsafe signal | Automated | P0 |
| Engine | Category safety | Viewer | benchmark/forbidden entries | No BUY emitted | Category gate regression | Automated | P0 |
| UI | Dashboard promotion list | Viewer | 1.3 fixture | Shows `可晋级观察` and promoted name only | Candidate invisible or polluted | Integration/E2E | P0 |
| UI | Row stages | Viewer | 1.3 fixture | Shows `PROMOTE_CANDIDATE`, `OBSERVE_BLOCKED` | Operator lacks reason | Integration/E2E | P0 |
| UI | Priority filter | Viewer | Summary containing observe/benchmark/forbidden | Priority only shows executable | Non-tradable leaked into action queue | Integration/E2E | P0 |
| Upload | Valid plan submit | Operator | 1.3 YAML | Save succeeds and Dashboard renders | Frontend/backend mismatch | E2E | P0 |
| Upload | Dirty YAML submit | Operator | Broken YAML | Rejects with error, old saved plan remains usable | Bad plan corrupts state | E2E | P0 |
| Persistence | Duplicate upload same date | Operator | Same fixture twice | Route remains stable; no crash | Repeated submit instability | E2E | P1 |
| Navigation | Review/Dashboard/Log | Viewer | Saved fixture | Refresh/back/navigation preserve state | Operator loses view context | Manual/E2E | P1 |
| Empty data | Missing date/plan | Viewer | Date with no plan | Intake page renders, no crash | Empty-state failure | Manual/E2E | P1 |
| Security boundary | Static auto-trading scan | Maintainer | Source/scripts/samples | No broker/order/account surface | Scope creep into auto trading | Static | P0 |

## 5. High-Risk Areas

- Observe candidate wording may look like a buy signal.
- `priority_next_morning` can contain unsafe names from prompt output; runtime must filter.
- 9:25 and missing/weak quote paths can accidentally become candidates.
- Side panel slicing/rendering can include blocked observe rows by mistake.
- Old YAML compatibility can break if new fields are assumed required.

## 6. Required Test Data

- Existing old sample: `morning_trader_mvp/samples/sample_plan.yaml`.
- Existing setup router sample: `morning_trader_mvp/worker_v3/samples/setup_router_plan.yaml`.
- New 1.3 sample: `morning_trader_mvp/worker_v3/samples/observe_promotion_plan.yaml`.
- Local Wrangler KV namespace in local mode.
- Browser pointed to local Worker.

## 7. Automation Candidates

- Keep parser/engine/render checks in `scripts/plan_render_smoke.mjs`.
- Add future API-level tests for `/api/plan` dirty YAML rejection and duplicate upload.
- Add Playwright-style browser assertions for Dashboard side panel and row stage.

## 8. Manual Exploratory Checklist

- Rapidly submit the same valid YAML twice.
- Refresh Dashboard, Review, and Log after upload.
- Use browser back from Dashboard to Review and return.
- Test an empty date with no plan.
- Paste dirty YAML and confirm rejection.
- Simulate network/live provider delay where practical.
- Confirm no role/account UI grants trading permission.
- Run two local uploads close together and ensure the latest saved plan renders.
- Collapse/expand the Dashboard side panel after promotion list renders.

## 9. Missing Requirements

- No precise production threshold for promotion heuristics; QA can only validate conservative behavior and safety boundaries.
- No formal auth/RBAC model exists, so permission coverage is limited to absence of trading controls and public read-only behavior.
