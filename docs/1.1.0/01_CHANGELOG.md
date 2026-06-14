# 1.1.0 Changelog

## Added

- Added prompt requirements for a short executable-only morning priority queue.
- Added prompt requirements for optional machine-checkable trade fields: setup type, entry zone, invalid price, and first reduce price.
- Added Worker V3 parsing support for the optional 1.1 trade fields.
- Added Worker V3 dashboard presentation for actionable trade fields and category grouping.

## Changed

- Tightened overseas and Asia-pacific market mapping so it remains a validation input, not a source of new plan stocks.
- Clarified that `stocks` may remain a broader 8-12 item universe while `priority_next_morning` is the actual first-scan list.
- Improved the dashboard scan order so executable candidates are separated from benchmark, observe, and forbidden context.

## Fixed

- Reduced operator confusion caused by benchmark and observe items appearing alongside executable candidates without a short action queue.
- Reduced prompt tendency to convert overseas/news catalysts into noisy YAML entries.
- Reduced the chance that missing price levels render as raw null/undefined values.

## Removed

- No product feature removed.
- Automatic trading and broker API work remain explicitly out of scope.

## Known Issues

- Generated YAML quality still depends on the external ChatGPT prompt execution.
- Optional price fields may remain empty when the source review lacks explicit price levels.
- Worker V3 still does not place trades and still relies on manual operator judgment.
