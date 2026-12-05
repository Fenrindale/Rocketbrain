# Database kind command server verification

The conditional `test/search-kind-live.test.js` used the repository's owned disposable database fixtures. Each run checked its ownership marker and data directory before the test actor connected. A separate `MysqlService` metadata connection performed the search. The generated table and view were removed, the connections closed, and each fixture stopped.

| Engine | Observed version | Separate metadata connection | `/tables` equivalent | `/tables film` equivalent | Current schema only | DDL read |
| --- | --- | --- | --- | --- | --- | --- |
| MySQL | 8.4.13 | Yes | Passed | Passed | Yes | None |
| MariaDB | 11.4.8 | Yes | Passed | Passed | Yes | None |

The live test created two uniquely named tables and a view in the fixture schema. The kind-only lookup returned both tables, excluded the view, and reported only the fixture schema. The kind-and-name lookup returned the table with `film` in its name, excluded the other table and the view, and again reported only the fixture schema. Both searches returned no DDL results. The connection IDs for the test actor and metadata reader differed.

Run with `ROCKETBRAIN_SEARCH_KIND_LIVE=1 node --test test/search-kind-live.test.js`. Without that environment variable, the live test is skipped. The test prints only engine names, versions, and boolean outcomes; it does not print credentials or ports.

This is a server search check. It does not cover installed Rocketbrain key input, the Search Everywhere popup, the original DataGrip screen, or visual parity. Those checks await an unlocked Windows session.
