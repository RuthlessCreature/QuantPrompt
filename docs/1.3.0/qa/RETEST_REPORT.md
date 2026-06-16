# QA Retest Report

## 1. Retest Summary

| Total Fixed Claims | Verified Fixed | Reopened | Blocked |
|---|---|---|---|
| 1 | 1 | 0 | 0 |

## 2. Issue Retest Results

| Issue ID | Fixer Status | Retest Result | Evidence | Notes |
|---|---|---|---|---|
| ISSUE-130 | FIXED | PASS | `npm test` PASS; default `/api/status?date=2099-01-06` returned `phase=intraday`; Browser Log page initial JSON returned `phase=intraday`. | Host timezone no longer keeps Dashboard/Log in `925`. |
| ISSUE-131 | WONT_FIX | ACCEPTED_RISK | Browser Dashboard still surfaces quote mismatch warnings while preserving safety. | Non-blocking test-data/harness suggestion. |

## 3. Regression Results

| Area | Result | Notes |
|---|---|---|
| Typecheck + smoke | PASS | `npm test` exited 0 and includes Asia/Shanghai `autoPhase()` regression assertions. |
| Production audit | PASS | `npm audit --omit=dev --audit-level=high` found 0 vulnerabilities. |
| Static auto-trading scan | PASS | No broker/order/account terms found in Worker source/scripts/samples/package. |
| Local upload/render | PASS | `POST /api/plan` returned 200; Dashboard returned 200. |
| Dashboard safety | PASS | Browser DOM: `hasPromotionHeading=true`, `observeRowsWait=true`, `nonExecutablePriorityLeak=false`. |
| Log phase | PASS | Browser DOM parsed `initial-status-json.phase=intraday`. |
| Empty date | PASS | Empty date returned 200 with intake page. |

## 4. Reopened Issues

None.

## 5. Retest Decision

RETEST_PASS_WITH_RISKS
