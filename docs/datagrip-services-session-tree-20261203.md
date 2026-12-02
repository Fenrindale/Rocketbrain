# DataGrip Services session tree: source and live evidence

The [DataGrip 2026.3 Services reference](https://www.jetbrains.com/help/datagrip/services-tool-window.html) places data sources, sessions, and clients in one tree. Its [Sessions reference](https://www.jetbrains.com/help/datagrip/managing-connection-sessions.html) distinguishes shared `default`, separate `introspection`, dedicated sessions, SQL file clients, and table editor clients. These are the behavior and layout contracts used here.

## Current source behavior

`rocketbrain.dbServices` reads saved sources, actual console sessions, their SQL document bindings, and live table editor contexts. It now distinguishes:

| Node | Rocketbrain connection represented | Action scope |
| --- | --- | --- |
| Dedicated session | A saved profile console with its own `MysqlService` and server connection | Reveal, close, commit, or roll back this selected session |
| Editor session | A query editor bound to an independent named session on the active catalog | Reveal, commit, or roll back this selected session |
| Internal default (admin) | The active engine's `default` connection, only after it has actually connected | Status only; this is **not** DataGrip's shared client session |
| Introspection | The active engine's real `_metadataSession` connection, only while connected or requiring recovery | Status only; it is not a user SQL session |
| Table snapshot | A separate real keyset browser connection and read transaction | Jump to its table editor; no transaction controls |
| Table editor client | An open, completed result tab whose table context, catalog epoch, and server connection ID still match | Jump to that exact result tab |

The metadata session is a separate server connection in the current MySQL and MariaDB engine. Dedicated profile engines can also open internal metadata connections, but Services currently shows only the active catalog's introspection connection. Rocketbrain does not implement DataGrip's three configurable client distribution modes. In particular, displaying the engine's admin `default` connection does not make SQL clients share it. Unlike DataGrip's optional “Show internal sessions” setting, the current tree shows the active introspection connection whenever it exists.

New Query Console from a saved source now enters the persistent Files console path. Session and client nodes carry the selected source revision and connection identity. Close, reveal, commit, and roll back recheck that identity; the engine checks expected server connection ID immediately before transaction SQL. A table snapshot or internal session cannot receive user commit/rollback through Services. Source deactivation uses the chosen source ID and the workbench's transaction-risk review. A selected SQL client's `Open Output` now targets its client in Database Output; source and session nodes open the panel without choosing a client. See [the later Output source check](datagrip-output-client-selection-source-20261203.md). Disconnected sessions retained only in memory are lost on restart, while the app-owned console files persist.

## Verification

- **Source tests:** `node --test test/db-services.test.js test/mysql.test.js test/profile-session-view.test.js` passed 31/31 on 2026-12-03. The tests cover session kinds, source and connection staleness, selected transaction scope, table result targeting, independent metadata state, and a rejected stale commit after reconnect.
- **Real databases:** `ROCKETBRAIN_DB_SERVICES_LIVE=1 node --test test/db-services-live.test.js` passed against disposable MySQL and MariaDB servers on 2026-12-03. It observed distinct server connection IDs for editor, internal default, and introspection sessions; rejected a commit using another connection ID; and opened a table editor whose Services client points to the same live session and table on each server.
- **Installed UI:** No installed build click-through was performed in this round. The Services dock, `View > Tool Windows > Services`, context menu positions, and end-user switching flow still require installed UI inspection.
