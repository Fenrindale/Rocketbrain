# Java navigation: first installed reference observation

2026-12-07. IntelliJ IDEA 2026.3 was started with a fresh settings, cache,
plugins and log profile. The only opened project was the public
`java-navigation-sample-152` Maven fixture. Its `App.java` SHA-256 was
`CD4EFA6EBCBF87D0307D8ABD36ECFB877549068A89E1073F7F73DAFF3843794B`.
Craft Anything CLI ran in clean-room mode. The exact process, HWND and window
bounds were checked for each input. Raw PNG, UI and input records are kept in
the ignored `research/captures/paired` directory.

| Original action | Observed result | Private evidence folder |
| --- | --- | --- |
| Expand `src` in Project | The tree displayed `src/main/java/dev.rocketbrain` and the Java classes. | `idea-src-expand-001` |
| Select `App.java`, then press Enter | `App.java` opened as an editor tab. | `idea-app-select-001`, `idea-app-open-001` |
| Inspect Project Structure | The Project page showed SDK `<No SDK>` and a separate SDK list. | `idea-project-structure-dialog-004` |
| Open SDK list | The owned popup showed `<No SDK>`, detected Oracle OpenJDK 20.0.2, `Download JDK...` and `Add JDK from disk...`. | `idea-sdk-dropdown-001`, `idea-sdk-dropdown-002/popup.png` |
| Hold Ctrl over `greet` in `App.java` | The call became an underlined link and a popup showed `Greeter` and `public String greet(String name)`. The Control key was released and the hover watchdog did not fire. | `idea-greet-hover-001` |
| Ctrl+click the same `greet` call | `Greeter.java` opened at the `greet(String name)` declaration on line 4. The click record links to the sealed hover record. | `idea-greet-click-001` |

The fresh IntelliJ profile has no project JDK. The editor displayed `Project
JDK is not defined` and unresolved standard Java types, yet local method
navigation still worked. The JDK setup outcome and broader imported-project
behavior remain unreviewed. No Rocketbrain installed build was exercised in
this observation. No original/Rocketbrain pair or canonical P0 acceptance is
recorded. The first hover and click requests used the diagnostic `entryPoint`
gate. The canonical `dialogOrPopup` and `successOutcome` gates must be repeated
with the same public fixture when the current Rocketbrain package is ready.

The observation harness needed three repairs during this run: pass Craft's
explicit `--allow-run` flag, read a Swing modal from the process tree when
UI Automation cannot select its HWND, and ignore the Korean IME mode key in
the held-input guard. The exact-window photo and process identity checks
remain required. Failed or incomplete captures stay outside the acceptance
count.
