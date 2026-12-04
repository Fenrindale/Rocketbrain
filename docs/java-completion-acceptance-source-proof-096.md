# Java completion Enter and Tab acceptance, source proof

Date: 2026-12-05. Scope: additional Java candidates shown by the second and third `Ctrl+Space` invocation. This is a clean-room implementation based on public behavior documentation, Rocketbrain code, and the pinned open-source Code OSS commit `e646868227c3e3a9e3f24277c8c7220be42c0be7`.

The [IntelliJ IDEA completion documentation](https://www.jetbrains.com/help/idea/auto-completing-code.html) says Enter inserts a candidate before text to the right of the caret, while Tab replaces that text. The pinned [Code OSS suggest controller](https://github.com/microsoft/vscode/blob/e646868227c3e3a9e3f24277c8c7220be42c0be7/src/vs/editor/contrib/suggest/browser/suggestController.ts) normally routes both keys through `acceptSelectedSuggestion`. Its extension API does not pass the key to a completion item's command.

Rocketbrain now patches only that pinned Code OSS source or verified compiled bundle. Tab invokes a separate native suggestion command with the same focused suggestion precondition as the original Tab binding. The controller passes `tab` to a completion item command only when its ID is `rocketbrain.java.acceptExpandedCompletion`. Normal JDT and other providers keep the same effective insertion behavior and command arguments. No extension-wide Tab interception, suggestion focus guessing, or modification of snippet and indentation bindings is used.

The Rocketbrain command retains its source, caret, target version, runtime identity and binary index checks. Enter replaces the typed prefix through the caret; Tab replaces the full current Java identifier. The additional candidate still requests an empty native insertion so these checks run before its source edit.

Evidence: the pinned TypeScript source SHA-256 is `d2f84cdf99096869d13b0d73454061c132f9ba5a0fe46602826ffeca98a56720`; the pinned compiled bundle SHA-256 is `8d84032a329de378286c48b1524a126eb080b96b45ef5cf300c62f85884a1fd5`. Both patched forms parse. The complete compiled workbench patch ran against an untouched base bundle. Focused tests exercised Enter with right-hand text, Tab replacement, stale source rejection, and ordinary JDT command argument passthrough; the extension build passed.

Installed UI behavior remains unmeasured because Windows was locked during this change. The existing runtime JDT fixture tests were skipped without their local runtime configuration. This proof does not claim parity for JDT-provided candidates or other completion modes.
