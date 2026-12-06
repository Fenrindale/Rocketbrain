# Gradle Link Project implementation (0.140 candidate)

## Reference flow

The [IntelliJ IDEA Gradle guide](https://www.jetbrains.com/help/idea/gradle.html) describes **Link Gradle Project** in the Gradle tool window: select a `build.gradle` file, review the **Import Module from Gradle** settings, and keep both linked projects in the Gradle tree. The [Gradle project workflow](https://www.jetbrains.com/help/idea/work-with-gradle-projects.html) and [Gradle tool window guide](https://www.jetbrains.com/help/idea/jetgradle-tool-window.html) also describe unlinking and relinking. These are behavior references; Rocketbrain does not reuse JetBrains code or assets.

## Implemented path

`rocketbrain.gradleProjects` now exposes **Link Gradle Project** in its title toolbar. The action selects exactly one physical `build.gradle` or `build.gradle.kts`, checks the root and static module review, shows the available Gradle settings dialog, then requires an **Import Module from Gradle** confirmation before allowing build configuration to run. The confirmation names the build file, root, current Gradle settings, and the possibility of project metadata writes.

For a project outside the open workspace, the approved action adds a second Code OSS workspace folder. It then calls the Java workbench's reviewed `resyncProject` path with the descriptor digest, build fingerprint, module review fingerprint, `expectedModel: 'gradle'`, and `allowProjectExecution: true`. A link is reported only when the Java model subsequently contains the selected Gradle root. The Gradle tree reads that observed model, so restarting the view with the same workspace folders and engine snapshot shows both roots. A failed engine import leaves the newly added folder open and reports `attached-unconfirmed` for inspection; it is never reported as linked.

## Bounded behavior and remaining parity

- Cancel, invalid descriptors, ambiguous `build.gradle` plus `build.gradle.kts`, an already imported root, an ancestor of an open workspace folder, and a build changed during confirmation do not attach a new folder or call project import.
- The Gradle settings dialog accepts the current workspace settings. Different settings for the second root remain unsupported because the existing Java engine configuration is workspace-wide. The action rejects such a change before attaching a folder.
- IntelliJ's Unlink/Relink, per-linked-root Gradle settings, and exact modal appearance are separate acceptance items. Code OSS workspace persistence has not been checked in an installed executable after restart.
- The tests use two independent local Gradle roots and a controlled JDT command surface. They verify command arguments and observed model behavior; they do not substitute for installed UI acceptance or a physical JDT LS/Gradle run.

## Verification

Run `node --test test/java-build-tool-windows.test.js` with dependencies installed. The tests cover two observed Gradle roots, view reopening, duplicate prevention, Cancel, invalid and stale descriptors, settings isolation, and an unconfirmed import. Installed acceptance for `IMPX-138-016` remains **0** until the reference and Rocketbrain windows can be exercised on an unlocked desktop.

The paired public `gradle-linked-roots` fixture was created under run `gradle-link-140` and passed `--verify` afterward (`manifestSha256` `d4a238e7a9ad9070890ebe3a93e7b70b35fb4d8bf8837c451957ba76203e3deb`). Static review identified the primary build's two local modules and the separate secondary build file. No Gradle CLI was available on this worktree's `PATH`; a physical Gradle import is still pending.
