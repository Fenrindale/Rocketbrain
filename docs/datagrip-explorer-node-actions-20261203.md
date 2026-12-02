# DataGrip Database Explorer node actions, 2026-12-03

Reference: [DataGrip 2026.3 Database Explorer](https://www.jetbrains.com/help/datagrip/database-explorer.html), especially the Context menu and Toolbar sections. This is a source-level comparison, not an installed-app click result.

## Node hierarchy

The MySQL/MariaDB Explorer now models an active saved connection as **group → data source → schema → table/view → column**. An active unsaved connection has **data source → schema → table/view → column**. Saved but disconnected sources remain visible without an invented live schema. The one-schema active catalog is shown by its actual database name. The SQLite demo retains its previous flat tree. JDBC/provider trees remain delegated to their existing provider.

Tree items carry their connection key, epoch, database, profile ID, and object snapshot fingerprint. An old item cannot silently act on a same-named table after a reconnect or metadata change. A double-click passes the selected table item, not only its name. A saved data-source node also carries its profile revision.

## Context actions backed by existing flows

| DataGrip reference action | Rocketbrain node | Routed flow | Bounds |
| --- | --- | --- | --- |
| New Query Console | Data source, schema, table/view, column | Managed console file for a saved source; active unsaved console | Saved source can be offline; opening the file does not claim an active session. |
| Refresh | Active source, schema, table/view, column | Incremental catalog or exact object refresh | Requires trusted, current live catalog. Stale object can be refreshed. |
| Edit Data | Table/view | Existing table preview/grid | Requires current live object. |
| Navigation → Go to DDL | Table/view, column | Existing server object-source inspector | Column opens the containing object's DDL. |
| New → Table | Schema | Existing reviewed table designer | MySQL/MariaDB active schema only, write-protected sources rejected. |
| Modify Table | Table, column | Existing table designer | Column enters the containing table designer; no direct column focus is claimed. |
| Object Actions → Rename | Table, column | Existing reviewed schema rename | Column name passed exactly, with a source assertion rechecked after prompts. |
| Copy Reference | Data source, schema, table/view, column | Qualified name or saved source label | SQL names use dialect quoting. |
| Import data | Table | Existing reviewed streaming CSV/TSV/XLSX import | Table and connection epoch retained; read-only sources rejected. |
| Diagram | Active source, schema, table/view, column | Existing schema diagram | Table can be the initial focus. |
| SQL Generator | Table/view | Existing SQL Generator | Requires exact current object. |
| Export DDL | Schema, table/view | Existing reviewed DDL export | This is not the full DataGrip SQL Generator settings surface. |
| Connect, Properties, Duplicate, Select Schema, Disconnect, Remove | Saved data source | Existing profile commands | Saved profile revision is checked before command dispatch; connection and removal use their existing dialogs. |

Session actions are registered separately. The `rocketbrain.databases` context menu now contributes the node-specific wrappers. The separate Connections view keeps its existing actions. The table-level Rename Column entry was removed; Rename on a column now passes the exact column name to the reviewed rename flow. A menu contribution is still source evidence, not an installed UI click result.

## Remaining reference behavior

The official menu also includes new columns/indexes/keys as direct context choices, object comment and grant editing, trigger/constraint enablement, table truncation and drop, multi-object compare, folder reordering, view filters, and full source/schema introspection options. These are **not** marked equivalent by this pass. Some other Rocketbrain commands may offer related work, but their node-specific menu placement and workflow need separate validation. This pass does not expand the MySQL/MariaDB active catalog to multiple simultaneously shown schemas or implement the same tree for every JDBC/provider driver.

## Evidence

- Source checks: `node --check` on the new tree/actions modules and `src/extension.js`.
- Focused tests: `node --test test/database-explorer-context.test.js` — eight passing. Tests cover saved/unsaved/demo hierarchy, exact target routing, source management, stale profile/catalog/object, offline metadata, trust, read-only conditions, command registration, and manifest placement.
- Neighboring source tests: `node --test test/database-explorer-context.test.js test/desktop-extension-profile.test.js test/profile-session-view.test.js test/desktop-db-keymap.test.js` — 18 passing.
- Real MySQL/MariaDB invocation: not run for these node-menu wrappers. Existing target flows have their own tests; they were not revalidated here.
- Installed Rocketbrain context-menu clicks: not run. The workbench selection/reveal changes and menu contributions have source tests only.
