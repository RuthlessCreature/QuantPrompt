# QA Test Cases: 1.0.1

| ID | Requirement | Type | Steps | Expected |
| --- | --- | --- | --- | --- |
| QA-101 | FR-101 | DOM | Open Dashboard for `2026-06-01`; inspect `.date-control-row`. | Clock exists and is before `.date-form`. |
| QA-102 | FR-102 | DOM | Inspect Dashboard HTML. | No `.phase-pill`, no `class="links"`, no header `JSON`, no header `auto <b>`. |
| QA-103 | FR-102 | DOM | Inspect Log HTML. | No `.phase-pill`, no `class="links"`, no header `JSON`, no header `auto <b>`. |
| QA-104 | FR-103 | Browser interaction | Click `[data-side-toggle]` on Dashboard. | Main grid has `side-collapsed`, panel has `collapsed`, panel width near 42px. |
| QA-105 | FR-103 | Browser interaction | Click `[data-side-toggle]` again. | Main grid and panel collapsed classes are removed; panel width returns near 310px. |
| QA-106 | FR-103 | Layout | Measure body overflow at 1366x768 before and after collapse. | `bodyOverflowY` is `false` in both states. |
| QA-107 | FR-104 | Build | Run `npm run typecheck`. | Exit code 0. |
| QA-108 | FR-104 | Runtime | Call `/health`. | HTTP 200. |
| QA-109 | Regression | Navigation | Check main tab bar remains present. | `Dashboard`, `全景复盘`, and `Log` tabs remain reachable. |
