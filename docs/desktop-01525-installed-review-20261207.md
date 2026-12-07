# Desktop 0.152.5 isolated installation review

2026-12-07. This candidate restores native Desktop routing for Project and
DataGrip keys filtered from bundled extension contributions. It canonicalizes
local Java definition paths across Windows short aliases while rejecting
workspace escape and links. Maven import now records which Eclipse metadata
JDT created, keeps user metadata visible, and requires explicit review plus a
verified backup when existing settings may be changed.

| Item | Verified value |
| --- | --- |
| VSIX | 41 files, payload equality and ZIP CRCs checked; SHA-256 `bcb054bef503e9724302e45d2ef9e44fdf9fe749f098f0f54f874220707781a4` |
| Installer | SHA-256 `758a5caf3a25e0369d6727f630d1615ca32153609592a160eef2c713a96405a0` |
| Installed Workbench | SHA-256 `96a9b4cce15b4833e5e1a3fbd3168e2e8c51aada8be22df99a05ab58205a4004` |

The candidate was installed in a separate QA destination. The installer
verified that the registered user installation and shortcuts did not change.
The installed product reports Desktop 0.152.5 and bundled extension 0.302.4;
its Workbench hash matches the package receipt.

The focused keyboard, Java navigation, Maven metadata, project import and
Project view run reported 93 passed, one environment-only Windows 8.3 alias
skip, and zero failures. The broader targeted metadata/import run reported
96 passed, one environment-only alias skip, and zero failures. The source
census and 5,135-file public worktree audit passed. Public GitHub CI is
running. No public release was published.

The installed GUI check used the public `java-navigation-sample-152` Maven
fixture, a fresh profile pointing to the previously installed managed Java
engine, and the same 1400 × 992 window bounds as the original IntelliJ
observation. The Java log reached JDT LS `ServiceReady`. The Project tree
expanded, and pressing Enter on selected `App.java` opened the editor. At the
original screen position (1121,238), Ctrl hover underlined `greet` and showed
the `Greeter` / `public String greet(String name)` popup. The subsequent
Ctrl+click at that exact point left `App.java` open with the caret on the call;
it did **not** open `Greeter.java`. The click dispatched 4/4 input events to
the exact QA window. JDT returned a nonempty definition result in the Java
log, so the installed navigation failure is after, or concurrent with, the
provider response. The private records are
`rb-01525-app-open-enter-001`, `rb-01525-greet-hover-canonical-001`, and
`rb-01525-greet-click-canonical-001`. The QA process was closed before the
five-minute screen-input period ended.

The same-input hover and click pairs were packaged for manual review and
remain unaccepted. The evidence comparator initially rejected equivalent
UTC fractional-second spellings; that comparator was corrected and the pair
records were produced without changing the sealed input records. The observed
click outcome fails the canonical success gate. No P0 navigation pair is
accepted.

The first metadata scan remains synchronous. The review measured about
1.16 seconds for initial inspection and 2.24 seconds to capture provenance
in the integration worktree. Large project responsiveness requires installed
measurement. A settings-bearing Maven project can proceed only after its
existing metadata is reviewed and backed up; the installed review dialog and
later restart behavior also need direct screen verification.
