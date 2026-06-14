# Issue List 1.0.0

## Summary

- Open issues after QA Retest: 0
- Blockers: 0
- Non-blocking risks: 1

## Issues

| Issue ID | Severity | Status | Source Test | Requirement | Title | Evidence | Expected |
| --- | --- | --- | --- | --- | --- | --- | --- |
| ISSUE-001 | Blocker | Closed | QA-019 / QA-Retest-001 | REQ-003 | Review Markdown reader does not render blockquotes. | Original QA uploaded Markdown containing `> quote`; `/review` rendered table/list/code but did not contain `<blockquote>`. Retest after Fixer confirmed `<blockquote>`, `<table>`, `<ul>`, `<code>`, and `<pre>`. | Markdown blockquotes render as semantic `<blockquote>` HTML. |

## Non-Blocking Risks

| Risk ID | Severity | Status | Description |
| --- | --- | --- | --- |
| RISK-001 | Medium | Open | Public market data providers can return empty/stale/internal-error responses. The UI exposes health/fallback details, but provider volatility remains a release risk. |

## Gate Decision

RC is no longer blocked by ISSUE-001. RISK-001 remains an accepted provider-volatility risk for Release Judge review.
