# Workflow census delta, 0.96

2026-12-05. This is a read-only clean-room census of the frozen 184-workflow traceability ledger, 26 IntelliJ import flows, selected P0 screen contracts, existing Craft Anything CLI observations, public JetBrains Help, and Rocketbrain source at `5984b9d3`. The companion [machine inventory](workflow-census-delta-096.json) lists **every** workflow still classified `missing-or-uncertain` in the frozen 0.50 traceability ledger, with its ID, priority, title, and inherited provenance. It also lists all 26 import-flow source statuses. These classifications describe evidence coverage, not product completeness.

No new input was sent to the original or installed applications while Windows unlock had not been confirmed. No JetBrains code, binaries, or assets were inspected. This pass did not read Enterprise credentials or attempt a live clone.

## Coverage baseline

| Unit | Frozen/source count | What the count means |
| --- | ---: | --- |
| Baseline features | 216 | Earlier feature inventory; not the whole product |
| Workflow groups | 184 | 22 linked to selected screens, 24 with workflow-level source evidence only, 138 missing or uncertain |
| Missing or uncertain by priority | P1 50, P2 85, P3 3 | No selected screen or workflow-level source evidence in the frozen 0.50 traceability ledger |
| Selected P0 screen contracts | 46 | Source audit: 13 `present-bounded`, 33 `partial`; each has seven acceptance gates |
| IntelliJ import flows | 26 | Source census: 4 `source-implemented`, 22 `source-partial`, 0 `source-missing` |
| DataGrip provider families | 51 | 9 bounded central paths, MongoDB separate, 41 without a dedicated provider path in the 0.94 audit |
| Installed paired acceptance | 0/322 screens, 0/357 providers, 0/400 selected keys | No same-input original-versus-installed acceptance; these are independent gate sets |

The 0.95 candidate is an isolated package, while the registered user installation was 0.59.0 in the [0.95 source status](desktop-0950-source-status-20261205.md). A source test or a screen label does not close an installed gate. The P0 screen source statuses are from [the static audit](p0-source-gap-audit-20261202.json); the 184-workflow classifications are from [the frozen traceability ledger](workflow-screen-traceability-050.json).

## Priority order for the next paired pass

| Order | Contract and current source finding | Required original/installed comparison |
| --- | --- | --- |
| 1 | `P0-SCREEN-046` Java declaration link. The candidate has a Ctrl+click workbench patch and JDT forwarding, but the registered installation lacks that patch. The user's all-file failure remains unreproduced. | On the **same Java calls**, record Ctrl+hover/link, Ctrl+click, Ctrl+B, target file and line, multiple-target chooser, Back, and first use after restart. Compare the registered build with a fresh isolated candidate before treating a source patch as a fix. Existing [Craft Ctrl+click record](idea-ctrl-click-observation-20261202.md) is a starting observation, not a paired result. |
| 2 | `P0-SCREEN-029`, `P0-SCREEN-026`, `IMP-017`–`IMP-026`. Clone, account, trust, model selection, Maven/Gradle first-import options and JDT continuation have partial source routes. One uninterrupted private Enterprise clone-to-Java session has not been observed. | Verify the actual executable/profile, then the original and candidate entry, account/SSH or HTTPS choice, progress, cancel/error, clone destination, trust, Gradle/Maven settings, model roots, and Ctrl+click. Use a credential-free record. Existing [import entry](idea-import-home-open-direct-observation-20261203.md), [model choice](idea-import-model-choice-observation-20261203.md), [trust dialog](idea-import-trust-dialog-observation-20261203.md), and [Enterprise handoff audit](enterprise-clone-handoff-audit-094.md) cover only portions. |
| 3 | `P0-SCREEN-011` completion/intention. The 0.95 source uses editor suggestions for repeated Ctrl+Space, but custom candidates give the same edit on Enter and Tab; JavaDoc timing and popup placement are unpaired. | With text on both sides of the caret, compare 1/2/3 presses, candidate order, Enter versus Tab edit, Ctrl+Q, Alt+Enter preview, Escape, and settings after restart. See [0.95 popup audit](java-completion-popup-source-audit-095.md). |
| 4 | `P0-SCREEN-035` Run Anything. The source uses Quick Pick plus separate command-palette/recent-project routes; the single reference popup, history and context controls are not reproduced. | Compare double Ctrl, selection, `?`, `open`, command text, Shift/Alt actions, cancellation, run output, and recent history in the same project. See [0.95 source audit](idea-run-anything-source-095.md). |
| 5 | DataGrip provider connection contract. The 0.94 audit finds 41 provider families without a dedicated route; 0/357 provider gates have paired installed acceptance. | Start with the already captured provider menu and PostgreSQL/MySQL/MariaDB dialogs. Compare entry, conditions, field layout, Test/Apply/Cancel, error, Explorer result and restart for a supported bounded route; separately list families whose menu entry has no usable connection path. See [seven-gate audit](datagrip-data-source-seven-gate-audit-094.md). |

