# Apache Derby provider, 0.101.0 source candidate

The [DataGrip Apache Derby documentation](https://www.jetbrains.com/help/datagrip/2026.3/apache-derby.html) names five distinct connection types. The Rocketbrain status below describes only this source candidate. It does not establish DataGrip feature or screen parity.

| Documented type | Rocketbrain status | Evidence |
| --- | --- | --- |
| Embedded file | Bounded central Add, Test, Apply, saved Explorer catalog, read-only SQL console and results | Owned temporary Apache Derby 10.17.1.0 DB on independent JDK 25; `test/derby-provider.integration.test.js` |
| Embedded In-Memory | Unsupported | No central profile or lifecycle contract |
| Embedded URL only | Unsupported | No URL-only validation or editable URL flow |
| Remote default | Unsupported | Derby 10.17 Network Client did not confirm the read-only connection contract; Test, save and open reject it |
| Remote URL only | Unsupported | No URL-only validation or editable URL flow |

The Embedded route requires an existing local database directory with `service.properties`, an approved `derbytools.jar` beside `derby.jar` and `derbyshared.jar`, and an explicit database trust decision. It does not create or edit the database. The JDBC worker holds one connection until disconnect, serializes bounded SELECTs, rolls back after each request, and closes the connection with a bounded process exit. The integration test checks recovery after an invalid query, DML rejection and reopening the database after disconnect.

The original DataGrip 2026.3 screen and the installed Rocketbrain screen have **zero paired input comparisons** for this provider. Driver and field placement, authentication choices, Create Database, URL editing, errors, restart behavior and all other documented branches need the original application and installed candidate observed with the same input.
