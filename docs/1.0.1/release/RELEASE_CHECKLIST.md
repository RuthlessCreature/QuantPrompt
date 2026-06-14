# Release Checklist: 1.0.1

| Gate | Status | Evidence |
| --- | --- | --- |
| Spec exists | PASS | `docs/1.0.1/00_SPEC.md` |
| Build notes exist | PASS | `builder/DEV_NOTES.md`, `BUILD_RESULT.md`, `SELF_CHECK.md` |
| QA plan exists | PASS | `qa/QA_TEST_PLAN.md`, `qa/QA_TEST_CASES.md` |
| QA run exists | PASS | `qa/QA_TEST_RUN.md` |
| ISSUE_LIST exists | PASS | `qa/ISSUE_LIST.md` |
| Open Blocker | PASS | 0 |
| Open Major | PASS | 0 |
| QA retest exists | PASS | `qa/RETEST_REPORT.md` |
| Typecheck | PASS | `npm run typecheck` |
| Local browser QA | PASS | Expanded/collapsed screenshots and DOM measurements |
| Deploy | PASS | Cloudflare Version ID `b100be6a-4263-4933-b66b-e6919f2f531b` |
| Online smoke | PASS | `/health` HTTP 200; online Dashboard has new controls and no old row |

## Online Browser Smoke

```json
{
  "main": true,
  "panel": true,
  "width": 42,
  "oldRow": false,
  "overflow": false
}
```
