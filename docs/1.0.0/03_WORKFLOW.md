# Workflow 1.0.0

## Operator Workflow

1. Open the Worker URL.
2. Confirm the default date is the intended trading date, or switch date manually.
3. If the Dashboard says the plan is missing, open the Review tab.
4. Upload or paste the overall review Markdown.
5. Upload or paste the `plan.yaml`.
6. Return to Dashboard.
7. Select refresh cadence.
8. Use Plan tab for plan-stock execution decisions.
9. Use Live tab for observe-only external radar.
10. Use Data tab for market emotion, pool detail, and provider health.
11. Use Log tab to inspect signal transitions during the session.

## Decision Workflow

1. Normalize selected date and phase.
2. Load saved plan from KV.
3. Parse and validate YAML.
4. Load aliases from KV.
5. Fetch Tencent quotes for plan stocks.
6. Fetch EastMoney live pools.
7. Fetch XGB recent fallback pools.
8. Fetch Tencent daily bars and Sina minute bars for support/VWAP.
9. Build live snapshot and data-health entries.
10. Run rule engine for each planned stock.
11. Render decisions, board status, side signals, and live radar.

## Buy-Gate Workflow

1. Reject missing quote.
2. Reject forbidden/unknown categories and keep benchmark/observe out of direct buys.
3. Reject global risk.
4. Reject failed sector risk.
5. Reject weak-condition, nuke, and high-open-low-go risk.
6. Evaluate sell and reduce before any buy.
7. Require sector confirmation.
8. Require live low-absorb shape.
9. Apply phase cap:
   - 925: observe only.
   - 935: small test, max 5%.
   - intraday: small test max 10%, confirm buy max 15% when rich confirmation exists.

## Review Workflow

1. Save overall review Markdown to KV.
2. Save validated plan YAML to KV.
3. Render review Markdown on the right.
4. Serve raw Markdown at `/overall.md`.
5. Clear day removes review, plan, and source snapshot together.

## Release Workflow

1. Spec Owner writes spec and user-facing docs.
2. Builder prepares implementation/version baseline and dev notes.
3. Dev Self-Check runs typecheck and startup/API smoke checks.
4. QA Planner writes independent test plan and cases.
5. QA Executor runs tests and writes `ISSUE_LIST.md`.
6. Fixer fixes open issues or documents no-fix-needed.
7. QA Retest reruns the regression subset.
8. Release Judge decides RC/freeze.
