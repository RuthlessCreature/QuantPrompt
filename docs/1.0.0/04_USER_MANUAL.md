# User Manual 1.0.0

## What This Tool Does

Morning Trader Worker V3 is a Cloudflare Worker dashboard for reading a prepared A-share overall review and a prepared `plan.yaml`, then checking the plan against live quotes, market emotion pools, and rule-based low-absorb gates.

It does not generate the review or YAML. It does not trade for you.

## Start

Open the Worker URL or local dev URL. The page defaults to today's Asia/Shanghai date. Use the date box if you need to inspect a different trading day.

## Upload Review and Plan

1. Open `全景复盘`.
2. Upload or paste the overall review Markdown.
3. Upload or paste `plan.yaml`.
4. Return to `Dashboard`.

If no plan exists for the selected date, the Dashboard shows an upload prompt instead of fake/generated decisions.

## Dashboard Tabs

- `Plan 执行`: planned stocks and rule-engine actions.
- `Live 雷达`: live external opportunities. These are observe-only and do not become direct buys.
- `情绪数据`: live/fallback pool detail, hot plates, and data-health diagnostics.

## Phase Meaning

- `925`: auction observation only. The tool must not output direct buys.
- `935`: early-session small test. A qualified executable stock can only get a small test position capped at 5%.
- `intraday`: normal intraday low-absorb mode. Qualified buys still need support, VWAP, non-chasing, pool health, sector confirmation, and risk gates.

## Reading Actions

- `BUY_SMALL`: small test buy candidate, still requires human confirmation.
- `BUY_CONFIRM`: stronger intraday confirmation candidate, still capped and still requires human confirmation.
- `WAIT`: no direct trade yet.
- `NO_TRADE`: rule-gated no trade.
- `SELL` / `REDUCE`: risk or exit conditions have priority over buy logic.
- `HOLD`: hold/observe state.

## Reading Board Status

- `涨停`, `炸板`, `跌停`: current pool status.
- `前涨`, `前炸`, `前跌`: fallback pool status from a previous date.
- `昨首板`, `昨2连板`, `近5日3板`: derived from Tencent daily bars when pool status is not available.
- `-`: unknown or no detected board status.

## Data Health

Use the right panel and Data tab to check provider health before trusting signals. If EastMoney is empty and XGB fallback is using a prior date, treat the live emotion signal as weaker.

## Clear a Day

On the Review page, use clear-day to remove the selected date's review, plan, and source snapshot. After clearing, Dashboard returns to the missing-plan prompt.

## Important Risk Note

This tool helps structure observation and discipline. It cannot verify all market facts, cannot guarantee stable profitability, and cannot replace your manual judgment.
