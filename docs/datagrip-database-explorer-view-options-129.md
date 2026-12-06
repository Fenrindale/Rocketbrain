# Database Explorer View Options — Desktop 0.127 source candidate

This change follows the public [DataGrip 2026.3 Database Explorer documentation](https://www.jetbrains.com/help/datagrip/2026.3/database-explorer.html) and the local gap record in `view-options-flow-gap-128.md`. It does not use JetBrains source code. The native `View Options` action in the Database Explorer toolbar opens a menu anchored to that button; the Workbench catches that action before the extension command's fallback Quick Pick.

| Menu path | Implemented behavior | Scope |
| --- | --- | --- |
| Filter → object types reported by the connected source | Check marks stage a visible-kind filter; clicking the Explorer applies it to its tree, while Escape or clicking elsewhere discards it. The set is stored for the current connection. | Active MySQL/MariaDB source and its selected catalog schemas. |
| View in Groups → Schema Objects | Switches between kind folders and a flat, sorted object list. | Active MySQL/MariaDB source and selected catalog schemas. |
| Show Elements → All Namespaces | Shows account-visible uninspected schemas as gray rows without introspecting them. | Existing MySQL/MariaDB catalog behavior. |
| Show Elements → Empty Groups | Hides kind folders with no objects; active table/view counts and catalog first pages are checked. | Active MySQL/MariaDB source and selected catalog schemas. |
| Node Details → Comments Instead of Details | Shows observed table/column comments instead of the previous table/column detail text where comments exist. | Active MySQL/MariaDB metadata. |
| Node Details → Schema Refresh Time | Shows the observed metadata capture time in the local date/time format on the active schema row; missing or invalid timestamps are omitted. | Active MySQL/MariaDB metadata. |

Options only appear in the menu when the connected MySQL/MariaDB catalog can supply them. The Filter object-kind list comes from that source, rather than a hard-coded list. A fallback nested Quick Pick exists for a host that does not expose the toolbar click to the Workbench. Other provider trees retain their existing behavior; this change does not claim a cross-provider View Options implementation.

The shared Database Explorer also opens the same anchored toolbar menu when its right-hand tool window is active in Java mode. The DataGrip-only single-title layout remains limited to Database mode.

The remaining DataGrip branches described by the public documentation, including additional grouping and sorting modes, all Show Elements/Node Details variants, and provider-specific kinds or formatting, are **unsupported** here. We have not treated them as implemented menu items. The source tests exercise the menu location, its hierarchy, staged Filter application/cancel, persistence, stale connection guards, and visible tree results. The original and Rocketbrain installed applications have not been run through paired input for this candidate while Windows remains locked.
