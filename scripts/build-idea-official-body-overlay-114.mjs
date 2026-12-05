import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const readJson = async name => JSON.parse(await readFile(new URL(`../docs/${name}.json`, import.meta.url), 'utf8'));
const canonicalUrl = slug => `https://www.jetbrains.com/help/idea/2026.3/${slug}.html`;
const normalizedUrl = url => url.replace(/\.html\.md$/u, '.html');
const rows = [
  {
    "slug": "altering-the-program-s-execution-flow",
    "group": "debugger-control",
    "ids": [
      "IDEA-076",
      "IDEA-080",
      "IDEA-081"
    ],
    "entry": "Pause a Java debug session at a breakpoint and open Frames or breakpoint properties.",
    "interaction": "Return to an earlier frame, use a non-suspending expression, force return or throw, and reload modified classes.",
    "result": "The suspended process takes the selected alternative flow or applies supported class changes.",
    "next": "Compare Frames context actions, breakpoint expression fields, Force Return/Throw and HotSwap outcomes.",
    "bytes": 9971,
    "sha": "ef234b16b7f8875e4b90fec83649f7714e7e90885f73b1d932ccbc75c8ed0724"
  },
  {
    "slug": "analyze-objects-in-the-jvm-heap",
    "group": "debugger-memory",
    "ids": [
      "IDEA-088"
    ],
    "entry": "Pause a JVM debug session and open the Memory tab.",
    "interaction": "Load classes and object counts on demand, sort/search classes, inspect instances and compare counts between stops.",
    "result": "The Memory view shows live object counts and differences for the selected class.",
    "next": "Compare Memory tab, Load classes, class/instance drilldown and two-stop difference view.",
    "bytes": 6699,
    "sha": "5a11ef82566e44cfaca4042b3c479f5e4d02dcca90e0dd7031e3405092420f5c"
  },
  {
    "slug": "analyzing-data-flow",
    "group": "static-analysis",
    "ids": [
      "IDEA-020"
    ],
    "entry": "Place the caret on an identifier and open Code > Analyze Code > Data Flow to Here or from Here.",
    "interaction": "Choose analysis scope and test-source inclusion, inspect possible values and refresh or export results.",
    "result": "The analysis view traces producers or consumers for the selected symbol.",
    "next": "Compare caret selection, to/from actions, scope dialog, result tree and export.",
    "bytes": 5489,
    "sha": "8556800406decb027295156a6089d0ee3fd85fc1a806ab59f49e5b952bad368d"
  },
  {
    "slug": "analyzing-duplicates",
    "group": "inspection",
    "ids": [
      "IDEA-039"
    ],
    "entry": "Open Editor > Inspections > Duplicated code fragment or a duplicate-analysis action.",
    "interaction": "Select profile/scope and ignore-name/value settings, then examine duplicate groups.",
    "result": "Similar fragments are highlighted or listed with navigation to their sources.",
    "next": "Compare inspection configuration, duplicate scope/settings dialog and source navigation.",
    "bytes": 12043,
    "sha": "d1fdb1d50432975224519773f2625ee310cdc56aef9a66cec890054f75b7b86d"
  },
  {
    "slug": "annotation-processors-support",
    "group": "java-build",
    "ids": [
      "IDEA-050",
      "IDEA-071"
    ],
    "entry": "Open Settings > Build, Execution, Deployment > Compiler > Annotation Processors.",
    "interaction": "Create an annotation profile, assign modules, enable processing and configure processor path or generated-source output.",
    "result": "Processor-generated sources are recognized for assigned modules after build/import.",
    "next": "Compare profile creation, module assignment, processor path/output controls and generated source roots.",
    "bytes": 5973,
    "sha": "533cb3e2c97c2bf3d36d576a591383e8dd1d55e0ef8e49de46f66bfd0ea1b303"
  },
  {
    "slug": "apply-changes-from-one-branch-to-another",
    "group": "vcs-branch",
    "ids": [
      "IDEA-093"
    ],
    "entry": "Open Git > Branches or the Branches pane in the Git tool window.",
    "interaction": "Merge, rebase, cherry-pick commits or apply selected changes/files between branches.",
    "result": "The current branch receives the selected changes; conflicts open the merge flow if needed.",
    "next": "Compare merge/rebase/cherry-pick entry, branch picker, options and conflict result.",
    "bytes": 31514,
    "sha": "cb415ccf8de920606c113f6b83fe9f76a152db4bdd48b53bcdae095bc5ef4f76"
  },
  {
    "slug": "artifacts",
    "group": "build-artifact",
    "ids": [
      "IDEA-071",
      "IDEA-072"
    ],
    "entry": "Open File > Project Structure > Artifacts.",
    "interaction": "Inspect artifact name, type, output directory and layout fields on the reference page.",
    "result": "The Artifacts page defines the artifact configuration used by Build Artifacts.",
    "next": "Compare Artifacts page controls and type/layout/output fields; use the linked procedure for creation.",
    "bytes": 1927,
    "sha": "cbf0af129c5df857362d1dfe5ad7412ec12cc6740d8e59ba58f02f1536c58880"
  },
  {
    "slug": "bookmarks",
    "group": "navigation",
    "ids": [
      "IDEA-004"
    ],
    "candidate": {
      "id": "IDEA-CAND-114-001",
      "title": "Editor and project bookmarks with mnemonic and lists"
    },
    "entry": "Place the caret on a line or select a project item and invoke Bookmark actions.",
    "interaction": "Add anonymous or mnemonic bookmarks, organize lists, navigate, rename and delete bookmarks.",
    "result": "Bookmarks appear in the Bookmarks tool window and return to their saved locations.",
    "next": "Compare line/project bookmark actions, mnemonic popup, tool window lists and branch switching.",
    "bytes": 17985,
    "sha": "de410fa4925d5b6a4d2f565efcc1fb931ac8fe44ce532081bf2273e4cef52f74"
  },
  {
    "slug": "change-class-signature-dialog",
    "group": "java-refactor",
    "ids": [
      "IDEA-029",
      "IDEA-033"
    ],
    "entry": "Select a Java class and invoke Refactor > Change Signature.",
    "interaction": "Add, remove, reorder or bound type parameters and choose Preview or Refactor.",
    "result": "The class declaration and its usages adopt the new generic signature.",
    "next": "Compare parameter table, default/bound controls, Preview and applied type arguments.",
    "bytes": 2481,
    "sha": "b90c04c38a98a9652447455fba95be40aac75af9682fc3b8aac8fbaeb6806a12"
  },
  {
    "slug": "change-signature",
    "group": "java-refactor",
    "ids": [
      "IDEA-029",
      "IDEA-033"
    ],
    "entry": "Select a class or method and invoke Refactor > Change Signature, or edit parameters in place.",
    "interaction": "Modify name, parameters, exceptions or type parameters; propagate through calls and preview changes.",
    "result": "Declarations, overriding implementations and applicable call sites update together.",
    "next": "Compare inlay hint, Ctrl+F6 dialog, propagation options, preview and call-site edits.",
    "bytes": 14451,
    "sha": "aafef164612cfad36730ec7a44a44ac22ec3b1507d8b8e97fedb1400154348a0"
  },
  {
    "slug": "class-diagram",
    "group": "project-analysis",
    "ids": [
      "IDEA-022"
    ],
    "entry": "Right-click a package in Project and choose Diagrams > Show Diagram > Java Class Diagram.",
    "interaction": "Inspect relationships, manage visible nodes and navigate from diagram elements to source.",
    "result": "The UML view displays classes and their dependencies for the chosen scope.",
    "next": "Compare diagram entry, node/edge types, filters and source navigation.",
    "bytes": 11336,
    "sha": "d4358fea0c9f5c23dd6ba8c1451ca89e26ff53af6029cac311cd3b417b8f7b80"
  },
  {
    "slug": "coding-assistance-for-rest-development",
    "group": "java-web",
    "ids": [
      "IDEA-065",
      "IDEA-102"
    ],
    "entry": "Open a REST resource method or the built-in HTTP Client editor.",
    "interaction": "Inspect MIME completion, REST annotation inspections/quick fixes and request editing.",
    "result": "The editor offers REST-specific diagnostics and HTTP request assistance.",
    "next": "Compare annotation quick fixes, MIME completion and linked HTTP Client entry.",
    "bytes": 3327,
    "sha": "2b45b9765e103d5cdef690c3165d178087b941b003e7467eca9eef695e013c79"
  },
  {
    "slug": "commit-and-push-changes",
    "group": "vcs-commit",
    "ids": [
      "IDEA-090"
    ],
    "entry": "Open the Commit tool window for a Git project.",
    "interaction": "Select files or hunks, enter a message, run checks, commit, then use Push to choose remote/branch.",
    "result": "The local commit appears in Log and is sent to the selected remote after push.",
    "next": "Compare Commit selections, partial-file staging, checks, Push dialog and Log/remote state.",
    "bytes": 32205,
    "sha": "51a7ec7dd7fbe7f37cef4a6294aef67453e2e4f9c5a3019023e47ee6bd717d3f"
  },
  {
    "slug": "commit-dialog",
    "group": "vcs-settings",
    "ids": [
      "IDEA-090"
    ],
    "entry": "Open Settings > Version Control > Commit.",
    "interaction": "Configure initial message behavior, message inspections and pre-commit checks such as formatting or tests.",
    "result": "Later commits apply the selected checks and message behavior.",
    "next": "Compare Commit settings fields and visible checks when committing a change.",
    "bytes": 3652,
    "sha": "15c2339992282a83fd7290e15332b5548aa21bdec25bbc6d14b28ce92ade9c5f"
  },
  {
    "slug": "compare-profiler-snapshots",
    "group": "profiler-analysis",
    "ids": [
      "IDEA-087"
    ],
    "entry": "Open two profiler snapshots and select one snapshot tab.",
    "interaction": "Choose Compare With Baseline and select the other snapshot.",
    "result": "Profiler views display differences between the selected snapshot and baseline.",
    "next": "Compare two-snapshot picker, baseline label and changed method metrics.",
    "bytes": 2553,
    "sha": "f905f845ad2240d9cd48b026ce7eccbab044292d0b06d2d915bf1f2695f610a8"
  },
  {
    "slug": "comparing-deployed-files-and-folders-with-their-local-versions",
    "group": "remote-deployment",
    "ids": [
      "IDEA-111"
    ],
    "entry": "Open Tools > Deployment > Browse Remote Host and select a configured server.",
    "interaction": "Compare remote and local files or folders in Diff Viewer, then synchronize selected differences.",
    "result": "The viewer shows differences and the selected transfer updates the appropriate side.",
    "next": "Compare Remote Host tree, remote/local compare actions, folder diff and synchronization controls.",
    "bytes": 13538,
    "sha": "a4e558b7938fa9997b78818b51032c32b077c75529a20a101765165c4cd95881"
  },
  {
    "slug": "comparing-file-versions",
    "group": "vcs-diff",
    "ids": [
      "IDEA-090"
    ],
    "entry": "Select a changed file in Commit or a file/folder in Project history.",
    "interaction": "Compare working content to base or select a historical revision in the Diff viewer.",
    "result": "The Diff viewer highlights changes between the chosen versions.",
    "next": "Compare base/current and history comparison entries, revision picker and diff navigation.",
    "bytes": 12237,
    "sha": "044f58913ca2d2d73cc8e97312a890aa3737a19ed03c135603a9157dd29e22f1"
  },
  {
    "slug": "comparing-files-and-folders",
    "group": "editor-diff",
    "ids": [
      "IDEA-090"
    ],
    "entry": "Select files or folders in Project, or use an active editor and comparison action.",
    "interaction": "Compare two or three files, folders, editor versus clipboard, or arbitrary text sources.",
    "result": "The Diff viewer shows side-by-side differences and navigation controls.",
    "next": "Compare file/folder/text comparison menus, three-way view and editor/clipboard entry.",
    "bytes": 15529,
    "sha": "48c9a89e1267a39b9c3ed7939ac22cc6b3c9d68ca33239a045a12cf9d870a869"
  },
  {
    "slug": "compiling-applications",
    "group": "java-build",
    "ids": [
      "IDEA-071",
      "IDEA-072"
    ],
    "entry": "Open a class or module and use Build > Recompile, Build Project or Rebuild Project.",
    "interaction": "Set compiler output paths, invoke incremental or clean build, inspect Build output and package a JAR.",
    "result": "Compiled classes or artifacts appear at configured output paths with diagnostics in Build.",
    "next": "Compare Recompile/Build/Rebuild actions, output paths, Build tool window and JAR packaging.",
    "bytes": 16939,
    "sha": "c163da1851579033092559e5186470525a351a4b5f107874127f0c2834eeadb7"
  },
  {
    "slug": "configuring-and-managing-application-server-integration",
    "group": "application-server",
    "ids": [
      "IDEA-068"
    ],
    "entry": "Open Settings > Build, Execution, Deployment > Application Servers.",
    "interaction": "Enable the application-server plugin, add a server type and select its installation directory.",
    "result": "The defined server becomes available in run/debug configurations.",
    "next": "Compare plugin enablement, server Add dialog, installation path and run configuration picker.",
    "bytes": 2338,
    "sha": "d105a038902903dad90e189edebdbe8b3e565578860b07c35d23da1acc5f9354"
  },
  {
    "slug": "content-roots",
    "group": "project-module",
    "ids": [
      "IDEA-002",
      "IDEA-071"
    ],
    "entry": "Right-click a folder in Project or open File > Project Structure > Modules.",
    "interaction": "Mark source, test, resource or excluded folders; add a content root and set package prefix or resource output path.",
    "result": "The module model and Project tree use the selected folder roles.",
    "next": "Compare Mark Directory as, Modules content-root toolbar, exclude patterns and package prefix.",
    "bytes": 12470,
    "sha": "91856953a081e99f669b297db2851cad59e8916b0ce31a6edcf52eec0434c55b"
  },
  {
    "slug": "create-a-memory-snapshot",
    "group": "profiler-memory",
    "ids": [
      "IDEA-088"
    ],
    "entry": "Open View > Tool Windows > Profiler or attach to a JVM process.",
    "interaction": "Capture a memory snapshot, open an existing hprof and change snapshot storage folder.",
    "result": "The snapshot opens in the memory analysis viewer and appears in Recent Snapshots.",
    "next": "Compare capture action, Recent Snapshots, Open Snapshot file picker and storage folder.",
    "bytes": 3048,
    "sha": "ca753882869fb3038d202ac85aed1615213b24ce6fe89f68c71e519ffaa91d43"
  },
  {
    "slug": "create-a-profiling-report",
    "group": "profiler-capture",
    "ids": [
      "IDEA-087"
    ],
    "entry": "Open the Profiler tool window or a run configuration's profiling action.",
    "interaction": "Profile a launched configuration or attach to a process, stop recording and open the snapshot.",
    "result": "A CPU or allocation snapshot is saved and opened for inspection.",
    "next": "Compare run/attach actions, recording controls, Recent Snapshots and file location.",
    "bytes": 8561,
    "sha": "a58631e0321f41cdac73327b55913609452986187dd6bdcfd5e396bcb8ce77c0"
  },
  {
    "slug": "creating-custom-inspections",
    "group": "inspection",
    "ids": [
      "IDEA-021",
      "IDEA-038"
    ],
    "entry": "Open Settings > Editor > Inspections and select an inspection profile.",
    "interaction": "Add a Structural Search inspection, configure patterns, name, tooltip and suppression ID.",
    "result": "The custom inspection appears in the profile and flags matching code.",
    "next": "Compare Add Custom Inspection flow, template editor, severity and matching diagnostic.",
    "bytes": 3726,
    "sha": "20f69c095fce157676bfbaef77296b6d48f9eb5fae1863bb8d2347fd23d6395d"
  },
  {
    "slug": "disabling-and-enabling-inspections",
    "group": "inspection",
    "ids": [
      "IDEA-037",
      "IDEA-038"
    ],
    "entry": "Open Settings > Editor > Inspections or place the caret on a highlighted issue.",
    "interaction": "Enable/disable an inspection, suppress it locally, hide highlighting while keeping fixes or change file highlighting level.",
    "result": "The affected diagnostics and context actions follow the chosen scope.",
    "next": "Compare profile checkbox, editor context action, suppression comment and highlighting-level control.",
    "bytes": 9466,
    "sha": "129be78e0d56ba4390266154992c1cce595008d39f86175516ab1cf933e97f7d"
  },
  {
    "slug": "encapsulate-fields",
    "group": "java-refactor",
    "ids": [
      "IDEA-025",
      "IDEA-033"
    ],
    "candidate": {
      "id": "IDEA-CAND-114-002",
      "title": "Encapsulate Java fields and rewrite accessors"
    },
    "entry": "Place the caret in a Java class or field and invoke Refactor > Encapsulate Fields.",
    "interaction": "Select fields and getter/setter options, choose accessor use, preview and apply.",
    "result": "Accessors are generated and selected field usages update to the chosen access pattern.",
    "next": "Compare field table, accessor options, Preview and updated Java usages.",
    "bytes": 5123,
    "sha": "62356ecbb3772bbaff0c63485aecaf75e9a3bd9e607b3cc8b6297bc86818e1c5"
  },
  {
    "slug": "keyboard-shortcuts-troubleshooting",
    "group": "keymap",
    "ids": [
      "IDEA-113"
    ],
    "entry": "Open Settings > Keymap when a shortcut does not invoke its expected action.",
    "interaction": "Check active keymap, search action mappings, inspect keyboard-layout and OS/application conflicts.",
    "result": "The cause can be narrowed to mapping, keystroke delivery or IDE processing.",
    "next": "Compare keymap search and actual keystroke behavior under the same Windows layout/context.",
    "bytes": 8844,
    "sha": "84a4cd84ebdf0ad2e66b278590a76bc80bb6bd163872734e1080c2db3b5030bb"
  },
  {
    "slug": "investigate-changes",
    "group": "vcs-history",
    "ids": [
      "IDEA-090"
    ],
    "entry": "Open the Git tool window Log tab or a file's Git history.",
    "interaction": "Navigate commits, open repository at a revision, compare commits/files and inspect blame or merge origins.",
    "result": "History and Diff views reveal when and by whom selected content changed.",
    "next": "Compare Log search, repository snapshot, file history, diff and Annotate actions.",
    "bytes": 22270,
    "sha": "0ae4ec71356561f590fb8aad2dabbf427cf946857d672bf64ea71896463b1416"
  },
  {
    "slug": "make-method-static",
    "group": "java-refactor",
    "ids": [
      "IDEA-028",
      "IDEA-033"
    ],
    "candidate": {
      "id": "IDEA-CAND-114-003",
      "title": "Make Java method or inner class static with usage updates"
    },
    "entry": "Select a Java method or inner class and invoke Refactor > Make Static.",
    "interaction": "Set refactoring options, preview changes and apply.",
    "result": "Declaration and applicable callers are rewritten for static access.",
    "next": "Compare Make Static dialog, instance-state handling, preview and caller edits.",
    "bytes": 4278,
    "sha": "99e65c67383c8ae0247b50077cf1d8b543f8e9f3796ae1a6ebca2fd92e9ff543"
  },
  {
    "slug": "manage-branches",
    "group": "vcs-branch",
    "ids": [
      "IDEA-093"
    ],
    "entry": "Open the VCS branch widget or Git tool window Branches pane.",
    "interaction": "Create, rename, favorite, group, check out, compare or delete local and remote branches.",
    "result": "Branch list, current checkout and repository state reflect the selected action.",
    "next": "Compare branch widget/pane, create/checkout dialogs, comparison and delete safeguards.",
    "bytes": 20826,
    "sha": "16c1f9b5ba2c87eb3eddd4f0af514a7c6c3077c13b2eccd61477ddd530eae31c"
  },
  {
    "slug": "mastering-keyboard-shortcuts",
    "group": "keymap",
    "ids": [
      "IDEA-113"
    ],
    "entry": "Open Settings > Keymap or use an action's shortcut hint.",
    "interaction": "Choose a predefined keymap, install/import a keymap, edit action shortcuts and learn shortcuts as work proceeds.",
    "result": "The active keymap determines which action runs for each contextual key input.",
    "next": "Compare keymap selection/import/edit flows and shortcut hints in menus/search.",
    "bytes": 12676,
    "sha": "101af7ba68836bf25e009fdc983a6d8082975085a6764266d7466109edc187fb"
  },
  {
    "slug": "profiler-intro",
    "group": "profiler-overview",
    "ids": [
      "IDEA-087",
      "IDEA-088"
    ],
    "entry": "Open View > Tool Windows > Profiler.",
    "interaction": "Identify CPU, allocation, thread and memory snapshot entry points from the overview and linked procedures.",
    "result": "The overview defines supported profiling modes; it does not itself prove a recording flow.",
    "next": "Follow the linked capture and report procedures, then compare Profiler home tabs.",
    "bytes": 3094,
    "sha": "19dc8b2facce28438067a835335d561ff5a2daed49a6879f5e66d320f06690e2"
  },
  {
    "slug": "read-the-profiling-report",
    "group": "profiler-analysis",
    "ids": [
      "IDEA-087"
    ],
    "entry": "Open a saved profiler snapshot.",
    "interaction": "Switch among Threads, Line Profiler, Flame Graph, Call Tree, Method List and Timeline; filter or focus methods.",
    "result": "The selected view exposes hotspots, callers, timing and thread context.",
    "next": "Compare snapshot tabs, flame graph interaction, Call Tree filters and method metrics.",
    "bytes": 16225,
    "sha": "436a1eda7576cd0ac88ce8dd3594958444dd3beaf6cb87fc60114c382f825e3d"
  },
  {
    "slug": "replace-constructor-with-factory-method",
    "group": "java-refactor",
    "ids": [
      "IDEA-033",
      "IDEA-034"
    ],
    "candidate": {
      "id": "IDEA-CAND-114-004",
      "title": "Replace Java constructor with factory method"
    },
    "entry": "Place the caret on a constructor and open its context actions.",
    "interaction": "Choose Replace constructor with factory method and enter the factory name.",
    "result": "A factory method is created and constructor call sites update where applicable.",
    "next": "Compare context action, inline factory name prompt and rewritten call sites.",
    "bytes": 1984,
    "sha": "99adebe089b812a416f946b3f6f38af8a423a569b9be3ce8ec4293f9da9ca0ed"
  },
  {
    "slug": "resolve-conflicts",
    "group": "vcs-merge",
    "ids": [
      "IDEA-093"
    ],
    "entry": "Open the Conflicts dialog after a merge, rebase or cherry-pick conflict.",
    "interaction": "Select Resolve Manually, apply non-conflicting changes and edit the remaining sides in the merge viewer.",
    "result": "Resolved files leave the conflict list and the VCS operation can continue.",
    "next": "Compare Conflicts dialog, three-pane merge controls, accept actions and final status.",
    "bytes": 12068,
    "sha": "a50ea35b960e88aed2ed8c479467d30432c666cab887c5836629bc1ef7b449b4"
  },
  {
    "slug": "tdd-with-intellij-idea",
    "group": "java-testing",
    "ids": [
      "IDEA-042",
      "IDEA-084",
      "IDEA-085"
    ],
    "entry": "Create a Java Gradle project through the New Project wizard.",
    "interaction": "Write a test first, run the failing test, implement production code and rerun iteratively.",
    "result": "The test runner changes from failure to passing as implementation is added.",
    "next": "Reproduce tutorial project wizard, test creation, gutter run, failure view and rerun.",
    "bytes": 13205,
    "sha": "2802014766d694d0e3d9363e2c032e9bb24dee02a0f3b3f8d20c02d647fd97ca"
  },
  {
    "slug": "tests-in-ide",
    "group": "java-testing",
    "ids": [
      "IDEA-084",
      "IDEA-085",
      "IDEA-086"
    ],
    "entry": "Read the Testing documentation index.",
    "interaction": "Follow linked Run tests, result exploration, JUnit/TestNG/Spock, coverage and TMS topics.",
    "result": "The index maps separate test workflows; it documents no single in-app result.",
    "next": "Review linked procedure bodies and compare test run/debug/results/coverage UI.",
    "bytes": 1412,
    "sha": "a01f423a95e269e2bd790ac8e93a4b43088da1176e8519942e0f1d1663421b94"
  },
  {
    "slug": "undo-changes",
    "group": "vcs-undo",
    "ids": [
      "IDEA-090"
    ],
    "entry": "Open the Commit tool window or select the latest commit in Git Log.",
    "interaction": "Revert uncommitted edits, unstage files or invoke Undo Commit on the latest local commit.",
    "result": "Working tree, index or local history returns to the selected earlier state.",
    "next": "Compare Rollback/Unstage/Undo Commit entries, confirmation dialogs and resulting status.",
    "bytes": 10073,
    "sha": "aa844556be3a63be39884646936d9c851860ff273b2726b0093d4c3be2bc5d01"
  },
  {
    "slug": "working-with-artifacts",
    "group": "build-artifact",
    "ids": [
      "IDEA-071",
      "IDEA-072"
    ],
    "entry": "Open File > Project Structure > Artifacts.",
    "interaction": "Create JAR or other artifact layout, build via Build > Build Artifacts and run/deploy the output.",
    "result": "The configured output artifact is built to its selected directory.",
    "next": "Compare artifact creation wizard, layout editor, Build Artifacts menu and generated file.",
    "bytes": 7474,
    "sha": "d520a20f2e081141de21719f4353ee290d3a0343e118cce49fac5af5965be0ba"
  },
  {
    "slug": "version-control-integration",
    "group": "vcs-overview",
    "ids": [
      "IDEA-090",
      "IDEA-095"
    ],
    "entry": "Read the Version control documentation index.",
    "interaction": "Follow links to Git setup, shortcuts and GitHub/GitLab review procedures.",
    "result": "The index identifies separate VCS workflows; it documents no single in-app result.",
    "next": "Compare the linked concrete Git and code-review procedures in their own pages.",
    "bytes": 888,
    "sha": "ec20a08a377db13d4e949b125c020c561529adf81a25dcc1e1c9d0d1c280b6eb"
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
  'idea-official-body-review-addendum-113'
];
const priorUrls = new Set();
for (const file of previousFiles) {
  const previous = await readJson(file);
  for (const row of previous.entries ?? previous.topics ?? []) priorUrls.add(normalizedUrl(row.officialUrl));
}
if (priorUrls.size !== 585) throw new Error(`Expected 585 prior unique reviewed topics, found ${priorUrls.size}.`);
const bySlug = new Map(census.topics.map(topic => [topic.slug.replace(/\.html$/u, ''), topic]));
const validIds = new Set(requirements.rows.map(row => row.id));
if (rows.length !== 40 || new Set(rows.map(row => row.slug)).size !== rows.length) throw new Error('The batch must contain 40 unique topics.');
const candidateIds = rows.flatMap(row => row.candidate ? [row.candidate.id] : []);
if (new Set(candidateIds).size !== candidateIds.length || candidateIds.some(id => !/^(?:IDEA|DG)-CAND-114-\d{3}$/u.test(id))) {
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
  '# IntelliJ 공식 본문 검토 0.114', '',
  `2026-12-05. [공식 주제 원장](idea-official-topic-census-20261205.md)의 ${counts.officialTopics}개 중 기존 고유 본문 ${counts.previousUniqueBodyReviewed}개와 겹치지 않는 **${counts.newUniqueBodyReviewed}개**를 검토했다. [항목별 기록](idea-official-body-review-addendum-114.json)은 공식 Markdown 본문 크기·SHA-256, 연결 요구사항과 화면 입력 단계를 보관한다. 누적 고유 검토는 **${counts.currentUniqueBodyReviewed}/${counts.officialTopics}**, 아직 검토 기록이 없는 주제는 **${counts.topicsWithoutRecordedBodyReview}개**다. 기존 요구사항 밖의 후보는 **${counts.newRequirementCandidates}개**다.`, '',
  '| 공식 주제 | 연결 요구사항 | 다음에 대조할 입력 |', '| --- | --- | --- |',
  ...entries.map(entry => `| [${entry.officialTitle}](${entry.officialUrl}) | ${entry.relatedRequirementIds.join(', ')}${entry.newRequirementCandidate ? `; ${entry.newRequirementCandidate.id}` : ''} | ${entry.nextSameInputCheck} |`), '',
  '## 신규 요구사항 후보', '',
  ...document.newRequirementCandidates.map(candidate => `- ${candidate.id}: ${candidate.title} ([공식 문서](${candidate.sourceTopic}))`), '',
  '이 검토는 공식 문서의 동작과 조건만 기록한다. IntelliJ 원본 설치본이나 Rocketbrain 설치본의 버튼·키·마우스 입력을 새로 확인하지 않았고, 소스 구현도 재판정하지 않았다. 원본·설치본 동일 입력 수락은 이번 40개 모두 **0**이다.', '',
  '빌드·아티팩트, Java 리팩터링, 정적 분석, 디버거·프로파일러, Git 변경 검토의 화면 입력·결과를 별도 관찰 단계로 남겼다.', '',
  '`node scripts/build-idea-official-body-overlay-114.mjs --check`는 고유 주제·요구사항 ID·산출물 재생성을 검사한다. `--verify-live`를 더하면 현재 공식 Markdown 본문의 바이트 수와 SHA-256도 확인한다.', ''
].join('\n');
const jsonText = JSON.stringify(document, null, 2) + '\n';
const outputs = [
  [new URL('../docs/idea-official-body-review-addendum-114.json', import.meta.url), jsonText],
  [new URL('../docs/idea-official-body-review-overlay-114.md', import.meta.url), markdown]
];
for (const [file, expected] of outputs) {
  if (args.has('--write')) await writeFile(file, expected);
  else if ((await readFile(file, 'utf8')) !== expected) throw new Error(`Generated output differs: ${file.pathname}`);
}
console.log(JSON.stringify({ counts, verifiedLive: args.has('--verify-live'), checked: !args.has('--write') }));
