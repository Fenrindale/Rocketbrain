# DataGrip Query Plan: source round

Reference contracts: [Query execution plan](https://www.jetbrains.com/help/datagrip/query-execution-plan.html), [Database Output](https://www.jetbrains.com/help/datagrip/database-output-tool-window.html), [DataGrip 2026.1 Explain Plan changes](https://www.jetbrains.com/datagrip/whatsnew/2026-1/). These are public behavioral descriptions; no JetBrains source was used.

| Flow | Reference | Rocketbrain source after this round |
| --- | --- | --- |
| SQL editor entry | Explain Plan dropdown defaults to Explain Plan and Explain Analyse; Raw actions can be added through menu customization. | `rocketbrain.sql.explainMenu` groups the existing `rocketbrain.sql.explainVisual` and `rocketbrain.sql.measurePlan` commands in the SQL editor title, context menu and Query menu. The installed toolbar placement remains unverified. |
| Database Output | Query Plan sits beside Output and Result, following the chosen session client. | Existing Database Output client selector and Query Plan tab are retained. |
| Operations Tree | Operator tree and selected-row details on the right. | Each decoded operator can be selected; its reported costs, rows, timing, tags and expressions appear in a right details pane. |
| Raw | Left-toolbar Raw opens a Raw inner tab; Show Tree returns to Operations Tree. | Raw and Operations Tree remain separate inner tabs. Bottom tabs appear when a second view opens. Copy Original Query Plan keeps the untouched server text. |
| Diagram | Show Diagram or Ctrl+Alt+Shift+U opens a separate editor tab. | Show Diagram opens a script-free, escaped SVG operator graph in a separate webview editor. The shortcut works when the Query Plan webview has focus. |
| Flame Graph | Left-toolbar Flame Graph offers Total Cost and Startup Cost inner tabs. | Both tabs use cost metrics reported by the plan parser. The view explains when a server plan lacks a metric; it never turns row counts or measured milliseconds into optimizer costs. |

The plan is captured from a checked SQL source and connection by `src/db/explain-plan-vscode.js`; the Query Plan record retains a digest of the exact SQL plus the session client identity. View switching does not execute SQL again. The diagram and graphs use only the retained decoded plan. Node and raw text remain literal in the webview; the diagram has no scripts or network resources. Rendering is bounded to 400 operators and the retained plan size is bounded to 512 KiB.

Limitations: MySQL/MariaDB plans do not always expose a startup-cost field, so Startup Cost can show an explicit no-data view. Graph widths are relative visualizations of reported values, not additive cost accounting. The diagram has a basic top-down operator layout; DataGrip's pan, zoom, attribute options and export controls are not reproduced. Query Plan inner tabs are retained only while the corresponding plan remains among the eight recent captures. Raw menu customization and the exact editor-toolbar dropdown presentation are not implemented or verified. Neither original DataGrip nor an installed Rocketbrain build was clicked for this round.

Focused source checks: `node --test test/explain-plan-graphics.test.js test/results.test.js` and `node --test test/explain-plan.test.js test/explain-plan-series.test.js` pass. The result-webview test opens all inner views, selects an operator, opens and reopens the diagram through its button and shortcut, checks exact raw-copy behavior, and checks hostile server text stays literal. These are source/browser harness checks, not installed-app UI evidence.
