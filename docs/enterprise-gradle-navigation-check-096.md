# Enterprise Gradle navigation check, 0.96

2026-12-05. A current, private Enterprise Gradle checkout was fetched non-interactively using the existing Git credential flow into a separate detached worktree. The original checkout and the fetched worktree remained tracked-file clean. No credential value, private remote URL, repository name, source text, or screenshot is included in this record.

The source-only JDT integration test reviewed 16 Java source roots in the fetched worktree. In the most recent successful run, JDT reported all 16 roots and resolved a real method call to its declaration on the first candidate. That declaration was in the **same** reviewed source root as the call. Two earlier runs passed; one intervening run timed out during JDT project discovery. The test now reports a bounded stage, response count, and failure category without printing private paths or server output. Windows path comparison now ignores letter case; the subsequent run passed, but the cause of the earlier timeout is not established.

This check supports only source-model and one method-definition path. It does not establish navigation across source roots, the Control-hover link, Control-click input, the installed Rocketbrain workbench, or equivalence with IntelliJ IDEA. Those remain paired installation gates after Windows unlock is confirmed.
