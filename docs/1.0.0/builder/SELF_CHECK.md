# Dev Self-Check 1.0.0

## Scope

Developer-side self-check for `morning_trader_mvp/worker_v3` after freezing package metadata to 1.0.0.

## Commands Run

| Check | Command | Result |
| --- | --- | --- |
| TypeScript typecheck | `npm run typecheck` | PASS |
| Local Worker startup | `npx wrangler dev --port 8790 --local-protocol http` | PASS |
| Health endpoint | `GET /health` | PASS |
| Missing-plan intake | `GET /?date=2099-01-01` before upload | PASS |
| Review upload | `POST /api/review` with Markdown table | PASS |
| Plan upload | `POST /api/plan` with `samples/sample_plan.yaml` | PASS |
| Status API | `GET /api/status?date=2099-01-01&phase=925` | PASS |
| Dashboard render | `GET /?date=2099-01-01&tab=plan&refresh=5` | PASS |
| Review Markdown render | `GET /review?date=2099-01-01` | PASS |
| Raw Markdown endpoint | `GET /overall.md?date=2099-01-01` | PASS |
| Log page render | `GET /log?date=2099-01-01&refresh=5&phase=intraday` | PASS |
| Clear day | `POST /api/clear-day` then re-check Dashboard and raw Markdown | PASS |

## Evidence Notes

- `npm run typecheck` completed with `tsc --noEmit` and exit code 0.
- Local Wrangler reported ready on `http://127.0.0.1:8790`.
- `/health` returned HTTP 200 and `ok`.
- Status API returned HTTP 200 and included `tencent+eastmoney+sina+xgb-fallback` plus `decisions`.
- Review page rendered the uploaded Markdown table as `<table>`.
- Raw Markdown endpoint returned `text/markdown; charset=utf-8`.
- After clear-day, Dashboard returned to missing-plan state and `/overall.md` returned 404.

## Developer Risks

- External data providers were reachable during smoke but are not controlled by this repo.
- The smoke date `2099-01-01` intentionally avoids production trading data and therefore does not validate live pool freshness.
- Browser viewport layout and signal-transition behavior still require independent QA verification.
