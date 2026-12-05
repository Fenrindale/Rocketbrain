# Eclipse Workspace import slice

Reference: [IntelliJ IDEA 2026.3, Import Project from Eclipse](https://www.jetbrains.com/help/idea/2026.3/import-project-from-eclipse-page-1.html.md). Its wizard accepts an Eclipse workspace directory, lets the user choose detected projects, reviews project metadata, test sources, SDK and libraries, and offers module-file placement and Eclipse-file synchronization. This entry records the source-level implementation and remaining acceptance gaps. It is not an original-application screen observation.

## Implemented in this slice

- **Open Project** and **Project from Existing Sources** detect direct-child Eclipse Java projects in a selected workspace directory. The user selects one or more projects, reviews their source and local library declarations, confirms trust, then opens the workspace. The selection survives a window change and resumes once the workspace is trusted.
- The bounded review reads regular `.project` and `.classpath` files without executing project code. It verifies the Java nature, project names, source roots, explicit test attributes and conventional test paths, local library files or directories, JRE container declarations, and references to other selected Eclipse projects. It rejects missing or changed metadata, unsupported classpath kinds, unsafe paths, duplicate names, and mixed Maven or Gradle descriptors in the selected project.
- A workspace with more than 30 detected Eclipse projects stops before selection because the current Java project model accepts at most 30 reported projects. The preflight also counts direct sibling Maven and Gradle roots and their statically declared members; adding one after review invalidates the pending selection.
- Each selected project is submitted to the Java language engine through its exact `.project` descriptor. Completion requires the engine to report that project and every reviewed source and test root with its expected scope. Confirmed projects are checkpointed so a later retry continues with the remaining selection. Reopening the same workspace offers **Resume Import** after a recoverable failure.
- Existing single-project Maven, Gradle, Eclipse and plain-source import paths remain separate.

## Acceptance gaps

- The selection surface is a multi-select picker and review dialog. It does not yet reproduce the IntelliJ Eclipse wizard pages, module-file placement choice, project format choice, Eclipse-file synchronization control, SDK page, or user-library page.
- Variable-based libraries, non-JRE containers, linked or external resources, absolute or parent-relative libraries, project references outside the selection, and mixed Maven or Gradle/Eclipse models require a separate import path. Local library existence is checked before import; whether the engine actually resolves each library is not yet confirmed from its classpath report.
- Selection controls which projects Rocketbrain explicitly configures. The Java engine may independently discover additional projects in the open workspace, so unselected-project isolation is not claimed.
- The source preflight does not prove the total number of projects created by dynamic build scripts or deeper auto-discovery. The Java engine can still report more than 30 after opening; the import then stops instead of reporting success.
- Source tests use a mock Java engine and local fixture files. Original IntelliJ and installed Rocketbrain window observation awaits the user's Windows unlock notice. The workspace selection and reported source roots still need an installed-app comparison.

## Source checks

`node --test src/java/project-import.test.js test/java-project-import-vscode.test.js` passed 86 tests with the repository's dependencies available through `NODE_PATH`. The added cases cover multi-project metadata, source and test roots, local library declarations, reference closure, the 30-project limit including sibling build roots, subset selection, new-window continuation, Safe Mode, stale metadata rejection, and checkpointed retry.
