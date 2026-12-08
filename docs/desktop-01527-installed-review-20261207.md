# Desktop 0.152.7 isolated installation review

2026-12-07. This candidate registers the Ctrl+B declaration action before
optional database tools, adds explicit support for all 19 project data source
metadata keys used by the current adapters, and includes opt-in Java definition
transport timing diagnostics. The earlier installed 0.152.6 candidate took
19,871 ms to complete a Ctrl-click definition request and did not register the
Ctrl+B command because an unsupported PostgreSQL metadata key aborted later
tool initialization.

| Item | Verified value |
| --- | --- |
| VSIX | 41 files, payload equality and ZIP CRCs checked; SHA-256 `e9095bdded02a78c7f792f546458f3b405ca27d8df60ebd311869eedd44b684b` |
| Installer | SHA-256 `c6fd9d091b1af1aacb129e3ee6d164628ae66b1be840eec8414ec485f126f39f` |
| Installed Workbench | SHA-256 `a998ec8ffd81b405978963d4a527f500e0e72319bc06df3cd29304037ce4f51e` |

The installer completed in a separate QA directory without changing the
registered user installation. The installed extension reports 0.302.6 and
contains the Ctrl+B activation event and command contribution. Focused Java
navigation, project data source, password-store, extension fallback and keymap
tests passed.

The installed GUI check reused the isolated public Maven fixture, 1400 × 992
window and Temurin 25.0.5.1+2/JDT LS 1.63.0 engine settings. With the caret
on `App.java` line 6's `greet` call, Ctrl+B opened `Greeter.java` line 4. The
opt-in trace recorded one definition request from middleware entry through LSP
send, response and provider return in 27 ms. It showed no missing-command
toast. The private record is `rb-01527-ctrlb-001`.

After returning to `App.java`, Ctrl hover at the original reference screen
point (1121,238) showed the `Greeter` signature popup. Ctrl-click at the same
point sent 4/4 input events and opened `Greeter.java` line 4. Its link lookup
and actual navigation request each received an LSP response in 7 ms. The
renderer trace reached `gesture-execute`, `definition-command`,
`definition-results`, and `editor-opened`; the last transition took about
47 ms. The private records are `rb-01527-hover-001`, `rb-01527-click-001`,
and `rb-01527-diagnostic-001`. No Startup error output was produced in this
session. The exact QA process was closed inside the agreed input period.

This is one installed-profile navigation success, not a cold-profile or large
enterprise project result. The 0.152.6 19,871 ms delay did not recur, but
its cause is not established. The original/installed UI pair remains
unaccepted, and no public release was published.
