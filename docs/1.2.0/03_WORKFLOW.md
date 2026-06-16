# 1.2.0 Workflow

## Operator Workflow

1. Generate full-market review Markdown and `plan.yaml` in ChatGPT.
2. Upload or paste YAML into Worker.
3. Open Dashboard.
4. Scan the priority queue.
5. For each executable row, read:
   - setup type
   - setup stage
   - first blocker
   - next manual check
   - entry / invalid / reduce levels
6. Use benchmark and observe groups only as context.
7. Make all trading decisions manually.

## Prompt Workflow

1. Review compiler creates A-share review.
2. YAML compiler assigns each executable stock a supported `setup_type` when evidence exists.
3. If setup type is unclear, YAML may use `low_absorb` only when the setup actually matches, or leave enough notes for Worker to treat it conservatively.
4. YAML compiler never puts benchmark/observe/forbidden stocks into executable priority.

## Worker Decision Workflow

1. Parse YAML and normalize optional setup fields.
2. Fetch quotes/live context as before.
3. Apply category gate:
   - `forbidden` -> `NO_TRADE`
   - `benchmark` -> `WAIT`
   - `observe` -> `WAIT`
   - unknown category -> `NO_TRADE`
   - `executable` -> continue
4. Apply global risk gate.
5. Apply sector risk and sector confirmation checks.
6. Route by setup type:
   - `low_absorb`
   - `weak_to_strong`
   - `trend_pullback`
   - `front_switch_board`
   - `reboard`
   - `momentum_confirm`
   - `unknown`
7. Emit action, position cap, reasons, warnings, manual checks, and trace.
8. Render setup explanation in Dashboard.

## Exception Workflow

- 9:25 phase: every setup route returns WAIT or NO_TRADE, never BUY.
- Missing quote: `NO_TRADE`.
- Missing live context: route stays conservative and adds manual check.
- Price below invalid price: route blocks buying.
- Unknown setup type: no crash and no automatic buy.
- Dirty YAML: upload rejected.

## Release Workflow

1. Spec Owner writes 1.2.0 requirements.
2. Builder implements prompt/contract/router/dashboard/tests.
3. Dev Self-Check runs typecheck, smoke, test, and static scans.
4. QA Planner writes test matrix.
5. QA Executor runs independent checks.
6. Fixer resolves issues or records `NO_FIX_REQUIRED`.
7. QA Retest reruns critical checks.
8. Release Judge approves, approves with risks, or blocks based on evidence.