`IMP-025` and `IMP-026` were updated after the 0.50 workflow map: optional Maven settings and a Gradle first-import settings dialog have bounded source paths. They remain `source-partial` in the 26-flow census because the settings and installed outcomes are incomplete. `IDEA-OFFICIAL-GAP-124` likewise has a **new bounded source entry**, File > New Projects Setup > Settings for New Projects, but that command opens the Maven settings page only. The separate project/default settings scope required by [JetBrains' public settings guide](https://www.jetbrains.com/help/idea/2026.3/configure-project-settings.html) is not represented by that entry. The companion inventory records this as a source delta, leaving the frozen `missing-or-uncertain` classification intact until its full contract is re-audited.

## P1 workflow routes needing direct audit

These entries are among the 50 P1 `missing-or-uncertain` workflows. “No route found” means only the stated Rocketbrain source scope was searched; it is not proof about every host capability.

| ID | Evidence in current source | Next required gate |
| --- | --- | --- |
| `DG-WF-CLOUD-DISCOVERY-001` | Home cloud rows and Explorer entries explicitly carry `Cloud provider discovery is not implemented.` and no command. [JetBrains' cloud flow](https://www.jetbrains.com/help/datagrip/2026.3/clouds.html) includes provider account discovery and creation of a data source. | Observe original New > Data Source from Cloud Provider and Cloud tab; build account selection, discovery, source creation, cancel/error/reopen. |
| `DG-WF-DDL-MAPPING-001` | No dedicated DDL mapping route found under `src`, `desktop/workbench`, or `package.json` in a scoped source search. [JetBrains' DDL mapping guide](https://www.jetbrains.com/help/datagrip/2026.3/databases-in-the-version-control-system.html) describes persistent source mappings and update direction. | Observe DDL Mappings tab and scope; implement mapping storage, direction, update, cancellation and restart. |
| `DG-NEW-PROJECT-ANALYSIS` | A Processes dialog exists only in Java mode, requests `rocketbrain.java.projectAnalysis.snapshot`, and shows a disabled Pause control. No DataGrip-specific analysis path was found in the scoped DB workbench search. [JetBrains' DataGrip guide](https://www.jetbrains.com/help/datagrip/2026.3/project-analysis.html) covers readiness/progress and analysis control. | Observe DataGrip scanning and analysis states, pause/resume, exclusions and restart; connect a DB-specific state model. |
| `DG-NEW-QUICK-LISTS` | A `Quick Lists` category string appears in desktop menu classification, but no edit/create/launch route was found in the scoped source search. The [official settings page](https://www.jetbrains.com/help/datagrip/2026.3/settings-quick-lists.html) is the reference. | Observe create, action selection, shortcut, popup ordering, cancel, persistence. |
| `IDEA-OFFICIAL-GAP-124` | File menu and command exist in `desktop/workbench/rocketbrainTitlebar.ts`; the command directly opens `build-tools-maven`. This is a partial source delta, not complete settings scope. | Compare settings for new projects with an opened project's settings; verify scope indication, effect on newly created project and persistence. |
| `IDEA-OFFICIAL-GAP-082`, `IDEA-OFFICIAL-GAP-112`, `IDEA-OFFICIAL-GAP-134` | Frozen workflow map has no direct paths. No new source-level acceptance was claimed here. | Audit tool-window tree search, Implement/Override chooser and generated edits, and startup task configuration/result respectively. |

The remaining **42 P1** and **88 P2/P3** missing-or-uncertain workflow rows are in the companion JSON. They require triage against current source before being called absent. Recheck source aliases and host features first, then add an acceptance screen or explicit bounded source path with provenance. Do not promote the 216-feature count into a whole-product percentage.

## Observation protocol after unlock

Confirm the foreground is no longer LockApp, the actual original and Rocketbrain executable versions, and the active profiles. Run the paired gates in the order above, using the same owned test project, screen geometry, pointer/keyboard input, and server state. For each gate record entry location, enablement, popup/dialog geometry and focus, input/cancel, error, success, and reopen/restart. Save screenshots and sanitized Craft CLI transcripts under separate original and candidate paths, then update the frozen-ledger successor only with witnessed outcomes. The existing captures are historical and cover a small subset; no new original observation is claimed in this census.
