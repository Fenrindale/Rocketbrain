# P0 screens 016–030: seven source gates each

2026-12-06. Proposed `sourceGateAudit` values for the 15 rows that lack this field in `docs/p0-source-gap-audit-20261202.json`. Source baseline: `94f9596d` plus this documentation branch; no product code was changed. The seven gate keys are `entry`, `enablement`, `surface`, `inputCancel`, `error`, `success`, and `restart`. `bounded` means a limited Rocketbrain route addresses that gate; `partial` means a related route exists but a required branch, screen, or result is missing; `absent` means no route for the specified result was found; `host` means pinned Code OSS/Git owns generic behavior. These are **source dispositions only**. Original ↔ installed paired acceptance remains **0/105** for these screens and **0/322** overall; no GUI input was sent. Paths below are source or source-test pointers, not proof of installed input.

The reference gate text is in `docs/requirements-coverage-ledger-20261202-p0ScreenContracts-0001.json`. The screen-level recheck and limitations are in `docs/p0-source-recheck-016-030-130.md`. Each table has exactly seven gates; a `partial` gate can still contain a working bounded subpath.

## 016 — Git Log and Commit

| Gate | Status | Source finding | Evidence |
| --- | --- | --- | --- |
| entry | bounded | Rail, View/Git menu, `Alt+9`, `Alt+0`, and `Ctrl+K` route to separate Log/Commit views; installed placement is unpaired. | `desktop/workbench/rocketbrainTitlebar.ts` `gitLogContainer`; `src/vcs/git-tool-windows-vscode.js` |
| enablement | partial | Trusted local workspace repository detection and empty state exist; detached HEAD, remote/auth state, and multi-repository parity are incomplete. | `src/vcs/git-tool-windows-vscode.js` `registerGitToolWindows`; `src/vcs/git-tool-window-model.js` |
| surface | partial | Branches, commits, changed files, details, staged/unstaged lists and message exist; graph lanes, changelists, full filters and checks do not. | `src/vcs/git-tool-windows-vscode.js` `logBody`/`commitBody`; `test/git-tool-windows.test.js` |
| inputCancel | partial | Branch choice, diff, stage/unstage and reviewed commit act on selected Git state; date/author filters and Push review/cancel are missing. | `src/vcs/git-tool-windows-vscode.js`; `src/vcs/git-tool-window-model.js` `stageFile`/`unstageFile`/`commitStaged` |
| error | partial | Repository/index/HEAD recheck and Git commit failure surface exist; no corresponding Push/auth recovery flow. | `src/vcs/git-tool-window-model.js` `commitStaged`; `test/git-tool-windows.test.js` |
| success | partial | Local staged-index commit and Log refresh have source tests; remote tracking after Push is not implemented in this view. | `src/vcs/git-tool-window-model.js`; `test/git-tool-windows.test.js` |
| restart | partial | Commit display options persist in `workspaceState`; full filter, selection, panel mode and last-message policy are not established. | `src/vcs/git-tool-windows-vscode.js` `rocketbrain.gitToolWindows.options` |

## 017 — Test Results

| Gate | Status | Source finding | Evidence |
| --- | --- | --- | --- |
| entry | partial | JUnit/TestNG run results reveal a dedicated view and discovered tests support Run/Debug; the complete gutter, Project folder, Structure and widget entry matrix is unpaired. | `src/extension.js` `registerIndependentJavaTools`; `src/java/independent-tools-vscode.js` `registerTestResultsView`; `src/java/test-results-vscode.js`; `test/java-test-results-view.test.js` |
| enablement | partial | Exact run/test IDs distinguish running, failed and stale sessions; every pre-discovery, ignored, stopped and stale-build branch is not covered. | `src/java/test-results-model.js` `createTestResultsStore`; `test/java-test-results-model.test.js` |
| surface | partial | Split tree/console, filters, sort, Test History and assertion diff exist; coverage result presentation and complete Test Runner Settings are absent. | `src/java/test-results-vscode.js`; `test/java-test-results-view.test.js` |
| inputCancel | partial | Selection, `F4`, diff, selected Debug and rerun are routed; automatic rerun, all scroll preferences and close/Stop parity remain. | `src/java/test-results-vscode.js`; `test/java-test-results-view.test.js` |
| error | partial | Runner events and assertion expected/actual are bound to a run; build/discovery/process failure presentation is not fully paired. | `src/java/test-results-model.js`; `src/java/test-results-vscode.js` |
| success | bounded | Bounded result tree retains exact run/test identity, status, output and rerun target; no installed match is inferred. | `src/java/test-results-model.js`; `test/java-test-results-model.test.js` |
| restart | absent | The result store keeps up to ten sessions in an in-memory array; no result-session/filter restoration route was found. | `src/java/test-results-model.js` `MAX_SESSIONS`/`createTestResultsStore` |

