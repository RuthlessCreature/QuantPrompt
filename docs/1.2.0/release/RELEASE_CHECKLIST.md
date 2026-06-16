# Release Checklist

## 1. Required Evidence

| Evidence | Exists | Status | Notes |
|---|---|---|---|
| SPEC | Yes | PASS | `docs/1.2.0/00_SPEC.md` defines setup-router scope and no-auto-trading boundary. |
| CHANGELOG | Yes | PASS | `docs/1.2.0/01_CHANGELOG.md` documents added/changed/fixed/known issues. |
| BUILD_RESULT | Yes | PASS | `docs/1.2.0/builder/BUILD_RESULT.md`; typecheck, smoke, test, production audit passed. |
| QA_TEST_RUN | Yes | PASS_WITH_RISKS | 16/16 planned cases passed; route thresholds remain operational feedback risk. |
| ISSUE_LIST | Yes | PASS | 0 Blocker, 0 Major, 0 Minor; 2 suggestions. |
| FIX_REPORT | Yes | PASS | `NO_FIX_REQUIRED`. |
| RETEST_REPORT | Yes | PASS_WITH_RISKS | Critical gates and local Worker path reran successfully. |
| DEPLOYMENT_SOP | Yes | PASS | `docs/1.2.0/05_DEPLOYMENT_SOP.md` includes deploy, health, rollback, troubleshooting. |
| Cloudflare deploy | Yes | PASS | `morning-trader-v3` deployed; current version ID `ee15c5a2-d529-4d79-9e8d-963247612b44`. |
| Deployed `/health` | Yes | PARTIAL | Current network cannot connect to `workers.dev`; Wrangler deployment list confirms 100% traffic on new version. |

## 2. Blocking Checks

| Check | Result | Notes |
|---|---|---|
| Open Blocker = 0 | PASS | Issue list has no open Blocker. |
| Unaccepted Major = 0 | PASS | Issue list has no open Major. |
| Core tests not skipped | PASS | No SKIPPED test in QA run; 16/16 passed. |
| Rollback plan exists | PASS | Deployment SOP includes Worker, prompt, and manual-risk rollback guidance. |
| Deployment SOP exists | PASS | Present at `docs/1.2.0/05_DEPLOYMENT_SOP.md`. |
| Database migration risk | PASS | No KV schema migration. |
| Permission / data deletion risk | PASS | No auth, broker, order placement, or data deletion change. |

## 3. Deployment Evidence

| Item | Result |
|---|---|
| Deploy command | `CLOUDFLARE_NO_PROMPT=1 npm run deploy` |
| Worker URL | `https://morning-trader-v3.nostalgia-ho.workers.dev` |
| Current Version ID | `ee15c5a2-d529-4d79-9e8d-963247612b44` |
| Deployment list | Wrangler shows 2026-06-16T01:29:01.610Z deployment at 100% traffic for version `ee15c5a2-d529-4d79-9e8d-963247612b44`. |
| Health smoke | `curl` from current environment timed out connecting to `workers.dev`; same environmental risk existed in 1.1.0. |
