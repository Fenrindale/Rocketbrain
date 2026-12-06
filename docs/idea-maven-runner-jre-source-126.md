# Maven Runner JRE: source contract

IntelliJ IDEA 2026.3 keeps **Maven > Runner > JRE** separate from **Maven > Importing > JDK for importer**. The [Maven guide](https://www.jetbrains.com/help/idea/2026.3/maven-support.html) says the runner defaults to the project JDK and affects Maven goals in the current project. The [Importing settings](https://www.jetbrains.com/help/idea/2026.3/maven-importing.html) describe a separate importer JDK choice.

Rocketbrain now exposes `Build, Execution, Deployment > Build Tools > Maven > Runner > JRE`. A blank path uses the imported project JDK; an absolute path to an independent JDK selects the JVM and `JAVA_HOME` for Java Projects Maven goals, source-target Maven goals, and Maven dependency-resolution goals. The wrapper receives the same `JAVA_HOME`. A missing or IDE-embedded JDK is rejected before the task starts. Gradle tasks do not use this setting.

The JDT LS Maven importer still runs in the Java language engine JVM. Its public configuration does not provide a separate importer JVM selector, so the new Runner field does **not** implement IntelliJ's importer JDK control. Other feature-specific Maven invocations have not been enumerated under this contract. The original IntelliJ screen and Rocketbrain installation have not yet been compared with identical input.

Source checks: `node --test test/java-workbench.test.js`, `node --test test/desktop-workbench.test.js`, `node scripts/build.js`. The tests use only local fixtures and do not establish installed UI parity.
