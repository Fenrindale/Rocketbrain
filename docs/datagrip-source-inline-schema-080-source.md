# DataGrip source row and schema selector: 0.80 source slice

The paired DataGrip 2026.3 screen shows `N of M` at the right side of the data-source row as a separate control. The Rocketbrain 0.42 installed screen instead showed a separate child row. The current source had moved the count onto the source row but bound schema selection to the entire row, so selecting or expanding the source also opened the schema picker.

This source change removes the active source row command, including an inherited Connect command when no console session exists. It assigns the active MySQL/MariaDB source its own tree context and places **Manage Shown Schemas** as an inline action on that row. Other source actions retain active and inactive context coverage; Connect stays on inactive rows. The existing guarded action routes the active source to the catalog selector and preserves the inactive source fallback.

The VS Code tree API renders `N of M` as description text and the action as an icon. The count text itself is not an independent hit target, and the icon may be hover dependent. Popup position, focus, keyboard flow, and the Data Sources and Drivers > Schemas linkage still require a paired original and installed interaction. Do not count this as DataGrip UI parity or an installed acceptance gate.

Source verification: `node --test test/database-explorer-context.test.js test/desktop-extension-profile.test.js` passed 25 tests. The tests check active source row command removal both with and without a console session, inactive Connect preservation, and the new inline contribution. Native input remains pending until Windows is unlocked.
