# 1.1.0 Spec

## 1. Iteration Goal

Version 1.1.0 keeps the existing operating workflow unchanged: the operator still uses ChatGPT with the combined prompt to generate a full-market review Markdown file and a strict `plan.yaml`, uploads the YAML to Worker V3, and makes manual trading decisions from the Worker V3 output. This iteration improves prompt output discipline and Worker V3 trading usability so the first screen separates real trade candidates from anchors, observe-only items, and forbidden items.

The release should make the morning workflow easier to execute under time pressure: the prompt should produce fewer noisy overseas/news mappings, the YAML should expose a short actionable trade list plus broader anchor context, and the Worker V3 dashboard should surface machine-checkable setup and low-absorb fields when present.

## 2. Scope

- Update `combined_a_share_review_and_plan_prompt.md` to narrow overseas/Asia-pacific pre-market inputs to actionable mapping only.
- Update the prompt so `plan.yaml` preserves at most 12 `stocks`, but requires `human_action_summary.priority_next_morning` to hold a short 3-6 item actionable queue.
- Extend the YAML prompt contract with optional machine-checkable trade fields for executable stocks, including setup type, entry zone, invalid price, and first reduce price.
- Preserve backward compatibility: existing 1.0 YAML without the new optional fields must still parse and render.
- Update Worker V3 parsing and types to carry the optional trading usability fields.
- Update Worker V3 dashboard rendering so the Plan execution table shows actionability, setup type, low-absorb/entry zone, invalid price, and first reduce price where available.
- Update Worker V3 summary sections so executable candidates are visually separated from benchmark, observe, and forbidden items.
- Add focused validation and QA evidence for prompt text, YAML parsing, rendering, and Cloudflare deployment.

## 3. Out of Scope

- No change to the upstream workflow: ChatGPT remains the source for review Markdown and YAML generation, and users still upload/paste YAML into Worker V3.
- No automatic trading, broker integration, order routing, account login, or Oriental Fortune/EMT/EMQ integration.
- No changes to Cloudflare KV schema or required bindings.
- No new LLM call from Worker V3.
- No requirement to backfill historical plans to the new optional fields.
- No change to provider source order or market data cache TTLs except what is needed to display existing parsed data.
- No change that makes `benchmark`, `observe`, or `forbidden` stocks directly tradable.

## 4. User Roles / Permissions

- Trader/operator: generates review/YAML in ChatGPT, uploads or pastes YAML, views Worker V3, and manually decides whether to trade.
- Maintainer: edits prompts, deploys Worker V3, runs typecheck and QA, and inspects Cloudflare deployment results.
- Anonymous viewer: can view the public Worker pages as before; receives the same read-only UI with improved grouping.

No new authentication, write permission, broker permission, or trading permission is introduced.

## 5. Functional Requirements

### FR-110 Prompt Overseas Mapping Discipline

- Description: The combined prompt must keep overseas, US, Hong Kong, Japan, and Korea inputs as mapping confirmation only.
- Input: Target trading date and automatically gathered review material.
- Output: The review includes at most three material overseas/Asia mapping rows unless the source data explicitly supports more.
- Preconditions: The prompt reaches the overseas mapping section.
- Postconditions: The prompt states that overseas strength cannot create a new buy target or bypass A-share confirmation.
- Exceptions: If overseas data is unavailable, the review records missing fields and YAML does not invent mapping conclusions.
- Permission: Maintainer edits prompt; operator uses prompt.

### FR-111 Prompt Action Queue Discipline

- Description: The YAML prompt must distinguish the broad 8-12 stock universe from the short actionable morning queue.
- Input: Full-market review Markdown.
- Output: `human_action_summary.priority_next_morning` contains 3-6 names, and only `executable` stocks may appear in that queue.
- Preconditions: The source review has at least one qualified executable candidate.
- Postconditions: Benchmark, observe, and forbidden names remain available as context but are not presented as the first action queue.
- Exceptions: If no executable exists, the queue is empty and `market.max_total_position_pct` plus no-trade reasons explain why.
- Permission: Maintainer edits prompt; operator uses generated YAML.

### FR-112 Optional Machine-Checkable Trade Fields

- Description: The YAML prompt must request optional fields that improve Worker V3 trade readability without breaking old YAML.
- Input: Full-market review with explicit prices or trading zones.
- Output: Executable stocks may include `setup_type`, `entry_zone_low`, `entry_zone_high`, `invalid_price`, and `first_reduce_price`.
- Preconditions: The source review provides enough information to avoid invented prices.
- Postconditions: Missing fields remain `null` and are recorded in `missing_fields` when material.
- Exceptions: If source material has no price levels, Worker V3 renders a neutral placeholder and still parses the plan.
- Permission: Maintainer edits prompt; Worker viewer reads rendered fields.

### FR-113 Worker V3 Backward-Compatible Parsing

- Description: Worker V3 must parse both existing 1.0 YAML and new 1.1 optional trade fields.
- Input: YAML from current sample plans or a 1.1 plan with optional trade fields.
- Output: `parsePlanYaml` returns a valid `Plan` object with optional trade fields present or null.
- Preconditions: YAML is syntactically valid and category values remain legal.
- Postconditions: Existing sample plans pass typecheck and runtime parsing.
- Exceptions: Invalid categories still normalize to `observe` as before.
- Permission: Maintainer deploys parser; viewer has read-only access.

### FR-114 Worker V3 Actionable Table Columns