## 018 — Data Import and Export

| Gate | Status | Source finding | Evidence |
| --- | --- | --- | --- |
| entry | partial | Result-grid CSV/TSV/XLSX and large-file import/export buttons exist; Explorer and drag entry plus table-copy parity are incomplete. | `src/results.js` `import-xlsx`/`import-stream`; `src/ui/results.js` |
| enablement | partial | CSV/TSV/XLSX and supported table/grid states are handled; query source, new table and read-only/provider matrix is narrower. | `src/db/import-stream-vscode.js`; `test/import-stream-vscode.test.js` |
| surface | partial | Mapping and preview are shown; no unified DataGrip import/export dialog with extractor and scope controls. | `src/ui/results.js` `renderBulk`; `src/db/import-stream-vscode.js` |
| inputCancel | partial | File/sheet/formula/blank choices and explicit Commit are reviewed; full encoding, conversion, transpose and export-control cancellation are absent. | `src/db/import-stream-vscode.js`; `test/import-stream-vscode.test.js` |
| error | partial | Streaming review/commit/rollback stages have classified failures; all mapping, duplicate, destination and connection-loss outcomes are not paired. | `src/db/import-stream-vscode.js`; `test/import-stream-grid.test.js` |
| success | bounded | Supported imports reach reviewed DB writes and supported export creates selected output; cross-provider and full extractor fidelity remain unpaired. | `src/results.js`; `src/db/import-stream-vscode.js`; `test/import-stream-grid.test.js` |
| restart | partial | DB writes and exported files survive externally; no DataGrip-like last extractor/mapping/destination/history restoration was established. | `src/results.js`; `src/db/import-stream-vscode.js` |

## 019 — Schema Object Editor

| Gate | Status | Source finding | Evidence |
| --- | --- | --- | --- |
| entry | bounded | New/Modify Table and related object seed commands open the table designer from supported Explorer context. | `src/db/schema-designer-vscode.js` `rocketbrain.schema.createTable`/`editTable`; `test/database-explorer-new-object.test.js` |
| enablement | partial | Trust, existing table, review revision and supported MySQL/MariaDB DDL paths are guarded; other providers and permissions remain narrower. | `src/db/schema-designer-vscode.js` `openDesigner`/`applyDesigner`; `test/db-authoring.test.js` |
| surface | partial | Form covers columns, keys, indexes, FKs and SQL review; DataGrip object tree, tabs, Grants and DBMS-specific pages are incomplete. | `src/db/schema-designer-vscode.js` `designerHtml` |
| inputCancel | partial | Draft validation, read-only exact SQL preview, modal Apply and cancellation exist; free SQL preview editing/regeneration is absent. | `src/db/schema-designer-vscode.js` `reviewDesigner`/`acknowledge`; `test/db-authoring.test.js` |
| error | bounded | Validation, stale draft, dependency approval, preflight refusal and guarded recovery states are shown for supported DDL. | `src/db/schema-designer-vscode.js` `handle`; `test/db-authoring.test.js` |
| success | partial | Reviewed DDL can apply; full Explorer and open data-tab refresh after Apply is not established. | `src/db/schema-designer-vscode.js` `applyDesigner`; `test/db-authoring.test.js` |
| restart | partial | Applied DDL persists on the server; an unapplied draft, editor placement and last selected DBMS settings are not restored here. | `src/db/schema-designer-vscode.js` `records`/`dispose` |

## 020 — Database Settings and Keymap

