# Issue List: 1.0.1

## Summary

| Severity | Open | Closed |
| --- | ---: | ---: |
| Blocker | 0 | 0 |
| Major | 0 | 0 |
| Minor | 0 | 1 |
| Risk | 0 | 1 |

## Open Issues

| ID | Severity | Status | Description | Resolution |
| --- | --- | --- | --- | --- |
| META-101 | Minor | Closed | Package manifest still reported `1.0.0` during release preparation. | Fixer updated `package.json` and `package-lock.json` to `1.0.1`; QA retest confirmed. |

## Closed Issues

None.

## Accepted Risks

| ID | Severity | Status | Description | Release Impact |
| --- | --- | --- | --- | --- |
| RISK-101 | Risk | Accepted | Temporary `playwright-core` was installed with `--no-save --package-lock=false` for local browser QA after direct Edge DevTools launch failed. | QA retest confirmed no `playwright` entry in package manifest or lock. |

## QA Gate

`ISSUE_LIST.md` exists. There are no open Blocker or Major issues.
