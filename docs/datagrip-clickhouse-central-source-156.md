# DataGrip provider gap: ClickHouse

The [DataGrip ClickHouse connection guide](https://www.jetbrains.com/help/datagrip/clickhouse.html?keymap=primary_windows) places ClickHouse at **File → New → Data Source → ClickHouse**. Its General page includes the host, port, database, authentication and generated JDBC URL. The [ClickHouse JDBC documentation](https://github.com/ClickHouse/clickhouse-docs/blob/main/docs/integrations/language-clients/java/jdbc/jdbc.mdx) specifies the `com.clickhouse.jdbc.ClickHouseDriver` class and `jdbc:clickhouse://` URL.

Before this change, the Rocketbrain provider catalog displayed ClickHouse but central Test and Apply had no ClickHouse adapter. The new source route covers:

- General page: name, host, HTTP port, database, user, transient password and generated URL.
- Driver page: local, user-supplied ClickHouse JDBC JAR reviewed by SHA-256 before execution.
- Central Test → Apply/Cancel → reopen, Database Explorer connection and observed table/view tree.
- A dedicated simple-SELECT console and table/view result opening. Queries are limited to observed objects; this is not a server-side write sandbox.

The path stores neither password nor arbitrary JDBC URL. Driver and endpoint approval are separate. Additional authentication, TLS, SSH, driver download, advanced ClickHouse options, writes and grid editing are outside this path.

Verification: five focused headless tests pass, including the central command bridge, Test/Apply/Cancel, selected database verification, stale connection rejection and credential exclusion. The extension bundle builds and the desktop TypeScript file parses. The ClickHouse server connection and installed Rocketbrain GUI remain unverified. No original DataGrip GUI was operated while Windows was locked.

A later worker review found that [ClickHouse JDBC V2 does not support transactions](https://github.com/ClickHouse/clickhouse-docs/blob/main/docs/integrations/language-clients/java/jdbc/jdbc.mdx). The shared Java worker now keeps ClickHouse in auto-commit mode; an actual JDK 25 worker test loads a local test driver that rejects transaction calls and exercises Test, Save, Connect, Explorer query and the console. This tests the worker route, not a ClickHouse server. The current Explorer requests only TABLE, BASE TABLE and VIEW metadata; ClickHouse-specific memory, materialized and remote table kinds remain outside this source path.
