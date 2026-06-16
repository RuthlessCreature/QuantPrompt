# Release Decision

## 1. Decision

APPROVED_WITH_RISKS

## 2. Evidence Summary

| Evidence | Status | Notes |
|---|---|---|
| Spec scope | PASS | Worker setup routing added while preserving manual ChatGPT -> YAML -> Worker workflow. |
| Prompt/contract | PASS | Executable setup enum documented and aligned. |
| Parser | PASS | Old YAML remains compatible; unknown setup normalizes safely. |
| Rule engine | PASS | Setup-router smoke covers 9:25 no-buy, weak-to-strong, trend-pullback, unknown setup, and benchmark safety. |
| Dashboard | PASS | Local browser verified route/stage/first-blocker/manual fields and no body overflow at 1280px. |
| Upload workflow | PASS | Local valid upload, repeated upload, empty date, dirty YAML, Review, and Log paths were tested. |
| No automatic trading | PASS | Static scan and UI inspection found no broker/order/account/trading-password surface. |
| QA | PASS_WITH_RISKS | 16/16 cases passed; suggestions are non-blocking. |
| Retest | PASS_WITH_RISKS | Critical gates and local Worker path passed again. |
| Cloudflare deploy | PASS | Worker deployed and listed at 100% traffic for current version. |
| Deployed health smoke | PARTIAL | Current network cannot connect to `workers.dev`; out-of-band health confirmation required. |

## 3. Open Issues

| Issue ID | Severity | Status | Release Impact |
|---|---|---|---|
| ISSUE-SUG-001 | Suggestion | OPEN | Does not block; add real 1.2 YAML fixture after first operational use. |
| ISSUE-SUG-002 | Suggestion | OPEN | Does not block; review route thresholds after 3-5 trading days. |

## 4. Skipped / Untested Areas

| Area | Status | Notes |
|---|---|---|
| Deployed `/health` from current machine | PARTIAL | Local network times out to `morning-trader-v3.nostalgia-ho.workers.dev`. |
| Real trading-day 1.2 prompt output fixture | NOT_RUN | No real operational 1.2 YAML existed yet; synthetic fixture covers route logic. |
| Route profitability / live-market usefulness | NOT_RUN | Requires several future trading days and manual review; not a software release gate. |
| Automatic trading | NOT_APPLICABLE | Explicitly out of scope. |

## 5. Accepted Risks

- Deployed Worker health must be confirmed from a network that can reach `workers.dev`.
- Setup-route thresholds are conservative first-pass heuristics.
- First real 1.2 ChatGPT-generated YAML should be reviewed before relying on route output operationally.
- Live quote provider quality remains an operational dependency.

## 6. Release Conditions

- Confirm `https://morning-trader-v3.nostalgia-ho.workers.dev/health` returns `ok` from a reachable network.
- On first real 1.2 prompt output, upload YAML and verify:
  - priority queue contains only executable names
  - route values match supported setup enum
  - unknown setup does not produce BUY

## 7. Final Recommendation

Approve 1.2.0 with explicit risks. The core software gates, QA run, retest, local Worker path, and Cloudflare account-side deployment evidence are sufficient for release. The only deployment gap is current-network access to `workers.dev`, which should be confirmed out-of-band before operational reliance.
