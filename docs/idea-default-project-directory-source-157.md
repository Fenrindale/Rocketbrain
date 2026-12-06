# IDEA 2026.3 default project directory

The [IntelliJ IDEA 2026.3 project guide](https://www.jetbrains.com/help/idea/2026.3/open-close-and-move-projects.html#change-default-location-for-projects) places **Default project directory** in **Settings > Appearance & Behavior > System Settings**. It says this directory is also opened by **File > Open**.

Rocketbrain reuses the existing application setting `rocketbrain.java.newProject.defaultParent`:

| Entry | Current source behavior |
| --- | --- |
| Java System Settings > Project | Edit or browse for an absolute directory. Apply saves the application value; Cancel discards the draft. |
| Java File > Open and Home > Open | The local chooser starts in the saved directory when that directory still exists. A blank, relative, or missing directory leaves the host chooser's initial location unchanged. |
| Java New Project | The saved directory initializes the wizard location. Browse starts in the currently selected parent, or the saved directory if the current parent is missing. |
| Java Clone Repository | The saved directory initializes the destination parent. Browse starts there if it exists. A typed or browsed destination survives a late default response and a clone retry. |
| DataGrip project and Clone actions | Do not read the Java default. DataGrip Clone keeps its existing IdeaProjects parent; no DataGrip project-directory setting is claimed by this change. |

The existing **Settings for New Projects > New Project** field edits the same value, so the two settings surfaces stay in sync. A configured directory need not exist for the New Project wizard to display its intended path; the native File > Open picker can only start at an existing directory.

Headless tests cover the Settings field, staged Browse, validation, Apply, Cancel, reopened value, File > Open initial URI and invalid or stale fallback, plus the New Project picker. Original IntelliJ and installed Rocketbrain interaction remains to be observed after the desktop unlock. The host file chooser may remember its last visited location when no valid default is saved; Rocketbrain does not replace that host behavior.
