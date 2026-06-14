# Release Checklist

## 1. Required Evidence

| Evidence | Exists | Status | Notes |
|---|---|---|---|
| SPEC | Yes | PASS | `docs/1.1.0/00_SPEC.md` defines prompt, YAML, Dashboard, and no-auto-trading scope. |
| CHANGELOG | Yes | PASS | `docs/1.1.0/01_CHANGELOG.md` documents added/changed/fixed items. |
| BUILD_RESULT | Yes | PASS | Typecheck and smoke passed in Dev Self-Check. |
| QA_TEST_RUN | Yes | PASS_WITH_RISKS | QA found no Blocker/Major/Minor issue. |
| ISSUE_LIST | Yes | PASS | 0 Blocker, 0 Major, 0 Minor; 2 suggestions. |
| FIX_REPORT | Yes | PASS | `NO_FIX_REQUIRED`; no code fix needed. |
| RETEST_REPORT | Yes | PASS | Typecheck, smoke, local health/upload/dashboard retest passed. |
| DEPLOYMENT_SOP | Yes | PASS | `docs/1.1.0/05_DEPLOYMENT_SOP.md` includes deploy, health, rollback, troubleshooting. |
| Cloudflare deploy | Yes | PASS | `morning-trader-v3` deployed; current version ID `7b846b89-fee3-4c95-bd7f-fde795ae8d71`. |
| Deployed `/health` | Yes | PARTIAL | Current network could not connect to `workers.dev`; Wrangler deployment list confirms 100% traffic on new version. |

## 2. Blocking Checks

| Check | Result | Notes |
|---|---|---|
| Open Blocker = 0 | PASS | Issue list has no open Blocker. |
| Unaccepted Major = 0 | PASS | Issue list has no open Major. |
| Core tests not skipped | PASS | Prompt/schema/parser/render/upload local gates passed. |
| Rollback plan exists | PASS | Deployment SOP includes Worker rollback and prompt/YAML rollback. |
| Deployment SOP exists | PASS | Present at `docs/1.1.0/05_DEPLOYMENT_SOP.md`. |
| Database migration risk | PASS | No database migration; KV schema remains backward compatible. |
| Permission / data deletion risk | PASS | No new destructive operation, broker API, or auto-trading surface. |

## 3. Deployment Evidence

| Item | Result |
|---|---|
| Deploy command | `CLOUDFLARE_NO_PROMPT=1 npm run deploy` |
| Worker URL | `https://morning-trader-v3.nostalgia-ho.workers.dev` |
| Current Version ID | `7b846b89-fee3-4c95-bd7f-fde795ae8d71` |
| Deployment list | Wrangler shows 2026-06-14T15:46:01.248Z deployment at 100% traffic for version `7b846b89-fee3-4c95-bd7f-fde795ae8d71`. |
| Health smoke | `curl` from current environment timed out connecting to `workers.dev`; `www.cloudflare.com` was reachable, and DNS for `workers.dev` appeared polluted/incorrect from this network. |