| Gate | Status | Source finding | Evidence |
| --- | --- | --- | --- |
| entry | bounded | File, toolbar and `Ctrl+Alt+S` open one Settings tree; grid Data View settings has a bounded route. | `desktop/workbench/rocketbrainTitlebar.ts` `openSettingsDialog`; `test/desktop-workbench.test.js` |
| enablement | partial | Java/Database mode and active bindings are read, but global/project scope, every focused editor context and named scheme conditions are incomplete. | `desktop/workbench/rocketbrainTitlebar.ts` `renderKeymapPage` |
| surface | partial | Database pages, search and editable Windows-profile keybindings exist; named scheme lifecycle, mouse gesture editor and full action tree are missing. | `desktop/workbench/rocketbrainTitlebar.ts` `renderKeymapPage`; `docs/settings-keymap-data-editor-045-source.md` |
| inputCancel | partial | Individual key add/change/remove/reset, conflict review and Apply/Cancel work; inherited schemes, arbitrary two-stroke/mouse import and full conflict choices do not. | `desktop/workbench/rocketbrainTitlebar.ts` `keybindingEditing.addKeybinding`; `test/desktop-workbench.test.js` |
| error | partial | Duplicate shortcut and changed/unsafe five-action import source are rejected; OS interception and all settings-write failures are not paired. | `src/jetbrains-keymap-import.js`; `test/desktop-workbench.test.js` |
| success | partial | Supported grid settings and custom keybindings alter their target behavior; full SQL dialect, all DataGrip settings and scheme-wide action behavior are absent. | `desktop/workbench/rocketbrainTitlebar.ts`; `src/results.js`; `test/desktop-workbench.test.js` |
| restart | bounded | Applied user settings and Code OSS custom keybindings persist; named JetBrains scheme switching/restoration is unavailable. | `desktop/workbench/rocketbrainTitlebar.ts` `keybindingEditing.addKeybinding`; `test/desktop-workbench.test.js` |

## 021 — Spring Boot Services

| Gate | Status | Source finding | Evidence |
| --- | --- | --- | --- |
| entry | partial | Managed Run/Debug sessions and Services tool window exist; every Spring gutter, shortcut and Add Service entry is not paired. | `desktop/workbench/rocketbrainTitlebar.ts` `toolWindow('Services'`; `src/java/run-tools.js` |
| enablement | bounded | Only an owned live Spring session with a unique matching local Windows Actuator listener PID gets runtime children; unrelated/ambiguous PID stays unlinked. | `src/java/run-tools.js` `linkRuntime`; `src/java/spring-services.js`; `test/java-spring-services.test.js` |
| surface | partial | Sessions show Beans, Health, Mappings and Environment controls, but IDEA's service tree/docking and source actions remain incomplete. | `src/java/run-tools-view.js` `springCategory`; `test/java-run-tools.test.js` |
| inputCancel | partial | Run/Stop/Rerun, Connect/Refresh and Health are wired for an owned session; grouping, detached service window and Bean/Mapping navigation are not. | `src/java/run-tools.js`; `src/java/run-tools-view.js` |
| error | partial | Missing/ambiguous PID or unavailable Actuator leaves the session unlinked; full JDK/build/401/404/port error presentation is unpaired. | `src/java/run-tools.js` `linkRuntime`; `src/java/spring-services.js` |
| success | bounded | Matching adapter PID and local listener PID attach bounded Actuator observations to that same running session. Code navigation is still missing. | `src/java/run-tools.js` `linkRuntime`; `test/java-run-tools.test.js` |
| restart | partial | Run configurations can be saved; prior runtime PID, ended sessions and Actuator attachment are not restored as the original service state. | `src/java/run-tools.js` `records`/`runtimeLink`; `src/java/workbench-model.js` |

## 022 — Git Conflicts and Merge

