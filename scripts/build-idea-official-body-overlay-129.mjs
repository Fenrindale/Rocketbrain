import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const readJson = async name => JSON.parse(await readFile(new URL(`../docs/${name}.json`, import.meta.url), 'utf8'));
const canonicalUrl = slug => `https://www.jetbrains.com/help/idea/2026.3/${slug}.html`;
const normalizedUrl = url => url.replace(/\.html\.md$/u, '.html');
const rows = [
  {
    "slug": "nuxt",
    "group": "web-framework",
    "ids": [
      "IDEA-107",
      "IDEA-071"
    ],
    "entry": "Welcome/File > New Project > Nuxt.",
    "interaction": "Select Node runtime and Nuxt CLI, create project, inspect nuxt.config and type checking.",
    "result": "Nuxt project and dependencies are generated.",
    "next": "Compare generator wizard and generated config.",
    "bytes": 5866,
    "sha": "9359037d80ce36e5a104d27184ccbdb43625aea9a8bf1f9c97c69f086494a0da"
  },
  {
    "slug": "react-native",
    "group": "web-framework",
    "ids": [
      "IDEA-107",
      "IDEA-071"
    ],
    "entry": "Welcome/File > New Project > React > React Native or Expo.",
    "interaction": "Choose Node runtime/generator, create/open/clone project and install dependencies.",
    "result": "React Native files and run configuration appear.",
    "next": "Compare nested wizard, Expo branch, existing-project import and Run widget.",
    "bytes": 17903,
    "sha": "9f7039328ccf99ecd68b207cc786988e822681dfac8cd137f3050562274cc10a"
  },
  {
    "slug": "react",
    "group": "web-framework",
    "ids": [
      "IDEA-107",
      "IDEA-071"
    ],
    "entry": "Welcome/File > New Project > React/Vite.",
    "interaction": "Choose generator, Node runtime and TypeScript template; create or open existing React project.",
    "result": "React project/dependencies and npm run configs appear.",
    "next": "Compare wizard, generator list, TS checkbox and generated files.",
    "bytes": 33194,
    "sha": "8ac33edc4326d03f3168e9bdf1a7bc94f074f17219b47e4e06bb8b85ef3f4df2"
  },
  {
    "slug": "refactor-react-applications",
    "group": "react-refactor",
    "ids": [
      "IDEA-107",
      "IDEA-029"
    ],
    "entry": "Open JSX/TSX component and Refactor context menu.",
    "interaction": "Rename component/state, extract component to same/separate file or convert function/class.",
    "result": "References/imports update with transformed component.",
    "next": "Compare extraction dialog, file option, preview and call-site update.",
    "bytes": 7250,
    "sha": "4bb1d6df65ab128887f65ad4bd6ff85e72b6d88f5f6d27c025c37d62bc1b8b50"
  },
  {
    "slug": "run-and-debug-angular-applications",
    "group": "web-debug",
    "ids": [
      "IDEA-106",
      "IDEA-107",
      "IDEA-073"
    ],
    "entry": "package.json start gutter or Run > Edit Configurations > npm/JavaScript Debug.",
    "interaction": "Run dev server, open URL and debug browser with paired configuration.",
    "result": "Run/Debug tool windows show app and browser breakpoints.",
    "next": "Compare gutter run, npm config, URL link and debug launch.",
    "bytes": 18128,
    "sha": "4565d48d4b01bac13eab6d696d60b510602f5e3184c288207b8315770c5d1d0c"
  },
  {
    "slug": "run-and-debug-react-applications",
    "group": "web-debug",
    "ids": [
      "IDEA-106",
      "IDEA-107",
      "IDEA-073"
    ],
    "entry": "package.json start gutter or npm/JavaScript Debug configuration.",
    "interaction": "Run dev server and attach browser debugger from Run/Terminal or configuration.",
    "result": "React app opens and breakpoints hit in source.",
    "next": "Compare run link, config browser field, attach control and frames.",
    "bytes": 16243,
    "sha": "f44cd6b418641df783b1687f5648378b9368c07dcd58aba6cc2d65cdf47bcfa7"
  },
  {
    "slug": "running-and-debugging-node-js",
    "group": "node-debug",
    "ids": [
      "IDEA-106",
      "IDEA-073",
      "IDEA-075"
    ],
    "entry": "Run > Edit Configurations > Node.js.",
    "interaction": "Choose local/remote runtime, script/args, Before launch/logs; run or attach to process.",
    "result": "Node process and logs appear in Run/Debug.",
    "next": "Compare runtime picker, log aliases, attach menu and breakpoint.",
    "bytes": 19711,
    "sha": "eb8f5151ec87be311302c48e43fc61bd5fb704e10b60b7e33167ef2fca467f35"
  },
  {
    "slug": "running-and-debugging-typescript",
    "group": "ts-debug",
    "ids": [
      "IDEA-106",
      "IDEA-073"
    ],
    "entry": "TypeScript editor/Project context > Run or Debug current file; Run widget > Current file.",
    "interaction": "Launch server-side TypeScript with temporary config and inspect source-mapped debugger.",
    "result": "TS file runs/debugs with correct source frame.",
    "next": "Compare three entry points, temporary config and breakpoint source.",
    "bytes": 26421,
    "sha": "e2249d42506058c826d2a3816f90d30ad4dbf57127d67c73e54c1ad3b7c1a6a5"
  },
  {
    "slug": "running-cucumber-js-unit-tests",
    "group": "javascript-test",
    "ids": [
      "IDEA-084",
      "IDEA-085",
      "IDEA-106"
    ],
    "entry": "Open Cucumber.js test file gutter or Run > Edit Configurations > Cucumber.js.",
    "interaction": "Run/debug selected test or suite, rerun failed tests and jump from result to source; create undefined step definition via intention.",
    "result": "Test Runner shows pass/fail tree and source links.",
    "next": "Compare test gutter, configuration fields, results, rerun and navigation.",
    "bytes": 12603,
    "sha": "6d6bf757407edd8c0a622a03d21d5ce72f28d9ab8d9ebee61c2655f2ad1096b0"
  },
  {
    "slug": "running-tests-on-jstestdriver",
    "group": "javascript-test",
    "ids": [
      "IDEA-084",
      "IDEA-085",
      "IDEA-106"
    ],
    "entry": "Open JSTestDriver test file gutter or Run > Edit Configurations > JSTestDriver.",
    "interaction": "Run/debug selected test or suite, rerun failed tests and jump from result to source; start/stop JSTestDriver Server and capture browser.",
    "result": "Test Runner shows pass/fail tree and source links.",
    "next": "Compare test gutter, configuration fields, results, rerun and navigation.",
    "bytes": 11347,
    "sha": "81c2be6e79b9593a6c45d8c23487c08dda766fa679d2bc99eb66bb43f9a51ca6"
  },
  {
    "slug": "running-unit-tests-on-jest",
    "group": "javascript-test",
    "ids": [
      "IDEA-084",
      "IDEA-085",
      "IDEA-106"
    ],
    "entry": "Open Jest test file gutter or Run > Edit Configurations > Jest.",
    "interaction": "Run/debug selected test or suite, rerun failed tests and jump from result to source; select config file and watch mode.",
    "result": "Test Runner shows pass/fail tree and source links.",
    "next": "Compare test gutter, configuration fields, results, rerun and navigation.",
    "bytes": 20296,
    "sha": "74ca730c8855c0b01ce3d4165171f5d6bc3f7080821794df2b6e9aaf2883d333"
  },
  {
    "slug": "running-unit-tests-on-karma",
    "group": "javascript-test",
    "ids": [
      "IDEA-084",
      "IDEA-085",
      "IDEA-106"
    ],
    "entry": "Open Karma test file gutter or Run > Edit Configurations > Karma.",
    "interaction": "Run/debug selected test or suite, rerun failed tests and jump from result to source; generate Karma config and navigate Test Subject.",
    "result": "Test Runner shows pass/fail tree and source links.",
    "next": "Compare test gutter, configuration fields, results, rerun and navigation.",
    "bytes": 17235,
    "sha": "e994890c67f118d2a8c4e0d84f4c6d936f39070f3035dbb9df255c873e99eab1"
  },
  {
    "slug": "running-unit-tests-on-mocha",
    "group": "javascript-test",
    "ids": [
      "IDEA-084",
      "IDEA-085",
      "IDEA-106"
    ],
    "entry": "Open Mocha test file gutter or Run > Edit Configurations > Mocha.",
    "interaction": "Run/debug selected test or suite, rerun failed tests and jump from result to source; debug single test and compare expected/actual.",
    "result": "Test Runner shows pass/fail tree and source links.",
    "next": "Compare test gutter, configuration fields, results, rerun and navigation.",
    "bytes": 16479,
    "sha": "15f5fa3665798f4cd9f3ded87bf850b2138e5961e4e2d110ced48b02f9ee6f9f"
  },
  {
    "slug": "test-react-applications",
    "group": "javascript-test",
    "ids": [
      "IDEA-084",
      "IDEA-085",
      "IDEA-106"
    ],
    "entry": "Open Jest for React test file gutter or Run > Edit Configurations > Jest for React.",
    "interaction": "Run/debug selected test or suite, rerun failed tests and jump from result to source; choose component test and Debug.",
    "result": "Test Runner shows pass/fail tree and source links.",
    "next": "Compare test gutter, configuration fields, results, rerun and navigation.",
    "bytes": 4820,
    "sha": "59e583b0ead5bf12f65181eec156e6844fabb777d360380dd17d50bb1134e8fb"
  },
  {
    "slug": "testing-typescript",
    "group": "javascript-test",
    "ids": [
      "IDEA-084",
      "IDEA-085",
      "IDEA-106"
    ],
    "entry": "Open Node.js Test Runner test file gutter or Run > Edit Configurations > Node.js Test Runner.",
    "interaction": "Run/debug selected test or suite, rerun failed tests and jump from result to source; run TS test and examine/rerun result.",
    "result": "Test Runner shows pass/fail tree and source links.",
    "next": "Compare test gutter, configuration fields, results, rerun and navigation.",
    "bytes": 8712,
    "sha": "bcddd59631e9b2ffeb59846e5cd6986420991841721d038f2bd8a21063c19659"
  },
  {
    "slug": "thymeleaf",
    "group": "spring-template",
    "ids": [
      "IDEA-065",
      "IDEA-015",
      "IDEA-119"
    ],
    "candidate": {
      "id": "IDEA-CAND-129-001",
      "title": "Thymeleaf template and controller bidirectional navigation with preview"
    },
    "entry": "Enable Thymeleaf plugin; add it to Spring/Jakarta project; open template/controller.",
    "interaction": "Complete template expressions, Ctrl+click getter/message/template references, use controller gutter to navigate template and preview.",
    "result": "Template/controller references resolve and browser prototype renders.",
    "next": "Compare plugin gate, Spring add support, Ctrl+click targets, controller gutter and preview.",
    "bytes": 10168,
    "sha": "a589b9f071005529204027378bdc1cd1465f629dc0828a5a9af52b8c8bb745f0"
  },
  {
    "slug": "unit-testing-javascript",
    "group": "javascript-test-overview",
    "ids": [
      "IDEA-084",
      "IDEA-085",
      "IDEA-106"
    ],
    "candidate": {
      "id": "IDEA-CAND-129-002",
      "title": "JavaScript framework test run, debug, coverage and result navigation"
    },
    "entry": "Open JS test with framework plugin and gutter Run/Debug.",
    "interaction": "Select Mocha/Karma/Jest/Vitest config, run with coverage or debug and navigate results.",
    "result": "Test Runner displays framework result and coverage if chosen.",
    "next": "Compare gutter, framework picker, Test Runner and source navigation.",
    "bytes": 5433,
    "sha": "2a7c5a07310072fa94f56a5b1dc358c1516149818ce52cd100ced5dbbab6f8b3"
  },
  {
    "slug": "unit-testing-node-js",
    "group": "node-test-overview",
    "ids": [
      "IDEA-084",
      "IDEA-085",
      "IDEA-106"
    ],
    "entry": "Open Node built-in test or Mocha file.",
    "interaction": "Run selected test, configure runner, rerun failed and Go to Test Subject.",
    "result": "Node test tree and source links appear.",
    "next": "Compare built-in/Mocha branches and result navigation.",
    "bytes": 22351,
    "sha": "e399be4559146a477f78f8097da80bdf87fc00481c147c645a1875e115360553"
  },
  {
    "slug": "validating-web-content-files",
    "group": "xml-validation",
    "ids": [
      "IDEA-038",
      "IDEA-108"
    ],
    "entry": "Settings > Schemas and DTDs > Default XML Schemas; open XML/HTML file.",
    "interaction": "Choose HTML language level/XSD version and run full validation.",
    "result": "Editor or Problems reports schema errors.",
    "next": "Compare settings and validation action/results.",
    "bytes": 5052,
    "sha": "7f0bdbc2cd38e55e704bf7e0446a4c799362330dcc543e137f4ce29bcb9e7165"
  },
  {
    "slug": "viewing-actual-html-dom",
    "group": "web-debug-dom",
    "ids": [
      "IDEA-106",
      "IDEA-108"
    ],
    "entry": "Start JavaScript Debug browser session; inspect actual HTML DOM.",
    "interaction": "Choose page element and view source/DOM tree in debugger.",
    "result": "Live DOM structure appears alongside project source.",
    "next": "Compare debug tool-window DOM tab, selection and source link.",
    "bytes": 4637,
    "sha": "3dcb64bb035569b2109984f8f9955ef7cfbfd0ba9db3d9bbb5ceae64105d365c"
  },
  {
    "slug": "viewing-javascript-reference",
    "group": "js-doc",
    "ids": [
      "IDEA-008",
      "IDEA-106"
    ],
    "entry": "Caret on JavaScript symbol; View > Quick Documentation or External Documentation.",
    "interaction": "Open popup/tool window or MDN/third-party/npm documentation.",
    "result": "Symbol/package docs appear in chosen surface.",
    "next": "Compare popup, pinned Documentation window and external browser.",
    "bytes": 7183,
    "sha": "113713f926f8146bb05a451a19f1805e57435c2b3ca697846216d34b043d0054"
  },
  {
    "slug": "vite",
    "group": "web-framework",
    "ids": [
      "IDEA-107",
      "IDEA-071"
    ],
    "entry": "Welcome/File > New Project > Vite.",
    "interaction": "Choose Node, create-vite, framework/TypeScript template; create/open project.",
    "result": "Vite files, dependencies and npm dev config appear.",
    "next": "Compare wizard, template list, install progress and run config.",
    "bytes": 28455,
    "sha": "74c0f2a1d37a2c1700337c4cdd0ded437225973d942b8cfd90321f01e2aaa7b2"
  },
  {
    "slug": "vitest",
    "group": "javascript-test",
    "ids": [
      "IDEA-084",
      "IDEA-085",
      "IDEA-106"
    ],
    "entry": "Open Vitest test file gutter or Run > Edit Configurations > Vitest.",
    "interaction": "Run/debug selected test or suite, rerun failed tests and jump from result to source; snapshot and coverage/watch controls.",
    "result": "Test Runner shows pass/fail tree and source links.",
    "next": "Compare test gutter, configuration fields, results, rerun and navigation.",
    "bytes": 15857,
    "sha": "611c6b32e70c8d4ed984bc50dc48292903140c1b98c91d9d73f8ccf1230c9ac0"
  },
  {
    "slug": "vue-js",
    "group": "web-framework",
    "ids": [
      "IDEA-107",
      "IDEA-071"
    ],
    "entry": "Welcome/File > New Project > Vue.js.",
    "interaction": "Choose Node/runtime/project setup or open/clone existing Vue app.",
    "result": "Vue project and dependencies load.",
    "next": "Compare entitlement/plugin gate, wizard, setup checkbox and import.",
    "bytes": 51998,
    "sha": "3b4d0137046fd6b07f500c83309cac7dd9a77d88e382112b855d4eaffac01f47"
  },
  {
    "slug": "web-application-web-module-structure",
    "group": "jakarta-web",
    "ids": [
      "IDEA-068",
      "IDEA-071"
    ],
    "entry": "Enable Web support for module and inspect Project tree.",
    "interaction": "Add Java classes, static content, application elements and descriptor references.",
    "result": "web/WEB-INF/web.xml/src structure supports deployable web module.",
    "next": "Compare generated tree and linked New element actions.",
    "bytes": 1525,
    "sha": "35f25b31d1b64ae3d0b67f5fb1e4aac9f16a8252bfb13ef69aa24d99603de32f"
  },
  {
    "slug": "web-development",
    "group": "web-index",
    "ids": [
      "IDEA-107",
      "IDEA-108"
    ],
    "entry": "Open Web development help index.",
    "interaction": "Choose Essentials or Other linked workflows.",
    "result": "Index itself supplies navigation only.",
    "next": "Use concrete linked pages for UI verification.",
    "bytes": 1686,
    "sha": "61002b9ea35fe0b822152881c7ccfdc9a9dca84f4f078940b941859b70a5d894"
  },
  {
    "slug": "web-facet-page",
    "group": "jakarta-facet",
    "ids": [
      "IDEA-068",
      "IDEA-071"
    ],
    "entry": "File > Project Structure > Modules > Web facet.",
    "interaction": "Set web resource directory, descriptor and source roots for artifact.",
    "result": "Deployment artifact receives configured web content.",
    "next": "Compare facet fields and artifact tree.",
    "bytes": 3311,
    "sha": "3b7da796d8f801a9a556b55942f7d2ede23abf149f890db2c9e9456961e34423"
  },
  {
    "slug": "web-services-client-facet",
    "group": "jakarta-facet",
    "ids": [
      "IDEA-068"
    ],
    "entry": "File > Project Structure > Modules/Facets > Web Services Client.",
    "interaction": "Select WS engine archive/libraries.",
    "result": "Client module gains selected web-service engine.",
    "next": "Compare facet page, archive picker and module library result.",
    "bytes": 802,
    "sha": "2f5b1b0fc7d8526e71832a387bc8bc52bb29372b7dde94a19850ae30b8d17785"
  },
  {
    "slug": "web-services-facet-page",
    "group": "jakarta-facet",
    "ids": [
      "IDEA-068"
    ],
    "entry": "File > Project Structure > Modules/Facets > Web Services.",
    "interaction": "Select WS engine archive/libraries.",
    "result": "Server module gains selected web-service engine.",
    "next": "Compare facet page, archive picker and module library result.",
    "bytes": 732,
    "sha": "c39ff741c2300e5415552d8dc66264c765eb4dc3d4a59602e8715e7ea1851ae8"
  },
  {
    "slug": "webassembly-project",
    "group": "go-wasm",
    "ids": [
      "IDEA-071",
      "IDEA-114"
    ],
    "entry": "File > New > Project > Go; Run > Edit Configurations > Go Build.",
    "interaction": "Configure Go SDK and WASM target environment/run kind.",
    "result": "Go build produces .wasm output.",
    "next": "Compare wizard, env fields and generated module.",
    "bytes": 2579,
    "sha": "bfb26260f869f2e1fcb15847d9c97be33036c74263f11ee9a308906bac9735bc"
  },
  {
    "slug": "wiremock",
    "group": "spring-test-tool",
    "ids": [
      "IDEA-084",
      "IDEA-102",
      "IDEA-114"
    ],
    "candidate": {
      "id": "IDEA-CAND-129-003",
      "title": "WireMock stubs from endpoints/OpenAPI and embedded server"
    },
    "entry": "Install WireMock plugin; Project > New stub or Endpoints/OpenAPI > Create WireMock Stub.",
    "interaction": "Run WireMock server via configuration, inspect Services and send HTTP request.",
    "result": "Stub responds to matching request.",
    "next": "Compare New/Endpoints/OpenAPI entries, config, Services node and response.",
    "bytes": 7333,
    "sha": "460601e61dbbf799003ab77fda7cb94e4c9fe2727af1dc2248d1b0d8c02172f8"
  },
  {
    "slug": "working-with-xml",
    "group": "xml-editor",
    "ids": [
      "IDEA-119",
      "IDEA-037"
    ],
    "entry": "Open XML file with unresolved namespace.",
    "interaction": "Use quick fix Create namespace declaration or configure XML color scheme.",
    "result": "Namespace declaration is inserted and error resolves.",
    "next": "Compare popup choices, inserted xmlns and editor highlight.",
    "bytes": 3924,
    "sha": "391cd701cf02cb4dc04deb8f3fda5426473fa3be02b00d8b9203cb073280e17e"
  },
  {
    "slug": "xml-java-binding-reference",
    "group": "jaxb-index",
    "ids": [
      "IDEA-068"
    ],
    "entry": "Open XML-Java Binding Reference index.",
    "interaction": "Follow concept/procedure links.",
    "result": "No distinct UI operation is described on index.",
    "next": "Use concrete JAXB page for comparison.",
    "bytes": 1306,
    "sha": "229d60cdca2981d9121c96e4cc353c33f4e1b3a7829987f2717eac3012117b83"
  },
  {
    "slug": "xml-java-binding",
    "group": "jaxb-setup",
    "ids": [
      "IDEA-068",
      "IDEA-114"
    ],
    "entry": "Install JAX-WS plugin; Settings > Tools > Web Services.",
    "interaction": "Set XMLBeans installation path and web-services engine.",
    "result": "IDE can generate Java/XML schema bindings under supported project.",
    "next": "Compare plugin gate, tools settings and generated binding action.",
    "bytes": 1289,
    "sha": "91a8900029737d61ec0996ef5a9bf6bfa86c608bd4974c12f6e5eebab2747f92"
  },
  {
    "slug": "xml-refactorings",
    "group": "xml-refactor",
    "ids": [
      "IDEA-024",
      "IDEA-033"
    ],
    "entry": "Caret on XML symbol > Refactor.",
    "interaction": "Choose project/module/directory/file scope and optional same-DOCTYPE limit.",
    "result": "XML references/definitions change in selected scope.",
    "next": "Compare refactor dialog, scope branches, preview and result.",
    "bytes": 5125,
    "sha": "b3490d5eabb3fa82187d506193f83f3e44bb2363bd8363948e8f1735d89d3e1e"
  },
  {
    "slug": "xpath-and-xslt-support",
    "group": "xpath-plugin",
    "ids": [
      "IDEA-119",
      "IDEA-114"
    ],
    "entry": "Enable XPathView + XSLT plugin in Settings > Plugins.",
    "interaction": "Open XML/XSLT editor and linked expression actions.",
    "result": "XPath completion/evaluation and XSLT actions become available.",
    "next": "Compare entitlement/plugin gate and editor menu.",
    "bytes": 2857,
    "sha": "a5b84aa6b5b7d7337728ee9a9e3d773814e5fd51c5d9f0263083c0b839d92e70"
  },
  {
    "slug": "xpath-expression-evaluation",
    "group": "xpath-evaluate",
    "ids": [
      "IDEA-119",
      "IDEA-021"
    ],
    "entry": "With XPathView plugin, open Evaluate XPath Expression on XML file.",
    "interaction": "Switch Simple/Advanced mode, enter expression, choose Usage View/new tab.",
    "result": "Matching XML nodes appear in popup or Find Usages.",
    "next": "Compare mode toggle, history/completion and result placement.",
    "bytes": 4245,
    "sha": "980723a65fd1a5aacb3fc3f6a2ca74fb4b646fa9d5d6fe23cfa18b9f773079a1"
  },
  {
    "slug": "xpath-expression-generation",
    "group": "xpath-generate",
    "ids": [
      "IDEA-119"
    ],
    "entry": "Caret on XML node > View > Unique Path or editor Show Unique XPath.",
    "interaction": "Generate/copy unique path using id/name attribute or sibling index.",
    "result": "Popup contains XPath selecting selected node.",
    "next": "Compare menu enablement, path popup and clipboard value.",
    "bytes": 1999,
    "sha": "2868410a762bfc6f4bdf6614c16b8953f9a01609db2641179b111084ef15ce80"
  },
  {
    "slug": "xpath-plugin-settings",
    "group": "xpath-settings",
    "ids": [
      "IDEA-119",
      "IDEA-114"
    ],
    "entry": "Enable XPathView + XSLT plugin; Settings > XPath Viewer.",
    "interaction": "Set first-hit scrolling, cursor context, match highlight extent, error stripe markers and colors.",
    "result": "XPath matches render and navigate according to settings.",
    "next": "Compare five controls and editor highlight after evaluation.",
    "bytes": 2457,
    "sha": "e0e4f0db270707f43bab410f95182876c9ffbc770d57dd56406cb506dfe44ae4"
  },
  {
    "slug": "xpath-search",
    "group": "xpath-search",
    "ids": [
      "IDEA-021",
      "IDEA-119"
    ],
    "entry": "Edit > Find > Find by XPath.",
    "interaction": "Enter XPath 3.0 expression and choose project/directory/custom scope with recursion.",
    "result": "Matches appear in Find tool window.",
    "next": "Compare search dialog, scope picker, syntax feedback and results.",
    "bytes": 2058,
    "sha": "6fbaec17fd68cce1f0f379343d66d2c38c03ebc75fc2f64c3e3f05be394dcb33"
  }
];

