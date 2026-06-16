# 1.3.0 Workflow

## Operator Workflow

1. Generate Markdown and YAML in ChatGPT.
2. Upload YAML into Worker.
3. Open Dashboard.
4. Scan executable priority queue first.
5. Scan "可晋级观察" second.
6. For each promoted observe candidate, read:
   - promotion stage
   - promotion reason
   - first blocker
   - next manual check
7. Use promoted observe as manual watchlist only.
8. Do not trade observe directly unless a future human-edited plan changes it to executable.

## Prompt Workflow

1. YAML compiler keeps `priority_next_morning` executable-only.
2. Observe stocks may include `promotion_conditions`.
3. If no clear promotion path exists, `promotion_conditions` is empty.
4. Prompt explicitly states promotion is not buy permission.

## Worker Decision Workflow

1. Parse YAML.
2. Fetch quote/live context.
3. Apply existing category gate.
4. For executable stocks, use 1.2 setup router.
5. For observe stocks:
   - never emit BUY
   - evaluate promotion conditions
   - block promotion on global risk, sector failure, nuke, high-open-low-go, missing quote, or 9:25 phase
   - emit WAIT with promotion metadata
6. Render promoted observe candidates in side panel.

## Exception Workflow

- Dirty YAML is rejected.
- Missing promotion conditions means passive observe.
- Unknown or vague promotion conditions stay manual/watch.
- Benchmark/forbidden never enter observe promotion.
- 9:25 never marks observe as promoted candidate.
- If live providers fail, Worker remains conservative.

## Release Workflow

1. Spec Owner writes 1.3.0 requirements.
2. Builder implements prompt/contract/parser/engine/render/tests.
3. Dev Self-Check runs local gates.
4. QA Planner writes test matrix.
5. QA Executor runs independent tests.
6. Fixer handles issues or records `NO_FIX_REQUIRED`.
7. QA Retest reruns critical paths.
8. Release Judge decides based on evidence.
