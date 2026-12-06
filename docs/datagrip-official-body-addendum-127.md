# DataGrip 2026.3 공식 본문 추가 조사 127

앞선 주제 오버레이에서 직접 ID가 빈 474개 중 126 묶음과 겹치지 않는 설정·툴창 중심 25개를 공식 HTML 본문으로 다시 읽었다. 이 빈 직접 ID는 전체 정식 요구사항 원장의 URL 공백을 뜻하지 않는다. 독립 흐름으로 분류된 75개 중 두 묶음에서 50개를 다시 읽었고 25개가 남는다. URL·본문 크기·SHA-256과 진입, 팝업·설정, 취소, 오류, 성공, 지속 조건은 [JSON](datagrip-official-body-addendum-127.json)에 기록했다.

두 묶음 50개 문서의 정확한 URL은 모두 기존 정식 워크플로 그룹 30개에 이미 연결돼 있다. 이번 묶음 그룹 ID는 14개이며 새 계약·URL 추가는 0개다. 기존 216행 기능표와 184개 워크플로 그룹은 다른 단위다. 이 조사는 본문 근거와 분기 설명을 보충했으며 원본·Rocketbrain 설치본 입력과 동일 입력 수락은 각각 0개다.

| 공식 문서 | 기존 정식 워크플로 그룹 | 진입 | 적용 범위 |
| --- | --- | --- | --- |
| [Accessibility](https://www.jetbrains.com/help/datagrip/2026.3/accessibility.html) | DG-NEW-ACCESSIBILITY | First launch screen-reader suggestion, Settings > Appearance & Behavior > Accessibility, or View > Appearance > Zoom IDE. | IDE-wide Windows, macOS and Linux UI; screen-reader integrations differ by OS. |
| [Add / Edit Filter Dialog](https://www.jetbrains.com/help/datagrip/2026.3/add-edit-filter.html) | DG-NEW-TODO | Settings > Editor > TODO > Filters > Add or Edit. | Project source comments; no database provider dependency. |
| [Add / Edit Pattern Dialog](https://www.jetbrains.com/help/datagrip/2026.3/add-edit-pattern-dialog.html) | DG-NEW-TODO | Settings > Editor > TODO > Patterns > Add or Edit. | Supported file comment syntax; no database provider dependency. |
| [Code Folding](https://www.jetbrains.com/help/datagrip/2026.3/code-folding-settings.html) | DG-NEW-CODE-FOLDING | Settings > Editor > General > Code Folding. | Editor file types with foldable structure; provider independent. |
| [Inspection profiles](https://www.jetbrains.com/help/datagrip/2026.3/customizing-profiles.html) | DG-NEW-INSPECTION-PROFILES | Settings > Editor > Inspections, or Ctrl+Alt+Shift+H > Configure Inspections. | Supported source inspections; SQL-specific profile effects require separate validation. |
| [Documentation tool window](https://www.jetbrains.com/help/datagrip/2026.3/documentation-tool-window.html) | DG-NEW-DOCUMENTATION-WINDOW | Quick Documentation Ctrl+Q twice, popup > Open in Documentation Tool Window, or View > Tool Windows > Documentation. | Context-sensitive; database object and cell details depend on provider and value. |
| [Inlay Hints](https://www.jetbrains.com/help/datagrip/2026.3/inlay-hints.html) | DG-NEW-INLAY-HINTS | Right-click a visible hint, Alt+Enter on a hint, Settings > Editor > Inlay Hints, or Find Action > Toggle Inlay Hints Globally. | Language/plugin dependent; SQL context and schema metadata affect available hints. |
| [Language and region](https://www.jetbrains.com/help/datagrip/2026.3/language-and-region.html) | DG-CAND-LANGUAGE-REGION | First-start region prompt or Settings > Appearance & Behavior > System Settings > Language and Region. | IDE-wide; bundled Chinese, Korean and Japanese packs may be disabled. |
| [Menus and Toolbars](https://www.jetbrains.com/help/datagrip/2026.3/menus-and-toolbars-appearance-settings.html) | DG-NEW-MENU-TOOLBAR-CUSTOM | Settings > Appearance & Behavior > Menus and Toolbars. | Workbench UI independent of database provider. |
| [Plugins](https://www.jetbrains.com/help/datagrip/2026.3/plugins-settings.html) | DG-NEW-PLUGIN-MANAGEMENT | Settings > Plugins. | Available providers and editor languages may depend on installed plugins. |
| [Accessibility](https://www.jetbrains.com/help/datagrip/2026.3/settings-accessibility.html) | DG-NEW-ACCESSIBILITY | Settings > Appearance & Behavior > Accessibility. | IDE-wide; announcement modes differ by OS. |
| [File Colors](https://www.jetbrains.com/help/datagrip/2026.3/settings-file-colors.html) | DG-NEW-FILE-SCOPES-COLORS | Settings > Appearance & Behavior > File Colors. | Project files and search results; provider independent. |
| [Required Plugins](https://www.jetbrains.com/help/datagrip/2026.3/settings-required-plugins.html) | DG-NEW-PLUGIN-MANAGEMENT | Settings > Appearance & Behavior > Required Plugins. | Project technologies and provider extensions depend on plugin availability. |
| [Scopes](https://www.jetbrains.com/help/datagrip/2026.3/settings-scopes.html) | DG-NEW-FILE-SCOPES-COLORS | Settings > Appearance & Behavior > Scopes. | Project files and folders; provider independent. |
| [Smart Keys settings: HTML/CSS](https://www.jetbrains.com/help/datagrip/2026.3/settings-smart-keys-html-css.html) | DG-NEW-SMART-KEYS | Settings > Editor > General > Smart Keys > HTML/CSS. | HTML/XML files and HTML injected into SQL where supported; plugin/language dependent. |
| [Smart Keys settings: JSON](https://www.jetbrains.com/help/datagrip/2026.3/settings-smart-keys-json.html) | DG-NEW-SMART-KEYS | Settings > Editor > General > Smart Keys > JSON. | JSON files or JSON language contexts; provider independent. |
| [Smart Keys settings: Markdown](https://www.jetbrains.com/help/datagrip/2026.3/settings-smart-keys-markdown.html) | DG-NEW-SMART-KEYS | Install/enable Markdown plugin, then Settings > Editor > General > Smart Keys > Markdown. | Markdown plugin dependent; no database provider dependency. |
| [Smart Keys](https://www.jetbrains.com/help/datagrip/2026.3/settings-smart-keys.html) | DG-NEW-SMART-KEYS | Settings > Editor > General > Smart Keys. | Editor language and code-style dependent; provider independent. |
| [TODO](https://www.jetbrains.com/help/datagrip/2026.3/settings-todo.html) | DG-NEW-TODO | Settings > Editor > TODO. | Supported source comment syntax; provider independent. |
| [TODO tool window](https://www.jetbrains.com/help/datagrip/2026.3/todo-tool-window.html) | DG-NEW-TODO | View > Tool Windows > TODO. | Project files and VCS; provider independent. |
| [TODO comments](https://www.jetbrains.com/help/datagrip/2026.3/using-todo.html) | DG-NEW-TODO | Write TODO/FIXME comments in supported files, then View > Tool Windows > TODO or Settings > Editor > TODO. | Supported file comment syntax; provider independent. |
| [Update DataGrip](https://www.jetbrains.com/help/datagrip/2026.3/update.html) | DG-NEW-UPDATE-UX | Standalone release: top-right Update DataGrip button; Settings > System Settings > Updates; Help > What is New in DataGrip. | Standalone application workflow; database provider independent. |
| [Structural search and replace examples](https://www.jetbrains.com/help/datagrip/2026.3/structural-search-and-replace-examples.html) | DG-NEW-STRUCTURAL-SEARCH | Edit > Find > Search Structurally or Replace Structurally. | Article examples are HTML/XML, not proof of equivalent SQL behavior. |
| [Troubleshooting materials](https://www.jetbrains.com/help/datagrip/2026.3/troubleshooting-materials.html) | DG-CAND-HELP-DIAGNOSTICS | Help > About, Show Log, Show SQL Log or Diagnostic Tools > Debug Log Settings. | Logs can contain JDBC URLs and query text; privacy-sensitive, provider dependent. |
| [Loading of database objects takes too much time](https://www.jetbrains.com/help/datagrip/2026.3/reporting-loading-of-database-objects-takes-too-much-time.html) | DG-CAND-HELP-DIAGNOSTICS | Data source context menu > Diagnostics > Diagnostic Mode. | Introspected providers; collected metadata and log content depend on data source. |

## 기존 정식 워크플로 그룹 대조

| 워크플로 그룹 | 본문 재검토 초점 | 공식 문서 수 |
| --- | --- | ---: |
| DG-NEW-ACCESSIBILITY | First-launch screen-reader prompt and Accessibility settings change focus, sound and the whole UI. | 2 |
| DG-NEW-TODO | TODO patterns, filters and the four-tab tool window form one independent editor workflow. | 5 |
| DG-NEW-CODE-FOLDING | Folding settings change both the gutter controls and initial file-open state. | 1 |
| DG-NEW-INSPECTION-PROFILES | Profile creation, sharing, import and export have distinct Settings and file-picker outcomes. | 1 |
| DG-NEW-DOCUMENTATION-WINDOW | Ctrl+Q switches from a popup to a docked tool window with its own navigation and options. | 1 |
| DG-NEW-INLAY-HINTS | Hint context actions, global toggle and SQL-only hint contexts require separate input checks. | 1 |
| DG-CAND-LANGUAGE-REGION | First-start region choice and later language/plugin settings form a persistent application flow. | 1 |
| DG-NEW-MENU-TOOLBAR-CUSTOM | Menu/toolbar action trees and Restore Actions alter the actual position of commands. | 1 |
| DG-NEW-PLUGIN-MANAGEMENT | Installed, bundled, suggested, disk and required-plugin paths have different results and restart conditions. | 2 |
| DG-NEW-FILE-SCOPES-COLORS | Scope patterns and file-color associations affect tabs, Files and search results. | 2 |
| DG-NEW-SMART-KEYS | General and language-specific typing options change editor input for several file contexts. | 4 |
| DG-NEW-UPDATE-UX | The standalone top-right update control, choices and policy settings are application-level flow. | 1 |
| DG-NEW-STRUCTURAL-SEARCH | Modifier panels and Find/Replace result actions go beyond plain text search. | 1 |
| DG-CAND-HELP-DIAGNOSTICS | SQL logs and per-source introspection diagnostic mode produce different support artifacts. | 2 |

## 판정 기준

JSON의 null은 공식 문서에서 해당 결과를 명시하지 않는다는 뜻이다. 기존 후보 매핑은 화면·기능·키 입력 수락이 아니다. 잠금 해제 완료 안내 후 Craft Anything CLI로 원본과 설치본의 같은 입력, 팝업, 취소, 오류, 성공 및 재열기를 관찰한다.
