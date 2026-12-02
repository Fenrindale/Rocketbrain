# Maven and Gradle tool windows: source round

References: [IntelliJ IDEA 2026.3 Maven tool window](https://www.jetbrains.com/help/idea/maven-projects-tool-window.html), [Gradle tool window](https://www.jetbrains.com/help/idea/jetgradle-tool-window.html), and [Maven project synchronization](https://www.jetbrains.com/help/idea/delegate-build-and-run-actions-to-maven.html).

## Source comparison

| Contract | Existing Java workbench | This round |
| --- | --- | --- |
| Separate Maven and Gradle project trees | One `Java Projects` tree mixes sources, libraries, tasks, and run configurations. | Separate `rocketbrain.mavenProjects` and `rocketbrain.gradleProjects` tree providers. |
| Maven structure | Parsed Maven phases and declared plugin goals already exist in `workbench-tasks.js`; imported classpath libraries exist in the project snapshot. | Project → Lifecycle, Plugins, Profiles when present, Dependencies. Profiles are read from a bounded local POM. |
| Gradle structure | Gradle task discovery and validated execution already exist; imported classpath libraries are flat. | Project → Run Configurations from tasks run this session, Tasks grouped by Gradle group, Dependencies. Before discovery, the Tasks node offers Load Gradle tasks. |
| Synchronization | `refresh()` reads Java metadata; `resyncProject()` requests an explicit, verified import/update. | Refresh View and reviewed Reload Project/Reload All actions; the latter bind the descriptor digest, project fingerprint, model type, and cancellation to the existing import API. |
| Task execution | `discoverTasks()` and `runTask()` verify local build inputs and task IDs. | Run commands use a selected observed task. Maven goals are bound to the POM task catalog; Gradle task discovery is explicitly requested before execution. |
| Dependency view | Imported classpath libraries and Maven resolution inspection already exist. | Each project has a Dependencies tree. Maven Analyze Dependencies opens the existing reviewed resolution report; Gradle reveals the imported classpath entries. |

## Application source integration

The source module is registered immediately after `api.workbench` in `src/java/index.js`:

```js
api.buildToolWindows = require('./build-tool-windows-vscode')
  .registerBuildToolWindows(vscode, api.workbench, output);
subscriptions.push(api.buildToolWindows);
```

`package.json` contributes separate view containers `rocketbrain-maven-tools` and `rocketbrain-gradle-tools` with views `rocketbrain.mavenProjects` and `rocketbrain.gradleProjects`. The standalone workbench source places Maven and Gradle buttons on the right tool-window stripe and adds them to View | Tool Windows in Java mode.

For each tool prefix `rocketbrain.java.maven` and `rocketbrain.java.gradle`, `package.json` contributes `.refresh`, `.reload`, `.reloadAll`, `.discoverTasks`, `.runTask`, `.dependencies`, and `.openBuildFile` commands. `view/title` exposes Refresh View, Reload All, Run Task, Dependencies; `view/item/context` exposes Reload and Open Build File for projects and Run Task for task nodes. `discoverTasks` is chiefly for the Gradle Tasks placeholder. The source module registers these exact command IDs.

## Current limits

The Maven Plugins node contains goals declared by the observed POM parser, not every inherited or available plugin goal. Its Lifecycle uses the eight phases already supported by the Java workbench. Gradle tasks appear after an explicit catalog load because evaluating Gradle build scripts is project code execution. Gradle Dependencies shows imported classpath entries; it is not a full resolved dependency graph or an equivalent of IntelliJ's Dependency Analyzer. Recent Gradle tasks are held for the current session only. Link/unlink, offline and skip-test toggles, source downloads, task activation, and tool-window layout options are not implemented in this source round.

The two source tree views, menus and right rail buttons are registered in source. Neither original IntelliJ IDEA nor the new Rocketbrain installed build was clicked in this round.

## Focused verification

`node --test test/java-build-tool-windows.test.js`

Tests cover separate trees, POM phases/goals/profiles, explicit Gradle discovery, reviewed import arguments, task execution, cancelled actions, stale build-file refusal, Maven resolution handoff, Gradle classpath reveal, and integration with the actual Java workbench snapshot/task tree in a local fixture.
