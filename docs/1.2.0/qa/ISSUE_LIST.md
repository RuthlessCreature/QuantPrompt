# QA Issue List

## Issue Status Summary

| Open Blocker | Open Major | Open Minor | Suggestions |
|---:|---:|---:|---:|
| 0 | 0 | 0 | 2 |

## Open Issues

No open Blocker, Major, or Minor issues.

## Suggestions

### ISSUE-SUG-001: Add Real Trading-Day Fixture

- Status: OPEN
- Severity: Suggestion
- Module: Test Data
- Related Test Case: TC-003, TC-010
- Environment: Local
- Account / Role: Maintainer
- Preconditions: A real 1.2 prompt output exists.
- Steps to Reproduce:
  1. Generate a real trading-day YAML with the updated prompt.
  2. Save it as a reusable sample.
  3. Add it to smoke or regression tests.
- Expected Result: Smoke covers both synthetic route fixture and real prompt output.
- Actual Result: Current fixture is synthetic.
- Evidence: `samples/setup_router_plan.yaml`.
- Impact: Low; synthetic test covers route behavior, but real prompt drift can differ.
- Suspected Cause: No real 1.2 trading-day output existed during implementation.
- Recommendation: Add a real sample after the first operational 1.2 day.
- Regression Test Needed: Yes

### ISSUE-SUG-002: Track Route Threshold Feedback

- Status: OPEN
- Severity: Suggestion
- Module: Rule Engine
- Related Test Case: TC-007, TC-008
- Environment: Local
- Account / Role: Trader/operator
- Preconditions: Several live trading days observed.
- Steps to Reproduce:
  1. Compare Worker route decisions with manual operator judgment.
  2. Record false positives and false negatives by setup type.
  3. Adjust thresholds in a future iteration.
- Expected Result: Thresholds evolve from conservative smoke heuristics to market-tested values.
- Actual Result: Thresholds are conservative first-pass heuristics.
- Evidence: QA run passed synthetic and local tests.
- Impact: Low for software safety, medium for trading usefulness.
- Suspected Cause: Route logic is new and lacks production feedback.
- Recommendation: Review after 3-5 trading days.
- Regression Test Needed: Yes

## Release Impact

The open suggestions do not block 1.2.0. No open Blocker, Major, or Minor issue exists.
