# QA Test Run

## 1. Test Environment

| Item | Value |
|---|---|
| Date | 2026-06-16 |
| Host | Darwin 24.6.0 arm64 |
| Node | v24.15.0 |
| npm | 11.12.1 |
| Worker | `morning_trader_mvp/worker_v3`, version `1.3.0` |
| Local Server | Wrangler local on `http://localhost:8792` |
| Browser | Codex in-app browser via Browser runtime |
| Test Data | `samples/observe_promotion_plan.yaml`, existing old/setup samples, malformed YAML `stocks: [` |

## 2. Execution Summary

| Total | PASS | FAIL | BLOCKED | SKIPPED |
|---|---|---|---|---|
| 17 | 16 | 1 | 0 | 0 |

## 3. Test Results

| Case ID | Result | Evidence | Notes |
|---|---|---|---|
| TC-130 | PASS | Static scan found `promotion_conditions` and observe safety rules in prompt. | Prompt forbids observe priority and BUY. |
| TC-131 | PASS | Static scan found 1.3 contract constraints in `PLAN_YAML_CONTRACT.md`. | Contract states no category mutation/no trade permission. |
| TC-132 | PASS | `npm test` exited 0. | Old sample defaults `promotion_conditions` to `[]`. |
| TC-133 | PASS | `npm test` exited 0. | 1.3 fixture condition arrays parsed. |
| TC-134 | PASS | `npm test` exited 0. | Synthetic 9:35 smoke marks `晋级观察股份` candidate. |
| TC-135 | PASS | `npm test` exited 0. | Promoted observe remains `WAIT/0`; stage `PROMOTE_CANDIDATE`. |
| TC-136 | PASS | `npm test` exited 0. | Blocked observe does not appear in candidate section. |
| TC-137 | PASS | `npm test` exited 0 and `/api/status?phase=935` had `unsafeCount=0`. | Benchmark/forbidden did not BUY. |
| TC-138 | FAIL | Local Dashboard after upload showed `可晋级观察` but candidate list was `无`; Log initial status phase was `925` despite Shanghai morning test context. | See ISSUE-130. Deterministic smoke render still covers candidate HTML. |
| TC-139 | PASS | Browser DOM: priority section was `优先队列 / 可交易股份`; no observe/benchmark/forbidden leak. | Local Dashboard evidence. |
| TC-140 | PASS | `npm test` exited 0; local Log auto phase also showed observe rows `WAIT`. | 9:25 emits no BUY and no candidate. |
| TC-141 | PASS | Static scan for broker/order/account terms returned no matches. | No auto-trading surface found. |
| TC-142 | PASS | `POST /api/plan` with 1.3 fixture returned 200; Dashboard returned 200. | Upload/render integration works. |
| TC-143 | PASS | Dirty YAML `stocks: [` returned 500 with `YAMLParseError`; Worker did not crash. | Error response includes `default_action=NO_TRADE`. |
| TC-144 | PASS | Same valid YAML uploaded twice; both responses returned 200 and Dashboard rendered. | Duplicate submit stable. |
| TC-145 | PASS | Empty date `2099-01-07` returned 200 with missing-plan intake page. | Empty state stable. |
| TC-146 | PASS | Browser opened Dashboard, Review, and Log; titles rendered and no `操作失败` page. | Navigation/refresh route coverage. |

Additional command evidence:

- `npm audit --omit=dev --audit-level=high`: PASS, `found 0 vulnerabilities`.
- Browser DOM check: `hasPromotionHeading=true`, `hasObserveName=true`, `observeRowsWait=true`, `nonExecutablePriorityLeak=false`.
- Screenshot saved at `/tmp/quantprompt-1.3-dashboard.png`.

## 4. Exploratory Testing Notes

- Valid upload, duplicate upload, dirty upload, Dashboard, Review, Log, Health, and empty-date routes all returned expected HTTP statuses.
- Real provider data caused quote-name mismatch warnings for synthetic fixture stock names; the UI surfaced warnings correctly.
- The auto phase used by Dashboard/Log followed the host runtime timezone and produced `925` during this test, which can suppress non-925 promotion states on the page.

## 5. QA Decision

QA_BLOCKED
