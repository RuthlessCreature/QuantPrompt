# Release Checklist

## 1. Required Evidence

| Evidence | Exists | Status | Notes |
|---|---|---|---|
| SPEC | Yes | PASS | `00_SPEC.md` defines observe promotion, category safety, dashboard, and no-auto-trading boundaries. |
| CHANGELOG | Yes | PASS | `01_CHANGELOG.md` exists for 1.3.0. |
| BUILD_RESULT | Yes | PASS | Dev self-check reports typecheck, smoke, npm test, production audit, static scans, and local startup passed. |
| QA_TEST_RUN | Yes | PASS_AFTER_FIX | Initial QA found ISSUE-130 Major; Fixer and Retest verified fixed. |
| ISSUE_LIST | Yes | PASS_WITH_RISK | No open Blocker/Major/Minor; one open Suggestion remains. |
| FIX_REPORT | Yes | PASS | ISSUE-130 fixed; ISSUE-131 intentionally not fixed as non-blocking suggestion. |
| RETEST_REPORT | Yes | PASS_WITH_RISK | Retest decision `RETEST_PASS_WITH_RISKS`. |
| DEPLOYMENT_SOP | Yes | PASS | `05_DEPLOYMENT_SOP.md` includes deploy, post-deploy, rollback, and 1.3 checks. |

## 2. Blocking Checks

| Check | Result | Notes |
|---|---|---|
| Open Blocker = 0 | PASS | Issue summary shows 0. |
| Unaccepted Major = 0 | PASS | ISSUE-130 is FIXED and retested. |
| Core tests not skipped | PASS | No QA test cases skipped; lint/build script absence documented as non-core Dev Self-Check NOT RUN. |
| Rollback plan exists | PASS | SOP documents Wrangler deployment list and rollback. |
| Deployment SOP exists | PASS | `docs/1.3.0/05_DEPLOYMENT_SOP.md`. |
| No auto-trading surface | PASS | Static scan found no broker/order/account terms in Worker source/scripts/samples/package. |
| KV migration risk | PASS | No migration required. |
| Permission risk | PASS | No new auth/trading permission surface. |

## 3. Release Judge Notes

- Release is allowed only as manual decision-support software.
- Observe promotion remains `WAIT/0`; candidate status is a watchlist signal only.
- The remaining suggestion is accepted as a release risk because runtime visibly warns on quote-name mismatch and category gates remain intact.
