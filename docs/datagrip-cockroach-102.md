# CockroachDB provider: source and verification boundary

The [DataGrip 2026.3 CockroachDB article](https://www.jetbrains.com/help/datagrip/2026.3/cockroachdb.html) documents a named data source opened from File > New > Data Source or Database Explorer > New. Its General page offers **default** and **URL only** connection types; default has Host, Port (26257), Database, URL, and pgpass, User & Password, or No auth. URL only uses the given JDBC URL verbatim and may store embedded credentials in plain text. The Schemas page can select additional databases and schemas; the Serverless walkthrough also sets the cluster name in Advanced `options`.

Rocketbrain implements a separate CockroachDB route in the central Data Sources dialog. It never treats an ordinary PostgreSQL source as CockroachDB. It uses a user approved local PostgreSQL JDBC JAR for the documented PostgreSQL wire protocol, then checks the selected database and schema and requires `SELECT version()` to identify the server as CockroachDB. The result view and Explorer use a bounded, read-only persistent JDBC session.

The verified TLS source approval cache includes the root CA file's SHA-256. A replacement at the same path requires a new approval; a change during approval or connection is rejected. This check passed with an owned local CA fixture. A secure CockroachDB server was not available for a live TLS handshake test.

| Route | State in this slice |
| --- | --- |
| Default Host, Port, Database, one schema | Live fixture passed Add, Test, Apply, reopen, Explorer table and columns, SQL console and result; no installed GUI interaction. |
| User & Password | Source route present; no secure remote cluster was available for live verification. Passwords are never stored here. |
| No auth | Passed on owned numeric-loopback insecure fixture. |
| Verified TLS | Source route with local root CA and hostname verification; no secure cluster was available for live verification. |
| URL only, pgpass, Serverless Advanced `options` | Unavailable in the dialog. URL only is visibly disabled. |
| Multi-database/schema selection, internal/template schemas | Unavailable; one selected schema is exposed. |
| Writes, grid edit, transaction retry, export, schema changes | Unavailable in this route. |

Live evidence: the isolated Windows `cockroach-v25.4.4` server ran only on `127.0.0.1:26757` with an owned `rb_owned_102.public.sample` fixture. The PostgreSQL JDBC driver was `42.7.8`. `node --test test/cockroach-provider.integration.test.js` passed 3/3 with `ROCKETBRAIN_COCKROACH_JAVA_HOME`, `ROCKETBRAIN_COCKROACH_JDBC_JAR`, and `ROCKETBRAIN_COCKROACH_PORT=26757` set. The separate command bridge test passed 1/1. Test Connection returned a CockroachDB version string; Explorer listed `sample`, describe returned its columns, and the query console/result returned `[(1, alpha), (2, beta)]`. A DELETE was rejected before execution. The source build passed. No original DataGrip screen or installed Rocketbrain GUI was operated because Windows was locked for this task.

Fixture provenance: the Windows binary ZIP came from [Cockroach Labs' official binary URL pattern](https://www.cockroachlabs.com/docs/stable/install-cockroachdb-windows.html), SHA-256 `77201930c89e546f80de3731fc5015a211163d40b330cc0e1d84913451117dda`. The driver came from [pgJDBC](https://jdbc.postgresql.org/download/), SHA-256 `2a32a9dcbc42d67a50ad3a0de5efd102c8d2be46720045f2cbd6689f160ab7c7`. The fixture process, owned database files and downloaded ZIP/JAR were removed after validation; none are shipped.
