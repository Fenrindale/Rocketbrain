import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const readJson = async name => JSON.parse(await readFile(new URL(`../docs/${name}.json`, import.meta.url), 'utf8'));
const canonicalUrl = slug => `https://www.jetbrains.com/help/idea/2026.3/${slug}.html`;
const normalizedUrl = url => url.replace(/\.html\.md$/u, '.html');
const rows = [
  {
    "slug": "code-running-assistance-tutorial",
    "group": "python-run",
    "ids": [
      "IDEA-109",
      "IDEA-073",
      "IDEA-084"
    ],
    "entry": "Open Python script and use gutter Run/Debug or run widget.",
    "interaction": "Save/edit temporary run config, redirect stdin, create test via Go to Test and set breakpoint.",
    "result": "Run/Test/Debug tool windows show output and frames.",
    "next": "Compare first-run temporary config, stdin file, test picker and debugger pane.",
    "bytes": 15006,
    "sha": "ea5eb14322656f270285a46e9bb920fc801c5328a181bdecc5dbbe7aa38ad0d7"
  },
  {
    "slug": "code-style-go",
    "group": "go-style",
    "ids": [
      "IDEA-010",
      "IDEA-114"
    ],
    "entry": "Settings > Editor > Code Style > Go.",
    "interaction": "Set tabs/indents, wrapping, imports and comment spacing.",
    "result": "Go formatter uses chosen rules.",
    "next": "Compare settings tabs and formatted Go source.",
    "bytes": 13278,
    "sha": "e31edaf741e8f4f8add23dfb3286eed980801e12eb68a6c92bf0c18c14fd0ced"
  },
  {
    "slug": "configuring-build-constraints-and-vendoring",
    "group": "go-build",
    "ids": [
      "IDEA-071",
      "IDEA-114"
    ],
    "entry": "Settings > Languages & Frameworks > Go > Build Tags or Go Modules.",
    "interaction": "Set build constraints/experiments and toggle vendoring mode.",
    "result": "Index/build uses selected tags and vendor packages.",
    "next": "Compare settings, file exclusion and dependency resolution.",
    "bytes": 7910,
    "sha": "d3174858fab6a603e45f432569410ecc167f5cb5563901ef6b608905e4e8bdb2"
  },
  {
    "slug": "configuring-goroot-and-gopath",
    "group": "go-sdk",
    "ids": [
      "IDEA-071",
      "IDEA-114"
    ],
    "entry": "Settings > Languages & Frameworks > Go > GOROOT/GOPATH.",
    "interaction": "Select local/download/asdf Go SDK and add GOPATH scope entries.",
    "result": "Go SDK and dependency/cache paths become project settings.",
    "next": "Compare SDK add menu, download path, asdf branch and GOPATH list.",
    "bytes": 8023,
    "sha": "20610a57f1cab9074ffde84030bdfccfa92dd36ace0a074f9f88addce4522938"
  },
  {
    "slug": "configuring-python-sdk",
    "group": "python-sdk",
    "ids": [
      "IDEA-109",
      "IDEA-071"
    ],
    "entry": "File > Project Structure > SDKs > Add Python SDK.",
    "interaction": "Create/select virtualenv, conda, pipenv, Poetry or other interpreter, with base/executable/location options.",
    "result": "Project uses selected Python environment.",
    "next": "Compare environment-type menu, fields, creation progress and SDK list.",
    "bytes": 31757,
    "sha": "2004eba94f01b60cea019186e290d0be9a14530d6027e5dc26ee3e364447508f"
  },
  {
    "slug": "create-a-project-with-go-modules-integration",
    "group": "go-project",
    "ids": [
      "IDEA-071",
      "IDEA-114"
    ],
    "entry": "File > New > Project > Go.",
    "interaction": "Choose Go SDK and module integration; sync go.mod dependencies and inspect dependency diagram/navigation.",
    "result": "Go module project indexes dependencies and imports.",
    "next": "Compare wizard, Go Modules setting, sync banner and dependency diagram.",
    "bytes": 16773,
    "sha": "7ce46191a00dbb90f951ea41fb6fee806336b63c677327b7689f969a0b90e3db"
  },
  {
    "slug": "creating-empty-python-project",
    "group": "python-project",
    "ids": [
      "IDEA-109",
      "IDEA-071"
    ],
    "entry": "Welcome/File > New Project > Python.",
    "interaction": "Choose project location and interpreter branch: venv, uv, conda, Poetry, pipenv, Hatch or existing.",
    "result": "Python project opens with chosen environment.",
    "next": "Compare wizard environment list, installer prompts, path fields and created SDK.",
    "bytes": 10189,
    "sha": "267a43269261c21a7e0ddf7cad74e9fa9b3804e0e6a30bdc357917baca194cd2"
  },
  {
    "slug": "exploring-go-core-dumps",
    "group": "go-debug",
    "ids": [
      "IDEA-088",
      "IDEA-114"
    ],
    "entry": "Create Go core dump on Linux and open it through Go debugging flow.",
    "interaction": "Set environment variables and inspect dump log/core in IDE.",
    "result": "Debugger presents core state for offline inspection.",
    "next": "Compare dump import/setup dialog and thread/frame view.",
    "bytes": 2702,
    "sha": "0061da436850689755cd075b111f109174bbb883367181c99dc061b7df4e1ed7"
  },
  {
    "slug": "getting-started-with-google-app-engine",
    "group": "go-app-engine-status",
    "ids": [
      "IDEA-071",
      "IDEA-114"
    ],
    "entry": "Open App Engine getting-started guide.",
    "interaction": "Follow linked Go App Engine project creation and SDK setup.",
    "result": "Page is a brief guide/index; concrete wizard is covered separately.",
    "next": "Compare linked New Project App Engine path only.",
    "bytes": 986,
    "sha": "d3a7e7108fc1fdf7a52f3731418ec26ea74725330ed3b12b2555898c5b42f008"
  },
  {
    "slug": "go-configuration",
    "group": "go-settings-index",
    "ids": [
      "IDEA-114"
    ],
    "entry": "Open Go configuration help index.",
    "interaction": "Follow GOROOT/GOPATH, modules and build tags settings links.",
    "result": "Index itself adds no distinct UI action.",
    "next": "Compare concrete settings pages before parity claim.",
    "bytes": 4621,
    "sha": "2f46483555fb59cfb15bf48a0616333d5b1ac1fa6922209f0f3e3132a1c2e2ba"
  },
  {
    "slug": "go-gopath",
    "group": "go-legacy",
    "ids": [
      "IDEA-071",
      "IDEA-114"
    ],
    "entry": "File > New Project > Go, then Settings > Go Modules/GOPATH.",
    "interaction": "Disable modules, enable GOPATH indexing and install dependencies; select/download SDK.",
    "result": "Legacy GOPATH project resolves packages.",
    "next": "Compare wizard, module toggle, GOPATH path and index.",
    "bytes": 5806,
    "sha": "e2effd4c110ffe4d9d1f4598aedf847409e505dd07e304f88338742b114f5085"
  },
  {
    "slug": "go-plugin-run-debug-configurations",
    "group": "go-run",
    "ids": [
      "IDEA-073",
      "IDEA-114"
    ],
    "entry": "Run > Edit Configurations > Go Build/Run/Test.",
    "interaction": "Set Go tool/program args, environment, Before launch and insert macros.",
    "result": "Go process launches with selected arguments.",
    "next": "Compare config field table, macros menu and command output.",
    "bytes": 5131,
    "sha": "1a8291f9f2684799334c9dd82c641eeb60eb870457ea26d810b9b84230da3f40"
  },
  {
    "slug": "go-plugin-test-configurations",
    "group": "go-test",
    "ids": [
      "IDEA-084",
      "IDEA-114"
    ],
    "entry": "Run > Edit Configurations > Add > Go Test.",
    "interaction": "Choose package/test target and run/debug template options.",
    "result": "Go test runner presents test results.",
    "next": "Compare configuration template and test tree.",
    "bytes": 2217,
    "sha": "69df547ec9eea1e8fdc72d121192d0ea502e356d4c84fc48701cff568534d175"
  },
  {
    "slug": "go-plugin",
    "group": "go-overview",
    "ids": [
      "IDEA-071",
      "IDEA-114"
    ],
    "candidate": {
      "id": "IDEA-CAND-127-001",
      "title": "Go language and project integration as optional plugin"
    },
    "entry": "Enable Go plugin in Settings > Plugins.",
    "interaction": "Follow Go project creation, SDK, editor, run/debug and test actions.",
    "result": "Go-specific IDE features appear when plugin installed.",
    "next": "Compare plugin state and first project wizard.",
    "bytes": 2465,
    "sha": "f222015ff0878b50cbdf138e97c95a33583fa1bb69d207fc4abd586edd88edfb"
  },
  {
    "slug": "go-workspaces",
    "group": "go-workspace",
    "ids": [
      "IDEA-071",
      "IDEA-114"
    ],
    "entry": "Project context > New > Go Workspace File.",
    "interaction": "Add local replacement modules via go.mod intention and merge use directives.",
    "result": "go.work file defines multi-module workspace.",
    "next": "Compare New menu, intention popup and resulting workspace file.",
    "bytes": 1553,
    "sha": "a70e0eedff6de9b30c257877787040d3af9a1c084b1ff709ce0d007b3b2cff5d"
  },
  {
    "slug": "integration-with-go-templates",
    "group": "go-template",
    "ids": [
      "IDEA-119",
      "IDEA-114"
    ],
    "entry": "Open Go template and its application type mapping action.",
    "interaction": "Map template data type to Go type for completion/navigation.",
    "result": "Template expressions resolve to Go declarations.",
    "next": "Compare mapping dialog and Ctrl+click/completion in template.",
    "bytes": 2304,
    "sha": "8f141436e859b7f2c5b429a5d5829b08da4b305b94014cec6708242746c5300a"
  },
  {
    "slug": "integration-with-go-tools",
    "group": "go-tools",
    "ids": [
      "IDEA-010",
      "IDEA-114"
    ],
    "entry": "Open Go file or Settings > Go tools.",
    "interaction": "Run formatter/goimports, go generate and go vet; install missing goimports from prompt.",
    "result": "Source is formatted/generated or diagnostics shown.",
    "next": "Compare action menu, install notice and tool output.",
    "bytes": 4242,
    "sha": "a629899ba87bc7d3a71f0e13159edeb52661327a3f017db83abc115c84591107"
  },
  {
    "slug": "matplotlib-support",
    "group": "python-data",
    "ids": [
      "IDEA-109",
      "IDEA-110"
    ],
    "entry": "Open Python Console/Jupyter DataFrame and click View as Array/DataFrame/Series.",
    "interaction": "Show Data View table, hide/sort/filter columns, expression input, statistics and chart view.",
    "result": "Scientific data is rendered in table or chart.",
    "next": "Compare Data View toolbar, filter popup, stats and chart controls; distinct from DB grid.",
    "bytes": 14536,
    "sha": "07683b0e37abd40435235ee6ea7a046e198c8ebfb182ceeea5221504b4e609a8"
  },
  {
    "slug": "matplotlib-tutorial",
    "group": "python-data",
    "ids": [
      "IDEA-109",
      "IDEA-110"
    ],
    "entry": "Create Python scientific project and run code cells.",
    "interaction": "Inspect plots and variables, debug a cell or Run File in Python Console.",
    "result": "Plot/Data View and Debug window show values.",
    "next": "Compare cell gutter, plot pane, variable links and console.",
    "bytes": 6565,
    "sha": "3dc1034332f23f7a2b8e9718b18666506cddea9f9c467ebebeb447d769becd5f"
  },
  {
    "slug": "plugin-overview",
    "group": "python-overview",
    "ids": [
      "IDEA-109",
      "IDEA-114"
    ],
    "entry": "Open Python plugin overview or enable Python plugin.",
    "interaction": "Check prerequisites and changes to IDE UI after plugin activation.",
    "result": "Python project/editor entries become available.",
    "next": "Compare plugin gate and UI entries, not a feature implementation claim.",
    "bytes": 3735,
    "sha": "fb992738e030ced05f852bb1411bd345e7a72a6b39762a526731c93de5e64973"
  },
  {
    "slug": "python",
    "group": "python-overview",
    "ids": [
      "IDEA-109"
    ],
    "entry": "Open Python language support overview.",
    "interaction": "Check supported interpreter versions and linked project/debug/data workflows.",
    "result": "Overview constrains Python support but no single distinct action.",
    "next": "Compare concrete project/environment actions separately.",
    "bytes": 6858,
    "sha": "8c0bc9ead5dfbbfdf360a94199e2e928880cc479eb6b075407f34e58319183de"
  },
  {
    "slug": "quick-start-guide-goland",
    "group": "go-onboarding",
    "ids": [
      "IDEA-071",
      "IDEA-114"
    ],
    "entry": "File > New > Project > Go; Project > New > Go File.",
    "interaction": "Choose SDK, create file type, use completion, templates, inspections and refactors.",
    "result": "Go project and source are created with editor assistance.",
    "next": "Compare wizard/New file dialog, code popups and run action.",
    "bytes": 13343,
    "sha": "a854f0932dd4518078b5f4760a805909353a3a2f8fa5aef60cf96fbc08f4a46d"
  },
  {
    "slug": "running-jupyter-notebook-cells",
    "group": "jupyter-run",
    "ids": [
      "IDEA-110",
      "IDEA-080"
    ],
    "entry": "Open notebook cell toolbar or use cell run/debug shortcuts.",
    "interaction": "Run cells, inspect duration/kernel memory/variables and step through code.",
    "result": "Cell output and Debug frames/variables update.",
    "next": "Compare toolbar shortcuts, loading policy, Variables tool window and debugger stepping.",
    "bytes": 14630,
    "sha": "b79765390c8e404efb51478525d6d73fb5782a3ba764cb136042f4290f95a3e2"
  },
  {
    "slug": "scientific-tools",
    "group": "data-science-overview",
    "ids": [
      "IDEA-109",
      "IDEA-110"
    ],
    "entry": "Open Data Science and ML tools help index.",
    "interaction": "Follow Jupyter, DataFrame and scientific project links.",
    "result": "Index offers navigation only.",
    "next": "Use linked concrete notebook/data views for parity.",
    "bytes": 1322,
    "sha": "66c6be72e474ae8d9a663bb75d839b0ba300fa1a6941a862e2f8c6a1df0c39b2"
  },
  {
    "slug": "using-the-testify-toolkit",
    "group": "go-test",
    "ids": [
      "IDEA-084",
      "IDEA-085",
      "IDEA-114"
    ],
    "entry": "Open Go source/test; generate Testify test for package.",
    "interaction": "Synchronize dependencies, run tests and use failed test > View Differences.",
    "result": "Go Testify result tree and expected/actual diff appear.",
    "next": "Compare generator action, dependency sync, test tree and diff.",
    "bytes": 3354,
    "sha": "080e73e0c7fa629897e92b1b0736540f81e16faa3ddc13671f5b995637630783"
  },
  {
    "slug": "working-with-cell-outputs",
    "group": "jupyter-output",
    "ids": [
      "IDEA-110"
    ],
    "entry": "Open Jupyter notebook output cell and its toolbar/context menu.",
    "interaction": "Expand/collapse/clear outputs, search cells/results; table sort/filter/columns, page size, statistics and charts.",
    "result": "Notebook output presentation changes without changing code.",
    "next": "Compare output toolbar, Customize Tables Toolbar, data table and chart view.",
    "bytes": 21741,
    "sha": "914e55bed1a9ff0c44559cd523c4ea3c3e1fcb5f8879765d8d3f9c4c6489917e"
  },
  {
    "slug": "edit-scala-code",
    "group": "scala-editor",
    "ids": [
      "IDEA-046",
      "IDEA-010"
    ],
    "entry": "Open Scala 3 file; Settings > Editor > Code Style > Scala > Other.",
    "interaction": "Choose significant indentation syntax and editor code-style behavior.",
    "result": "Scala editor formats/parses code in selected syntax.",
    "next": "Compare setting toggle, auto-indent and parse result.",
    "bytes": 2948,
    "sha": "587684d4f134de4a9f15c3e7393adf7a884ebc13de86af1daf4b6de8b8cae0e1"
  },
  {
    "slug": "sbt-support",
    "group": "scala-build",
    "ids": [
      "IDEA-046",
      "IDEA-071"
    ],
    "entry": "Welcome/File > Open build.sbt; sbt tool window > Reload/Settings.",
    "interaction": "Link external sbt project, configure auto-reload and shell, add subproject/module.",
    "result": "sbt model and dependencies synchronize into project.",
    "next": "Compare import prompt, sbt tree, reload menu and auto-reload branches.",
    "bytes": 16965,
    "sha": "cfd518b7e054abf6252e5b6fdc95637352182ff7517cf982608a0e7dc52dfed9"
  },
  {
    "slug": "scala-classes",
    "group": "scala-new-file",
    "ids": [
      "IDEA-046",
      "IDEA-014"
    ],
    "entry": "Project tool window > New > Scala Class/File.",
    "interaction": "Choose class/object/trait or file, name item and create.",
    "result": "Scala source appears with corresponding icon/template.",
    "next": "Compare New popup, type chooser and generated source.",
    "bytes": 3551,
    "sha": "0d1f985e9338ef60868eebffa69a981340da2a6f892e8d6d3f85662ae51feedb"
  },
  {
    "slug": "scala-code-highlighting",
    "group": "scala-inspections",
    "ids": [
      "IDEA-046",
      "IDEA-038"
    ],
    "entry": "Settings > Languages & Frameworks > Scala > Editor highlighting.",
    "interaction": "Switch built-in or compiler-based highlighting and inspection options.",
    "result": "Scala editor updates error markers or shows Highlighting Blocked.",
    "next": "Compare settings, inspection widget and diagnostics.",
    "bytes": 4802,
    "sha": "5e4cd004eb75f4572e33dbd31cee00b7a5a8eb1b92ac2a382ae467470edbff49"
  },
  {
    "slug": "scala-code-insight",
    "group": "scala-editor",
    "ids": [
      "IDEA-046",
      "IDEA-012"
    ],
    "entry": "View > Show Implicit Hints or Ctrl+Alt+Shift+= in Scala editor.",
    "interaction": "Expand/collapse implicit/type hints and use companion-object gutter icons.",
    "result": "Editor displays inferred information and navigation.",
    "next": "Compare hint menu, gutter action, popup and target.",
    "bytes": 4167,
    "sha": "2f36d253836957b744d076670dcd9f874a4600d38716afc7e1fb4b50ded45a44"
  },
  {
    "slug": "scala-decompile-see-bytecode",
    "group": "scala-bytecode",
    "ids": [
      "IDEA-046",
      "IDEA-048"
    ],
    "entry": "Install Scala/decompiler plugins; Project class context menu.",
    "interaction": "Show decompiled Java or bytecode for selected compiled Scala class.",
    "result": "Decompiled source/bytecode opens in editor.",
    "next": "Compare context entry and generated bytecode view.",
    "bytes": 3596,
    "sha": "053324a76eb104674b25413df14039ddf3b3dfce6ceb911a7563b02e4c1068c5"
  },
  {
    "slug": "scala-implicits",
    "group": "scala-navigation",
    "ids": [
      "IDEA-046",
      "IDEA-016"
    ],
    "entry": "Caret on Scala implicit conversion/argument.",
    "interaction": "List conversions, inspect Type Info and Find Usages or auto-import implicit.",
    "result": "Implicit provider and usages are navigable.",
    "next": "Compare popup, target and imported symbol.",
    "bytes": 4609,
    "sha": "460910d03a99bcea2e65594b70d8a82d547f74aeba5f45d1502d5de115c00a8a"
  },
  {
    "slug": "scala-improvingperformance",
    "group": "scala-performance",
    "ids": [
      "IDEA-046",
      "IDEA-087"
    ],
    "entry": "Settings > Scala Editor > Incremental highlighting or status bar Memory Indicator.",
    "interaction": "Adjust highlighting mode and collect CPU/memory snapshot if slow.",
    "result": "Editor responsiveness and diagnostic report change.",
    "next": "Compare settings/indicator and profiler snapshot; guidance is conditional.",
    "bytes": 2790,
    "sha": "e6e0c910c3cb6ddc2675afe5d745efef4313cab7a0e74668a4ac0df6d0f0bba4"
  },
  {
    "slug": "scala-string-conversions",
    "group": "scala-intentions",
    "ids": [
      "IDEA-046",
      "IDEA-037"
    ],
    "entry": "Open Scala string expression and context actions.",
    "interaction": "Convert concatenation/triple/multiline strings, or edit code style settings.",
    "result": "String source form changes while semantics remain.",
    "next": "Compare intention popup, settings and rewritten expression.",
    "bytes": 4342,
    "sha": "3664f937a872663815157fb940541d5a0e39e1aa52a139f9b9f57793811f147b"
  },
  {
    "slug": "scala-x-ray-mode",
    "group": "scala-hints",
    "ids": [
      "IDEA-046",
      "IDEA-012"
    ],
    "entry": "Enable/configure X-Ray Mode in Settings > Languages & Frameworks > Scala.",
    "interaction": "Select which semantic hints appear and trigger X-Ray view.",
    "result": "Additional Scala type/implicit information overlays editor.",
    "next": "Compare settings and visible hint positions.",
    "bytes": 2444,
    "sha": "10be41d342b5119411d1ca457798f273001c7bfc564a788acc807342242fbff3"
  },
  {
    "slug": "scalacli",
    "group": "scala-import",
    "ids": [
      "IDEA-046",
      "IDEA-071"
    ],
    "entry": "File > New Project > ScalaCLI, or File > Project from Existing Sources/Open.",
    "interaction": "Choose ScalaCLI build and BSP external model; generate .bsp config if absent.",
    "result": "ScalaCLI project imports with dependencies.",
    "next": "Compare new wizard, existing import, BSP choice and sync tree.",
    "bytes": 4447,
    "sha": "99318f5a4ff2434afdc91942b89bc2d84e18a0cde5cd84277dd6ecd0b027d177"
  },
  {
    "slug": "work-with-scala-formatter",
    "group": "scala-format",
    "ids": [
      "IDEA-046",
      "IDEA-010"
    ],
    "entry": "Settings > Editor > Code Style > Scala > Scalafmt.",
    "interaction": "Enable Scalafmt, choose version and reformat-on-save; edit .scalafmt.conf.",
    "result": "Scala code reformats to configured style.",
    "next": "Compare formatter settings, config file and output.",
    "bytes": 4046,
    "sha": "bfb19edd44306972f108d72874b1fde1aa61dedb6032a2b340dd07ebe82c350f"
  },
  {
    "slug": "work-with-scala-worksheet",
    "group": "scala-console",
    "ids": [
      "IDEA-046",
      "IDEA-049"
    ],
    "entry": "Project > New > Scala Worksheet, then worksheet toolbar Settings/Run.",
    "interaction": "Choose evaluation mode, module/compiler profile; execute and copy results; open Scala REPL.",
    "result": "Expression results appear beside worksheet or in REPL.",
    "next": "Compare New dialog, toolbar mode selector and output.",
    "bytes": 5068,
    "sha": "594426bcef5cf3d263e00487f90d970cabbcbea1faaba067995c40afa41ca6ad"
  },
  {
    "slug": "troubleshoot-common-scala-issues",
    "group": "scala-diagnostics",
    "ids": [
      "IDEA-046",
      "IDEA-072"
    ],
    "entry": "Open Scala troubleshooting after highlight/compile/sbt failure.",
    "interaction": "Adjust compiler/highlighting/memory/SDK and reload project per error branch.",
    "result": "Problem-specific diagnostics change after setting or reload.",
    "next": "Compare actual error message with linked settings/reload, not broad parity.",
    "bytes": 9160,
    "sha": "37c95bb535714a87ebc78c0496c150677659a829177fa6e7e49cbad43fd2f2d4"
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
  'idea-official-body-review-addendum-126'
];
const priorUrls = new Set();
for (const file of previousFiles) {
  const previous = await readJson(file);
  for (const row of previous.entries ?? previous.topics ?? []) priorUrls.add(normalizedUrl(row.officialUrl));
}
if (priorUrls.size !== 1105) throw new Error(`Expected 1105 prior unique reviewed topics, found ${priorUrls.size}.`);
const bySlug = new Map(census.topics.map(topic => [topic.slug.replace(/\.html$/u, ''), topic]));
const validIds = new Set(requirements.rows.map(row => row.id));
if (rows.length !== 40 || new Set(rows.map(row => row.slug)).size !== rows.length) throw new Error('The batch must contain 40 unique topics.');
const candidateIds = rows.flatMap(row => row.candidate ? [row.candidate.id] : []);
if (new Set(candidateIds).size !== candidateIds.length || candidateIds.some(id => !/^(?:IDEA|DG)-CAND-127-\d{3}$/u.test(id))) {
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
  '# IntelliJ 공식 본문 검토 0.127', '',
  `2026-12-05. [공식 주제 원장](idea-official-topic-census-20261205.md)의 ${counts.officialTopics}개 중 기존 고유 본문 ${counts.previousUniqueBodyReviewed}개와 겹치지 않는 **${counts.newUniqueBodyReviewed}개**를 검토했다. [항목별 기록](idea-official-body-review-addendum-127.json)은 공식 Markdown 본문 크기·SHA-256, 연결 요구사항과 화면 입력 단계를 보관한다. 누적 고유 검토는 **${counts.currentUniqueBodyReviewed}/${counts.officialTopics}**, 아직 검토 기록이 없는 주제는 **${counts.topicsWithoutRecordedBodyReview}개**다. 기존 요구사항 밖의 후보는 **${counts.newRequirementCandidates}개**다.`, '',
  '| 공식 주제 | 연결 요구사항 | 다음에 대조할 입력 |', '| --- | --- | --- |',
  ...entries.map(entry => `| [${entry.officialTitle}](${entry.officialUrl}) | ${entry.relatedRequirementIds.join(', ')}${entry.newRequirementCandidate ? `; ${entry.newRequirementCandidate.id}` : ''} | ${entry.nextSameInputCheck} |`), '',
  '## 신규 요구사항 후보', '',
  ...document.newRequirementCandidates.map(candidate => `- ${candidate.id}: ${candidate.title} ([공식 문서](${candidate.sourceTopic}))`), '',
  '이 검토는 공식 문서의 동작과 조건만 기록한다. IntelliJ 원본 설치본이나 Rocketbrain 설치본의 버튼·키·마우스 입력을 새로 확인하지 않았고, 소스 구현도 재판정하지 않았다. 원본·설치본 동일 입력 수락은 이번 40개 모두 **0**이다.', '',
  'Go·Python·Jupyter·Scala의 프로젝트와 편집기 흐름을 읽고 진입점과 입력·결과 분기를 별도 관찰 단계로 남겼다.', '',
  '`node scripts/build-idea-official-body-overlay-127.mjs --check`는 고유 주제·요구사항 ID·산출물 재생성을 검사한다. `--verify-live`를 더하면 현재 공식 Markdown 본문의 바이트 수와 SHA-256도 확인한다.', ''
].join('\n');
const jsonText = JSON.stringify(document, null, 2) + '\n';
const outputs = [
  [new URL('../docs/idea-official-body-review-addendum-127.json', import.meta.url), jsonText],
  [new URL('../docs/idea-official-body-review-overlay-127.md', import.meta.url), markdown]
];
for (const [file, expected] of outputs) {
  if (args.has('--write')) await writeFile(file, expected);
  else if ((await readFile(file, 'utf8')) !== expected) throw new Error(`Generated output differs: ${file.pathname}`);
}
console.log(JSON.stringify({ counts, verifiedLive: args.has('--verify-live'), checked: !args.has('--write') }));
