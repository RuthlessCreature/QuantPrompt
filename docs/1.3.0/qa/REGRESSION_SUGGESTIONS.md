# Regression Suggestions

## Regression Tests to Add

| Issue ID | Regression Test | Type | Priority |
|---|---|---|---|
| ISSUE-130 | Add a deterministic test for `autoPhase()` using injected UTC timestamps that map to Asia/Shanghai 09:25, 09:35, and intraday windows. | Unit/Smoke | P0 |
| ISSUE-130 | Browser/API regression: start Worker without `TZ`, open Dashboard/Log during a controlled Shanghai-time test window or inspect exported phase helper behavior. | E2E | P1 |
| ISSUE-131 | Optional provider-mocked local E2E fixture that uses deterministic quotes instead of real Tencent names. | Integration | P2 |

## Notes

- Keep `npm test` as the mandatory release gate for parser/engine/render behavior.
- Keep static no-auto-trading scan in every release because the product boundary is intentionally manual decision support.
