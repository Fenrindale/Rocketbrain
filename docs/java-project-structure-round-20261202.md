# Project Structure: bounded Java flow

Source reference: [IntelliJ IDEA 2026.3 Project Structure](https://www.jetbrains.com/help/idea/2026.3/project-settings-and-structure.html) and [Configure modules](https://www.jetbrains.com/help/idea/2026.3/configure-modules.html).

## Implemented route

- In Java mode, `File > Project Structure…` and `Ctrl+Alt+Shift+S` open the same central dialog. The left side contains Project, Modules, Libraries, Facets, and Artifacts; Modules shows the Java engine's observed components.
- Project and Modules show the JDT reported JDK, language level, compiler output, sources, and dependencies. Libraries are visible as observed entries. Facets and Artifacts explicitly report that editing is unavailable.
- For a general Java module, Sources can stage one Sources Root addition or removal. The directory picker does not mutate the project. Apply rechecks the project revision, physical location, build model, and live JDT source paths before sending one JDT update. OK applies pending change and closes only on confirmed success; Cancel discards it.
- Maven and Gradle source roots are read only. Their model remains controlled by the build files and reimport. SDK and dependency edits are also read only in this dialog.

## Verification

- `node --test test/java-project-structure.test.js src/java/project-import.test.js`: Java model staging, stale review, build-managed protection, and existing project import tests passed.
- `node --test test/desktop-workbench.test.js`: File route, Windows keybinding declaration, central sections, staged Cancel, and Apply passed in the desktop DOM harness.
- `compiledRegistration()` transpiled the workbench module. `assertWorkspaceKeybindings()` passed.
- Installed app inspection remains pending while Windows is locked. This source-level result does not establish visual or keyboard behavior in the installed app.

## Remaining Project Structure scope

Project SDK selection, module dependency editing, Libraries lifecycle, Facets, Artifacts, test/resource/excluded root roles, and compiled installation interaction have no completion claim here.
