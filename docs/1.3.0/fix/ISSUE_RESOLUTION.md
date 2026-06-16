# Issue Resolution

## ISSUE-130

- Status: FIXED
- Root Cause: `autoPhase()` used the host runtime timezone. In local Wrangler and Cloudflare-like environments, this can be UTC rather than Asia/Shanghai, causing the Dashboard/Log phase to remain `925` during China morning trading.
- Fix: `autoPhase(now = new Date())` now computes hour/minute using `Intl.DateTimeFormat` with `timeZone: "Asia/Shanghai"`.
- Files Changed:
  - `morning_trader_mvp/worker_v3/src/util.ts`
  - `morning_trader_mvp/worker_v3/scripts/plan_render_smoke.mjs`
- Evidence:
  - `npm run typecheck`: PASS
  - `npm run smoke`: PASS
  - `npm test`: PASS
- Regression Test: Smoke now asserts:
  - `2099-01-05T01:25:00Z` -> Shanghai `09:25` -> `925`
  - `2099-01-05T01:35:00Z` -> Shanghai `09:35` -> `935`
  - `2099-01-05T01:45:00Z` -> Shanghai `09:45` -> `intraday`
- Notes: This keeps route behavior unchanged; only automatic phase calculation is corrected.

## ISSUE-131

- Status: WONT_FIX
- Root Cause: The 1.3 smoke fixture uses synthetic names and real-looking stock codes, so real providers return actual market names and can produce quote mismatch warnings.
- Fix: No code fix in this iteration.
- Files Changed: None.
- Evidence: QA confirmed the UI surfaces mismatch warnings and category safety remains intact.
- Regression Test: Not required for release blocking; future provider-mocked E2E is suggested.
- Notes: This is a test-data/harness improvement, not a runtime safety bug.
