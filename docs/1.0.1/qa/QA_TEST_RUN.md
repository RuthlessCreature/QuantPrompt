# QA Test Run: 1.0.1

Run date: 2026-06-09

## Environment

- Worker root: `E:\GitHub\QuantPrompt\morning_trader_mvp\worker_v3`
- Local Worker: `http://127.0.0.1:8788`
- Browser: Microsoft Edge via `playwright-core`
- Viewport: `1366x768`
- Sample date: `2026-06-01`

## Results

| ID | Result | Evidence |
| --- | --- | --- |
| QA-101 | PASS | Browser DOM: `clockBeforeForm: true`. |
| QA-102 | PASS | Dashboard HTML: `date-control-row=True`, `data-side-toggle=True`, `phase-pill=False`, `class="links"=False`, `>JSON<=False`, `auto <b>=False`. |
| QA-103 | PASS | Log HTML: `date-control-row=True`, `phase-pill=False`, `class="links"=False`, `>JSON<=False`, `auto <b>=False`. |
| QA-104 | PASS | Browser after click: `mainCollapsed=true`, `panelCollapsed=true`, `panelWidth=42`, `contentDisplay=none`. |
| QA-105 | PASS | Browser after second click: `mainCollapsed=false`, `panelCollapsed=false`, `panelWidth=310`, `contentDisplay=flex`. |
| QA-106 | PASS | Browser: `overflow=false` before and after collapse. |
| QA-107 | PASS | `npm run typecheck` exited 0. |
| QA-108 | PASS | `/health` returned HTTP 200 with `ok`. |
| QA-109 | PASS | Dashboard/Log tab text remains present in rendered pages. |

## Browser Measurement Detail

```json
{
  "before": {
    "clockBeforeForm": true,
    "panelWidth": 310,
    "columns": "1034px 310px",
    "overflow": false,
    "contentDisplay": "flex"
  },
  "collapsed": {
    "mainCollapsed": true,
    "panelCollapsed": true,
    "panelWidth": 42,
    "columns": "1302px 42px",
    "overflow": false,
    "contentDisplay": "none",
    "ariaExpanded": "false"
  },
  "restored": {
    "mainCollapsed": false,
    "panelCollapsed": false,
    "panelWidth": 310,
    "contentDisplay": "flex",
    "ariaExpanded": "true"
  }
}
```

## Screenshot Evidence

- `docs/1.0.1/qa/dashboard-expanded.png`
- `docs/1.0.1/qa/dashboard-collapsed.png`

## QA Conclusion

QA_RUN_READY. No open Blocker or Major issues.
