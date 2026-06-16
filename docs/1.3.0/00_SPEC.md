# 1.3.0 Spec

## 1. Iteration Goal

Version 1.3.0 adds observe promotion logic. In 1.2.0, `observe` stocks are visible only as passive context; operators still need to manually infer whether an observe stock has become worth closer review. This iteration must let Worker mark observe stocks as "promotion candidates" when explicit conditions are met, while preserving strict manual workflow and category safety.

The product outcome is not automatic buying. The outcome is a clearer morning and intraday watchlist: observe stocks that meet promotion conditions are surfaced as "可晋级观察", with stage, blocker, reason, and next manual check, but their original `category` remains `observe` and their action remains `WAIT`.

## 2. Scope

- Extend prompt and YAML contract with optional `promotion_conditions` for observe stocks.
- Parse `promotion_conditions` backward-compatibly.
- Add observe promotion evaluation in Worker rule engine.
- Add additive decision fields that describe promotion status and reason.
- Add Dashboard support for:
  - observe promotion row stage
  - a side-panel "可晋级观察" list
  - no-buy safety messaging for promoted observe candidates
- Add smoke fixture coverage for promoted observe, blocked observe, and category safety.
- Preserve 1.2 setup-router behavior for executable stocks.
- Preserve 9:25 no-buy behavior.

## 3. Out of Scope

- No automatic trading, Oriental Fortune order placement, broker login, account state, trading password, or order API.
- No mutation of YAML `category`; an observe stock remains observe even when promoted as a candidate.
- No new user authentication or permission system.
- No required KV migration.
- No new market-data provider.
- No route that emits BUY for `observe`, `benchmark`, or `forbidden`.
- No real-profit validation of observe promotion thresholds.

## 4. User Roles / Permissions

- Trader/operator: uploads YAML, views observe promotion candidates, and manually decides whether to continue watching or separately update a plan later.
- Maintainer: edits prompts, Worker code, tests, and deployment docs.
- Anonymous viewer: can view public Worker pages as before.

No role receives trading permission. The Worker remains a read-only decision-support dashboard.

## 5. Functional Requirements

### FR-130 Observe Promotion Conditions In YAML

- Description: The prompt and YAML contract must support optional `promotion_conditions` for observe stocks.
- Input: ChatGPT-generated YAML.
- Output: Observe stocks may include `promotion_conditions: []`.
- Preconditions: Source review describes what would make an observe stock become worth closer review.
- Postconditions: Missing field parses as empty list.
- Exceptions: If no promotion path exists, `promotion_conditions` is empty and `no_trade_reason` explains observe-only status.
- Permission: Maintainer edits; operator uses generated YAML.

### FR-131 Backward-Compatible Parser

- Description: Worker parser must accept old YAML and new YAML with `promotion_conditions`.
- Input: Existing sample plans, 1.2 setup fixture, and 1.3 observe promotion fixture.
- Output: `StockPlan.promotion_conditions` is a string array.
- Preconditions: YAML is syntactically valid.
- Postconditions: Old YAML defaults to empty list.
- Exceptions: Non-list values normalize to empty list.
- Permission: Viewer read-only.

### FR-132 Observe Promotion Evaluation

- Description: Worker must evaluate observe stocks for candidate promotion without changing action to BUY.
- Input: Observe stock, quote, sector context, live context, phase, and promotion conditions.
- Output: Decision action is always `WAIT`, with promotion status `candidate`, `watch`, or `blocked`.
- Preconditions: Stock category is `observe` and quote exists.
- Postconditions: Trace includes an `observe_promotion` step.
- Exceptions: Global risk, sector failure, nuke, high-open-low-go, unknown quote, or phase 9:25 prevents candidate promotion.
- Permission: Viewer read-only.

### FR-133 Category Safety

- Description: Non-executable category safety from 1.2.0 must remain strict.
- Input: Plan with observe, benchmark, forbidden, and executable stocks.
- Output: Only executable stocks may emit BUY actions.
- Preconditions: Plan parses.
- Postconditions: Promoted observe candidates remain `WAIT` with 0 position.
- Exceptions: Unknown category returns NO_TRADE.
- Permission: Viewer read-only.

### FR-134 Dashboard Promotion List

- Description: Dashboard must show a separate "可晋级观察" list for observe candidates.
- Input: Decisions with promotion fields.
- Output: Side panel lists promoted observe candidates with reason/manual check.
- Preconditions: Dashboard has a saved plan.
- Postconditions: If no promoted observe candidate exists, the section shows `无`.
- Exceptions: Missing promotion fields render as `-`.
- Permission: Viewer read-only.

### FR-135 Row-Level Promotion Explanation

- Description: Observe rows must show promotion stage and blocker/reason in the existing route/stage/blocker/manual table.
- Input: Observe decision.
- Output: Row stage shows values such as `PROMOTE_CANDIDATE`, `OBSERVE_WATCH`, or `OBSERVE_BLOCKED`.
- Preconditions: Decision trace exists.
- Postconditions: Operator can distinguish passive observe from promotion candidate.
- Exceptions: Missing trace still renders safely.
- Permission: Viewer read-only.

### FR-136 Prompt Safety

