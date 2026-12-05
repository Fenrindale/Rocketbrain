# P2/P3 workflow source triage, 0.97

2026-12-05. This pass reviewed all **88 P2/P3** IDs marked `missing-or-uncertain` in the frozen 184-workflow census. The [machine-readable inventory](p2-p3-workflow-source-triage-097.json) gives each ID, priority, bounded source classification, exact related code paths, and the missing step. It uses Rocketbrain source head `497f8855` and the existing reference [census](workflow-census-delta-096.md). The census retains each requirement's official-reference URLs. This pass did not inspect JetBrains code, binaries, or assets.

| Source classification | Rows | Interpretation |
| --- | ---: | --- |
| Bounded source route | 0 | No complete owned entry and behavior were established in this scoped pass |
| Related but partial source | 27 | A nearby implementation exists; the stated workflow is broader |
| No dedicated route found | 41 | Scoped search found no dedicated Rocketbrain flow; this is not proof of whole-product absence |
| Host behavior unknown | 20 | The packaged Code OSS host may provide part of the behavior, but it was not checked |

The clearest partial paths are DataGrip's [embedded regex validation](../src/db/embedded-language-vscode.js) without explanation/fragment tools, [SQL run configurations](../src/db/sql-run-configurations-vscode.js) without compound runs, [project scopes](../src/project-scopes.js) without scope colors, and [Java Repair IDE](../src/java/cache-recovery-vscode.js) plus DataGrip analysis restart without a DataGrip stepwise repair flow. On the IntelliJ side, Spring Data JPA repository analysis does not establish Jakarta Data/JDQL; native-image build paths do not establish native source debugging; the Java test runner does not establish JavaScript testing. React/Vue editing does not establish Next.js/Nuxt conventions, and the interactive HTTP Client does not establish `.http` CLI execution.

Emmet, accessibility, folding, multi-cursor, Markdown preview, Smart Keys, shell editing, image preview, text direction, and command-line entry points need inspection of the **exact packaged Code OSS host** before being called present or absent. The source rows deliberately classify these as `host-unknown`. Source-only absence findings for XSLT running, spelling dictionaries, macros, printing, TODO indexing, Bazel, external test-management, Terraform/OpenTofu, and several refactorings remain implementation candidates after the higher-priority screen gates.

This is **source triage only**. No new original IntelliJ IDEA/DataGrip or Rocketbrain installed UI input was sent while Windows unlock was unconfirmed. Same-input acceptance remains 0/322 selected screen gates, 0/357 provider connections, and 0/400 selected key pairs. These 88 rows and the older 216-feature table have different scopes and do not form a product completion percentage. Validation checked all 88 expected IDs exactly once, every 70 cited source-path references, and the classification totals.
