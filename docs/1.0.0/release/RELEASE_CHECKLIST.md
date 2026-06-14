# Release Checklist 1.0.0

## Artifact Gate

| Item | Status | Evidence |
| --- | --- | --- |
| Spec docs exist | PASS | `00_SPEC.md` through `06_TEST_ACCOUNTS.md` exist. |
| Builder docs exist | PASS | `builder/DEV_NOTES.md`, `SELF_CHECK.md`, `BUILD_RESULT.md` exist. |
| QA plan exists | PASS | `qa/QA_TEST_PLAN.md` and `qa/QA_TEST_CASES.md` exist. |
| QA run exists | PASS | `qa/QA_TEST_RUN.md` exists. |
| Issue list exists | PASS | `qa/ISSUE_LIST.md` exists. |
| Fix docs exist | PASS | `fix/FIX_REPORT.md` and `fix/ISSUE_RESOLUTION.md` exist. |
| Retest report exists | PASS | `qa/RETEST_REPORT.md` exists. |

## Quality Gate

| Item | Status | Evidence |
| --- | --- | --- |
| No `SKIPPED` / `NOT RUN` test status | PASS | QA run and retest reports record PASS/FAIL only; retest has no skipped/not-run item. |
| Open blocker count | PASS | `ISSUE_LIST.md` shows open blockers 0 after retest. |
| Typecheck | PASS | `npm run typecheck` passed in Dev Self-Check, Fixer self-check, and QA Retest. |
| Local smoke | PASS | Health, upload/read/clear, status, Dashboard, Review, Log, board status, refresh, duplicate/concurrent, and browser viewport were tested. |
| Browser viewport | PASS | Edge CDP at 1366x768 showed Dashboard/Log no body overflow. |

## Accepted Risks

| Risk | Status | Release Judge Note |
| --- | --- | --- |
| Public provider volatility | Accepted | UI exposes data-health/fallback detail; provider instability is not hidden as a valid live signal. |
| Single trusted operator | Accepted | In scope for 1.0.0; Cloudflare account/URL exposure is the permission boundary. |

## Checklist Decision

All required release checklist items are PASS. Accepted risks are documented and do not block RC.
