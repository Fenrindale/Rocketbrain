# Java Scratch global storage (source candidate)

2026-12-06. [IntelliJ IDEA 2026.3 Scratch files](https://www.jetbrains.com/help/idea/scratches.html) says scratch files belong to the IDE instance and remain available across projects. Rocketbrain's Java JShell scratch files previously used the workspace storage directory.

Java `.jsh` files now use the extension's global storage directory. Temporary JShell run artifacts stay in workspace storage. A scratch created in one workspace can be reopened by name in another workspace using the same Rocketbrain user profile.

When opening a Java scratch or expanding Project → Scratch Files, Rocketbrain copies saved legacy `.jsh` files from the current workspace storage into global storage. It keeps the originals as backups, skips open editor documents, rejects links and invalid names, and adds a stable source suffix to migrated names. A per-file migration marker prevents a backup from being imported again after the global copy is edited. A legacy workspace must be opened once for its saved files to become global. Files that are open during migration are copied on a later attempt after their editors close.

Concurrent windows that race to import one file converge on the same copy. If the app stops after copying but before writing the marker, the next attempt can reuse that copy when its contents still match the saved original. The original legacy file remains available as a backup.

Source checks: two-workspace reopen, collision preservation, migration idempotence, concurrent-window convergence, failed-marker retry, open-document deferral, invalid-entry rejection, and existing Java utility tests. Paired IntelliJ/Rocketbrain installed UI verification: **0**. This change does not reproduce IntelliJ's Java scratch template, numbered names, context menu, or run configuration UI; those remain separate requirements.
