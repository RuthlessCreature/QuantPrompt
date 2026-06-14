# Deployment SOP 1.0.0

## Prerequisites

- Node.js compatible with the installed Wrangler version.
- Cloudflare account with paid Worker plan if deploying to production.
- Wrangler login completed.
- KV namespace bound as `PLANS` in `wrangler.toml`.

## Local Setup

```powershell
cd E:\GitHub\QuantPrompt\morning_trader_mvp\worker_v3
npm install
npm run typecheck
```

## Local Dev Server

```powershell
cd E:\GitHub\QuantPrompt\morning_trader_mvp\worker_v3
npx wrangler dev --port 8790 --local-protocol http
```

Open:

```text
http://127.0.0.1:8790/
```

## Local Smoke

```powershell
Invoke-WebRequest -UseBasicParsing "http://127.0.0.1:8790/health"
Invoke-WebRequest -UseBasicParsing "http://127.0.0.1:8790/review"
```

Upload a plan through the Review page, then verify:

```powershell
Invoke-WebRequest -UseBasicParsing "http://127.0.0.1:8790/api/status?date=YYYY-MM-DD&phase=intraday"
```

## Cloudflare Deploy

```powershell
cd E:\GitHub\QuantPrompt\morning_trader_mvp\worker_v3
npm run typecheck
npx wrangler deploy
```

## KV Namespace Setup

If a new namespace is needed:

```powershell
npx wrangler kv namespace create PLANS
npx wrangler kv namespace create PLANS --preview
```

Copy the returned IDs into `wrangler.toml`.

## Optional Alias Config

Store symbol aliases in KV key `config:symbol_aliases` as JSON:

```json
{
  "示例股票": "000001"
}
```

## Rollback

Use Cloudflare Worker deployment history to roll back to the previous deployed version. Because review/plan data is stored in KV, rollback does not automatically delete saved plans.

## Production Checks

- `/health` returns OK.
- `/` loads without Worker exception.
- Missing-plan page appears for a date without plan.
- Review upload works.
- Plan upload works and Dashboard renders.
- `/api/status` returns JSON.
- Log page renders and updates.
- Data-health panel shows provider status.
