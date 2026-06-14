# QA Test Plan 1.0.0

## Objective

Independently verify that Worker V3 1.0.0 satisfies `docs/1.0.0/00_SPEC.md` and is safe to freeze as the current baseline.

## Scope

Test target:

- Local Worker: `http://127.0.0.1:8790`
- Source path: `morning_trader_mvp/worker_v3`
- Docs path: `docs/1.0.0`

## Entry Criteria

- Spec Owner docs exist.
- Builder docs exist.
- `npm run typecheck` can be run by QA.
- Local Wrangler dev server can be started or is already running.

## Exit Criteria

- Every test case in `QA_TEST_CASES.md` is executed with PASS or FAIL.
- No case is marked `SKIPPED` or `NOT RUN`.
- `ISSUE_LIST.md` exists.
- Open issues are explicitly classified by severity.
- Release Judge receives a clear QA status.

## Coverage Matrix

| Coverage Area | Test Cases |
| --- | --- |
| Happy path | QA-001, QA-002, QA-006, QA-007, QA-008 |
| Negative path | QA-004, QA-009, QA-010, QA-011 |
| Boundary cases | QA-003, QA-012, QA-016, QA-017 |
| RBAC / permission | QA-018 |
| State transition | QA-005, QA-008, QA-013, QA-014 |
| Duplicate submit | QA-015 |
| Concurrent operation | QA-016 |
| Empty data | QA-004, QA-012 |
| Dirty data | QA-010, QA-011 |
| Refresh / back / navigation | QA-017, QA-020 |
| Frontend-backend integration | QA-006, QA-007, QA-019, QA-020 |
| Persistence | QA-005, QA-006, QA-008, QA-014, QA-015, QA-016 |
| Regression impact | QA-001, QA-012, QA-021, QA-022 |

## Test Data Strategy

Use local Wrangler KV only. Use disposable dates where possible:

- `2099-01-01`: missing/empty data, upload, clear, duplicate tests.
- `2099-01-02` and `2099-01-03`: concurrent isolation tests.
- `2026-06-08`: current-date/default-date and live-provider health tests.
- `2026-06-05`: fallback/current board-status regression where provider data is available.

Use `morning_trader_mvp/samples/sample_plan.yaml` for general plan upload. Use form-pasted minimal YAML for board-status and dirty-data tests.

## Risk Areas

- External provider responses can vary during the run.
- Encoding of legacy sample YAML is visually mojibake in PowerShell but still valid YAML.
- Cloudflare KV local persistence may retain earlier local test data; clear disposable test dates before and after tests.

## QA Independence Rules

- QA does not modify source code.
- QA writes only under `docs/1.0.0/qa/`.
- QA may execute local commands and HTTP calls.
- QA must record any failure in `ISSUE_LIST.md`.
