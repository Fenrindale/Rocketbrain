# Java Ctrl+click input path audit (0.80)

## Installed builds examined

Windows Uninstall registers Rocketbrain Desktop 0.59.0 at
`D:\Rocketbrain-CodeOSS\qa-install-0590-candidate`. Its bundled extension is
0.210.0. The separate candidate at
`D:\Rocketbrain-CodeOSS\qa-install-0790-ci-fixed` bundles extension 0.230.0;
it is not the registered installation. These are installed-file observations,
not an assertion about which window a user clicked.

The 0.59 workbench bundle uses `CJo(this._editor.getOption(86), ...)` for the
editor link gesture. The 0.79 bundle uses a Java-specific Windows branch that
passes `altKey` to `CJo`, and refreshes that option when the editor model or its
language changes. In this Code OSS build, `CJo('altKey', ...)` maps the link
trigger to Ctrl. The Java-specific branch therefore fixes the case where the
user or workspace sets `editor.multiCursorModifier` to `ctrlCmd`. The current
global Rocketbrain settings do not set that option. The normal default is
`alt`, so the bundle difference alone cannot explain failure of every click.

## Input to definition result

1. The Code OSS editor link gesture recognizes Ctrl+hover/click on Windows and
   invokes its definition action. The 0.79 workbench patch also unmutes the
   no-result message for Java.
2. The Rocketbrain extension activates for Java documents. `src/java/index.js`
   registers `registerJavaDefinitionStartup` before optional Java tools. The
   selector covers file and JDT Java documents.
3. The startup provider checks mode, workspace trust, `rocketbrain.java.enabled`,
   configured engine paths, document version and cancellation. If the JDT
   definition provider is already registered, the startup provider yields so
   the JDT provider handles the same editor request. Otherwise it starts the
   engine and forwards the request to the newly registered provider.
4. The JDT language client registers its definition feature. Its middleware
   tries an active source-only index first, waits for JDT `ServiceReady` when
   necessary, then calls the language client's definition request.

The registered 0.59 extension bundle contains the startup provider, as does
0.79. The current global Java engine settings enable Java and refer to existing
JDK and server paths. Seven recent 0.59 `Rocketbrain Java.log` files contain
only the initial `stopped` entry. An earlier 0.59 log contains `running` and
`JDT LS ServiceReady`. Those logs show that one session reached readiness, but
do not show a user click or establish why the reported clicks failed.

## Verification and limit

The source-level gesture, pinned language-client provider, cold-start
forwarding and registration-order tests passed (6/6) with `node --test
test/java-definition-gesture.test.js test/java-definition-ready-lsp.test.js
test/java-definition-registration-order.test.js`. This proves those headless
contracts, not native mouse behavior.

Windows was locked during this audit. No native input was sent and no claim is
made that the registered 0.59 or isolated 0.79 application now navigates by
Ctrl+click. After unlock, use `test/java-ctrl-click-installed.cjs` against the
exact registered executable and the 0.79 candidate, recording the active Java
language, workspace mode, effective multi-cursor modifier, direct
`vscode.executeDefinitionProvider` result, Ctrl+hover link, click destination,
and Java definition-phase log. Compare both default `alt` and `ctrlCmd`
profiles. A failure before the definition provider and a failure after a JDT
request require different fixes.
