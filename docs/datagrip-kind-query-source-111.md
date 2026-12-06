# DataGrip Search Everywhere database kind commands

## Requirement source

The [DataGrip 2026.3 Search in DataGrip guide](https://www.jetbrains.com/help/datagrip/2026.3/search-in-ide.html) describes Database-tab input `/<database_object_type>` in plural form to list objects of that type, and `/<database_object_type> <database_object_name>` to narrow by name. It gives `/tables` and `/tables film` as examples. The same guide describes Filter categories and a data-source scope selector.

## Implemented source behavior

| Input or boundary | Result |
| --- | --- |
| `/tables` in the Database tab | Queries table names visible to the connected MySQL/MariaDB account in the current schema, with no name term or DDL read. SQL restricts `information_schema.TABLES` to table rows before applying the 200-name inventory limit. |
| `/tables film` | Uses the same table-only SQL with `film` as a literal name fragment. Wildcard characters in the fragment remain literal. |
| Other supported plural commands | `/databases`, `/schemas`, `/views`, `/procedures`, `/functions`, `/triggers`, `/events`, `/sequences`, `/packages`, `/package-bodies`, `/columns`, `/indexes`, and `/constraints` use corresponding existing MySQL/MariaDB object kinds. Unsupported kinds for a server version return no objects. |
| Scope display | The Database-tab scope control names the current connected MySQL/MariaDB schema when the live search service supplies it. The control remains fixed to that schema; it does not claim to search All Places. |
| Result opening | The search report retains each original index and connection generation. Opening a result after a connection change is refused. An additional response check drops any object whose kind or schema differs from the request. |
| Bounds | The current service reads at most 200 object names, keeps at most 150 name results, and shows at most 120 popup rows. The footer states the popup limit. It does not enumerate files or read DDL for a kind command. |

## Remaining differences

- DataGrip can scope Search Everywhere to selected or context data sources. This implementation is limited to the current live MySQL/MariaDB schema. It does not enumerate every introspected object if the bounded inventory is larger than 200.
- DataGrip's filter categories, all supported database dialects, and the original popup presentation are broader than this implementation.
- Source tests, a build, and a separate-connection MySQL 8.4.13 / MariaDB 11.4.8 server check cover the database kind lookup. The [live check record](datagrip-kind-query-live-112.md) gives its scope. No installed-application input or screenshot comparison is claimed while the Windows session is locked.

## Checks

- `node --test test/unified-search.test.js test/search-everywhere-popup.test.js`
- Targeted `test/desktop-workbench.test.js` DataGrip Search Everywhere test
- `node scripts/build.js`
- `ROCKETBRAIN_SEARCH_KIND_LIVE=1 node --test test/search-kind-live.test.js` (owned disposable MySQL and MariaDB fixtures)
