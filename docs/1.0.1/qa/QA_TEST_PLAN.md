# QA Test Plan: 1.0.1

## Scope

Validate the 1.0.1 UI changes:

- Header live clock placement.
- Removal of the old `auto/Log/JSON` header row.
- Dashboard side context panel collapse/expand behavior.
- No one-screen regression at 1366x768.
- No regression to local Worker boot or typecheck.

## Environment

- Project root: `E:\GitHub\QuantPrompt`
- Worker root: `E:\GitHub\QuantPrompt\morning_trader_mvp\worker_v3`
- Local URL: `http://127.0.0.1:8788`
- Browser: Microsoft Edge through `playwright-core`
- Viewport: `1366x768`
- Sample date: `2026-06-01`

## Required Evidence

- Typecheck command output.
- Local `/health` HTTP 200.
- Dashboard HTML absence/presence assertions.
- Log HTML absence/presence assertions.
- Browser click result for side panel collapse and restore.
- Screenshots for expanded and collapsed dashboard.
- `ISSUE_LIST.md` must exist even if no issues are open.

## Pass/Fail Rules

- SKIPPED does not count as PASS.
- NOT RUN does not count as PASS.
- Any open Blocker or Major blocks release.
- CSS-only residual class names are acceptable only if the rendered DOM does not contain removed header rows.
