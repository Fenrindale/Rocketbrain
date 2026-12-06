# P0-SCREEN-001–015 source recheck

Date: 2026-12-06. Compared `docs/p0-source-gap-audit-20261202.json` with product source through `b1f89187` and the documentation-only `94f9596d` (package version 0.280.0). This document is committed in the separate observation worktree; the JSON ledger is unchanged. **Original-product ↔ installed-Rocketbrain paired acceptance is 0 for each of these 15 screens.** Passing source tests cannot raise that count.

The ledger has no `sourceGateAudit` object on screens 001–015. There is therefore no existing gate finding to call stale or to silently invent. The table records source evidence and proposed status only. `present-bounded` means an entry, surface and result path exists in source with explicit scope limits; it does not mean reference parity.

| Screen | Recommended `sourceStatus` | Stale fields | Direct source/test evidence | Paired |
| --- | --- | --- | --- | ---: |
| 001 IDEA Project | `partial` → retain | `largestGap`, `nextTask`, `currentSource.entry/surface/result` incomplete | `src/project-tree.js` `externalLibraries`/`libraryChildren`/`ensureMemberState`/`getChildren`; `src/project-window-vscode.js` `registerProjectWindow`; `src/java/library-source-vscode.js` `openProjectClass`; `test/project-window.test.js` Members/Library Contents and `test/java-library-project-open.test.js`; `test/desktop-workbench.test.js` Group Tabs/Space popup | 0 |
| 002 Run Configurations | `present-bounded` → retain | `largestGap`, `nextTask`, `currentSource.entry` incomplete | `desktop/workbench/rocketbrainTitlebar.ts` `openRunConfigurations` and registered Java `main()` glyph-margin Run/Debug popup; `src/java/context-launch-vscode.js` main gutter targets; `src/java/run-configuration-dialog-vscode.js`; `src/java/workbench.js` `launchConfiguration`; `test/desktop-workbench.test.js` registered Java main gutter glyph, `test/java-run-config-dialog.test.js` | 0 |
| 003 Search Everywhere | `partial` → retain | None established | `desktop/workbench/rocketbrainTitlebar.ts` `openSearchEverywhereDialog`; `src/navigation.js` `collectPopupResults`; `test/desktop-workbench.test.js` Search Everywhere tabs/filters/Find transfer. The transfer forwards query/options, not an identical retained result set. | 0 |
| 004 Database Output | `present-bounded` → retain | `largestGap`, `nextTask`, `currentSource.surface/result` incomplete | `desktop/workbench/rocketbrainTitlebar.ts` `database-output-results` settings and `placeQueryResults`; `src/results.js` result placement; `src/ui/results.js` Output/Result/Plan; `test/desktop-workbench.test.js` Show results in; `test/results.test.js` Editor grid and Query Plan | 0 |
| 005 Database Services | `present-bounded` → retain | `largestGap`, `nextTask`, `currentSource.surface` incomplete | `src/db/services-vscode.js` `registerDatabaseServices`; `src/db/services-model.js` `servicesSnapshot`; `src/db/session-control.js`; `desktop/workbench/rocketbrainTitlebar.ts` `database-output-results` and central source `Session control`; `test/db-services.test.js`, `test/data-source-dialog-session.test.js`, `test/desktop-workbench.test.js` internal visibility | 0 |
| 006 Settings/Plugins | `present-bounded` → retain | None established | `desktop/workbench/rocketbrainTitlebar.ts` `openSettingsDialog`/`pluginDrafts`; current build's gallery and full reference plugin contract remain unproven | 0 |
| 007 Quick Usages | `partial` → retain | None established | `src/java/usage-vscode.js` `createUsageSearch`; `src/java/usage-popup-vscode.js` `createUsagePopup`; original popup geometry and installed path remain unpaired | 0 |
| 008 Refactoring preview | `partial` → retain | None established | `src/java/refactor-preview-view.js` still rejects exclusion of required code edits and permits optional comment groups; `src/java/refactoring.js` safeguards apply/undo | 0 |
| 009 DataGrip console files | `present-bounded` → retain | None established | `src/db/datagrip-files-vscode.js`; `src/db/managed-console-files.js`; `test/datagrip-files-vscode.test.js` and `test/managed-console-files.test.js` keep same-source moves and F4 source binding bounded | 0 |
| 010 Result grid | `present-bounded` → retain | `largestGap`, `nextTask`, `currentSource.surface/result` incomplete | `src/results.js`/`src/ui/results.js` toolbar, rectangular range and same-type multi-cell SQL expression, edit and transaction paths; `src/database-workbench.js` transaction isolation picker; `test/table-direct-cell-ui.test.js` range/expression, `test/mysql.test.js` isolation, `test/results.test.js` staged edit paths. Installed layout and original behavior remain unpaired. | 0 |
| 011 Java completion/intention | `partial` → `present-bounded` | `largestGap`, `nextTask`, `currentSource.surface/result` | `src/java/second-basic-completion.js` `registerBasicCompletionCycle`/`registerSecondBasicCompletion`; `src/java/code-information-vscode.js` `registerCodeInformation`; `desktop/workbench/rocketbrainTitlebar.ts` `installIntentionPreview`; `test/java-second-basic-completion.test.js`, `test/code-information-popup.test.js`, `test/desktop-workbench.test.js` Alt+Enter preview | 0 |
| 012 Maven/Gradle tool windows | `present-bounded` → retain | None established | `src/java/build-tool-windows-vscode.js` `registerBuildToolWindows`; `src/java/build-tool-window-model.js`; inherited goals, full Gradle graph and link/unlink controls remain missing | 0 |
| 013 Java Debug | `partial` → `present-bounded` | `largestGap`, `nextTask`, `currentSource.surface/result` incomplete | `src/java/debug-tool-vscode.js` saves and automatically evaluates watches on stopped/selected frames, guarding manual Pause and stale replies; `test/java-debug-tool.test.js` watch restart/stale frame tests; `src/java/debug-tool-view.js` Memory is explicitly a placeholder. Native inline values, heap counts and full reference pane/flow remain missing. | 0 |
| 014 Database Explorer actions | `partial` → retain | `largestGap`, `nextTask` incomplete; `currentSource` accurate for the Explorer path | `src/db/database-explorer-actions-vscode.js` node actions and seeded table designer; `src/db/database-explorer-tree.js` schema counts/All Namespaces; adjacent separate Data Sources window in `desktop/workbench/rocketbrainTitlebar.ts` `openDataSourcesAndDrivers`; `test/database-explorer-context.test.js`, `test/database-explorer-new-object.test.js`, `test/data-source-dialog-session.test.js` | 0 |
| 015 Explain/plan | `present-bounded` → retain | `currentSource.result` incomplete | `package.json` `rocketbrain.sql.explainMenu`; `src/ui/results.js` `renderQueryPlan`; `src/results.js` `openQueryPlanDiagram`; `src/db/explain-plan-graphics.js` `flameSegments`/`planDiagramHtml`; `test/explain-plan-graphics.test.js`, `test/results.test.js` Query Plan. The diagram remains a bounded static SVG. | 0 |

