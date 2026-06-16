# 1.2.0 Changelog

## Added

- Added Worker setup-router scope for `low_absorb`, `weak_to_strong`, `trend_pullback`, `front_switch_board`, `reboard`, and `momentum_confirm`.
- Added setup-specific decision trace requirements.
- Added dashboard setup explanation requirements: route, stage, first blocker, and next manual check.
- Added reusable smoke-fixture and `npm test` requirements.

## Changed

- `setup_type` moves from loose optional text toward a documented enum.
- Worker decision logic should evaluate executable candidates by setup type after shared category/global/sector gates.
- Dashboard should explain why the current setup is actionable, blocked, or waiting.

## Fixed

- Reduces false negatives caused by judging all executable stocks through a low-absorb-only gate.
- Reduces operator uncertainty when a stock is WAIT or NO_TRADE by surfacing the first blocker.
- Reduces future prompt drift by documenting supported setup types.

## Removed

- No feature removed.
- No endpoint removed.
- No category removed.

## Known Issues

- The route thresholds are conservative heuristics and need real-market feedback.
- Live provider availability still affects real-time decisions.
- Automatic trading remains out of scope.
