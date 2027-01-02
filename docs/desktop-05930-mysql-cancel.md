# Desktop 0.593.0: Cancel ends the statement of MySQL and MariaDB on the server

Until now Cancel Running Statements closed the connection of a MySQL or MariaDB console. The server noticed that only later: in a test `select sleep(60)` went on for about five seconds, and the console refused its next statement until Reconnect Console Session. Now the statement ends on the server and the console stays connected, as with PostgreSQL.

## What Cancel does

| | |
| --- | --- |
| The statement | Rocketbrain sends `KILL QUERY` over a second connection of the same user. That connection is closed right afterwards. |
| The session | It keeps its connection, its open transaction, its temporary tables and its variables. The next statement can be run at once. |
| Statements that wait behind it | They are not run. |
| A script | It stops at the statement that was cancelled. The statements after it are not run. |

- The server takes back what the cancelled statement had changed. The changes that the transaction made before it stay in the transaction, to be committed or rolled back.
- A table without transactions, such as one of MyISAM, may keep a part of a cancelled write. The message says so.
- A write that was done before the server heard of the cancellation is shown as done.
- COMMIT, ROLLBACK and START TRANSACTION are not interrupted. Cancel during one of them closes the connection, as before.

While a statement runs, Close Session and Deactivate ask to cancel or finish it first, as before. Closing the window ends it on the server in the same way, and waits at most two seconds for it.

Deactivate could turn grey on a connected data source when a statement ended, and came back only when another row was chosen. Now it stays as long as there is a connection.

## Where the connection is closed after all

- When the server takes no second connection, or does not allow the user to end the statement.
- When the statement has not ended five seconds later. Some statements, such as a long `ALTER TABLE`, look for a cancellation only now and then.

The message then says that the statement may still run on the server. After a write its outcome is not known: look at the table before you run it again. Reconnect Console Session connects the console again.

A statement that runs into the time limit of its console still loses its connection.

## Not compared

DataGrip uses the driver of MySQL for this, which sends `KILL QUERY` too. Its message was not seen, and the text here is that of Rocketbrain.

## Tests

- `test/mysql-cancel.test.js`: the session, a waiting statement, a write that was done, a refused `KILL QUERY`, a connection that is closed and a script, with a stand-in for the server.
- `test/explorer-selection.test.js`, `test/late-table.test.js`: Deactivate while the tree is drawn again.
- `test/mysql-cancel.integration.test.js`: the same on real servers, where the list of processes tells what still runs. It was run with MySQL and MariaDB and needs a disposable server, so it is skipped elsewhere.

## Installed build

This version is published together with 0.597.0. In the isolated installation of the [Windows x64 build 53267265770](https://github.com/Fenrindale/Rocketbrain/actions/runs/53267265770), with a real MySQL 8.4 server, **19 checks** passed: a running statement that Cancel ends on the server, the console that goes on with the same connection, its variable and its uncommitted work, Deactivate, which asks for the end of a statement first and then leaves nothing of the console on the server, and a window that ends its statement when it closes.
