# DataGrip result Window mode: bounded implementation

## Source contract

- [DataGrip Output and Results](https://www.jetbrains.com/help/datagrip/output-and-results.html) places **Move focus to the tool window in window mode** under Database > Query Execution > Output and Results. It says the option changes focus after statement execution only when the selected tool window has `View Mode > Window`.
- [DataGrip tool windows](https://www.jetbrains.com/help/datagrip/tool-windows.html) documents a tool window header options menu for view mode and position. The exact result window geometry and all Services subpanes have not been reobserved in the installed application while Windows is locked.
- [Code OSS webview service](https://github.com/microsoft/vscode/blob/main/src/vs/workbench/contrib/webview/browser/webview.ts) provides an overlay that can claim an auxiliary window and anchor to a placeholder without reparenting a live DOM node.

## Implemented scope

- The Database Output tool button context menu now offers `View Mode > Dock Pinned | Window`. Window opens one Code OSS auxiliary host with a result webview; the old docked result view is hidden after the new webview is ready. The same result state is used when results are configured for Database Output or Services.
- The nested Output and Results page stages, applies, and cancels the focus option. Automatic query display preserves SQL editor focus when unchecked and focuses the result window when checked. Explicit user activation focuses the window.
- Grid draft snapshots are bounded and retained in the extension record. Window close, reopening, and Dock mode handoff restore the pending draft. A late draft message from a closing window can still update the record; a resumed draft rejects later stale clears. A draft too large to transfer blocks entering Window mode. Query cancellation remains attached to its result record when the window closes.
- Existing table session checks retain the original database object, connection epoch, and server model ID. A retained draft cannot submit against a replacement connection.

## Verification boundary

- Source tests cover both result locations, focus policy, settings Cancel/Apply, window open/close and single host ownership, draft recovery, late messages, running-query cancellation, and stale connection rejection.
- No original DataGrip code, binary or asset was inspected. Installed DataGrip/Rocketbrain window shape, OS focus, manual closure and MySQL/MariaDB live grid handoff remain unverified pending an unlocked Windows session and disposable live fixture run. Services' other subpanes remain in the main workbench when results use the auxiliary host, so complete Services tool window parity is still open.
