# 1.3.0 Changelog

## Added

- Added observe promotion scope and requirements.
- Added optional `promotion_conditions` for observe stocks.
- Added Dashboard "可晋级观察" requirements.
- Added smoke coverage requirement for promoted observe and blocked observe.

## Changed

- Observe stocks can now be surfaced as promotion candidates for manual review.
- Worker decisions may include promotion status and reason as additive fields.

## Fixed

- Reduces operator guesswork around which observe stocks are close to becoming actionable.
- Reduces ambiguity between passive observe and promotion-ready observe.

## Removed

- No feature removed.
- No route removed.
- No category removed.

## Known Issues

- Promotion thresholds require real trading-day feedback.
- Promotion candidates are not buy signals.
- Deployed `workers.dev` health may still require out-of-band confirmation from a reachable network.
