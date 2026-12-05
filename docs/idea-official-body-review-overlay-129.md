# IntelliJ 공식 본문 검토 0.129

2026-12-05. [공식 주제 원장](idea-official-topic-census-20261205.md)의 1275개 중 기존 고유 본문 1185개와 겹치지 않는 **40개**를 검토했다. [항목별 기록](idea-official-body-review-addendum-129.json)은 공식 Markdown 본문 크기·SHA-256, 연결 요구사항과 화면 입력 단계를 보관한다. 누적 고유 검토는 **1225/1275**, 아직 검토 기록이 없는 주제는 **50개**다. 기존 요구사항 밖의 후보는 **3개**다.

| 공식 주제 | 연결 요구사항 | 다음에 대조할 입력 |
| --- | --- | --- |
| [Nuxt](https://www.jetbrains.com/help/idea/2026.3/nuxt.html) | IDEA-107, IDEA-071 | Compare generator wizard and generated config. |
| [React Native](https://www.jetbrains.com/help/idea/2026.3/react-native.html) | IDEA-107, IDEA-071 | Compare nested wizard, Expo branch, existing-project import and Run widget. |
| [React](https://www.jetbrains.com/help/idea/2026.3/react.html) | IDEA-107, IDEA-071 | Compare wizard, generator list, TS checkbox and generated files. |
| [Refactor React applications](https://www.jetbrains.com/help/idea/2026.3/refactor-react-applications.html) | IDEA-107, IDEA-029 | Compare extraction dialog, file option, preview and call-site update. |
| [Run and debug Angular applications](https://www.jetbrains.com/help/idea/2026.3/run-and-debug-angular-applications.html) | IDEA-106, IDEA-107, IDEA-073 | Compare gutter run, npm config, URL link and debug launch. |
| [Run and debug React applications](https://www.jetbrains.com/help/idea/2026.3/run-and-debug-react-applications.html) | IDEA-106, IDEA-107, IDEA-073 | Compare run link, config browser field, attach control and frames. |
| [Running and debugging Node.js](https://www.jetbrains.com/help/idea/2026.3/running-and-debugging-node-js.html) | IDEA-106, IDEA-073, IDEA-075 | Compare runtime picker, log aliases, attach menu and breakpoint. |
| [Running and debugging TypeScript](https://www.jetbrains.com/help/idea/2026.3/running-and-debugging-typescript.html) | IDEA-106, IDEA-073 | Compare three entry points, temporary config and breakpoint source. |
| [Cucumber.js](https://www.jetbrains.com/help/idea/2026.3/running-cucumber-js-unit-tests.html) | IDEA-084, IDEA-085, IDEA-106 | Compare test gutter, configuration fields, results, rerun and navigation. |
| [JSTestDriver](https://www.jetbrains.com/help/idea/2026.3/running-tests-on-jstestdriver.html) | IDEA-084, IDEA-085, IDEA-106 | Compare test gutter, configuration fields, results, rerun and navigation. |
| [Jest](https://www.jetbrains.com/help/idea/2026.3/running-unit-tests-on-jest.html) | IDEA-084, IDEA-085, IDEA-106 | Compare test gutter, configuration fields, results, rerun and navigation. |
| [Karma](https://www.jetbrains.com/help/idea/2026.3/running-unit-tests-on-karma.html) | IDEA-084, IDEA-085, IDEA-106 | Compare test gutter, configuration fields, results, rerun and navigation. |
| [Mocha](https://www.jetbrains.com/help/idea/2026.3/running-unit-tests-on-mocha.html) | IDEA-084, IDEA-085, IDEA-106 | Compare test gutter, configuration fields, results, rerun and navigation. |
| [Test React applications](https://www.jetbrains.com/help/idea/2026.3/test-react-applications.html) | IDEA-084, IDEA-085, IDEA-106 | Compare test gutter, configuration fields, results, rerun and navigation. |
| [Testing TypeScript](https://www.jetbrains.com/help/idea/2026.3/testing-typescript.html) | IDEA-084, IDEA-085, IDEA-106 | Compare test gutter, configuration fields, results, rerun and navigation. |
| [Thymeleaf](https://www.jetbrains.com/help/idea/2026.3/thymeleaf.html) | IDEA-065, IDEA-015, IDEA-119; IDEA-CAND-129-001 | Compare plugin gate, Spring add support, Ctrl+click targets, controller gutter and preview. |
| [Testing JavaScript](https://www.jetbrains.com/help/idea/2026.3/unit-testing-javascript.html) | IDEA-084, IDEA-085, IDEA-106; IDEA-CAND-129-002 | Compare gutter, framework picker, Test Runner and source navigation. |
| [Testing Node.js](https://www.jetbrains.com/help/idea/2026.3/unit-testing-node-js.html) | IDEA-084, IDEA-085, IDEA-106 | Compare built-in/Mocha branches and result navigation. |
| [Validating web content files](https://www.jetbrains.com/help/idea/2026.3/validating-web-content-files.html) | IDEA-038, IDEA-108 | Compare settings and validation action/results. |
| [View actual HTML DOM](https://www.jetbrains.com/help/idea/2026.3/viewing-actual-html-dom.html) | IDEA-106, IDEA-108 | Compare debug tool-window DOM tab, selection and source link. |
| [JavaScript documentation look-up](https://www.jetbrains.com/help/idea/2026.3/viewing-javascript-reference.html) | IDEA-008, IDEA-106 | Compare popup, pinned Documentation window and external browser. |
| [Vite](https://www.jetbrains.com/help/idea/2026.3/vite.html) | IDEA-107, IDEA-071 | Compare wizard, template list, install progress and run config. |
| [Vitest](https://www.jetbrains.com/help/idea/2026.3/vitest.html) | IDEA-084, IDEA-085, IDEA-106 | Compare test gutter, configuration fields, results, rerun and navigation. |
| [Vue.js](https://www.jetbrains.com/help/idea/2026.3/vue-js.html) | IDEA-107, IDEA-071 | Compare entitlement/plugin gate, wizard, setup checkbox and import. |
| [Populate Web modules](https://www.jetbrains.com/help/idea/2026.3/web-application-web-module-structure.html) | IDEA-068, IDEA-071 | Compare generated tree and linked New element actions. |
| [Web development](https://www.jetbrains.com/help/idea/2026.3/web-development.html) | IDEA-107, IDEA-108 | Use concrete linked pages for UI verification. |
| [Web facet page](https://www.jetbrains.com/help/idea/2026.3/web-facet-page.html) | IDEA-068, IDEA-071 | Compare facet fields and artifact tree. |
| [Web services client facet page](https://www.jetbrains.com/help/idea/2026.3/web-services-client-facet.html) | IDEA-068 | Compare facet page, archive picker and module library result. |
| [Web services facet page](https://www.jetbrains.com/help/idea/2026.3/web-services-facet-page.html) | IDEA-068 | Compare facet page, archive picker and module library result. |
| [WebAssembly (Wasm)](https://www.jetbrains.com/help/idea/2026.3/webassembly-project.html) | IDEA-071, IDEA-114 | Compare wizard, env fields and generated module. |
| [WireMock](https://www.jetbrains.com/help/idea/2026.3/wiremock.html) | IDEA-084, IDEA-102, IDEA-114; IDEA-CAND-129-003 | Compare New/Endpoints/OpenAPI entries, config, Services node and response. |
| [XML](https://www.jetbrains.com/help/idea/2026.3/working-with-xml.html) | IDEA-119, IDEA-037 | Compare popup choices, inserted xmlns and editor highlight. |
| [XML-Java Binding Reference](https://www.jetbrains.com/help/idea/2026.3/xml-java-binding-reference.html) | IDEA-068 | Use concrete JAXB page for comparison. |
| [XML-Java Binding](https://www.jetbrains.com/help/idea/2026.3/xml-java-binding.html) | IDEA-068, IDEA-114 | Compare plugin gate, tools settings and generated binding action. |
| [XML refactorings](https://www.jetbrains.com/help/idea/2026.3/xml-refactorings.html) | IDEA-024, IDEA-033 | Compare refactor dialog, scope branches, preview and result. |
| [XPath and XSLT support](https://www.jetbrains.com/help/idea/2026.3/xpath-and-xslt-support.html) | IDEA-119, IDEA-114 | Compare entitlement/plugin gate and editor menu. |
| [XPath expression evaluation](https://www.jetbrains.com/help/idea/2026.3/xpath-expression-evaluation.html) | IDEA-119, IDEA-021 | Compare mode toggle, history/completion and result placement. |
| [XPath expression generation](https://www.jetbrains.com/help/idea/2026.3/xpath-expression-generation.html) | IDEA-119 | Compare menu enablement, path popup and clipboard value. |
| [XPathView + XSLT plugin settings](https://www.jetbrains.com/help/idea/2026.3/xpath-plugin-settings.html) | IDEA-119, IDEA-114 | Compare five controls and editor highlight after evaluation. |
| [XPath search](https://www.jetbrains.com/help/idea/2026.3/xpath-search.html) | IDEA-021, IDEA-119 | Compare search dialog, scope picker, syntax feedback and results. |

## 신규 요구사항 후보

- IDEA-CAND-129-001: Thymeleaf template and controller bidirectional navigation with preview ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/thymeleaf.html))
- IDEA-CAND-129-002: JavaScript framework test run, debug, coverage and result navigation ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/unit-testing-javascript.html))
- IDEA-CAND-129-003: WireMock stubs from endpoints/OpenAPI and embedded server ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/wiremock.html))

이 검토는 공식 문서의 동작과 조건만 기록한다. IntelliJ 원본 설치본이나 Rocketbrain 설치본의 버튼·키·마우스 입력을 새로 확인하지 않았고, 소스 구현도 재판정하지 않았다. 원본·설치본 동일 입력 수락은 이번 40개 모두 **0**이다.

Spring Thymeleaf·WireMock·웹 테스트·XML/XPath의 문서상 화면 경로를 읽고 진입점과 입력·결과 분기를 별도 관찰 단계로 남겼다.

`node scripts/build-idea-official-body-overlay-129.mjs --check`는 고유 주제·요구사항 ID·산출물 재생성을 검사한다. `--verify-live`를 더하면 현재 공식 Markdown 본문의 바이트 수와 SHA-256도 확인한다.
