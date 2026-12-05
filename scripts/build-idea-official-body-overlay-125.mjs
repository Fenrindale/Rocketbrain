import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const readJson = async name => JSON.parse(await readFile(new URL(`../docs/${name}.json`, import.meta.url), 'utf8'));
const canonicalUrl = slug => `https://www.jetbrains.com/help/idea/2026.3/${slug}.html`;
const normalizedUrl = url => url.replace(/\.html\.md$/u, '.html');
const rows = [
  {
    "slug": "akka-support",
    "group": "scala-akka",
    "ids": [
      "IDEA-046",
      "IDEA-114"
    ],
    "entry": "Add Akka dependencies to a Scala project.",
    "interaction": "Use Akka-specific inspections and intentions in the editor.",
    "result": "Code diagnostics and quick fixes appear for Akka constructs.",
    "next": "Compare dependency gate, inspection highlights and intention popup.",
    "bytes": 6189,
    "sha": "0ff2afd1c12ebe101ff07f5c67b4f6419aba3ea32dfd0107dc5cdc1f9aae6892"
  },
  {
    "slug": "buildtools-glossary",
    "group": "build-index",
    "ids": [
      "IDEA-069",
      "IDEA-070"
    ],
    "entry": "Open build tools glossary.",
    "interaction": "Read definitions for build/import/delegation terms.",
    "result": "Reference page provides terminology, not a distinct IDE action.",
    "next": "Use concrete Maven/Gradle/sbt workflows for UI verification.",
    "bytes": 2222,
    "sha": "8a4cc7dab344706e3c6ae750b77c4a3c47286b964622cfb64f0c5fa444e88648"
  },
  {
    "slug": "change-signature-for-scala",
    "group": "scala-refactor",
    "ids": [
      "IDEA-046",
      "IDEA-029"
    ],
    "entry": "Caret on Scala function > Refactor > Change Signature.",
    "interaction": "Edit method name, parameters, types/defaults and preview callers.",
    "result": "Declaration and call sites change together.",
    "next": "Compare dialog fields, override/call conflicts and edit result.",
    "bytes": 3750,
    "sha": "c490e490acc743682a8a7cc054f55400407a1541527ea9785c5c17102641d547"
  },
  {
    "slug": "choose-servlet-class",
    "group": "jakarta-dialog",
    "ids": [
      "IDEA-068"
    ],
    "entry": "Open Choose Servlet Class from a Jakarta web configuration action.",
    "interaction": "Search by Name or browse Project tab to select servlet class.",
    "result": "Selected class is inserted into the invoking configuration.",
    "next": "Compare two-tab picker, filtering and selected class.",
    "bytes": 1239,
    "sha": "2c7b116fb40fc1f15c16669bada6cb897ba2dec3f1dc1ea5fda2183cf7a57ad0"
  },
  {
    "slug": "code-style-velocity",
    "group": "template-style",
    "ids": [
      "IDEA-010",
      "IDEA-114"
    ],
    "entry": "Install Apache Velocity plugin; Settings > Editor > Code Style > Velocity.",
    "interaction": "Configure tabs/indents or inherit settings from another language; Reset if needed.",
    "result": "Velocity formatting uses chosen style.",
    "next": "Compare settings page, Set from menu, Reset and formatted file.",
    "bytes": 3467,
    "sha": "20aead4f5609cffc42dd0ebaa571147febdaa8fe9eef67d31e67053bd61d18c0"
  },
  {
    "slug": "coding-assistance-in-groovy",
    "group": "groovy-editor",
    "ids": [
      "IDEA-047",
      "IDEA-037"
    ],
    "entry": "Open Groovy editor with plugin enabled.",
    "interaction": "Use smart completion, refactor, inspections/live templates and context intentions for static types or string transforms.",
    "result": "Groovy source is completed or rewritten with diagnostics.",
    "next": "Compare completion popup, intention list, inspection settings and result.",
    "bytes": 15656,
    "sha": "d7cdafeb3d062ee8033adfcd1ecfdfe405cf06910c489df12c7fce4abebead57"
  },
  {
    "slug": "compile-and-build-scala-projects",
    "group": "scala-build",
    "ids": [
      "IDEA-046",
      "IDEA-072"
    ],
    "entry": "Settings > Build, Execution, Deployment > Compiler > Scala Compiler.",
    "interaction": "Configure compilation and optionally delegate builds to sbt shell.",
    "result": "Scala project compiles in selected backend with build phases/results.",
    "next": "Compare compiler settings, sbt delegate toggle and Build tool window.",
    "bytes": 4846,
    "sha": "95cc5c2409564f38d93da784a62027ea51ccdc58685dccd6510ab5b5df9f80b8"
  },
  {
    "slug": "create-your-first-kotlin-app",
    "group": "kotlin-onboarding",
    "ids": [
      "IDEA-044",
      "IDEA-071"
    ],
    "entry": "Welcome/File > New Project > Kotlin.",
    "interaction": "Choose build tool/JDK, create project, run Main.kt and optionally package JAR via Project Structure.",
    "result": "Kotlin app runs and JAR can be launched.",
    "next": "Compare wizard, JDK download branch, gutter run, artifact dialog and output.",
    "bytes": 13640,
    "sha": "123aa0dab52608aba97904ab7273190f6904b67cd55ea049c3d0cd67228e6e5a"
  },
  {
    "slug": "ejb",
    "group": "optional-framework-status",
    "ids": [
      "IDEA-068",
      "IDEA-114"
    ],
    "entry": "Settings > Plugins > Jakarta EE EJB.",
    "interaction": "Check plugin compatibility: available as separate plugin; no UI procedure on this page.",
    "result": "This page does not establish a current bundled Jakarta EE EJB workflow.",
    "next": "Compare plugin availability only; do not infer installed feature parity.",
    "bytes": 550,
    "sha": "cae1867413452ea8e8e5131db88eeb44f420fc5cda65bff176a95e4dd6996678"
  },
  {
    "slug": "exposed",
    "group": "kotlin-db",
    "ids": [
      "IDEA-061",
      "IDEA-105",
      "IDEA-114"
    ],
    "candidate": {
      "id": "IDEA-CAND-125-001",
      "title": "Exposed ORM database-aware navigation and table/entity generation"
    },
    "entry": "Enable Exposed plugin; configure data source and open Kotlin Exposed table declarations.",
    "interaction": "Complete/inspect database-aware code, navigate mapped columns and generate Exposed tables/entities from DB context menu.",
    "result": "Kotlin table/entity code maps to selected schema.",
    "next": "Compare SQL resolution scope, Ctrl+click/Select in Database View and generated code.",
    "bytes": 10332,
    "sha": "2ebf1c41e0384cd10af838865954520b91dc3d1ca4cd91619bee3818a6cedac0"
  },
  {
    "slug": "extract-trait-in-scala",
    "group": "scala-refactor",
    "ids": [
      "IDEA-046",
      "IDEA-031"
    ],
    "entry": "Caret on Scala class > Refactor > Extract Trait.",
    "interaction": "Name trait and select members or abstract declarations in dialog.",
    "result": "New trait and source class references are created.",
    "next": "Compare dialog member list, abstract toggle, preview and resulting source.",
    "bytes": 2934,
    "sha": "98181294a5bd4a4871650802333c6d267a500453230844efba414e9d94ebc653"
  },
  {
    "slug": "get-started-with-kotlin",
    "group": "kotlin-onboarding",
    "ids": [
      "IDEA-043",
      "IDEA-044",
      "IDEA-071"
    ],
    "entry": "Enable bundled Kotlin plugin; Welcome/File > New Project > Kotlin.",
    "interaction": "Choose build system/JDK; add Kotlin to existing JVM project or use Code > Convert Java to Kotlin.",
    "result": "New/mixed project or converted Kotlin source opens.",
    "next": "Compare plugin state, wizard, add-support prompt and conversion dialog.",
    "bytes": 8180,
    "sha": "4ce4a0817c61e8d47911b5a14cd713a03fd40729fe432037ddf3d5340e07dae7"
  },
  {
    "slug": "get-started-with-scala",
    "group": "scala-onboarding",
    "ids": [
      "IDEA-046",
      "IDEA-071"
    ],
    "entry": "Install Scala plugin; Welcome/File > New Project > Scala or sbt.",
    "interaction": "Choose JDK/Scala SDK and indentation option; create or import from VCS.",
    "result": "Scala project loads with selected build model.",
    "next": "Compare wizard SDK picker, Scala 3 checkbox, sbt branch and import result.",
    "bytes": 9198,
    "sha": "a80c2f2daff29d24c3dfb6bb7d4b7861b6d8b5cc2b167bf5ea75431a4d668f9e"
  },
  {
    "slug": "getting-started-with-groovy-java-9-project",
    "group": "groovy-onboarding",
    "ids": [
      "IDEA-047",
      "IDEA-071"
    ],
    "entry": "Welcome > New Project > Groovy, then Project > New > Groovy Script.",
    "interaction": "Run script, Modify Run Configuration and add JAR dependency through Project Structure.",
    "result": "Script runs with chosen classpath.",
    "next": "Compare wizard, New menu, run config and Modules library dialog.",
    "bytes": 4543,
    "sha": "0e87a6092f74c58df15462defb22c8e68f9942c137e38a520838360a884eb07d"
  },
  {
    "slug": "getting-started-with-groovy",
    "group": "groovy-onboarding",
    "ids": [
      "IDEA-047",
      "IDEA-084"
    ],
    "entry": "New Project > Groovy or existing module > Add Framework Support.",
    "interaction": "Choose build system/Groovy SDK; run, debug and create test via Go to Test.",
    "result": "Groovy project has run/debug/test actions and results.",
    "next": "Compare new/existing branches, SDK popup, gutter run and test creation.",
    "bytes": 11241,
    "sha": "942b52f44a1f00951257a2e83c19610dfa9ea33839b7b811957bc708572fa4a0"
  },
  {
    "slug": "getting-started-with-play-framework",
    "group": "play-conditional",
    "ids": [
      "IDEA-046",
      "IDEA-071",
      "IDEA-114"
    ],
    "entry": "Open Play project creation/import guidance.",
    "interaction": "Document describes New Project, build.sbt Open as Project and Play App run config; separate Play plugin page marks plugin unsupported in current version.",
    "result": "Procedural branch needs plugin availability checked before claiming current installed UI.",
    "next": "Compare plugin compatibility first, then wizard/import/run config only if available.",
    "bytes": 4849,
    "sha": "5186c9bf250be2016ad33e251426d000a41c7a1e1671e3a35ef587b020094da6"
  },
  {
    "slug": "getting-started-with-typesafe-activator",
    "group": "scala-legacy",
    "ids": [
      "IDEA-046",
      "IDEA-071"
    ],
    "entry": "Open Lightbend Project Starter guide.",
    "interaction": "Follow project starter/import steps where supported.",
    "result": "Legacy Scala project template may be created; current availability must be observed.",
    "next": "Compare starter entry against current New Project wizard.",
    "bytes": 400,
    "sha": "683f8b205243615bd32874e7bf7caf5817fbc020e708b67453d86ed8d517c98e"
  },
  {
    "slug": "grails",
    "group": "optional-framework-status",
    "ids": [
      "IDEA-047",
      "IDEA-114"
    ],
    "entry": "Settings > Plugins > Grails.",
    "interaction": "Check plugin compatibility: latest listed compatible IDEA is 2021.3.",
    "result": "This page does not establish a current bundled Grails workflow.",
    "next": "Compare plugin availability only; do not infer installed feature parity.",
    "bytes": 483,
    "sha": "038aa08dc957807d9cbb5d0632a2c8f94a6a21e7fd38f627d6904556714761a5"
  },
  {
    "slug": "groovy",
    "group": "groovy-overview",
    "ids": [
      "IDEA-047",
      "IDEA-114"
    ],
    "entry": "Settings > Plugins > Groovy, then open .groovy file.",
    "interaction": "Use project navigation bar, Groovy editor and code style routes.",
    "result": "Groovy language tools appear when plugin enabled.",
    "next": "Compare plugin gate, editor/navigation and formatting.",
    "bytes": 10093,
    "sha": "37021edc974e72ca534b7eb422b4c250292ecc5682140e794d7081539eb97d5c"
  },
  {
    "slug": "gwt",
    "group": "optional-framework-status",
    "ids": [
      "IDEA-108",
      "IDEA-114"
    ],
    "entry": "Settings > Plugins > GWT.",
    "interaction": "Check plugin compatibility: plugin unsupported after IDEA 2026.2.",
    "result": "This page does not establish a current bundled GWT workflow.",
    "next": "Compare plugin availability only; do not infer installed feature parity.",
    "bytes": 546,
    "sha": "d9fde14e51651da97cad46a219906f0c35d44e5787406b6bfeba30d25da7e15d"
  },
  {
    "slug": "interactive-groovy-console",
    "group": "groovy-console",
    "ids": [
      "IDEA-047",
      "IDEA-101"
    ],
    "entry": "Open Groovy Interactive Console editor/run window.",
    "interaction": "Run code using gutter icon and inspect output with run-toolbar controls such as wrap, clear, print.",
    "result": "Groovy expression output appears in Run tool window.",
    "next": "Compare console editor split, gutter run and output toolbar.",
    "bytes": 4128,
    "sha": "ec5727bf022e0646b51945c19401c7bd663be3fc21d14d43463c44513f5221aa"
  },
  {
    "slug": "javaserver-faces-jsf",
    "group": "optional-framework-status",
    "ids": [
      "IDEA-068",
      "IDEA-114"
    ],
    "entry": "Settings > Plugins > Jakarta EE JSF.",
    "interaction": "Check plugin compatibility: separate plugin; current page links historical procedure.",
    "result": "This page does not establish a current bundled Jakarta EE JSF workflow.",
    "next": "Compare plugin availability only; do not infer installed feature parity.",
    "bytes": 787,
    "sha": "3dea47f069b7cce3cb89c1f7cdea7f22e5453afd1807fe052f956b610c025491"
  },
  {
    "slug": "ktor",
    "group": "ktor",
    "ids": [
      "IDEA-043",
      "IDEA-065",
      "IDEA-071"
    ],
    "entry": "Enable Ktor plugin; Welcome/File > New Project > Ktor.",
    "interaction": "Choose generator/build/JDK/plugins; navigate routes with Search Everywhere/Endpoints and generate HttpClient/tests.",
    "result": "Ktor server project and route tooling are available.",
    "next": "Compare wizard, route URL filter, route usages and Endpoints tree.",
    "bytes": 19680,
    "sha": "d01bd7e49fb2fbd67aa50f8308c64d1fccf961d2f502475920db5cde8af3cdb2"
  },
  {
    "slug": "launching-groovy-interaction-console",
    "group": "groovy-console",
    "ids": [
      "IDEA-047"
    ],
    "entry": "Open Groovy Console for project/module.",
    "interaction": "Choose module classpath, enter or paste code and run from console.",
    "result": "Console output appears in Run window.",
    "next": "Compare module selector, run shortcut and result.",
    "bytes": 2938,
    "sha": "f23562ee9d9a819fcf118c33681ff4c04d6f21be090f3b254072d4647bc8355f"
  },
  {
    "slug": "managing-deployed-web-services",
    "group": "jakarta-soap",
    "ids": [
      "IDEA-068"
    ],
    "entry": "Open the deployed web services list from Web Services support.",
    "interaction": "Refresh/list deployed services and invoke management actions.",
    "result": "Service list reflects server deployment state.",
    "next": "Compare entry, list controls and server response.",
    "bytes": 2906,
    "sha": "bf295c9a06aa1e65d7718a613fced71ae2447389d0705668628b5937140df18d"
  },
  {
    "slug": "monitoring-soap-messages",
    "group": "jakarta-soap",
    "ids": [
      "IDEA-068"
    ],
    "entry": "Open SOAP monitoring action for a web-service client/server.",
    "interaction": "Enable SOAP message monitor and inspect request/response exchange.",
    "result": "SOAP envelopes appear in monitor view.",
    "next": "Compare monitor dialog and captured exchange.",
    "bytes": 1379,
    "sha": "1c8ddbaa730cc709b4917bf419364414fc3705a4f78ad89832410c6b41284732"
  },
  {
    "slug": "navigation-in-groovy",
    "group": "groovy-navigation",
    "ids": [
      "IDEA-047",
      "IDEA-003"
    ],
    "entry": "Open Groovy file and use recent files, File Structure, Select In and Find Usages.",
    "interaction": "Choose symbol or popup item from file/project navigation actions.",
    "result": "Target declaration/usages or file location opens.",
    "next": "Compare popups, keyboard input and target, including Ctrl+click.",
    "bytes": 5916,
    "sha": "35a99f4df96f22e63296643edba883b2916092faf3c94153a5557407eb88a9ed"
  },
  {
    "slug": "opening-fxml-files-in-javafx-scene-builder",
    "group": "javafx-designer",
    "ids": [
      "IDEA-120",
      "IDEA-114"
    ],
    "entry": "Open .fxml file or Settings > Languages & Frameworks > JavaFX.",
    "interaction": "Use embedded viewer or set Scene Builder executable path and Project file > Open In SceneBuilder.",
    "result": "FXML form opens in built-in or external Scene Builder.",
    "next": "Compare editor/Project menu, path picker and opened designer.",
    "bytes": 3208,
    "sha": "fb21c16bf9813bf333c8d53fb7e51da182a22b4a107e8b4026beb51ba8a534c6"
  },
  {
    "slug": "osgi",
    "group": "optional-framework-status",
    "ids": [
      "IDEA-068",
      "IDEA-114"
    ],
    "entry": "Settings > Plugins > OSGi.",
    "interaction": "Check plugin compatibility: plugin unsupported after IDEA 2025.3.",
    "result": "This page does not establish a current bundled OSGi workflow.",
    "next": "Compare plugin availability only; do not infer installed feature parity.",
    "bytes": 618,
    "sha": "6c3ae3750c66bef86d0f1656db34e6cae7ae64e5e6f3ef5d9892face94633224"
  },
  {
    "slug": "palette",
    "group": "swing-designer",
    "ids": [
      "IDEA-001",
      "IDEA-114"
    ],
    "entry": "Open .form in Swing UI Designer and focus Palette pane.",
    "interaction": "Choose built-in component or Non-Palette component and select accessible class.",
    "result": "Component is placed into form workspace.",
    "next": "Compare Palette groups, non-palette class dialog and canvas insertion.",
    "bytes": 2344,
    "sha": "13cb855491e81bae2c1bcc246083aacccc8d67bbdbe20c7cedbc0bc0b076c18d"
  },
  {
    "slug": "play",
    "group": "optional-framework-status",
    "ids": [
      "IDEA-046",
      "IDEA-114"
    ],
    "entry": "Settings > Plugins > Play Framework.",
    "interaction": "Check plugin compatibility: plugin unsupported after IDEA 2023.1; distinguish from older procedural guide.",
    "result": "This page does not establish a current bundled Play Framework workflow.",
    "next": "Compare plugin availability only; do not infer installed feature parity.",
    "bytes": 578,
    "sha": "98aee638d89c59814b6cd1260326eb0dc5a25ccf42b6dd54c6a00f2ac88f8e38"
  },
  {
    "slug": "project-structure-artifacts-java-fx-tab",
    "group": "javafx-artifact",
    "ids": [
      "IDEA-120",
      "IDEA-071"
    ],
    "entry": "File > Project Structure > Artifacts > Java FX tab.",
    "interaction": "Choose JavaFX application main class, native bundle, CSS binary conversion, signing and preloader.",
    "result": "Artifact configuration controls JavaFX packaging.",
    "next": "Compare tab fields, signing dialog and built artifact.",
    "bytes": 5536,
    "sha": "00f294464471e80e128a6026e5c2924952f263de4a13271a984c06f9ead24ff2"
  },
  {
    "slug": "reactor",
    "group": "optional-framework-status",
    "ids": [
      "IDEA-114"
    ],
    "entry": "Settings > Plugins > Reactive Streams.",
    "interaction": "Check plugin compatibility: separate plugin; current page points to older documentation.",
    "result": "This page does not establish a current bundled Reactive Streams workflow.",
    "next": "Compare plugin availability only; do not infer installed feature parity.",
    "bytes": 660,
    "sha": "3b8b31a628dad454e48779b47e30b79155e8e1c8d82ce52bcfc317d10c051eed"
  },
  {
    "slug": "run-debug-and-test-scala",
    "group": "scala-run",
    "ids": [
      "IDEA-046",
      "IDEA-073",
      "IDEA-084"
    ],
    "entry": "Open Scala file gutter or Run > Edit Configurations.",
    "interaction": "Run/debug via IDE or sbt shell, set breakpoints, hot swap, and create/run Scala tests.",
    "result": "Run/Debug/Test tool windows show process and results.",
    "next": "Compare gutter/config modes, sbt delegation, breakpoint behavior and test tree.",
    "bytes": 20521,
    "sha": "32bdfc09f99a49be597c950cce827279f3ba7737183bdf038f05158cc58700a3"
  },
  {
    "slug": "run-debug-configuration-groovy",
    "group": "run-config",
    "ids": [
      "IDEA-047",
      "IDEA-073"
    ],
    "entry": "Run > Edit Configurations > Groovy.",
    "interaction": "Set script path, module/classpath, VM/environment, Before launch tasks and logs.",
    "result": "Groovy script launches with selected settings.",
    "next": "Compare configuration fields, task order and console/log output.",
    "bytes": 12613,
    "sha": "b55424122b6f57097863c9469c9d5cd3ecaee223a433dd8e528377698cac18d2"
  },
  {
    "slug": "run-debug-configuration-kotlin-script",
    "group": "run-config",
    "ids": [
      "IDEA-044",
      "IDEA-073"
    ],
    "entry": "Run > Edit Configurations > Kotlin Script.",
    "interaction": "Set script, working directory, VM options and command-line shortening.",
    "result": "Kotlin script runs in selected context.",
    "next": "Compare config tab and launched command/result.",
    "bytes": 3073,
    "sha": "b15d8ed2941268c05943f6a64fde0e49b8334063a2d5619d7b0322039059a06d"
  },
  {
    "slug": "run-debug-configuration-kotlin",
    "group": "run-config",
    "ids": [
      "IDEA-044",
      "IDEA-073"
    ],
    "entry": "Run > Edit Configurations > Kotlin.",
    "interaction": "Set main class, working directory, VM/environment and shorten command line.",
    "result": "Kotlin application launches with selected parameters.",
    "next": "Compare config fields and Run output.",
    "bytes": 3545,
    "sha": "a46b287535ca7fecf89e78bf422ddd80e78fa03459bf774d5fba518093f469cd"
  },
  {
    "slug": "run-debug-configuration-sbt-task",
    "group": "run-config",
    "ids": [
      "IDEA-046",
      "IDEA-073"
    ],
    "entry": "Run > Edit Configurations > sbt Task.",
    "interaction": "Set tasks, working directory, environment, Before launch tasks and logs.",
    "result": "sbt task executes in selected project.",
    "next": "Compare task selector, configuration tabs and output.",
    "bytes": 13330,
    "sha": "7ba64d7098d98911d8e987714f130fd33e7affec6d3c2142a17ea27969c9e45f"
  },
  {
    "slug": "run-debug-configuration-scala-repl",
    "group": "run-config",
    "ids": [
      "IDEA-046",
      "IDEA-073"
    ],
    "entry": "Run > Edit Configurations > Scala REPL.",
    "interaction": "Set module, working directory, Before launch and logs.",
    "result": "Scala REPL launches with project classpath.",
    "next": "Compare config tabs and interactive prompt.",
    "bytes": 13596,
    "sha": "760b3816c468ddb4b6d02e25b24a76d669fcd0d2232a20853b89ef39a327342d"
  },
  {
    "slug": "run-debug-configuration-scala-test",
    "group": "run-config",
    "ids": [
      "IDEA-046",
      "IDEA-084",
      "IDEA-086"
    ],
    "entry": "Run > Edit Configurations > ScalaTest/uTest/mUnit/Specs2.",
    "interaction": "Choose suite/test target and Run on local/SSH/Docker, coverage include/exclude, logs and Before launch.",
    "result": "Test runner shows results and optional coverage.",
    "next": "Compare framework selector, target, Run on, coverage tabs and test tree.",
    "bytes": 16657,
    "sha": "d195cd0ed08865fc9fe40ee4801012de4cf3805ce99c8a1edb9263df4ac82093"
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
  'idea-official-body-review-addendum-124'
];
const priorUrls = new Set();
for (const file of previousFiles) {
  const previous = await readJson(file);
  for (const row of previous.entries ?? previous.topics ?? []) priorUrls.add(normalizedUrl(row.officialUrl));
}
if (priorUrls.size !== 1025) throw new Error(`Expected 1025 prior unique reviewed topics, found ${priorUrls.size}.`);
const bySlug = new Map(census.topics.map(topic => [topic.slug.replace(/\.html$/u, ''), topic]));
const validIds = new Set(requirements.rows.map(row => row.id));
if (rows.length !== 40 || new Set(rows.map(row => row.slug)).size !== rows.length) throw new Error('The batch must contain 40 unique topics.');
const candidateIds = rows.flatMap(row => row.candidate ? [row.candidate.id] : []);
if (new Set(candidateIds).size !== candidateIds.length || candidateIds.some(id => !/^(?:IDEA|DG)-CAND-125-\d{3}$/u.test(id))) {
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
  '# IntelliJ 공식 본문 검토 0.125', '',
  `2026-12-05. [공식 주제 원장](idea-official-topic-census-20261205.md)의 ${counts.officialTopics}개 중 기존 고유 본문 ${counts.previousUniqueBodyReviewed}개와 겹치지 않는 **${counts.newUniqueBodyReviewed}개**를 검토했다. [항목별 기록](idea-official-body-review-addendum-125.json)은 공식 Markdown 본문 크기·SHA-256, 연결 요구사항과 화면 입력 단계를 보관한다. 누적 고유 검토는 **${counts.currentUniqueBodyReviewed}/${counts.officialTopics}**, 아직 검토 기록이 없는 주제는 **${counts.topicsWithoutRecordedBodyReview}개**다. 기존 요구사항 밖의 후보는 **${counts.newRequirementCandidates}개**다.`, '',
  '| 공식 주제 | 연결 요구사항 | 다음에 대조할 입력 |', '| --- | --- | --- |',
  ...entries.map(entry => `| [${entry.officialTitle}](${entry.officialUrl}) | ${entry.relatedRequirementIds.join(', ')}${entry.newRequirementCandidate ? `; ${entry.newRequirementCandidate.id}` : ''} | ${entry.nextSameInputCheck} |`), '',
  '## 신규 요구사항 후보', '',
  ...document.newRequirementCandidates.map(candidate => `- ${candidate.id}: ${candidate.title} ([공식 문서](${candidate.sourceTopic}))`), '',
  '이 검토는 공식 문서의 동작과 조건만 기록한다. IntelliJ 원본 설치본이나 Rocketbrain 설치본의 버튼·키·마우스 입력을 새로 확인하지 않았고, 소스 구현도 재판정하지 않았다. 원본·설치본 동일 입력 수락은 이번 40개 모두 **0**이다.', '',
  'Kotlin·Scala·Groovy와 선택형 JVM 플러그인의 현행 지원 경계를 구분하고 진입점과 입력·결과 분기를 별도 관찰 단계로 남겼다.', '',
  '`node scripts/build-idea-official-body-overlay-125.mjs --check`는 고유 주제·요구사항 ID·산출물 재생성을 검사한다. `--verify-live`를 더하면 현재 공식 Markdown 본문의 바이트 수와 SHA-256도 확인한다.', ''
].join('\n');
const jsonText = JSON.stringify(document, null, 2) + '\n';
const outputs = [
  [new URL('../docs/idea-official-body-review-addendum-125.json', import.meta.url), jsonText],
  [new URL('../docs/idea-official-body-review-overlay-125.md', import.meta.url), markdown]
];
for (const [file, expected] of outputs) {
  if (args.has('--write')) await writeFile(file, expected);
  else if ((await readFile(file, 'utf8')) !== expected) throw new Error(`Generated output differs: ${file.pathname}`);
}
console.log(JSON.stringify({ counts, verifiedLive: args.has('--verify-live'), checked: !args.has('--write') }));
