# QA Test Run

## 1. Run Metadata

| Item | Value |
|---|---|
| Version | 1.1.0 |
| Base Version | 1.0.1 |
| Date | 2026-06-14 |
| Executor | Codex QA Executor |
| Scope | Prompt contract, Worker V3 parser, Dashboard actionability UI, upload/intake error paths |
| Decision | QA_PASS_WITH_RISKS |

## 2. Commands and Evidence

| Command / Check | Result | Evidence |
|---|---|---|
| `npm run typecheck` | PASS | `tsc --noEmit` exited 0. |
| `npm run smoke` | PASS | `smoke PASS: old/new YAML parse and dashboard render`. |
| Static prompt/contract scan | PASS | Overseas mapping cap, executable-only priority queue, and optional trade fields are present in prompt and YAML contract. |
| Static no-auto-trading scan | PASS | Changed Worker V3 files do not add broker login, Oriental Fortune API, order placement, or automatic trading integration. |
| Local `/health` | PASS | `HTTP/1.1 200 OK`, body `ok`. |
| Empty-date intake | PASS | `/?date=2099-01-02` rendered upload prompt and did not call plan parsing. |
| Upload old YAML | PASS | `POST /api/plan` with `samples/sample_plan.yaml` returned `已保存 plan.yaml`. |
| Dashboard old YAML compatibility | PASS | Rendered table headers `设置`, `入场区`, `失效`, `减仓`; side cards `优先队列`, `交易分层`; priority list contained only `生益科技` while `宝鼎科技` stayed in benchmark layer. |
| Dirty YAML rejection | PASS | Malformed `plan_yaml=bad: [` returned `HTTP/1.1 500 Internal Server Error` and `default_action: NO_TRADE`. |
| Browser page verification | PASS | In-app browser opened local dashboard; one enhanced decision table, eight side cards, no horizontal overflow at 1280px viewport. |

## 3. Test Case Results

| Case | Result | Notes |
|---|---|---|
| TC-001 | PASS | Prompt caps overseas/Japan/Korea/Hong Kong mapping and forbids using it to create YAML stocks. |
| TC-002 | PASS | Prompt requires executable-only `priority_next_morning` queue. |
| TC-003 | PASS | Prompt and contract document optional trade fields and forbid invented price levels. |
| TC-004 | PASS | Old sample YAML parses in smoke test. |
| TC-005 | PASS | New 1.1 YAML fixture parses and renders in smoke test. |
| TC-006 | PASS | Typecheck passes. |
| TC-007 | PASS | Dashboard exposes setup, entry zone, invalid price, first reduce price, and fallback `-`. |
| TC-008 | PASS | Benchmark injected into summary priority input is filtered out of rendered executable priority. |
| TC-009 | PASS | Side panel shows executable, observe, benchmark, and forbidden grouping counts/names. |
| TC-010 | PASS | Dirty YAML is rejected and defaults to `NO_TRADE`. |
| TC-011 | PASS | Empty plan date renders intake page. |
| TC-012 | PARTIAL_PASS | Navigation shell is present; dashboard and review entry links render. Full click-through was not expanded because changed logic is parser/render scoped. |
| TC-013 | PASS | No automatic trading surface was introduced. |
| TC-014 | NOT_RUN | Cloudflare deploy smoke belongs to Release Judge after retest. |

## 4. Residual Risks

- Wrangler local dev initially prompted for optional Cloudflare skills installation; QA selected `no` and continued.
- `npm install` with lifecycle scripts previously hung in `sharp` postinstall. Reproducible verification uses `npm ci --ignore-scripts`, then `npm run typecheck` and `npm run smoke`.
- The Dashboard still depends on live quote providers for full real-market rendering. QA verified local render with current provider calls, but provider data quality remains an operational dependency.

## 5. Handoff

No Blocker or Major issue found. Release can proceed after QA retest and Cloudflare deploy smoke.
