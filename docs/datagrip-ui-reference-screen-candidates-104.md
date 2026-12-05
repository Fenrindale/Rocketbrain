# DataGrip UI Reference 화면 흐름 후보

2026-12-05. 공식 DataGrip 2026.3 UI Reference 141페이지의 기존 본문 판정 중 `new-independent-flow` 25페이지를 별도 화면 입력 계약 후보로 정리했다. [기계 판독 원장](datagrip-ui-reference-screen-candidates-104.json)에 각 페이지의 공식 URL·저장된 HTML 해시·이전 판정·조건과 진입/입력/취소/결과 관문을 연결했다.

일반 화면 후보 **17개**, 파일 형식·번들 플러그인 조건 후보 **8개**다. 이 숫자는 새 미구현 기능이나 완성률이 아니다. 원본 DataGrip과 Rocketbrain 설치본의 직접 관찰 및 동일 입력 수락은 각각 **0/25**이며 기존 P0 **46화면·322관문** 분모를 늘리지 않는다. Rocketbrain 소스 구현 상태는 이 원장에서 판정하지 않았다.

| 화면 후보 | 조건 | 기존 분류 |
| --- | --- | --- |
| [Add / Edit Filter Dialog](https://www.jetbrains.com/help/datagrip/2026.3/add-edit-filter.html) | base | `DG-NEW-TODO` |
| [Add / Edit Pattern Dialog](https://www.jetbrains.com/help/datagrip/2026.3/add-edit-pattern-dialog.html) | base | `DG-NEW-TODO` |
| [Code Folding](https://www.jetbrains.com/help/datagrip/2026.3/code-folding-settings.html) | base | `DG-NEW-CODE-FOLDING` |
| [Markdown code style settings](https://www.jetbrains.com/help/datagrip/2026.3/code-style-markdown.html) | file-type: Markdown | `DG-CAND-CODE-STYLE-SCHEMES` |
| [Custom Plugin Repositories Dialog](https://www.jetbrains.com/help/datagrip/2026.3/custom-plugin-repositories.html) | base | `DG-NEW-PLUGIN-MANAGEMENT` |
| [Documentation tool window](https://www.jetbrains.com/help/datagrip/2026.3/documentation-tool-window.html) | base | `DG-NEW-DOCUMENTATION-WINDOW` |
| [Inlay Hints](https://www.jetbrains.com/help/datagrip/2026.3/inlay-hints.html) | base: SQL console; plugin-dependent hint groups | `DG-NEW-INLAY-HINTS` |
| [Menus and Toolbars](https://www.jetbrains.com/help/datagrip/2026.3/menus-and-toolbars-appearance-settings.html) | base | `DG-NEW-MENU-TOOLBAR-CUSTOM` |
| [Plugins](https://www.jetbrains.com/help/datagrip/2026.3/plugins-settings.html) | base; gallery availability depends on distribution | `DG-NEW-PLUGIN-MANAGEMENT` |
| [Run/Debug configuration: XSLT](https://www.jetbrains.com/help/datagrip/2026.3/run-debug-configuration-xslt.html) | bundled-plugin: XSLT | `DG-CAND-XSLT-RUN` |
| [Accessibility](https://www.jetbrains.com/help/datagrip/2026.3/settings-accessibility.html) | base; OS-dependent controls | `DG-NEW-ACCESSIBILITY` |
| [Code Style. HTML](https://www.jetbrains.com/help/datagrip/2026.3/settings-code-style-html.html) | file-type: HTML | `DG-CAND-CODE-STYLE-SCHEMES` |
| [Other File Types](https://www.jetbrains.com/help/datagrip/2026.3/settings-code-style-other-file-types.html) | file-type: other text | `DG-CAND-CODE-STYLE-SCHEMES` |
| [Code Style. XML](https://www.jetbrains.com/help/datagrip/2026.3/settings-code-style-xml.html) | file-type: XML | `DG-CAND-CODE-STYLE-SCHEMES` |
| [File Colors](https://www.jetbrains.com/help/datagrip/2026.3/settings-file-colors.html) | base; Files tool window and project scopes | `DG-NEW-FILE-SCOPES-COLORS` |
| [Quick Lists](https://www.jetbrains.com/help/datagrip/2026.3/settings-quick-lists.html) | base | `DG-NEW-QUICK-LISTS` |
| [Required Plugins](https://www.jetbrains.com/help/datagrip/2026.3/settings-required-plugins.html) | base; project plugin dependencies | `DG-NEW-PLUGIN-MANAGEMENT` |
| [Scopes](https://www.jetbrains.com/help/datagrip/2026.3/settings-scopes.html) | base; attached project files | `DG-NEW-FILE-SCOPES-COLORS` |
| [Smart Keys](https://www.jetbrains.com/help/datagrip/2026.3/settings-smart-keys.html) | base | `DG-NEW-SMART-KEYS` |
| [Smart Keys settings: HTML/CSS](https://www.jetbrains.com/help/datagrip/2026.3/settings-smart-keys-html-css.html) | file-type: HTML/CSS | `DG-NEW-SMART-KEYS` |
| [Smart Keys settings: JSON](https://www.jetbrains.com/help/datagrip/2026.3/settings-smart-keys-json.html) | file-type: JSON | `DG-NEW-SMART-KEYS` |
| [Smart Keys settings: Markdown](https://www.jetbrains.com/help/datagrip/2026.3/settings-smart-keys-markdown.html) | file-type: Markdown | `DG-NEW-SMART-KEYS` |
| [TODO](https://www.jetbrains.com/help/datagrip/2026.3/settings-todo.html) | base | `DG-NEW-TODO` |
| [Updates](https://www.jetbrains.com/help/datagrip/2026.3/settings-updates.html) | standalone distribution | `DG-NEW-UPDATE-UX` |
| [TODO tool window](https://www.jetbrains.com/help/datagrip/2026.3/todo-tool-window.html) | base; VCS tab depends on integration | `DG-NEW-TODO` |

다음에는 같은 파일·프로필·데이터 소스 조건에서 Craft Anything CLI로 원본의 진입, 활성 조건, 팝업·도구창 위치, 취소, 오류, 성공, 재시작 결과를 기록한다. 그 뒤 Rocketbrain 설치본을 같은 입력으로 대조하고 소스 구현 상태를 별도 감사한다. 이 원장은 25페이지의 저장된 공식 본문 분류를 재사용했으며 현재 본문 변경 여부와 DataGrip 전체 557주제 중 다른 화면 후보는 후속 조사 대상이다.

재생성: `node scripts/build-datagrip-screen-candidates-104.mjs` / 대조: `node scripts/build-datagrip-screen-candidates-104.mjs --check`.
