# Settings for New Projects: bounded source implementation

The [IntelliJ IDEA project settings guide](https://www.jetbrains.com/help/idea/2026.3/configure-project-settings.html) distinguishes current-project settings from defaults for projects created later. The latter are reached through File > New Projects Setup > Settings for New Projects.

The existing [Craft CLI Settings observation](idea-settings-cli-observation-20261203.md) confirms the installed Settings dialog's navigation area and OK, Cancel, and Apply footer. It did not open Settings for New Projects or test saved values, so the separate scope here follows the official workflow contract rather than a claimed direct screen match.

Rocketbrain now opens a separate **Settings for New Projects** dialog at that route. Its scope label is **New projects** and it has no current-project target. Apply writes six application-scoped defaults; Cancel discards staged changes. A later New Project dialog initializes its project directory, build system, Gradle DSL, GroupId, Git repository choice, and sample-code choice from the saved defaults. The project JDK continues to use the configured or detected Java engine JDK.

This is a bounded workflow. Current-project Settings and Maven/Gradle importer settings remain separate. Other IntelliJ default-project categories, such as code style, inspections, and version-control mappings, are not represented in this new scope. Installed IntelliJ and Rocketbrain UI comparison remains pending while Windows input is unavailable.

Source checks: `node --test test/desktop-workbench.test.js src/java/new-project-vscode.test.js` and `node scripts/build.js`.
