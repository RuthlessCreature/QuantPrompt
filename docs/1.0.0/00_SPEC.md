# Morning Trader Worker V3 1.0.0 Specification

## 0. Metadata

- Target version: 1.0.0
- Baseline version: no existing `docs/1.0.0` baseline was present; this round freezes the current `morning_trader_mvp/worker_v3` implementation as the initial 1.0.0 baseline.
- Product surface: Cloudflare Worker dashboard, review reader, plan intake, status JSON, log timeline.
- Runtime scope: `morning_trader_mvp/worker_v3`.
- Trading style: A-share low-absorb, divergence entry, confirmation then small position test; no chasing high, no rear-row news stimulus chasing.

## 1. In Scope

The 1.0.0 baseline must provide a one-page morning trading dashboard that reads a manually prepared overall review Markdown and `plan.yaml`, enriches planned stocks with live market data, and shows rule-based decisions, live low-absorb opportunities, market emotion data, board status, and signal transition logs.

The worker must run without Python, local filesystem plan paths, `requests`, `http.server`, DeepSeek, codexzh, or any LLM generation. All plan/review inputs are operator uploaded or pasted into the web UI and stored in Cloudflare KV.

## 2. Out of Scope

- Automated generation of overall review or YAML from an LLM.
- Any trading order placement, broker integration, account balance, or automatic execution.
- Stable profitability guarantees. Signals are decision support only and require human confirmation.
- Full historical database, offline backtest database, or worker-side durable market history beyond current fetch/cache behavior.
- Multi-user auth/RBAC. The 1.0.0 deployment assumes a single trusted operator controls the Worker endpoint and Cloudflare account.
- Replacing external market data providers when they are unavailable, rate limited, stale, or structurally changed.

## 3. Requirements

