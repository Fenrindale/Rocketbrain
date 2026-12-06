# IntelliJ 공식 본문 검토 0.126

2026-12-05. [공식 주제 원장](idea-official-topic-census-20261205.md)의 1275개 중 기존 고유 본문 1065개와 겹치지 않는 **40개**를 검토했다. [항목별 기록](idea-official-body-review-addendum-126.json)은 공식 Markdown 본문 크기·SHA-256, 연결 요구사항과 화면 입력 단계를 보관한다. 누적 고유 검토는 **1105/1275**, 아직 검토 기록이 없는 주제는 **170개**다. 기존 요구사항 밖의 후보는 **0개**다.

| 공식 주제 | 연결 요구사항 | 다음에 대조할 입력 |
| --- | --- | --- |
| [Angular](https://www.jetbrains.com/help/idea/2026.3/angular.html) | IDEA-107, IDEA-071 | Compare wizard fields, existing-project import, dependency install and generated files. |
| [AngularJS](https://www.jetbrains.com/help/idea/2026.3/angularjs.html) | IDEA-107, IDEA-114 | Compare plugin gate, library dialog, project security and checkout flow. |
| [Find unused code with coverage](https://www.jetbrains.com/help/idea/2026.3/capturing-unused-javascript-code.html) | IDEA-086, IDEA-106 | Compare configuration, coverage button, browser run and editor highlights. |
| [Chrome DevTools Connect](https://www.jetbrains.com/help/idea/2026.3/chrome-connect-plugin.html) | IDEA-116, IDEA-114 | Compare plugin setup, browser permission, agent tool invocation and audit panel. |
| [Closure Linter](https://www.jetbrains.com/help/idea/2026.3/closure-linter.html) | IDEA-038, IDEA-114 | Compare settings fields, inspection widget and Problems actions. |
| [Minifying CSS](https://www.jetbrains.com/help/idea/2026.3/compressing-css.html) | IDEA-108, IDEA-114 | Compare watcher template/level, save trigger and output file. |
| [Configure JavaScript libraries](https://www.jetbrains.com/help/idea/2026.3/configuring-javascript-libraries.html) | IDEA-106, IDEA-107 | Compare download intention, Libraries Usage Scopes dialog and symbol completion. |
| [Configuring remote Node.js runtimes](https://www.jetbrains.com/help/idea/2026.3/configuring-remote-node-interpreters.html) | IDEA-106, IDEA-096 | Compare Add Remote menu, SSH/server picker, Project alias and execution. |
| [JSDoc comments](https://www.jetbrains.com/help/idea/2026.3/creating-jsdoc-comments.html) | IDEA-008, IDEA-106 | Compare insertion, gutter toggle, settings and rendered display. |
| [CSS](https://www.jetbrains.com/help/idea/2026.3/css.html) | IDEA-108, IDEA-016 | Compare completion, Ctrl+click/usages target and documentation popup. |
| [Debug JavaScript in Chrome](https://www.jetbrains.com/help/idea/2026.3/debugging-javascript-in-chrome.html) | IDEA-106, IDEA-073 | Compare context action, generated config, browser launch, reload and breakpoint. |
| [Profiling JavaScript with Spy-js](https://www.jetbrains.com/help/idea/2026.3/debugging-with-spy-js.html) | IDEA-106, IDEA-114 | Check current plugin/menu availability separately. |
| [Node.js](https://www.jetbrains.com/help/idea/2026.3/developing-node-js-applications.html) | IDEA-106, IDEA-073 | Compare runtime list, Add dialog, WSL branch and package-manager selection. |
| [Web applications](https://www.jetbrains.com/help/idea/2026.3/developing-web-applications.html) | IDEA-107, IDEA-108 | Compare linked project wizard rather than infer broad parity. |
| [HTML](https://www.jetbrains.com/help/idea/2026.3/editing-html-files.html) | IDEA-108, IDEA-008 | Compare New menu, documentation popup, browser menu and preview result. |
| [ESLint](https://www.jetbrains.com/help/idea/2026.3/eslint.html) | IDEA-038, IDEA-106 | Compare settings branches, error highlight, quick fix and save behavior. |
| [Exploring the HTTP request syntax](https://www.jetbrains.com/help/idea/2026.3/exploring-http-syntax.html) | IDEA-102 | Compare editor intentions, Run gutter, Services settings and response/output. |
| [npm, pnpm, and Yarn](https://www.jetbrains.com/help/idea/2026.3/installing-and-removing-external-software-using-node-package-manager.html) | IDEA-106, IDEA-073 | Compare package-manager picker, package.json actions and install output. |
| [Integrated tools](https://www.jetbrains.com/help/idea/2026.3/integrated-tools.html) | IDEA-101, IDEA-102 | Use linked concrete tool-window topics for parity. |
| [JavaScript API supported by HTTP Client](https://www.jetbrains.com/help/idea/2026.3/javascript-api-supported-by-http-client.html) | IDEA-102 | Compare script completion, execution sandbox and console result. |
| [JavaScript](https://www.jetbrains.com/help/idea/2026.3/javascript-specific-guidelines.html) | IDEA-106, IDEA-071, IDEA-118 | Compare wizard, clone/open trust prompt, Settings language version and editor resolution. |
| [JSHint](https://www.jetbrains.com/help/idea/2026.3/jshint.html) | IDEA-038, IDEA-106 | Compare settings, config discovery, Problems tab and quick fix. |
| [JSLint](https://www.jetbrains.com/help/idea/2026.3/jslint.html) | IDEA-038, IDEA-114 | Compare plugin gate, settings and Problems tab. |
| [JSON](https://www.jetbrains.com/help/idea/2026.3/json.html) | IDEA-119, IDEA-038 | Compare status popup, mapping dialog, schema errors and JSON5 parse. |
| [JavaScript linters](https://www.jetbrains.com/help/idea/2026.3/linters.html) | IDEA-038, IDEA-037 | Compare editor intention, Problems tabs, filter and batch fix. |
| [Linting TypeScript](https://www.jetbrains.com/help/idea/2026.3/linting-typescript.html) | IDEA-038, IDEA-106 | Compare ESLint settings, TS error list, quick fix and save result. |
| [Liquid](https://www.jetbrains.com/help/idea/2026.3/liquid.html) | IDEA-108, IDEA-114 | Compare association dialog, New menu, template expansion and formatting. |
| [Live Edit in Node.js applications](https://www.jetbrains.com/help/idea/2026.3/live-editing-in-node-js-applications.html) | IDEA-106, IDEA-114 | Compare plugin gate, settings toggle, debug status and runtime result. |
| [Live Edit in HTML, CSS, and JavaScript](https://www.jetbrains.com/help/idea/2026.3/live-editing.html) | IDEA-106, IDEA-108, IDEA-114 | Compare setup, editor changes, browser refresh and highlight. |
| [Minifying JavaScript](https://www.jetbrains.com/help/idea/2026.3/minifying-javascript.html) | IDEA-106, IDEA-114 | Compare watcher dialog, project/global scope, save trigger and output. |
| [Next.js](https://www.jetbrains.com/help/idea/2026.3/next.html) | IDEA-107, IDEA-071 | Compare nested wizard selector, template checkbox, generation progress and run config. |
| [Debugging the server- and the client-side code](https://www.jetbrains.com/help/idea/2026.3/node-debug-server-client.html) | IDEA-106, IDEA-074 | Compare Run widget menu, paired config dialog and Debug process tree. |
| [Using interactive Debugger Console](https://www.jetbrains.com/help/idea/2026.3/node-interactive-debugger-console.html) | IDEA-106, IDEA-080 | Compare multiline input, source link, filters and output. |
| [Multiprocess debugging](https://www.jetbrains.com/help/idea/2026.3/node-multiprocess-debugging.html) | IDEA-106, IDEA-075 | Compare process list, frame/variable panes and breakpoint hit. |
| [Node.js via SSH](https://www.jetbrains.com/help/idea/2026.3/node-via-ssh.html) | IDEA-096, IDEA-106 | Compare plugin gate, SSH picker, runtime list and debug attach. |
| [Node.js with Docker Compose](https://www.jetbrains.com/help/idea/2026.3/node-with-docker-compose.html) | IDEA-099, IDEA-106 | Compare server/files/service wizard and execution. |
| [Node.js with Docker](https://www.jetbrains.com/help/idea/2026.3/node-with-docker.html) | IDEA-099, IDEA-106 | Compare server/image picker, project alias and debug run. |
| [Non-JVM technologies](https://www.jetbrains.com/help/idea/2026.3/non-jvm-technologies.html) | IDEA-106, IDEA-108 | Verify linked feature separately. |
| [Prettier](https://www.jetbrains.com/help/idea/2026.3/prettier.html) | IDEA-010, IDEA-106 | Compare settings, widget, format action and resulting style. |
| [Supported Node.js versions](https://www.jetbrains.com/help/idea/2026.3/supported-node-js-versions.html) | IDEA-106 | Compare runtime error only when unsupported version is selected. |

## 신규 요구사항 후보


이 검토는 공식 문서의 동작과 조건만 기록한다. IntelliJ 원본 설치본이나 Rocketbrain 설치본의 버튼·키·마우스 입력을 새로 확인하지 않았고, 소스 구현도 재판정하지 않았다. 원본·설치본 동일 입력 수락은 이번 40개 모두 **0**이다.

Web·Node·HTTP Client의 프로젝트·편집·디버그·설정 경로를 읽고 진입점과 입력·결과 분기를 별도 관찰 단계로 남겼다.

`node scripts/build-idea-official-body-overlay-126.mjs --check`는 고유 주제·요구사항 ID·산출물 재생성을 검사한다. `--verify-live`를 더하면 현재 공식 Markdown 본문의 바이트 수와 SHA-256도 확인한다.