## Replacement wording for stale or incomplete fields

### 002 — native Java main gutter entry

- `largestGap`: “The central Run/Debug Configurations dialog, top picker and bounded templates save and launch. Registered Java `main()` methods also have a native glyph-margin Run/Debug popup distinct from breakpoints. Per-template fields, context-sensitive enablement, exact original placement and installed click results remain unpaired or incomplete.”
- `nextTask`: “Pair top widget, menu, Alt+Shift+F10 and the existing `main()` gutter glyph with IDEA and installed Rocketbrain; fill only the observed missing template fields and launch routes.”
- `currentSource.entry`: retain `desktop/workbench/rocketbrainTitlebar.ts` / `openRunConfigurations`, and add its Java main gutter glyph popup plus `src/java/context-launch-vscode.js` / main gutter targets.

### 001 — Project Members, Library Contents, External Libraries

- `largestGap`: “Project/Packages/Project Files/Open Files, Group Tabs, Space preview and bounded header options have source paths. Members creates navigable Java class/field/method nodes from document symbols; imported External Libraries lists physical JARs; Library Contents expands approved JAR/class-directory entries in Packages. Module creation, full node-specific New/context actions, original off-state geometry and installed clicks remain unpaired or absent.”
- `nextTask`: “Pair Group Tabs on/off, Members, Library Contents, External Libraries class open, Space preview and node New/context actions in IDEA and installed Rocketbrain; implement the observed Module creation and remaining node paths.”
- `currentSource.entry`: `src/database-workbench.js` / `registerProjectWindow` call, with the implementation at `src/project-window-vscode.js` / `registerProjectWindow`; the titlebar/Alt+1 is a separate workbench route.
- `currentSource.surface`: `src/project-window-vscode.js` / `registerProjectWindow` plus `src/project-tree.js` / `getChildren` — four modes, options, members and imported-library projections.
- `currentSource.result`: `src/project-tree.js` / `setViewMode` and `src/java/library-source-vscode.js` / `openProjectClass` — persisted view state and a guarded selected JAR class route. This does **not** implement Module creation.
- Status stays `partial`: the reference result includes creation of a module, which still has no matching Project New transaction.