| ID | Requirement | Input | Preconditions | Output and Postcondition | Acceptance Criteria |
| --- | --- | --- | --- | --- | --- |
| REQ-001 | Date selection defaults to the current Asia/Shanghai calendar date. | `GET /`, `/review`, `/log`, or API query with optional `date`. | Worker is running. | UI and API use normalized `YYYY-MM-DD`; missing date does not jump to the next trading day. | Opening `/` without a date on 2026-06-08 displays 2026-06-08. Invalid or missing dates normalize safely. |
| REQ-002 | Missing plan shows intake instead of generated content. | `GET /?date=YYYY-MM-DD` where KV has no plan. | KV binding exists. | Dashboard renders upload prompt; no LLM call is attempted. | Page contains the missing-plan prompt and link to `/review`; status JSON for the same date reports plan absence as an error. |
| REQ-003 | Review Markdown can be uploaded or pasted. | `POST /api/review` with `date`, optional file, optional text. | Submitted Markdown is non-empty. | Markdown is stored at `plans:{date}:overall`; `/review` renders it; `/overall.md` returns raw Markdown. | Headings, lists, blockquotes, code, and Markdown tables render as HTML; raw endpoint returns `text/markdown`. |
| REQ-004 | Plan YAML can be uploaded or pasted and is validated before save. | `POST /api/plan` with `date`, optional YAML file, optional text, optional `return_to`. | YAML contains a valid plan shape with date, stocks, sectors, actions, categories. | YAML is stored at `plans:{date}:yaml`; source snapshot is stored; redirect/result returns to Dashboard or Review. | Valid sample saves; empty or malformed YAML returns an error; invalid actions/categories cannot silently produce executable buys. |
| REQ-005 | Clearing a day removes review, plan, and source snapshot. | `POST /api/clear-day` with `date`. | KV binding exists. | `plans:{date}:yaml`, `plans:{date}:overall`, and `plans:{date}:source` are removed. | After clearing, `/` returns missing-plan prompt and `/overall.md` returns 404 for that date. |
| REQ-006 | Dashboard stays within one 1366x768 viewport on desktop without body scrolling. | `GET /?date=...&tab=plan|live|data`. | A plan exists. | Dashboard uses internal panels/tabs for overflow and fixed shell height. | At 1366x768 the body/document height does not exceed viewport height; overflowing tables scroll inside their panel. |
| REQ-007 | Dashboard provides three secondary tabs: plan execution, live radar, and emotion data. | `tab=plan`, `tab=live`, `tab=data`. | A plan exists. | Each tab renders its own panel while preserving date and refresh query. | Tab switches keep the same date and refresh interval; no data panel overlaps side signals. |
| REQ-008 | Refresh cadence is operator-selectable. | `refresh=2|5|10|15|30`. | A dashboard/log page is open. | Auto refresh interval is applied by meta refresh and links/forms preserve it. | Default refresh is 5s; unsupported values fall back to 5s; selected option is visibly selected. |
| REQ-009 | Dashboard top clock updates client-side. | Loaded dashboard/review/log page. | Browser JavaScript enabled. | `[data-live-clock]` text ticks without full page reload. | Clock changes at least once within 2 seconds on a static page. |
| REQ-010 | Status API combines plan, quotes, live pools, daily bars, and minute bars. | `GET /api/status?date=YYYY-MM-DD&phase=925|935|intraday`. | A plan exists. | JSON includes selected date, phase, provider, decisions, live snapshot, health, and elapsed time. | JSON is valid, no HTML, and includes `provider=tencent+eastmoney+sina+xgb-fallback`. |
| REQ-011 | Tencent quotes are matched by code/name/alias and name mismatches are warned. | Plan stocks and optional KV alias config. | External Tencent quote endpoint responds. | Each decision has quote fields where available; mismatches produce warnings, not silent buy. | Unknown/missing quote returns `NO_TRADE` with quote warning. |
| REQ-012 | EastMoney live pools are the primary real-time emotion source. | Target date. | EastMoney pool APIs respond with current-day data. | Live pool contains limit-up, broken-board, limit-down counts, emotion score, risk level, hot plates, and board labels. | Non-empty current-day pool is marked OK and shown as the live source. |
| REQ-013 | XGB is fallback/observation data, not a same-status live buy source when stale. | Target date with EastMoney empty and XGB prior-day pool available. | XGB endpoint responds for recent dates. | Fallback pool is shown with fallback date and health warning. | Pool date different from selected date is visibly marked and cannot pretend to be current live data. |
| REQ-014 | ST, `*ST`, and delisting names are filtered from live pool/radar candidates. | Pool rows from EastMoney/XGB. | Provider rows include normal and blocked names. | Blocked names are not shown as live opportunities. | Names containing ST-like or delisting markers do not appear in radar cards or pool tables. |
| REQ-015 | Board status is shown for plan stocks. | Plan stocks plus current/fallback pool and Tencent daily bars. | Data providers respond partially or fully. | Plan table has a board-status column with current pool status, fallback status, or historical daily status. | Current pool hit shows `涨停/炸板/跌停`; fallback shows `前涨/前炸/前跌`; history shows `昨首板/昨2连板/近5日3板`; unknown shows `-`. |
| REQ-016 | Low-absorb buy decisions only apply to executable plan stocks. | Plan stock with category. | A plan exists and quote/live data is available. | `benchmark` and `observe` stay `WAIT`; `forbidden` and unknown categories stay `NO_TRADE`. | Live radar stocks outside plan never return `BUY_SMALL` or `BUY_CONFIRM`. |
| REQ-017 | Global, sector, weak, sell, and reduce risk checks gate buys before low-absorb checks. | Plan conditions and live quotes. | Rule engine runs. | Higher-priority risk decisions return `NO_TRADE`, `SELL`, or `REDUCE` before buy. | Trace order shows quote/category/global/sector/weak/nuke/high-open/sell/reduce before buy gate. |
| REQ-018 | 925 phase is observe-only. | `phase=925`. | An executable plan stock otherwise qualifies. | Decision remains `WAIT` with 0 position. | No `BUY_SMALL` or `BUY_CONFIRM` appears in 925 output. |
| REQ-019 | 935 phase only allows small test positions. | `phase=935`. | Executable stock passes all risk and low-absorb gates. | Buy action is capped at `BUY_SMALL`, max 5% or stock max. | `BUY_CONFIRM` is downgraded to `BUY_SMALL`; position cannot exceed 5%. |
| REQ-020 | Intraday phase allows low-absorb buys only after live support/VWAP gate. | `phase=intraday`. | Stock is executable, sector confirmed, no risk gate, pool is warm/hot/neutral and live source healthy. | `BUY_SMALL` up to 10%, or `BUY_CONFIRM` up to 15% when rich confirmation exists. | Buy requires daily support data, minute VWAP data, near support, above VWAP, no chasing risk, pullback from high, valid pct band, no current pool broken/limit-up/limit-down hit, and plan or live fallback confirmation. |
| REQ-021 | Live radar is separated from plan execution. | Dashboard `tab=live`. | Pool data exists. | Radar shows external broken-board/related opportunities as observe-only stages. | Radar cards may show `WAIT_LOW`, `ENTER_ZONE`, `CONFIRM`, `BUY_TEST`, `NO_TOUCH`; they do not change plan decisions. |
| REQ-022 | Signal tags and actions are color-coded. | Rendered Dashboard/Log. | CSS is loaded. | Buy/sell/reduce/wait/live stages use distinct visual colors. | `ENTER_ZONE`, `BUY_TEST`, `WAIT_LOW`, and `NO_TOUCH` are distinguishable without reading every word. |
| REQ-023 | Right-side signal panel is readable and non-overlapping. | Dashboard at desktop and narrow width. | A plan exists with health, risks, manual checks, modes. | Data health, hot plates, global no-buy, manual checks, and mode rules are separate blocks. | Long text wraps inside blocks; side panel scrolls internally; no text overlaps neighboring UI. |
| REQ-024 | Log page shows signal transition history as a timeline. | `GET /log?date=...&phase=...&refresh=...`. | Browser localStorage available and status API responds. | Page polls status, stores snapshots, renders timeline and per-stock trace steps. | Timeline updates over multiple polls; trace steps show pass/wait/block/manual statuses with colors. |
| REQ-025 | API and UI expose data health. | Any status/dashboard request. | At least one data provider returns or fails. | Health entries show provider name, OK/bad status, age, and details. | Partial provider failure is visible; missing optional data does not crash the whole page unless plan is missing. |

