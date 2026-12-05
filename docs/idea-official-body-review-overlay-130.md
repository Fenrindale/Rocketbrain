# IntelliJ 공식 본문 검토 0.130

2026-12-05. [공식 주제 원장](idea-official-topic-census-20261205.md)의 1275개 중 기존 고유 본문 1225개와 겹치지 않는 **40개**를 검토했다. [항목별 기록](idea-official-body-review-addendum-130.json)은 공식 Markdown 본문 크기·SHA-256, 연결 요구사항과 화면 입력 단계를 보관한다. 누적 고유 검토는 **1265/1275**, 아직 검토 기록이 없는 주제는 **10개**다. 기존 요구사항 밖의 후보는 **7개**다.

| 공식 주제 | 연결 요구사항 | 다음에 대조할 입력 |
| --- | --- | --- |
| [Flash](https://www.jetbrains.com/help/idea/2026.3/actionscript-flex-and-air.html) | IDEA-114 | Inspect linked concrete workflow before making an installed parity claim. |
| [Add a Ruby module to your project](https://www.jetbrains.com/help/idea/2026.3/add-ruby-module.html) | IDEA-071, IDEA-114; IDEA-CAND-130-001 | Compare New Module wizard, optional sample choice, tree and interpreter page. |
| [CoffeeScript](https://www.jetbrains.com/help/idea/2026.3/coffeescript.html) | IDEA-108, IDEA-114 | Compare plugin gate, watcher fields, editor preview placement and output. |
| [ColdFusion](https://www.jetbrains.com/help/idea/2026.3/coldfusion-support.html) | IDEA-114 | Inspect linked concrete workflow before making an installed parity claim. |
| [Configure a Ruby interpreter](https://www.jetbrains.com/help/idea/2026.3/configuring-language-interpreter.html) | IDEA-071, IDEA-114 | Compare interpreter branches, add dialog, status and Run Anything selector. |
| [Android](https://www.jetbrains.com/help/idea/2026.3/create-your-first-android-application.html) | IDEA-071, IDEA-114 | Inspect linked concrete workflow before making an installed parity claim. |
| [Create and run your first Ruby project](https://www.jetbrains.com/help/idea/2026.3/creating-and-running-your-first-language-project.html) | IDEA-071, IDEA-073 | Compare new-project wizard, file/class menu, gutter run and Run pane. |
| [Erlang](https://www.jetbrains.com/help/idea/2026.3/erlang.html) | IDEA-114 | Inspect linked concrete workflow before making an installed parity claim. |
| [Get started with an imported Rails project](https://www.jetbrains.com/help/idea/2026.3/get-started.html) | IDEA-071, IDEA-090, IDEA-015; IDEA-CAND-130-002 | Compare clone fields/progress, trust, analysis status, Ctrl+click target and Run Anything dialogs. |
| [J2ME](https://www.jetbrains.com/help/idea/2026.3/j2me.html) | IDEA-114 | Inspect linked concrete workflow before making an installed parity claim. |
| [Pug (Jade)](https://www.jetbrains.com/help/idea/2026.3/jade.html) | IDEA-108, IDEA-114 | Compare plugin gate, watcher setup and generated output. |
| [PHP](https://www.jetbrains.com/help/idea/2026.3/php-specific-guidelines.html) | IDEA-071, IDEA-073, IDEA-114; IDEA-CAND-130-003 | Compare plugin gate, new/open/clone wizard, composer option and run surfaces. |
| [PHP reference](https://www.jetbrains.com/help/idea/2026.3/php.html) | IDEA-114, IDEA-071 | Inspect linked concrete workflow before making an installed parity claim. |
| [IntelliJ IDEA for Education](https://www.jetbrains.com/help/idea/2026.3/product-educational-tools.html) | IDEA-114 | Compare menu, plugin entry and learning window. |
| [Protractor](https://www.jetbrains.com/help/idea/2026.3/protractor.html) | IDEA-084, IDEA-085, IDEA-106 | Compare configuration fields, context run, test/subject navigation and debug result. |
| [Predefined macOS keymap](https://www.jetbrains.com/help/idea/2026.3/reference-keymap-mac-default.html) | IDEA-113 | Compare preset picker and representative actions; do not use macOS list as Windows mapping. |
| [Ruby](https://www.jetbrains.com/help/idea/2026.3/ruby-plugin.html) | IDEA-114 | Compare plugin details, install/restart and visible project entries. |
| [Rust](https://www.jetbrains.com/help/idea/2026.3/rust-plugin.html) | IDEA-071, IDEA-114; IDEA-CAND-130-004 | Compare plugin/toolchain gate, create/open/clone branches, trust dialog and project indexing. |
| [Seam](https://www.jetbrains.com/help/idea/2026.3/seam.html) | IDEA-114 | Inspect linked concrete workflow before making an installed parity claim. |
| [Set up JRuby integration](https://www.jetbrains.com/help/idea/2026.3/set-up-a-jruby-integration.html) | IDEA-071, IDEA-114 | Compare module dialog, executable picker and applied interpreter. |
| [Run shebang scripts](https://www.jetbrains.com/help/idea/2026.3/shebang-scripts.html) | IDEA-073, IDEA-075 | Compare gutter, context Run/Debug, interpreter selection and output. |
| [Shell scripts](https://www.jetbrains.com/help/idea/2026.3/shell-scripts.html) | IDEA-073, IDEA-114 | Compare plugin gate, file recognition, gutter menu and two config branches. |
| [Refactoring JavaScript](https://www.jetbrains.com/help/idea/2026.3/specific-javascript-refactorings.html) | IDEA-024, IDEA-027, IDEA-029, IDEA-033 | Compare symbol-sensitive menu, destination dialog, rename scope and preview. |
| [Refactoring TypeScript](https://www.jetbrains.com/help/idea/2026.3/specific-typescript-refactorings.html) | IDEA-024, IDEA-029, IDEA-033 | Compare dialog variants, search-text checkbox, parameter mode and preview. |
| [Style Sheets](https://www.jetbrains.com/help/idea/2026.3/style-sheets.html) | IDEA-108 | Inspect linked concrete workflow before making an installed parity claim. |
| [Tailwind CSS](https://www.jetbrains.com/help/idea/2026.3/tailwind-css.html) | IDEA-108, IDEA-114 | Compare plugin gate, language-server status widget, hover popup and Documentation placement. |
| [Tapestry](https://www.jetbrains.com/help/idea/2026.3/tapestry.html) | IDEA-114 | Inspect linked concrete workflow before making an installed parity claim. |
| [Sass and SCSS in Compass applications](https://www.jetbrains.com/help/idea/2026.3/transpiling-compass-to-css.html) | IDEA-108, IDEA-114 | Compare plugin gate, intention popup, wizard and watcher output. |
| [Sass, SCSS, Less, and PostCSS](https://www.jetbrains.com/help/idea/2026.3/transpiling-sass-less-and-scss-to-css.html) | IDEA-108, IDEA-114; IDEA-CAND-130-005 | Compare watcher add menu, fields, per-scope trigger and generated file. |
| [Stylus](https://www.jetbrains.com/help/idea/2026.3/transpiling-stylus-to-css.html) | IDEA-108, IDEA-114 | Compare plugin gate, watcher fields, color/code style pages and output. |
| [TypeScript](https://www.jetbrains.com/help/idea/2026.3/typescript-support.html) | IDEA-071, IDEA-106, IDEA-107 | Compare create/open/clone, Safe Mode, service config, inspection widget and Problems. |
| [Uninstall IntelliJ IDEA](https://www.jetbrains.com/help/idea/2026.3/uninstall.html) | IDEA-114 | Compare Rocketbrain installer uninstall entry and retained-data prompt only after installed inspection. |
| [Bower](https://www.jetbrains.com/help/idea/2026.3/using-bower-package-manager.html) | IDEA-114, IDEA-107 | Compare plugin gate, settings, package picker and package list changes. |
| [Grunt](https://www.jetbrains.com/help/idea/2026.3/using-grunt-task-runner.html) | IDEA-071, IDEA-073; IDEA-CAND-130-006 | Compare Grunt window toolbar, file picker, context run and definition navigation. |
| [Gulp](https://www.jetbrains.com/help/idea/2026.3/using-gulp-task-runner.html) | IDEA-071, IDEA-073 | Compare Gulp window toolbar, file picker, Run menu and source jump. |
| [PhoneGap and Cordova](https://www.jetbrains.com/help/idea/2026.3/using-phonegap-cordova.html) | IDEA-071, IDEA-073, IDEA-114 | Compare plugin gate, template wizard, Safe Mode, command picker and output. |
| [JavaScript postfix templates](https://www.jetbrains.com/help/idea/2026.3/using-postfix-templates.html) | IDEA-009, IDEA-113 | Compare settings list, add/copy dialogs, expansion key and editor popup. |
| [Vim in IntelliJ IDEA](https://www.jetbrains.com/help/idea/2026.3/using-product-as-the-vim-editor.html) | IDEA-113, IDEA-114; IDEA-CAND-130-007 | Compare plugin gate, status widget, shortcut preference, mode and action ID lookup. |
| [Using SSH keys](https://www.jetbrains.com/help/idea/2026.3/using-ssh-keys.html) | IDEA-090, IDEA-096 | Compare auth prompt, key/agent branch and error feedback. |
| [Stylelint](https://www.jetbrains.com/help/idea/2026.3/using-stylelint-code-quality-tool.html) | IDEA-038, IDEA-108, IDEA-114 | Compare settings, config picker, save toggle, intention and diagnostics. |

## 신규 요구사항 후보

- IDEA-CAND-130-001: Ruby module creation and interpreter selection ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/add-ruby-module.html))
- IDEA-CAND-130-002: Imported Rails clone-to-navigation setup flow ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/get-started.html))
- IDEA-CAND-130-003: PHP project wizard and plugin lifecycle ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/php-specific-guidelines.html))
- IDEA-CAND-130-004: Rust Cargo create/open/clone and trust flow ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/rust-plugin.html))
- IDEA-CAND-130-005: Configurable style preprocessor File Watchers ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/transpiling-sass-less-and-scss-to-css.html))
- IDEA-CAND-130-006: Grunt task tree and run/debug UI ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/using-grunt-task-runner.html))
- IDEA-CAND-130-007: IdeaVim mode and action-keymap interaction ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/using-product-as-the-vim-editor.html))

이 검토는 공식 문서의 동작과 조건만 기록한다. IntelliJ 원본 설치본이나 Rocketbrain 설치본의 버튼·키·마우스 입력을 새로 확인하지 않았고, 소스 구현도 재판정하지 않았다. 원본·설치본 동일 입력 수락은 이번 40개 모두 **0**이다.

Ruby·PHP·Rust 가져오기, 웹 빌드·테스트·편집기 확장 문서 40개의 진입점과 입력·결과 분기를 별도 관찰 단계로 남겼다.

`node scripts/build-idea-official-body-overlay-130.mjs --check`는 고유 주제·요구사항 ID·산출물 재생성을 검사한다. `--verify-live`를 더하면 현재 공식 Markdown 본문의 바이트 수와 SHA-256도 확인한다.