const args = new Set(process.argv.slice(2));
if ([...args].some(arg => !['--write', '--check', '--verify-live'].includes(arg)) || (args.has('--write') && args.has('--check'))) {
  throw new Error('Use --write or --check, optionally with --verify-live.');
}
const census = await readJson('idea-official-topic-census-20261205');
const requirements = await readJson('reference-requirements-20261201');
const previousFiles = [
  'idea-ui-reference-body-review-20261202',
  'idea-import-official-body-review-104',
  'idea-official-body-review-addendum-20261205',
  'idea-official-body-review-addendum-105',
  'idea-official-body-review-addendum-106',
  'idea-official-body-review-addendum-107',
  'idea-official-body-review-addendum-108',
  'idea-official-body-review-addendum-109',
  'idea-official-body-review-addendum-110',
  'idea-official-body-review-addendum-111',
  'idea-official-body-review-addendum-112',
  'idea-official-body-review-addendum-113',
  'idea-official-body-review-addendum-114',
  'idea-official-body-review-addendum-115',
  'idea-official-body-review-addendum-116',
  'idea-official-body-review-addendum-117',
  'idea-official-body-review-addendum-118',
  'idea-official-body-review-addendum-119',
  'idea-official-body-review-addendum-120',
  'idea-official-body-review-addendum-121',
  'idea-official-body-review-addendum-122',
  'idea-official-body-review-addendum-123',
  'idea-official-body-review-addendum-124',
  'idea-official-body-review-addendum-125',
  'idea-official-body-review-addendum-126',
  'idea-official-body-review-addendum-127',
  'idea-official-body-review-addendum-128'
];
const priorUrls = new Set();
for (const file of previousFiles) {
  const previous = await readJson(file);
  for (const row of previous.entries ?? previous.topics ?? []) priorUrls.add(normalizedUrl(row.officialUrl));
}
if (priorUrls.size !== 1185) throw new Error(`Expected 1185 prior unique reviewed topics, found ${priorUrls.size}.`);
const bySlug = new Map(census.topics.map(topic => [topic.slug.replace(/\.html$/u, ''), topic]));
const validIds = new Set(requirements.rows.map(row => row.id));
if (rows.length !== 40 || new Set(rows.map(row => row.slug)).size !== rows.length) throw new Error('The batch must contain 40 unique topics.');
const candidateIds = rows.flatMap(row => row.candidate ? [row.candidate.id] : []);
if (new Set(candidateIds).size !== candidateIds.length || candidateIds.some(id => !/^(?:IDEA|DG)-CAND-129-\d{3}$/u.test(id))) {
  throw new Error('Invalid or duplicate new requirement candidate ID.');
}
const entries = rows.map(row => {
  const topic = bySlug.get(row.slug);
  if (!topic || normalizedUrl(topic.url) !== canonicalUrl(row.slug) || priorUrls.has(topic.url)) {
    throw new Error(`Topic missing from census or already reviewed: ${row.slug}`);
  }
  if (!row.ids.length || row.ids.some(id => !validIds.has(id))) throw new Error(`Unknown requirement ID for ${row.slug}`);
  if (!/^[a-f0-9]{64}$/u.test(row.sha) || !Number.isSafeInteger(row.bytes) || row.bytes <= 0) throw new Error(`Invalid body digest for ${row.slug}`);
  return {
    slug: `${row.slug}.html`, officialTitle: topic.officialTitle, officialUrl: topic.url,
    markdownBodySha256: row.sha, markdownBodyBytes: row.bytes,
    relatedRequirementIds: row.ids, newRequirementCandidate: row.candidate ?? null, workGroup: row.group,
    documented: { entry: row.entry, interaction: row.interaction, result: row.result },
    nextSameInputCheck: row.next,
    originalInstalledUiObserved: false, rocketbrainSourceInspected: false,
    rocketbrainInstalledUiObserved: false, sameInputParityVerified: false
  };
});
if (args.has('--verify-live')) {
  for (let index = 0; index <entries.length; index += 4) {
    await Promise.all(entries.slice(index, index + 4).map(async entry => {
      const response = await fetch(`${entry.officialUrl}.md`);
      if (!response.ok) throw new Error(`HTTP ${response.status}: ${entry.officialUrl}.md`);
      const bytes = Buffer.from(await response.arrayBuffer());
      const hash = createHash('sha256').update(bytes).digest('hex');
      if (bytes.length !== entry.markdownBodyBytes || hash !== entry.markdownBodySha256) throw new Error(`Body changed: ${entry.slug}`);
    }));
  }
}
const counts = {
  previousUniqueBodyReviewed: priorUrls.size,
  newUniqueBodyReviewed: entries.length,
  currentUniqueBodyReviewed: priorUrls.size + entries.length,
  officialTopics: census.counts.sitemapTopics,
  topicsWithoutRecordedBodyReview: census.counts.sitemapTopics - priorUrls.size - entries.length,
  originalInstalledUiObserved: 0,
  rocketbrainInstalledUiObserved: 0,
  newRequirementCandidates: candidateIds.length
};
const document = {
  schemaVersion: 1, asOf: '2026-12-05', product: 'IntelliJ IDEA', referenceVersion: '2026.3',
  sourceCensus: 'docs/idea-official-topic-census-20261205.json',
  priorReviews: previousFiles.map(file => `docs/${file}.json`),
  method: 'Read the official 2026.3 Markdown body for user-visible entry, procedure, result and conditions. Exact UTF-8 body byte counts and SHA-256 digests are recorded; summaries paraphrase the source.',
  evidenceBoundary: {
    officialDocumentationBodyReviewed: true, originalInstalledUiObservedThisPass: false,
    rocketbrainSourceInspectedThisPass: false, rocketbrainInstalledUiObservedThisPass: false,
    sameInputParityVerified: false
  }, counts, newRequirementCandidates: entries.filter(entry => entry.newRequirementCandidate).map(entry => ({
    ...entry.newRequirementCandidate, sourceTopic: entry.officialUrl,
    relatedRequirementIds: entry.relatedRequirementIds
  })), entries
};
const markdown = [
  '# IntelliJ 공식 본문 검토 0.129', '',
  `2026-12-05. [공식 주제 원장](idea-official-topic-census-20261205.md)의 ${counts.officialTopics}개 중 기존 고유 본문 ${counts.previousUniqueBodyReviewed}개와 겹치지 않는 **${counts.newUniqueBodyReviewed}개**를 검토했다. [항목별 기록](idea-official-body-review-addendum-129.json)은 공식 Markdown 본문 크기·SHA-256, 연결 요구사항과 화면 입력 단계를 보관한다. 누적 고유 검토는 **${counts.currentUniqueBodyReviewed}/${counts.officialTopics}**, 아직 검토 기록이 없는 주제는 **${counts.topicsWithoutRecordedBodyReview}개**다. 기존 요구사항 밖의 후보는 **${counts.newRequirementCandidates}개**다.`, '',
  '| 공식 주제 | 연결 요구사항 | 다음에 대조할 입력 |', '| --- | --- | --- |',
  ...entries.map(entry => `| [${entry.officialTitle}](${entry.officialUrl}) | ${entry.relatedRequirementIds.join(', ')}${entry.newRequirementCandidate ? `; ${entry.newRequirementCandidate.id}` : ''} | ${entry.nextSameInputCheck} |`), '',
  '## 신규 요구사항 후보', '',
  ...document.newRequirementCandidates.map(candidate => `- ${candidate.id}: ${candidate.title} ([공식 문서](${candidate.sourceTopic}))`), '',
  '이 검토는 공식 문서의 동작과 조건만 기록한다. IntelliJ 원본 설치본이나 Rocketbrain 설치본의 버튼·키·마우스 입력을 새로 확인하지 않았고, 소스 구현도 재판정하지 않았다. 원본·설치본 동일 입력 수락은 이번 40개 모두 **0**이다.', '',
  'Spring Thymeleaf·WireMock·웹 테스트·XML/XPath의 문서상 화면 경로를 읽고 진입점과 입력·결과 분기를 별도 관찰 단계로 남겼다.', '',
  '`node scripts/build-idea-official-body-overlay-129.mjs --check`는 고유 주제·요구사항 ID·산출물 재생성을 검사한다. `--verify-live`를 더하면 현재 공식 Markdown 본문의 바이트 수와 SHA-256도 확인한다.', ''
].join('\n');
const jsonText = JSON.stringify(document, null, 2) + '\n';
const outputs = [
  [new URL('../docs/idea-official-body-review-addendum-129.json', import.meta.url), jsonText],
  [new URL('../docs/idea-official-body-review-overlay-129.md', import.meta.url), markdown]
];
for (const [file, expected] of outputs) {
  if (args.has('--write')) await writeFile(file, expected);
  else if ((await readFile(file, 'utf8')) !== expected) throw new Error(`Generated output differs: ${file.pathname}`);
}
console.log(JSON.stringify({ counts, verifiedLive: args.has('--verify-live'), checked: !args.has('--write') }));
