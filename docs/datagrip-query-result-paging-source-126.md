# Data Editor query-result pagination, source scope (0.126)

The [DataGrip 2026.3 Data Editor and Viewer settings](https://www.jetbrains.com/help/datagrip/2026.3/settings-tools-database-data-views.html) list two distinct controls: enable pagination by default for newly opened in-editor result grids, and place the pagination control for both object data and query result sets at the grid bottom, bottom left, bottom right, or Data Editor toolbar.

The Rocketbrain Database > Data Editor and Viewer settings screen now exposes the in-editor default alongside the existing four-position choice. Query result grids have an Enable/Disable Paging control. A new in-editor query result takes the saved default when it first opens; changing the default does not reset open results. A normal result tool-window grid starts with paging enabled. The same four positions apply to table data and query results, including an immediate relocation after Settings Apply.

Query pages divide **rows already captured by the current SQL execution**. Changing pages does not rerun SQL, change the transaction, or fetch additional database rows. Page size can be changed among 25, 50, 100, 200, and 500 captured rows; the first query page uses 200. Export and copy continue to use the complete captured result. Go to Row switches the visible page when the requested captured row is on another page. A result truncated by the execution row limit remains truncated; the pager does not imply that all database rows are present. Server-side query result streaming and unlimited page size remain separate work.

Source and headless checks:

- `node --test test/data-editor-viewer-settings.test.js`: validates the setting, existing-grid preservation, captured-row navigation, four positions, and the table pager regression.
- `node --test --test-name-pattern="Database Data Editor and Viewer" test/desktop-workbench.test.js`: validates Settings staging, Cancel, Apply, and the new field.
- `node scripts/build.js`: builds the extension and results webview.

These checks do not establish DataGrip original-to-installed visual or input parity. The same-input Windows comparison remains pending an explicit unlock notification.
