# Clone → Open → Java import continuation: source check

2026-12-04. This isolated 0.60 source change connects the clone handoff to the Java Projects view after a workspace window opens. The clone dialog still closes after the folder-open request; it does not claim that the Java import succeeded. A pending record survives the window change and remains visible until JDT reports the selected model, the user stops the import, or the existing two-hour record limit expires.

| Stage | State shown in Java Projects | Next action |
| --- | --- | --- |
| New window, project not trusted | Trust needed | Manage Project Trust, review the model, or stop |
| JDT unavailable | Java setup needed | Open Java Setup, retry, review the model, or stop |
| Descriptor changed or model ambiguous | Model review needed | Select a current Maven, Gradle, Eclipse, or source model; repeat the import review before Java configuration runs |
| JDT configuration running | Importing Java project | Wait for the observed result; the native progress control handles cancellation |
| JDT outcome uncertain | Outcome uncertain | Read metadata through Check Java Project Status; avoid replaying build configuration |
| JDT reports reviewed components | Status removed | Java Projects shows the imported components and source roots |

The Java Projects view is focused once when a cloned import needs attention. Stop Java Import asks for confirmation and removes only the pending import record; the cloned files stay in place. If a selected build model changed, the old record remains until a fresh model choice and import review complete. A model review cancelled at either prompt leaves the record available. Concurrent resync and model review block Stop Java Import so an active build cannot lose its tracking record. Immediately before a managed build configuration request, the pending record changes to outcome uncertain; after a restart, the status check reads JDT metadata instead of automatically replaying that request.

Source tests in `test/java-project-import-vscode.test.js` cover the persisted handoff between window instances, unavailable engine then successful JDT retry, stale descriptor, explicit model choice, and confirmed stop. `test/java-workbench.test.js` checks the visible status and actions. The DOM notice test in `test/desktop-workbench.test.js` distinguishes folder opening from Java import completion.

This check uses mocked VS Code/JDT services. It does not verify the original IntelliJ flow, an installed Rocketbrain build, an actual Enterprise repository, or a live Java project. Git submodule recursion does not itself register submodule directories as project roots; that mapping is a separate change. The two-hour pending record limit and the separate Java Tools activity view remain product flow gaps to test against the original application.
