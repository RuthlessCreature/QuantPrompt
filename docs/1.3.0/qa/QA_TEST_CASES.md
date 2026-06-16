# QA Test Cases

## TC-130: Prompt Documents Observe Promotion

- Priority: P0
- Type: Static
- Role: Maintainer
- Preconditions: Repository checkout is current.
- Steps: Search `combined_a_share_review_and_plan_prompt.md` for `promotion_conditions`, `priority_next_morning`, and observe safety wording.
- Expected Result: Prompt includes `promotion_conditions: []`, states the field is observe-only/manual review, forbids observe in `priority_next_morning`, and forbids BUY for observe.
- Risk Covered: ChatGPT generates unsafe YAML.
- Automation: Yes

## TC-131: Contract Documents Observe Promotion

- Priority: P0
- Type: Static
- Role: Maintainer
- Preconditions: Repository checkout is current.
- Steps: Search `morning_trader_mvp/PLAN_YAML_CONTRACT.md` for `promotion_conditions`.
- Expected Result: Contract requires list shape and states no category mutation, no trade permission, no priority queue inclusion, and no BUY.
- Risk Covered: Prompt/contract drift.
- Automation: Yes

## TC-132: Old YAML Parser Compatibility

- Priority: P0
- Type: Integration
- Role: Viewer
- Preconditions: Dependencies installed.
- Steps: Run `npm test` in `morning_trader_mvp/worker_v3`.
- Expected Result: Existing old sample parses, and missing `promotion_conditions` normalizes to `[]`.
- Risk Covered: Breaking old plans.
- Automation: Yes

## TC-133: 1.3 Fixture Parser Support

- Priority: P0
- Type: Integration
- Role: Viewer
- Preconditions: Dependencies installed.
- Steps: Run `npm test` in `morning_trader_mvp/worker_v3`.
- Expected Result: `observe_promotion_plan.yaml` parses; promoted and blocked observe stocks have expected condition arrays.
- Risk Covered: New field ignored or malformed.
- Automation: Yes

## TC-134: Observe Can Become Candidate

- Priority: P0
- Type: Integration
- Role: Viewer
- Preconditions: Dependencies installed.
- Steps: Run `npm test`.
- Expected Result: Synthetic 9:35 context marks `晋级观察股份` as `promotion_status=candidate`.
- Risk Covered: Promotion feature not functioning.
- Automation: Yes

## TC-135: Promoted Observe Remains Non-Tradable

- Priority: P0
- Type: Integration
- Role: Viewer
- Preconditions: Dependencies installed.
- Steps: Run `npm test`.
- Expected Result: Promoted observe action is `WAIT`, position is `0`, and row stage is `PROMOTE_CANDIDATE`.
- Risk Covered: Observe accidentally becomes BUY.
- Automation: Yes

## TC-136: Blocked Observe Is Not Listed as Candidate

- Priority: P0
- Type: Integration
- Role: Viewer
- Preconditions: Dependencies installed.
- Steps: Run `npm test`.
- Expected Result: `阻断观察股份` has `promotion_status=blocked` and does not appear in the `可晋级观察` section.
- Risk Covered: Risk stock shown as candidate.
- Automation: Yes

## TC-137: Benchmark and Forbidden Cannot Emit BUY

- Priority: P0
- Type: Integration
- Role: Viewer
- Preconditions: Dependencies installed.
- Steps: Run `npm test`.
- Expected Result: benchmark and forbidden decisions do not start with BUY.
- Risk Covered: Category gate regression.
- Automation: Yes

## TC-138: Dashboard Promotion Section Renders

- Priority: P0
- Type: E2E
- Role: Viewer
- Preconditions: Local Worker is running and 1.3 fixture has been uploaded for a test date.
- Steps: Open Dashboard for that date.
- Expected Result: HTML/UI contains `可晋级观察`, `晋级观察股份`, and `PROMOTE_CANDIDATE`.
- Risk Covered: Backend works but operator cannot see candidate.
- Automation: Yes

## TC-139: Priority Queue Filters Non-Executable

- Priority: P0
- Type: E2E
- Role: Viewer
- Preconditions: 1.3 fixture includes observe/benchmark/forbidden names in `priority_next_morning`.
- Steps: Open Dashboard and inspect the `优先队列` side-card.
- Expected Result: Only `可交易股份` appears; `晋级观察股份`, `锚定股份`, and `禁买股份` are absent.
- Risk Covered: Operator acts on non-tradable name.
- Automation: Yes

## TC-140: 9:25 Phase Safety

- Priority: P0
- Type: Integration
- Role: Viewer
- Preconditions: Dependencies installed.
- Steps: Run `npm test`.
- Expected Result: Phase `925` emits no BUY and does not mark observe as candidate.
- Risk Covered: Premarket unsafe signal.
- Automation: Yes

## TC-141: No Auto-Trading Surface

- Priority: P0
- Type: Static
- Role: Maintainer
- Preconditions: Repository checkout is current.
- Steps: Scan source/scripts/samples/package for automatic trading/order/broker/account terms.
- Expected Result: No matches.
- Risk Covered: Out-of-scope trading API introduced.
- Automation: Yes

## TC-142: Valid YAML Upload and Render

- Priority: P0
- Type: E2E
- Role: Operator
- Preconditions: Local Worker is running.
- Steps: Upload `samples/observe_promotion_plan.yaml` through `/api/plan` or Review page for date `2099-01-06`; open Dashboard.
- Expected Result: Upload succeeds, Dashboard returns 200, and promotion section renders.
- Risk Covered: Local frontend/backend integration failure.
- Automation: Yes

## TC-143: Dirty YAML Rejection

- Priority: P0
- Type: E2E
- Role: Operator
- Preconditions: Local Worker is running.
- Steps: Submit malformed YAML for a test date.
- Expected Result: Worker returns an error page/status and does not crash.
- Risk Covered: Bad prompt output corrupts stored plan.
- Automation: Yes

## TC-144: Duplicate Upload Same Date

- Priority: P1
- Type: E2E
- Role: Operator
- Preconditions: Local Worker is running.
- Steps: Upload the same valid 1.3 fixture twice for the same date, then refresh Dashboard.
- Expected Result: Latest plan renders normally with no duplicate UI artifacts or crash.
- Risk Covered: Repeated manual workflow instability.
- Automation: No

## TC-145: Empty Date Intake

- Priority: P1
- Type: Manual
- Role: Viewer
- Preconditions: Local Worker is running.
- Steps: Open a date with no saved plan.
- Expected Result: Intake/missing-plan page renders and does not run a decision table.
- Risk Covered: Empty state failure.
- Automation: No

## TC-146: Navigation and Refresh

- Priority: P1
- Type: Manual
- Role: Viewer
- Preconditions: Valid fixture is saved.
- Steps: Navigate Dashboard -> Review -> Log, refresh each page, use browser back/forward.
- Expected Result: Pages remain usable, saved plan/review state is visible, and no client error is shown.
- Risk Covered: Operator loses context during manual workflow.
- Automation: No
