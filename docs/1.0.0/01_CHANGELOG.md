# Changelog 1.0.0

## Release Intent

Freeze the current Cloudflare Worker V3 morning-trader baseline as version 1.0.0.

## Functional Baseline

- Removed LLM generation from the worker flow. Overall review Markdown and `plan.yaml` are uploaded or pasted by the operator.
- Added Dashboard, Review, and Log top-level tabs.
- Added Review page with left-side upload/paste/clear tools and right-side Markdown reader.
- Added Markdown table rendering for the review reader.
- Added Dashboard plan/live/data secondary tabs.
- Added operator-selectable refresh cadence: 2s, 5s, 10s, 15s, 30s.
- Added client-side ticking clock in the header.
- Added status JSON endpoint for rule-engine output and data health.
- Added Tencent quote integration, Tencent daily bars, Sina minute bars, EastMoney live pools, and XGB fallback pools.
- Added live low-absorb opportunity scoring and separate observe-only live radar.
- Added board status column for plan stocks.
- Added ST/delisting filter for pool/radar candidates.
- Added color-coded actions, live stages, health, and risk signals.
- Added Log page with timeline and per-stock signal traces.

## Non-Functional Baseline

- Cloudflare Worker only; no Python runtime or local file path startup parameter.
- KV-backed storage for day plan/review/source.
- One-page desktop Dashboard target for 1366x768 with internal panel scrolling.

## Known Release Risks

- Market data providers are unofficial/public endpoints and may return empty, stale, rate-limited, or structurally changed data.
- Worker KV is eventually consistent and is not a transactional database.
- The system is decision support, not a profitability engine or execution engine.
