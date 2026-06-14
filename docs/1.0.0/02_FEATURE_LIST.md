# Feature List 1.0.0

## Core Pages

- `Dashboard`: plan execution, live radar, emotion data.
- `Review`: upload/paste overall review Markdown, upload/paste plan YAML, clear day, read rendered Markdown.
- `Log`: timeline of status snapshots and signal trace transitions.

## APIs

- `GET /health`: liveness check.
- `GET /`: Dashboard or missing-plan intake.
- `GET /review`: Review reader and upload tools.
- `GET /log`: Signal timeline page.
- `GET /overall.md?date=YYYY-MM-DD`: raw saved review Markdown.
- `GET /api/status?date=YYYY-MM-DD&phase=925|935|intraday`: JSON decision snapshot.
- `POST /api/plan`: save validated YAML plan.
- `POST /api/review`: save review Markdown.
- `POST /api/clear-day`: clear plan/review/source for one date.

## Data Sources

- Tencent quote: planned stock real-time quote.
- Tencent daily bars: recent daily support and board-history helper.
- Sina minute bars: intraday VWAP helper.
- EastMoney live pools: current limit-up, broken-board, limit-down pools.
- XGB fallback pools: recent pool fallback and observation only when current live data is empty.

## Decision Support

- Category gates: executable, observe, benchmark, forbidden.
- Phase gates: 925 observe-only, 935 small test, intraday low-absorb.
- Risk gates: global no-buy, sector failed, weak conditions, nuke, high-open-low-go, sell/reduce priority.
- Low-absorb gates: near support, above VWAP, no chase, pullback from high, pct band, healthy live pool, no current board-pool risk hit.
- Output actions: `BUY_SMALL`, `BUY_CONFIRM`, `HOLD`, `REDUCE`, `SELL`, `WAIT`, `NO_TRADE`.

## UI Features

- 1366x768 desktop one-page Dashboard target.
- Internal scrolling for tables and side panels.
- Red/green/yellow/blue action and health colors.
- Color-coded live stages: `WAIT_LOW`, `ENTER_ZONE`, `CONFIRM`, `BUY_TEST`, `NO_TOUCH`.
- Plan board status: current pool, fallback pool, and historical board labels.
- Data health panel with provider status and details.

## Storage

- KV plan key: `plans:{date}:yaml`.
- KV review key: `plans:{date}:overall`.
- KV source key: `plans:{date}:source`.
- Optional alias key: `config:symbol_aliases`.
