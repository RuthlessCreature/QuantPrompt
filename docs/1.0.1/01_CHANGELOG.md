# 1.0.1 Changelog

## Added

- Added a Dashboard side context collapse/expand control.
- Added local browser persistence for the Dashboard side panel collapsed state.

## Changed

- Moved the live clock into the same row as the date switch controls.
- Simplified Dashboard and Log headers by removing the redundant `auto`, `Log`, and `JSON` header action row.
- Let the Dashboard main table reclaim space when the side context panel is collapsed.

## Fixed

- Reduced top-right header clutter that consumed vertical space on 1366x768 screens.
- Reduced the chance that the right context panel dominates the one-screen dashboard view.

## Removed

- Removed the Dashboard/Log header `phase-pill` display.
- Removed the Dashboard header `Log` and `JSON` quick links.
- Removed the Log header `JSON` quick link.

## Known Issues

- JSON remains available at `/api/status`, but there is no longer a header shortcut.
- Provider health may still show BAD when upstream data is missing; this release does not change provider behavior.