| Gate | Status | Source finding | Evidence |
| --- | --- | --- | --- |
| entry | partial | Git/SCM Resolve Conflicts opens a current merge-file list; automatic post-merge prompt and Abort entry are missing. | `desktop/workbench/rocketbrainTitlebar.ts` `openGitConflicts`; `test/desktop-workbench.test.js` |
| enablement | partial | The live Git SCM merge group selects unresolved files; text/binary, rebase/cherry-pick and dirty-state branches are not modeled like IDEA. | `desktop/workbench/rocketbrainTitlebar.ts` `openGitConflicts` |
| surface | host | Rocketbrain lists conflicts, then pinned Code OSS owns the generic three-way Merge Editor; IDEA-specific list and pane controls are absent. | `desktop/workbench/rocketbrainTitlebar.ts` `git.openMergeEditor`; `docs/idea-git-conflicts-2026-12-03.md` |
| inputCancel | partial | List Cancel closes without index writes; selected Manual opens host editor. Yours/Theirs, sequential finish and guarded Abort are missing. | `desktop/workbench/rocketbrainTitlebar.ts` `openGitConflicts`; `test/desktop-workbench.test.js` |
| error | host | Generic Git/Merge Editor reports its own save/merge state; Rocketbrain lacks a complete conflict-specific recovery surface. | `desktop/workbench/rocketbrainTitlebar.ts` `git.openMergeEditor`; `docs/idea-git-conflicts-2026-12-03.md` |
| success | host | Host Merge Editor can apply a selected file and Git can stage it; no IDEA-style Accept and Finish or integrated Log outcome. | `desktop/workbench/rocketbrainTitlebar.ts` `git.openMergeEditor`; `docs/idea-git-conflicts-2026-12-03.md` |
| restart | host | Git index and merge state persist through Git/Code OSS; Rocketbrain has no matching conflict-list/editor restoration policy. | `desktop/workbench/rocketbrainTitlebar.ts` `openGitConflicts`; `docs/idea-git-conflicts-2026-12-03.md` |

## 023 — Project Structure

| Gate | Status | Source finding | Evidence |
| --- | --- | --- | --- |
| entry | bounded | File/menu and `Ctrl+Alt+Shift+S` open a central Project Structure dialog. | `desktop/workbench/rocketbrainTitlebar.ts` `openProjectStructure`; `test/desktop-workbench.test.js` |
| enablement | partial | Observed JDT projects appear; only ordinary non-build-managed Java source roots are editable. SDK/build-model cases are read-only. | `src/java/project-structure-vscode.js` `editable`/`open` |
| surface | partial | Project/Modules/Libraries/limited Spring facet and JDT-ordered Dependencies are visible; Artifacts and complete facet/dependency editors are absent. | `desktop/workbench/rocketbrainTitlebar.ts` `openProjectStructure`; `src/java/project-structure-vscode.js` `publicProject`; `docs/idea-project-structure-dependencies-source-115.md` |
| inputCancel | partial | Reviewed ordinary Sources Root add/remove and dialog Cancel work; SDK, scope/order/export, library, facet and Artifact edits cannot be attempted. | `src/java/project-structure-vscode.js` `apply`; `test/desktop-workbench.test.js` |
| error | bounded | Trust, stale model, build-managed root, nested module and JDT rejection produce bounded errors before source-root mutation. | `src/java/project-structure-vscode.js` `apply` |
| success | partial | JDT source path change is refreshed and confirmed for an eligible general Java project; other requested model changes are unavailable. | `src/java/project-structure-vscode.js` `apply`; `test/desktop-workbench.test.js` |
| restart | partial | Source-root edits are submitted to JDT, but this audit has no paired restart proof for the whole SDK/module/library/facet/artifact state. | `src/java/project-structure-vscode.js` `apply`; `docs/idea-project-structure-dependencies-source-115.md` |

## 024 — Table Filter and Sort

| Gate | Status | Source finding | Evidence |
| --- | --- | --- | --- |
| entry | partial | Table browse exposes WHERE/ORDER bar, cell Filter by and local controls; every `Ctrl+F`/header/Alt-sort entry is not equivalent. | `src/ui/results.js` `renderBrowseQueryBar`/`tableCellFilter`; `test/grid-browse.test.js` |
| enablement | partial | Table browse and local/server modes are distinguished; arbitrary query result, paging, transaction and pending-edit combinations are narrower. | `src/results.js` `recordTableBrowse`; `src/ui/results.js` `renderBrowseQueryBar` |
| surface | bounded | WHERE, ORDER BY, history, sort-via-server and local filter controls render in the grid surface. | `src/ui/results.js` `browse-query-bar`/`renderBrowseQueryBar` |
| inputCancel | partial | Structured condition Apply, cell filter and clear/local controls exist; arbitrary SQL, all header gestures and exact default-view restoration are incomplete. | `src/ui/results.js` `tableCellFilter`/`renderBrowseQueryBar`; `test/grid-browse.test.js` |
| error | partial | Invalid bounded condition or browse failure can show a grid error; previous-row/filter retention across all server and connection errors is unpaired. | `src/ui/results.js` `browse-query-error`; `src/results.js` |
| success | bounded | Supported server browse records SQL in Database Output and updates matching result rows; local mode remains a separate client filter. | `src/results.js` `recordTableBrowse`; `src/ui/results.js` `localFilters`; `test/grid-browse.test.js` |
| restart | partial | Data Editor preferences can persist, but per-table WHERE/ORDER history is held in the Webview and restart restoration is not established. | `src/results.js` `dataEditorPreferences`; `src/ui/results.js` `filterHistory` |

