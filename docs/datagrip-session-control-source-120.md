# DataGrip session control: 0.120 source and live check

The [DataGrip Sessions reference](https://www.jetbrains.com/help/datagrip/managing-connection-sessions.html) defines three explicit client distribution modes: one shared connection including introspection, one shared client connection plus a separate introspection connection, and a dedicated connection for each client. Its setting is under Data Sources and Drivers > Options > Connection settings. The Apply Changes dialog offers No to retain connected sessions and Yes to disconnect them.

Rocketbrain now stores the selected mode per MySQL/MariaDB source. A source without a saved mode keeps the earlier console/table-per-session behavior under an internal `legacy` marker; it is not silently treated as DataGrip's dedicated default. The profile editor exposes the three modes on its Options tab. Changing the mode for a connected source asks for No or Yes. No keeps the current runtime mode and shows the pending mode in Services until reconnect. Yes reviews active transaction risk, disconnects that source, and requires a new connection before clients use the saved mode. A failed profile save after disconnection reports that the sessions have already closed.

The session owner is selected in `src/db/session-control.js` and used by the MySQL/MariaDB service, active SQL documents, table data tabs, and saved-profile consoles. When a saved source is also the active catalog, its shared console uses the active catalog's service. Single shared metadata reads use that same owner; nested metadata reads run within the current serialized owner operation, while unrelated callers remain queued. Closing a table data tab leaves a shared owner and its open transaction intact.

## Verification and limits

- Unit, profile, Services, and headless Chromium Options click/submit tests cover normalization, profile export format 11, Apply Changes decisions, pending mode, owner routing, and queue reentrancy.
- `ROCKETBRAIN_DB_SERVICES_LIVE=1 node --test test/session-control-live.test.js` exercises disposable MariaDB and MySQL servers: server connection IDs by mode, transaction state through introspection, explicit reconnect, No/Yes behavior, active catalog plus saved console plus table ownership, and shared table close while a transaction is active.
- This source check does not establish visual or click parity with the installed DataGrip and Rocketbrain applications. Internal-session visibility settings, restored empty sessions after restart, and all non-MySQL/MariaDB providers remain separate contracts.
