# IntelliJ 공식 본문 검토 0.110

2026-12-05. [공식 주제 원장](idea-official-topic-census-20261205.md)의 1275개 중 기존 고유 본문 425개와 겹치지 않는 **40개**를 검토했다. [항목별 기록](idea-official-body-review-addendum-110.json)은 공식 Markdown 본문 크기·SHA-256, 연결 요구사항과 화면 입력 단계를 보관한다. 누적 고유 검토는 **465/1275**, 아직 검토 기록이 없는 주제는 **810개**다. 기존 요구사항 밖의 후보는 **6개**다.

| 공식 주제 | 연결 요구사항 | 다음에 대조할 입력 |
| --- | --- | --- |
| [Module structure settings](https://www.jetbrains.com/help/idea/2026.3/configure-modules.html) | IDEA-042, IDEA-071 | Compare Project Structure tree, module tabs, inherited versus explicit SDK, Apply and reopened values. |
| [Code style schemes](https://www.jetbrains.com/help/idea/2026.3/configuring-code-style.html) | IDEA-010 | Compare scheme selector, duplicate/import/export dialogs, project versus IDE scheme and format result. |
| [Colors and fonts](https://www.jetbrains.com/help/idea/2026.3/configuring-colors-and-fonts.html) | IDEA-012, IDEA-113 | Compare scheme picker, duplicate dialog, color preview, semantic highlighting and export file. |
| [Configure keyboard shortcuts](https://www.jetbrains.com/help/idea/2026.3/configuring-keyboard-and-mouse-shortcuts.html) | IDEA-113 | Compare action search, Add Keyboard/Mouse dialog, conflict prompt, reset and double-modifier behavior. |
| [Line separators](https://www.jetbrains.com/help/idea/2026.3/configuring-line-endings-and-line-separators.html) | IDEA-010 | Compare settings default, status widget menu, Project context action and saved bytes. |
| [Scopes and file colors](https://www.jetbrains.com/help/idea/2026.3/configuring-scopes-and-file-colors.html) | IDEA-001, IDEA-038 | Compare scope editor, pattern preview, color association, ordering and project tree/tab result. |
| [Menus and toolbars](https://www.jetbrains.com/help/idea/2026.3/customize-actions-menus-and-toolbars.html) | IDEA-001, IDEA-113; IDEA-CAND-110-001 | Compare settings tree, toolbar context menu, add/move/remove/restore, View toggle and persisted layout. |
| [Inspection profiles](https://www.jetbrains.com/help/idea/2026.3/customizing-profiles.html) | IDEA-038 | Compare profile menu, create/reset, level copy, shared file and source inspection result. |
| [EditorConfig](https://www.jetbrains.com/help/idea/2026.3/editorconfig.html) | IDEA-010 | Compare plugin state, New file entry, export action, editor highlighting, format result and disable toggle. |
| [Predefined Windows keymap](https://www.jetbrains.com/help/idea/2026.3/reference-keymap-win-default.html) | IDEA-113 | Compare selected official keys against Keymap entries and actual editor, Project and Database focus contexts. |
| [Restore default IDE settings](https://www.jetbrains.com/help/idea/2026.3/restore-default-settings.html) | IDEA-112, IDEA-113 | Compare backup prompt, restart/result, import dialog and recovered keymap/theme settings. |
| [IDE settings backup and sync](https://www.jetbrains.com/help/idea/2026.3/sharing-your-ide-settings.html) | IDEA-112 | Compare plugin/sign-in condition, category selection, sync state, exported ZIP and import result. |
| [User interface themes](https://www.jetbrains.com/help/idea/2026.3/user-interface-themes.html) | IDEA-113 | Compare Appearance picker, quick-switch popup, theme change, restart condition and persistence. |
| [File templates](https://www.jetbrains.com/help/idea/2026.3/using-file-and-code-templates.html) | IDEA-014 | Compare template tabs, variable prompt, New menu entry, expanded file and project/IDE scope. |
| [File type associations](https://www.jetbrains.com/help/idea/2026.3/creating-and-registering-file-types.html) | IDEA-014; IDEA-CAND-110-002 | Compare unknown-file popup, pattern conflict, custom type, per-file override and reopened editor. |
| [File nesting rules](https://www.jetbrains.com/help/idea/2026.3/file-nesting-dialog.html) | IDEA-002; IDEA-CAND-110-003 | Compare View Options entry, rule dialog, sample matching, tree layout and persistence. |
| [Read-only files](https://www.jetbrains.com/help/idea/2026.3/read-only-files.html) | IDEA-001; IDEA-CAND-110-004 | Compare lock icon location, toggle menu, failed edit feedback and disk permission interaction. |
| [Search everywhere](https://www.jetbrains.com/help/idea/2026.3/searching-everywhere.html) | IDEA-003 | Compare default recents, tabs, double-Shift expansion, filters, keyboard navigation and result target. |
| [Recent files and changes](https://www.jetbrains.com/help/idea/2026.3/recent-files-and-changes.html) | IDEA-004, IDEA-013 | Compare three popups, ordering, speed search, selected caret position and next/previous change. |
| [File structure](https://www.jetbrains.com/help/idea/2026.3/viewing-structure-of-a-source-file.html) | IDEA-019, IDEA-084 | Compare popup and docked tree, filters, source jump, runnable context menu and multi-test selection. |
| [Search for a target within a file](https://www.jetbrains.com/help/idea/2026.3/finding-and-replacing-text-in-file.html) | IDEA-003 | Compare Find and Replace bars, selection scope, filters, next/previous match and replacement result. |
| [Local History](https://www.jetbrains.com/help/idea/2026.3/local-history.html) | IDEA-013 | Compare file/folder history dialog, diff, deleted-file restore, label, patch and reopened content. |
| [File management](https://www.jetbrains.com/help/idea/2026.3/working-with-files.html) | DG-053, DG-084, IDEA-105 | Compare New Query File/Console/Scratch entries, Project tree placement, data-source selector and resolve mode. |
| [Scratch files](https://www.jetbrains.com/help/idea/2026.3/scratches.html) | IDEA-049, DG-053 | Compare Scratch File popup, buffer action, Project tree, language switch and Move result. |
| [Database tool window](https://www.jetbrains.com/help/idea/2026.3/database-tool-window.html) | DG-017, DG-019, DG-095, IDEA-105 | Compare rail button, empty state, New popup, tree search/filter, View Options, context menu and persistence. |
| [Database Output tool window](https://www.jetbrains.com/help/idea/2026.3/database-output-tool-window.html) | DG-052, DG-054, DG-055, DG-095 | Compare tool-window entry, session selector, three tabs, result toolbar, error output and plan controls. |
| [Database Changes tool window](https://www.jetbrains.com/help/idea/2026.3/database-changes-tool-window.html) | DG-081, DG-083, DG-095 | Compare conditional visibility, object grouping, diff, Submit Ctrl+K, Roll back and server state. |
| [Data editor and viewer](https://www.jetbrains.com/help/idea/2026.3/data-editor-and-viewer.html) | DG-059, DG-060, DG-061, DG-062, DG-067, DG-068 | Compare object context action, result tab, toolbar layout, row edit/submit, sorting, filter and close behavior. |
| [Class diagram toolbar, context menu, and legend](https://www.jetbrains.com/help/idea/2026.3/class-diagram-toolbar-and-context-menu.html) | IDEA-022 | Compare each toolbar group, node menu, edge mode, layout, export dialog and source navigation. |
| [Diagram toolbar and context menu](https://www.jetbrains.com/help/idea/2026.3/diagram-toolbar-and-context-menu.html) | IDEA-022, IDEA-023, DG-087 | Compare toolbar placement, context action availability, layout, source jump and export format. |
| [Structural search and replace dialogs](https://www.jetbrains.com/help/idea/2026.3/structural-search-and-replace-dialogs.html) | IDEA-021 | Compare search/replace modal fields, template chooser, filter popup, scope selector, preview and changed source. |
| [Fork GitHub projects](https://www.jetbrains.com/help/idea/2026.3/fork-github-projects.html) | IDEA-093, IDEA-095 | Compare browser fork, clone selection, Sync Fork menu, account chooser, upstream conflict and resulting history. |
| [Start Dev Container from the IDE home screen](https://www.jetbrains.com/help/idea/2026.3/start-dev-container-from-welcome-screen.html) | IDEA-098 | Compare home button, Local/VCS forms, Docker prerequisite, build progress, container picker and window choice. |
| [Export an IntelliJ IDEA project to Eclipse](https://www.jetbrains.com/help/idea/2026.3/exporting-an-intellij-idea-project-to-eclipse.html) | IDEA-071; IDEA-CAND-110-005 | Compare Export menu/dialog, module format selector, generated metadata and reopen compatibility. |
| [Open files from the command line](https://www.jetbrains.com/help/idea/2026.3/opening-files-from-command-line.html) | IDEA-002; IDEA-CAND-110-006 | Compare launcher resolution, project versus file open, same/new window behavior and caret coordinates. |
| [GitHub](https://www.jetbrains.com/help/idea/2026.3/settings-version-control-github.html) | IDEA-095 | Compare account add/default picker, host identity, SSH toggle, timeout, clone and PR marker result. |
| [GitLab](https://www.jetbrains.com/help/idea/2026.3/settings-version-control-gitlab.html) | IDEA-095 | Compare account add, self-managed OAuth form, SSH toggle, clone and merge-request marker result. |
| [Directory Mappings](https://www.jetbrains.com/help/idea/2026.3/settings-version-control-directory-mappings.html) | IDEA-071, IDEA-090 | Compare unregistered/invalid root markers, Add/Edit dialogs, project-wide mapping and VCS tree result. |
| [Git](https://www.jetbrains.com/help/idea/2026.3/settings-version-control-git.html) | IDEA-090, IDEA-093 | Compare executable Test, staging switch warning, update strategy, credential helper and Git action result. |
| [Version control settings](https://www.jetbrains.com/help/idea/2026.3/settings-version-control.html) | IDEA-090, IDEA-095 | Compare settings tree order, child pages, Apply/Cancel and reopened values. |

## 신규 요구사항 후보

- IDEA-CAND-110-001: 메뉴·툴바 항목 추가·이동·숨김·복원 ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/customize-actions-menus-and-toolbars.html))
- IDEA-CAND-110-002: 파일 유형 연결·사용자 정의 유형 ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/creating-and-registering-file-types.html))
- IDEA-CAND-110-003: 프로젝트 탐색기의 파일 중첩 규칙 ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/file-nesting-dialog.html))
- IDEA-CAND-110-004: 편집기 파일 읽기 전용 잠금 전환 ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/read-only-files.html))
- IDEA-CAND-110-005: IntelliJ 프로젝트의 Eclipse 형식 내보내기 ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/exporting-an-intellij-idea-project-to-eclipse.html))
- IDEA-CAND-110-006: 명령행 프로젝트·파일 열기와 커서 위치 지정 ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/opening-files-from-command-line.html))

이 검토는 공식 문서의 동작과 조건만 기록한다. IntelliJ 원본 설치본이나 Rocketbrain 설치본의 버튼·키·마우스 입력을 새로 확인하지 않았고, 소스 구현도 재판정하지 않았다. 원본·설치본 동일 입력 수락은 이번 40개 모두 **0**이다.

설정과 키맵, 메뉴·도구창 배치, 검색·구조 팝업, Database 창, Dev Container와 VCS 계정 경로의 입력·결과를 별도 관찰 단계로 남겼다.

`node scripts/build-idea-official-body-overlay-110.mjs --check`는 고유 주제·요구사항 ID·산출물 재생성을 검사한다. `--verify-live`를 더하면 현재 공식 Markdown 본문의 바이트 수와 SHA-256도 확인한다.
