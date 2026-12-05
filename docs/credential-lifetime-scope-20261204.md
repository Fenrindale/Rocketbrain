# Database password storage periods

The [DataGrip Data Sources and Drivers reference](https://www.jetbrains.com/help/datagrip/data-sources-and-drivers-dialog.html) defines four Save choices: Never prompts on each connection, For session retains a password until that data source is disconnected, Until restart retains it for the current application run, and Forever uses password storage across runs. The [VS Code extension API](https://code.visualstudio.com/api/references/vscode-api) defines `env.sessionId` as a value that changes when the editor is started.

## Implemented scope

| Source | Never | For session | Until restart | Forever |
| --- | --- | --- | --- | --- |
| MySQL, MariaDB | Password requested by the connection UI on every connection | Kept in extension-host memory; removed after source disconnect | SecretStorage envelope bound to `vscode.env.sessionId` | SecretStorage |
| PostgreSQL | Password requested by the connection UI on every connection | Kept in extension-host memory; removed on JDBC profile close | SecretStorage envelope bound to `vscode.env.sessionId` | SecretStorage |
| SQL Server, Oracle, H2, SQLite, DuckDB, custom JDBC | Existing Never-only connection flow | Unavailable | Unavailable | Unavailable |

For the first three sources, the selected storage period remains in profile metadata, but the password never enters the profile or credential-free export. The Until restart envelope stores the editor session ID and password in SecretStorage. A fresh extension host can reuse it when `env.sessionId` is unchanged. A changed session ID causes the old envelope to be deleted on initialization or next access and requires password entry. Applying a new storage period or removing the source also deletes superseded secrets.

The MySQL/MariaDB Data Sources dialog and PostgreSQL dialog pass the selected period to their adapters. MySQL/MariaDB source disconnect through Database Explorer, including Ctrl+F2, Services, and the ordinary disconnect command clears the For session value after its last active catalog or dedicated console closes. A successful dedicated console open retains the temporary credential; a failed open does not. Changing SSH, TLS, or authentication identity requires a new credential. PostgreSQL profile close and successful switches to another JDBC source clear the previous For session value. A PostgreSQL connection with an overridden user name requires a separate password and does not replace the configured account's stored credential.

## Verification and remaining boundaries

`test/credential-lifetime.test.js`, `test/connection-profile-disconnect-event.test.js`, and the PostgreSQL adapter tests check each storage period, direct and source disconnect, dedicated consoles, overridden users, extension-host recreation with the same session ID, a new session ID, stale-secret deletion, no plaintext in profile state, and rollback of a failed PostgreSQL policy change. Existing connection-profile and central dialog tests also pass.

These are isolated backend tests. A Windows installed-app run must still confirm that Rocketbrain's `vscode.env.sessionId` remains stable through an extension-host reload and changes on full app restart, and that every visible disconnect control reaches the matching expiration hook. The VS Code API describes an editor session; behavior across multiple Rocketbrain windows has not been observed. Live database connections for these four policies have not been rerun in this slice. All other database families remain outside the password-lifetime implementation.
