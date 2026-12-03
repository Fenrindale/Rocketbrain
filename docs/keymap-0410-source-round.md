# Windows keymap: 0.41 source round

This round targets five documented IDEA and DataGrip default actions. It does not establish installed-build or same-condition reference verification.

| Key | Focus | Implemented effect | Source test |
| --- | --- | --- | --- |
| Ctrl+Shift+F10 | Java editor in IDEA mode | Discover the test at the caret and run its exact compiled selector; report an unmatched test instead of launching a main class | `java-context-launch.test.js` |
| Ctrl+Alt+Shift+G | Connected source or table in DataGrip Explorer | Source copies visible schema DDL; table copies that table's server CREATE definition without stored programs or other tables | `desktop-keyboard-defaults.test.js`, `database-explorer-context.test.js`, `schema-ddl-export.test.js` |
| Ctrl+Alt+Shift+B | Connected table in DataGrip Explorer | Create a query console and insert that table's server CREATE definition without executing it; source selection has no key action | Same |
| Ctrl+Shift+F5 | Connected source in DataGrip Explorer | Reload the active database's complete metadata through `refreshSchema` | `database-explorer-context.test.js` (routing); the existing catalog refresh tests cover the underlying refresh path |
| Ctrl+D | Selected saved source in DataGrip Explorer | Open a numbered `[2]` duplicate draft in Data Sources and Drivers; Cancel discards it, Apply persists it without copying the password | `data-source-dialog-session.test.js`, `desktop-workbench.test.js` |

The Java and DataGrip Ctrl+Shift+F10 bindings are separated by mode and editor/tree focus. DataGrip Ctrl+D is limited to a selected source and does not replace editor duplicate, DB Files console duplicate, or SCM diff. Source schema export remains available through its existing command. Table G/B read the selected server CREATE definition, including its indexes and foreign keys, without adding attached triggers. They guard the selected schema against the live catalog. Other providers and inactive sources remain outside these command paths. This SQL is equivalent in scope to the observed DataGrip action; its formatting and console title have not been matched byte for byte.

Official references: [IDEA Windows default keymap](https://www.jetbrains.com/help/idea/2026.3/reference-keymap-win-default.html?keymap=primary_default_for_windows), [IDEA tests](https://www.jetbrains.com/help/idea/2026.3/performing-tests.html?keymap=primary_default_for_windows), [DataGrip Windows default keymap](https://www.jetbrains.com/help/datagrip/2026.3/reference-keymap-win-default.html?keymap=primary_default_for_windows), [DataGrip Explorer](https://www.jetbrains.com/help/datagrip/2026.3/database-explorer.html?keymap=primary_default_for_windows).
