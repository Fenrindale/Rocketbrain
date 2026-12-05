# IntelliJ 공식 본문 검토 0.121

2026-12-05. [공식 주제 원장](idea-official-topic-census-20261205.md)의 1275개 중 기존 고유 본문 865개와 겹치지 않는 **40개**를 검토했다. [항목별 기록](idea-official-body-review-addendum-121.json)은 공식 Markdown 본문 크기·SHA-256, 연결 요구사항과 화면 입력 단계를 보관한다. 누적 고유 검토는 **905/1275**, 아직 검토 기록이 없는 주제는 **370개**다. 기존 요구사항 밖의 후보는 **6개**다.

| 공식 주제 | 연결 요구사항 | 다음에 대조할 입력 |
| --- | --- | --- |
| [Arquillian](https://www.jetbrains.com/help/idea/2026.3/arquillian.html) | IDEA-084, IDEA-114 | Compare plugin listing/install prompt; no test UI parity is inferred from this page. |
| [Cucumber](https://www.jetbrains.com/help/idea/2026.3/cucumber-support.html) | IDEA-084, IDEA-114 | Compare plugin availability only; use separate current sources before claiming Cucumber workflow parity. |
| [Cypress Custom Commands](https://www.jetbrains.com/help/idea/2026.3/cypress-custom-commands.html) | IDEA-084, IDEA-106, IDEA-024 | Compare rename dialog, intention popup, declaration navigation, diagnostics and Cypress settings. |
| [Cypress](https://www.jetbrains.com/help/idea/2026.3/cypress.html) | IDEA-084, IDEA-085, IDEA-106 | Compare wizard, Web Inspector insertion, gutter/configuration, results, debug and Launchpad. |
| [Local TMS](https://www.jetbrains.com/help/idea/2026.3/local-tms.html) | IDEA-084, IDEA-085; IDEA-CAND-121-001 | Compare TMS settings, New menu, suite/run editor, status controls and tracked files. |
| [Playwright](https://www.jetbrains.com/help/idea/2026.3/playwright.html) | IDEA-084, IDEA-085, IDEA-106 | Compare language wizard branches, browser install, locator insertion, gutter, run/debug and results. |
| [Selenium Page Objects](https://www.jetbrains.com/help/idea/2026.3/selenium-page-objects.html) | IDEA-084, IDEA-106 | Compare New popup, element picker, selector variants, code insertion and template settings. |
| [Selenium](https://www.jetbrains.com/help/idea/2026.3/selenium.html) | IDEA-084, IDEA-085, IDEA-106 | Compare language/build wizard branches, Web Inspector, gutter/configuration and test results. |
| [Testing frameworks](https://www.jetbrains.com/help/idea/2026.3/testing-frameworks.html) | IDEA-084, IDEA-114 | Use framework-specific pages for same-input UI tests; no direct action is asserted here. |
| [TMS link annotations](https://www.jetbrains.com/help/idea/2026.3/tms-annotations-setup.html) | IDEA-084, IDEA-085 | Compare annotation import/New popup, TMS settings table, code completion and linked test case. |
| [Add Gant scripts](https://www.jetbrains.com/help/idea/2026.3/adding-gant-scripts.html) | IDEA-047, IDEA-073 | Compare New menu, naming dialog, file icon and created editor. |
| [Getting started with Ant](https://www.jetbrains.com/help/idea/2026.3/ant.html) | IDEA-069, IDEA-070, IDEA-114 | Record compatibility gap; do not treat older Ant help as 2026.3 installed UI evidence. |
| [Bazel project view](https://www.jetbrains.com/help/idea/2026.3/bazel-project-view.html) | IDEA-071, IDEA-073 | Compare right sidebar button, tool window, file editor, Load Project View and module tree. |
| [Bazel targets](https://www.jetbrains.com/help/idea/2026.3/bazel-targets.html) | IDEA-071, IDEA-073, IDEA-084 | Compare toolbar search/filter, target context actions, multi-target picker, widget and run result. |
| [Bazel](https://www.jetbrains.com/help/idea/2026.3/bazel.html) | IDEA-071, IDEA-073, IDEA-114; IDEA-CAND-121-002 | Compare plugin gate, Open/project view choices, sync popup, Bazel tree and Starlark debugger. |
| [.bazelproject file reference](https://www.jetbrains.com/help/idea/2026.3/bazelproject-reference.html) | IDEA-071 | Compare editor syntax/completion, section validation and loaded project tree. |
| [Gant](https://www.jetbrains.com/help/idea/2026.3/gant.html) | IDEA-047, IDEA-073 | Compare file recognition, completion, target gutter/menu and run configuration. |
| [Run Gant targets](https://www.jetbrains.com/help/idea/2026.3/running-gant-targets.html) | IDEA-047, IDEA-073 | Compare script and target actions, target selector and output. |
| [Tutorial: Get started with Bazel](https://www.jetbrains.com/help/idea/2026.3/tutorial-get-started-with-bazel.html) | IDEA-071, IDEA-073, IDEA-084 | Compare wizard, right sidebar Bazel button, import tree, run actions and resync prompt. |
| [Tutorial: Set value](https://www.jetbrains.com/help/idea/2026.3/tutorial-set-value.html) | IDEA-080, IDEA-076 | Compare Variables context menu, value editor, type validation, inline display and resumed execution. |
| [Copyright](https://www.jetbrains.com/help/idea/2026.3/copyright.html) | IDEA-010, IDEA-014; IDEA-CAND-121-003 | Compare profile editor, scope/default list, formatting tabs and inserted header. |
| [Internationalization and localization](https://www.jetbrains.com/help/idea/2026.3/internationalization-and-localization.html) | IDEA-037, IDEA-056 | Compare intention popup, properties key navigation, locale bundle grouping and code edit. |
| [Regex search and replace inspections](https://www.jetbrains.com/help/idea/2026.3/regex-search-and-replace-inspections.html) | IDEA-038, IDEA-021 | Compare Add menu, dialog fields, pattern matches and quick-fix. |
| [Regular expression syntax reference](https://www.jetbrains.com/help/idea/2026.3/regular-expressions.html) | IDEA-037, IDEA-119 | Compare context action list, tooltip, split editor and synchronized literal. |
| [Share live templates](https://www.jetbrains.com/help/idea/2026.3/sharing-live-templates.html) | IDEA-009, IDEA-112 | Compare three sharing routes, Code settings checkbox, import/export dialogs and target template list. |
| [Structural search and replace examples](https://www.jetbrains.com/help/idea/2026.3/structural-search-and-replace-examples.html) | IDEA-021, IDEA-038 | Compare pattern editor, modifier panel, constraints, preview and resulting edits. |
| [Text direction](https://www.jetbrains.com/help/idea/2026.3/text-direction.html) | IDEA-001, IDEA-113; IDEA-CAND-121-004 | Compare automatic notification, View submenu, direction change and caret navigation. |
| [Find and replace text using regular expressions](https://www.jetbrains.com/help/idea/2026.3/tutorial-finding-and-replacing-text-using-regular-expressions.html) | IDEA-003, IDEA-021 | Compare editor versus files popup, regex toggle, preview, groups and changed results. |
| [Emmet](https://www.jetbrains.com/help/idea/2026.3/using-zen-coding-support.html) | IDEA-108, IDEA-009 | Compare Tab expansion, key setting, template groups, surround popup and edit navigation. |
| [Export files to HTML](https://www.jetbrains.com/help/idea/2026.3/export-files-to-html.html) | IDEA-010, IDEA-113; IDEA-CAND-121-005 | Compare menu, scope/output/options dialog, generated HTML and browser action. |
| [Reusable content in templates](https://www.jetbrains.com/help/idea/2026.3/parse-directive.html) | IDEA-014 | Compare Includes tab, Create Template popup, #parse validation and generated file. |
| [Print files](https://www.jetbrains.com/help/idea/2026.3/print.html) | IDEA-001, IDEA-113 | Compare Print dialog tabs, scope choices, system print/PDF window and output. |
| [Scope language syntax reference](https://www.jetbrains.com/help/idea/2026.3/scope-language-syntax-reference.html) | IDEA-038, IDEA-021 | Compare scope pattern syntax feedback, previewed matching files and logical operators. |
| [Git integration with issue trackers](https://www.jetbrains.com/help/idea/2026.3/handling-issues.html) | IDEA-090, IDEA-091 | Compare Add/Edit dialog, regex/URL mapping, commit message and click target. |
| [Sign commits with GPG keys](https://www.jetbrains.com/help/idea/2026.3/set-up-GPG-commit-signing.html) | IDEA-090; IDEA-CAND-121-006 | Compare key picker, signing toggle, commit UI and signature verification. |
| [Share code with GitHub gists](https://www.jetbrains.com/help/idea/2026.3/share-code-with-gists.html) | IDEA-095, IDEA-090 | Compare context entry for three surfaces, account/secret dialog and resulting link. |
| [Share code with GitLab snippets](https://www.jetbrains.com/help/idea/2026.3/share-code-with-gitlab-snippets.html) | IDEA-095, IDEA-090 | Compare context menu, project/visibility fields, post-create checkboxes and link. |
| [Use tags to mark specific Git commits](https://www.jetbrains.com/help/idea/2026.3/use-tags-to-mark-specific-commits.html) | IDEA-090, IDEA-093 | Compare tag context/dialog, annotated branch, Log marker, fetch/push and checkout. |
| [Mercurial](https://www.jetbrains.com/help/idea/2026.3/using-mercurial-integration.html) | IDEA-090, IDEA-114 | Compare plugin listing only; do not infer installed Mercurial parity from historical docs. |
| [Perforce](https://www.jetbrains.com/help/idea/2026.3/using-perforce-integration.html) | IDEA-090, IDEA-114 | Compare plugin listing only; do not infer installed Perforce parity from historical docs. |

## 신규 요구사항 후보

- IDEA-CAND-121-001: Local test management suites, runs and VCS sharing ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/local-tms.html))
- IDEA-CAND-121-002: Bazel project-view import, sync, targets and Starlark debugging ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/bazel.html))
- IDEA-CAND-121-003: Copyright profiles, file scopes and header update actions ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/copyright.html))
- IDEA-CAND-121-004: Bidirectional editor base-direction notification and View menu control ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/text-direction.html))
- IDEA-CAND-121-005: Source file print and HTML export dialogs ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/export-files-to-html.html))
- IDEA-CAND-121-006: Git commit signing key setup and signed-commit flow ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/set-up-GPG-commit-signing.html))

이 검토는 공식 문서의 동작과 조건만 기록한다. IntelliJ 원본 설치본이나 Rocketbrain 설치본의 버튼·키·마우스 입력을 새로 확인하지 않았고, 소스 구현도 재판정하지 않았다. 원본·설치본 동일 입력 수락은 이번 40개 모두 **0**이다.

테스트·Bazel/Gant 빌드, 디버거 변수 수정·편집기·VCS 진입점과 입력·결과 분기를 별도 관찰 단계로 남겼다.

`node scripts/build-idea-official-body-overlay-121.mjs --check`는 고유 주제·요구사항 ID·산출물 재생성을 검사한다. `--verify-live`를 더하면 현재 공식 Markdown 본문의 바이트 수와 SHA-256도 확인한다.
