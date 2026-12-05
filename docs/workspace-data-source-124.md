# Workspace Data Source implementation boundary

Reference: [DataGrip 2026.3 Cross-database queries](https://www.jetbrains.com/help/datagrip/cross-database-queries.html). The official workflow creates one Workspace data source per project from Database Explorer's Add menu, opens its default console, and accepts `#data_source[.database.schema].table`, `.#filter(...)`, and `.#query(...)`. This implementation uses that public behavior description and does not inspect JetBrains code or assets.

## Implemented

- Database Explorer **Add → Workspace Data Source** creates one session-local source and opens its SQL console. The Explorer shows the source and live consoles; it can open another console or remove the source. Ctrl+Enter in an attached console routes to Workspace execution and the shared Database Output results panel. A removed source cannot silently route its old console to an ordinary database connection.
- The documented table, filter, and query reference shapes accept single-quoted or `$$` arguments. MySQL/MariaDB references resolve a saved profile by name and its configured database. `#filter` supports up to eight catalog-checked predicates joined with `AND`; literal values use binary-protocol parameters. `#query` accepts a read-only `SELECT` through the existing SQL policy. The remote source is opened through the existing saved-profile `withProfile` path, which forces read-only mode and checks profile revision and trust.
- One or two references can be joined by an outer `SELECT`. Each remote result is limited to 500 rows and 4 MiB; the local result is limited to 500 rows and 4 MiB. The source object and result processing are in memory, and no credential is copied into the console, result, or workspace state. The result explicitly reports that it is not a cross-server snapshot.

## Remaining differences

- DataGrip uses an in-memory **DuckDB** database. This implementation currently uses the already bundled `sql.js` SQLite engine for the bounded local join, so DuckDB SQL semantics, persistent in-memory tables, and full cross-database query parity are **not implemented**. Unsafe large integers and non-exact DECIMAL values fail rather than being rounded. The special references are currently limited to simple source/table names and the selected MySQL/MariaDB database. Other DBMSs, complex `#filter` expressions, larger result sets, and arbitrary multi-statement SQL are not supported.
- The Add path currently uses the existing Explorer QuickPick. Its visual layout, focus order, cancellation behavior, and position have not been compared with the original DataGrip popup. This is a wired workflow, not a paired UI acceptance.
- `#query` is checked by the existing read-only SQL policy and forced read-only session. Server-installed functions with external side effects cannot be proven harmless by SQL text inspection alone; the database account's privileges remain part of that boundary.

## Evidence

- `node --test test/workspace-data-source.test.js test/workspace-data-source-vscode.test.js` verifies syntax, bound predicates, a two-source memory JOIN, limits, profile liveness, Add action, auto-opened console, execution routing, and stale-console blocking.
- `test/workspace-data-source.integration.test.js` passed in disposable owned MariaDB 11.4.8 and MySQL 8.4.13 fixtures. It checks real table/filter/query execution and an independent unchanged row count. Both successful fixture directories were removed by their launchers.
- The first MySQL launch timed out before the test ran; a retry passed. The timed-out server was stopped after its PID, command line, datadir and ownership marker were checked. Its remaining `C:\Users\Public\Rocketbrain-MySQL-d6ef08c5-4402-4f71-901a-f70564ff98fa` junction and dedicated `D:\Workspace\Rocketbrain-source-081\research\implementation\db-instances\d6ef08c5-4402-4f71-901a-f70564ff98fa` folder could not be removed: the local automatic policy rejected the deletion commands. They contain only the failed owned fixture, not a user database, but cleanup remains open.
