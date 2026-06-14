# 1.0.1 Test Accounts

No authenticated test account is required.

## Test Targets

- Local Worker: `http://127.0.0.1:8788`
- Production Worker: `https://morning-trader-v3.nostalgia-ho.workers.dev`

## Test Data

- Existing sample plan: `morning_trader_mvp/plans/2026-06-01.yaml`
- If local KV is empty, upload this plan through `/api/plan`.

## Permissions

- Viewer-level page access is enough for UI checks.
- Maintainer-level Cloudflare configuration is required for deploy.
