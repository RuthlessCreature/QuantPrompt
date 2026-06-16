# 1.2.0 Spec

## 1. Iteration Goal

Version 1.2.0 upgrades Worker V3 into a Worker V4-style setup router while preserving the existing operating workflow. The operator still generates full-market review Markdown and `plan.yaml` in ChatGPT, uploads the YAML into the Worker, and makes all trading decisions manually.

The main product problem is that 1.1.0 surfaces better fields, but the rule engine still evaluates executable stocks mostly through one low-absorb lens. 1.2.0 must make the engine and dashboard setup-aware so different trade shapes produce different WAIT / BUY_SMALL / BUY_CONFIRM / REDUCE / SELL / NO_TRADE reasoning.

## 2. Scope

- Tighten the prompt and YAML contract so `setup_type` uses a documented enum.
- Keep existing `category` values and category gates unchanged.
- Add a Worker setup router that dispatches executable stocks by `setup_type`.
- Preserve old YAML compatibility by treating missing or unknown `setup_type` as `low_absorb`-compatible fallback behavior.
- Add setup-specific decision traces and first blocking reason output.
- Upgrade Dashboard rows so operators can see setup type, current setup stage, first blocker, and next manual check.
- Add reusable smoke fixtures for old YAML and representative 1.2 setup types.
- Add a formal `npm test` command that runs typecheck and smoke.
- Add QA evidence for no automatic trading, old YAML compatibility, setup routing, non-executable category safety, and 9:25 no-buy behavior.

## 3. Out of Scope

- No Oriental Fortune, EMT, broker login, order placement, account state, or automatic trading API.
- No change to the ChatGPT -> Markdown/YAML -> Worker upload workflow.
- No LLM call inside Worker.
- No required KV migration.
- No paid market data provider integration.
- No automatic generation of price levels from live quotes when YAML lacks source price evidence.
- No guarantee that every setup type can issue a buy action without live data; missing live data must remain conservative.

## 4. User Roles / Permissions

- Trader/operator: uploads YAML, views Dashboard, and manually decides whether to act.
- Maintainer: edits prompt, Worker code, tests, and deployment docs.
- Anonymous viewer: can view public Worker pages as before.

No role receives broker permissions. No UI element or API endpoint may submit trades.

## 5. Functional Requirements

### FR-120 Setup Type Enum

- Description: The prompt, YAML contract, and Worker types must define supported setup types.
- Input: Generated YAML with `setup_type`.
- Output: Worker parses `setup_type` as one of `low_absorb`, `weak_to_strong`, `trend_pullback`, `front_switch_board`, `reboard`, `momentum_confirm`, or `unknown`.
- Preconditions: YAML is syntactically valid.
- Postconditions: Missing setup type uses a backward-compatible fallback.
- Exceptions: Unknown values must not crash parsing.
- Permission: Maintainer edits; viewer reads.

### FR-121 Setup Router

- Description: Executable stocks must be evaluated through a setup-specific route after shared risk/category/sector gates.
- Input: `StockPlan`, quote, sector context, live context, and phase.
- Output: `Decision` contains action, position cap, reasons, manual checks, and setup-specific trace.
- Preconditions: Stock category is `executable` and global/sector hard-risk gates pass.
- Postconditions: Trace includes a setup route label.
- Exceptions: Missing quote returns `NO_TRADE`; missing live context produces conservative WAIT/NO_TRADE rather than a buy.
- Permission: Viewer read-only.

### FR-122 Low Absorb Backward Compatibility

- Description: Existing low-absorb behavior must remain the fallback for old YAML.
- Input: Old sample YAML with no `setup_type` and executable stocks.
- Output: Rule engine uses low-absorb route and existing support/VWAP gates.
- Preconditions: Existing sample parses.
- Postconditions: Smoke tests continue to pass.
- Exceptions: No buy if live pool or quote context is missing or risky.
- Permission: Viewer read-only.

