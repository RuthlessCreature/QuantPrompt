# 1.0.1 Deployment SOP

## Local Checks

```powershell
cd E:\GitHub\QuantPrompt\morning_trader_mvp\worker_v3
npm run typecheck
npx wrangler dev --port 8788
```

Open:

```text
http://127.0.0.1:8788/?date=2026-06-01&refresh=5&tab=plan
```

Verify:

- Clock is before date controls.
- Header no longer shows the separate `auto/Log/JSON` row.
- Side context panel collapses and expands.

## Deploy

```powershell
cd E:\GitHub\QuantPrompt\morning_trader_mvp\worker_v3
npx wrangler deploy
```

## Smoke

```powershell
Invoke-WebRequest https://morning-trader-v3.nostalgia-ho.workers.dev/health -UseBasicParsing
Invoke-WebRequest "https://morning-trader-v3.nostalgia-ho.workers.dev/?date=2026-06-01&refresh=5&tab=plan" -UseBasicParsing
```

Record the Worker Version ID in `release/RELEASE_DECISION.md`.
