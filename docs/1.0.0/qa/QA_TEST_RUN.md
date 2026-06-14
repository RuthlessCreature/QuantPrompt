# QA Test Run 1.0.0

## Run Metadata

- Date: 2026-06-08
- Target: `morning_trader_mvp/worker_v3`
- Local URL: `http://127.0.0.1:8790`
- Browser viewport test: Microsoft Edge headless via CDP with `1366x768` emulation.

## Results

| ID | Status | Evidence |
| --- | --- | --- |
| QA-001 | PASS | `npm run typecheck` exit code 0. |
| QA-002 | PASS | `/health` returned HTTP 200 and `ok`. |
| QA-003 | PASS | Opening `/` without date contained `2026-06-08` and did not advance to 2026-06-09. |
| QA-004 | PASS | `2099-01-01` after clear rendered missing-plan intake with Review link. |
| QA-005 | PASS | Review Markdown table rendered `<table>`; `/overall.md` returned `text/markdown; charset=utf-8`. |
| QA-006 | PASS | Valid sample plan upload returned 200; status JSON included `tencent+eastmoney+sina+xgb-fallback` and decisions. |
| QA-007 | PASS | Dashboard HTML contained `dashboard-shell`, `side-panel`, and `board-badge`. |
| QA-008 | PASS | Clear-day returned missing-plan state and raw Markdown returned 404. |
| QA-009 | PASS | Empty review returned HTTP 500 error response; no raw Markdown was saved. |
| QA-010 | PASS | Malformed YAML returned HTTP 500 error response; Dashboard remained missing-plan. |
| QA-011 | PASS | Invalid category became `observe`; buy count was 0. |
| QA-012 | PASS | Future-date status exposed 5 data-health entries and pool source detail without crashing. |
| QA-013 | PASS | 925 had 0 buys; 935 and intraday buy caps were not exceeded. |
| QA-014 | PASS | Save, clear, and save-again returned raw `AfterClear` and one decision. |
| QA-015 | PASS | Duplicate review submit returned the second review from raw endpoint. |
| QA-016 | PASS | Concurrent review writes for `2099-01-02`/`2099-01-03` stayed isolated; each date had one decision after plan save. |
| QA-017 | PASS | Refresh values 2/5/10/15/30 were selected correctly; invalid 99 fell back to 5. |
| QA-018 | PASS | No login/password/RBAC markers were present; this matches single trusted operator scope. |
| QA-019 | FAIL | Markdown table/list/code rendered, but blockquote did not render as `<blockquote>`. |
| QA-020 | PASS | Edge CDP 1366x768: Dashboard and Log had `docScrollHeight=768`, `bodyScrollHeight=768`, no body overflow; Dashboard clock moved; Log timeline rendered. |
| QA-021 | PASS | Board-status regression detected current/fallback/history board badge and did not show `退市` or `*ST` radar names. |
| QA-022 | PASS | Live stage/action classes were present or empty-state rendered; live radar stayed separate from plan decisions. |

## Executor Notes

- Initial QA script attempts for QA-011, QA-014, QA-016, QA-017, and QA-021 used the wrong paste field name (`plan_text` instead of `plan_yaml`). Those were executor fixture errors, corrected and rerun with the actual API field.
- Edge headless initially opened a browser sync page; QA-020 was rerun through CDP navigation and `Emulation.setDeviceMetricsOverride` to ensure exact 1366x768 measurement.
- No test case is marked `SKIPPED` or `NOT RUN`.

## QA Status

QA_RUN_READY_WITH_OPEN_ISSUE
