# DataGrip cell quick actions, bounded implementation

Source for the intended placement and route: [DataGrip 2026.3 Cells](https://www.jetbrains.com/help/datagrip/2026.3/cells.html) and [Data Editor and Viewer settings](https://www.jetbrains.com/help/datagrip/2026.3/settings-tools-database-data-views.html). This is a documentation based clean-room implementation. The installed DataGrip window was locked during this work, so no original-app visual observation or installed Rocketbrain click test is claimed here.

## Implemented

- Selecting a grid cell shows a small toolbar immediately below the cell when a supported action exists. First-row initialization does not summon it. Selection change, scrolling, rerender, context menu, outside click, and Escape dismiss it.
- `Related Rows` uses the existing row identity route for a captured model row in read-only browsing. `Open URL` appears only for an HTTP or HTTPS cell value. `Open File URI` appears only for a local Windows `file:///C:/...` value. A pending draft, review, active edit, or inserted row suppresses link actions.
- `More > Customize This Toolbar` opens **Settings > Appearance & Behavior > Menus and Toolbars > Quick Actions Popup Toolbar**. Its three checkboxes control the action slots. **Settings > Database > Data Editor and Viewer** controls popup visibility and whether the Customize entry appears. `More > Disable This Toolbar` turns off the visibility setting. All Settings controls use the existing staged Apply, OK, and Cancel behavior.
- The host validates the live result, trusted workspace, current result revision, captured row identity, column, model and window before acting on a link. It derives the URI from the captured cell rather than from webview message data, rejects credentials and unsupported protocols, and routes local files through `revealFileInOS` instead of webview navigation. Nothing opens until the user clicks an action.

## Boundaries

- Quick actions are currently limited to Related Rows, HTTP/HTTPS URL, and local Windows file URI. The original product's full context action registry and user-created action groups are not implemented.
- A cell with no supported action has no popup. The main Settings dialog still offers the visibility and customization controls.
- URL/file actions are unavailable while the workspace is untrusted. Local file URIs with remote hosts, query, fragment, or NUL escapes are not accepted.
- Verified headlessly with Playwright DOM interactions, host message tests, Settings Apply/Cancel tests, and extension build. Visual appearance against installed DataGrip and the installed Rocketbrain app remains pending unlocked desktop access.