- Description: Prompt must state that promotion conditions do not make observe stocks directly tradable.
- Input: Prompt text.
- Output: Prompt forbids putting observe names into `priority_next_morning` and forbids treating promotion as BUY.
- Preconditions: Maintainer edits prompt.
- Postconditions: Generated YAML should preserve `category: observe` until a future human plan revision.
- Exceptions: Runtime category gate remains authoritative even if prompt output is wrong.
- Permission: Maintainer.

### FR-137 Test Fixture

- Description: Add a reusable 1.3 observe-promotion fixture.
- Input: Synthetic YAML with one promoted observe, one blocked observe, one benchmark, and executable controls.
- Output: Smoke covers promotion behavior and no-buy safety.
- Preconditions: Dependencies installed.
- Postconditions: `npm test` passes.
- Exceptions: No lint script required.
- Permission: Maintainer.

### FR-138 Local Worker Validation

- Description: QA must validate upload/render behavior through local Worker.
- Input: 1.3 observe-promotion fixture.
- Output: Local Dashboard renders "可晋级观察" and observe rows remain WAIT.
- Preconditions: Wrangler dev starts.
- Postconditions: Dirty YAML still rejects.
- Exceptions: Live provider delay may slow render; failure must be recorded.
- Permission: Maintainer / QA.

### FR-139 Release Evidence

- Description: 1.3.0 must include complete QualityIteration evidence and deployment evidence.
- Input: Passing gates and Cloudflare credentials.
- Output: `docs/1.3.0/` contains full evidence chain and release decision.
- Preconditions: No open Blocker or unaccepted Major.
- Postconditions: Release Judge records final decision and risks.
- Exceptions: If deployed health is unreachable from current network, record account-side deployment evidence and approve with risk or block based on evidence.
- Permission: Maintainer.

## 6. API / UI Requirements

- Existing routes remain unchanged.
- `Decision` may add fields:
  - `promotion_status`
  - `promotion_reason`
- `StockPlan` may add `promotion_conditions`.
- Dashboard side panel adds "可晋级观察".
- Existing `priority_next_morning` remains executable-only.
- Promoted observe rows must not use BUY styling.
- Missing promotion fields render as `-`.

## 7. State Transitions

- Old YAML -> parse -> `promotion_conditions=[]` -> Dashboard unchanged.
- Observe YAML with conditions -> parse -> evaluate promotion -> WAIT decision with promotion status.
- Observe meets promotion conditions -> stage `PROMOTE_CANDIDATE` -> side panel "可晋级观察".
- Observe blocked by risk -> stage `OBSERVE_BLOCKED` -> no side-panel candidate.
- Observe does not meet conditions -> stage `OBSERVE_WATCH`.
- 9:25 phase -> observe cannot become promotion candidate.
- Any non-executable category -> no BUY action.

## 8. Acceptance Criteria

- AC-130: Prompt and YAML contract document `promotion_conditions`.
- AC-131: Parser accepts old YAML and sets missing `promotion_conditions` to `[]`.
- AC-132: Parser accepts a 1.3 fixture with observe promotion conditions.
- AC-133: `npm test` exits 0.
- AC-134: Smoke proves an observe stock can become `promotion_status=candidate`.
- AC-135: Smoke proves promoted observe action remains `WAIT` and position remains 0.
- AC-136: Smoke proves blocked observe does not appear in "可晋级观察".
- AC-137: Smoke proves benchmark/forbidden still cannot emit BUY.
- AC-138: Dashboard HTML contains "可晋级观察" and promoted observe candidate name.
- AC-139: `priority_next_morning` still filters out observe names even if YAML includes them.
- AC-140: 9:25 phase never marks observe as candidate and never emits BUY.
- AC-141: Static scan finds no automatic trading/order/broker/account surface.

## 9. Edge Cases

- Old YAML lacks `promotion_conditions`.
- `promotion_conditions` is not a list.
- Observe stock lacks quote.
- Observe stock is nuked or high-open-low-go.
- Global market risk is triggered.
- Sector is failed or not confirmed.
- Promotion summary conflicts with category fields.
- Duplicate names exist.
- Dirty YAML upload.
- Repeated upload same date.
- Network/live provider delay.
- Browser refresh and navigation between Dashboard/Review/Log.

## 10. Risks

- Operators may misread "可晋级观察" as a buy signal; UI and reasons must clearly say manual review only.
- Promotion heuristics may be too strict or too loose until real trading-day feedback exists.
- Side panel density may increase.
- Prompt may emit vague promotion conditions; runtime should fall back to manual/watch rather than candidate.
- Deployed health may remain unreachable from current network, as in 1.1/1.2.

## 11. Deliverables

- Updated prompt and YAML contract.
- Updated Worker parser/types/engine/render.
- 1.3 observe-promotion fixture.
- Updated smoke tests.
- Complete `docs/1.3.0/` quality evidence chain.
- Git branch, commit, push, and Cloudflare deploy evidence.

## 12. Missing Questions

- No blocking product questions. Conservative assumption: promotion is only a visual/watchlist state, not a category mutation and not a trade permission.
- Exact promotion thresholds are implementation heuristics and must remain conservative.
