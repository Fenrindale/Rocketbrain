# DataGrip 2026.3 공식 본문 추가 조사 126

기존 공식 HTML 주제 557개 중 앞선 주제 오버레이의 직접 ID가 빈 474개에서, 독립 흐름 25개를 고정 순서로 다시 읽었다. 이 빈 직접 ID는 전체 정식 요구사항 원장의 URL 공백을 뜻하지 않는다. 원문은 DataGrip 2026.3 공식 HTML이며 각 행의 URL·UTF-8 바이트 수·SHA-256은 [JSON](datagrip-official-body-addendum-126.json)에 있다. 공식 Markdown 경로 두 형태는 404여서 HTML 본문을 사용했다.

25개 모두 기존 정식 워크플로 그룹 ID와 정확한 공식 URL이 이미 연결돼 있다. 기존 125 화면 계약 연결은 6개다. 이 조사는 본문 근거와 분기 설명을 보충했으며 새 계약·URL은 추가하지 않았다. 원본과 Rocketbrain 설치본 입력·비교 수락은 각각 0개다.

| 공식 문서 | 기존 정식 워크플로 그룹 | 기존 화면 계약 | 적용 범위 |
| --- | --- | --- | --- |
| [Confirm Drop dialog](https://www.jetbrains.com/help/datagrip/2026.3/confirm-drop-dialog.html) | DG-NEW-DROP-OBJECT | DG-SCREEN-125-CONFIRM-DROP | Database objects; generated syntax and available options depend on the connected dialect. |
| [Menus and toolbars](https://www.jetbrains.com/help/datagrip/2026.3/customize-actions-menus-and-toolbars.html) | DG-NEW-MENU-TOOLBAR-CUSTOM | — | Workbench UI; independent of database provider, with Windows/Linux main-menu controls. |
| [Project analysis](https://www.jetbrains.com/help/datagrip/2026.3/project-analysis.html) | DG-NEW-PROJECT-ANALYSIS | DG-SCREEN-125-PROJECT-ANALYSIS | Project files and SQL analysis; independent of a live database connection. |
| [Scopes and file colors](https://www.jetbrains.com/help/datagrip/2026.3/configuring-scopes-and-file-colors.html) | DG-NEW-FILE-SCOPES-COLORS | — | Project files; independent of database provider. |
| [Report connection issues](https://www.jetbrains.com/help/datagrip/2026.3/reporting-connection-issues.html) | DG-CAND-HELP-DIAGNOSTICS | DG-SCREEN-125-JDBC-LOG-SETTINGS | JDBC driver dependent; log path and java.util.logging support vary by driver. |
| [Database objects list in the database tree is not accurate](https://www.jetbrains.com/help/datagrip/2026.3/reporting-database-objects-list-in-the-database-tree-is-not-accurate.html) | DG-CAND-HELP-DIAGNOSTICS | DG-SCREEN-125-INTROSPECTOR-DIAGNOSTICS | Introspected data sources; content is connection and provider dependent. |
| [Generate code](https://www.jetbrains.com/help/datagrip/2026.3/generating-code.html) | DG-NEW-GENERATE-DB-ENTITY-CODE | DG-SCREEN-125-GENERATE-CODE | Entity choices depend on SQL dialect; POJO route applies to table/view selections. |
| [Notifications](https://www.jetbrains.com/help/datagrip/2026.3/notifications.html) | DG-CAND-NOTIFICATIONS | DG-SCREEN-125-NOTIFICATIONS | IDE events; some groups require a corresponding tool window. Provider independent. |
| [Code structure](https://www.jetbrains.com/help/datagrip/2026.3/code-structure.html) | DG-NEW-STRUCTURE-WINDOW | — | Current file, SQL console or data editor; statement groups and table columns depend on context. |
| [Create custom inspections](https://www.jetbrains.com/help/datagrip/2026.3/creating-custom-inspections.html) | DG-NEW-CUSTOM-INSPECTIONS | — | Supported source languages and template contexts; SQL context must be checked separately. |
| [Invalidate caches](https://www.jetbrains.com/help/datagrip/2026.3/invalidate-caches.html) | DG-NEW-REPAIR-IDE | — | IDE-wide; independent of database provider. |
| [LightEdit mode](https://www.jetbrains.com/help/datagrip/2026.3/lightedit-mode.html) | DG-NEW-LIGHTEDIT | — | Local files; no database connection required. |
| [Plugins](https://www.jetbrains.com/help/datagrip/2026.3/managing-plugins.html) | DG-NEW-PLUGIN-MANAGEMENT | — | Plugin ecosystem and project technology dependent; database driver/provider functionality can be plugin supplied. |
| [Multiple cursors and selection ranges](https://www.jetbrains.com/help/datagrip/2026.3/multicursor.html) | DG-NEW-MULTICURSOR | — | Text editor; independent of database provider. |
| [Repair IDE](https://www.jetbrains.com/help/datagrip/2026.3/repair-ide.html) | DG-NEW-REPAIR-IDE | — | IDE/project files; independent of database provider. |
| [Run multiple targets](https://www.jetbrains.com/help/datagrip/2026.3/run-debug-multiple.html) | DG-NEW-COMPOUND-RUN | — | Run configurations; a Before Launch task can disconnect a data source. |
| [Save and revert changes](https://www.jetbrains.com/help/datagrip/2026.3/saving-and-reverting-changes.html) | DG-NEW-FILE-SAVE-ACTIONS | — | Project files and query text; independent of connected database provider. |
| [Search templates, modifiers, and script constraints](https://www.jetbrains.com/help/datagrip/2026.3/search-templates.html) | DG-NEW-STRUCTURAL-SEARCH | — | SQL grammar and type inference depend on dialect; script constraints execute in the IDE search context. |
| [Quick Lists](https://www.jetbrains.com/help/datagrip/2026.3/settings-quick-lists.html) | DG-NEW-QUICK-LISTS | — | IDE actions and keyboard focus; provider independent. |
| [Spellchecking](https://www.jetbrains.com/help/datagrip/2026.3/spellchecking.html) | DG-CAND-SPELLCHECKING | — | SQL comments/strings/identifiers plus other supported text and commit messages; provider independent. |
| [Sticky lines](https://www.jetbrains.com/help/datagrip/2026.3/sticky-lines.html) | DG-NEW-STICKY-LINES | — | Editor language/structure dependent, including SQL where supported; provider independent. |
| [Structural search and replace](https://www.jetbrains.com/help/datagrip/2026.3/structural-search-and-replace.html) | DG-NEW-STRUCTURAL-SEARCH | — | SQL syntax and context dependent; search can select file type/dialect and source scope. |
| [Macros](https://www.jetbrains.com/help/datagrip/2026.3/using-macros-in-the-editor.html) | DG-NEW-EDITOR-MACROS | — | Editor actions only; provider independent. |
| [Print files](https://www.jetbrains.com/help/datagrip/2026.3/print.html) | DG-NEW-PRINT-FILES | — | Printable files and database object source; the object source depends on provider. |
| [Updates](https://www.jetbrains.com/help/datagrip/2026.3/settings-updates.html) | DG-NEW-UPDATE-UX | — | Standalone application update channel; database provider independent. |

## 판정 기준

JSON의 `documented`는 공식 본문을 의역한 관찰 가능 동작이다. `null`은 문서가 그 결과를 명시하지 않았다는 뜻이다. `mapping`은 기존 정식 워크플로 그룹·화면 계약의 위치이며 기능 구현이나 설치본 동등성 판정이 아니다.

잠금 해제 알림 이후 Craft Anything CLI로 원본과 Rocketbrain 설치본에 같은 입력을 넣어 진입·활성 조건·창·취소·오류·성공·재시작을 별도로 비교해야 한다. 그때까지 이 25개는 수락 관문으로 세지 않는다.
