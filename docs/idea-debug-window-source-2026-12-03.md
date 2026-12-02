# Java Debug tool window: source round

Reference: [IntelliJ IDEA 2026.3 Debug tool window](https://www.jetbrains.com/help/idea/debug-tool-window.html?keymap=primary_xwin) and [Examine suspended program](https://www.jetbrains.com/help/idea/examining-suspended-program.html). These describe session tabs and the Frames, Variables, Watches, Console, Threads and Memory areas. This implementation uses only public behavior and the Rocketbrain Java debug adapter.

## Implemented source flow

`src/java/debug-tool-vscode.js` registers a separate webview view, `rocketbrain.java.debugTool`, and a tracker for `rocketbrain-java` DAP sessions. The tracker creates a tab per session and clears paused values when the JVM resumes or exits. A paused session requests actual DAP `threads`, `stackTrace`, `scopes` and `variables` data. The selected thread and frame determine the visible variable values; late replies from an earlier stop, thread or frame are rejected. Session output is shown in the Console tab, bounded to 64 KiB.

The view has session tabs, a debugger toolbar, Frames, Variables, Watches, and Console/Threads/Memory tabs. The toolbar delegates Resume, Pause and stepping to the existing debug commands only for the selected native active session. Frame selection opens an existing source file inside the trusted workspace. A watch expression is stored for the session; it is evaluated only after the user clicks **Evaluate**, with the currently paused frame ID. The existing Evaluate Expression dialog remains available from the toolbar. The Memory area states explicitly when heap object counts are unavailable from this debug adapter.

`package.json` contributes panel container `rocketbrain-java-debug` with webview view `rocketbrain.java.debugTool`. `src/extension.js` registers `registerJavaDebugTool(vscode,{getMode:()=>workspaceMode})` after Java features for the standalone app. The Java Debug button, `Alt+5` and View > Tool Windows > Debug open that container in source. The native Java adapter and existing step keys remain in place.

## Limits and evidence

The current adapter has no verified heap histogram source, so Memory does not display IntelliJ's object counts. Watches require an explicit click; automatic evaluation and variable editing are not implemented in this view. Selecting a frame updates this view and opens its source, but native Code OSS inline values and the active stack item are not guaranteed to follow it. Console output is read-only, and the frame source jump is limited to files in the trusted workspace. Panel customization, movable panes and the full reference toolbar are still absent. This is a **partial** source implementation, not a parity claim.

`node --test test/java-debug-tool.test.js test/java-debug-tool-browser.test.js` verifies DAP snapshots, stop-generation invalidation, stale reply rejection, explicit watch evaluation, session output bounding, view structure, and actual browser DOM interaction with literal adapter text. The DAP tests use a controlled debug session. An actual IntelliJ/Rocketbrain installed UI click comparison and a live JDT debug session in this new view have not been performed.
