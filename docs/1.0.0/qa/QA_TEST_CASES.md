# QA Test Cases 1.0.0

## Cases

| ID | Requirement IDs | Type | Steps | Expected Result |
| --- | --- | --- | --- | --- |
| QA-001 | REQ-010 | Build | Run `npm run typecheck` in `morning_trader_mvp/worker_v3`. | Command exits 0. |
| QA-002 | REQ-010 | Happy | `GET /health`. | HTTP 200, body contains `ok`. |
| QA-003 | REQ-001 | Boundary | `GET /` without `date` on 2026-06-08 Asia/Shanghai. | HTML contains 2026-06-08, not the next day. |
| QA-004 | REQ-002 | Negative / empty data | Clear `2099-01-01`, then `GET /?date=2099-01-01`. | HTTP 200 missing-plan intake, no generated plan content. |
| QA-005 | REQ-003 | Persistence | POST review Markdown with a table for `2099-01-01`, then read `/review` and `/overall.md`. | Review renders `<table>`; raw endpoint returns `text/markdown` and raw table text. |
| QA-006 | REQ-004 | Happy / integration | POST valid `sample_plan.yaml` for `2099-01-01`, then `GET /api/status?date=2099-01-01&phase=925`. | HTTP 200 JSON includes provider and decisions. |
| QA-007 | REQ-006, REQ-007, REQ-023 | Frontend integration | `GET /?date=2099-01-01&tab=plan&refresh=5`. | Dashboard HTML contains dashboard shell, board badges/column, and side signal panel. |
| QA-008 | REQ-005 | State transition | POST clear-day for `2099-01-01`, then read Dashboard and `/overall.md`. | Dashboard returns missing-plan intake; raw Markdown returns 404. |
| QA-009 | REQ-003 | Negative | POST empty review text for `2099-01-01`. | Error response is visible; empty Markdown is not saved as valid review. |
| QA-010 | REQ-004 | Dirty data | POST malformed YAML for `2099-01-01`. | Error response is visible; status/dashboard does not treat it as a valid plan. |
| QA-011 | REQ-004, REQ-016 | Dirty data | POST plan with invalid category text. | Invalid category cannot produce executable buy; status keeps it out of direct buy. |
| QA-012 | REQ-013, REQ-025 | Empty/fallback data | `GET /api/status?date=2099-01-01&phase=intraday` after a valid plan upload. | JSON exposes provider health and empty/fallback detail without crashing. |
| QA-013 | REQ-018, REQ-019, REQ-020 | State transition | Compare actions for `phase=925`, `phase=935`, and `phase=intraday`. | 925 has no `BUY_*`; 935 cannot exceed 5% buy; intraday buy, if any, respects caps. |
| QA-014 | REQ-005 | Persistence | Save plan and review, clear day, then save again for the same date. | Last save works after clear; cleared old data does not persist. |
| QA-015 | REQ-003, REQ-004 | Duplicate submit | Submit review A then review B for same date. | Raw endpoint returns review B, proving last-write-wins. |
| QA-016 | REQ-003, REQ-004 | Concurrent operation | Save different reviews/plans for `2099-01-02` and `2099-01-03`. | Each date returns its own review/plan status; no cross-contamination. |
| QA-017 | REQ-008 | Refresh/navigation | Open Dashboard links/forms with `refresh=2`, `5`, `10`, `15`, `30`, and invalid `99`. | Supported values are preserved/selected; invalid falls back to 5. |
| QA-018 | Permissions | RBAC / permission | Inspect UI/API for login-gated actions. | No app-level RBAC exists; this matches documented single trusted operator scope. |
| QA-019 | REQ-003, REQ-022 | Frontend integration | Review Markdown with table, code, list, and quote renders in `/review`. | HTML contains semantic elements for table/code/list/blockquote. |
| QA-020 | REQ-009, REQ-024 | Frontend/browser | In browser at 1366x768, open Dashboard and Log; measure body scroll and clock movement. | Dashboard body does not exceed viewport; clock ticks; Log timeline container renders. |
| QA-021 | REQ-012, REQ-013, REQ-014, REQ-015, REQ-025 | Regression | Upload a focused board-status plan for 2026-06-05/2026-06-08 and inspect Dashboard/API. | Current/fallback/history board labels appear; ST/delisting names do not appear in live radar. |
| QA-022 | REQ-016, REQ-017, REQ-020, REQ-021, REQ-022 | Regression | Inspect `/api/status` and Dashboard/Live tabs for action/stage colors and decision isolation. | Only plan executable stocks can buy; live radar remains observe-only; stages/actions are color classes in HTML. |

## Recording Rules

For every case, QA Executor must record:

- Status: PASS or FAIL.
- Evidence: command, HTTP status, or browser measurement.
- Issue ID if failed.

`SKIPPED` and `NOT RUN` are forbidden statuses for this release gate.
