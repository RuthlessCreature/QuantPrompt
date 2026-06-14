# QA Retest Report: 1.0.1

Retest date: 2026-06-09

## Retest Scope

Retest after Fixer no-op and dependency-risk verification.

## Results

| Check | Result | Evidence |
| --- | --- | --- |
| Typecheck | PASS | `npm run typecheck` exited 0. |
| Version metadata | PASS | `package.json`, lock top-level, and lock root package all show `1.0.1`; no `playwright` manifest entry found. |
| Dashboard removed row | PASS | `PhasePill=False`, `LinksClass=False`, `HeaderJson=False`, `AutoBold=False`. |
| Dashboard new controls | PASS | `DateControlRow=True`, `SideToggle=True`. |
| Browser collapse | PASS | `main=true`, `panel=true`, `width=42`, `overflow=false`. |

## Issue Status

- Open Blocker: 0
- Open Major: 0
- Open Minor: 0
- Closed Minor: 1 (`META-101`)

## QA Retest Conclusion

QA_RETEST_READY. Release Judge may proceed.
