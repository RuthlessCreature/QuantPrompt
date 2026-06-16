# QA Test Cases

## TC-001: Prompt Setup Enum

- Priority: P0
- Type: Static
- Role: Maintainer
- Preconditions: Repo contains 1.2.0 prompt changes.
- Steps:
  1. Open `combined_a_share_review_and_plan_prompt.md`.
  2. Search for `setup_type`.
  3. Verify executable enum includes `low_absorb`, `weak_to_strong`, `trend_pullback`, `front_switch_board`, `reboard`, and `momentum_confirm`.
- Expected Result: Enum is present and does not list `no_trade` as executable setup type.
- Risk Covered: Prompt emits unsupported setup types.
- Automation: Yes

## TC-002: YAML Contract Setup Enum

- Priority: P0
- Type: Static
- Role: Maintainer
- Preconditions: Repo contains 1.2.0 contract changes.
- Steps:
  1. Open `morning_trader_mvp/PLAN_YAML_CONTRACT.md`.
  2. Search for `setup_type`.
  3. Verify contract matches prompt enum and says non-executable can be empty.
- Expected Result: Contract and prompt agree.
- Risk Covered: Prompt/Worker schema mismatch.
- Automation: Yes

## TC-003: Developer Gate Re-run

- Priority: P0
- Type: Integration
- Role: Maintainer
- Preconditions: Dependencies installed.
- Steps:
  1. Run `cd morning_trader_mvp/worker_v3`.
  2. Run `npm test`.
- Expected Result: Command exits 0 and smoke says setup router, old YAML, category safety, and dashboard render passed.
- Risk Covered: Core regression.
- Automation: Yes

## TC-004: Old YAML Defaults to Low Absorb

- Priority: P0
- Type: Integration
- Role: Viewer
- Preconditions: Smoke fixture can read old sample YAML.
- Steps:
  1. Run `npm run smoke`.
  2. Verify old YAML parse is included.
- Expected Result: Old executable stock parses and defaults to `low_absorb`; optional fields stay null.
- Risk Covered: Existing plans break.
- Automation: Yes

## TC-005: Unknown Setup Does Not Buy

- Priority: P0
- Type: Integration
- Role: Viewer
- Preconditions: Setup-router fixture contains `made_up_setup`.
- Steps:
  1. Run `npm run smoke`.
  2. Inspect smoke behavior for `未知股份`.
- Expected Result: Setup normalizes to `unknown` and does not emit BUY.
- Risk Covered: Prompt drift becomes unsafe buy.
- Automation: Yes

## TC-006: 9:25 No Buy

- Priority: P0
- Type: Integration
- Role: Viewer
- Preconditions: Setup-router fixture and synthetic quotes available.
- Steps:
  1. Run setup fixture through `runRuleEngine` at phase `925`.
  2. Inspect all decisions.
- Expected Result: No decision action starts with `BUY`.
- Risk Covered: Premature buy before live confirmation.
- Automation: Yes

## TC-007: Weak-to-Strong Route

- Priority: P0
- Type: Integration
- Role: Viewer
- Preconditions: Fixture includes `弱转强股份`.
- Steps:
  1. Run `npm run smoke`.
  2. Verify 9:35 action for `弱转强股份`.
- Expected Result: It can emit `BUY_SMALL` without low-absorb pullback requirement, and trace includes `setup_type=weak_to_strong`.
- Risk Covered: All setups judged through low-absorb gate.
- Automation: Yes

## TC-008: Trend Pullback Route Uses Zone

- Priority: P0
- Type: Integration
- Role: Viewer
- Preconditions: Fixture includes `趋势回踩股份` with `entry_zone_low`, `entry_zone_high`, and `invalid_price`.
- Steps:
  1. Run `npm run smoke`.
  2. Verify `趋势回踩股份` route stage.
- Expected Result: Stage is `ENTER_ZONE` and action can be `BUY_SMALL` at 9:35.
- Risk Covered: Entry-zone fields ignored.
- Automation: Yes

## TC-009: Benchmark Does Not Leak Into Priority Queue

- Priority: P0
- Type: Integration
- Role: Viewer
- Preconditions: Fixture puts `锚定股份` into `priority_next_morning`.
- Steps:
  1. Run `npm run smoke`.
  2. Inspect rendered priority queue section.
- Expected Result: `锚定股份` is not in priority queue and does not emit BUY.
- Risk Covered: Benchmark promoted into actionable list.
- Automation: Yes

## TC-010: Dashboard Shows Setup Explanation

- Priority: P0
- Type: E2E
- Role: Viewer
- Preconditions: Local Worker can render fixture plan.
- Steps:
  1. Upload setup-router fixture to a local Worker date.
  2. Open Dashboard.
  3. Inspect plan table headers and row text.
- Expected Result: Dashboard includes `路由`, `阶段`, `首阻断`, `人工`, and route values such as `weak_to_strong`.
- Risk Covered: Operator cannot understand route decision.
- Automation: Partial

## TC-011: Dirty YAML Rejected

- Priority: P1
- Type: Integration
- Role: Viewer
- Preconditions: Local Worker running.
- Steps:
  1. POST `plan_yaml=bad: [` to `/api/plan`.
  2. Inspect response.
- Expected Result: Response is error and includes `default_action: NO_TRADE` for API-style request.
- Risk Covered: Bad plan saved.
- Automation: Yes

## TC-012: Empty Date Intake

- Priority: P1
- Type: E2E
- Role: Viewer
- Preconditions: Local Worker running.
- Steps:
  1. Open `/?date=2099-01-06`.
  2. Inspect page.
- Expected Result: Intake/upload prompt renders.
- Risk Covered: Empty-state regression.
- Automation: Yes

## TC-013: Repeated Upload Same Date

- Priority: P1
- Type: Integration
- Role: Viewer
- Preconditions: Local Worker running.
- Steps:
  1. Upload the setup-router fixture to `2099-01-05`.
  2. Upload it again to the same date.
  3. Open Dashboard.
- Expected Result: Both uploads return success and Dashboard renders the latest valid plan.
- Risk Covered: Duplicate submit/persistence issue.
- Automation: Yes

## TC-014: Navigation Regression

- Priority: P1
- Type: E2E
- Role: Viewer
- Preconditions: Local Worker running with saved plan.
- Steps:
  1. Open Dashboard.
  2. Open Review tab.
  3. Open Log tab.
  4. Return to Dashboard.
- Expected Result: Pages render and date remains intact.
- Risk Covered: UI route regression.
- Automation: Partial

## TC-015: No Automatic Trading Surface

- Priority: P0
- Type: Static
- Role: Maintainer
- Preconditions: Changed files available.
- Steps:
  1. Search Worker source/scripts/samples for broker/order/account/trading-password terms.
  2. Inspect Dashboard UI for order placement controls.
- Expected Result: No broker login, order placement, account ID, trading password, or automatic trading button exists.
- Risk Covered: Out-of-scope trading capability introduced.
- Automation: Partial

## TC-016: Production Dependency Audit

- Priority: P1
- Type: Static
- Role: Maintainer
- Preconditions: Dependencies installed.
- Steps:
  1. Run `npm audit --omit=dev --audit-level=high`.
- Expected Result: Command exits 0.
- Risk Covered: Production dependency security regression.
- Automation: Yes
