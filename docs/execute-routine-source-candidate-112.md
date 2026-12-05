# Execute Routine source candidate (0.112)

Candidate: DG-REQ-CAND-109-EXECUTE-ROUTINE-DIALOG. This is a source and owned-server implementation record, not paired installed-input acceptance.

## Official behavior used

- DataGrip 2026.3: a stored function row offers **Run Function**. **Execute Routine** accepts required parameter values and runs on **OK**. **Run from** can optionally select a file or console. [Run queries](https://www.jetbrains.com/help/datagrip/2026.3/run-a-query.html#run-stored-procedures)
- The Database Explorer action table places **Run Function or Run Procedure** on function or procedure elements. [Database Explorer](https://www.jetbrains.com/help/datagrip/2026.3/database-explorer.html)
- MySQL and MariaDB both describe function return metadata at ordinal 0 and input parameters starting at 1. [MySQL PARAMETERS](https://dev.mysql.com/doc/refman/8.4/en/information-schema-parameters-table.html), [MariaDB PARAMETERS](https://mariadb.com/docs/server/reference/system-tables/information-schema/information-schema-tables/information-schema-parameters-table)

## Implemented path

An introspected function or procedure in the active MySQL/MariaDB schema has a separate Explorer context action. The selected row is checked against the current source and its schema. The function path loads its server definition, signed account and role, return and input metadata, and SQL access declaration. The central dialog displays the object, parameter inputs, explicit SQL NULL choices, and a read-only SQL preview. Cancel and Escape leave the database untouched. OK binds typed values to a dedicated invocation session. Function calls run in a read-only transaction, require one scalar result, check the definition before and after, roll back, and open the scalar grid. A procedure uses the existing reviewed invocation path and opens its first result or output parameters when present. An expired or changed review is rejected.

Provider scope is MySQL and MariaDB. No function action is contributed to other providers. Function signatures with unsupported return/input types are refused. Functions declared MODIFIES SQL DATA are refused by this read-only path. The dialog does not implement the optional **Run from** destination selector because the current isolated execution service has no safe way to bind the reviewed invocation to an arbitrary existing console session.

## Checks

- Source build: `node scripts/build.js` passed.
- Focused source tests: `node --test test/routine-call.test.js test/database-explorer-context.test.js test/desktop-workbench.test.js` passed, 339/339.
- Explorer-to-dialog cancel, typed input and scalar result handling: `node --test test/routine-call-vscode.test.js` passed, 1/1.
- MySQL 8.4.13 owned fixture: scalar BIGINT result `9007199254740993`, rollback status, and changed-definition rejection passed, 1/1.
- MariaDB 11.4.8 owned fixture: the same exact scalar result, rollback status, and changed-definition rejection passed, 1/1.

The installed original DataGrip and Rocketbrain GUI were not used. The candidate needs paired mouse/keyboard and dialog geometry/results inspection after Windows is unlocked.