- Description: The Plan execution table must show the fields that help an operator decide what to do first.
- Input: A plan with executable, benchmark, observe, and forbidden stocks.
- Output: Rows include actionability/category stage, setup type, entry zone/low-absorb zone, invalid price, and first reduce price where available.
- Preconditions: Dashboard has a saved plan.
- Postconditions: Executable rows remain easy to scan without mixing anchors into the actionable queue.
- Exceptions: Missing optional values render as `-` and do not create layout overflow.
- Permission: Viewer access.

### FR-115 Worker V3 Human Summary Grouping

- Description: Worker V3 must present the short priority queue separately from the full stock universe.
- Input: `human_action_summary` and parsed stock categories.
- Output: The dashboard shows a concise priority queue and category groups for executable, observe, benchmark, and forbidden.
- Preconditions: Plan contains `human_action_summary` or enough category data to derive groups.
- Postconditions: Benchmark and observe remain visible as context, but the operator can first scan executable candidates.
- Exceptions: If `human_action_summary` is missing, the UI derives groups from `plan.stocks`.
- Permission: Viewer access.

### FR-116 Release and Deployment

- Description: After QA passes, the Worker must be deployed to Cloudflare and the release evidence recorded.
- Input: Passing typecheck, QA, and available Cloudflare credentials.
- Output: A pushed git branch and a successful `wrangler deploy` with `/health` smoke result.
- Preconditions: No open Blocker or unaccepted Major issues.
- Postconditions: Release docs contain deployment evidence and remaining risks.
- Exceptions: If deploy fails due to credentials or network, release decision is blocked and the failure is recorded.
- Permission: Maintainer.

## 6. API / UI Requirements

- `POST /api/plan` must continue accepting existing YAML and saving it after validation.
- `/api/status` must continue returning the parsed plan and decisions with no required schema migration.
- Plan execution table must add compact columns or reuse existing columns for setup and trade levels without introducing body-level overflow at common desktop widths.
- Category labels must remain explicit: executable, benchmark, observe, and forbidden must not be visually collapsed into the same trading meaning.
- Missing optional trading fields must render as `-`, not `undefined`, `null`, or raw JavaScript output.
- Prompt text must explicitly forbid overseas mapping from adding new stocks to YAML.

## 7. State Transitions

- Old YAML upload -> parse succeeds -> optional fields render as empty placeholders -> dashboard remains usable.
- New YAML upload with optional fields -> parse succeeds -> fields render in Plan execution table.
- Full stock universe -> category grouping -> priority queue shown first -> anchors remain context-only.
- No executable candidate -> priority queue empty -> no-trade reasons remain visible -> no buy signal is created.
- Deploy attempt -> pass -> release ready; deploy attempt -> fail -> release blocked with evidence.

## 8. Acceptance Criteria

- AC-110: `combined_a_share_review_and_plan_prompt.md` states that overseas/Asia-pacific mapping is capped to the top three material mappings and cannot add plan stocks.
- AC-111: The YAML prompt states that `priority_next_morning` must contain 3-6 executable-only names unless there are no executable candidates.
- AC-112: The YAML format section includes optional fields `setup_type`, `entry_zone_low`, `entry_zone_high`, `invalid_price`, and `first_reduce_price`.
- AC-113: Worker V3 typecheck passes.
- AC-114: `parsePlanYaml` accepts an old sample plan and a new minimal 1.1 sample with optional trade fields.
- AC-115: Rendered Dashboard HTML contains headers or labels for setup type, entry zone, invalid price, and first reduce price.
- AC-116: Rendered Dashboard HTML contains a separate priority queue or category summary that does not mark benchmark/observe/forbidden as directly tradable.
- AC-117: Missing optional fields render as `-`.
- AC-118: Cloudflare deployment succeeds and `/health` returns HTTP 200.

## 9. Edge Cases

- Empty plan: parser still rejects `plan.stocks` empty as before.
- Old YAML without optional fields: parse and render must pass.
- New YAML with optional fields set to null: render must show `-`.
- Invalid `setup_type`: render as provided text or `-`, but do not fail the whole plan.
- `priority_next_morning` includes a benchmark/observe name: UI must still keep category truth from `stocks`; prompt prevents future generation but runtime does not promote the stock.
- Network failure during live data fetch: dashboard still renders plan grouping from saved YAML.
- Repeated plan upload: latest valid YAML replaces prior version as before.
- Cloudflare deployment failure: release docs record blocked deployment rather than claiming release complete.

## 10. Risks

- Prompt constraints may be too strict and reduce useful context if the market genuinely has many active mappings.
- Optional fields may be absent frequently because source review lacks explicit prices.
- Adding columns may crowd the Worker V3 table on smaller screens.
- Derived priority grouping may confuse users if the YAML summary conflicts with category fields.
- Tests must verify backward compatibility, not only new sample YAML.

## 11. Deliverables

- `combined_a_share_review_and_plan_prompt.md`
- `morning_trader_mvp/worker_v3/src/types.ts`
- `morning_trader_mvp/worker_v3/src/plan.ts`
- `morning_trader_mvp/worker_v3/src/render.ts`
- Focused Worker V3 test or validation fixture for old and new YAML parsing/rendering
- `docs/1.1.0/*` evidence chain
- Git commit and pushed branch
- Cloudflare deployment evidence

## 12. Missing Questions

- No blocking product questions. Conservative assumption: the trading workflow remains manual and review/YAML generation remains outside Worker V3.
- If the prompt cannot derive explicit price levels, the optional trade fields should stay null rather than being inferred from live quotes.
- If table width becomes tight, preserving scanability of executable rows has priority over showing every context detail inline.
