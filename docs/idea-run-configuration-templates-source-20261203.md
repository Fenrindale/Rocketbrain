# Run/Debug Configurations: JUnit, TestNG, Maven, Gradle source round

Sources: [IntelliJ IDEA 2026.3 JUnit configuration](https://www.jetbrains.com/help/idea/run-debug-configuration-junit.html), [TestNG configuration](https://www.jetbrains.com/help/idea/run-debug-configuration-testng.html), [Maven configuration](https://www.jetbrains.com/help/idea/run-debug-configuration-maven.html), [Gradle configuration](https://www.jetbrains.com/help/idea/run-debug-gradle.html), [Run tests](https://www.jetbrains.com/help/idea/performing-tests.html), [Editor gutter](https://www.jetbrains.com/help/idea/editor-gutter.html).

## Observed contract

The original Run | Edit Configurations dialog adds templates through `+` or `Alt+Insert`, then edits a named configuration on the right. JUnit and TestNG expose a Test kind selector with a target field. Maven and Gradle expose a project and Run goal or task. OK saves; Run saves and starts. The editor offers run/debug entry points at main classes and tests. The original also has many more options, including test patterns and suites, build arguments, targets, environment, logs and sharing.

## Implemented source path

The central dialog now offers JUnit, TestNG, Maven and Gradle in its template list and groups saved instances by type. JUnit and TestNG expose Name, imported Project, Test kind (`All in package`, `Class`, `Method`), Package, Class and Method. The imported project supplies the JDK and test classpath. Maven and Gradle expose Name, imported Project and one observed Run goal or task; a Discover button reads current build tasks. Apply and OK save to workspace state. Cancel discards a new draft. Run saves the draft and executes the selected configuration. A saved test or build configuration appears in the top Run Configuration picker and runs through the same runner when selected there.

Test execution rechecks the selected configuration, current test discovery, framework and project workspace. It sends the exact discovered native test IDs to `testing.run`, including the Java test debug profile when Debug is chosen. Build execution rediscovers the imported project's task catalog, requires the saved name and project to match one current observed task, then sends that task ID to `workbench.runTask`. The dialog disables Debug for Maven and Gradle because this build runner has no script debugger.

The Java editor now shows Run and Debug CodeLens actions for discovered test classes and methods as well as main methods. A clicked test action checks the document version, source URI and exact discovered test identity before launch. The native Testing API already receives source ranges for discovered tests and may render its own test run glyph. CodeLens sits above source lines; it is not a clickable main-method gutter icon. Exact main gutter placement and installed click behavior remain open.

## Missing options and verification

JUnit directory, Pattern, Category, UniqueId and Tags; TestNG Pattern, Group and Suite; custom test JRE, VM options, runner parameters, working directory and environment; Maven or Gradle multiple goals/tasks, arbitrary arguments, profiles, remote targets, alternate distributions, sharing as project file, logs and build-script debugging are not implemented in this dialog. The source UI names these limits. The supplemental store retains up to 30 named test and build configurations per workspace; it is separate from Application configuration storage. The chosen supplemental header configuration lasts for the current extension session.

`node --test test/java-run-config-templates.test.js test/java-run-config-dialog.test.js test/java-context-launch.test.js test/desktop-workbench.test.js` verifies draft persistence, stale edits, framework and workspace selection, exact test and build IDs, Java editor actions and the top picker route. Craft Anything CLI `0.6.1` is available, but the Windows desktop is locked for this round. No IntelliJ or Rocketbrain installed window was clicked; no screen or gutter parity is claimed.
