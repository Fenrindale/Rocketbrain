import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const readJson = async name => JSON.parse(await readFile(new URL(`../docs/${name}.json`, import.meta.url), 'utf8'));
const canonicalUrl = slug => `https://www.jetbrains.com/help/idea/2026.3/${slug}.html`;
const normalizedUrl = url => url.replace(/\.html\.md$/u, '.html');
const rows = [
  {
    "slug": "build-overview",
    "group": "project-and-build",
    "ids": [
      "IDEA-072"
    ],
    "entry": "Choose Build > Build Project, or run a Gradle build task or Maven package goal in its tool window.",
    "interaction": "Observe whether the project uses IDE compilation or a delegated build tool, then select the corresponding action.",
    "result": "Build output reports the completed compilation or build goal.",
    "next": "Compare Build menu, Gradle/Maven task trees, delegated path and Build output.",
    "bytes": 5374,
    "sha": "39ccbc0223c216f882ed722faadc3fc71456434333aa784267462b0ffe380727"
  },
  {
    "slug": "build-tools",
    "group": "project-and-build",
    "ids": [
      "IDEA-069",
      "IDEA-070",
      "IDEA-072"
    ],
    "entry": "From project setup, choose a supported build system such as Maven or Gradle.",
    "interaction": "Use its build-tool window and dependency management for the linked project.",
    "result": "The project exposes build-tool-specific tasks, dependencies and configuration.",
    "next": "Compare New Project build-system selector, linked tool window and dependency entry.",
    "bytes": 1403,
    "sha": "7a70d09050e7f5de1e7c084164bbf7215d0cb8a4850630e4f3d3b28d8ee2fecf"
  },
  {
    "slug": "configuring-project-and-ide-settings",
    "group": "project-and-build",
    "ids": [
      "IDEA-071",
      "IDEA-113"
    ],
    "entry": "On Windows, open File > Settings or use the Settings shortcut.",
    "interaction": "Navigate global IDE preferences separately from project and module settings.",
    "result": "The chosen scope controls where the preference applies and persists.",
    "next": "Compare Settings entry, project/module/global scope and reopening values.",
    "bytes": 2442,
    "sha": "38d5f88ff1b6d0ad96f9ae7d09e7eb8a5dec382b65771f3564661aae3a0cd09e"
  },
  {
    "slug": "creating-and-running-your-first-java-application",
    "group": "project-and-build",
    "ids": [
      "IDEA-007",
      "IDEA-042",
      "IDEA-073"
    ],
    "entry": "Create a Java project in the New Project wizard and select its source root.",
    "interaction": "Create a compact source file, use completion or a live template, then run main from the gutter; optionally convert the source to a regular class.",
    "result": "Run displays the program output; the context action rewrites the compact source form.",
    "next": "Compare wizard JDK choice, source tree, completion popup, gutter Run and conversion preview.",
    "bytes": 16926,
    "sha": "def9261056e1b3df792c2200cad899c93e13e85ea65779eaadccee7062d09e53"
  },
  {
    "slug": "delegate-build-and-run-actions-to-maven",
    "group": "project-and-build",
    "ids": [
      "IDEA-069",
      "IDEA-072"
    ],
    "entry": "Open the Maven tool window for an existing or linked POM.",
    "interaction": "Link or ignore a Maven project, sync/reload its model, configure auto-sync, and choose Maven delegation for build/run.",
    "result": "The Maven project tree and IDE model update after synchronization; delegated actions run through Maven.",
    "next": "Compare Link/Unlink context menu, sync indicator, ignored project state, settings and build/run output.",
    "bytes": 12958,
    "sha": "d6ed4fa01e338b05492a5b9e9387a4d36c2c5a74afb69f788f7e3b693c3dc260"
  },
  {
    "slug": "migrate-gradle-build-scripts-to-kotlin-dsl",
    "group": "project-and-build",
    "ids": [
      "IDEA-070"
    ],
    "entry": "In Project, refactor build.gradle to build.gradle.kts.",
    "interaction": "Convert Groovy script syntax, migrate apply plugin declarations to plugins block, remove redundant dependency and rename symbols across build files.",
    "result": "The Kotlin DSL build script can be synchronized and used for Gradle tasks.",
    "next": "Compare Rename dialog, syntax guidance, cross-file rename, sync and resulting task tree.",
    "bytes": 8741,
    "sha": "8f26cb33bbddd41e1bc11d1cab6ca60825d38655bd743a0f725bfa4be9271a7d"
  },
  {
    "slug": "project-module-dependencies-diagram",
    "group": "project-and-build",
    "ids": [
      "IDEA-023",
      "IDEA-071"
    ],
    "entry": "Open Project and invoke a module dependencies diagram for a module or module-info.java.",
    "interaction": "Inspect edges and transitive dependencies; find diagram nodes, jump to source and show usages.",
    "result": "A graph displays module relationships and linked source navigation.",
    "next": "Compare diagram entry, node/edge semantics, search, source jump and usages.",
    "bytes": 4946,
    "sha": "2f6401d3b4b793bf7b5bcedbfcb514a6be1476bc4660b7f12d0616029542db90"
  },
  {
    "slug": "run-java-applications",
    "group": "project-and-build",
    "ids": [
      "IDEA-042",
      "IDEA-073"
    ],
    "entry": "Create a Java project, then run its main method from the gutter.",
    "interaction": "Save the temporary run configuration, enable console output to file, add VM options and rerun via the Run widget.",
    "result": "Run shows the program output and persists the named configuration and selected options.",
    "next": "Compare gutter Run, temporary-save action, Run widget, console file and VM options.",
    "bytes": 12477,
    "sha": "09a43cf53419084ccdd54fd1a0a78d9a1822ffe711886fb053e3b4e987a7044a"
  },
  {
    "slug": "saving-project-as-template",
    "group": "project-and-build",
    "ids": [
      "IDEA-071"
    ],
    "candidate": {
      "id": "IDEA-CAND-109-001",
      "title": "프로젝트 템플릿 저장·생성·관리"
    },
    "entry": "Choose File > New Projects Setup > Save Project as Template.",
    "interaction": "Name the template, create a project from it in New Project, or delete it through Manage Project Templates.",
    "result": "The template appears as a reusable project creation option until deleted.",
    "next": "Compare Save dialog, New Project template tile, generated project and Manage delete flow.",
    "bytes": 2457,
    "sha": "6ae73e6c25e89c5afeb9d90d73083d4d4cf9fdc9624848194ca3d63e67851f41"
  },
  {
    "slug": "working-with-projects",
    "group": "project-and-build",
    "ids": [
      "IDEA-071"
    ],
    "entry": "Open a project and its Project Structure settings.",
    "interaction": "Distinguish module settings in .iml, project settings in .idea and global IDE settings while assigning SDKs, language levels and libraries.",
    "result": "The selected scope controls project structure and shared versus local settings.",
    "next": "Compare Project Structure module/project pages and persisted settings locations.",
    "bytes": 2718,
    "sha": "09076337f377892b4eb7444800830d87a955ec04a25b1320eed226c0958714ae"
  },
  {
    "slug": "specifying-compilation-settings",
    "group": "project-and-build",
    "ids": [
      "IDEA-042",
      "IDEA-072"
    ],
    "entry": "Open Settings > Build, Execution, Deployment > Compiler.",
    "interaction": "Choose compiler options, exclude sources, configure validators and set javac options.",
    "result": "Subsequent builds follow the selected compiler and exclusion settings.",
    "next": "Compare compiler pages, exclusion picker, validator settings, javac options and Build output.",
    "bytes": 6168,
    "sha": "0b4ae1a35be1eacc2f2b90a996ada8ebf76bc0bcc72ecddbb0798b7af10a6e96"
  },
  {
    "slug": "jakarta-persistence-jpa",
    "group": "spring-and-jpa",
    "ids": [
      "IDEA-060",
      "IDEA-062"
    ],
    "entry": "Enable Jakarta EE: Persistence (JPA) plugin and create a Jakarta EE project with JPA or add JPA to an existing build.",
    "interaction": "Choose persistence dependencies, sync the build and share persistence facet settings through Project Structure.",
    "result": "JPA model and facet become available for entity and persistence tooling.",
    "next": "Compare plugin state, project wizard, dependency sync, facet page and Persistence tree.",
    "bytes": 7063,
    "sha": "7b8404f94b351738e74c65d6c3aca30efa74e9c41def4b8c90ff5d8ea9b430bc"
  },
  {
    "slug": "spring-file-templates",
    "group": "spring-and-jpa",
    "ids": [
      "IDEA-014",
      "IDEA-053"
    ],
    "entry": "Right-click a Java/Kotlin source directory or resources directory and open New.",
    "interaction": "Choose Spring component or XML configuration template; customize templates in Settings > Editor > File and Code Templates.",
    "result": "The generated file contains the selected Spring skeleton and specified name.",
    "next": "Compare New menu entries, template variable dialog, generated file and custom template persistence.",
    "bytes": 3336,
    "sha": "d6118bc9ab1fe9b2eed009a696313a0c3e2c68945ff42ee0e80aaac55e34fda2"
  },
  {
    "slug": "spring-modulith",
    "group": "spring-and-jpa",
    "ids": [
      "IDEA-053",
      "IDEA-071"
    ],
    "candidate": {
      "id": "IDEA-CAND-109-002",
      "title": "Spring Modulith 모듈 트리·계약 검사"
    },
    "entry": "Enable Spring Modulith plugin and add its dependency to a Spring Boot project.",
    "interaction": "Open Project Modules node, inspect module IDs and allowed dependencies, edit package-info.java for dependencies, use completion and navigation, and inspect violations.",
    "result": "The module tree and inspections expose allowed dependency contracts and link to modules.",
    "next": "Compare plugin condition, Modules node, dependency completion, violation quick fix and Ctrl+click.",
    "bytes": 10731,
    "sha": "fdeb0993ddc6cf382f3e846e071a135c4352fe75a5370faf37b91a2bf446eb1a"
  },
  {
    "slug": "using-jpa-console",
    "group": "spring-and-jpa",
    "ids": [
      "IDEA-059",
      "IDEA-060",
      "IDEA-062"
    ],
    "entry": "Select a persistence unit in Persistence and click JPA Console, or invoke a query method from its gutter.",
    "interaction": "Choose a data source if prompted, enter JPQL/JDQL/HQL/EQL, set parameters and execute; optional run configuration supplies JVM options.",
    "result": "A result tab displays the query result, and queries are executed and committed immediately.",
    "next": "Compare console open, data-source chooser, parameter modal, result tab, gutter action and commit behavior.",
    "bytes": 27896,
    "sha": "38216c47b848ef90cc6c2d7de7f58ddd451a9930170926fb91056e992b1fc7c3"
  },
  {
    "slug": "your-first-spring-application",
    "group": "spring-and-jpa",
    "ids": [
      "IDEA-051",
      "IDEA-053",
      "IDEA-073"
    ],
    "entry": "Create a Spring Boot project from the New Project wizard.",
    "interaction": "Add a greeting method, run the selected Boot configuration from the main toolbar, and add a static home page.",
    "result": "The application starts and serves the greeting or page.",
    "next": "Compare Spring wizard pages, generated tree, toolbar Run, output and browser result.",
    "bytes": 11110,
    "sha": "57f84ec4005736271c888b96f1d638421aba6fccc6d5689203177a02ddb028d1"
  },
  {
    "slug": "persistence-tool-window",
    "group": "spring-and-jpa",
    "ids": [
      "IDEA-060",
      "IDEA-061",
      "IDEA-062"
    ],
    "entry": "Open View > Tool Windows > Persistence or use an entity gutter icon to select an entity there.",
    "interaction": "Navigate definitions, create persistence unit, assign data source/naming strategy, open ERD or JPA Console, and generate entities from a DB.",
    "result": "Persistence tree tracks entities and links schema, mapping, diagram and console actions.",
    "next": "Compare rail entry, entity selection, context menus, data-source dialog, ERD and reverse-engineering wizard.",
    "bytes": 9376,
    "sha": "62bcd07b3dfa0ae94f58faff4d202d774e67e0e8494ac0d7aee86074b13b011c"
  },
  {
    "slug": "spring-boot-tutorial-rest-endpoints",
    "group": "spring-and-jpa",
    "ids": [
      "IDEA-053",
      "IDEA-065"
    ],
    "entry": "In a Spring Boot project, create model, service and controller classes from the Project tree.",
    "interaction": "Inject the service and add GET collection, GET item and DELETE mapping methods using editor completion.",
    "result": "The REST controller exposes the added endpoints when the application runs.",
    "next": "Compare New class flow, Spring injection completion, endpoint gutter markers, Run and HTTP response.",
    "bytes": 9437,
    "sha": "78fb10821c6b4a44296a3c4c57eadedceb0b71000b2c815faca5700adb5cea68"
  },
  {
    "slug": "create-tests",
    "group": "testing-and-debugging",
    "ids": [
      "IDEA-084"
    ],
    "entry": "Place the caret on a production class and choose the Create Test context action.",
    "interaction": "Choose framework, destination, methods and class naming; alternatively create a class manually under a test root and navigate between test and subject.",
    "result": "A test class is generated under the selected test source root and Go to Test links both directions.",
    "next": "Compare Create Test dialog, framework/dependency prompt, generated test, naming setting and navigation.",
    "bytes": 5392,
    "sha": "de57ab36ed0f04284bbfca9014b9f40bfbb2ef970058c5fa8d01c91bbc8a6d68"
  },
  {
    "slug": "debugging-code",
    "group": "testing-and-debugging",
    "ids": [
      "IDEA-075",
      "IDEA-076",
      "IDEA-080"
    ],
    "entry": "Configure Java debug information and a run/debug configuration, then set a breakpoint or logpoint.",
    "interaction": "Launch Debug, pause at the selected point, inspect frames and variables, step, evaluate, and resume.",
    "result": "The Debug tool window presents suspended program state and subsequent execution changes.",
    "next": "Compare compiler/debug settings, breakpoint/logpoint gutter, launch, frames, values, step and resume.",
    "bytes": 6736,
    "sha": "f8e22eae5edfb3bdd390e1522b4750d916d9440bd6b9a0309dfa14a6ada63d4a"
  },
  {
    "slug": "analyze-java-stream-operations",
    "group": "testing-and-debugging",
    "ids": [
      "IDEA-082"
    ],
    "entry": "Enable Java Stream Debugger plugin and suspend at a project-source stream operation.",
    "interaction": "In Debug toolbar More choose Trace Current Stream Chain, select operations in Stream Trace, and optionally use Flat Mode.",
    "result": "The dialog shows how values transform through stream operations; it stops at the terminal operation.",
    "next": "Compare plugin state, suspended-line action, operation tabs, Flat Mode and library/decompiled-file limits.",
    "bytes": 4250,
    "sha": "e67944a15d64034c82131d71bbf10baed365d166866d2560005c53fe4e4e1c4a"
  },
  {
    "slug": "performing-tests",
    "group": "testing-and-debugging",
    "ids": [
      "IDEA-084",
      "IDEA-085"
    ],
    "entry": "Run tests from a gutter, Project folder, Structure selection, Run widget or Commit tool window.",
    "interaction": "Choose scope, save a temporary test configuration if needed, stop, rerun one or all, or run tests after a commit.",
    "result": "The selected tests execute and the Run test tab updates status and rerun actions.",
    "next": "Compare all five entry points, gutter status icons, temporary config, stop/rerun and Commit options.",
    "bytes": 17812,
    "sha": "4bfbb4c66bfe71f72ade913559a190e0c6ada4ddfb9f740ed29de65e69c6c351"
  },
  {
    "slug": "run-debug-multiple",
    "group": "testing-and-debugging",
    "ids": [
      "IDEA-074"
    ],
    "entry": "In Run > Edit Configurations choose Multi-Launch, Compound, or a Before Launch dependent configuration.",
    "interaction": "Order multi-launch tasks with plugin support, group parallel configurations in Compound, or sequence one in Before Launch.",
    "result": "The selected configuration starts multiple services in its configured parallel or sequential flow.",
    "next": "Compare plugin prerequisite, three dialogs, order/dependency controls and Run/Debug tabs.",
    "bytes": 12378,
    "sha": "656523f1c60f0a17a1ea9d72f89f5da3cb8fb5193aa6bb767987eb20a0a80226"
  },
  {
    "slug": "run-tool-window",
    "group": "testing-and-debugging",
    "ids": [
      "IDEA-073",
      "IDEA-085"
    ],
    "entry": "Run an application or test to open its Run tool window.",
    "interaction": "Switch output tabs, pin or split tabs, use Run and console toolbars, and invoke context-menu actions.",
    "result": "The window keeps process output and per-configuration sessions accessible in tabs.",
    "next": "Compare tool-window rail, tab pin/split menu, toolbar controls and console output.",
    "bytes": 8366,
    "sha": "e53c908f0af53c939f0bac6ffacd093818ed8a4016539939dd83d2c467e08aa0"
  },
  {
    "slug": "testing",
    "group": "testing-and-debugging",
    "ids": [
      "IDEA-084"
    ],
    "entry": "Open Project Structure to add a test framework library or a build file to add its dependency.",
    "interaction": "Mark a directory as Test Sources Root and configure Test Resources Root for fixtures.",
    "result": "Test classes and resources have the correct module roles for discovery and execution.",
    "next": "Compare dependency dialog, test-root marking, folder color, resource root and discovered gutter actions.",
    "bytes": 13165,
    "sha": "08f64ad6cf7ee236cef8a879037c52daf3524df98448a6163c5338b171da164d"
  },
  {
    "slug": "testng",
    "group": "testing-and-debugging",
    "ids": [
      "IDEA-084",
      "IDEA-085"
    ],
    "entry": "Add TestNG dependency in Maven, Gradle or Project Structure and create a TestNG class.",
    "interaction": "Run from the test gutter, configure a report-producing run, or create a testng.xml suite.",
    "result": "The TestNG session executes selected tests and displays results or reports.",
    "next": "Compare dependency add, TestNG class template, gutter run, suite XML and report output.",
    "bytes": 13947,
    "sha": "90001f30231c918432d5cfd2a7c9986f0e1dc1f8de93dd8dee10d597446d0889"
  },
  {
    "slug": "viewing-and-exploring-test-results",
    "group": "testing-and-debugging",
    "ids": [
      "IDEA-085"
    ],
    "entry": "Open a completed test session in the Run tool window Test Runner tab.",
    "interaction": "Filter passed/ignored tests, inspect timing and console, jump to source, compare assertEquals values, browse history, and export or import results.",
    "result": "The tree, diff view and previous sessions expose failures and execution details.",
    "next": "Compare result tree filters, assertion diff, source jump, history, export/import and restored session.",
    "bytes": 13951,
    "sha": "89b4dd5fb3b70070872e3bd9a59b794383202768fece577976d4ef114aa375cb"
  },
  {
    "slug": "attach-to-process",
    "group": "testing-and-debugging",
    "ids": [
      "IDEA-075"
    ],
    "entry": "Choose Run > Attach to Process for local JVMs or create a Remote JVM Debug configuration.",
    "interaction": "Start remote JVM with a debug agent, select host/port or browse and filter processes, then attach; sources and debug info affect available actions.",
    "result": "Debug attaches to the selected process and can stop at source breakpoints.",
    "next": "Compare local process picker, PID search, remote options, attach failure and frame/source availability.",
    "bytes": 14106,
    "sha": "2506c07b11a0fb91ae047d0ffd7c68f8d1df7c2a88f908e1e93d7530e26156c5"
  },
  {
    "slug": "thread-dumps",
    "group": "testing-and-debugging",
    "ids": [
      "IDEA-089"
    ],
    "entry": "From a running process use Dump Threads, or choose Code > Analyze Stack Trace or Thread Dump for an external dump.",
    "interaction": "Inspect thread states, locks and frames, jump to source, and export the dump as text.",
    "result": "The dump viewer presents per-thread traces and lock information for diagnosis.",
    "next": "Compare Run toolbar capture, external import dialog, thread tree, source links and export.",
    "bytes": 11839,
    "sha": "70b1b432fa2293295e6f13be40620964f47fad4a1f089469c5b862ad48aac119"
  },
  {
    "slug": "analyzing-external-stacktraces",
    "group": "testing-and-debugging",
    "ids": [
      "IDEA-089"
    ],
    "entry": "Choose Code > Analyze Stack Trace or Thread Dump.",
    "interaction": "Paste an external trace, select optional unscrambling, then follow recognized file and line links.",
    "result": "The analyzed trace links matching frames to project source.",
    "next": "Compare dialog fields, trace recognition, optional plugin condition, unresolved frame and source navigation.",
    "bytes": 6705,
    "sha": "5c320b92eba253309c622a8bcd7c95ee545fe2e9751a789345dc6ce8b99f0e82"
  },
  {
    "slug": "configuring-inspection-severities",
    "group": "navigation-and-editor",
    "ids": [
      "IDEA-038"
    ],
    "entry": "Open Settings > Editor > Inspections and select an inspection.",
    "interaction": "Change severity globally or per scope, define a new level, and adjust its editor highlighting colors.",
    "result": "Findings use the chosen severity and visual treatment in applicable scopes.",
    "next": "Compare severity popup, scope override, new level, color editor and source highlight.",
    "bytes": 7742,
    "sha": "dbb14b3498c9e41f1f2130f02434b4b9e8467c78cd2ebade0e8af554aabca55e"
  },
  {
    "slug": "problems-tool-window",
    "group": "navigation-and-editor",
    "ids": [
      "IDEA-038",
      "IDEA-071"
    ],
    "entry": "Open View > Tool Windows > Problems from a project with findings.",
    "interaction": "Switch Current File, Project Errors and inspection results; use toolbar filters and context actions to navigate.",
    "result": "The selected pane lists findings and links them to source locations.",
    "next": "Compare rail button, tabs, toolbar filters, context menu, report pane and source jump.",
    "bytes": 18955,
    "sha": "fcdcab11c67f59f1ef4f07dec4b82029ddf28e97478531b289980df91a19ad5f"
  },
  {
    "slug": "running-inspections",
    "group": "navigation-and-editor",
    "ids": [
      "IDEA-038",
      "IDEA-041"
    ],
    "entry": "Choose Code > Inspect Code or Code > Analyze Code > Run Inspection by Name.",
    "interaction": "Select a scope, run all or one inspection, optionally inspect on commit or run Qodana analysis.",
    "result": "Inspection results appear in the Problems/report view with severity and source links.",
    "next": "Compare scope dialog, name search, results tree, commit option and Qodana entry.",
    "bytes": 12213,
    "sha": "ee813f5b735df1e0861c8a0c7ad1d195bcc0ce62850981c8483230d26cd64219"
  },
  {
    "slug": "using-services-tool-window",
    "group": "navigation-and-editor",
    "ids": [
      "IDEA-073",
      "IDEA-074"
    ],
    "entry": "Choose View > Tool Windows > Services.",
    "interaction": "Add run/debug configuration types, inspect sessions, and view query result sets or execution output in the service tree.",
    "result": "Running services and their sessions appear in one navigable pane.",
    "next": "Compare rail entry, Add Services popup, configuration tree, session selection and output tabs.",
    "bytes": 4568,
    "sha": "e8b76f20dd316f5d6cef3d2ee6151b3d58242a5d52e701bb0dd14606c7b364df"
  },
  {
    "slug": "javadocs",
    "group": "navigation-and-editor",
    "ids": [
      "IDEA-008",
      "IDEA-014"
    ],
    "candidate": {
      "id": "IDEA-CAND-109-003",
      "title": "Javadoc 작성·렌더링·생성"
    },
    "entry": "At a Java declaration type /** and Enter, invoke a documentation context action, or choose Tools > Generate Javadoc.",
    "interaction": "Edit tags, convert comments to Markdown, toggle rendered view in the gutter and configure rendering appearance.",
    "result": "Documentation appears in source or rendered form, and generation creates Javadoc output.",
    "next": "Compare auto-comment, intention popup, Markdown conversion, rendered gutter toggle and Generate dialog.",
    "bytes": 38426,
    "sha": "98041cd790abe0b1e8f41046cd1bf2e6ef6b885dfb1fa2e0490cfe9c164882e1"
  },
  {
    "slug": "finding-and-replacing-text-in-project",
    "group": "navigation-and-editor",
    "ids": [
      "IDEA-003"
    ],
    "candidate": {
      "id": "IDEA-CAND-109-004",
      "title": "프로젝트 전체 텍스트 검색·치환"
    },
    "entry": "Choose Edit > Find > Find in Files or Replace in Files.",
    "interaction": "Set words, case, file types and scope, inspect hits, replace selected matches or open them in Find tool window.",
    "result": "The results list navigates to matches and accepted replacements update project files.",
    "next": "Compare Find/Replace dialogs, scope and filters, result preview, replacement confirmation and Find window.",
    "bytes": 9121,
    "sha": "ee86e10e587cd11f5f78efee008378ec1518d9f2cba5ff22a839b167d5e9bea9"
  },
  {
    "slug": "full-line-code-completion",
    "group": "navigation-and-editor",
    "ids": [
      "IDEA-007"
    ],
    "entry": "Enable the Full Line Code Completion plugin and Inline Completion settings on supported hardware.",
    "interaction": "Type code to inspect a gray inline line suggestion, accept or dismiss it, and adjust shortcut or model settings.",
    "result": "An accepted full-line suggestion inserts the proposed code at the caret.",
    "next": "Compare plugin/hardware condition, inline suggestion, acceptance, dismissal and settings.",
    "bytes": 6510,
    "sha": "9f2dc0a0c2c980fb60e10086d8de1a95bdc810be909e4ab9bd70d26153d70c55"
  },
  {
    "slug": "postfix-code-completion",
    "group": "navigation-and-editor",
    "ids": [
      "IDEA-009"
    ],
    "entry": "Type an expression followed by a postfix such as .if in a supported editor.",
    "interaction": "Choose a postfix transformation, enable/disable or rename templates in Settings > Editor > General > Postfix Completion, and create a custom template.",
    "result": "The expression transforms into the selected code construct.",
    "next": "Compare postfix popup, transformed source, disabled template, custom template and sharing.",
    "bytes": 5139,
    "sha": "8d74283213fb191bb4d43b6480b74ff562d4463b2134b8fb1de4aa1aca59de53"
  },
  {
    "slug": "generify-refactoring",
    "group": "navigation-and-editor",
    "ids": [
      "IDEA-033",
      "IDEA-034"
    ],
    "entry": "Enable Additional Java Refactorings plugin and select a method, class, package or directory containing raw types.",
    "interaction": "Invoke Convert Raw Types to Generics and review the proposed type changes.",
    "result": "Supported raw uses become parameterized generics across the selected scope.",
    "next": "Compare plugin state, scope entry, conversion dialog, preview, resulting types and undo.",
    "bytes": 3584,
    "sha": "d27deb01730dd9f41a209ab1541814ba81218a2c89ee472c69ecbdf14adbb608"
  },
  {
    "slug": "invert-boolean-refactoring",
    "group": "navigation-and-editor",
    "ids": [
      "IDEA-033",
      "IDEA-034"
    ],
    "entry": "Place the caret on a boolean method or variable and invoke Invert Boolean.",
    "interaction": "Set the new name in the refactoring dialog and review rewritten uses.",
    "result": "The declaration and uses invert their logical condition consistently.",
    "next": "Compare context action, rename field, preview, generated negations and undo.",
    "bytes": 1809,
    "sha": "8601935b3dff5ea7887cac220de7367fcb3e2f1a3f2b4264a40d97be16da9a54"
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
  'idea-official-body-review-addendum-108'
];
const priorUrls = new Set();
for (const file of previousFiles) {
  const previous = await readJson(file);
  for (const row of previous.entries ?? previous.topics ?? []) priorUrls.add(normalizedUrl(row.officialUrl));
}
if (priorUrls.size !== 385) throw new Error(`Expected 385 prior unique reviewed topics, found ${priorUrls.size}.`);
const bySlug = new Map(census.topics.map(topic => [topic.slug.replace(/\.html$/u, ''), topic]));
const validIds = new Set(requirements.rows.map(row => row.id));
if (rows.length !== 40 || new Set(rows.map(row => row.slug)).size !== rows.length) throw new Error('The batch must contain 40 unique topics.');
const candidateIds = rows.flatMap(row => row.candidate ? [row.candidate.id] : []);
if (new Set(candidateIds).size !== candidateIds.length || candidateIds.some(id => !/^IDEA-CAND-109-\d{3}$/u.test(id))) {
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
  '# IntelliJ 공식 본문 검토 0.109', '',
  `2026-12-05. [공식 주제 원장](idea-official-topic-census-20261205.md)의 ${counts.officialTopics}개 중 기존 고유 본문 ${counts.previousUniqueBodyReviewed}개와 겹치지 않는 **${counts.newUniqueBodyReviewed}개**를 검토했다. [항목별 기록](idea-official-body-review-addendum-109.json)은 공식 Markdown 본문 크기·SHA-256, 연결 요구사항과 화면 입력 단계를 보관한다. 누적 고유 검토는 **${counts.currentUniqueBodyReviewed}/${counts.officialTopics}**, 아직 검토 기록이 없는 주제는 **${counts.topicsWithoutRecordedBodyReview}개**다. 기존 요구사항 밖의 후보는 **${counts.newRequirementCandidates}개**다.`, '',
  '| 공식 주제 | 연결 요구사항 | 다음에 대조할 입력 |', '| --- | --- | --- |',
  ...entries.map(entry => `| [${entry.officialTitle}](${entry.officialUrl}) | ${entry.relatedRequirementIds.join(', ')}${entry.newRequirementCandidate ? `; ${entry.newRequirementCandidate.id}` : ''} | ${entry.nextSameInputCheck} |`), '',
  '## 신규 요구사항 후보', '',
  ...document.newRequirementCandidates.map(candidate => `- ${candidate.id}: ${candidate.title} ([공식 문서](${candidate.sourceTopic}))`), '',
  '이 검토는 공식 문서의 동작과 조건만 기록한다. IntelliJ 원본 설치본이나 Rocketbrain 설치본의 버튼·키·마우스 입력을 새로 확인하지 않았고, 소스 구현도 재판정하지 않았다. 원본·설치본 동일 입력 수락은 이번 40개 모두 **0**이다.', '',
  '프로젝트·모듈 설정과 Maven 동기화, Spring/JPA 콘솔, 테스트 결과, JVM 연결과 Java Stream 추적의 입력·결과를 별도 관찰 단계로 남겼다.', '',
  '`node scripts/build-idea-official-body-overlay-109.mjs --check`는 고유 주제·요구사항 ID·산출물 재생성을 검사한다. `--verify-live`를 더하면 현재 공식 Markdown 본문의 바이트 수와 SHA-256도 확인한다.', ''
].join('\n');
const jsonText = JSON.stringify(document, null, 2) + '\n';
const outputs = [
  [new URL('../docs/idea-official-body-review-addendum-109.json', import.meta.url), jsonText],
  [new URL('../docs/idea-official-body-review-overlay-109.md', import.meta.url), markdown]
];
for (const [file, expected] of outputs) {
  if (args.has('--write')) await writeFile(file, expected);
  else if ((await readFile(file, 'utf8')) !== expected) throw new Error(`Generated output differs: ${file.pathname}`);
}
console.log(JSON.stringify({ counts, verifiedLive: args.has('--verify-live'), checked: !args.has('--write') }));
