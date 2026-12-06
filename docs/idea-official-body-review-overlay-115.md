# IntelliJ 공식 본문 검토 0.115

2026-12-05. [공식 주제 원장](idea-official-topic-census-20261205.md)의 1275개 중 기존 고유 본문 625개와 겹치지 않는 **40개**를 검토했다. [항목별 기록](idea-official-body-review-addendum-115.json)은 공식 Markdown 본문 크기·SHA-256, 연결 요구사항과 화면 입력 단계를 보관한다. 누적 고유 검토는 **665/1275**, 아직 검토 기록이 없는 주제는 **610개**다. 기존 요구사항 밖의 후보는 **11개**다.

| 공식 주제 | 연결 요구사항 | 다음에 대조할 입력 |
| --- | --- | --- |
| [User interface](https://www.jetbrains.com/help/idea/2026.3/guided-tour-around-the-user-interface.html) | IDEA-001, IDEA-002, IDEA-113 | Compare default shell and View visibility results; exercise Alt+Home, Alt+1, Alt+F12, F12, Alt+Insert, Ctrl+Alt+Shift+T and Alt+backtick in their documented contexts. |
| [New UI](https://www.jetbrains.com/help/idea/2026.3/new-ui.html) | IDEA-001, IDEA-113 | Compare menu-placement dropdown, toolbar context menu, tool-window names/splits, More button, Navigation Bar and Compact Mode. |
| [IDE viewing modes](https://www.jetbrains.com/help/idea/2026.3/ide-viewing-modes.html) | IDEA-001; IDEA-CAND-115-001 | Compare View menu, quick-switch popup and Find Action entry for each mode, including restoration. |
| [IDE zoom level](https://www.jetbrains.com/help/idea/2026.3/ide-zoom-level.html) | IDEA-001, IDEA-113 | Compare Zoom IDE popup preview, preset selection, zoom actions and reset behavior. |
| [Inline dialogs](https://www.jetbrains.com/help/idea/2026.3/inline-dialogs.html) | IDEA-027, IDEA-033 | Compare each supported symbol's Inline dialog fields, occurrence choice, Preview and resulting edits. |
| [Notifications](https://www.jetbrains.com/help/idea/2026.3/notifications.html) | IDEA-001; IDEA-CAND-115-002 | Compare event-group settings, Balloon/Sticky/No popup choices, corner location and timeline actions. |
| [Presentation Assistant](https://www.jetbrains.com/help/idea/2026.3/presentation-assistant.html) | IDEA-001, IDEA-113; IDEA-CAND-115-003 | Compare enable toggle, popup position/style and action/shortcut text after keyboard and menu actions. |
| [Background image](https://www.jetbrains.com/help/idea/2026.3/setting-background-image.html) | IDEA-001, IDEA-113; IDEA-CAND-115-004 | Compare settings button, image context action, dialog controls and editor/tool-window result. |
| [Sticky lines](https://www.jetbrains.com/help/idea/2026.3/sticky-lines.html) | IDEA-012, IDEA-019 | Compare sticky-line click/context menu, maximum count and language-specific disablement. |
| [Inlay hints](https://www.jetbrains.com/help/idea/2026.3/inlay-hints.html) | IDEA-012 | Compare hint context menu, category checkboxes, style controls and resulting code view. |
| [Multiple cursors and selection ranges](https://www.jetbrains.com/help/idea/2026.3/multicursor.html) | IDEA-005, IDEA-113 | Compare Alt+Shift+Click, double Ctrl plus arrows, Alt+J, Ctrl+Alt+Shift+J, Alt+Shift+Insert and Esc across editor states. |
| [Run anything](https://www.jetbrains.com/help/idea/2026.3/running-anything.html) | IDEA-003, IDEA-073, IDEA-113; IDEA-CAND-115-005 | Compare double-Ctrl popup, suggestion list, Shift/Alt branches, context selector and toolbar action. |
| [Terminal](https://www.jetbrains.com/help/idea/2026.3/terminal-emulator.html) | IDEA-101 | Compare Terminal button and Alt+F12, new-session selector, tab/layout menu, command completion and settings. |
| [Examine suspended program](https://www.jetbrains.com/help/idea/2026.3/examining-suspended-program.html) | IDEA-075, IDEA-080 | Compare Debug tool-window panes, frame selection, value renderer, Set Value, Evaluate Expression and inline result. |
| [Step through the program](https://www.jetbrains.com/help/idea/2026.3/stepping-through-the-program.html) | IDEA-079, IDEA-080 | Compare toolbar/menu/keys, multi-call Smart Step selection, Run to Cursor and debugger Stepping settings. |
| [Logpoints](https://www.jetbrains.com/help/idea/2026.3/logpoints.html) | IDEA-076 | Compare gutter icon, expression popup, logging options, console output and navigation from the log. |
| [Get results and fix problems](https://www.jetbrains.com/help/idea/2026.3/resolving-problems.html) | IDEA-037, IDEA-038 | Compare Problems tabs, quick-fix action, cleanup scope dialog and exported result. |
| [Plugins](https://www.jetbrains.com/help/idea/2026.3/managing-plugins.html) | IDEA-114 | Compare Marketplace/Installed tabs, detail/install/update controls, repository settings and restart prompt. |
| [MCP Server](https://www.jetbrains.com/help/idea/2026.3/mcp-server.html) | IDEA-117 | Compare client-setup buttons, Exposed Tools toggles, router exposure and confirmation prompts. |
| [Learn IDE features](https://www.jetbrains.com/help/idea/2026.3/feature-trainer.html) | IDEA-001; IDEA-CAND-115-006 | Compare Learn tool-window button, tutorial list, start/step UI and progress reset. |
| [Generate toString() dialog](https://www.jetbrains.com/help/idea/2026.3/generate-tostring-dialog.html) | IDEA-035 | Compare Generate popup, template/member tree, Override checkbox, Settings button and generated method. |
| [toString() Generation Settings dialog](https://www.jetbrains.com/help/idea/2026.3/generate-tostring-settings-dialog.html) | IDEA-035 | Compare Settings/Templates tabs, existing-method conflict prompt and regenerated output. |
| [Logs tab](https://www.jetbrains.com/help/idea/2026.3/logs-tab.html) | IDEA-073 | Compare log tab creation, title, multi-log tab structure and toolbar search controls. |
| [Maven tab](https://www.jetbrains.com/help/idea/2026.3/maven-tab.html) | IDEA-069, IDEA-071 | Compare Maven tab availability only for relevant WAR artifacts, unpack option, content toggles and reimport popup. |
| [Output Layout tab](https://www.jetbrains.com/help/idea/2026.3/output-layout-tab.html) | IDEA-071, IDEA-072 | Compare layout/available-elements panes, drag-drop, context menu, ordering and manifest controls. |
| [Validation tab](https://www.jetbrains.com/help/idea/2026.3/validation-tab.html) | IDEA-068, IDEA-071 | Compare tab presence for WAR/EAR versus JAR/Other and Add/Remove validator list. |
| [Remote Host tool window](https://www.jetbrains.com/help/idea/2026.3/remote-host-tool-window.html) | IDEA-111 | Compare first-open route, later View menu entry, server dropdown, options, toolbar and tree context menu. |
| [Images](https://www.jetbrains.com/help/idea/2026.3/view-images-in-ide.html) | IDEA-002, IDEA-108 | Compare Project/editor entry, image preview controls, file-type patterns and external-editor route. |
| [Macros](https://www.jetbrains.com/help/idea/2026.3/using-macros-in-the-editor.html) | IDEA-005, IDEA-113; IDEA-CAND-115-007 | Compare Start/Stop recording, name dialog, playback menu and shortcut binding; exclude non-recordable UI clicks. |
| [Templates dialog](https://www.jetbrains.com/help/idea/2026.3/templates-dialog.html) | IDEA-035 | Compare template list, add/copy/delete icons and sample panes; distinguish from Live Templates settings. |
| [Live template variables](https://www.jetbrains.com/help/idea/2026.3/template-variables.html) | IDEA-009 | Compare variable table/expression/default fields, tab order and expansion result. |
| [TODO comments](https://www.jetbrains.com/help/idea/2026.3/using-todo.html) | IDEA-019, IDEA-038; IDEA-CAND-115-008 | Compare default/custom patterns, TODO window grouping/filter and item-to-source navigation. |
| [SDKs](https://www.jetbrains.com/help/idea/2026.3/sdk.html) | IDEA-042, IDEA-071 | Compare Add SDK dialog, download/path options, project inheritance and module override. |
| [Program arguments, VM options, environment variables](https://www.jetbrains.com/help/idea/2026.3/program-arguments-and-environment-variables.html) | IDEA-073 | Compare run widget route, Modify options/field placement, environment editor and actual process input. |
| [Logs](https://www.jetbrains.com/help/idea/2026.3/setting-log-options.html) | IDEA-073 | Compare Logs option by configuration type, Add row/path pattern, tab name and visible output. |
| [Language and region](https://www.jetbrains.com/help/idea/2026.3/language-and-region.html) | IDEA-001, IDEA-113 | Compare language-pack plugin, language/region selectors, restart prompt and localized menus. |
| [Update IntelliJ IDEA](https://www.jetbrains.com/help/idea/2026.3/update.html) | IDEA-114; IDEA-CAND-115-009 | Compare standalone update policy/check, notification, patch/restart and Toolbox-managed branch separately. |
| [Getting started](https://www.jetbrains.com/help/idea/2026.3/getting-started.html) | IDEA-001, IDEA-042 | Review linked first-run and project-opening procedures, then compare actual welcome/setup flow. |
| [Repair IDE](https://www.jetbrains.com/help/idea/2026.3/repair-ide.html) | IDEA-071; IDEA-CAND-115-010 | Compare Repair IDE entry, each recovery-step button, progress and post-step navigation result. |
| [Advanced configuration](https://www.jetbrains.com/help/idea/2026.3/tuning-the-ide.html) | IDEA-042, IDEA-113; IDEA-CAND-115-011 | Compare Help menu entries, generated config file editor and restart/application result. |

## 신규 요구사항 후보

- IDEA-CAND-115-001: Full Screen, Distraction-free, Presentation, Zen and Compact view modes ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/ide-viewing-modes.html))
- IDEA-CAND-115-002: Per-event notification balloons and Notifications timeline ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/notifications.html))
- IDEA-CAND-115-003: Presentation Assistant action and shortcut popup ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/presentation-assistant.html))
- IDEA-CAND-115-004: Configurable editor and tool-window background image ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/setting-background-image.html))
- IDEA-CAND-115-005: Run Anything popup for configurations, commands, projects and HTTP requests ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/running-anything.html))
- IDEA-CAND-115-006: Learn tool window with interactive IDE tutorials ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/feature-trainer.html))
- IDEA-CAND-115-007: Record, edit, replay and bind editor macros ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/using-macros-in-the-editor.html))
- IDEA-CAND-115-008: TODO pattern indexing, filters and tool-window navigation ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/using-todo.html))
- IDEA-CAND-115-009: Standalone application update policy, notification and restart flow ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/update.html))
- IDEA-CAND-115-010: Project-scoped Repair IDE recovery workflow ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/repair-ide.html))
- IDEA-CAND-115-011: IDE runtime VM options and platform property editing ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/tuning-the-ide.html))

이 검토는 공식 문서의 동작과 조건만 기록한다. IntelliJ 원본 설치본이나 Rocketbrain 설치본의 버튼·키·마우스 입력을 새로 확인하지 않았고, 소스 구현도 재판정하지 않았다. 원본·설치본 동일 입력 수락은 이번 40개 모두 **0**이다.

기본 화면·View 모드, 팝업·키 분기, Java 디버거, 실행 구성과 설정 페이지의 입력·결과를 별도 관찰 단계로 남겼다.

`node scripts/build-idea-official-body-overlay-115.mjs --check`는 고유 주제·요구사항 ID·산출물 재생성을 검사한다. `--verify-live`를 더하면 현재 공식 Markdown 본문의 바이트 수와 SHA-256도 확인한다.
