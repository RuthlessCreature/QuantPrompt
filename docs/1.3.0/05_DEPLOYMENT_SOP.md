# 1.3.0 Deployment SOP

## Scope

Deploy `morning_trader_mvp/worker_v3` version `1.3.0` to Cloudflare Workers after QualityIteration gates pass.

## Preconditions

- Current branch contains 1.3.0 changes.
- `npm test` passes in `morning_trader_mvp/worker_v3`.
- `npm audit --omit=dev --audit-level=high` reports 0 vulnerabilities.
- QA Retest decision is `RETEST_PASS` or `RETEST_PASS_WITH_RISKS`.
- No open Blocker or unaccepted Major issue remains.
- Cloudflare Wrangler credentials are available locally.

## Commands

```bash
cd morning_trader_mvp/worker_v3
npm test
npm audit --omit=dev --audit-level=high
npm run deploy
```

## Post-Deploy Checks

1. Confirm Wrangler reports a successful version upload.
2. Run:

```bash
npx wrangler deployments list
```

3. If the public `workers.dev` URL is reachable from the current network, check:

```bash
curl -I https://<worker-url>/health
```

4. If the public URL times out from the current network, record the timeout and rely on Wrangler account-side deployment evidence.

## Rollback

Use Wrangler deployment history to roll back to the previous known-good version:

```bash
cd morning_trader_mvp/worker_v3
npx wrangler deployments list
npx wrangler rollback
```

Before rollback, preserve the failing deployed version id and reason in release notes.

## 1.3.0 Specific Verification

- Dashboard includes `可晋级观察`.
- `api/status` decisions include `promotion_status` and `promotion_reason`.
- Observe rows remain `WAIT/0`.
- `priority_next_morning` display filters out observe/benchmark/forbidden names.
- Auto phase uses Asia/Shanghai market time.

## Known Release Risk

Synthetic smoke fixtures can show quote-name mismatch warnings under real market providers. This is non-blocking because runtime surfaces warnings and category safety remains intact.
