# QA Issue List

## Issue Status Summary

| Open Blocker | Open Major | Open Minor | Suggestions |
|---|---|---|---|
| 0 | 0 | 0 | 1 |

## ISSUE-130: Dashboard/Log Auto Phase Uses Host Timezone Instead of Asia/Shanghai

- Status: FIXED
- Severity: Major
- Module: Worker phase detection
- Related Test Case: TC-138
- Environment: Wrangler local, Node v24.15.0, Darwin 24.6.0 arm64
- Account / Role: Viewer
- Preconditions:
  - Current test context is China A-share morning session.
  - Local Worker is running without overriding `TZ`.
  - A valid 1.3 plan is saved.
- Steps to Reproduce:
  1. Start local Worker with `CLOUDFLARE_NO_PROMPT=1 npm run dev -- --port 8792 --local`.
  2. Upload `samples/observe_promotion_plan.yaml` for `2099-01-06`.
  3. Open `/log?date=2099-01-06` or Dashboard without explicit phase override.
  4. Inspect `initial-status-json.phase`.
- Expected Result:
  - Worker phase should be derived from Asia/Shanghai market time.
  - During Shanghai time after 9:30, Dashboard/Log should not remain in `925`.
- Actual Result:
  - Local Log initial status showed `"phase":"925"` while the current test context was after the Shanghai pre-open window.
  - Dashboard promotion section rendered but showed `无`, so non-925 promotion states were not visible through the page.
- Evidence:
  - `/tmp/qp-13-log.html` initial status JSON: `"phase":"925"`.
  - `src/util.ts` `autoPhase()` uses `new Date().getHours()` / `getMinutes()` without `Asia/Shanghai` timezone formatting.
- Impact:
  - Dashboard/Log can stay in 9:25 safety mode when the operator expects 9:35 or intraday behavior.
  - Observe promotion candidates may not surface automatically on the page.
- Suspected Cause:
  - Host/runtime timezone is used instead of explicit China market timezone.
- Recommendation:
  - Compute auto phase from `Asia/Shanghai` wall-clock time, matching `todayISO()`.
  - Add a deterministic regression check for phase conversion.
- Regression Test Needed: Yes

## ISSUE-131: Synthetic Fixture Names Produce Real-Provider Quote Mismatch Warnings in Local E2E

- Status: OPEN
- Severity: Suggestion
- Module: Test data
- Related Test Case: TC-138
- Environment: Wrangler local with real Tencent/Eastmoney providers
- Account / Role: Viewer
- Preconditions:
  - `samples/observe_promotion_plan.yaml` uses synthetic names with real-looking A-share codes.
- Steps to Reproduce:
  1. Upload `samples/observe_promotion_plan.yaml`.
  2. Open Dashboard with real providers enabled.
- Expected Result:
  - Fixture is useful for local render validation.
- Actual Result:
  - Dashboard shows quote-name mismatch warnings such as plan `晋级观察股份` vs quote `上海电力`.
- Evidence:
  - `/tmp/qp-13-dashboard.html` code warning section.
- Impact:
  - Local Worker E2E cannot deterministically reproduce the smoke candidate state using real providers.
  - This does not affect runtime safety because mismatches are surfaced and category gates remain intact.
- Suspected Cause:
  - Fixture is synthetic and designed for smoke tests, not real provider alignment.
- Recommendation:
  - Optionally add a separate provider-mocked E2E harness or a clearly documented local-only deterministic fixture path.
- Regression Test Needed: No
