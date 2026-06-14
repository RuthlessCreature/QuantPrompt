# 1.0.1 Workflow

## Operator Workflow

1. Open the Dashboard.
2. Read the live clock directly before the date switch controls.
3. Switch date or refresh interval from the same compact control row.
4. Use the top tab bar to open Dashboard, 全景复盘, or Log.
5. Collapse the right context panel when more table width is needed.
6. Expand the context panel when data health, hot plates, no-trade conditions, manual checks, mode, or code warnings are needed.

## Collapsible Panel State

1. Default state is expanded.
2. Clicking the side panel toggle sets collapsed state.
3. Collapsed state is stored in localStorage.
4. Reloading the Dashboard reapplies the stored state.
5. If storage fails, the current click still toggles the DOM.

## Exception Workflow

- If no plan exists for the date, the intake page still shows the date controls and upload prompt.
- If live data is missing, the side context panel still renders available sections and remains collapsible.
- If JavaScript does not run, the panel remains expanded and usable.

## Release Workflow

1. Builder implements UI changes.
2. Dev Self-Check runs typecheck and local smoke.
3. QA writes the test plan and executes required checks.
4. Fixer resolves open Blocker/Major issues if any.
5. QA retests.
6. Release Judge approves only after `qa/ISSUE_LIST.md` exists and has no open Blocker/Major issues.
7. Deploy to Cloudflare and record the version ID.
