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
| Repeat Ctrl hover with the canonical popup gate | The same call was underlined and an owned popup showed `Greeter` and `public String greet(String name)`. The exact window remained targeted, Ctrl was released, and the hover watchdog did not fire. | `idea-greet-hover-canonical-001` |
| Repeat Ctrl+click with the canonical success gate | `Greeter.java` opened at the declaration on line 4. The click record links to the canonical hover record. | `idea-greet-click-canonical-001` |

The fresh IntelliJ profile has no project JDK. The editor displayed `Project
JDK is not defined` and unresolved standard Java types, yet local method
navigation still worked. The JDK setup outcome and broader imported-project
behavior remain unreviewed. No Rocketbrain installed build passed the paired
GUI check in this observation. No original/Rocketbrain pair or canonical P0
acceptance is recorded. The first hover and click requests used the diagnostic
`entryPoint` gate. The second original-only run used canonical `dialogOrPopup`
and `successOutcome` gates; Rocketbrain must be run on the same public fixture
and reviewed before either gate can be accepted as a pair.

The first isolated Rocketbrain 0.152.0 installer opened a black workbench.
Its Electron console recorded `ReferenceError: ContextKeyExpr is not defined`.
That package cannot enter the navigation pair. In the corrected 0.152.1
installer, the first-run Import Settings, project trust and Java Setup screens
opened. The managed engine button downloaded Temurin but failed extracting it
under the Korean Windows user path; the private installed-screen record is
`rb-01521-engine-error-001`. These runs do not count as a successful Java
navigation action. The 0.152.2 build tests the corrected setup path below.

## Rocketbrain 0.152.2 installed result

The isolated 0.152.2 installer opened its Import Settings, Project and Java
Setup screens. In a short, separate profile under the Korean Windows user
directory, the on-screen managed engine button installed Temurin 25.0.5.1,
JDT LS 1.63.0 and the Java debug adapter. The Java log reached `ServiceReady`.
The `App.java` tree row selected on click, but Enter did not open it; an exact
double-click prepared the editor. This is an additional Project interaction
gap.

At a 1400 × 992 viewport, holding Ctrl over `greet` at screen (975,255)
underlined the call and showed `Greeter` with
`public String greet(String name)`. The exact hover record is
`rb-01522-greet-hover-002`; the guard released Ctrl and did not time out.
Ctrl+click at that point opened `Greeter.java` on declaration line 4, recorded
in `rb-01522-greet-click-002`. This confirms the installed 0.152.2 navigation
action on this public fixture.

The original IntelliJ click was at (1121,238) in the same sized window. The
Project pane and editor header placed the same symbol differently in
Rocketbrain. The pairing tool requires the same intended input position as
well as the same fixture and viewport. Therefore **no canonical P0 paired
gate is accepted yet**; functional declaration navigation and positional UI
parity remain separate results. The short-profile engine installation also
does not establish behavior under a deeply nested profile where the JDK
itself exceeds Windows path limits.

The observation harness needed three repairs during this run: pass Craft's
explicit `--allow-run` flag, read a Swing modal from the process tree when
UI Automation cannot select its HWND, and ignore the Korean IME mode key in
the held-input guard. The exact-window photo and process identity checks
remain required. Failed or incomplete captures stay outside the acceptance
count.

## Rocketbrain 0.152.3 installed follow-up

A fresh isolated 0.152.3 profile opened the public Maven fixture in a
1400 × 992 window. The Project pane and editor rows were closer to the original
reference layout. Five exact-window clicks expanded the source tree and one
selected `App.java`. The installed Enter key dispatched 2/2 events but left the
selected tree and empty editor unchanged. A guarded double-click opened the
file. The accepted five-minute screen-input period ended before the original
screen (1121,238) Ctrl hover and click could be performed. This candidate has
**no newly accepted paired P0 gate**. The no-JDK local definition resolver and
the Project Enter command path are source tested, but the latter failed through
the installed keyboard path. The private records are `rb-01523-app-open-002`
and `rb-01523-editor-baseline-001`.

## Rocketbrain 0.152.4 installed follow-up

The 0.152.4 package passed payload and isolated-install checks. In a fresh
profile on the same public Maven fixture and 1400 × 992 viewport, exact-window
clicks opened the source tree through `dev/rocketbrain`, exposing `App.java`.
The profile had no compatible JDK or JDT LS and displayed Java Setup. The
permitted screen-input period ended before selecting `App.java`, pressing
Enter, or performing Ctrl hover/click. Thus this run verifies the Project
tree entry route only; it does not verify the repaired Enter binding or accept
the same-position Java navigation pair. The private records are
`rb-01524-trust-accept-001` and
`rb-01524-expand-{src,main,java,dev,rocketbrain}-001`.

## Rocketbrain 0.152.5 installed follow-up

The isolated 0.152.5 installation reused an actually installed managed Java
engine from a fresh profile and reached JDT LS `ServiceReady` on the same
public fixture at 1400 × 992. Enter on the selected Project `App.java` row
opened the editor. At the original IntelliJ screen point (1121,238), holding
Ctrl underlined `greet` and showed `Greeter` with
`public String greet(String name)`. Ctrl+click sent all four guarded input
events to the same process, but `App.java` remained open and the caret moved
to the call. The Java log reported a nonempty JDT definition result during
the click. Therefore Enter and Ctrl hover are installed-observed, while the
Ctrl+click success gate **failed** and no canonical P0 navigation pair was
accepted. The private records are `rb-01525-app-open-enter-001`,
`rb-01525-greet-hover-canonical-001`, and
`rb-01525-greet-click-canonical-001`.
The original/installed hover and click pairs are sealed as
`idea-rb-01525-greet-hover-pair.json` and
`idea-rb-01525-greet-click-pair.json` for review. Both remain unaccepted;
the click result visibly fails the success gate.

