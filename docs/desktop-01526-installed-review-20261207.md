# Desktop 0.152.6 isolated installation review

2026-12-07. This candidate restores the original compiled Code OSS
mouse-up guard around the Java Ctrl-click execution event. The 0.152.5
installed screen showed the correct link popup but did not navigate on
Ctrl-click. This source change fixes an unconditional renderer event; its
installed navigation result was checked directly and still fails.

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
