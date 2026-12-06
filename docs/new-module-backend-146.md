# New Module backend: reviewed Maven and Gradle child

This is the file and build-model stage for the Project tool window's New Module path. The original IntelliJ wizard and installed Rocketbrain UI have not yet been observed together; this backend is not a claim of screen or workflow parity. See [the gap record](idea-new-module-wizard-gap-145.md).

## Contract

`reviewNewModule({root, name})` accepts a physical project root and one safe, direct child-folder name. It returns the parent declaration preview, generated child build file, a review ID, and the required Java refresh plan. `createNewModule({root, name}, {reviewId, signal, refresh})` recomputes that review, stages the child and parent change, and applies only if the ID still matches. It returns `created`, `created-refresh-required`, `cancelled`, `failed`, or `recovery-required`.

The supported parents are a literal Maven aggregator POM with a complete existing reactor, or a static Gradle root with matching Groovy or Kotlin settings/build DSL and complete existing declarations. For Maven, the child inherits the aggregator's literal coordinates. For Gradle, the child gets the Java plugin. Both get conventional empty Java source/test directories. Profiles that alter Maven structure, dynamic Gradle settings, custom project-directory mapping, mixed models, a separate child JDK, and IntelliJ-native `.iml` modules require later review and are rejected here.

The apply path uses an exclusive per-root lock, hidden sibling staging, a parent backup, parent identity and content checks, and under-lock checks of the existing Maven/Gradle graph and Gradle root build before a child rename and parent-file replacement. It verifies the resulting static build graph. Before the parent replacement, cancellation rolls back the generated child. After successful file commit, a failed JDT refresh leaves the files in place and returns a retryable refresh plan. If a file is changed by another process during rollback, it is left for manual recovery rather than deleted. The lock only coordinates this backend; independent filesystem writers are not locked by it.

The Project root's existing New action (used by `Alt+Insert` and the context menu) now includes Module. The current adapter requests a name, shows the exact parent addition and child build file for explicit confirmation, then creates and resyncs. It requires project trust and confirms the Java engine reports `expectedModulePath`; the static graph fingerprint alone does not prove JDT import. Unsupported parents stop before confirmation. A failed Java import leaves the created files and offers Import Project. No executable build command runs inside the file-stage backend; Java resync may execute the project's build configuration after confirmation.

This is a temporary input box and confirmation flow. IntelliJ's New Module wizard pages, default choices, JDK selection, and installed screen behavior remain unobserved and unverified.

## Sources and evidence

- [IntelliJ IDEA Modules](https://www.jetbrains.com/help/idea/2026.3/creating-and-managing-modules.html): New Module is a wizard from Project `Alt+Insert → Module`, distinct from importing existing sources.
- [Maven multiple modules](https://maven.apache.org/guides/mini/guide-multiple-modules.html): the aggregator's `<modules>` list supplies reactor membership.
- [Gradle multi-project builds](https://docs.gradle.org/current/userguide/multi_project_builds.html): `settings.gradle(.kts)` `include` defines child projects, with a matching child directory.
- `node --test test/new-module-core.test.js test/new-module-vscode.test.js test/project-window.test.js`: fixture-level review, commit, stale-review, cancellation, rollback, Project New routing, and JDT resync contract checks. This does not verify the installed UI or a live Maven/Gradle execution.
