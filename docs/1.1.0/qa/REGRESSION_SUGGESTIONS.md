# Regression Suggestions

## Keep

- Keep `npm run smoke` as the fast gate for old YAML compatibility, new 1.1 optional fields, Dashboard render markers, and priority filtering.
- Keep static scans for prompt/contract keywords whenever prompt schema changes.
- Keep local `/api/plan` dirty YAML rejection checks because upload is the real user workflow.

## Add Later

- Add one stable `samples/sample_plan_1_1.yaml` generated from a real ChatGPT review once 1.1.0 has a few production days of output.
- Add a minimal route-level test harness for `/`, `/review`, `/log`, `/api/plan`, and `/health` if Worker V3 gains more stateful views.
- Add a small no-auto-trading guard scan that fails on broker placement verbs or known trading API imports in Worker source.

## Deploy Gate

For each future release, run:

1. `npm ci --ignore-scripts`
2. `npm run typecheck`
3. `npm run smoke`
4. Local upload/render check with one old YAML and one current YAML
5. Cloudflare deploy smoke: deployed `/health` returns 200
