# Dev Self-Check

## 1. Environment

| Item | Value |
|---|---|
| OS | Darwin 24.6.0 arm64 |
| Runtime | Node v24.15.0 |
| Package Manager | npm 11.12.1 |
| Database | Cloudflare KV, not used in local self-check |
| Test Env | Local Worker V3 package directory |

## 2. Commands Run

| Command | Result | Evidence / Notes |
|---|---|---|
| `npm ci --ignore-scripts` | PASS | Added 41 packages and audited 42 packages in 6s. npm reported 4 high vulnerabilities in the full dev dependency tree. |
| `npm run typecheck` | PASS | `tsc --noEmit` exited 0. |
| `npm run smoke` | PASS | Output: `smoke PASS: setup router, old YAML, category safety, and dashboard render`. |
| `npm test` | PASS | Runs `npm run typecheck && npm run smoke`; passed after reinstall. |
| `npm audit --omit=dev --audit-level=high` | PASS | Output: `found 0 vulnerabilities`; high vulnerabilities are not in production dependencies. |
| `rg -n "TODO\|FIXME\|debugger" src scripts samples package.json` | PASS | No matches. |
| `rg -n "自动交易\|下单\|券商\|broker\|placeOrder\|sendOrder\|order_id\|account_id\|资金账号\|交易密码" src scripts samples package.json` | PASS | No matches. |
| `npm run lint` | NOT RUN | No lint script exists in `package.json`. |
| `npm run build` | NOT RUN | No build script exists; Worker deploy uses Wrangler and typecheck/smoke are local gates. |

## 3. Developer Smoke Tests

| Area | Check | Result | Notes |
|---|---|---|---|
| Old YAML compatibility | Parse `morning_trader_mvp/samples/sample_plan.yaml` | PASS | Old executable stock defaults to `low_absorb`; optional fields remain null. |
| Setup type parsing | Parse `samples/setup_router_plan.yaml` | PASS | Known types parse; made-up setup normalizes to `unknown`. |
| 9:25 safety | Run setup-router fixture through `runRuleEngine(..., "925")` | PASS | No BUY action emitted. |
| Weak-to-strong route | Run `weak_to_strong` fixture at 9:35 | PASS | Routes to `BUY_SMALL` without requiring low-absorb pullback. |
| Trend-pullback route | Run `trend_pullback` fixture at 9:35 | PASS | Uses entry zone and emits `ENTER_ZONE`. |
| Category safety | Include benchmark in priority input | PASS | Benchmark does not produce BUY and does not leak into rendered priority queue. |
| Dashboard render | Render full dashboard HTML | PASS | HTML contains route/stage/blocker/manual labels and 1.1 price fields. |

## 4. Known Failures

- Full dev dependency audit still reports high vulnerabilities because dev tooling dependencies are included. Production dependency audit with `--omit=dev` reports zero high vulnerabilities.

## 5. Not Run Items

- `npm run lint`: no script exists.
- `npm run build`: no script exists.
- Local Worker browser/E2E verification is left to QA Executor.
- Cloudflare deploy is left to Release Judge.

## 6. Handoff to QA

READY_FOR_QA
