# 1.2.0 Deployment SOP

## 1. Environment

| Item | Value |
|---|---|
| App | Morning Trader Worker V3 / Worker V4 setup-router iteration |
| Worker Directory | `morning_trader_mvp/worker_v3` |
| Worker Name | `morning-trader-v3` |
| Runtime | Cloudflare Workers |
| KV Binding | `PLANS` |

## 2. Dependencies

```bash
cd morning_trader_mvp/worker_v3
npm ci --ignore-scripts
```

The release verification path uses `npm ci --ignore-scripts` because prior full lifecycle installs may hang in third-party postinstall scripts.

## 3. Environment Variables

| Name | Required | Example | Notes |
|---|---|---|---|
| Cloudflare auth | Yes | Existing Wrangler login/token | Managed by local Wrangler environment. |

No application-specific secret was added in 1.2.0.

## 4. Setup

Run local gates before deploy:

```bash
cd morning_trader_mvp/worker_v3
npm test
npm audit --omit=dev --audit-level=high
```

Optional local Worker smoke:

```bash
cd morning_trader_mvp/worker_v3
npm run dev -- --port 8787 --local
curl -sS http://127.0.0.1:8787/health
curl -sS -F 'date=2099-01-05' -F 'plan_file=@samples/setup_router_plan.yaml' http://127.0.0.1:8787/api/plan
```

## 5. Database Migration

No database migration.

KV schema remains backward compatible:

- Existing YAML plans remain valid.
- Missing executable `setup_type` defaults to `low_absorb`.
- Missing non-executable `setup_type` defaults to `unknown`.
- Additional `Decision` fields are response additions, not persisted KV changes.

## 6. Start / Stop

Deploy:

```bash
cd morning_trader_mvp/worker_v3
npm run deploy
```

Local stop:

```text
Press x in Wrangler dev, or Ctrl-C if the shell does not exit.
```

## 7. Health Check

After deploy:

```bash
curl -i https://morning-trader-v3.nostalgia-ho.workers.dev/health
```

Expected:

```text
HTTP/2 200
ok
```

Optional deployed page check:

```bash
curl -sS "https://morning-trader-v3.nostalgia-ho.workers.dev/?date=2099-01-05&tab=plan" | rg "上传|plan.yaml|路由|阶段|首阻断|优先队列"
```

## 8. Rollback Plan

1. If deploy fails before activation, keep the previous Worker deployment running.
2. If deploy succeeds but deployed smoke fails, roll back `morning-trader-v3` to the previous known-good Cloudflare Worker deployment.
3. If setup routing is too conservative in live use, keep 1.2.0 deployed but treat route output as advisory and continue manual judgment until thresholds are adjusted.
4. If prompt output drifts, revert the prompt text or upload only validated YAML; no KV migration rollback is needed.

## 9. Troubleshooting

| Symptom | Action |
|---|---|
| Wrangler auth missing | Run/complete Wrangler OAuth login, then retry deploy. |
| Local dev shows `Request.cf` warning | Continue if server reaches `Ready`; local Miniflare can fall back to placeholder. |
| `/api/plan` rejects YAML | Fix YAML output; do not force-save malformed YAML. |
| Route shows `UNKNOWN_SETUP` | Fix prompt/YAML setup type or manually review; Worker will not auto-buy unknown setup. |
| Benchmark appears in YAML priority | Runtime filters category truth; fix prompt output before operational use. |
| Deployed `/health` fails | Verify network to `workers.dev`; roll back if Cloudflare-side health actually fails. |
