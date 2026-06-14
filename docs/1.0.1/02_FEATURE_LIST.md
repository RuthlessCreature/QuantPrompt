# 1.0.1 Feature List

| Module | Feature | Status | Verification |
| --- | --- | --- | --- |
| Header | Live clock placed before date switcher | Done | DOM and screenshot check |
| Header | Remove redundant `auto/Log/JSON` action row | Done | HTML text/class absence check |
| Dashboard | Collapsible side context panel | Done | Browser click check |
| Dashboard | Expanded and collapsed layouts fit 1366x768 | Done | Headless screenshot and DOM overflow check |
| Release | Cloudflare deploy and smoke test | Pending Release Judge | Wrangler deploy output and `/health` |

## Non-Functional Expectations

- Preserve existing tabs and page URLs.
- Preserve existing auto-refresh behavior.
- Preserve existing data and trading signal logic.
- Avoid adding external dependencies.
