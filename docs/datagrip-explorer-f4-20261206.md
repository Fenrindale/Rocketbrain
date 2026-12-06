# Database Explorer F4: default Query Console

The DataGrip 2026.3 provider guides describe selecting a data source in Database Explorer and pressing `F4` to open its default query console: [PostgreSQL](https://www.jetbrains.com/help/datagrip/postgresql.html), [Microsoft SQL Server](https://www.jetbrains.com/help/datagrip/microsoft-sql-server.html), and [Oracle](https://www.jetbrains.com/help/datagrip/oracle.html). This is a documented flow, not a claim that the original desktop screen was operated during this change.

Rocketbrain now binds `F4` only when DataGrip mode, the Database Explorer tree, list focus, a saved source node, and a trusted workspace coincide. The binding does not apply to a Java editor, SQL editor, result grid, another view, an input field, or Quick Open. Selecting a schema, table, or other object does not invoke this source shortcut.

| Selected source | Existing route used by F4 | Identity checked |
| --- | --- | --- |
| MySQL / MariaDB | Persistent per-source `console.sql` through `rocketbrain.db.files.openDefaultConsole` | Profile ID and revision before dispatch; revision again inside Files |
| PostgreSQL approved JDBC profile | Connect saved profile if needed, then `rocketbrain.jdbc.newQuery` | Profile ID and current Data Sources dialog revision |
| Custom JDBC source | Connect source if needed, then `rocketbrain.jdbc.newQuery` | Source ID, driver ID, and source revision |
| Microsoft SQL Server | Connect saved source if needed, then `rocketbrain.sqlServer.newQuery` | Profile ID and revision; active session rechecked |
| Oracle | Connect saved source if needed, then `rocketbrain.oracle.newQuery` | Profile ID and revision; active connection rechecked |
| ClickHouse | Connect saved source if needed, then `rocketbrain.clickhouse.newQuery` | Profile ID and revision; active session rechecked |

Selection, mode, workspace trust, and saved source revision are checked before routing and again after an asynchronous connection attempt. A changed selection or obsolete tree node cannot quietly open a console on another active source. A cancelled connection does not open a query editor. Provider consoles retain their existing query and editing limits; F4 adds no database engine capability.

The PostgreSQL, SQL Server, Oracle, and ClickHouse routes currently open their existing untitled query editors. Repeated F4 may create another editor instead of returning to one persistent per-source default console. That behavior is a remaining gap against the documented DataGrip flow; only MySQL/MariaDB uses a persistent default console file here.

Source tests cover the keybinding scope, registered command and selection context, provider dispatch, active and disconnected sources, stale revisions, changed selection, and the persistent MySQL/MariaDB default file. The original DataGrip and the installed Rocketbrain UI were not operated in this pass because the Windows session had not yet been reported unlocked. Installed-key and live-server acceptance remain open.
