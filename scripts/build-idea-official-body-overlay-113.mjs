import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const readJson = async name => JSON.parse(await readFile(new URL(`../docs/${name}.json`, import.meta.url), 'utf8'));
const canonicalUrl = slug => `https://www.jetbrains.com/help/idea/2026.3/${slug}.html`;
const normalizedUrl = url => url.replace(/\.html\.md$/u, '.html');
const rows = [
  {
    "slug": "creating-and-managing-modules",
    "group": "project-module",
    "ids": [
      "IDEA-002",
      "IDEA-071"
    ],
    "entry": "Open the Project tool window and select the project or a module, then use New > Module or Project Structure > Modules.",
    "interaction": "Create a module with its language, build system, JDK and content root; group modules in the Project tree.",
    "result": "The module appears as a project node with its own roots and settings.",
    "next": "Compare New Module wizard fields, module creation, grouping and Project Structure result.",
    "bytes": 9837,
    "sha": "21ebfbb20d217c84fdf764c3186857ea8bc1fccab894d0ff4a0971f8f59e9ac2"
  },
  {
    "slug": "working-with-module-dependencies",
    "group": "project-module",
    "ids": [
      "IDEA-023",
      "IDEA-071"
    ],
    "entry": "Open File > Project Structure > Modules > Dependencies for a selected module.",
    "interaction": "Add or remove module and library dependencies, adjust their order and select a dependency scope.",
    "result": "The Dependencies list changes and the module classpath follows its order and scope.",
    "next": "Compare Dependencies tab, add/remove, ordering, scope selector and classpath effect.",
    "bytes": 6572,
    "sha": "cd432e87b9f4591db0b47643860abb3868f10a7617a9e900f8d782bd364a6c42"
  },
  {
    "slug": "unloading-modules",
    "group": "project-module",
    "ids": [
      "IDEA-002",
      "IDEA-071"
    ],
    "entry": "Open the Project tool window and the module load/unload controls.",
    "interaction": "Unload selected modules and configure automatic load/unload behavior for newly added modules.",
    "result": "Unloaded modules leave the active project model while their files remain on disk.",
    "next": "Compare unload action, unloaded indicator, auto-load setting and reloading.",
    "bytes": 4884,
    "sha": "47fda352af540f49f204d24f065cb56c39f8717254776c075a9f0b51fc136f7b"
  },
  {
    "slug": "create-jar-from-modules-dialog",
    "group": "build-artifact",
    "ids": [
      "IDEA-071",
      "IDEA-072"
    ],
    "candidate": {
      "id": "IDEA-CAND-113-001",
      "title": "JAR artifact wizard from modules with dependencies"
    },
    "entry": "Open File > Project Structure > Artifacts > Add > JAR > From modules with dependencies.",
    "interaction": "Choose module, main class, library JAR handling and META-INF/MANIFEST.MF directory.",
    "result": "An artifact configuration is created with the selected manifest and dependency layout.",
    "next": "Compare the artifact wizard fields and generated JAR configuration.",
    "bytes": 2098,
    "sha": "4751eb888f608b9f35b061efd909a8f33410d7971576b37e143193cb7cdcad4e"
  },
  {
    "slug": "module-dependency-diagram",
    "group": "project-analysis",
    "ids": [
      "IDEA-023"
    ],
    "entry": "Open a module dependency diagram from the project or diagram action.",
    "interaction": "Focus nodes, neighbors or paths, find cycles, group clusters and navigate from a diagram node to source.",
    "result": "The graph shows module relationships and supports source navigation.",
    "next": "Compare diagram entry, dependency edges, filters, cycles and node-to-source navigation.",
    "bytes": 21824,
    "sha": "e8c1553d915c0e5bc0400c075fe9e8fe776290c76dcca59100b4501d6221d367"
  },
  {
    "slug": "specify-dependency-analysis-scope-dialog",
    "group": "project-analysis",
    "ids": [
      "IDEA-023"
    ],
    "entry": "Invoke dependency analysis for a project, module or selected scope.",
    "interaction": "Select the analysis scope in the Specify Dependency Analysis Scope dialog.",
    "result": "The dependency analysis uses the selected scope.",
    "next": "Compare scope dialog choices and the resulting analysis set.",
    "bytes": 3047,
    "sha": "3782dba674067f4e5d11043d0ed46b9a8ed0c5176ad1526280e2175d02a94808"
  },
  {
    "slug": "add-a-gradle-library-to-the-maven-repository",
    "group": "build-publishing",
    "ids": [
      "IDEA-069",
      "IDEA-070"
    ],
    "candidate": {
      "id": "IDEA-CAND-113-002",
      "title": "Publish Gradle Java library to Maven repository"
    },
    "entry": "Open a Gradle Java library project and configure publishing in its build script.",
    "interaction": "Add Maven Publish configuration, choose repository and run the publish task from Gradle.",
    "result": "The library artifact and metadata are written to the configured Maven repository.",
    "next": "Compare published artifact setup, Gradle task tree and resulting Maven coordinates.",
    "bytes": 6531,
    "sha": "469aa70285a38c72d07d3f46fe47e76770acbf688925ab30345eb5e5cff9c316"
  },
  {
    "slug": "profile-maven-goals",
    "group": "build-profiling",
    "ids": [
      "IDEA-069",
      "IDEA-087"
    ],
    "entry": "Open View > Tool Windows > Maven and locate a supported goal.",
    "interaction": "Right-click failsafe:integration-test, surefire:test, exec:exec or exec:java and choose Profile with IntelliJ Profiler.",
    "result": "A temporary profiling run configuration starts and can be saved for later runs.",
    "next": "Compare goal context action, temporary configuration, profiler output and Save flow.",
    "bytes": 2757,
    "sha": "5c4d9edb523d9b0c7b462c1a32a6b078babadf8ca7049c9056294511cb4b29ff"
  },
  {
    "slug": "enabling-version-control",
    "group": "vcs-setup",
    "ids": [
      "IDEA-090"
    ],
    "entry": "Open Settings > Version Control or enable integration for the project root.",
    "interaction": "Associate a project directory with a VCS and manage directory mappings or unregistered roots.",
    "result": "The mapped roots become version-controlled and VCS actions/status appear.",
    "next": "Compare enable-integration action, directory mappings and unregistered-root prompt.",
    "bytes": 5732,
    "sha": "9196149e0330283c8889f0d4553b982d880cc8c3ae6be75aa9daa32df2ce61d6"
  },
  {
    "slug": "using-git-integration",
    "group": "vcs-workflow",
    "ids": [
      "IDEA-090",
      "IDEA-093"
    ],
    "entry": "Open the Git menu and Git tool window for a Git project.",
    "interaction": "Sync a remote, work with changes, view history and open review actions.",
    "result": "Git branch, log and changes views reflect repository state.",
    "next": "Compare Git menu, tool window tabs and common remote/changes/history actions.",
    "bytes": 2800,
    "sha": "d0a52164a80d19d305bc1f2c01918742ebb7d1f0019066a62804d410e2ec9de9"
  },
  {
    "slug": "working-with-git-tutorial",
    "group": "vcs-workflow",
    "ids": [
      "IDEA-090",
      "IDEA-093",
      "IDEA-095"
    ],
    "entry": "Create a project with Git integration and open Git or Commit tool windows.",
    "interaction": "Add, commit, share, branch, inspect changes, push, merge and review history.",
    "result": "Repository history and branch state reflect each completed operation.",
    "next": "Reproduce the tutorial sequence with the same project inputs and compare visible dialogs/results.",
    "bytes": 24802,
    "sha": "869905a7118b12246834c34f2d8e390645bbee3aa536dff1d3de3159568aacc6"
  },
  {
    "slug": "use-git-worktrees",
    "group": "vcs-worktree",
    "ids": [
      "IDEA-094"
    ],
    "entry": "Open Git > Worktrees or the Git tool window Worktrees tab.",
    "interaction": "Create or switch worktrees and optionally copy local project setup into a new worktree.",
    "result": "Each worktree has a distinct project context and is listed in the Worktrees tab.",
    "next": "Compare Worktrees tab, create/switch actions, project setup copy and per-worktree indicator.",
    "bytes": 20202,
    "sha": "b5f646c225f81fe20467a58fb41aae49a44c878d0a345d3c500ba578f7beec8e"
  },
  {
    "slug": "settings-version-control-confirmation",
    "group": "vcs-settings",
    "ids": [
      "IDEA-090",
      "IDEA-113"
    ],
    "entry": "Open Settings > Version Control > Confirmation.",
    "interaction": "Choose prompts for file creation, deletion or modification and gutter behavior.",
    "result": "Later VCS operations follow the configured confirmation choices.",
    "next": "Compare Confirmation settings controls and resulting prompts on file changes.",
    "bytes": 5531,
    "sha": "7614ef1a62fa54f497b8ffb402c1ab74e2dac6407f05a2c17d1aad8cbd9bf569"
  },
  {
    "slug": "settings-version-control-changelist-conflicts",
    "group": "vcs-settings",
    "ids": [
      "IDEA-091"
    ],
    "entry": "Open Settings > Version Control > Changelists.",
    "interaction": "Configure changelist conflict detection and related behavior.",
    "result": "Editing a file in another changelist triggers the configured conflict prompt or marking.",
    "next": "Compare Changelists settings and cross-changelist edit prompt.",
    "bytes": 3171,
    "sha": "1b88d52c626e57133b4be8ea5ecfb55fe41cfc89f4ef4ab30c0846b44433353c"
  },
  {
    "slug": "settings-version-control-log",
    "group": "vcs-settings",
    "ids": [
      "IDEA-090"
    ],
    "entry": "Open Settings > Version Control > Log.",
    "interaction": "Set Git log display and navigation preferences.",
    "result": "The Log tab uses the selected display options.",
    "next": "Compare Log settings and resulting Git Log columns/graph behavior.",
    "bytes": 4124,
    "sha": "8381f2070c08ba7e31eea4843ddb488d1fccf4d3731fe3b25d67bb378aaf91e8"
  },
  {
    "slug": "main-version-control-shortcuts",
    "group": "vcs-keymap",
    "ids": [
      "IDEA-090",
      "IDEA-113"
    ],
    "entry": "Use the documented VCS shortcut from an editor or project context.",
    "interaction": "Trigger commit, VCS operations or history actions with the keyboard.",
    "result": "The corresponding VCS action opens for the active repository and selection.",
    "next": "Compare each documented Windows shortcut in editor, Project and Git tool-window contexts.",
    "bytes": 2362,
    "sha": "07fd8c32f618516cedb2ea42c520dcf302a8f869c501fc6b17a9c743b91c6d4a"
  },
  {
    "slug": "github",
    "group": "vcs-hosting",
    "ids": [
      "IDEA-095"
    ],
    "entry": "Read the GitHub integration documentation index.",
    "interaction": "Follow the linked account setup, hosted-project, pull request and Git tutorial topics.",
    "result": "The index identifies the separate user-visible workflows; this index page does not document a single in-app interaction.",
    "next": "Review the linked account setup and hosted-project bodies, then compare the actual GitHub menu and pull request flow.",
    "bytes": 1383,
    "sha": "6db17817b1955009f5cb0a2802b724d29b5a77becd840f792cc17d8a18a9e0e9"
  },
  {
    "slug": "gitlab",
    "group": "vcs-hosting",
    "ids": [
      "IDEA-095"
    ],
    "entry": "Read the GitLab integration documentation index.",
    "interaction": "Follow the linked account setup, hosted-project, merge request and Git tutorial topics.",
    "result": "The index identifies the separate user-visible workflows; this index page does not document a single in-app interaction.",
    "next": "Review the linked account setup and hosted-project bodies, then compare the actual GitLab menu and merge request flow.",
    "bytes": 1364,
    "sha": "6c3cc86cf4203646bd7499b0913dcaae921353a642a67129756c9621f89e241f"
  },
  {
    "slug": "create-and-merge-github-pull-requests",
    "group": "vcs-review",
    "ids": [
      "IDEA-095"
    ],
    "entry": "Open Git > GitHub > Create Pull Request from a GitHub repository branch.",
    "interaction": "Choose source and target branches, enter title/description, submit, review feedback and merge or close.",
    "result": "The pull request appears in the GitHub review view with updated status.",
    "next": "Compare creation dialog, details/feedback panels and merge/close controls.",
    "bytes": 11416,
    "sha": "7b4d9fd18462e90f3e7da4e243b4cd0fd1bab77809160a667a2ee3db470e214b"
  },
  {
    "slug": "create-and-merge-gitlab-merge-requests",
    "group": "vcs-review",
    "ids": [
      "IDEA-095"
    ],
    "entry": "Open Git > GitLab > Create Merge Request from a GitLab repository branch.",
    "interaction": "Choose branches, enter request details, submit, review feedback and merge or close.",
    "result": "The merge request appears in the GitLab review view with updated status.",
    "next": "Compare creation dialog, details/feedback panels and merge/close controls.",
    "bytes": 10390,
    "sha": "18f4262f7b2f3594326c5e3cda0f213338b0969af2258d149731f8d349f273a6"
  },
  {
    "slug": "work-with-github-pull-requests",
    "group": "vcs-review",
    "ids": [
      "IDEA-095"
    ],
    "entry": "Open Git > GitHub > View Pull Requests for a repository with a GitHub remote.",
    "interaction": "Filter and sort incoming requests, open overview/timeline and changes, mark files viewed, comment or suggest edits, then merge or close.",
    "result": "Review state and request status update in the Pull Requests tool window.",
    "next": "Compare filter/sort, overview/timeline, viewed markers, comments, worktree review and merge/close.",
    "bytes": 13200,
    "sha": "36cedaaee4e1756bd7e98b08728fb8ed0ed5eb46b41bfa6e1174007aa9ac2c29"
  },
  {
    "slug": "work-with-gitlab-merge-requests",
    "group": "vcs-review",
    "ids": [
      "IDEA-095"
    ],
    "entry": "Open the Merge Requests tool window or Git > GitLab > View Merge Requests.",
    "interaction": "Filter incoming requests, inspect timeline and changes, mark files viewed, leave feedback and merge or close.",
    "result": "Review state and request status update in the Merge Requests tool window.",
    "next": "Compare tool-window entry, filter, timeline, viewed markers, feedback, worktree review and merge/close.",
    "bytes": 13127,
    "sha": "797fc496631e69f1dde74e8eaf95dcdc11714d2ee5901fd056b4e1ceedba06b5"
  },
  {
    "slug": "github-actions",
    "group": "ci-authoring",
    "ids": [
      "IDEA-041",
      "IDEA-095"
    ],
    "candidate": {
      "id": "IDEA-CAND-113-003",
      "title": "GitHub Actions workflow and action-file editing assistance"
    },
    "entry": "Open a workflow under .github/workflows or an action file under .github/actions.",
    "interaction": "Edit YAML with highlighting, inspections, completion and reference navigation; enable authoring support in Advanced Settings if needed.",
    "result": "The editor identifies configuration errors and offers workflow-specific completion.",
    "next": "Compare workflow recognition, completion, validation, navigation and Advanced Settings toggle.",
    "bytes": 5399,
    "sha": "8818825e052264a001b10be5dd8c82b002554089d0d2ae37b63525c74972bc7e"
  },
  {
    "slug": "gitlab-ci-cd",
    "group": "ci-authoring",
    "ids": [
      "IDEA-041",
      "IDEA-095"
    ],
    "candidate": {
      "id": "IDEA-CAND-113-004",
      "title": "GitLab CI configuration editing assistance"
    },
    "entry": "Open .gitlab-ci.yml with the GitLab plugin enabled.",
    "interaction": "Edit jobs, stages, variables and scripts using highlighting, inspections, completion and navigation.",
    "result": "Pipeline configuration references resolve and invalid definitions show diagnostics.",
    "next": "Compare CI YAML recognition, variable expressions, shell injection, completion, navigation and inspections.",
    "bytes": 5618,
    "sha": "46d401e76d09cabab2e10b3c6b59336bb6f03f847388dd802e22ed1479b623d8"
  },
  {
    "slug": "edit-project-history",
    "group": "vcs-history",
    "ids": [
      "IDEA-090",
      "IDEA-093"
    ],
    "entry": "Open the Git tool window Log tab and select a local commit.",
    "interaction": "Edit message, amend, squash, drop or extract selected changes using commit context actions.",
    "result": "The local branch history changes and Log refreshes to show the new commit sequence.",
    "next": "Compare Log context menu, reword/amend/squash/drop dialogs and resulting history.",
    "bytes": 7564,
    "sha": "eee4b17b56143acd6261f7d607d35b9a86f1fd2332940e3eab0ac222cf87b40a"
  },
  {
    "slug": "adding-files-to-version-control",
    "group": "vcs-changes",
    "ids": [
      "IDEA-090"
    ],
    "entry": "Open the Commit tool window or select files in Project.",
    "interaction": "Add unversioned files to Git, inspect editor gutter/status, configure ignored files or remove tracked files.",
    "result": "Files move into tracked change lists and show VCS status in Project and editor.",
    "next": "Compare Unversioned Files, Add to VCS shortcut/context menu, status colors and editor gutter.",
    "bytes": 28456,
    "sha": "325cf264017412d15939498c0d4217766a10ded3fea4f1d1f55735ed8a649089"
  },
  {
    "slug": "code-style",
    "group": "editor-style",
    "ids": [
      "IDEA-010"
    ],
    "entry": "Open Settings > Editor > Code Style or use a formatting action in the editor.",
    "interaction": "Select a language code style and format or rearrange source.",
    "result": "Source layout follows the selected code style rules.",
    "next": "Compare Code Style entry and format/rearrange result on the same source.",
    "bytes": 1705,
    "sha": "057657ed552f52ba7a121cff57043a47159184c6e820b8502f687f2a958d61b2"
  },
  {
    "slug": "rearrange-code",
    "group": "editor-style",
    "ids": [
      "IDEA-010"
    ],
    "entry": "Open Settings > Editor > Code Style > Java > Arrangement.",
    "interaction": "Configure grouping and matching rules, then invoke Code > Rearrange Code on a file or selection.",
    "result": "Members move into the rule-defined order, including configured method groups.",
    "next": "Compare Arrangement rules, preview, editor action and resulting Java member order.",
    "bytes": 9650,
    "sha": "f75f61397e1eaa3c93a6332b12d6c3337a3c4dffcb8d4d3866c4e17d0ba82f1b"
  },
  {
    "slug": "annotating-source-code",
    "group": "java-analysis",
    "ids": [
      "IDEA-036",
      "IDEA-038",
      "IDEA-050"
    ],
    "entry": "Open Java source with annotations or configure external annotations for a library.",
    "interaction": "Add nullability or contract annotations, inspect inferred annotations and apply external annotations where source cannot be edited.",
    "result": "Java analysis uses annotation contracts to report or infer code behavior.",
    "next": "Compare annotation quick documentation, nullability diagnostics, inferred/external annotation actions.",
    "bytes": 19345,
    "sha": "1dcb3ce8e05299e948a8738d9573fb81be2bbd13330c5dbd0360d27f62623377"
  },
  {
    "slug": "hard-coded-string-literals",
    "group": "java-i18n",
    "ids": [
      "IDEA-037",
      "IDEA-038"
    ],
    "candidate": {
      "id": "IDEA-CAND-113-005",
      "title": "Internationalize hard-coded Java string literals"
    },
    "entry": "Enable Java > Internationalization > Hardcoded strings in Editor > Inspections and open a Java literal.",
    "interaction": "Invoke the i18n intention, choose properties destination and key, or mark a literal ignored.",
    "result": "The literal is replaced by a resource-bundle lookup and a properties entry is created.",
    "next": "Compare inspection highlight, i18n intention/dialog, generated properties entry and ignore action.",
    "bytes": 8597,
    "sha": "b821b91566f08008af87ee2f70e9ea09c7337adcebb92009121682a5c0d56349"
  },
  {
    "slug": "generate-custom-code-constructs-using-live-templates",
    "group": "editor-template",
    "ids": [
      "IDEA-009"
    ],
    "entry": "Place the caret in an editor and type a live-template abbreviation or choose Code > Insert Live Template.",
    "interaction": "Expand the template and fill highlighted variables, then define or edit a custom template in settings.",
    "result": "The generated code construct appears with linked editable placeholders.",
    "next": "Compare abbreviation expansion, suggestion popup, variable tab order and custom template editor.",
    "bytes": 2383,
    "sha": "5e6def5a7bb3a0632a0ef5a00c977e3474749804cd3eb7c6dc22d75875b87e69"
  },
  {
    "slug": "run-debug-configuration-java-scratch",
    "group": "run-config",
    "ids": [
      "IDEA-049",
      "IDEA-073"
    ],
    "entry": "Open Run > Edit Configurations > Add > Java Scratch.",
    "interaction": "Choose a Java scratch file with main(), set common options and Before launch tasks, then run or debug.",
    "result": "The scratch executes under its own run configuration and output appears in Run or Debug.",
    "next": "Compare Java Scratch configuration fields, run/debug buttons and output.",
    "bytes": 7951,
    "sha": "666bf13fdf3791ac214193552d25ef17b74bbb9ac38a3a5994be77ad53a134be"
  },
  {
    "slug": "spring-boot-tutorial-file-upload-download",
    "group": "spring-tutorial",
    "ids": [
      "IDEA-051",
      "IDEA-065"
    ],
    "entry": "Open the tutorial Spring Boot project and create upload.html under src/main/resources/static.",
    "interaction": "Add multipart upload and download endpoints, run the app and submit a file from the page.",
    "result": "The API accepts bytes and serves the uploaded file through a download endpoint.",
    "next": "Reproduce the tutorial project edits, run controls, HTTP/browser upload and downloaded response.",
    "bytes": 8561,
    "sha": "9b2a5dbbfe66f0aa68dd151fedd01e068990714263bba790819f571ec400671c"
  },
  {
    "slug": "spring-boot-tutorial-h2-database-jar",
    "group": "spring-tutorial",
    "ids": [
      "IDEA-051",
      "IDEA-059",
      "IDEA-072"
    ],
    "entry": "Continue the tutorial Spring Boot project with Spring Data JDBC and H2 dependencies.",
    "interaction": "Configure file-backed H2, replace in-memory storage with a repository, package a JAR and run it outside the IDE.",
    "result": "Photo data survives restart and the executable JAR serves the same API.",
    "next": "Compare datasource edits, repository code assistance, build task, artifact and external JAR run.",
    "bytes": 20003,
    "sha": "339eefabdb764c428bbe20b490253a8f30138da16fe7d2409800fcd364439141"
  },
  {
    "slug": "spring-boot-rest-api-tutorial",
    "group": "spring-tutorial",
    "ids": [
      "IDEA-051",
      "IDEA-065"
    ],
    "entry": "Open the Spring Boot REST API tutorial and create a project through Spring Initializr.",
    "interaction": "Follow linked stages for controller, REST endpoints, multipart files and H2 persistence.",
    "result": "A runnable photo-sharing REST API is built across the tutorial stages.",
    "next": "Compare Initializr wizard and each linked project/run/endpoint flow; index page alone is not a parity result.",
    "bytes": 2667,
    "sha": "d873cef26315a8d3a52f31a91c598de5825f5ccbf3d09e042fc183c28f2d7dce"
  },
  {
    "slug": "context-and-dependency-injection-cdi",
    "group": "jakarta-di",
    "ids": [
      "IDEA-068"
    ],
    "entry": "Enable the Jakarta EE CDI plugin and open a Jakarta EE project or module.",
    "interaction": "Add CDI support to a new or existing module and work with injection annotations and beans.",
    "result": "CDI-specific model and inspections become available in the module.",
    "next": "Compare CDI plugin, new-project/module support, bean navigation and injection diagnostics.",
    "bytes": 4630,
    "sha": "b11c82a0e7412c0f83e6dab4cb36494521c58a903cc0387d5ad473427a988dc4"
  },
  {
    "slug": "run-debug-configuration-tomcat-server",
    "group": "application-server",
    "ids": [
      "IDEA-068",
      "IDEA-073",
      "IDEA-075"
    ],
    "entry": "Open Run > Edit Configurations > Add > Tomcat Server > Local or Remote.",
    "interaction": "Set server and deployment artifacts, logs, coverage, startup/connection and Before launch options.",
    "result": "The configuration starts or connects to Tomcat, deploys the artifact and opens Run/Debug output.",
    "next": "Compare Local/Remote tabs, deployment picker, log/coverage/startup fields and launch result.",
    "bytes": 36558,
    "sha": "caa22df09a10a51b0b400e54a7a72e1ffd45e9b0108d41b8ab0741f8985386f3"
  },
  {
    "slug": "creating-run-debug-configuration-for-application-server",
    "group": "application-server",
    "ids": [
      "IDEA-068",
      "IDEA-073"
    ],
    "entry": "Open Run > Edit Configurations and add an application-server Local or Remote configuration.",
    "interaction": "Select server, build/deploy artifact, URL and debug connection options.",
    "result": "The configuration launches or connects, deploys and optionally attaches the debugger.",
    "next": "Compare server-type picker, Local/Remote flow, deployment, URL and debugger attach.",
    "bytes": 3038,
    "sha": "3ac663379aa98acba899aab53aefce84c9d32d680f7fd8a595b27fa848c67e14"
  },
  {
    "slug": "run-debug-configuration-jboss-server",
    "group": "application-server",
    "ids": [
      "IDEA-068",
      "IDEA-073",
      "IDEA-075"
    ],
    "entry": "Open Run > Edit Configurations > Add > JBoss Server > Local or Remote.",
    "interaction": "Set server instance, artifacts, logs, coverage, startup/connection and Before launch tasks.",
    "result": "The configuration starts or connects to JBoss and deploys artifacts with Run/Debug output.",
    "next": "Compare Local/Remote configuration tabs, deployment and debug attach.",
    "bytes": 35044,
    "sha": "df02cfec866eb8c6cc113e1cb5952108b9c0a84876ed67d36f7e9891168bd988"
  },
  {
    "slug": "agentic-debugging",
    "group": "debugger-mcp",
    "ids": [
      "IDEA-075",
      "IDEA-080",
      "IDEA-117"
    ],
    "candidate": {
      "id": "IDEA-CAND-113-006",
      "title": "Agent-driven debugger session through MCP toolset"
    },
    "entry": "Enable Debugger MCP Toolset and open Settings > AI > MCP Server > Exposed Tools.",
    "interaction": "Expose debugger tools or router mode, connect an external agent and ask it to set breakpoints, step, inspect threads/variables or evaluate expressions.",
    "result": "The agent drives an IDE debug session and returns runtime evidence.",
    "next": "Compare plugin/settings route, exposed tools, router/skill mode and visible breakpoint/step/evaluation state.",
    "bytes": 8443,
    "sha": "f1fac0c41f6830bf3d25f853ab6bc1b3ac542fb103c9d8efeda91028630c5cd0"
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
  'idea-official-body-review-addendum-112'
];
const priorUrls = new Set();
for (const file of previousFiles) {
  const previous = await readJson(file);
  for (const row of previous.entries ?? previous.topics ?? []) priorUrls.add(normalizedUrl(row.officialUrl));
}
if (priorUrls.size !== 545) throw new Error(`Expected 545 prior unique reviewed topics, found ${priorUrls.size}.`);
const bySlug = new Map(census.topics.map(topic => [topic.slug.replace(/\.html$/u, ''), topic]));
const validIds = new Set(requirements.rows.map(row => row.id));
if (rows.length !== 40 || new Set(rows.map(row => row.slug)).size !== rows.length) throw new Error('The batch must contain 40 unique topics.');
const candidateIds = rows.flatMap(row => row.candidate ? [row.candidate.id] : []);
if (new Set(candidateIds).size !== candidateIds.length || candidateIds.some(id => !/^(?:IDEA|DG)-CAND-113-\d{3}$/u.test(id))) {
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
  '# IntelliJ 공식 본문 검토 0.113', '',
  `2026-12-05. [공식 주제 원장](idea-official-topic-census-20261205.md)의 ${counts.officialTopics}개 중 기존 고유 본문 ${counts.previousUniqueBodyReviewed}개와 겹치지 않는 **${counts.newUniqueBodyReviewed}개**를 검토했다. [항목별 기록](idea-official-body-review-addendum-113.json)은 공식 Markdown 본문 크기·SHA-256, 연결 요구사항과 화면 입력 단계를 보관한다. 누적 고유 검토는 **${counts.currentUniqueBodyReviewed}/${counts.officialTopics}**, 아직 검토 기록이 없는 주제는 **${counts.topicsWithoutRecordedBodyReview}개**다. 기존 요구사항 밖의 후보는 **${counts.newRequirementCandidates}개**다.`, '',
  '| 공식 주제 | 연결 요구사항 | 다음에 대조할 입력 |', '| --- | --- | --- |',
  ...entries.map(entry => `| [${entry.officialTitle}](${entry.officialUrl}) | ${entry.relatedRequirementIds.join(', ')}${entry.newRequirementCandidate ? `; ${entry.newRequirementCandidate.id}` : ''} | ${entry.nextSameInputCheck} |`), '',
  '## 신규 요구사항 후보', '',
  ...document.newRequirementCandidates.map(candidate => `- ${candidate.id}: ${candidate.title} ([공식 문서](${candidate.sourceTopic}))`), '',
  '이 검토는 공식 문서의 동작과 조건만 기록한다. IntelliJ 원본 설치본이나 Rocketbrain 설치본의 버튼·키·마우스 입력을 새로 확인하지 않았고, 소스 구현도 재판정하지 않았다. 원본·설치본 동일 입력 수락은 이번 40개 모두 **0**이다.', '',
  '모듈 설정, Git 작업 및 리뷰, Java 편집, Spring 튜토리얼, 애플리케이션 서버 구성과 MCP 디버깅의 화면 입력·결과를 별도 관찰 단계로 남겼다.', '',
  '`node scripts/build-idea-official-body-overlay-113.mjs --check`는 고유 주제·요구사항 ID·산출물 재생성을 검사한다. `--verify-live`를 더하면 현재 공식 Markdown 본문의 바이트 수와 SHA-256도 확인한다.', ''
].join('\n');
const jsonText = JSON.stringify(document, null, 2) + '\n';
const outputs = [
  [new URL('../docs/idea-official-body-review-addendum-113.json', import.meta.url), jsonText],
  [new URL('../docs/idea-official-body-review-overlay-113.md', import.meta.url), markdown]
];
for (const [file, expected] of outputs) {
  if (args.has('--write')) await writeFile(file, expected);
  else if ((await readFile(file, 'utf8')) !== expected) throw new Error(`Generated output differs: ${file.pathname}`);
}
console.log(JSON.stringify({ counts, verifiedLive: args.has('--verify-live'), checked: !args.has('--write') }));
