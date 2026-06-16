# Regression Suggestions

## Regression Tests to Add

| Issue ID | Regression Test | Type | Priority |
|---|---|---|---|
| ISSUE-SUG-001 | Add a real 1.2 prompt-generated YAML fixture and verify parse/render/router behavior. | Integration | P1 |
| ISSUE-SUG-002 | Add per-setup decision snapshots from real market days and compare expected route stage/action. | Integration | P1 |
| N/A | Keep `npm test` as release gate for typecheck + smoke. | Automation | P0 |
| N/A | Keep dirty YAML upload rejection check. | Integration | P1 |
| N/A | Keep no-auto-trading static scan. | Static | P0 |

## Suggested Release Gate

```bash
cd morning_trader_mvp/worker_v3
npm ci --ignore-scripts
npm test
npm audit --omit=dev --audit-level=high
```

Then run local Worker smoke:

```bash
npm run dev -- --port 8787 --local
curl -sS http://127.0.0.1:8787/health
curl -sS -F 'date=2099-01-05' -F 'plan_file=@samples/setup_router_plan.yaml' http://127.0.0.1:8787/api/plan
```
