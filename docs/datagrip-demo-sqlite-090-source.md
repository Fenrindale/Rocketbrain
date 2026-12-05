# DataGrip empty Explorer entry: Demo SQLite (source pass 090)

## Reference boundary

- Saved Craft CLI observation and `research/captures/datagrip-20261203-recheck.png` show the Cloud and Demo entries in the empty Database Explorer. They do not record a successful click through any of those entries. No new native DataGrip input was used while Windows was locked.
- The [DataGrip quick start](https://www.jetbrains.com/help/datagrip/2026.3/quick-start-guide.html) describes one-click demo source creation from the empty Explorer, the SQLite sample file, and the default query console opened after creating a data source. Rocketbrain generates its own small SQLite sample with `actor`, `film`, and `film_actor` tables; it does not copy JetBrains' sample database.
- The [DataGrip Clouds documentation](https://www.jetbrains.com/help/datagrip/2026.3/clouds.html) specifies provider account authentication, database discovery, and connection details prefilled in the Data Sources and Drivers dialog. The three Cloud rows are still unavailable because that flow is not implemented.

## Implemented source flow

Clicking **Demo SQLite** in an empty desktop Database Explorer calls `rocketbrain.connections.demoSqlite`. The command creates an application-owned local SQLite file, saves it through the existing SQLite data-source adapter, opens the saved source, and opens a query editor with `SELECT * FROM main."actor" LIMIT 100;`. Repeated clicks reuse the same saved sample. Cancellation before profile persistence and a failed save remove the newly created file; a file referenced by a committed profile is kept if the later console open fails. The action requires a trusted workspace.

The existing SQLite adapter opens a read-only snapshot for this route. Grid editing, a DataGrip-equivalent sample dataset, and a persistent source-bound query console are still gaps. **Demo PostgreSQL** and **Demo MySQL** remain unavailable. **Google Cloud**, **AWS**, and **Azure Cloud Explorer** remain unavailable. Provider-menu names must not be counted as executable provider flows solely because they are listed.

## Verification

Source tests cover the tree command, real SQLite file contents, adapter persistence and reopening, duplicate clicks, cancellation, failed-save cleanup, committed-file retention, and the extension command bridge. Installed-app click verification is pending a new native observation after Windows unlock.
