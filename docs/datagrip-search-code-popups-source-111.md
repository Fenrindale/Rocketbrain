# DataGrip Search Everywhere and SQL information popups: source review

## Reference

- [DataGrip 2026.3 Search in DataGrip](https://www.jetbrains.com/help/datagrip/2026.3/search-in-ide.html)
- [DataGrip 2026.3 Definition and type definition](https://www.jetbrains.com/help/datagrip/2026.3/viewing-definition.html)
- [DataGrip 2026.3 Code reference information](https://www.jetbrains.com/help/datagrip/2026.3/viewing-reference-information.html)

This review addresses `DG-REQ-CAND-113-SEARCH-EVERYWHERE` and `DG-REQ-CAND-113-CODE-INFO-POPUPS` against the official 2026.3 behavior and the Rocketbrain source. It is a source review; installed input and visual comparison wait for the Windows session to be unlocked.

## Source state after this change

| Entry | Source behavior |
| --- | --- |
| Search Everywhere, double Shift | The existing central dialog offers All, Database and other tabs. In DataGrip mode, All now also searches names of objects visible in the current live MySQL/MariaDB schema. Opening a result uses the existing database result action. |
| Explicit `$` search in the VSIX picker | The existing database-only prefix still searches live objects even when the caller has no desktop mode callback. Ordinary All search in that caller remains local. |
| Database tab Filter and kind commands | Object-kind checkboxes narrow schema, table, view, routine, trigger, event, sequence, package, column, index and constraint matches. `/tables` lists current-schema tables within the bounded inventory; `/tables film` adds a literal name fragment. The collector validates requested kinds. Its original report index survives filtering so result opening targets the selected object. |
| Database scope and Open in Find | The tab labels its actual scope as the current MySQL/MariaDB schema. The All Places toggle and file-only Open in Find action are disabled here because the current backend does not support those database handoffs. |
| Ctrl+Shift+I in a SQL editor | A new DataGrip-only key route asks the existing SQL definition provider for targets, then opens the Code OSS Peek Definition widget. It refuses stale results after the document or caret changes. |
| Ctrl+P and Ctrl+Q in a SQL editor | The existing SQL signature-help provider serves Ctrl+P. The existing hover serves the first Ctrl+Q press; a second press while hover is open enters the Documentation tool window. |

## Remaining contract gaps

- Search Everywhere does not enumerate other database schemas or remote providers through the Database tab. It does not transfer database results to a Find tool window. Kind-only names are bounded by the existing 200-object inventory, 150-name service result and 120-result popup limits.
- The SQL Quick Definition widget uses Code OSS Peek Definition. The original DataGrip popup's visual layout, controls and placement have not been compared in the installed programs.
- SQL Ctrl+Shift+P Type Info has no dedicated provider and popup. Explorer and result-cell Ctrl+Q still enter Documentation directly, without a quick popup first. See the existing Documentation source reviews for those entries.
- The kind-only and kind+name server search now has a [separate-connection MySQL/MariaDB check](datagrip-kind-query-live-112.md). Installed-application key presses and screenshot comparison remain unverified.

## Checks

- `node --test test/search-everywhere-popup.test.js test/search-everywhere.test.js test/sql-quick-definition-vscode.test.js test/quick-definition-vscode.test.js test/desktop-keyboard-defaults.test.js`
- Targeted `test/desktop-workbench.test.js` Search Everywhere check
- `node scripts/build.js`
