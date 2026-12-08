# DataGrip 2026.3 console controls: Explain, Parameters, Query Execution Settings

Observed the installed Windows DataGrip 2026.3 against the owned `RB Maria Page 01566` console. Exact-window input checked the executable, process start, PID, HWND, title, class, bounds, foreground and target point. Craft Anything CLI read the UI tree in clean-room mode; guarded foreground screenshots captured custom-drawn Swing menus that the UI tree omitted. Private captures are under `research/captures/paired/original-maria-01569/` and are excluded from Git. No SQL was executed and no setting was saved.

## Explain Plan

The toolbar control directly after Execute opens a small menu below the icon with two entries, `Explain Plan` and `Explain Analyse` (that spelling). This menu opened in an empty console and was dismissed with Escape. Selecting either entry and the resulting plan UI were **not observed**. See `click-explain-empty-overlay.png`.

## View Parameters

Clicking the parameter icon in an empty console did not open a dialog. After entering the inert draft `SELECT :rb_probe_param;` without running it, the same icon opened a separate `Parameters` dialog, 440×134 on the observed 1400×992 desktop. It showed one row: parameter name `rb_probe_param`, statement kind `SELECT`, and initial value `<null>`. Clicking `<null>` opened an inline value editor. The dialog showed an `OK` button and a window close control; OK and a filled value were not tested. The inline edit was canceled with Escape and the dialog was closed with its X. The draft was then selected and deleted; the console was observed empty again. See `click-parameters-empty-overlay.png`, `parameters-dialog-overlay.png`, `parameters-value-cell-overlay.png`, `select-query/after.png`, and `restored-empty-console/before.png`.

## Query Execution Settings

The gear immediately after View Parameters opened a separate `Settings – default` dialog, 900×700, directly at `Database > Query Execution > Execute`. A left list contained `Execute`, `Execute (2)` and `Execute (3)`. The observed defaults and available choices were:

| Setting | Observed default | Opened choices |
| --- | --- | --- |
| `Execute` shortcut | `Ctrl+Enter` | Shortcut assignment was not changed. |
| When caret inside statement execute | `Ask what to execute` | `Ask what to execute`; `Smallest subquery or statement`; `Smallest statement`; `Largest statement`; `Largest statement or batch`; `Whole script`; `Everything from caret` |
| When caret outside statement execute | `Nothing` | `Nothing`; `Whole script`; `Everything below caret` |
| For selection execute | `Exactly as separate statements` | `Exactly as a single statement`; `Exactly as separate statements`; `Smart expand to script` |
| Open results in new tab | Unchecked | Checkbox only observed. |
| Split a script for execution in Generic and ANSI SQL dialects | `Into valid ANSI SQL statements or by separator` | `Into valid ANSI SQL statements or by separator`; `Into ANSI SQL statements`; `By statement separator` |
| Review parameters before execution | Checked | Checkbox only observed. |
| Show query execution time in the editor after query completion | Checked | Checkbox only observed. |
| Show warning before running potentially unsafe queries | Checked | Checkbox only observed. |

`Execute (2)` and `Execute (3)` each showed `Assign` instead of a shortcut and `Exactly as separate statements` for selection execution. Their additional behavior and key assignment were not changed or tested. Every opened choice menu was closed with Escape. The Settings dialog was closed with Cancel; Apply had remained disabled. See `settings-dialog-overlay.png`, `settings-caret-inside-overlay.png`, `settings-open-outside-overlay.png`, `settings-selection-options-overlay.png`, `settings-split-options-overlay.png`, `settings-execute2-overlay.png`, and `settings-execute3-overlay.png`.

This is an original-product UI observation for requirement work. It does not accept any Rocketbrain screen gate or establish behavior when SQL actually executes.
