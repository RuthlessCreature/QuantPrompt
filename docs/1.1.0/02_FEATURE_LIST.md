# 1.1.0 Feature List

| Module | Feature | Status | Verification |
| --- | --- | --- | --- |
| Prompt | Overseas mapping capped and kept non-tradable | Planned | Text inspection |
| Prompt | Executable-only `priority_next_morning` queue | Planned | Text inspection and sample YAML parse |
| Prompt | Optional machine-checkable trade fields | Planned | Text inspection and sample YAML parse |
| Worker V3 Parser | Backward-compatible optional field parsing | Planned | Node test / typecheck |
| Worker V3 UI | Trade setup and price-level columns | Planned | HTML render inspection |
| Worker V3 UI | Priority queue and category grouping | Planned | HTML render inspection |
| Release | Git push and Cloudflare deploy | Planned | Git output, Wrangler output, `/health` |

## Non-Functional Expectations

- Preserve the manual ChatGPT-to-YAML-to-Worker workflow.
- Preserve existing Worker V3 endpoints and KV keys.
- Preserve category gates: `benchmark`, `observe`, and `forbidden` do not become buy candidates.
- Keep old YAML plans usable.
- Avoid new runtime dependencies unless already present in Worker V3.