### FR-123 Weak-to-Strong Route

- Description: `weak_to_strong` should not require the same pullback shape as low absorb.
- Input: A plan stock with `setup_type: weak_to_strong`.
- Output: The route can pass when sector is confirmed, stock recovers red/above open or is red with strong auction/buy evidence, and high-open-low-go/nuke risks are absent.
- Preconditions: Category is executable.
- Postconditions: 9:25 still returns WAIT; 9:35 can only return `BUY_SMALL`; intraday can return `BUY_CONFIRM` only with richer confirmation.
- Exceptions: Missing quote or live risk returns conservative output.
- Permission: Viewer read-only.

### FR-124 Trend Pullback Route

- Description: `trend_pullback` should use YAML entry zone and invalid price when available.
- Input: A plan stock with entry zone and invalid price.
- Output: The route identifies `ENTER_ZONE`, `WAIT_ENTRY`, or invalidation conditions.
- Preconditions: Category is executable.
- Postconditions: Price below invalid price returns `NO_TRADE` or `SELL`; price inside entry zone may permit `BUY_SMALL` after sector confirmation and non-risk conditions.
- Exceptions: Missing entry zone falls back to support/VWAP evidence and manual checks.
- Permission: Viewer read-only.

### FR-125 Front Switch / Reboard / Momentum Routes

- Description: Board-confirmation and momentum setups must avoid treating high-relative-position stocks as ordinary low-absorb trades.
- Input: `front_switch_board`, `reboard`, or `momentum_confirm` setup type.
- Output: The route emphasizes confirmation and position control; 9:35 can only suggest small test or wait.
- Preconditions: Category is executable and sector is confirmed.
- Postconditions: No route may issue `BUY_CONFIRM` at 9:25.
- Exceptions: Limit-down, broken-board risk, or high-open-low-go blocks buying.
- Permission: Viewer read-only.

### FR-126 Dashboard Setup Explanation

- Description: Dashboard must show setup-aware explanation per row.
- Input: Rule-engine `Decision` trace.
- Output: Table includes setup route/stage, first blocker, and next manual check summary.
- Preconditions: Dashboard has a saved plan.
- Postconditions: Operator can see why a stock is WAIT/NO_TRADE/BUY_SMALL without opening raw trace.
- Exceptions: Missing trace renders `-` and does not break layout.
- Permission: Viewer read-only.

### FR-127 Non-Executable Safety

- Description: `benchmark`, `observe`, and `forbidden` stocks must never produce buy actions, regardless of `setup_type` or priority summary.
- Input: Plan with mixed categories.
- Output: Non-executable rows return WAIT or NO_TRADE only.
- Preconditions: Plan parses.
- Postconditions: Priority queue and decisions remain category-authoritative.
- Exceptions: Unknown category returns NO_TRADE.
- Permission: Viewer read-only.

### FR-128 Test and Fixture Hardening

- Description: Worker V4 setup behavior must be covered by reusable smoke fixtures.
- Input: Sample YAML fixtures and synthetic quote/live snapshots.
- Output: `npm test` and `npm run smoke` pass.
- Preconditions: Dependencies installed.
- Postconditions: CI or local operator can run one command for release gates.
- Exceptions: No lint script is required unless added.
- Permission: Maintainer.

### FR-129 Release Documentation

- Description: 1.2.0 must include full quality evidence and release decision docs.
- Input: Passing local gates and deployment or deployment-block evidence.
- Output: `docs/1.2.0/` contains spec, build, QA, fix/retest, and release evidence.
- Preconditions: QualityIteration flow runs.
- Postconditions: Open Blocker/Major issues are visible before release.
- Exceptions: If Cloudflare deployment or health smoke cannot be completed, Release Judge records APPROVED_WITH_RISKS or BLOCKED based on evidence.
- Permission: Maintainer.

## 6. API / UI Requirements

