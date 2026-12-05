# Maven and Gradle import settings: source implementation

The reference is the public [IntelliJ IDEA Maven import guide](https://www.jetbrains.com/help/idea/maven-support.html) and [Gradle settings guide](https://www.jetbrains.com/help/idea/gradle-settings.html). The importer setting names were checked against the open-source [Red Hat Java extension configuration](https://github.com/redhat-developer/vscode-java/blob/main/package.json). No installed IntelliJ or Rocketbrain screen was inspected in this round because Windows was locked.

## Added

- File > Settings > Build Tools > Maven contains the optional new Maven project settings dialog preference. File > New Projects Setup > Settings for New Projects now opens the separate defaults scope described in `idea-new-project-settings-096.md`.
- When enabled, a Maven import reviews the user `settings.xml` path before the final project import review. The path is checked as a physical local file and passed to `java.configuration.maven.userSettings` for JDT LS.
- Gradle import reviews distribution, Gradle JVM and Gradle user home. Wrapper properties remain the default. Specified location requires a local Gradle distribution with one launcher JAR. A selected Gradle JVM must be a supported JDK, and a selected Gradle user home must be an existing physical directory. These choices are passed to JDT LS before synchronization; Gradle user home also reaches the child process as `GRADLE_USER_HOME`.
- Back returns to project model selection. Cancel and final review cancellation do not write staged choices. A new-window import writes approved choices before opening the folder so the continuing Java session reads them. If folder opening is cancelled, it restores the previous choices and clears the pending continuation.
- `gradleImportHome` is separate from `gradleHome`; choosing a wrapper does not remove the Gradle home used by existing build tasks.

## Still incomplete

- Maven home or wrapper selection, direct local repository picker, and a separate Maven importer JDK are not offered. JDT LS exposes the user settings path, but this implementation does not claim those IntelliJ controls.
- These controls belong to three distinct IntelliJ contexts. The optional first-import dialog documents the user settings file and local repository; Maven home/wrapper lives on the Maven settings page; importer JDK lives on Maven > Importing. See the [screen-specific IMP-025 contract](idea-maven-import-contract-120.md). The original and installed screens remain unpaired.
- Gradle wrapper task distribution and automatic external project reload policies are not implemented. The Gradle import settings apply at the application level; IntelliJ's project-specific behavior still needs a separate implementation.
- The layout and exact transitions of the installed IntelliJ dialogs and the Rocketbrain installation have not been compared on the same input. The source tests verify the new controls and JDT setting projection only.

## Source checks

- `node --test test/java-build-import-settings.test.js`
- `node --test src/java/project-import.test.js`
- `node --test test/desktop-workbench.test.js`
- `node scripts/build.js`
- `node -e "require('./desktop/patch-workbench.cjs').compiledRegistration()"`
