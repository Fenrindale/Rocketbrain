# Java Quick Documentation: source scope

The saved [IntelliJ workflow inventory](idea-functional-inventory-20261202.md) and [editor popup gap](java-editor-popup-gap-20261203.md) describe `Ctrl+Q` at a Java symbol as an editor adjacent popup, followed by another `Ctrl+Q` or a popup action that opens a dockable Documentation tool window. This change uses those clean room notes. The original installed IDEA screen and Rocketbrain installed build were not observed in this pass.

## Implemented route

- In a trusted local Java or Kotlin editor, the first `Ctrl+Q` checks the current JDT or Kotlin language provider result, then asks Code OSS for its native editor hover at the caret. That uses the host's popup focus, Escape dismissal, and resizing behavior. It no longer opens the read only Webview editor tab for this key.
- While that hover is visible, a second `Ctrl+Q` opens the bottom Documentation tool window. The unchanged normalized JDT result is reused; moving the caret requests fresh information. Source edits invalidate cached content. The bottom tool button, View > Tool Windows, and Code menu expose the window/action independently.
- The docked view renders bounded plain text with scripts, command URIs, and local resources disabled. Java completion and intention menus keep their existing `Ctrl+Q` routes.

## Remaining observation and implementation gaps

- The original popup button that transfers to the tool window, popup links, source jump, pin/history, automatic documentation, and completion candidate documentation have no matching interaction here. The host hover may format documentation differently from the docked JDT view.
- DataGrip, non Java editors, and other hover contexts still follow their existing host key route. The second key depends on the Code OSS `editorHoverVisible` context being true while the editor remains selected.
- Source tests cover key dispatch guards, reuse and invalidation, literal HTML rendering, and the Java rail. They do not prove installed keyboard, hover focus, Escape, or resizing parity. Actual provider tests are skipped without the independent Java/Kotlin test configuration.