## 025 — Database Diagram

| Gate | Status | Source finding | Evidence |
| --- | --- | --- | --- |
| entry | partial | Explorer Diagrams, selected table Show Diagram, saved layout reopen and two shortcuts exist; multi-selection and file re-entry are incomplete. | `src/db/schema-erd-vscode.js`; `test/schema-erd.test.js`; `docs/datagrip-diagram-explorer-flow-20261203.md` |
| enablement | partial | Selected table, composite FK and bounded large-schema neighborhood are handled; multi-schema/provider and incomplete metadata cases are narrower. | `src/db/schema-erd-vscode.js`; `test/schema-erd.test.js` |
| surface | partial | Nodes, FK edges, toolbar and export exist; the “popup” is a read-only editor Webview rather than floating, and analysis/layout menus are incomplete. | `src/db/schema-erd-view.js` `diagramHtml`; `test/schema-erd-ui.test.js` |
| inputCancel | partial | Move/zoom, saved placement, read-only transient preview and Escape close are wired; drag-in, graph search/analysis and full Undo are absent. | `src/db/schema-erd-view.js`; `test/schema-erd-ui.test.js` |
| error | partial | Oversized graph and stale/malformed PNG actions are bounded; metadata disappearance and all export failure restoration are unpaired. | `src/db/schema-erd-vscode.js` `exportPng`; `test/schema-erd.test.js` |
| success | partial | Selected scope, PK/FK and PNG export have source tests; UML/other formats, clipboard and cross-schema parity are absent. | `src/db/schema-erd-vscode.js`; `test/schema-erd.test.js` |
| restart | bounded | Explicit saved layout and logical profile scope use `workspaceState` and reopen by matching scope; broader display/color/UML policy is missing. | `src/db/schema-erd-vscode.js` `workspaceState`; `test/schema-erd.test.js` |

## 026 — Open Project and Import Existing Sources

| Gate | Status | Source finding | Evidence |
| --- | --- | --- | --- |
| entry | bounded | Home/File Open and Existing Sources route to a reviewed Java project selection and window choice. | `src/java/project-import-vscode.js` `registerProjectImport`; `desktop/workbench/rocketbrainTitlebar.ts` `openProjectMenu`; `test/java-project-import-vscode.test.js` |
| enablement | partial | Maven/Gradle/Eclipse/sources candidates and trust are reviewed, but complete mixed-model, SDK and Enterprise Gradle cases remain incomplete. | `src/java/project-import-vscode.js`; `src/java/workbench-source-layout.js`; `docs/enterprise-import-root-observation-113.md` |
| surface | partial | Model review, source roots and import status exist; original wizard's root/library/module/SDK step order and focus are not reproduced. | `desktop/workbench/rocketbrainTitlebar.ts`; `src/java/project-import-vscode.js` |
| inputCancel | partial | Selected model, trust and window choice are reviewed; all Back/cancel, `.idea` overwrite, SDK-add and same-path cases are not paired. | `src/java/project-import-vscode.js`; `test/java-project-import-vscode.test.js` |
| error | partial | Changed review fingerprint, missing source roots and JDT uncertainty remain pending with warnings; full Gradle/SDK/read-only recovery remains open. | `src/java/project-import-vscode.js` `resumePendingImport`; `test/java-project-import-vscode.test.js` |
| success | partial | Authorized checkout static review found 17 declared members, 15 present/reviewed and 16 roots; separate JDT saw 16/16 and one same-root declaration. Full Gradle import and installed Ctrl+click are not proven. | `docs/enterprise-import-root-observation-113.md`; `docs/gradle-custom-source-only-review-130.md`; `src/java/project-import-vscode.js` |
| restart | partial | Pending reviewed model and window handoff can resume after trust; exact model/tree/SDK/recent-project restoration in the installed app remains unpaired. | `src/java/project-import-vscode.js` `PENDING_IMPORT_PREFIX`/`resumePendingImport`; `test/java-project-import-vscode.test.js` |

