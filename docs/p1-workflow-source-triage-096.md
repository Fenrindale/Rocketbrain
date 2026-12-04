# P1 workflow source triage, 0.96

2026-12-05. This pass rechecked all **50 P1** IDs that the frozen 184-workflow ledger marked `missing-or-uncertain`. The [machine-readable review](p1-workflow-source-triage-096.json) records each ID, a bounded source classification, exact repository paths where related behavior was found, and the remaining gap. The base source head is `09d4f524`; the DataGrip Project Analysis row alone was rechecked after source commit `3de560b0` was integrated. The input census was based on an earlier head; this pass does not rewrite that frozen ledger.

| Source classification | P1 rows | Meaning |
| --- | ---: | --- |
| Bounded source route | 3 | A specific entry and behavior exist; installed outcome remains unobserved |
| Related but partial source | 18 | Related code exists but does not cover the stated workflow |
| No dedicated route found | 21 | Scoped search found no complete Rocketbrain route; this is not whole-product absence proof |
| Host behavior unknown | 8 | Code OSS might supply the behavior, but the packaged host was not verified |

Two inherited false negatives are clear at this source head: the Project tool-window context menu invokes `list.find` for **Speed Search** in [the workbench](../desktop/workbench/rocketbrainTitlebar.ts), and **Settings for New Projects** now opens a separate staged defaults dialog whose six values reach later Java project wizards through [the new-project controller](../src/java/new-project-vscode.js). Neither has an original-versus-installed acceptance result.

Related but incomplete paths include [structural search](../src/java/source-analysis-vscode.js) and [inspection profiles](../src/java/inspections-vscode.js) without a structural-template-to-inspection bridge; [saved thread-dump inspection](../src/java/jvm-diagnostics-vscode.js) without external clipboard entry; [Git Shelf](../src/vcs/shelf-vscode.js) without arbitrary patch file/clipboard exchange; [project scopes](../src/project-scopes.js) without scope colors; and [offline heap inspection](../src/java/hprof-vscode.js) without a live debugger Memory tab. [DataGrip Project Analysis](datagrip-project-analysis-source-096.md) now has a bounded local SQL route, while broader language/provider analysis and the installed result remain open.

Next implementation candidates from the scoped search are DataGrip cloud discovery, durable DDL data-source mapping, Quick Lists, Flyway and Liquibase project flows, Java Encapsulate Fields/Extract Class/Extract Superclass, Project Structure Facets, and Implement/Override generation. For host-unknown rows, inspect the exact packaged Code OSS action and installed result before declaring a missing feature or duplicating it.

This is **source triage only**. It sent no input to IntelliJ IDEA, DataGrip or Rocketbrain. The original/installed same-input gates remain 0/322 selected screens, 0/357 provider connections and 0/400 selected keys. The 50 classifications are not a product completion percentage. Validation checked all 50 expected IDs exactly once, every cited path, and `git diff --check`.
