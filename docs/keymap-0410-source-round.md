# Windows keymap: 0.41 source round

This round targets five documented IDEA and DataGrip default actions. It does not establish installed-build or same-condition reference verification.

| Key | Focus | Implemented effect | Source test |
| --- | --- | --- | --- |
| Ctrl+Shift+F10 | Java editor in IDEA mode | Discover the test at the caret and run its exact compiled selector; report an unmatched test instead of launching a main class | `java-context-launch.test.js` |
| Ctrl+Alt+Shift+G | Connected MySQL/MariaDB node in DataGrip Explorer | Capture selected table or visible schema DDL and copy generated SQL to clipboard | `database-explorer-context.test.js`, `schema-ddl-export.test.js` |
| Ctrl+Alt+Shift+B | Same | Create a source query console and insert the generated SQL without executing or saving it | Same |
| Ctrl+Shift+F5 | Same | Reload the active database's complete metadata through `refreshSchema` | `database-explorer-context.test.js` (routing); the existing catalog refresh tests cover the underlying refresh path |
| Ctrl+D | Selected saved source in DataGrip Explorer | Duplicate the saved profile with a new identity, then open its editor | `data-source-dialog-session.test.js`, `connection-profiles.test.js` |

The Java and DataGrip Ctrl+Shift+F10 bindings are separated by mode and editor/tree focus. DataGrip Ctrl+D is limited to a selected source and does not replace editor duplicate, DB Files console duplicate, or SCM diff. DDL and forced refresh currently operate on the active connected MySQL/MariaDB source. Other providers and inactive sources remain outside these command paths.

Official references: [IDEA Windows default keymap](https://www.jetbrains.com/help/idea/2026.3/reference-keymap-win-default.html?keymap=primary_default_for_windows), [IDEA tests](https://www.jetbrains.com/help/idea/2026.3/performing-tests.html?keymap=primary_default_for_windows), [DataGrip Windows default keymap](https://www.jetbrains.com/help/datagrip/2026.3/reference-keymap-win-default.html?keymap=primary_default_for_windows), [DataGrip Explorer](https://www.jetbrains.com/help/datagrip/2026.3/database-explorer.html?keymap=primary_default_for_windows).
