# DataGrip Documentation tool window: bounded SQL editor implementation

## Reference contract

The [DataGrip 2026.3 Documentation tool window guide](https://www.jetbrains.com/help/datagrip/2026.3/documentation-tool-window.html) describes opening the window by pressing Ctrl+Q twice, Back and Forward navigation, Edit Source (F4), auto-update from source, closing tabs, and moving or resizing the tool window. The [reference information guide](https://www.jetbrains.com/help/datagrip/2026.3/viewing-reference-information.html) distinguishes quick documentation from the pinned window. [Database Explorer documentation](https://www.jetbrains.com/help/datagrip/2026.3/database-explorer.html) also describes Ctrl+Q for a selected database object.

This is a source-level implementation of the `DG-UIREF-SCREEN-104-DOCUMENTATION_TOOL_WINDOW` candidate. The original and installed application could not be operated during this slice because the Windows session was locked. No visual or input parity claim follows from these source tests.

## Implemented in this slice

| Context or control | Source behavior |
| --- | --- |
| SQL editor Ctrl+Q twice | First press uses the existing quick hover. The second press, while the hover is visible, opens the Documentation tool window in DataGrip mode. |
| View > Tool Windows and side rail | `Documentation` opens the native panel view container; the existing View menu derives its tool entries from registered mode actions. Code OSS view movement and layout snapshots include the container. |
| Documentation body | Uses the existing SQL hover metadata for the current caret. It renders an escaped text copy and shows an empty prompt when no SQL documentation is available. No new database query is issued. |
| Navigation and pinned pages | Back and Forward traverse the 32-page session history. Keep preserves up to eight pages that can be selected or closed individually. Close All clears the pages and keeps an empty window. |
| Source and following | Source/F4 returns to the SQL document only while its captured version is current. Auto-update from Source is opt-in and persisted as an application setting. |
| Untrusted workspace | The command does not capture or navigate to source when the workspace is untrusted. The webview uses a restrictive CSP and escaped content. |

## Still open

- Documentation from a selected Database Explorer object or result-grid cell value.
- Popup-first preference and any separate quick-documentation popup configuration.
- Source links inside the documentation body, font control, and exact original placement or resize behavior.
- Installed-application key presses and visual comparison after Windows unlock.

## Source checks

- `node --test test/sql-documentation.test.js test/sql-vscode.test.js test/desktop-keyboard-defaults.test.js`
- `node --test test/desktop-workbench.test.js`
- `node scripts/build.js`
