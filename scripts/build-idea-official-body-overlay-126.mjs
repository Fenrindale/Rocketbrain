import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const readJson = async name => JSON.parse(await readFile(new URL(`../docs/${name}.json`, import.meta.url), 'utf8'));
const canonicalUrl = slug => `https://www.jetbrains.com/help/idea/2026.3/${slug}.html`;
const normalizedUrl = url => url.replace(/\.html\.md$/u, '.html');
const rows = [
  {
    "slug": "angular",
    "group": "web-framework",
    "ids": [
      "IDEA-107",
      "IDEA-071"
    ],
    "entry": "File > New > Project > Angular or Welcome/File > Open/Version Control.",
    "interaction": "Choose Node runtime, Angular CLI, options and standalone component flag; create or open existing project.",
    "result": "Angular project loads with dependencies and framework assistance.",
    "next": "Compare wizard fields, existing-project import, dependency install and generated files.",
    "bytes": 49097,
    "sha": "56739d86a8af63fc36b77a07130f422711b57d9c394967e76582510b0282444b"
  },
  {
    "slug": "angularjs",
    "group": "web-framework-optional",
    "ids": [
      "IDEA-107",
      "IDEA-114"
    ],
    "entry": "Install AngularJS plugin; open/create Empty Project with AngularJS sources.",
    "interaction": "Attach AngularJS library or use Bower/npm, then open or clone existing source.",
    "result": "AngularJS symbols and dependencies become available.",
    "next": "Compare plugin gate, library dialog, project security and checkout flow.",
    "bytes": 9515,
    "sha": "e2a2a61f76bd18f0131908f84d7cf829001b6f89f1a93231b20d3a2778c547c2"
  },
  {
    "slug": "capturing-unused-javascript-code",
    "group": "js-coverage",
    "ids": [
      "IDEA-086",
      "IDEA-106"
    ],
    "entry": "Run > Edit Configurations > JavaScript Debug and Run with Coverage.",
    "interaction": "Load target page, stop run and inspect covered/uncovered JavaScript lines.",
    "result": "Coverage marks executed and potentially unused code.",
    "next": "Compare configuration, coverage button, browser run and editor highlights.",
    "bytes": 3753,
    "sha": "42d88d26ce2460f64505006775d2bd6d84ad094d76ffda093ab04e1863d116de"
  },
  {
    "slug": "chrome-connect-plugin",
    "group": "agent-browser",
    "ids": [
      "IDEA-116",
      "IDEA-114"
    ],
    "entry": "Enable Chrome DevTools Connect and IDE Browser plugins; start agent session.",
    "interaction": "Allow agent browser access, run Lighthouse audit, inspect browser control and disable in Plugins if desired.",
    "result": "Agent can inspect browser data and return page/audit results.",
    "next": "Compare plugin setup, browser permission, agent tool invocation and audit panel.",
    "bytes": 9635,
    "sha": "1402b1099aaced2729d1bdab8a20a1b7b448808c2c9058593b3e1030e7418bf0"
  },
  {
    "slug": "closure-linter",
    "group": "js-linter-optional",
    "ids": [
      "IDEA-038",
      "IDEA-114"
    ],
    "entry": "Install Closure Linter; Settings > Languages & Frameworks > JavaScript > Code Quality Tools > Closure Linter.",
    "interaction": "Set executable/config and inspect editor errors or Problems > Project Errors.",
    "result": "Linter diagnostics and quick fixes appear.",
    "next": "Compare settings fields, inspection widget and Problems actions.",
    "bytes": 3736,
    "sha": "e4afc0ea2469f5988ea98dbfa1ece00a351ab00fca345341211a74ae02fff8c5"
  },
  {
    "slug": "compressing-css",
    "group": "css-watcher",
    "ids": [
      "IDEA-108",
      "IDEA-114"
    ],
    "entry": "Install File Watchers and csso-cli; Settings > Tools > File Watchers > Add CSSO.",
    "interaction": "Configure executable, arguments, output and project/global scope.",
    "result": "CSS minified output is generated when source changes.",
    "next": "Compare watcher template/level, save trigger and output file.",
    "bytes": 7671,
    "sha": "fc74d56e5251279cf8ef545836a08a8cecc2e31474957f0b2d3342be1dbf72dd"
  },
  {
    "slug": "configuring-javascript-libraries",
    "group": "js-libraries",
    "ids": [
      "IDEA-106",
      "IDEA-107"
    ],
    "entry": "Settings > Languages & Frameworks > JavaScript > Libraries.",
    "interaction": "Download TypeScript definitions, enable Node.js Core and map libraries to file/folder scopes.",
    "result": "Completion and symbol resolution use scoped library definitions.",
    "next": "Compare download intention, Libraries Usage Scopes dialog and symbol completion.",
    "bytes": 18990,
    "sha": "f88dba604e95336767ea12f120c7eac0eaeb077abea3aa171a0410bdf7ee20a2"
  },
  {
    "slug": "configuring-remote-node-interpreters",
    "group": "node-remote",
    "ids": [
      "IDEA-106",
      "IDEA-096"
    ],
    "entry": "Settings > Languages & Frameworks > JavaScript Runtime > Node runtimes > Add Remote.",
    "interaction": "Choose SSH/Docker/WSL environment and runtime, optionally set as project default or select in run config.",
    "result": "Run/debug uses remote Node interpreter.",
    "next": "Compare Add Remote menu, SSH/server picker, Project alias and execution.",
    "bytes": 32041,
    "sha": "b5d526a61b2ffebeb1963f8bec4096cbd6f309e597dc66456cfbf830404d257d"
  },
  {
    "slug": "creating-jsdoc-comments",
    "group": "js-doc",
    "ids": [
      "IDEA-008",
      "IDEA-106"
    ],
    "entry": "Type /** before JavaScript declaration or use JSDoc gutter icon.",
    "interaction": "Fill generated tags; toggle Rendered View per comment or all comments and set editor default.",
    "result": "Documentation renders in editor and tags feed code insight.",
    "next": "Compare insertion, gutter toggle, settings and rendered display.",
    "bytes": 7934,
    "sha": "4a1a9df7ba7ceabd4882017533fccd0d3139cf4f7a62d4dfce7946c8552262c5"
  },
  {
    "slug": "css",
    "group": "css-editor",
    "ids": [
      "IDEA-108",
      "IDEA-016"
    ],
    "entry": "Open CSS and HTML/JSX class reference.",
    "interaction": "Complete class/id, find usages, navigate declarations and open quick/external documentation.",
    "result": "Styles and references resolve across files.",
    "next": "Compare completion, Ctrl+click/usages target and documentation popup.",
    "bytes": 19903,
    "sha": "178f8f114196713418f88154aa045dc538efb9b7fed81f31a9a0cb8698d5eace"
  },
  {
    "slug": "debugging-javascript-in-chrome",
    "group": "js-debug",
    "ids": [
      "IDEA-106",
      "IDEA-073"
    ],
    "entry": "HTML editor/Project context > Debug <file>, or choose JavaScript Debug config.",
    "interaction": "Set browser URL/source mapping, start debug and reload browser from toolbar.",
    "result": "Breakpoints bind to browser JavaScript; Debug tool window displays state.",
    "next": "Compare context action, generated config, browser launch, reload and breakpoint.",
    "bytes": 29609,
    "sha": "c5a8621bbd0a7936c87f36a09cdbcdac1b2346b64d658a86047334edaca8c1f7"
  },
  {
    "slug": "debugging-with-spy-js",
    "group": "js-profiler-status",
    "ids": [
      "IDEA-106",
      "IDEA-114"
    ],
    "entry": "Open Spy-js topic.",
    "interaction": "Current page only points to external/older documentation.",
    "result": "No present 2026.3 Spy-js UI procedure is established.",
    "next": "Check current plugin/menu availability separately.",
    "bytes": 771,
    "sha": "b0dbc1d4e2c400405fa465933b6c894e6c36c949ac775551387412a8abe2b31e"
  },
  {
    "slug": "developing-node-js-applications",
    "group": "node-runtime",
    "ids": [
      "IDEA-106",
      "IDEA-073"
    ],
    "entry": "Settings > Languages & Frameworks > JavaScript Runtime.",
    "interaction": "Choose local/system/WSL Node and package manager; select or add runtime in Node.js Runtimes dialog.",
    "result": "Node project actions use configured runtime.",
    "next": "Compare runtime list, Add dialog, WSL branch and package-manager selection.",
    "bytes": 17220,
    "sha": "40107daa3641971309308d4f2dca4cdd028cec7da52bb99b76e9842cde6cfb57"
  },
  {
    "slug": "developing-web-applications",
    "group": "web-overview",
    "ids": [
      "IDEA-107",
      "IDEA-108"
    ],
    "entry": "Open Web applications help overview.",
    "interaction": "Choose linked framework/project creation workflow.",
    "result": "Overview routes to concrete workflows without a distinct action.",
    "next": "Compare linked project wizard rather than infer broad parity.",
    "bytes": 2644,
    "sha": "1e86f2c8c5387767f3e97efc7bd45b6e4bfc5569e85a6721b8d3551fe8e59b5b"
  },
  {
    "slug": "editing-html-files",
    "group": "html-editor",
    "ids": [
      "IDEA-108",
      "IDEA-008"
    ],
    "entry": "File > New > HTML File; use View > Open in Browser or editor preview.",
    "interaction": "Insert references/wrap tags, open quick docs and preview in built-in/external browser.",
    "result": "HTML source and rendered preview are accessible.",
    "next": "Compare New menu, documentation popup, browser menu and preview result.",
    "bytes": 18295,
    "sha": "7c52f2ef38a48d4328704aeeef1b91be6423fbbea7b65756a23abc17beeca256"
  },
  {
    "slug": "eslint",
    "group": "js-linter",
    "ids": [
      "IDEA-038",
      "IDEA-106"
    ],
    "entry": "Settings > Languages & Frameworks > JavaScript > Code Quality Tools > ESLint.",
    "interaction": "Choose automatic/manual setup, config file, scope and fix-on-save; inspect Problems window.",
    "result": "ESLint diagnostics and fixes appear in editor and Problems.",
    "next": "Compare settings branches, error highlight, quick fix and save behavior.",
    "bytes": 26628,
    "sha": "25b0717528ef9a426d1d3329670c06e139130b2a34d3c3ffef956047799fea21"
  },
  {
    "slug": "exploring-http-syntax",
    "group": "http-editor",
    "ids": [
      "IDEA-102"
    ],
    "entry": "Open .http editor or Services HTTP Client result.",
    "interaction": "Compose named/multiple requests, body/auth/multipart, timeout/redirect/cookie/history directives and response redirection.",
    "result": "Request executes with selected syntax controls and response appears.",
    "next": "Compare editor intentions, Run gutter, Services settings and response/output.",
    "bytes": 17418,
    "sha": "c6436e24aad639b152f5b97f39792b19a32465cd1d287416de26c75bebfe3935"
  },
  {
    "slug": "installing-and-removing-external-software-using-node-package-manager",
    "group": "node-package",
    "ids": [
      "IDEA-106",
      "IDEA-073"
    ],
    "entry": "Settings > JavaScript Runtime > Package manager, or package.json context menu.",
    "interaction": "Choose npm/Yarn/pnpm/Bun, install/update dependencies, run npm install or inspect vulnerability notices.",
    "result": "node_modules and lockfile update; package manager appears in run config.",
    "next": "Compare package-manager picker, package.json actions and install output.",
    "bytes": 50433,
    "sha": "9acbff8a852faa5f9e00049f4dec91ff37957743a5bef026c5d6778ff7201d16"
  },
  {
    "slug": "integrated-tools",
    "group": "tools-index",
    "ids": [
      "IDEA-101",
      "IDEA-102"
    ],
    "entry": "Open Integrated tools help index.",
    "interaction": "Follow Essentials or Big data/data science links.",
    "result": "Index documents categories only, no unique installed action.",
    "next": "Use linked concrete tool-window topics for parity.",
    "bytes": 1871,
    "sha": "2c4e53e31f4d414396ddb943b92e2c20f41c3cfaf01aaf617a9fa2923515a8cc"
  },
  {
    "slug": "javascript-api-supported-by-http-client",
    "group": "http-client-script",
    "ids": [
      "IDEA-102"
    ],
    "entry": "Edit .http pre/post request JavaScript script.",
    "interaction": "Use console, DOM, URLSearchParams, Base64 and shell APIs for handler logic.",
    "result": "Request handler computes or validates response data.",
    "next": "Compare script completion, execution sandbox and console result.",
    "bytes": 11799,
    "sha": "2df486da5658b9103052d46738b2dc1958fd10961c6fdba62ade756e6e50db68"
  },
  {
    "slug": "javascript-specific-guidelines",
    "group": "js-project",
    "ids": [
      "IDEA-106",
      "IDEA-071",
      "IDEA-118"
    ],
    "entry": "Enable JavaScript/TypeScript plugin; File > New Project or Welcome/File > Open/Version Control.",
    "interaction": "Choose framework/empty project, trust mode and JavaScript language version or scoped overrides.",
    "result": "Project loads with appropriate language level and safe-mode behavior.",
    "next": "Compare wizard, clone/open trust prompt, Settings language version and editor resolution.",
    "bytes": 31091,
    "sha": "cf217592d64ffd8564fe6e91ca666923e13f656a0677874d546a6c77e9b90e37"
  },
  {
    "slug": "jshint",
    "group": "js-linter",
    "ids": [
      "IDEA-038",
      "IDEA-106"
    ],
    "entry": "Settings > JavaScript > Code Quality Tools > JSHint.",
    "interaction": "Enable/configure .jshintrc or package rules and inspect editor/Project Errors.",
    "result": "JSHint warnings and quick fixes appear.",
    "next": "Compare settings, config discovery, Problems tab and quick fix.",
    "bytes": 3331,
    "sha": "4dfd34d2c9540b3fb7d10580cf5ebc15dfae9c586f950bc8e81c6d2519a29b92"
  },
  {
    "slug": "jslint",
    "group": "js-linter-optional",
    "ids": [
      "IDEA-038",
      "IDEA-114"
    ],
    "entry": "Install JSLint; Settings > JavaScript > Code Quality Tools > JSLint.",
    "interaction": "Configure linter and inspect editor/Problems diagnostics.",
    "result": "JSLint warning list is shown when plugin enabled.",
    "next": "Compare plugin gate, settings and Problems tab.",
    "bytes": 3584,
    "sha": "da5aceeb55a6a89504023849522784d10ba32345650957b84f294b672e36181e"
  },
  {
    "slug": "json",
    "group": "json-editor",
    "ids": [
      "IDEA-119",
      "IDEA-038"
    ],
    "entry": "Open JSON file; use status-bar schema widget or Settings > File Types/JSON Schema Mappings.",
    "interaction": "Enable JSON5 pattern, choose remote/catalog/custom schema mapping or Ignore for file.",
    "result": "JSON completion/validation follows chosen schema and file type.",
    "next": "Compare status popup, mapping dialog, schema errors and JSON5 parse.",
    "bytes": 14595,
    "sha": "1d788e7394f1484fef8b5fdcb1c64c39ff21cb9acf45ca9385bcb0a2f99c7854"
  },
  {
    "slug": "linters",
    "group": "js-problems",
    "ids": [
      "IDEA-038",
      "IDEA-037"
    ],
    "entry": "Open JS file with linter enabled; click Inspection widget or View > Tool Windows > Problems.",
    "interaction": "Show/fix current-file problems, use quick-fix menu, filter severity/sort in Project Errors.",
    "result": "Problems and editor highlights update after fix.",
    "next": "Compare editor intention, Problems tabs, filter and batch fix.",
    "bytes": 6905,
    "sha": "9381e37af86841093bcd902073a6b7efac00efcf2d854a7211c3ac3061e23e03"
  },
  {
    "slug": "linting-typescript",
    "group": "ts-linter",
    "ids": [
      "IDEA-038",
      "IDEA-106"
    ],
    "entry": "Open TS file with ESLint configured.",
    "interaction": "Enable ESLint for TypeScript, suppress if needed, use fix-on-save or quick fixes.",
    "result": "TypeScript diagnostics and fixes appear.",
    "next": "Compare ESLint settings, TS error list, quick fix and save result.",
    "bytes": 20945,
    "sha": "57401b0a4b37cc66a18d9217b5f19f1fb6426c3b6870eaa5c6b941a52d7b54e9"
  },
  {
    "slug": "liquid",
    "group": "template-editor",
    "ids": [
      "IDEA-108",
      "IDEA-114"
    ],
    "entry": "Install Liquid plugin; File > New > Liquid File or Associate with File Type.",
    "interaction": "Associate HTML, expand live templates and configure code style/highlighting.",
    "result": "Liquid file uses template syntax and editor actions.",
    "next": "Compare association dialog, New menu, template expansion and formatting.",
    "bytes": 6445,
    "sha": "744c11392625aa49710ed24e557502121f64933351b03063692dad71a9dc0bba"
  },
  {
    "slug": "live-editing-in-node-js-applications",
    "group": "js-live-edit",
    "ids": [
      "IDEA-106",
      "IDEA-114"
    ],
    "entry": "Install Live Edit; Settings > Debugger > Live Edit; start Node debug.",
    "interaction": "Enable live edit and change source during running process.",
    "result": "Changes are reflected in running Node session under supported conditions.",
    "next": "Compare plugin gate, settings toggle, debug status and runtime result.",
    "bytes": 3884,
    "sha": "898c1a374e04253d02016333617904963916a8e4d194a637ef08cdb36249df34"
  },
  {
    "slug": "live-editing",
    "group": "web-live-edit",
    "ids": [
      "IDEA-106",
      "IDEA-108",
      "IDEA-114"
    ],
    "entry": "Install Live Edit; Settings > Debugger > Live Edit; start browser debug.",
    "interaction": "Edit HTML/CSS/JS and choose browser highlight settings.",
    "result": "Browser preview updates during debug session.",
    "next": "Compare setup, editor changes, browser refresh and highlight.",
    "bytes": 6066,
    "sha": "06b6d32ef30cfb7a67e5273bb4d7b01a1b9f98240febfd75afa5d9c42bd5e15e"
  },
  {
    "slug": "minifying-javascript",
    "group": "js-watcher",
    "ids": [
      "IDEA-106",
      "IDEA-114"
    ],
    "entry": "Install File Watchers and terser; Settings > Tools > File Watchers > Add.",
    "interaction": "Set terser executable, scope/level and output options, then edit source.",
    "result": "Minified JS file is generated automatically.",
    "next": "Compare watcher dialog, project/global scope, save trigger and output.",
    "bytes": 8922,
    "sha": "057f622c57a93db560f55c76c7a96aeb8d4b66e16074504869a1703a658ccf6c"
  },
  {
    "slug": "next",
    "group": "web-framework",
    "ids": [
      "IDEA-107",
      "IDEA-071"
    ],
    "entry": "Welcome/File > New Project > React > Project type Next.js.",
    "interaction": "Choose Node, create-next-app, TypeScript template and project location.",
    "result": "Next.js project, dependencies and npm run config are generated.",
    "next": "Compare nested wizard selector, template checkbox, generation progress and run config.",
    "bytes": 25592,
    "sha": "e3aea1232ba965486064422fd2e08d94b40d6ce2a6a38b1ca5b59684dbb4982e"
  },
  {
    "slug": "node-debug-server-client",
    "group": "node-debug",
    "ids": [
      "IDEA-106",
      "IDEA-074"
    ],
    "entry": "Run widget > Node.js config > More > compound browser debug option.",
    "interaction": "Pair Node and JavaScript Debug configs and start both.",
    "result": "Server and client breakpoints work in one debug session.",
    "next": "Compare Run widget menu, paired config dialog and Debug process tree.",
    "bytes": 6320,
    "sha": "9a7b13649db44050f8c7931409f54094b2bd51657531fbde5d95cc1436d4b9cb"
  },
  {
    "slug": "node-interactive-debugger-console",
    "group": "node-debug",
    "ids": [
      "IDEA-106",
      "IDEA-080"
    ],
    "entry": "Debug tool window > Console in Node/JS session.",
    "interaction": "Evaluate expressions, click source links, filter/group severity and apply console CSS formatting.",
    "result": "Console shows results and navigation to call site.",
    "next": "Compare multiline input, source link, filters and output.",
    "bytes": 4650,
    "sha": "9a4d0451c5a34fad27a0f388b7a1bd2a37c414ee30d99e00d8a97471923e7b3f"
  },
  {
    "slug": "node-multiprocess-debugging",
    "group": "node-debug",
    "ids": [
      "IDEA-106",
      "IDEA-075"
    ],
    "entry": "Start Node debug with child processes.",
    "interaction": "Select process/thread in Debug window and inspect Variables/Watches per process.",
    "result": "Debugger switches scope to chosen process.",
    "next": "Compare process list, frame/variable panes and breakpoint hit.",
    "bytes": 1857,
    "sha": "8b63307ba00914588ad511076b36efc861f18e6c4ddb0146710c3e4680fa78d8"
  },
  {
    "slug": "node-via-ssh",
    "group": "node-remote",
    "ids": [
      "IDEA-096",
      "IDEA-106"
    ],
    "entry": "Install required Node remote/SFTP plugins; Settings > JavaScript Runtime > Add Remote > SSH.",
    "interaction": "Choose SSH configuration and remote Node, select interpreter in Run/Debug config.",
    "result": "Node process executes on SSH host with mapped sources.",
    "next": "Compare plugin gate, SSH picker, runtime list and debug attach.",
    "bytes": 10018,
    "sha": "16e2306a9fce338ff30d948864d1a6890c6421c707fe686d00cd2d696d548708"
  },
  {
    "slug": "node-with-docker-compose",
    "group": "node-remote",
    "ids": [
      "IDEA-099",
      "IDEA-106"
    ],
    "entry": "Install Node remote/Docker plugins; JavaScript Runtime > Add Remote > Docker Compose.",
    "interaction": "Select Docker server, compose files, service, package manager and run config.",
    "result": "Node executes in Compose service.",
    "next": "Compare server/files/service wizard and execution.",
    "bytes": 10984,
    "sha": "5fb1f7b8c96e4929119cccb7d10a098f72a65559da92694c3661dd038f6c9053"
  },
  {
    "slug": "node-with-docker",
    "group": "node-remote",
    "ids": [
      "IDEA-099",
      "IDEA-106"
    ],
    "entry": "Install Node remote/Docker plugins; JavaScript Runtime > Add Remote > Docker.",
    "interaction": "Select Docker server/image and set Project runtime in run config.",
    "result": "Node executes in container.",
    "next": "Compare server/image picker, project alias and debug run.",
    "bytes": 21849,
    "sha": "8f1587b68dd9c328911c868e16422b77c4d77badb418af51b0e923f15d2e7b3e"
  },
  {
    "slug": "non-jvm-technologies",
    "group": "language-overview",
    "ids": [
      "IDEA-106",
      "IDEA-108"
    ],
    "entry": "Open Non-JVM technologies help index.",
    "interaction": "Choose markup/data format or language/framework link.",
    "result": "Index navigates to concrete feature docs only.",
    "next": "Verify linked feature separately.",
    "bytes": 1563,
    "sha": "c82f91025dcb0dc29001443ba222bbe58d8833bd8ea69924d8b90b559b302b92"
  },
  {
    "slug": "prettier",
    "group": "js-formatter",
    "ids": [
      "IDEA-010",
      "IDEA-106"
    ],
    "entry": "Settings > JavaScript > Prettier or Prettier status widget.",
    "interaction": "Choose automatic/manual executable, config/ignore and scope; format file or run on save.",
    "result": "Prettier rewrites supported source and widget shows status.",
    "next": "Compare settings, widget, format action and resulting style.",
    "bytes": 20233,
    "sha": "6d0662a34d388a2d9ffb7ba6d1051edccccf30f2c72e67de3fcee3dde518cdf8"
  },
  {
    "slug": "supported-node-js-versions",
    "group": "node-compatibility",
    "ids": [
      "IDEA-106"
    ],
    "entry": "Open supported Node.js versions help topic.",
    "interaction": "Check documented version compatibility before selecting runtime.",
    "result": "Page constrains runtimes, without its own IDE action.",
    "next": "Compare runtime error only when unsupported version is selected.",
    "bytes": 1508,
    "sha": "8948d89d2c7c82b134d852bc01e2a1132967eb3fd6620b46f95a5a38c6365c91"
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
  'idea-official-body-review-addendum-125'
];
const priorUrls = new Set();
for (const file of previousFiles) {
  const previous = await readJson(file);
  for (const row of previous.entries ?? previous.topics ?? []) priorUrls.add(normalizedUrl(row.officialUrl));
}
if (priorUrls.size !== 1065) throw new Error(`Expected 1065 prior unique reviewed topics, found ${priorUrls.size}.`);
const bySlug = new Map(census.topics.map(topic => [topic.slug.replace(/\.html$/u, ''), topic]));
const validIds = new Set(requirements.rows.map(row => row.id));
if (rows.length !== 40 || new Set(rows.map(row => row.slug)).size !== rows.length) throw new Error('The batch must contain 40 unique topics.');
const candidateIds = rows.flatMap(row => row.candidate ? [row.candidate.id] : []);
if (new Set(candidateIds).size !== candidateIds.length || candidateIds.some(id => !/^(?:IDEA|DG)-CAND-126-\d{3}$/u.test(id))) {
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
  '# IntelliJ 공식 본문 검토 0.126', '',
  `2026-12-05. [공식 주제 원장](idea-official-topic-census-20261205.md)의 ${counts.officialTopics}개 중 기존 고유 본문 ${counts.previousUniqueBodyReviewed}개와 겹치지 않는 **${counts.newUniqueBodyReviewed}개**를 검토했다. [항목별 기록](idea-official-body-review-addendum-126.json)은 공식 Markdown 본문 크기·SHA-256, 연결 요구사항과 화면 입력 단계를 보관한다. 누적 고유 검토는 **${counts.currentUniqueBodyReviewed}/${counts.officialTopics}**, 아직 검토 기록이 없는 주제는 **${counts.topicsWithoutRecordedBodyReview}개**다. 기존 요구사항 밖의 후보는 **${counts.newRequirementCandidates}개**다.`, '',
  '| 공식 주제 | 연결 요구사항 | 다음에 대조할 입력 |', '| --- | --- | --- |',
  ...entries.map(entry => `| [${entry.officialTitle}](${entry.officialUrl}) | ${entry.relatedRequirementIds.join(', ')}${entry.newRequirementCandidate ? `; ${entry.newRequirementCandidate.id}` : ''} | ${entry.nextSameInputCheck} |`), '',
  '## 신규 요구사항 후보', '',
  ...document.newRequirementCandidates.map(candidate => `- ${candidate.id}: ${candidate.title} ([공식 문서](${candidate.sourceTopic}))`), '',
  '이 검토는 공식 문서의 동작과 조건만 기록한다. IntelliJ 원본 설치본이나 Rocketbrain 설치본의 버튼·키·마우스 입력을 새로 확인하지 않았고, 소스 구현도 재판정하지 않았다. 원본·설치본 동일 입력 수락은 이번 40개 모두 **0**이다.', '',
  'Web·Node·HTTP Client의 프로젝트·편집·디버그·설정 경로를 읽고 진입점과 입력·결과 분기를 별도 관찰 단계로 남겼다.', '',
  '`node scripts/build-idea-official-body-overlay-126.mjs --check`는 고유 주제·요구사항 ID·산출물 재생성을 검사한다. `--verify-live`를 더하면 현재 공식 Markdown 본문의 바이트 수와 SHA-256도 확인한다.', ''
].join('\n');
const jsonText = JSON.stringify(document, null, 2) + '\n';
const outputs = [
  [new URL('../docs/idea-official-body-review-addendum-126.json', import.meta.url), jsonText],
  [new URL('../docs/idea-official-body-review-overlay-126.md', import.meta.url), markdown]
];
for (const [file, expected] of outputs) {
  if (args.has('--write')) await writeFile(file, expected);
  else if ((await readFile(file, 'utf8')) !== expected) throw new Error(`Generated output differs: ${file.pathname}`);
}
console.log(JSON.stringify({ counts, verifiedLive: args.has('--verify-live'), checked: !args.has('--write') }));