- Existing routes remain unchanged: `/`, `/dashboard`, `/review`, `/log`, `/api/status`, `/api/plan`, `/api/review`, `/api/clear-day`, `/health`.
- `Decision.trace` must include setup route steps without changing endpoint shape incompatibly.
- Dashboard table must show compact setup explanation columns or text blocks:
  - setup route
  - setup stage
  - first blocker
  - next manual check
- Existing 1.1 columns for entry zone, invalid price, and first reduce price remain.
- Missing setup explanation must render as `-`, not `undefined` or `null`.

## 7. State Transitions

- Old YAML -> parse -> setup fallback -> low-absorb route -> dashboard renders.
- New YAML with known setup type -> parse -> shared gates -> setup-specific route -> dashboard setup explanation.
- New YAML with unknown setup type -> parse -> unknown route label -> conservative low-absorb/manual fallback.
- 9:25 phase -> no buy action for every route.
- Non-executable category -> category gate -> no buy route reached.
- Dirty YAML -> upload rejected -> existing stored valid plan unchanged.

## 8. Acceptance Criteria

- AC-120: Prompt and YAML contract list the supported `setup_type` enum.
- AC-121: `npm run typecheck` exits 0.
- AC-122: `npm run smoke` exits 0.
- AC-123: `npm test` exists and exits 0.
- AC-124: Old sample YAML without `setup_type` still parses and renders.
- AC-125: Smoke fixture proves `weak_to_strong` does not require the low-absorb pullback gate.
- AC-126: Smoke fixture proves `trend_pullback` uses entry zone and invalid price.
- AC-127: Smoke fixture proves 9:25 never emits BUY actions.
- AC-128: Smoke fixture proves benchmark/observe/forbidden never emit BUY actions.
- AC-129: Dashboard HTML contains setup explanation labels for route/stage/blocker/manual check.
- AC-130: Unknown setup type does not crash and does not auto-buy.
- AC-131: Static scan finds no Oriental Fortune broker-login/order-placement surface.

## 9. Edge Cases

- Empty YAML or malformed YAML: upload returns error and does not save as valid plan.
- Missing quote: decision is `NO_TRADE` with quote warning.
- Missing live context: setup route remains conservative.
- Missing entry zone for `trend_pullback`: route adds manual check and falls back to support/VWAP context.
- Price below invalid price: route blocks buying.
- Priority summary includes non-executable name: category gate remains authoritative.
- Duplicate stock names: existing plan order remains authoritative; tests should avoid relying on duplicate ambiguity.
- Network failure during live provider fetch: local parser/render smoke still covers plan behavior.
- Narrow viewport: new explanation fields must not create incoherent text overlap.

## 10. Risks

- Setup routing can become overfit if implemented with too many vague Chinese-condition heuristics.
- Synthetic smoke data may not cover all real-market edge cases.
- Adding explanation columns can crowd the dashboard table.
- Unknown `setup_type` from prompt drift may produce conservative waits more often than desired.
- Live provider data quality still affects real-time decisions.

## 11. Deliverables

- Updated `combined_a_share_review_and_plan_prompt.md`.
- Updated `morning_trader_mvp/PLAN_YAML_CONTRACT.md`.
- Worker setup routing code under `morning_trader_mvp/worker_v3/src/`.
- Updated Worker types, parser, render, and smoke tests.
- Reusable smoke fixture(s) under `morning_trader_mvp/worker_v3/samples/` or `scripts/`.
- `npm test` release gate.
- Complete `docs/1.2.0/` quality evidence chain.

## 12. Missing Questions

- No blocking product question. Conservative assumption: `low_absorb` remains the default route for old YAML.
- The exact numerical thresholds for each setup route are implementation heuristics; Builder should keep them conservative and transparent in trace output.
- Cloudflare deployment may again be limited by local network reachability to `workers.dev`; Release Judge must record actual evidence.
