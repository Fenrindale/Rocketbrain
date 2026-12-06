# DataGrip Documentation entries from Explorer and result cells

## Reference

The [DataGrip 2026.3 Documentation tool window guide](https://www.jetbrains.com/help/datagrip/2026.3/documentation-tool-window.html) names database objects and selected result-cell values as Documentation sources. The [Database Explorer guide](https://www.jetbrains.com/help/datagrip/2026.3/database-explorer.html) assigns Ctrl+Q to a selected object. The [cell guide](https://www.jetbrains.com/help/datagrip/2026.3/cells.html) assigns Ctrl+Q to selected cells and describes values, related records, multiple-cell summaries, and transposed views.

## Source behavior in this slice

| Entry | Captured result |
| --- | --- |
| Database Explorer table, view, or column | Ctrl+Q and the object context menu open the Documentation tool window with current MySQL/MariaDB catalog metadata. The view uses the selected node's connection, epoch, database, profile revision, table fingerprint, and column fingerprint. Stale or last-known metadata is rejected. |
| Explorer Documentation Source/F4 | Opens the existing object source route after rechecking the captured node. If the source changed, the action is refused. |
| Result grid single cell | Ctrl+Q and the cell context menu open the Documentation tool window with its captured row number, column name, type when available, source label, and value. The host checks result ID, active view, revision, model, row ID, page window, column, and current row value before capture. This is a read-only action and leaves grid editing available. |
| SQL editor | The existing first-press hover and second-press Documentation route remains separate from Explorer and grid focus. |

The view escapes metadata and values as text, caps each page, and retains the existing history and pin limits. A result-cell page has no source action. The slice does not query the server for a cell's related rows or change the grid value.

## Remaining differences

- Explorer and grid Ctrl+Q enter the tool window directly. DataGrip's popup-first then tool-window sequence is still absent in these contexts.
- Related-record navigation, multiple-cell summaries, transposed cell presentation, and links inside Documentation remain absent.
- The original popup positioning, settings menu, and exact tool-window placement have not been compared in the installed applications.
- Source checks and a headless result-webview test cover this slice. Installed-application input and visual checks wait for an unlocked Windows session.

## Checks

- `node --test test/sql-documentation.test.js test/desktop-keyboard-defaults.test.js test/database-explorer-context.test.js test/results.test.js`
- `node scripts/build.js`
