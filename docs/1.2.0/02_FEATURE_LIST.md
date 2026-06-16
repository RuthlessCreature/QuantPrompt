# 1.2.0 Feature List

| Module | Feature | Status | Verification |
|---|---|---|---|
| Prompt | Document `setup_type` enum | Planned | Static scan |
| YAML Contract | Document supported setup types and fallback | Planned | Static scan |
| Worker Types | Add setup route/stage explanation fields | Planned | Typecheck |
| Worker Engine | Shared gates before setup router | Planned | Smoke tests |
| Worker Engine | Low-absorb backward-compatible fallback | Planned | Old YAML smoke |
| Worker Engine | Weak-to-strong route | Planned | Synthetic smoke |
| Worker Engine | Trend-pullback route | Planned | Synthetic smoke |
| Worker Engine | Front-switch/reboard/momentum conservative routes | Planned | Synthetic smoke |
| Dashboard | Show route/stage/blocker/manual-check explanation | Planned | Render smoke |
| Tests | Add `npm test` gate | Planned | Command execution |
| QA | No automatic trading scan | Planned | Static scan |

## Non-Functional Expectations

- Preserve existing Cloudflare Worker routes.
- Preserve current upload/paste workflow.
- Preserve manual decision-making.
- Preserve old YAML parsing.
- Keep routing transparent through trace labels and reasons.
