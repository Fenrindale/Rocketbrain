# IntelliJ 공식 본문 검토 0.116

2026-12-05. [공식 주제 원장](idea-official-topic-census-20261205.md)의 1275개 중 기존 고유 본문 665개와 겹치지 않는 **40개**를 검토했다. [항목별 기록](idea-official-body-review-addendum-116.json)은 공식 Markdown 본문 크기·SHA-256, 연결 요구사항과 화면 입력 단계를 보관한다. 누적 고유 검토는 **705/1275**, 아직 검토 기록이 없는 주제는 **570개**다. 기존 요구사항 밖의 후보는 **12개**다.

| 공식 주제 | 연결 요구사항 | 다음에 대조할 입력 |
| --- | --- | --- |
| [Accessibility](https://www.jetbrains.com/help/idea/2026.3/accessibility.html) | IDEA-001, IDEA-113; IDEA-CAND-116-001 | Compare first-run prompt, Accessibility page, focus order, screen-reader labels and visual controls. |
| [Path variables](https://www.jetbrains.com/help/idea/2026.3/absolute-path-variables.html) | IDEA-071, IDEA-073; IDEA-CAND-116-002 | Compare add/edit/ignore fields, unresolved-variable prompt and value substitution in a run configuration. |
| [Add frameworks (facets)](https://www.jetbrains.com/help/idea/2026.3/adding-support-for-frameworks-and-technologies.html) | IDEA-068, IDEA-071 | Compare Add Framework Support dialog, facet list, dependency prompt and auto-detection settings; use build files for Maven/Gradle projects. |
| [Monitor IDE performance](https://www.jetbrains.com/help/idea/2026.3/activity-monitor.html) | IDEA-001; IDEA-CAND-116-003 | Compare menu path, column labels, sorting and status-bar background-process relation. |
| [Code editor tips and reference](https://www.jetbrains.com/help/idea/2026.3/code-editor-tips-and-ref-db-tools-and-sql.html) | DG-031, DG-040, DG-051, DG-058, DG-096 | Compare editor context menu/toolbar, dialect branch, Reformat scope, Local History and INSERT-table editor. |
| [External tools](https://www.jetbrains.com/help/idea/2026.3/configuring-third-party-tools.html) | IDEA-073, IDEA-101; IDEA-CAND-116-004 | Compare Add External Tool form, macro picker, Tools/context menu entry, shortcut and run-configuration hook. |
| [Dependency Structure Matrix](https://www.jetbrains.com/help/idea/2026.3/dsm-analysis.html) | IDEA-023 | Compare DSM entry, scope, matrix legend/cycles and source navigation. |
| [Edit DSV files as tables](https://www.jetbrains.com/help/idea/2026.3/editing-csv-and-tsv-files.html) | DG-065, DG-069, DG-072; IDEA-CAND-116-005 | Compare Text/Data switch, format dialog preview, editable grid, save and extract actions. |
| [Encoding](https://www.jetbrains.com/help/idea/2026.3/encoding.html) | IDEA-001, IDEA-113 | Compare status widget menu, File Properties route, settings hierarchy and reopen result for a non-UTF-8 file. |
| [File template variables](https://www.jetbrains.com/help/idea/2026.3/file-template-variables.html) | IDEA-014 | Compare template editor, variable syntax, New File prompt and generated name/body. |
| [Support and assistance](https://www.jetbrains.com/help/idea/2026.3/getting-help.html) | IDEA-001 | Compare Help menu, context help key/icon and destination for a specific dialog. |
| [HTTP Client](https://www.jetbrains.com/help/idea/2026.3/http-client-in-product-code-editor.html) | IDEA-102 | Compare New HTTP scratch/file, gutter run, environment popup, response tabs, history and named-request actions. |
| [IDE scripting console](https://www.jetbrains.com/help/idea/2026.3/ide-scripting-console.html) | IDEA-117; IDEA-CAND-116-006 | Compare Find Action route, language selector, run control and console output. |
| [Indentation](https://www.jetbrains.com/help/idea/2026.3/indentation.html) | IDEA-010, IDEA-113 | Compare status widget popup, code-style settings, detected indent override and guide visibility. |
| [Group changes into changelists](https://www.jetbrains.com/help/idea/2026.3/managing-changelists.html) | IDEA-091 | Compare default/Unversioned groups, New Changelist dialog, active list and Move to Another Changelist. |
| [Invalidate caches](https://www.jetbrains.com/help/idea/2026.3/invalidate-caches.html) | IDEA-071 | Compare dialog options, Invalidate and Restart versus Just Restart, and subsequent indexing. |
| [Getting started with Spock](https://www.jetbrains.com/help/idea/2026.3/spock.html) | IDEA-047, IDEA-084, IDEA-085 | Reproduce project wizard, Gradle setup, specification gutter icon and test result view. |
| [Tutorial: Get started with JUnit](https://www.jetbrains.com/help/idea/2026.3/junit.html) | IDEA-084, IDEA-085 | Compare each build-system setup, test-generation dialog, gutter run and failure diff. |
| [Language servers](https://www.jetbrains.com/help/idea/2026.3/language-servers.html) | IDEA-007, IDEA-114; IDEA-CAND-116-007 | Compare Add server form, file association, status widget, Services node and restart/disable action. |
| [Manage tasks](https://www.jetbrains.com/help/idea/2026.3/managing-tasks-and-context.html) | IDEA-091 | Compare issue-server dialog, task popup, context switch and changelist linkage. |
| [Injected SQL statements](https://www.jetbrains.com/help/idea/2026.3/running-injected-sql-statements.html) | IDEA-059, IDEA-119, DG-042 | Compare injection intention, Edit Fragment popup/editor, dialect priority from Spring/JPA/data sources and Uninject action. |
| [Pull Members Up Dialog](https://www.jetbrains.com/help/idea/2026.3/pull-members-up-dialog.html) | IDEA-032, IDEA-033 | Compare destination selector, member table, abstract/JavaDoc controls and Preview. |
| [Pull members up, push members down](https://www.jetbrains.com/help/idea/2026.3/pull-members-up.html) | IDEA-032, IDEA-033 | Compare both menu entries, destination choices, conflict/preview and rewritten declarations/usages. |
| [Push Members Down Dialog](https://www.jetbrains.com/help/idea/2026.3/push-members-down-dialog.html) | IDEA-032, IDEA-033 | Compare member checklist, Keep abstract, JavaDoc and resulting hierarchy. |
| [Analyze the memory snapshot](https://www.jetbrains.com/help/idea/2026.3/read-the-memory-snapshot.html) | IDEA-088 | Compare class table, Object view, retained-size metrics, reference navigation and filters. |
| [Run targets](https://www.jetbrains.com/help/idea/2026.3/run-targets.html) | IDEA-073, IDEA-075, IDEA-096; IDEA-CAND-116-008 | Compare target selector, SSH/Docker/Compose setup, runtime mapping and run/debug/coverage result. |
| [Run applications](https://www.jetbrains.com/help/idea/2026.3/running-applications.html) | IDEA-073, IDEA-074 | Compare gutter, Current File and Run widget routes, configuration popup, Shift+F10/Alt+Shift+F10, Stop and output. |
| [Save and revert changes](https://www.jetbrains.com/help/idea/2026.3/saving-and-reverting-changes.html) | IDEA-013, IDEA-113 | Compare autosave settings, Save All, Actions on Save, Edit > Undo and Local History. |
| [Shelve or stash changes](https://www.jetbrains.com/help/idea/2026.3/shelving-and-unshelving-changes.html) | IDEA-092 | Compare Shelve dialog, Shelf/Stash tabs, partial selection, Unshelve and combined-tab setting. |
| [Shared indexes](https://www.jetbrains.com/help/idea/2026.3/shared-indexes.html) | IDEA-071 | Compare plugin/settings entry, index download status, fallback analysis and invalidation action. |
| [Share file templates](https://www.jetbrains.com/help/idea/2026.3/share-file-templates.html) | IDEA-014, IDEA-112 | Compare Scheme selector, Backup and Sync Code checkbox, project template files and New File menu. |
| [Spellchecking](https://www.jetbrains.com/help/idea/2026.3/spellchecking.html) | IDEA-038; IDEA-CAND-116-009 | Compare underline and Alt+Enter suggestions, dictionary action, Spelling settings and inspection toggle. |
| [Work with structural search and replace](https://www.jetbrains.com/help/idea/2026.3/tutorial-work-with-structural-search-and-replace.html) | IDEA-021, IDEA-038 | Reproduce template selection, constraint editor, Find tool-window hits and inspection creation. |
| [Templates with multiple files](https://www.jetbrains.com/help/idea/2026.3/templates-with-multiple-files.html) | IDEA-014 | Compare Add Child Template button, variable prompt and resulting file set. |
| [Tutorial: Create a live template with variables and functions](https://www.jetbrains.com/help/idea/2026.3/tutorial-create-a-live-template-with-variables.html) | IDEA-009, IDEA-053 | Compare template editor, context selector, variable table, abbreviation popup and expanded code. |
| [Language and reference injections](https://www.jetbrains.com/help/idea/2026.3/using-language-injections.html) | IDEA-119, DG-042 | Compare temporary/persistent injection popup, Edit Fragment, settings rule scope and Uninject action. |
| [File Watchers](https://www.jetbrains.com/help/idea/2026.3/using-file-watchers.html) | IDEA-072, IDEA-114; IDEA-CAND-116-010 | Compare watcher template/form, scope/file mask, trigger, output path and problems inspection. |
| [Command-line interface](https://www.jetbrains.com/help/idea/2026.3/working-with-the-ide-features-from-command-line.html) | IDEA-101; IDEA-CAND-116-011 | Compare launcher availability, open-file routing, diff/merge windows and formatter/inspector exit output. |
| [Use patches](https://www.jetbrains.com/help/idea/2026.3/using-patches.html) | IDEA-090, IDEA-092 | Compare patch creation dialog, file/clipboard branch, Apply Patch preview and conflict resolution. |
| [Work offline](https://www.jetbrains.com/help/idea/2026.3/working-offline.html) | IDEA-071, IDEA-114; IDEA-CAND-116-012 | Compare Help, plugin installation, dependency resolution, Gradle/Maven offline toggles and project diagnostics without network. |

## 신규 요구사항 후보

- IDEA-CAND-116-001: Screen reader, keyboard access and visual accessibility settings ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/accessibility.html))
- IDEA-CAND-116-002: Global path variables and unresolved-variable prompt ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/absolute-path-variables.html))
- IDEA-CAND-116-003: Activity Monitor CPU usage window ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/activity-monitor.html))
- IDEA-CAND-116-004: Configurable local and SSH external tools with context macros ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/configuring-third-party-tools.html))
- IDEA-CAND-116-005: Local CSV/TSV Data tab with format configuration and cell editing ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/editing-csv-and-tsv-files.html))
- IDEA-CAND-116-006: IDE Scripting Console for automation scripts ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/ide-scripting-console.html))
- IDEA-CAND-116-007: User-configured LSP language server connections and status ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/language-servers.html))
- IDEA-CAND-116-008: Run/debug target environments for SSH, Docker and Compose ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/run-targets.html))
- IDEA-CAND-116-009: Spelling inspection, dictionaries and quick-fix popup ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/spellchecking.html))
- IDEA-CAND-116-010: File Watcher external tool trigger and inline error feedback ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/using-file-watchers.html))
- IDEA-CAND-116-011: Application command-line launcher for open, diff, merge, format and inspect ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/working-with-the-ide-features-from-command-line.html))
- IDEA-CAND-116-012: Offline IDE operation across help, plugins, build tools and project analysis ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/working-offline.html))

이 검토는 공식 문서의 동작과 조건만 기록한다. IntelliJ 원본 설치본이나 Rocketbrain 설치본의 버튼·키·마우스 입력을 새로 확인하지 않았고, 소스 구현도 재판정하지 않았다. 원본·설치본 동일 입력 수락은 이번 40개 모두 **0**이다.

접근성·프로젝트 설정, SQL·HTTP 편집, Java 테스트·리팩터링, 실행·저장·VCS 화면의 입력·결과를 별도 관찰 단계로 남겼다.

`node scripts/build-idea-official-body-overlay-116.mjs --check`는 고유 주제·요구사항 ID·산출물 재생성을 검사한다. `--verify-live`를 더하면 현재 공식 Markdown 본문의 바이트 수와 SHA-256도 확인한다.
