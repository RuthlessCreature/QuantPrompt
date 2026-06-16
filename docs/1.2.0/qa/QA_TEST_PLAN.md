# QA Test Plan

## 1. Test Scope

This QA pass covers 1.2.0 Worker V4 Setup Router behavior:

- Prompt and YAML contract setup-type enum.
- Backward-compatible YAML parsing.
- Setup-specific routing in Worker rule engine.
- Category safety for benchmark/observe/forbidden.
- 9:25 no-buy behavior.
- Dashboard route/stage/blocker/manual explanation.
- Upload/render workflow against local Worker.
- Dirty YAML rejection and empty-date intake.
- No automatic trading surface.

## 2. Out of Scope

- Automatic broker trading and East Money order placement: explicitly out of scope and must be absent.
- Full real-market profitability validation: requires live trading-day observation, not release QA.
- New authentication/RBAC: Worker has no new auth system.
- Cloudflare production deploy smoke: Release Judge responsibility after QA evidence is complete.

## 3. Test Strategy

- Static checks: verify prompt/contract enum and no-auto-trading surface.
- Developer gate re-run: independently run `npm test`.
- Integration checks: parse fixtures, run local Worker upload, dirty YAML rejection, and dashboard render.
- E2E/browser check: open local dashboard and inspect visible labels/priority/category behavior.
- Manual exploratory: date navigation, refresh, empty state, repeated upload, and malformed input.

## 4. Test Matrix

| Module | Scenario | Role | Input | Expected | Risk | Test Type | Priority |
|---|---|---|---|---|---|---|---|
| Prompt | Setup enum present | Maintainer | Prompt file | Lists six supported executable setup types | Prompt drift | Static | P0 |
| Contract | Setup enum and fallback present | Maintainer | Contract file | Contract matches prompt enum | YAML mismatch | Static | P0 |
| Parser | Old YAML compatibility | Viewer | `samples/sample_plan.yaml` | Parses and old executable defaults to low_absorb | Backward regression | Integration | P0 |
| Parser | Unknown setup | Viewer | `made_up_setup` fixture | Normalizes to `unknown` and no auto-buy | Unsafe drift | Integration | P0 |
| Engine | 9:25 phase | Viewer | Setup fixture | No BUY actions | Premature trade | Integration | P0 |
| Engine | Weak-to-strong route | Viewer | Weak-to-strong fixture | Does not require low-absorb pullback; 9:35 can BUY_SMALL | False negative | Integration | P0 |
| Engine | Trend pullback route | Viewer | Entry zone/invalid price fixture | Uses zone and invalid price | Wrong buy zone | Integration | P0 |
| Engine | Non-executable safety | Viewer | Benchmark in priority summary | No BUY; priority queue filters benchmark | Benchmark promoted | Integration | P0 |
| Dashboard | Setup explanation | Viewer | Rendered dashboard | Shows route/stage/first blocker/manual check | Operator confusion | E2E | P0 |
| Upload | Dirty YAML | Viewer | Malformed YAML | Rejected and defaults to no-trade error response | Bad persistence | Integration | P1 |
| State | Empty date | Viewer | Date with no plan | Intake page renders | Empty state break | E2E | P1 |
| State | Repeated upload | Viewer | Same date valid plan twice | Latest valid plan renders, no crash | Duplicate submit | Integration | P1 |
| Navigation | Tabs and refresh | Viewer | Dashboard/review/log | Pages render and date retained | Navigation regression | E2E | P1 |
| Network | Live provider delay/failure | Viewer | Local Worker dashboard | Plan render remains safe or error is explicit | Hidden stale state | Manual | P1 |
| Security | No auto trading | Maintainer | Changed files | No order/broker/account/trading password surface | Scope creep | Static | P0 |

## 5. High-Risk Areas

- Setup route thresholds accidentally allowing BUY in 9:25.
- Unknown setup values accidentally falling back to buyable routes.
- Non-executable categories entering priority queue or buy action.
- Dashboard column changes causing unreadable layout.
- Synthetic fixtures passing while local upload/render path fails.
- Full dev dependency vulnerabilities being confused with production vulnerabilities.

## 6. Required Test Data

- `morning_trader_mvp/samples/sample_plan.yaml`
- `morning_trader_mvp/worker_v3/samples/setup_router_plan.yaml`
- Local Worker date values such as `2099-01-05` and `2099-01-06`.
- Malformed YAML payload: `bad: [`
- Current Worker package dependencies installed with `npm ci --ignore-scripts`.

## 7. Automation Candidates

- `npm test`
- Static enum scan.
- Static no-auto-trading scan.
- Local `/health` curl.
- Local `/api/plan` valid upload.
- Local `/api/plan` malformed upload.
- Rendered HTML label scan for route/stage/blocker/manual.

## 8. Manual Exploratory Checklist

- Rapidly upload the same valid YAML twice.
- Refresh Dashboard after upload.
- Use browser back between Review and Dashboard.
- Open an empty future date.
- Paste dirty YAML and confirm it is rejected.
- Confirm no UI button implies automatic order placement.
- Confirm benchmark in `priority_next_morning` does not appear in priority queue.
- Simulate slow live provider by observing dashboard request duration and resulting error or render.
- Account switching is not applicable because Worker has no auth; verify no new auth UI appears.
- Concurrent operation: perform two sequential uploads for the same date and verify the latest valid upload wins.

## 9. Missing Requirements

- Exact route thresholds are intentionally conservative implementation heuristics, not product-guaranteed trading rules.
- Production deployed `/health` may be blocked by local network to `workers.dev`; Release Judge must record actual deploy evidence.
