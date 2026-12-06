# Database Explorer F4: default Query Console

The DataGrip 2026.3 provider guides describe selecting a data source in Database Explorer and pressing `F4` to open its default query console: [PostgreSQL](https://www.jetbrains.com/help/datagrip/postgresql.html), [Microsoft SQL Server](https://www.jetbrains.com/help/datagrip/microsoft-sql-server.html), and [Oracle](https://www.jetbrains.com/help/datagrip/oracle.html). This is a documented flow, not a claim that the original desktop screen was operated during this change.

Rocketbrain now binds `F4` only when DataGrip mode, the Database Explorer tree, list focus, a saved source node, and a trusted workspace coincide. The binding does not apply to a Java editor, SQL editor, result grid, another view, an input field, or Quick Open. Selecting a schema, table, or other object does not invoke this source shortcut.

| Selected source | Route used by F4 | Identity checked |
| --- | --- | --- |
| MySQL / MariaDB | Persistent per-source `console.sql` through `rocketbrain.db.files.openDefaultConsole` | Profile ID and revision before dispatch; revision again inside Files |
| PostgreSQL approved JDBC profile | Connect saved profile if needed, then reopen its persisted `console.sql` through `rocketbrain.jdbc.openDefaultQuery` | Profile ID, Data Sources dialog revision, and live connection ID |
| Custom JDBC source | Connect source if needed, then reopen a separate persisted `console.sql` through `rocketbrain.jdbc.openDefaultQuery` | Source ID, driver ID, source revision, and live connection ID |
| Microsoft SQL Server | Connect saved source if needed, then reopen its persisted `console.sql` through `rocketbrain.sqlServer.openDefaultQuery` | Profile ID, revision, and active session connection ID |
| Oracle | Connect saved source if needed, then reopen its persisted `console.sql` through `rocketbrain.oracle.openDefaultQuery` | Profile ID, revision, and active connection ID |
| ClickHouse | Connect saved source if needed, then reopen its persisted `console.sql` through `rocketbrain.clickhouse.openDefaultQuery` | Profile ID, revision, and active session connection ID |

Selection, mode, workspace trust, and saved source revision are checked before routing and again after an asynchronous connection attempt. A changed selection or obsolete tree node cannot quietly open a console on another active source. A cancelled connection does not open a query editor. Provider consoles retain their existing query and editing limits; F4 adds no database engine capability.

The five provider routes, including custom JDBC, store one default SQL file per saved source in Rocketbrain application storage. Repeated F4 reopens the same document; saved SQL survives an app restart. The existing **New Query Console** commands still open separate untitled editors. Unsaved changes follow the editor's normal save/close behavior. PostgreSQL and custom JDBC set their query language on F4 so the JDBC Run command remains available. All provider query runners reject an obsolete connection ID; JDBC also checks the saved source revision before executing. A provider file opened directly from disk without its Database Explorer binding is refused by the generic SQL runner, instead of being sent to an unrelated active MySQL connection.

Provider default files are also listed under DataGrip Files and IntelliJ Project, with source-scoped opening, rename, and removal. See [provider console Files source pass](datagrip-provider-console-files-source-151.md) for the exact current scope.

Source tests cover the keybinding scope, registered command and selection context, provider dispatch, active and disconnected sources, stale revisions, changed selection, each provider's repeated-file reuse and command binding, and the persistent MySQL/MariaDB default file. These are source tests. The original DataGrip and the installed Rocketbrain UI were not operated in this pass because the Windows session had not yet been reported unlocked. Installed-key and live-server acceptance remain open.
