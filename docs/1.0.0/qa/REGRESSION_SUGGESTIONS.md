# Regression Suggestions 1.0.0

## Required Retest After Fix

- QA-019: upload Markdown containing table, list, inline code, fenced code, and blockquote; verify semantic HTML includes `<table>`, `<ul>`, `<code>`, `<pre>`, and `<blockquote>`.

## Recommended Smoke Retest

- `npm run typecheck`.
- `/health`.
- `/review?date=2099-01-01`.
- `/api/status?date=2026-06-08&phase=intraday`.
- Dashboard at `1366x768` after the fix, to ensure no Markdown CSS change leaks into Dashboard layout.

## Provider Volatility Watch

Keep checking data-health entries in manual acceptance. Provider emptiness should be visible and must not be hidden as a successful live signal.
