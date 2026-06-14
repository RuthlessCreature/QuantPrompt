# 1.1.0 Workflow

## Operator Workflow

1. In ChatGPT, run `combined_a_share_review_and_plan_prompt.md` for the target trading date.
2. Download or copy the generated full-market review Markdown for record keeping.
3. Download or copy the generated `plan.yaml`.
4. Open Worker V3.
5. Upload or paste the YAML into the existing plan intake flow.
6. Open Dashboard.
7. First scan the short priority queue and executable rows.
8. Use benchmark, observe, and forbidden groups only as context for market strength, risk, and invalidation.
9. Make all trading decisions manually from the displayed plan, live quote context, low-absorb/entry fields, invalidation fields, and personal judgment.

## Prompt Workflow

1. The review section gathers A-share market structure, sector strength, emotion, news, and overseas mapping.
2. Overseas and Asia-pacific data are reduced to the top material mappings.
3. The YAML compiler uses only the generated review content.
4. The YAML compiler keeps `stocks` as the full core universe.
5. The YAML compiler writes `priority_next_morning` as the first-scan executable queue.
6. Optional trade fields are filled only when the review provides enough evidence.
7. Missing optional trade fields remain null and are recorded when material.

## Worker V3 Plan Intake

1. Existing YAML upload/paste endpoint receives plan text.
2. Parser validates the same required plan shape as before.
3. Parser reads optional 1.1 trade fields when present.
4. Missing optional fields are normalized to null or empty display values.
5. The saved plan continues to use the existing KV key pattern.

## Dashboard Decision Flow

1. Read global no-trade and market risk context.
2. Read the priority queue.
3. Scan executable rows first.
4. Check setup type and entry/low-absorb zone.
5. Check invalid price and first reduce price.
6. Check live action, buy-point state, VWAP, and manual confirmations.
7. Use benchmark/observe rows to confirm or reject the executable setup.
8. Ignore forbidden rows for buying.

## Exception Workflow

- If no executable exists, the priority queue is empty and the operator stays defensive.
- If optional price fields are missing, the dashboard shows `-` and the operator uses existing support/VWAP/manual checks.
- If YAML summary conflicts with category fields, the category field remains authoritative.
- If live providers fail, the saved plan still renders, but no live buy action should be trusted.
- If deployment fails, release remains blocked and the previous Worker stays in service.

## Release Workflow

1. Spec Owner writes 1.1.0 requirements.
2. Builder updates prompt and Worker V3.
3. Dev Self-Check runs static/type/render checks.
4. QA Planner writes the test matrix.
5. QA Executor runs tests and records issues.
6. Fixer resolves open issues or records `NO_FIX_REQUIRED`.
7. QA Retest reruns critical checks.
8. Release Judge approves only if no open Blocker exists.
9. Maintainer commits, pushes, deploys Cloudflare Worker, and records the result.