## Rocketbrain 0.152.6 installed follow-up

The isolated 0.152.6 build preserved the Code OSS mouse-up guard in its
compiled gesture handler. On another clean copy of the public Maven fixture,
Project Enter opened `App.java` and Ctrl hover at the original screen point
(1121,238) displayed the expected `Greeter` signature popup. Ctrl-click at
that point again left `App.java` open with its caret on `greet`. The hover
request returned a JDT result; the two definition requests started during
the click did not record a result before the QA process closed. The sealed
records are `rb-01526-app-open-enter-001`,
`rb-01526-greet-hover-canonical-001`, and
`rb-01526-greet-click-canonical-001`; the paired records are
`idea-rb-01526-greet-{hover,click}-pair.json`. This candidate also fails the
canonical click success gate. The diagnostic command and Ctrl+B comparison
were not entered before the screen-input period ended.

A later run of the same 0.152.6 installation exposed a delayed result. The
Ctrl-click link lookup returned in 9 ms, but the definition action request
took 19,871 ms. The renderer recorded its gesture and definition action and
opened `Greeter.java` 48 ms after the result. The immediate after-click
capture still showed `App.java`, so this is not an accepted same-position
interaction. With the caret on `greet`, Ctrl+B displayed
`command 'rocketbrain.goToDeclarationOrUsages' not found`. The extension
Startup log revealed that an unrecognized PostgreSQL project metadata key
stopped optional tool registration before the Ctrl+B command was registered.
Private captures: `rb-01526b-hover-001`, `rb-01526b-click-001`,
`rb-01526b-diagnostic-002`, and `rb-01526b-ctrlb-001`. The next candidate
must test both the repaired startup registration and the delayed LSP path.

## Rocketbrain 0.152.7 installed navigation retest

The isolated 0.152.7 package used the same public Maven fixture and managed
JDK 25/JDT LS settings. Ctrl+B at the `App.java` `greet` call opened
`Greeter.java` line 4; the opt-in provider/LSP trace took 27 ms. Ctrl hover at
the original reference screen point (1121,238) showed the `Greeter` signature
popup. A Ctrl-click there opened `Greeter.java` line 4, with a 7 ms LSP
response for the navigation request. The renderer recorded the gesture,
definition result and editor opening. No optional-startup error output was
produced. The private records are `rb-01527-ctrlb-001`, `rb-01527-hover-001`,
`rb-01527-click-001`, and `rb-01527-diagnostic-001`.

This establishes one successful installed run and clears the previously
observed missing Ctrl+B command in that profile. It does not explain the
0.152.6 19,871 ms delay or establish cold-profile and enterprise-project
coverage. The screen pair remains unaccepted for the broader UI contract.

## Rocketbrain 0.152.8 fresh-profile installed navigation

The isolated 0.152.8 installation opened a new disposable user-data profile
and a copy of the same public Maven source fixture. The first window displayed
Import Settings; Skip Import opened the project. A first sample copy included
Eclipse metadata and correctly asked for explicit Eclipse review, so the
navigation run used a Maven-only copy of the public `pom.xml` and `src` tree.
The Project window initially entered Restricted Mode. The on-screen Trust
action opened Java Setup. Its managed-engine button downloaded and installed
Temurin JDK 25.0.5.1, Eclipse JDT LS 1.63.0 and the loopback debugger in the
disposable profile. Java Setup then reported `Java is ready`.

In that **same new profile**, the Project tree expanded through
`src/main/java/dev/rocketbrain`; Enter on `App.java` opened the editor.
Holding Ctrl on the `greet` call underlined it and displayed a `Greeter`
preview with `public String greet(String name)`. The first follow-up click was
refused because the pointer was no longer at the sealed hover point. A second
hover lost the exact target while its popup appeared and was recorded as
`unknown`. After moving the pointer away, a new guarded hover completed; a
separately guarded Ctrl+click on that same point opened `Greeter.java` at line
4, with the `greet(String name)` declaration selected. The private records
are `rb-01528-cold-initial-001`, `rb-01528-engine-start-001`,
`rb-01528-engine-ready-001`, `rb-01528-open-app-enter-001`,
`rb-01528-greet-hover-001`, `rb-01528-greet-hover-002` (unknown),
`rb-01528-greet-hover-003`, and `rb-01528-greet-click-002`.

This establishes a first-run installed Ctrl+click success on one public local
Maven project. The earlier 0.152.6 delayed result is still unexplained. This
run did not exercise an Enterprise clone or accept an original/installed
same-viewport pair; the broader P0 UI gate remains open.

On 2026-12-07 the final isolated 0.153.0 desktop package reopened the same
public Maven sample with the managed JDK 25 and JDT LS profile. The default
Java layout showed only the right tool rail; the Database Explorer content
pane stayed closed. Opening `App.java`, hovering over `greet` while holding
Ctrl showed the `Greeter.greet(String name)` declaration link. Ctrl+click
opened `Greeter.java` at line 4. Private exact-window evidence is under
`rb-01530-final-java-layout`, `rb-01530-final-greet-hover`, and
`rb-01530-final-greet-click`. This confirms the final installed navigation
path for one public Maven project. It does not establish a paired original
IDEA result at the same viewport or Enterprise installed UI parity.
