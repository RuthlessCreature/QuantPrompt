# 1.3.0 Feature List

| Module | Feature | Status | Verification |
|---|---|---|---|
| Prompt | Document observe `promotion_conditions` | Planned | Static scan |
| YAML Contract | Document promotion field and safety | Planned | Static scan |
| Worker Parser | Parse promotion conditions with old-YAML fallback | Planned | Smoke |
| Worker Engine | Evaluate observe promotion without BUY | Planned | Smoke |
| Worker Engine | Block promotion on global/sector/quote risk | Planned | Smoke |
| Worker UI | Add "可晋级观察" side panel | Planned | Render/browser check |
| Worker UI | Show promotion stage/reason in observe rows | Planned | Render/browser check |
| Tests | Add 1.3 observe-promotion fixture | Planned | `npm test` |
| Release | Deploy and record evidence | Planned | Wrangler output |

## Non-Functional Expectations

- Preserve manual workflow.
- Preserve category safety.
- Preserve old YAML compatibility.
- Preserve 1.2 setup-router behavior for executable stocks.
- Add no automatic trading capability.
