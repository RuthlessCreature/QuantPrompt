# QA Test Plan

## 1. Test Scope

- Prompt text constraints for overseas mapping, executable-only priority queue, and optional trade fields.
- Worker V3 YAML parser compatibility for old and new plan formats.
- Worker V3 Dashboard rendering of setup type, entry zone, invalid price, first reduce price, priority queue, and category grouping.
- Existing manual workflow preservation: ChatGPT-generated YAML is still uploaded/pasted; Worker does not call LLM and does not trade.
- Basic endpoint and page integration for Worker V3 local runtime.
- Deployment readiness evidence before release.

## 2. Out of Scope

- Broker API or automatic trading tests: explicitly out of scope for 1.1.0.
- Real market correctness of generated plans: upstream ChatGPT and market data quality are outside Worker V3 QA.
- Full visual pixel-perfect QA on every viewport: this release focuses on functional scanability and no obvious layout break.
- Authentication role switching: Worker V3 has no auth system; permission testing is limited to anonymous viewer and maintainer/deployment boundaries.

## 3. Test Strategy

- Static text inspection validates prompt and YAML contract requirements.
- Developer smoke script is rerun by QA to verify old/new YAML parsing and render markers.
- Typecheck is rerun to catch TypeScript regressions.
- Local Worker runtime is exercised with sample YAML upload where practical, then Dashboard HTML/API output is inspected.
- Exploratory checks cover repeated refresh/navigation, dirty YAML, empty plan, and category conflict behavior.

## 4. Test Matrix

| Module | Scenario | Role | Input | Expected | Risk | Test Type | Priority |
|---|---|---|---|---|---|---|---|
| Prompt | Overseas mapping discipline | Maintainer | Prompt file | Top-three mapping cap and no-new-stock YAML rule exist | Prompt noise becomes trade noise | Static | P0 |
| Prompt | Priority queue discipline | Maintainer | Prompt file | `priority_next_morning` is 3-6 executable-only or empty | Operator scans anchors as trades | Static | P0 |
| Prompt | Optional trade fields | Maintainer | Prompt file and contract | New fields exist and forbid invented prices | Bad prices pollute manual decision | Static | P0 |
| Parser | Old YAML compatibility | Viewer | Existing sample plan | Parse succeeds and missing optional fields default safely | Existing workflow breaks | Automated | P0 |
| Parser | New YAML fields | Viewer | Minimal 1.1 YAML | Parse succeeds and fields are retained | New prompt output unusable | Automated | P0 |
| UI | Dashboard table fields | Viewer | New 1.1 plan | Headers/values for setup, entry zone, invalid, reduce render | Operator cannot use new data | Automated/E2E | P0 |
| UI | Priority queue filtering | Viewer | Summary includes benchmark in priority | UI keeps benchmark out of executable priority queue | Wrong category promoted to trade | Automated | P0 |
| UI | Category grouping | Viewer | Mixed categories | Executable/observe/benchmark/forbidden groups display counts/names | Anchors still mixed with trades | Automated/E2E | P1 |
| API | Dirty YAML rejection | Viewer | Malformed YAML upload | Plan save fails with error; no false success | Bad plan saved | Integration | P1 |
| State | Repeated upload | Viewer | Old then new valid plan | Latest valid plan renders | Stale plan state | Integration | P1 |
| State | Empty plan date | Viewer | Date with no KV plan | Intake page still renders | Empty state broken | E2E | P1 |
| Navigation | Refresh and tabs | Viewer | Dashboard, Review, Log | Existing tabs and refresh controls still work | Regression from render changes | E2E | P1 |
| Security/RBAC | Anonymous viewer | Viewer | Public Worker page | Read-only UI only; no broker/trade action introduced | Accidental trading surface | Manual/Static | P0 |
| Deployment | Cloudflare smoke | Maintainer | Deployed Worker | `/health` returns 200 | Bad deploy | Integration | P0 |

## 5. High-Risk Areas

- Dashboard table width after adding columns.
- Runtime mismatch between `human_action_summary` and `stocks.category`.
- Prompt generating prices without evidence.
- Old YAML missing optional fields.
- `npm install` lifecycle issue in local environment.

## 6. Required Test Data

- `morning_trader_mvp/samples/sample_plan.yaml` as old-format compatibility plan.
- Minimal 1.1 YAML fixture embedded in `npm run smoke`.
- Malformed YAML string for negative upload.
- Local Worker V3 dev server with local KV behavior, if runtime environment allows.
- Cloudflare credentials for deployment smoke in Release Judge.

## 7. Automation Candidates

- Old/new YAML parse regression.
- Render marker check for new table fields.
- Priority queue category filtering.
- Typecheck.
- `/health` smoke after deploy.

## 8. Manual Exploratory Checklist

- Rapidly switch Dashboard tabs.
- Refresh Dashboard after plan upload.
- Use browser back from Review to Dashboard.
- Upload malformed YAML.
- Upload valid old YAML, then valid new YAML.
- Check empty date with no plan.
- Confirm no automatic trading/order/broker button appears.
- Simulate provider/network failure by relying on no live quote state and checking plan still renders.
- Repeatedly click side-panel collapse/expand after new cards were added.
- Check anonymous viewer behavior; no account switch exists.

## 9. Missing Requirements

- No precise viewport acceptance beyond existing horizontal scroll; QA should flag severe overlap but not require a new responsive redesign.
- No formal schema validator exists for `priority_next_morning`; UI display filtering is expected rather than upload rejection.
