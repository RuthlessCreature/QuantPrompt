# 1.1.0 Deployment SOP

## 1. Environment

| Item | Value |
|---|---|
| App | Morning Trader Worker V3 |
| Worker Directory | `morning_trader_mvp/worker_v3` |
| Worker Name | `morning-trader-v3` |
| Runtime | Cloudflare Workers |
| KV Binding | `PLANS` |

## 2. Dependencies

```bash
cd morning_trader_mvp/worker_v3
npm ci --ignore-scripts
```

`npm install` with lifecycle scripts may hang in this environment because of a third-party `sharp` postinstall. The release verification path uses `npm ci --ignore-scripts`.

## 3. Environment Variables

| Name | Required | Example | Notes |
|---|---|---|---|
| Cloudflare auth | Yes | Existing Wrangler login/token | Managed by local Wrangler environment. |

No application-specific secret was added in 1.1.0.

## 4. Setup

Run local gates before deploy:

```bash
cd morning_trader_mvp/worker_v3
npm run typecheck
npm run smoke
```

Optional local smoke:

```bash
cd morning_trader_mvp/worker_v3
npm run dev -- --port 8787 --local
curl -sS http://127.0.0.1:8787/health
```

## 5. Database Migration

No database migration.

KV schema is backward compatible:

- Existing plan YAML remains valid.
- New 1.1 fields are optional.
- Missing optional fields render as `-` or empty queue defaults.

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

Optional live page check:

```bash
curl -sS "https://morning-trader-v3.nostalgia-ho.workers.dev/?date=2099-01-02&tab=plan" | rg "上传|plan.yaml|优先队列|交易分层"
```

## 8. Rollback Plan

1. If deploy fails before activation, keep the previous Worker version running and do not retry with partial changes.
2. If deploy succeeds but smoke fails, use Cloudflare dashboard or Wrangler deployment history to roll back `morning-trader-v3` to the previous known-good deployment.
3. If only prompt output is bad, revert to the prior prompt text and do not upload the generated YAML.
4. Because 1.1 fields are optional, existing KV plan entries do not require rollback or migration.

## 9. Troubleshooting

| Symptom | Action |
|---|---|
| Wrangler prompts to install Cloudflare skills | Select `no`; it is not required for deploy. |
| Local dev shows `Request.cf` timeout warning | Continue if server reaches `Ready`; local Miniflare can fall back to a placeholder. |
| `/api/plan` rejects YAML | Fix the YAML from ChatGPT prompt output; do not manually force-save malformed YAML. |
| Dashboard lacks priority queue | Confirm uploaded YAML contains `human_action_summary.priority_next_morning`; otherwise Worker falls back to executable stocks. |
| Deployed `/health` fails | Roll back to the previous Worker deployment and preserve logs for diagnosis. |
