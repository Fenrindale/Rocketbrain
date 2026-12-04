# `pom.xml` Open as Project source route

2026-12-05. IntelliJ IDEA 2026.3 [Maven documentation](https://www.jetbrains.com/help/idea/maven-support.html) places **Open as Project** after selecting `pom.xml` through Home or File → Open. The [JetBrains import guide](https://www.jetbrains.com/guide/java/tutorials/working-with-maven/importing-a-project/) also describes opening only the file. These are public behavior references, not an installed-screen comparison.

Rocketbrain now presents a modal choice before sending a selected `pom.xml` to Java import. **Open as Project** continues to the existing model, trust, review, and window stages. **Open as File** opens `pom.xml` in the editor without importing Maven. Dismissal returns a cancelled result before any import or file-open command. This applies to Home and File Open through `rocketbrain.java.openProject`; the separate Project from Existing Sources action retains its existing path.

`node --test src/java/project-import.test.js` passes 81 cases, including the three `pom.xml` branches and ordering before the import review. This is a source-host test only. The original popup's exact geometry and keyboard/focus behavior, the optional first-import Maven settings, malformed POM recovery, and installed Rocketbrain behavior still require paired observation after Windows is unlocked. The broader `IMP-004` flow remains partial.