### 004 — Database Output placement

- `largestGap`: “Output/Result/Query Plan and client-qualified rows have source paths. Settings now stages Editor, Services and Database Output result locations and moves the live results view; Editor can stack per-statement result grids. Complete client rebinding, duplicate-name presentation, all original output policies and installed switching remain unpaired.”
- `nextTask`: “Pair SQL execution, Alt+8, Editor/Services/Database Output placement, client switching, close/reopen, transaction state and plan selection in DataGrip and installed Rocketbrain; implement the observed missing policy and rebinding branches.”
- `currentSource.surface/result`: retain `src/results.js`/`src/ui/results.js` for the Output tabs and add `desktop/workbench/rocketbrainTitlebar.ts` / `placeQueryResults` plus `src/results.js` / `onResultsLocationChanged` for saved result location and view movement.

### 005 — Services session controls

- `largestGap`: “Central Data Sources now stages Single shared, Two sessions (shared and introspection), or Dedicated session control for supported MySQL/MariaDB profiles; Output and Results settings can show internal sessions. Services distinguishes default/admin, introspection, editor, dedicated and table clients and guards per-session actions. Exact reference hierarchy, live transition/error/restart behavior, other providers and installed selection are unpaired.”
- `nextTask`: “Pair each session-control setting and reconnect transition, internal-session visibility, selected client jump, disconnect, commit and rollback across original DataGrip and installed Rocketbrain; implement only observed missing hierarchy/actions.”
- `currentSource.surface`: retain `src/db/services-vscode.js` and add `desktop/workbench/rocketbrainTitlebar.ts` / `openDataSourcesAndDrivers` and `database-output-results` settings plus `src/db/session-control.js` for source policy and visibility.

### 011 — completion, documentation, intention

- `largestGap`: “Desktop repeated Ctrl+Space now retriggers the editor suggestion widget and injects bounded indexed Java candidates; separate Quick Picks remain a fallback outside Desktop. Ctrl+Q can move documentation into a dedicated tool window, and Alt+Enter shows a persistent side preview for edit actions, including resolved edits. Exact IDEA popup geometry, broader library candidates, import edits for expanded completions, all action previews and installed results remain unpaired.”
- `nextTask`: “Pair first/second/third Ctrl+Space, selection acceptance, documentation repeat, Alt+Enter action focus/preview/cancel and resulting Java edits in IDEA and installed Rocketbrain; fill the observed candidate/import/preview gaps.”
- `currentSource.surface`: `src/java/second-basic-completion.js` / `registerSecondBasicCompletion` — Desktop completion provider shares the native editor suggestion widget; Quick Pick is fallback when that provider API is unavailable.
- `currentSource.result`: `src/java/code-information-vscode.js` / `registerCodeInformation` and `desktop/workbench/rocketbrainTitlebar.ts` / `installIntentionPreview`, alongside guarded `acceptInline` in `src/java/second-basic-completion.js`.

### 010 — multi-cell edit and isolation

- `largestGap`: “The toolbar, staged single-cell and rectangular range edits, same-type selected-cell SQL expressions, and MySQL/MariaDB transaction isolation selection have source paths and tests. Full cross-type multi-cell operations, original toolbar/popup geometry, installed key and click effects, and other provider isolation contracts remain unpaired or incomplete.”
- `nextTask`: “Pair single- and multi-cell editing, SQL expression mode, Auto/Manual, isolation choice, Submit, Commit and Roll Back in original DataGrip and installed Rocketbrain; implement the observed remaining grid and provider branches.”
- `currentSource.surface/result`: add `src/ui/results.js` / `selectGridRange` and `stageSqlExpressionCells`, `src/database-workbench.js` / transaction isolation picker, and `test/table-direct-cell-ui.test.js` / selected range and `test/mysql.test.js` / isolation checks to the current toolbar/submit evidence.

### 013 — automatic watches and remaining debug panes

