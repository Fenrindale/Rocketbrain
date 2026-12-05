import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const readJson = async name => JSON.parse(await readFile(new URL(`../docs/${name}.json`, import.meta.url), 'utf8'));
const canonicalUrl = slug => `https://www.jetbrains.com/help/idea/2026.3/${slug}.html`;
const normalizedUrl = url => url.replace(/\.html\.md$/u, '.html');
const rows = [
  {
    "slug": "accessibility",
    "group": "ui-accessibility",
    "ids": [
      "IDEA-001",
      "IDEA-113"
    ],
    "candidate": {
      "id": "IDEA-CAND-116-001",
      "title": "Screen reader, keyboard access and visual accessibility settings"
    },
    "entry": "Open Settings > Appearance & Behavior > Accessibility or respond to the first-run screen-reader prompt.",
    "interaction": "Enable screen-reader support, navigate controls by keyboard, set sound signals and adjust UI zoom/contrast.",
    "result": "IDE controls expose accessible navigation and feedback according to the selected settings.",
    "next": "Compare first-run prompt, Accessibility page, focus order, screen-reader labels and visual controls.",
    "bytes": 21520,
    "sha": "36e0e6988c50f966945b12f62a5074745f5b1dd5b218264951a0596b12f4be7a"
  },
  {
    "slug": "absolute-path-variables",
    "group": "project-settings",
    "ids": [
      "IDEA-071",
      "IDEA-073"
    ],
    "candidate": {
      "id": "IDEA-CAND-116-002",
      "title": "Global path variables and unresolved-variable prompt"
    },
    "entry": "Open Settings > Appearance & Behavior > Path Variables.",
    "interaction": "Add a named absolute path, reference it as $name$ in supported project/run/tool fields and handle unresolved-variable prompts.",
    "result": "Project configuration retains the variable name while each machine supplies its own path.",
    "next": "Compare add/edit/ignore fields, unresolved-variable prompt and value substitution in a run configuration.",
    "bytes": 3702,
    "sha": "e921631905be32c054fcbd96719b8eb91498f2a41bea6888120f0b8d7695e3f3"
  },
  {
    "slug": "adding-support-for-frameworks-and-technologies",
    "group": "project-import",
    "ids": [
      "IDEA-068",
      "IDEA-071"
    ],
    "entry": "Select a module in Project (Alt+1), then Find Action > Add Framework Support, or open File > Project Structure > Modules.",
    "interaction": "Choose a framework facet, configure its library and optionally exclude framework auto-detection under Facets.",
    "result": "The native-builder module gains framework-specific configuration and UI.",
    "next": "Compare Add Framework Support dialog, facet list, dependency prompt and auto-detection settings; use build files for Maven/Gradle projects.",
    "bytes": 4727,
    "sha": "e17140f06b361d5aef7a7ba685da89fa8c77edcbb4b1cb2ea7dece7dc4155a10"
  },
  {
    "slug": "activity-monitor",
    "group": "ide-diagnostics",
    "ids": [
      "IDEA-001"
    ],
    "candidate": {
      "id": "IDEA-CAND-116-003",
      "title": "Activity Monitor CPU usage window"
    },
    "entry": "Open Help > Diagnostic Tools > Activity Monitor.",
    "interaction": "Inspect CPU percentages attributed to IDE subsystems and plugins.",
    "result": "The Activity Monitor window sorts current consumers by CPU use.",
    "next": "Compare menu path, column labels, sorting and status-bar background-process relation.",
    "bytes": 1065,
    "sha": "1061ff044b3e48350006764eab23ca8d50f34bb0d7d247131d689eb8fd27b576"
  },
  {
    "slug": "code-editor-tips-and-ref-db-tools-and-sql",
    "group": "sql-editor-ui",
    "ids": [
      "DG-031",
      "DG-040",
      "DG-051",
      "DG-058",
      "DG-096"
    ],
    "entry": "Open a SQL query console or file and use its editor context menu and toolbar.",
    "interaction": "Change supported dialect, show Local History, reformat scoped SQL, Select In, inspect console path and edit INSERT values as a table.",
    "result": "The SQL editor or data view responds to each context-specific action.",
    "next": "Compare editor context menu/toolbar, dialect branch, Reformat scope, Local History and INSERT-table editor.",
    "bytes": 12994,
    "sha": "589e37cf22a81ac849f2fbff5afb81c37dc2a76c6a0bc84326467a1f4f006ced"
  },
  {
    "slug": "configuring-third-party-tools",
    "group": "external-tools",
    "ids": [
      "IDEA-073",
      "IDEA-101"
    ],
    "candidate": {
      "id": "IDEA-CAND-116-004",
      "title": "Configurable local and SSH external tools with context macros"
    },
    "entry": "Open Settings > Tools > External Tools.",
    "interaction": "Register local or SSH command, use context macros for arguments/working directory, and invoke it from Tools, context menu, shortcut or Before launch.",
    "result": "The tool executes with the configured context and optional console output.",
    "next": "Compare Add External Tool form, macro picker, Tools/context menu entry, shortcut and run-configuration hook.",
    "bytes": 9662,
    "sha": "32e84f50a7518d8317433340418762ff45ad0403ea77b6f6f3f79c1ae52d60fc"
  },
  {
    "slug": "dsm-analysis",
    "group": "project-analysis",
    "ids": [
      "IDEA-023"
    ],
    "entry": "Enable the Dependency Structure Matrix plugin and invoke dependency analysis for selected project scope.",
    "interaction": "Inspect matrix cells and cycles, select dependencies and navigate to affected source.",
    "result": "The DSM tool window visualizes dependency directions and cyclic groups.",
    "next": "Compare DSM entry, scope, matrix legend/cycles and source navigation.",
    "bytes": 6876,
    "sha": "650ac13678eafa2f978de1990916be224882400ca9348a29e283e3bf9dc547ba"
  },
  {
    "slug": "editing-csv-and-tsv-files",
    "group": "dsv-editor",
    "ids": [
      "DG-065",
      "DG-069",
      "DG-072"
    ],
    "candidate": {
      "id": "IDEA-CAND-116-005",
      "title": "Local CSV/TSV Data tab with format configuration and cell editing"
    },
    "entry": "Open a CSV or TSV file and choose the Data tab at the lower left of its editor.",
    "interaction": "Set delimiter/quote/encoding in Configure CSV Format, edit table cells and extract data.",
    "result": "The tabular representation writes changes back to the local DSV file.",
    "next": "Compare Text/Data switch, format dialog preview, editable grid, save and extract actions.",
    "bytes": 12227,
    "sha": "d8b9971d7662d164fa35e4646ddb782cb27f94fdaf6593f3a4a3f2eee427895b"
  },
  {
    "slug": "encoding",
    "group": "editor-status",
    "ids": [
      "IDEA-001",
      "IDEA-113"
    ],
    "entry": "Open a file and click File Encoding in the status bar, or File > File Properties > File Encoding.",
    "interaction": "Choose viewing encoding or set global/project/file encodings under Settings > Editor > File Encodings.",
    "result": "The editor interprets and stores the file using the chosen encoding policy.",
    "next": "Compare status widget menu, File Properties route, settings hierarchy and reopen result for a non-UTF-8 file.",
    "bytes": 4392,
    "sha": "d6c6f8a2a9416fd44acbde9063ce8dac025c8fb6fe44413f7ab67e05b9418344"
  },
  {
    "slug": "file-template-variables",
    "group": "file-template",
    "ids": [
      "IDEA-014"
    ],
    "entry": "Open Settings > Editor > File and Code Templates and edit a file template.",
    "interaction": "Use predefined or custom $variables$ in body/file name, then create a file from the template.",
    "result": "The generated file substitutes built-in values or prompts for custom values.",
    "next": "Compare template editor, variable syntax, New File prompt and generated name/body.",
    "bytes": 4718,
    "sha": "49964caa1b2bb76b1271b1e906a7b28cc38bbd25858184b6dca37c49b5d35ecb"
  },
  {
    "slug": "getting-help",
    "group": "help-ui",
    "ids": [
      "IDEA-001"
    ],
    "entry": "Open Help > Help, invoke Context Help in a dialog or click its help icon.",
    "interaction": "Open online documentation or the optional offline Help plugin; use support links from Help.",
    "result": "Contextual or general assistance opens for the selected IDE area.",
    "next": "Compare Help menu, context help key/icon and destination for a specific dialog.",
    "bytes": 4709,
    "sha": "d85a46e77bf3ac56bae0abd495f557862deb72e03866ac0f7420ea0f78172333"
  },
  {
    "slug": "http-client-in-product-code-editor",
    "group": "http-editor",
    "ids": [
      "IDEA-102"
    ],
    "entry": "Create an HTTP Request scratch file with Ctrl+Alt+Shift+Insert or a project .http/.rest file.",
    "interaction": "Compose requests with completion, run from gutter, use environments/scripts and inspect response/history panes.",
    "result": "The HTTP Client sends the selected request and displays response data and history.",
    "next": "Compare New HTTP scratch/file, gutter run, environment popup, response tabs, history and named-request actions.",
    "bytes": 64158,
    "sha": "13141351191c7b7770c54baa3fdd71830ef8a7961da73c7090c9e7b98990be71"
  },
  {
    "slug": "ide-scripting-console",
    "group": "ide-scripting",
    "ids": [
      "IDEA-117"
    ],
    "candidate": {
      "id": "IDEA-CAND-116-006",
      "title": "IDE Scripting Console for automation scripts"
    },
    "entry": "Use Find Action and choose IDE Scripting Console.",
    "interaction": "Select a supported JSR-223 language, write a script using IDE APIs and execute it in the console.",
    "result": "Script output and any IDE changes appear in the console/project.",
    "next": "Compare Find Action route, language selector, run control and console output.",
    "bytes": 3041,
    "sha": "e62d7c37ae4ca07c2a113cee1b56e0f38f5f6d7425ba4b92d848e7f2537adab7"
  },
  {
    "slug": "indentation",
    "group": "editor-style",
    "ids": [
      "IDEA-010",
      "IDEA-113"
    ],
    "entry": "Open a code file and click the Indentation widget in the status bar, or Settings > Editor > Code Style.",
    "interaction": "Set language-specific tab/space sizes, automatic indent detection and indent guides.",
    "result": "The widget and editor layout reflect the active language or EditorConfig rule.",
    "next": "Compare status widget popup, code-style settings, detected indent override and guide visibility.",
    "bytes": 7017,
    "sha": "d2503f418a499a508ab90ee27cc5269081fe212719c68e0d8dc05a9af267e81f"
  },
  {
    "slug": "managing-changelists",
    "group": "vcs-changelist",
    "ids": [
      "IDEA-091"
    ],
    "entry": "Open the Commit tool window and its Changes list.",
    "interaction": "Create, rename, activate or delete changelists and move selected files or hunks between them.",
    "result": "Uncommitted changes are grouped under the chosen changelists for separate commits.",
    "next": "Compare default/Unversioned groups, New Changelist dialog, active list and Move to Another Changelist.",
    "bytes": 4855,
    "sha": "4cb4a32b333b961900280a56ecec0b2f1e647d623a627afc7d257f4349954741"
  },
  {
    "slug": "invalidate-caches",
    "group": "ide-recovery",
    "ids": [
      "IDEA-071"
    ],
    "entry": "Open File > Invalidate Caches.",
    "interaction": "Select optional cache/history handling, then choose Invalidate and Restart or Just Restart.",
    "result": "Caches for this IDE version are removed on restart when invalidation is chosen.",
    "next": "Compare dialog options, Invalidate and Restart versus Just Restart, and subsequent indexing.",
    "bytes": 3673,
    "sha": "2fdb238b9c3181ac908058113bfa0499f69b1eb338262327d358808396367de9"
  },
  {
    "slug": "spock",
    "group": "java-testing",
    "ids": [
      "IDEA-047",
      "IDEA-084",
      "IDEA-085"
    ],
    "entry": "Create a Java/Groovy Gradle project and add Spock dependencies.",
    "interaction": "Write a Spock specification, run from gutter or test action and inspect result tree.",
    "result": "The runner reports passing/failing feature methods and related assertion output.",
    "next": "Reproduce project wizard, Gradle setup, specification gutter icon and test result view.",
    "bytes": 9788,
    "sha": "aca64a4064583954f15680d4ab8126e7a374308f727b1d6f880dc4b1ae278e23"
  },
  {
    "slug": "junit",
    "group": "java-testing",
    "ids": [
      "IDEA-084",
      "IDEA-085"
    ],
    "entry": "Create a Java project with Maven, Gradle or native builder and add JUnit.",
    "interaction": "Generate or write a test, use the test gutter Run action and inspect failures or rerun.",
    "result": "The Test Runner displays execution status and failure details for the selected JUnit tests.",
    "next": "Compare each build-system setup, test-generation dialog, gutter run and failure diff.",
    "bytes": 16577,
    "sha": "2d5794fcae5e428ba39d965e6b1a25f3562790369f3c6c9b692a44ba068bbeeb"
  },
  {
    "slug": "language-servers",
    "group": "language-integration",
    "ids": [
      "IDEA-007",
      "IDEA-114"
    ],
    "candidate": {
      "id": "IDEA-CAND-116-007",
      "title": "User-configured LSP language server connections and status"
    },
    "entry": "Open Settings > Languages & Frameworks > Language Servers.",
    "interaction": "Add server command and file mappings, inspect Language Services status widget/Services and restart or disable a server.",
    "result": "Mapped files receive capabilities supplied by the active language server.",
    "next": "Compare Add server form, file association, status widget, Services node and restart/disable action.",
    "bytes": 10906,
    "sha": "a52230f405900e62be995bcb89b3edc51928afacde103ee269eb3a6dde9332d5"
  },
  {
    "slug": "managing-tasks-and-context",
    "group": "vcs-task-context",
    "ids": [
      "IDEA-091"
    ],
    "entry": "Install Issue Trackers plugin and open task actions or Settings > Tools > Tasks.",
    "interaction": "Connect an issue tracker, switch tasks, associate changelists and restore saved work context.",
    "result": "Task context and related change grouping follow the active task.",
    "next": "Compare issue-server dialog, task popup, context switch and changelist linkage.",
    "bytes": 15620,
    "sha": "6817bd680b37cc22eb224490ba3c6f7de2cecea02c8defdd96fc3639e29d4ff0"
  },
  {
    "slug": "running-injected-sql-statements",
    "group": "java-sql-injection",
    "ids": [
      "IDEA-059",
      "IDEA-119",
      "DG-042"
    ],
    "entry": "Place the caret inside a Java string or annotation holding SQL and invoke the intention menu.",
    "interaction": "Inject SQL manually or use framework auto-detection, open Edit SQL Fragment, choose dialect/source and configure injection rules.",
    "result": "The dedicated fragment editor offers SQL completion, inspections and formatting using the resolved dialect.",
    "next": "Compare injection intention, Edit Fragment popup/editor, dialect priority from Spring/JPA/data sources and Uninject action.",
    "bytes": 5879,
    "sha": "4082e7fa4b70257d2cfc23b8ab08b3a2b1cf1b08077525b9a146f6ce1477a2b5"
  },
  {
    "slug": "pull-members-up-dialog",
    "group": "java-refactor-ui",
    "ids": [
      "IDEA-032",
      "IDEA-033"
    ],
    "entry": "Select a member and choose Refactor > Pull Members Up.",
    "interaction": "Choose superclass/interface, selected members, Make abstract and JavaDoc handling.",
    "result": "The selected members move to the destination with chosen abstract/documentation behavior.",
    "next": "Compare destination selector, member table, abstract/JavaDoc controls and Preview.",
    "bytes": 1080,
    "sha": "77ccf3d85bbdcb282f20a32de30a39a9803628d477577c0caddf8ac54abb8ccb"
  },
  {
    "slug": "pull-members-up",
    "group": "java-refactor",
    "ids": [
      "IDEA-032",
      "IDEA-033"
    ],
    "entry": "Select a class or member and open Refactor > Pull Members Up or Push Members Down.",
    "interaction": "Choose destination and members in the applicable dialog, then refactor or preview.",
    "result": "Members relocate along the class/interface hierarchy and usages remain valid where supported.",
    "next": "Compare both menu entries, destination choices, conflict/preview and rewritten declarations/usages.",
    "bytes": 2707,
    "sha": "112202927ed6bb4c087184b049d2f5ea2309a7be46477adcbaf029deab4e0974"
  },
  {
    "slug": "push-members-down-dialog",
    "group": "java-refactor-ui",
    "ids": [
      "IDEA-032",
      "IDEA-033"
    ],
    "entry": "Select a superclass member and choose Refactor > Push Members Down.",
    "interaction": "Select members for immediate subclasses, Keep abstract and JavaDoc handling.",
    "result": "Members appear in direct subclasses/interfaces with the chosen source abstraction.",
    "next": "Compare member checklist, Keep abstract, JavaDoc and resulting hierarchy.",
    "bytes": 804,
    "sha": "82c3a76754de2011ed4c15125693685fc49ac80650ffc737b06f20de20a4b810"
  },
  {
    "slug": "read-the-memory-snapshot",
    "group": "profiler-memory",
    "ids": [
      "IDEA-088"
    ],
    "entry": "Open a captured or external hprof from the Profiler tool window.",
    "interaction": "Sort classes by live count, shallow/retained size, inspect objects and navigate reference paths.",
    "result": "The snapshot view reveals memory retention and candidate leak roots.",
    "next": "Compare class table, Object view, retained-size metrics, reference navigation and filters.",
    "bytes": 5361,
    "sha": "1d5f090918ca9a7d593c17f2c65b7573ee0557442fc1e437bf7ea3e222b25224"
  },
  {
    "slug": "run-targets",
    "group": "remote-execution",
    "ids": [
      "IDEA-073",
      "IDEA-075",
      "IDEA-096"
    ],
    "candidate": {
      "id": "IDEA-CAND-116-008",
      "title": "Run/debug target environments for SSH, Docker and Compose"
    },
    "entry": "Open Run > Edit Configurations and select a supported run/debug configuration.",
    "interaction": "Add a target environment and runtime (such as JDK or Maven), then run, debug, profile or measure coverage on SSH/Docker/Compose.",
    "result": "The configuration launches in the chosen target and shows output in IDE tool windows.",
    "next": "Compare target selector, SSH/Docker/Compose setup, runtime mapping and run/debug/coverage result.",
    "bytes": 13798,
    "sha": "e26c6ac38c0672325731b262c3a1334e62a96400b9d576da60057455904747ef"
  },
  {
    "slug": "running-applications",
    "group": "run-ui",
    "ids": [
      "IDEA-073",
      "IDEA-074"
    ],
    "entry": "Open a main() class and click its gutter Run icon, use Current File on the toolbar or select a configuration in the Run widget.",
    "interaction": "Run with Shift+F10, choose another configuration with Alt+Shift+F10, modify options, rerun, pause or stop.",
    "result": "The app launches and the Run tool window shows output, errors and process state.",
    "next": "Compare gutter, Current File and Run widget routes, configuration popup, Shift+F10/Alt+Shift+F10, Stop and output.",
    "bytes": 12359,
    "sha": "cab2e3b90c89f35aafcf69ca73d4457e113745490530c494751732987e074cd2"
  },
  {
    "slug": "saving-and-reverting-changes",
    "group": "editor-save",
    "ids": [
      "IDEA-013",
      "IDEA-113"
    ],
    "entry": "Open Settings > Appearance & Behavior > System Settings or use File > Save All.",
    "interaction": "Configure autosave on focus/idle and Actions on Save; use Edit > Undo for recent edits, Local History for older edits, or VCS history.",
    "result": "Modified files save on configured triggers and selected changes can be restored.",
    "next": "Compare autosave settings, Save All, Actions on Save, Edit > Undo and Local History.",
    "bytes": 7417,
    "sha": "74f56bab25c4d87560649e5f3d360a0d0c653cca23e1d0d376e0a6f8d41b36da"
  },
  {
    "slug": "shelving-and-unshelving-changes",
    "group": "vcs-shelf",
    "ids": [
      "IDEA-092"
    ],
    "entry": "Select local changes in Commit or open the Git Shelf/Stash views.",
    "interaction": "Shelve selected files or stash changes, then unshelve/unstash or combine the tabs in settings.",
    "result": "The chosen changes leave or return to the working tree and remain listed for later recovery.",
    "next": "Compare Shelve dialog, Shelf/Stash tabs, partial selection, Unshelve and combined-tab setting.",
    "bytes": 23880,
    "sha": "15d0770cc4ce6dc037553d82041a858f8fbbbf9386b6b3fbb1a2560cf4ea8238"
  },
  {
    "slug": "shared-indexes",
    "group": "project-index",
    "ids": [
      "IDEA-071"
    ],
    "entry": "Open Settings > Plugins for Shared Indexes and project index configuration.",
    "interaction": "Enable shared JDK/project indexes, configure download/storage access and invalidate downloaded indexes if needed.",
    "result": "Available shared indexes are reused during project analysis instead of rebuilding everything locally.",
    "next": "Compare plugin/settings entry, index download status, fallback analysis and invalidation action.",
    "bytes": 17589,
    "sha": "5ab0b5ad4afe1cc834fac76d4a3e572dcd881115bca0cde9c809500e7977ccef"
  },
  {
    "slug": "share-file-templates",
    "group": "file-template",
    "ids": [
      "IDEA-014",
      "IDEA-112"
    ],
    "entry": "Open Settings > Editor > File and Code Templates > Scheme, or Backup and Sync > Configure what to sync.",
    "interaction": "Choose Default versus Project scope and sync Code settings or commit .idea/fileTemplates with project settings.",
    "result": "Templates become available across IDE instances or collaborators according to chosen scope.",
    "next": "Compare Scheme selector, Backup and Sync Code checkbox, project template files and New File menu.",
    "bytes": 3362,
    "sha": "91fa97c16120b22de8e5418ca1f43b534177ddc07bd4d8b486a6a3676059c2f4"
  },
  {
    "slug": "spellchecking",
    "group": "editor-proofreading",
    "ids": [
      "IDEA-038"
    ],
    "candidate": {
      "id": "IDEA-CAND-116-009",
      "title": "Spelling inspection, dictionaries and quick-fix popup"
    },
    "entry": "Open Settings > Editor > Natural Languages > Spelling or place the caret on a misspelled word.",
    "interaction": "Use the intention menu to correct/add/ignore a word, configure dictionaries and the Spelling inspection.",
    "result": "Identifier, string, comment and commit-message typos are highlighted or accepted per dictionary.",
    "next": "Compare underline and Alt+Enter suggestions, dictionary action, Spelling settings and inspection toggle.",
    "bytes": 13059,
    "sha": "4f3496d93586a6b290b0b69b32dc0da333c86c8aaf019e405d9f5b6faa1ebec6"
  },
  {
    "slug": "tutorial-work-with-structural-search-and-replace",
    "group": "structural-search",
    "ids": [
      "IDEA-021",
      "IDEA-038"
    ],
    "entry": "Open Edit > Find > Search Structurally.",
    "interaction": "Select Java > Class-based > All Fields of a Class, add constraints, inspect Find results and turn pattern into an inspection.",
    "result": "Matching field declarations appear in Find and custom inspection reports future matches.",
    "next": "Reproduce template selection, constraint editor, Find tool-window hits and inspection creation.",
    "bytes": 10634,
    "sha": "46699b9c8cff8c958328141176ab5327f7e7ca7c1adeedc212355f9611d026e9"
  },
  {
    "slug": "templates-with-multiple-files",
    "group": "file-template",
    "ids": [
      "IDEA-014"
    ],
    "entry": "Open Settings > Editor > File and Code Templates > Files.",
    "interaction": "Create a parent template, add child templates with shared variables and create a file from the parent.",
    "result": "The action generates the parent and related child files together.",
    "next": "Compare Add Child Template button, variable prompt and resulting file set.",
    "bytes": 5614,
    "sha": "13b984f1fd4a7f1ea5fb2ea0f416f664103c6753567e22ba5675b49db02d1b6f"
  },
  {
    "slug": "tutorial-create-a-live-template-with-variables",
    "group": "editor-template",
    "ids": [
      "IDEA-009",
      "IDEA-053"
    ],
    "entry": "Open a Spring project such as PetClinic and Settings > Editor > Live Templates.",
    "interaction": "Create a Java live template with variables/functions, then type its abbreviation and expand in the editor.",
    "result": "A parameterized Java class/code body appears with editable or calculated placeholders.",
    "next": "Compare template editor, context selector, variable table, abbreviation popup and expanded code.",
    "bytes": 5295,
    "sha": "340ca9256e7574f1b5cd23ba9f7abf62bb2e2d8a9eda236a822b7d85d6a1094e"
  },
  {
    "slug": "using-language-injections",
    "group": "language-injection",
    "ids": [
      "IDEA-119",
      "DG-042"
    ],
    "entry": "Place the caret inside a string, tag or attribute and invoke the intention action.",
    "interaction": "Choose Inject language or reference, edit the fragment in a dedicated editor, persist via annotation/comment or Settings > Editor > Language Injections.",
    "result": "The injected fragment receives language-specific completion, diagnostics and navigation.",
    "next": "Compare temporary/persistent injection popup, Edit Fragment, settings rule scope and Uninject action.",
    "bytes": 14081,
    "sha": "539c521952a897209e48236491163250c99123d7d0fc771f1a58bacdda10ef76"
  },
  {
    "slug": "using-file-watchers",
    "group": "external-build",
    "ids": [
      "IDEA-072",
      "IDEA-114"
    ],
    "candidate": {
      "id": "IDEA-CAND-116-010",
      "title": "File Watcher external tool trigger and inline error feedback"
    },
    "entry": "Install File Watchers plugin and open Settings > Tools > File Watchers.",
    "interaction": "Add a predefined/custom watcher, map file type and arguments, enable on change/save and inspect watcher problems.",
    "result": "The external command runs after matching file changes and reports output or editor diagnostics.",
    "next": "Compare watcher template/form, scope/file mask, trigger, output path and problems inspection.",
    "bytes": 32695,
    "sha": "25e35c03e60be9e628838dd1456ebba5389f93749a129223e8688c915ded4274"
  },
  {
    "slug": "working-with-the-ide-features-from-command-line",
    "group": "ide-cli",
    "ids": [
      "IDEA-101"
    ],
    "candidate": {
      "id": "IDEA-CAND-116-011",
      "title": "Application command-line launcher for open, diff, merge, format and inspect"
    },
    "entry": "Invoke the standalone IDE launcher or Toolbox-generated shell script from a terminal.",
    "interaction": "Pass file/project, diff, merge, format or inspect commands and options.",
    "result": "The requested IDE window or headless operation runs with the supplied arguments.",
    "next": "Compare launcher availability, open-file routing, diff/merge windows and formatter/inspector exit output.",
    "bytes": 11488,
    "sha": "2d9670c7daf91fb3bc1018f64a15b7d03fdfdf5516cb1285ab240ab25f1bb46f"
  },
  {
    "slug": "using-patches",
    "group": "vcs-patch",
    "ids": [
      "IDEA-090",
      "IDEA-092"
    ],
    "entry": "Select files or a changelist in Commit and choose Create Patch from Local Changes.",
    "interaction": "Choose changes, patch file/clipboard and base path; later Apply Patch and resolve conflicts.",
    "result": "Changes can be transferred as a patch and applied to another working tree.",
    "next": "Compare patch creation dialog, file/clipboard branch, Apply Patch preview and conflict resolution.",
    "bytes": 7084,
    "sha": "17a60e06a6f4bfdaaeefa66b243c5ad9287060bbd3565402028500aef1a8db12"
  },
  {
    "slug": "working-offline",
    "group": "ide-offline",
    "ids": [
      "IDEA-071",
      "IDEA-114"
    ],
    "candidate": {
      "id": "IDEA-CAND-116-012",
      "title": "Offline IDE operation across help, plugins, build tools and project analysis"
    },
    "entry": "Open an IDE project without Internet access and use documented offline settings or cached resources.",
    "interaction": "Use offline help/docs, existing plugin artifacts and Maven/Gradle offline modes while noting update and issue-tracker limits.",
    "result": "Locally available editor/build features work with cached resources and unavailable network features report limits.",
    "next": "Compare Help, plugin installation, dependency resolution, Gradle/Maven offline toggles and project diagnostics without network.",
    "bytes": 10351,
    "sha": "5d564183d72201c7abb0f5d4dd44b1e2d81f33f3ffc95daa753a550ece64339b"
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
  'idea-official-body-review-addendum-115'
];
const priorUrls = new Set();
for (const file of previousFiles) {
  const previous = await readJson(file);
  for (const row of previous.entries ?? previous.topics ?? []) priorUrls.add(normalizedUrl(row.officialUrl));
}
if (priorUrls.size !== 665) throw new Error(`Expected 665 prior unique reviewed topics, found ${priorUrls.size}.`);
const bySlug = new Map(census.topics.map(topic => [topic.slug.replace(/\.html$/u, ''), topic]));
const validIds = new Set(requirements.rows.map(row => row.id));
if (rows.length !== 40 || new Set(rows.map(row => row.slug)).size !== rows.length) throw new Error('The batch must contain 40 unique topics.');
const candidateIds = rows.flatMap(row => row.candidate ? [row.candidate.id] : []);
if (new Set(candidateIds).size !== candidateIds.length || candidateIds.some(id => !/^(?:IDEA|DG)-CAND-116-\d{3}$/u.test(id))) {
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
  '# IntelliJ 공식 본문 검토 0.116', '',
  `2026-12-05. [공식 주제 원장](idea-official-topic-census-20261205.md)의 ${counts.officialTopics}개 중 기존 고유 본문 ${counts.previousUniqueBodyReviewed}개와 겹치지 않는 **${counts.newUniqueBodyReviewed}개**를 검토했다. [항목별 기록](idea-official-body-review-addendum-116.json)은 공식 Markdown 본문 크기·SHA-256, 연결 요구사항과 화면 입력 단계를 보관한다. 누적 고유 검토는 **${counts.currentUniqueBodyReviewed}/${counts.officialTopics}**, 아직 검토 기록이 없는 주제는 **${counts.topicsWithoutRecordedBodyReview}개**다. 기존 요구사항 밖의 후보는 **${counts.newRequirementCandidates}개**다.`, '',
  '| 공식 주제 | 연결 요구사항 | 다음에 대조할 입력 |', '| --- | --- | --- |',
  ...entries.map(entry => `| [${entry.officialTitle}](${entry.officialUrl}) | ${entry.relatedRequirementIds.join(', ')}${entry.newRequirementCandidate ? `; ${entry.newRequirementCandidate.id}` : ''} | ${entry.nextSameInputCheck} |`), '',
  '## 신규 요구사항 후보', '',
  ...document.newRequirementCandidates.map(candidate => `- ${candidate.id}: ${candidate.title} ([공식 문서](${candidate.sourceTopic}))`), '',
  '이 검토는 공식 문서의 동작과 조건만 기록한다. IntelliJ 원본 설치본이나 Rocketbrain 설치본의 버튼·키·마우스 입력을 새로 확인하지 않았고, 소스 구현도 재판정하지 않았다. 원본·설치본 동일 입력 수락은 이번 40개 모두 **0**이다.', '',
  '접근성·프로젝트 설정, SQL·HTTP 편집, Java 테스트·리팩터링, 실행·저장·VCS 화면의 입력·결과를 별도 관찰 단계로 남겼다.', '',
  '`node scripts/build-idea-official-body-overlay-116.mjs --check`는 고유 주제·요구사항 ID·산출물 재생성을 검사한다. `--verify-live`를 더하면 현재 공식 Markdown 본문의 바이트 수와 SHA-256도 확인한다.', ''
].join('\n');
const jsonText = JSON.stringify(document, null, 2) + '\n';
const outputs = [
  [new URL('../docs/idea-official-body-review-addendum-116.json', import.meta.url), jsonText],
  [new URL('../docs/idea-official-body-review-overlay-116.md', import.meta.url), markdown]
];
for (const [file, expected] of outputs) {
  if (args.has('--write')) await writeFile(file, expected);
  else if ((await readFile(file, 'utf8')) !== expected) throw new Error(`Generated output differs: ${file.pathname}`);
}
console.log(JSON.stringify({ counts, verifiedLive: args.has('--verify-live'), checked: !args.has('--write') }));
