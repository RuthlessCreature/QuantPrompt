# 1.0.1 Spec

## 1. Iteration Goal

Version 1.0.1 improves the Worker V3 dashboard information density without changing trading rules, providers, KV schema, or YAML parsing. The target user should see the live clock next to the date switcher, no longer see the redundant header action row, and be able to collapse the right-side context panel to reclaim horizontal space.

## 2. Scope

- Move the live clock to the front of the date switching controls on Dashboard, Review, Intake, and Log pages where a date switcher exists.
- Remove the top-right `auto <phase>`, `Log`, and `JSON` action row from Dashboard and Log headers.
- Keep the existing top tab navigation, including the Log tab and any JSON API endpoint.
- Make the Dashboard right-side context panel collapsible.
- Keep the collapsed/expanded behavior local to the browser session and restore a useful default when unavailable.
- Deploy the Worker after QA passes and freeze this version as 1.0.1.

## 3. Out of Scope

- No changes to buy/sell signal logic.
- No changes to data providers, XGB fallback behavior, Tencent/Sina/EastMoney fetchers, or cache TTLs.
- No changes to plan YAML schema.
- No changes to Cloudflare KV bindings or secrets.
- No new backend endpoint.

## 4. User Roles / Permissions

- Trader/operator: can view dashboard, switch date, choose refresh frequency, collapse or expand the context panel, and open Log through the existing tab.
- Maintainer: can deploy the Worker and inspect JSON through the direct API URL manually.
- Anonymous public viewer: same page behavior as before; no additional permission is introduced.

## 5. Functional Requirements

### FR-101 Header Clock Placement

- Description: The live clock must render immediately before the date switching form.
- Input: A page render with a date form and live clock.
- Output: A single compact control row containing clock, date input, refresh select when applicable, and switch button.
- Preconditions: Page has `dateForm(...)` and a clock element.
- Postconditions: The clock updates once per second and remains visually aligned with the date controls.
- Exceptions: If JavaScript is disabled, the server-rendered timestamp remains visible.
- Permission: Viewer access.

### FR-102 Remove Redundant Header Actions

- Description: Remove the separate top-right row showing `auto <phase>`, `Log`, and `JSON`.
- Input: Dashboard or Log header render.
- Output: No `.phase-pill` or `.links` header row on these pages.
- Preconditions: Top navigation tabs still exist.
- Postconditions: Log remains reachable from the main tab bar; `/api/status` remains available by URL.
- Exceptions: None.
- Permission: Viewer access.

### FR-103 Collapsible Context Panel

- Description: The Dashboard right-side context panel containing data health, live hot plates, global no-trade, manual checks, mode, and code warnings must be collapsible.
- Input: User clicks the collapse/expand control.
- Output: The right panel collapses to a narrow rail or expands back to the full panel.
- Preconditions: Dashboard page has a side panel.
- Postconditions: Main content gains horizontal space when collapsed; no page-level scroll is introduced at 1366x768.
- Exceptions: If localStorage is unavailable, the button still toggles for the current page instance.
- Permission: Viewer access.

### FR-104 Deployment Freeze

- Description: After QA passes, deploy to Cloudflare and record the deployment evidence.
- Input: Worker project and Cloudflare account configuration.
- Output: Online Worker responds with the 1.0.1 UI.
- Preconditions: Typecheck and QA pass.
- Postconditions: `docs/1.0.1/release` records the release decision.
- Exceptions: If Cloudflare deploy fails, version is not frozen.
- Permission: Maintainer access.

## 6. API / UI Requirements

- Dashboard header: one control row on the right, ordered `live clock -> date input -> refresh select -> switch date button`.
- Log header: same compact date row, without a separate `auto/JSON` row.
- Dashboard body: when expanded, layout remains `main table + right context panel`; when collapsed, the context panel becomes a narrow rail with an expand button and short label.
- Context panel toggle must be keyboard reachable because it is a native button.
- The existing tabs remain `Dashboard`, `全景复盘`, and `Log`.

## 7. State Transitions

- Context panel expanded -> user clicks collapse -> collapsed class is applied and persisted.
- Context panel collapsed -> user clicks expand -> collapsed class is removed and persisted.
- Page reload -> stored state is read; invalid/missing state defaults to expanded.
- No plan -> intake page shows date row and upload prompt as before.

## 8. Acceptance Criteria

- AC-101: Dashboard HTML contains a live clock element before the date form in the same header control row.
- AC-102: Dashboard HTML does not contain `phase-pill`, `auto <b>`, a header `Log` link, or a header `JSON` link.
- AC-103: The Log page does not contain the removed header `auto/JSON` action row.
- AC-104: Dashboard has a visible collapse button for the side context panel.
- AC-105: Clicking collapse hides the detailed side cards and expands the main dashboard content; clicking again restores the panel.
- AC-106: At 1366x768, Dashboard has no body-level vertical scroll caused by the right context panel.
- AC-107: `npm run typecheck` passes.
- AC-108: Cloudflare deployment succeeds and `/health` responds with HTTP 200 after deploy.

## 9. Edge Cases

- Empty plan: intake page must still render clock plus date controls.
- Missing live pool: side panel must still collapse without JavaScript errors.
- localStorage blocked: collapse button must still work for the current DOM.
- Narrow viewport: existing mobile behavior may stack panels; collapse must not break the layout.
- Refresh page: stored collapsed state should be reapplied.
- Log page: removing JSON header link must not remove `/api/status`.

## 10. Risks

- A CSS override may leave both old and new header rows visible.
- Collapsing only CSS width without hiding content may still reserve space.
- Header compaction may wrap controls at 1366px if spacing is too loose.
- QA must distinguish the top navigation Log tab from the removed header Log link.

## 11. Deliverables

- `morning_trader_mvp/worker_v3/src/render.ts`
- `docs/1.0.1/*`
- QA evidence in `docs/1.0.1/qa`
- Release decision in `docs/1.0.1/release`
- Cloudflare deployment URL and version ID

## 12. Missing Questions

- No blocking product questions. Conservative default: the collapsible panel applies to Dashboard only, because the listed content is Dashboard side context.
