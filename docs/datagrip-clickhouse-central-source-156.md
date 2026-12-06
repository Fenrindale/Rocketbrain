# DataGrip provider gap: ClickHouse

The [DataGrip ClickHouse connection guide](https://www.jetbrains.com/help/datagrip/clickhouse.html?keymap=primary_windows) places ClickHouse at **File → New → Data Source → ClickHouse**. Its General page includes the host, port, database, authentication and generated JDBC URL. The [ClickHouse JDBC documentation](https://github.com/ClickHouse/clickhouse-docs/blob/main/docs/integrations/language-clients/java/jdbc/jdbc.mdx) specifies the `com.clickhouse.jdbc.ClickHouseDriver` class and `jdbc:clickhouse://` URL.

Before this change, the Rocketbrain provider catalog displayed ClickHouse but central Test and Apply had no ClickHouse adapter. The new source route covers:

- General page: name, host, HTTP port, database, user, transient password and generated URL.
- Driver page: local, user-supplied ClickHouse JDBC JAR reviewed by SHA-256 before execution.
- Central Test → Apply/Cancel → reopen, Database Explorer connection and observed object tree.
- A dedicated simple-SELECT console and object result opening. Queries are limited to observed objects; this is not a server-side write sandbox.

The [ClickHouse JDBC V2 metadata implementation](https://github.com/ClickHouse/clickhouse-java/blob/main/jdbc-v2/src/main/java/com/clickhouse/jdbc/metadata/DatabaseMetaDataImpl.java) classifies engines as TABLE, VIEW, MATERIALIZED VIEW, MEMORY TABLE, LOG TABLE, REMOTE TABLE, DICTIONARY, SYSTEM TABLE, and TEMPORARY TABLE. The worker requests these types and the tree retains each JDBC kind in its node description. The driver’s [SHOW-based metadata path](https://github.com/ClickHouse/clickhouse-java/blob/main/jdbc-v2/src/main/java/com/clickhouse/jdbc/metadata/ShowStatementsMetaData.java) does not return temporary tables, so that kind appears only when a driver actually reports one. [ClickHouse documents](https://clickhouse.com/blog/clickhouse-release-26-07) that reads of remote engine tables can reach another server; use a least-privilege account before opening their data.

The path stores neither password nor arbitrary JDBC URL. Driver and endpoint approval are separate. Additional authentication, TLS, SSH, driver download, advanced ClickHouse options, writes and grid editing are outside this path.

Verification: focused headless tests cover the central command bridge, Test/Apply/Cancel, selected database verification, stale connection rejection and credential exclusion. [ClickHouse JDBC V2 does not support transactions](https://github.com/ClickHouse/clickhouse-docs/blob/main/docs/integrations/language-clients/java/jdbc/jdbc.mdx), so the shared Java worker keeps this provider in auto-commit mode. A Java fixture driver rejects transaction calls and filters its catalog by requested JDBC table types; the actual JDK 25 worker, dialog adapter and profile tree preserve the nine reported kinds. This exercises Test, Save, Connect, Explorer query and the console without a ClickHouse server. The real ClickHouse server connection, original DataGrip GUI and installed Rocketbrain GUI remain unverified.