## 027 — New Project Wizard

| Gate | Status | Source finding | Evidence |
| --- | --- | --- | --- |
| entry | bounded | Home, File and Project menu open the same Java New Project dialog. | `desktop/workbench/rocketbrainTitlebar.ts` `openNewProject`; `test/desktop-workbench.test.js` |
| enablement | partial | Java/Kotlin/Empty, build system, JDK, sample and Git choices exist; Spring/template families and in-wizard JDK download are narrower. | `src/java/new-project-vscode.js`; `src/java/new-project-core.js` |
| surface | partial | Central wizard covers language, name, location, build, JDK and Create/Cancel; original template, DSL/download and branch layout are incomplete. | `desktop/workbench/rocketbrainTitlebar.ts` `openNewProject`; `docs/new-project-source-round-20261202.md` |
| inputCancel | bounded | Candidate is reviewed before writing, and dialog cancellation leaves no generated target; window/trust choice follows creation. | `src/java/new-project-vscode.js`; `src/java/new-project-core.js`; `src/java/new-project-core.test.js` |
| error | partial | Existing target, invalid JDK/path and creation failures are guarded; download/template service/build initialization branches are absent. | `src/java/new-project-core.js`; `src/java/new-project-core.test.js` |
| success | partial | Supported templates create files and can enter trust/import; framework generation and build/run readiness for every choice are unproven. | `src/java/new-project-core.js`; `src/java/new-project-vscode.test.js` |
| restart | partial | Generated files remain on disk and recent-project handoff exists; wizard defaults, SDK/window policy and installed reopen behavior are unpaired. | `src/java/new-project-core.js`; `docs/new-project-source-round-20261202.md` |

## 028 — Trust and Safe Mode

| Gate | Status | Source finding | Evidence |
| --- | --- | --- | --- |
| entry | bounded | Untrusted Open/Import/Clone paths can open a dedicated Trust/Safe Mode/Don't Open decision. | `desktop/workbench/rocketbrainTitlebar.ts` `projectTrustDialog`; `test/desktop-workbench.test.js` |
| enablement | partial | Effective workspace trust and pending Java import are checked; all parent-folder trust, DB/VCS/build capability combinations are not paired. | `src/java/project-import-vscode.js`; `desktop/workbench/rocketbrainTitlebar.ts` |
| surface | partial | Three decisions and Safe Mode route exist; trust-all-parent, Defender warning and later banner placement are not fully matched. | `desktop/workbench/rocketbrainTitlebar.ts` `projectTrustDialog`; `docs/idea-clone-safe-preview-continuation-116.md` |
| inputCancel | bounded | Don't Open/cancel prevents opening; Safe Mode skips Java sync but records reviewed model for later trust upgrade. | `src/java/project-import-vscode.js` `safeMode`; `test/java-project-import-vscode.test.js` |
| error | partial | Changed selected model or failed/cancelled open keeps import pending/rolls back its record; all blocked VCS/DB/build notices are absent. | `src/java/project-import-vscode.js`; `test/java-project-import-vscode.test.js` |
| success | partial | Trust can resume reviewed Java sync and Safe Mode remains constrained; all plugin/dependency initialization effects are not paired. | `src/java/project-import-vscode.js` `onDidGrantWorkspaceTrust`; `docs/idea-clone-safe-preview-continuation-116.md` |
| restart | partial | Host trust and pending import state have source persistence paths; exact parent trust/Safe Mode decisions and installed restart are unpaired. | `src/java/project-import-vscode.js` `PENDING_IMPORT_PREFIX`; `test/java-project-import-vscode.test.js` |

## 029 — Enterprise Clone

