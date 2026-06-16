# QA Test Run

## 1. Test Environment

| Item | Value |
|---|---|
| Version | 1.2.0 |
| Date | 2026-06-16 |
| OS | Darwin 24.6.0 arm64 |
| Runtime | Node v24.15.0 |
| Package Manager | npm 11.12.1 |
| Browser | Codex in-app browser |
| Local Worker | Wrangler dev on `http://127.0.0.1:8787` |

## 2. Execution Summary

| Total | PASS | FAIL | BLOCKED | SKIPPED |
|---:|---:|---:|---:|---:|
| 16 | 16 | 0 | 0 | 0 |

## 3. Test Results

| Case ID | Result | Evidence | Notes |
|---|---|---|---|
| TC-001 | PASS | Static scan found executable enum in prompt with `momentum_confirm`. | `no_trade` only appears in `no_trade_reason` contexts. |
| TC-002 | PASS | Static scan found matching enum in `PLAN_YAML_CONTRACT.md`. | Non-executable may be empty. |
| TC-003 | PASS | `npm test` exited 0. | Smoke output: setup router, old YAML, category safety, and dashboard render. |
| TC-004 | PASS | `npm run smoke` validates old sample YAML. | Old executable defaults to `low_absorb`. |
| TC-005 | PASS | Smoke validates `made_up_setup` normalization. | Unknown setup does not buy. |
| TC-006 | PASS | Smoke validates phase `925`. | No BUY action emitted. |
| TC-007 | PASS | Smoke validates `弱转强股份`. | 9:35 emits `BUY_SMALL`; trace includes `setup_type=weak_to_strong`. |
| TC-008 | PASS | Smoke validates `趋势回踩股份`. | Stage is `ENTER_ZONE`; 9:35 emits `BUY_SMALL`. |
| TC-009 | PASS | Smoke and browser/curl verify priority filtering. | `锚定股份` not in priority queue. |
| TC-010 | PASS | Browser opened Dashboard and inspected DOM. | Headers include `路由`, `阶段`, `首阻断`, `人工`; routes visible. |
| TC-011 | PASS | `POST /api/plan` with `bad: [` returned 500 and `default_action: NO_TRADE`. | Dirty YAML rejected. |
| TC-012 | PASS | Empty date `2099-01-06` rendered intake prompt. | No plan parsing required. |
| TC-013 | PASS | Same valid fixture uploaded twice to `2099-01-05`; both returned 200. | Dashboard rendered after repeated upload. |
| TC-014 | PASS | Review and Log pages returned expected page markers; Dashboard rendered in browser. | Date retained in routes. |
| TC-015 | PASS | Static scan found no broker/order/account/trading-password terms; Dashboard contains no order controls. | No automatic trading surface. |
| TC-016 | PASS | `npm audit --omit=dev --audit-level=high` exited 0. | Production dependencies report zero high vulnerabilities. |

## 4. Exploratory Testing Notes

- Browser Dashboard verification result:
  - one enhanced decision table
  - five rows
  - `weak_to_strong` and `trend_pullback` visible
  - priority queue contains `弱转强股份`, `趋势回踩股份`, `前排确认股份`
  - priority queue does not contain `锚定股份`
  - document scroll width equals viewport width at 1280px, so no body-level horizontal overflow
- Local Worker upload sequence:
  - `/health` returned 200 and `ok`
  - empty date rendered intake
  - valid fixture upload returned `已保存 plan.yaml`
  - repeated upload returned `已保存 plan.yaml`
  - dirty YAML returned API error with `NO_TRADE`
- Review and Log routes render expected page markers.

## 5. QA Decision

QA_PASS_WITH_RISKS

Reason: all planned QA cases passed. Remaining risk is not a discovered defect; it is that setup-route thresholds are conservative heuristics and still need real trading-day feedback.
