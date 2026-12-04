# Java Ctrl+click source and installed-file audit

Date: 2026-12-05. Source base: `0082439f`. This audit does not close the reported native mouse failure.

## Input chain

| Gate | Current evidence | Remaining proof |
| --- | --- | --- |
| Java file language | The isolated 0.92.0 installation includes Code OSS's built-in Java language contribution for `.java` and `.jav`. The bundled Rocketbrain extension is 0.243.0 and activates on Java language. | Confirm the clicked editor's active language in the user's installed session. |
| Windows Ctrl gesture | `desktop/patch-workbench.cjs` makes Java use Code OSS's `altKey` multi-cursor option, which maps the definition link gesture to Ctrl on Windows. The isolated 0.92.0 workbench bundle contains this branch and its model-language refresh. The same branch is absent from the registered 0.59.0 bundle per the [0.80 audit](java-ctrl-click-input-audit-080.md). | Press Ctrl and click a method in the exact installation and profile the user runs; record the hit target, hover link, and active editor afterward. |
| Editor definition action | The isolated 0.92.0 Code OSS bundle checks for a definition provider on the model, then executes a fresh definition action on a modified click. Its Java no-result message is enabled. | Verify that an actual click reaches this action; static bundle inspection cannot prove a mouse event arrived. |
| Rocketbrain startup provider | `src/java/startup.js` registers for local and JDT Java documents before optional Java tools. It starts the language server for a cold request and forwards the request to the newly registered JDT provider. A ready JDT provider handles its own request. The installed extension bundle contains this registration path. | Capture the `definition request`, `provider-ready` or `forwarded` phase from the active extension host log. |
| JDT result | `src/java/index.js` waits for `ServiceReady`, checks document/version/trust, and asks JDT for the definition. The local source fallback is tried first when active. Existing [large project observations](java-large-project-navigation-verification-20261203.md) recorded successful native clicks in isolated 0.37.0 and 0.38.0 builds. | Recheck the user's project and exact installed version. A prior success in a different build does not explain the present failure. |

## Result

The four focused source suites passed 26/26 tests: gesture option refresh, pinned language-client provider registration, cold-start forwarding, registration order, readiness, and blocked-state feedback. The isolated 0.92.0 installed files contain the expected gesture and provider code. No deterministic source defect was reproduced, so this audit makes no speculative navigation change.

The 0.92.0 build is an isolated QA installation. The Windows registered installation was 0.59.0 at the last installed-file check. The user's actual active window, effective settings, Java project import state, click hit target, and definition result remain unobserved. Windows unlock has not been confirmed for this audit; no GUI input was sent. Run `test/java-ctrl-click-installed.cjs` against the exact installation and an isolated profile after unlock, then investigate the first failing gate rather than treating a source test as user-visible parity.
