# Desktop 0.152.6 isolated installation review

2026-12-07. This candidate restores the original compiled Code OSS
mouse-up guard around the Java Ctrl-click execution event. The 0.152.5
installed screen showed the correct link popup but did not navigate on
Ctrl-click. This source change fixes an unconditional renderer event; the
first installed check did not navigate before its QA process closed.

| Item | Verified value |
| --- | --- |
| VSIX | 41 files, payload equality and ZIP CRCs checked; SHA-256 `8dc60c126aa11580a6cfcec97550e4080a44affb4cc43e5ab3d7b742af535686` |
| Installer | SHA-256 `bffd5164cfe75ea12586c52d4b8e7b265cd00f67d28576bcf621a723131219ed` |
| Installed Workbench | SHA-256 `a998ec8ffd81b405978963d4a527f500e0e72319bc06df3cd29304037ce4f51e` |

The installer produced an isolated QA destination without changing the
registered user installation. The installed product reports Desktop 0.152.6
and bundled extension 0.302.5. Its Workbench hash matches the package
receipt. The focused gesture and paired-record tests passed 18/18, and the
source census passed. No public release was published.

The installed GUI check used a fresh public Maven fixture with the same
`App.java` bytes as the original, a 1400 × 992 viewport and the previously
installed managed Java engine. After explicit workspace trust, selecting
`App.java` and pressing Enter opened the editor. Ctrl hover at the original
screen point (1121,238) underlined `greet` and displayed the `Greeter` method
popup. Ctrl-click at that point sent 4/4 events to the exact isolated process
but left `App.java` open with the caret on `greet`. The Java log reached JDT LS
`ServiceReady`; the hover definition request returned, while two requests
started during the click and had no result recorded before the process was
closed. The private records are `rb-01526-app-open-enter-001`,
`rb-01526-greet-hover-canonical-001`, and
`rb-01526-greet-click-canonical-001`. Original/installed hover and click
pairs were produced but remain unaccepted. The click success gate failed.

The five-minute screen-input period ended before the separate navigation
diagnostic chord and Ctrl+B comparison could be pressed. Both remain
unverified. The compiled mouse-up guard fix is retained because it restores
the upstream execution condition, but it did not restore this installed
Ctrl-click action by itself. No canonical P0 screen pair is accepted.

A second isolated run with the same installed binary and profile captured the
later outcome. The same-position Ctrl-click started a link lookup that returned
in 9 ms, then a definition action request that returned in 19,871 ms.
`Greeter.java` opened 48 ms after that result. The renderer diagnostic recorded
`gesture-execute`, `definition-command`, `definition-results`, and
`editor-opened`; no Java server error was logged during the wait. The immediate
after-click capture still showed `App.java`, so the original/installed click
pair remains unaccepted. This is a severe delay, not a permanently absent
navigation action. The private records are `rb-01526b-hover-001`,
`rb-01526b-click-001`, and `rb-01526b-diagnostic-002`.

With the caret on the same `greet` token, Ctrl+B displayed
`command 'rocketbrain.goToDeclarationOrUsages' not found` in the installed
screen (`rb-01526b-ctrlb-001`). The Startup log showed an earlier optional
tool registration failure: the project data source store rejected the
PostgreSQL credential-scope metadata key. That exception occurs before the
later navigation command registration. The source changes for this failure
and the 19 project data source keys require a new installed candidate test.