## 4. Edge Cases

- Empty review Markdown must be rejected.
- Empty plan YAML must be rejected.
- Bad YAML must return a visible error page and must not be described as a successful save.
- Missing quote disables buy for that stock.
- Quote name mismatch must produce a warning.
- Current-day EastMoney empty plus prior-day XGB fallback must be marked as stale/fallback.
- A stock in broken-board, limit-up, or limit-down pool must not pass the live buy gate.
- ST, `*ST`, delisting, and退市 names from pool providers must be filtered out.
- Provider errors, stale pool dates, and empty data must remain visible in data health.
- Long signal text must wrap without overlapping the dashboard at 1366x768.
- Duplicate upload for the same date is last-write-wins.
- Concurrent uploads for different dates must not cross-contaminate KV keys.

## 5. Permissions and State

1.0.0 has no app-level login or RBAC. The operational permission boundary is the Cloudflare account and Worker URL exposure. The single trusted operator can upload, overwrite, and clear plan/review data for any selected date.

Persistent state is limited to Cloudflare KV:

- `plans:{date}:yaml`
- `plans:{date}:overall`
- `plans:{date}:source`
- `config:symbol_aliases`

## 6. Release Acceptance

The release may enter RC only when:

- All required docs under `docs/1.0.0` exist.
- `qa/ISSUE_LIST.md` exists.
- No QA test is recorded as `SKIPPED` or `NOT RUN`.
- No open blocker remains.
- TypeScript typecheck passes.
- Local smoke tests cover Dashboard, Review, API, upload, clear, board status, log, and data-health paths.
- Any unresolved provider volatility is documented as release risk, not hidden as a pass.
