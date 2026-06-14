# QA Test Cases

## TC-001: Prompt Caps Overseas Mapping

- Priority: P0
- Type: Static
- Role: Maintainer
- Preconditions: Repo checkout contains updated prompt.
- Steps:
  1. Open `combined_a_share_review_and_plan_prompt.md`.
  2. Search for overseas/Japan/Korea/Hong Kong mapping rules.
  3. Verify the prompt caps material mappings and forbids adding YAML stocks from overseas data.
- Expected Result: Prompt states at most three material mappings and says overseas mapping cannot create plan stocks or bypass A-share confirmation.
- Risk Covered: Overseas/news noise becomes false trade input.
- Automation: Yes

## TC-002: Prompt Requires Executable Priority Queue

- Priority: P0
- Type: Static
- Role: Maintainer
- Preconditions: Repo checkout contains updated prompt.
- Steps:
  1. Open `combined_a_share_review_and_plan_prompt.md`.
  2. Search for `priority_next_morning`.
  3. Verify queue size and category restrictions.
- Expected Result: Prompt requires 3-6 executable-only names, or an empty list when no executable exists.
- Risk Covered: Benchmark/observe names become action list.
- Automation: Yes

## TC-003: Prompt and Contract Include Optional Trade Fields

- Priority: P0
- Type: Static
- Role: Maintainer
- Preconditions: Repo checkout contains updated prompt and contract.
- Steps:
  1. Search prompt and `PLAN_YAML_CONTRACT.md` for `setup_type`, `entry_zone_low`, `entry_zone_high`, `invalid_price`, `first_reduce_price`.
  2. Verify price fields must be null when unsupported by source review.
- Expected Result: All fields are documented and invented prices are forbidden.
- Risk Covered: Low-quality generated YAML pollutes manual execution.
- Automation: Yes

## TC-004: Old YAML Parse Compatibility

- Priority: P0
- Type: Integration
- Role: Viewer
- Preconditions: Dependencies installed.
- Steps:
  1. Run `cd morning_trader_mvp/worker_v3`.
  2. Run `npm run smoke`.
- Expected Result: Smoke output includes old YAML parse success and exits 0.
- Risk Covered: Existing plans stop working.
- Automation: Yes

## TC-005: New YAML Trade Fields Parse and Render

- Priority: P0
- Type: Integration
- Role: Viewer
- Preconditions: Dependencies installed.
- Steps:
  1. Run `cd morning_trader_mvp/worker_v3`.
  2. Run `npm run smoke`.
- Expected Result: Smoke exits 0 and confirms new YAML fields and Dashboard render markers.
- Risk Covered: 1.1 prompt output cannot be consumed by Worker V3.
- Automation: Yes

## TC-006: Worker V3 Typecheck

- Priority: P0
- Type: Unit
- Role: Maintainer
- Preconditions: Dependencies installed.
- Steps:
  1. Run `cd morning_trader_mvp/worker_v3`.
  2. Run `npm run typecheck`.
- Expected Result: Command exits 0.
- Risk Covered: Type/schema regression.
- Automation: Yes

## TC-007: Dashboard Shows Actionability Fields

- Priority: P0
- Type: E2E
- Role: Viewer
- Preconditions: Local Worker can render Dashboard from a 1.1 plan.
- Steps:
  1. Start Worker V3 locally.
  2. Upload or seed a 1.1 YAML with optional fields.
  3. Open Dashboard.
  4. Inspect Plan execution table.
- Expected Result: Table displays setup, entry zone, invalid price, first reduce price, and missing values as `-`.
- Risk Covered: UI does not expose new data to operator.
- Automation: Partial

## TC-008: Priority Queue Does Not Promote Benchmark

- Priority: P0
- Type: Integration
- Role: Viewer
- Preconditions: Test plan includes a benchmark name inside `priority_next_morning`.
- Steps:
  1. Run `npm run smoke`.
  2. Review smoke result.
- Expected Result: Benchmark is not rendered as an executable priority item.
- Risk Covered: Category truth overridden by summary text.
- Automation: Yes

## TC-009: Category Grouping Renders Mixed Universe

- Priority: P1
- Type: E2E
- Role: Viewer
- Preconditions: Dashboard has mixed executable, benchmark, observe, forbidden stocks.
- Steps:
  1. Open Dashboard.
  2. Inspect side panel.
- Expected Result: Side panel shows category counts/names for all four groups.
- Risk Covered: Operator cannot distinguish trade candidates from anchors.
- Automation: Partial

## TC-010: Dirty YAML Rejected

- Priority: P1
- Type: Integration
- Role: Viewer
- Preconditions: Local Worker running.
- Steps:
  1. POST malformed YAML to `/api/plan`.
  2. Open Dashboard for the same date.
- Expected Result: Upload returns an error response and Dashboard does not treat malformed YAML as valid.
- Risk Covered: Bad plan saved.
- Automation: Partial

## TC-011: Empty Plan Date Renders Intake

- Priority: P1
- Type: E2E
- Role: Viewer
- Preconditions: Date has no saved plan.
- Steps:
  1. Open `/?date=2099-12-31`.
  2. Inspect page.
- Expected Result: Intake page renders upload prompt and no JavaScript error is required for basic page content.
- Risk Covered: Empty state regression.
- Automation: Partial

## TC-012: Existing Navigation Still Works

- Priority: P1
- Type: E2E
- Role: Viewer
- Preconditions: Local Worker running.
- Steps:
  1. Open Dashboard.
  2. Click `全景复盘`.
  3. Click `Log`.
  4. Navigate back to Dashboard.
- Expected Result: All tabs render and date controls remain present.
- Risk Covered: Dashboard render changes break navigation.
- Automation: Partial

## TC-013: No Automatic Trading Surface

- Priority: P0
- Type: Manual
- Role: Viewer
- Preconditions: Dashboard rendered.
- Steps:
  1. Inspect Dashboard, Review, Log, and API-related UI.
  2. Search changed files for broker/order/trade placement integration.
- Expected Result: No order placement, broker login, automatic trading button, or Oriental Fortune API integration exists.
- Risk Covered: Out-of-scope trading surface introduced.
- Automation: Partial

## TC-014: Cloudflare Deploy Smoke

- Priority: P0
- Type: Integration
- Role: Maintainer
- Preconditions: QA has no open Blocker/Major and Cloudflare credentials are available.
- Steps:
  1. Run Worker V3 deploy.
  2. Request deployed `/health`.
- Expected Result: Deploy succeeds and `/health` returns HTTP 200.
- Risk Covered: Release not actually live.
- Automation: Yes