| Gate | Status | Source finding | Evidence |
| --- | --- | --- | --- |
| entry | bounded | Home/File/Git/VCS entries and Settings > Version Control > GitHub lead to central clone/account surfaces. | `desktop/workbench/rocketbrainTitlebar.ts` `openCloneRepository`/`renderGithubAccountsPage`; `test/desktop-workbench.test.js` |
| enablement | partial | Account token, direct HTTPS/Git credentials, direct SSH/key, account-listed SSH preference and destination checks exist; missing Git, auth expiry, TLS and submodule matrix is incomplete. | `src/git/clone-vscode.js`; `src/git/clone-core.js`; `docs/idea-github-ssh-clone-source-125.md` |
| surface | partial | Central URL/account/repository/target/shallow controls exist; original login/generate/token, post-clone trust/model order and all popup states are unpaired. | `desktop/workbench/rocketbrainTitlebar.ts` `openCloneRepository`; `docs/enterprise-git-direct-tab-source-122.md` |
| inputCancel | bounded | Account and direct drafts are separate; cancelled sign-in/clone, target collision and decline-to-open have bounded cleanup paths. | `src/git/clone-vscode.js`; `src/git/clone-core.js`; `test/git-clone-vscode.test.js`; `test/git-clone.test.js` |
| error | partial | Classified safe auth/clone errors, cancellation and Windows long-path checkout recovery exist; Enterprise TLS/model failure recovery is not fully paired. | `src/git/clone-core.js` `core.longpaths=true`; `test/git-clone.test.js`; `docs/enterprise-install-log-fresh-clone-headless-audit-20261205.md` |
| success | partial | One real authenticated shallow backend clone succeeded; source-shadow JDT navigation is separate. Installed Clone→Trust→full Gradle model→Ctrl+click success is unproved. | `docs/enterprise-install-log-fresh-clone-headless-audit-20261205.md`; `src/git/clone-vscode.js` `openClonedProject` |
| restart | partial | Saved account IDs/secret storage and project defaults survive source-level restart; same-input recent URL, Git mapping, trust and complete model restoration are unpaired. | `src/git/clone-vscode.js`; `test/git-clone-vscode.test.js` |

## 030 — Data Sources and Drivers

| Gate | Status | Source finding | Evidence |
| --- | --- | --- | --- |
| entry | bounded | Home, Explorer, File and keyboard routes open the central Data Sources dialog for supported profiles and provider menu. | `desktop/workbench/rocketbrainTitlebar.ts` `openDataSourcesAndDrivers`; `test/desktop-workbench.test.js` |
| enablement | partial | Twelve bounded central adapters and 21 Basic generic JDBC entries are conditional on adapters/trust; MongoDB is separate and 17 Complete families lack central entry. | `src/db/data-source-provider-catalog.js` `executable`/`userJdbcEntryAvailable`; `src/db/data-source-dialog-session.js` |
| surface | partial | Sources/Drivers rail, Problems and selected General/settings tabs exist; vendor-specific Advanced, JAR/version/native-library layout is incomplete. | `desktop/workbench/rocketbrainTitlebar.ts` `rb-datasources-rail`; `docs/datagrip-provider-source-audit-115.md` |
| inputCancel | bounded | Supported drafts distinguish Test, Apply, OK, Cancel and deferred source/driver edits; all provider auth/SSH/TLS/JAR/rollback branches are not covered. | `src/db/data-source-dialog-session.js` `createDataSourceDialogSession`; `test/data-source-dialog-session.test.js` |
| error | partial | Invalid URL, stale profile, trust loss, failed Test/Apply and some driver-version review report bounded problems; all 51 provider-specific errors remain open. | `src/db/data-source-dialog-session.js`; `test/data-source-dialog-session.test.js` |
| success | partial | Supported profiles can save and open a bounded connection/explorer/console route; generic JDBC entry requires user-supplied JAR/Class/URL and is not named-provider success. | `src/db/data-source-dialog-session.js`; `src/db/data-source-provider-catalog.js`; `docs/datagrip-provider-source-audit-115.md` |
| restart | partial | Applied connection metadata, driver versions and selected settings have source persistence; full global/project separation, credential policy and installed restart are unpaired. | `src/db/data-source-dialog-session.js`; `test/data-source-dialog-session.test.js` |

## Validation

This proposal has 15 sections × seven gates = **105 source dispositions**. `docs/p0-source-gap-audit-20261202.json` remains unchanged. The source-level tests in `docs/p0-source-recheck-016-030-130.md` include `test/desktop-workbench.test.js` **336/336** and a focused dependency-resolved rerun **38/38**. They do not advance any installed acceptance gate. The provider-specific contract ledger also remains **0/357** paired gates.