- `largestGap`: “DAP stopped/selected frame populates threads, frames, variables and automatically reevaluated persisted watches; manual Pause does not run watch expressions and stale responses cannot replace current values. Memory is a placeholder, native inline values and full original pane/flow remain absent or unpaired.”
- `nextTask`: “Pair breakpoints, Run/Debug widget, step/evaluate, frame changes, automatic watches, console and Memory with IDEA and installed Rocketbrain; implement the observed inline and memory gaps.”
- `currentSource.surface/result`: retain `src/java/debug-tool-view.js` / `render`, and add `src/java/debug-tool-vscode.js` / `refreshWatches`, `loadVariables`, `saveWatches` with `test/java-debug-tool.test.js` / paused-frame watch and restart checks.
- Promote `sourceStatus` to `present-bounded` by the ledger rubric: principal entry, surface and result paths exist in source, while the named pane/inline limits remain explicit. This is not installed acceptance.

### 014 — Explorer actions versus Data Sources

- `largestGap`: “Explorer has source-wired node New/Modify/SQL/navigation groups, direct Column/Index/PK/FK choices that seed an unreviewed table draft, schema counts, All Namespaces and explicit refresh. Separately, Data Sources and Drivers now opens its own staged window. Of 51 provider families, 12 have limited central adapters, 21 Basic entries route to user-supplied generic JDBC, MongoDB has a separate bounded route, and 17 Complete families lack a dedicated entry. These menu routes are **not** 51 verified connections. Object-specific editors/action families, full provider contracts, count-click geometry and installed actions remain unpaired.”
- `nextTask`: “Pair the same source/schema/table/column selections, Alt+Insert and context actions, source-count hit target, Schemas Apply/Cancel and central Data Sources window with DataGrip and installed Rocketbrain. Track each provider's Test/Apply/Explorer/SQL result separately; complete missing object dialogs only from observed behavior.”
- Keep `currentSource`: its three paths correctly describe the **Explorer action** entry/surface/result. Add `desktop/workbench/rocketbrainTitlebar.ts` / `openDataSourcesAndDrivers` and `src/db/data-source-dialog-session.js` only as adjacent Data Sources evidence; a central source dialog does not complete the Explorer screen.
- Status stays `partial`: direct New Column/Index/PK/FK currently prefills a shared table designer, and several reference object-specific dialogs/results are absent.

### 015 — plan diagram

- `currentSource.result`: `src/db/explain-plan-graphics.js` / `flameSegments` **and** `planDiagramHtml` — the latter builds a bounded, escaped SVG with parent edges; `src/results.js` / `openQueryPlanDiagram` opens its separate editor. Retain the existing limit that only reported server costs are drawn.
- Keep `largestGap` and `nextTask`: diagram pan/zoom/layout controls, raw menu customization, wider cost contracts and installed original↔Rocketbrain clicks are still unpaired. Source tests confirm rendering and escaping, not visual parity.

## Source-test execution

Tests ran in the isolated observation worktree using already installed dependencies through `NODE_PATH=D:\Workspace\Rocketbrain-source-081\node_modules`. Source files relevant to 001–015 have no diff between worktree base `726eba1a` and product commit `b1f89187`; subsequent commits changed queue/documentation and Gradle fallback/import code outside this screen slice.

- Project tree/window/library, Services, source dialog, Explorer actions, plan graphics and documentation popup: **114 passed, 0 failed**.
- Java repeated completion and results Webview: **61 passed, 0 failed, 2 runtime-dependent skips**.
- Selected Desktop Group Tabs/Space, Output settings, Data Sources and Alt+Enter: **13 passed, 0 failed**.
- Follow-up after correcting 002/010/013: selected Java main gutter glyph, selected-cell SQL expression/range and paused-frame automatic watch tests: **3 passed, 0 failed** (`node --test --test-name-pattern` against `test/desktop-workbench.test.js`, `test/table-direct-cell-ui.test.js`, `test/java-debug-tool.test.js`).

These are source and harness checks. The paired acceptance column remains zero throughout.

## 0.130 원장 반영

위의 “원장에 `sourceGateAudit`가 없다”는 문장은 최초 재감사 시점의 상태다. 이후 [105개 소스 관문 판정](p0-source-gates-001-015-130.json)을 정식 원장에 병합했다. 디버거 013은 자동 watch 경로가 확인되어 제한된 소스 경로로 판정했으며, 메모리 통계와 인라인 값의 공백은 그대로 명시했다. 원본·설치본 동일 입력 수락은 15개 화면 모두 0이다.
