import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const readJson = async name => JSON.parse(await readFile(new URL(`../docs/${name}.json`, import.meta.url), 'utf8'));
const canonicalUrl = slug => `https://www.jetbrains.com/help/idea/2026.3/${slug}.html`;
const normalizedUrl = url => url.replace(/\.html\.md$/u, '.html');
const rows = [
  {
    "slug": "accessing-files-on-remote-hosts",
    "group": "remote-files",
    "ids": [
      "IDEA-111"
    ],
    "entry": "Enable FTP/SFTP/WebDAV Connectivity in Settings > Plugins; open Tools > Deployment > Browse Remote Host or View > Tool Windows > Remote Host.",
    "interaction": "Select a configured server in the Remote Host tree; create, rename, move or delete items from context menus, or choose Edit Local File and Compare with Local Version.",
    "result": "The tree reflects server files and the local editor or diff opens for the chosen file.",
    "next": "Compare plugin gate, two menu paths, server selector, context actions and local-copy/diff panes.",
    "bytes": 4336,
    "sha": "e33b279dc80c4b9b3ba31129de780a82f75282d6044f9807288f2cfa2f9eb283"
  },
  {
    "slug": "command-line-code-inspector",
    "group": "cli-tools",
    "ids": [
      "IDEA-038",
      "IDEA-040"
    ],
    "candidate": {
      "id": "IDEA-CAND-118-001",
      "title": "Headless inspection launcher and offline Problems import"
    },
    "entry": "From a Windows shell invoke idea64.exe inspect <project> <inspection-profile> <output> [options].",
    "interaction": "Choose an inspection profile, output format and scope/verbosity; then open Code > Analyze Code > View Offline Inspection Results and select the output directory.",
    "result": "A headless run writes XML, JSON or plain results and the Problems offline view loads supported reports.",
    "next": "Compare CLI options, running-instance constraint, SDK/trust prerequisites and offline import dialog/result.",
    "bytes": 5572,
    "sha": "77f15029f627c1ec342a3417f0cf5c1ece08a958f17ff222a8493f8e2e061e06"
  },
  {
    "slug": "command-line-differences-viewer",
    "group": "cli-tools",
    "ids": [
      "IDEA-093"
    ],
    "candidate": {
      "id": "IDEA-CAND-118-002",
      "title": "External command-line diff and merge entry points"
    },
    "entry": "From a Windows shell invoke idea64.exe diff with two or three paths, or no paths.",
    "interaction": "Pass versions to compare, or invoke without paths for an empty viewer.",
    "result": "A two- or three-file diff viewer opens for supplied paths.",
    "next": "Compare CLI argument handling, blank viewer and diff layout.",
    "bytes": 2460,
    "sha": "72baf7572df98cc8f0f00085affb7cd52bb3cc6d2aa854b972c9d304f0ed8bc0"
  },
  {
    "slug": "command-line-formatter",
    "group": "cli-tools",
    "ids": [
      "IDEA-010"
    ],
    "candidate": {
      "id": "IDEA-CAND-118-003",
      "title": "Headless code formatter with profile and file-mask options"
    },
    "entry": "From a Windows shell invoke idea64.exe format on files or directories.",
    "interaction": "Choose recursive mode, code-style settings file, file mask or allow-defaults option.",
    "result": "Matching files are formatted according to the chosen style.",
    "next": "Compare command options, directory/file mask handling, style import and changed-file results.",
    "bytes": 6773,
    "sha": "9356955b8d7e90907e0c481f46876f19ae1e1f0be8be1126dc60c16d36f91ece"
  },
  {
    "slug": "command-line-merge-tool",
    "group": "cli-tools",
    "ids": [
      "IDEA-093"
    ],
    "entry": "From a Windows shell invoke idea64.exe merge <path1> <path2> [<base>] <output>.",
    "interaction": "Supply two edited versions, optional common base and output file; resolve differences in the Merge dialog.",
    "result": "The resolved content is saved to the specified output path.",
    "next": "Compare two/three-way argument branches, Merge dialog controls and saved output.",
    "bytes": 3407,
    "sha": "ff9c475b26d43a4e2c12ac6aca0528fbbf45bfe689ed3dcb79c34b3b5c4b834f"
  },
  {
    "slug": "configure-sdk-documentation",
    "group": "sdk-settings",
    "ids": [
      "IDEA-008",
      "IDEA-042"
    ],
    "candidate": {
      "id": "IDEA-CAND-118-004",
      "title": "Per-SDK external documentation URL and local archive configuration"
    },
    "entry": "Open File > Project Structure > SDKs and select an SDK's Documentation Path tab.",
    "interaction": "Add an external documentation URL or a downloaded local documentation directory/archive, then apply.",
    "result": "Quick or external documentation resolves against the selected SDK reference.",
    "next": "Compare Project Structure tabs, add URL/path actions, precedence and documentation popup/browser outcome.",
    "bytes": 3007,
    "sha": "c11c405e064239e6f286cf4120f16d4aafc79e6b14d4c28ed705aafd834fd3c5"
  },
  {
    "slug": "connect-to-devcontainer",
    "group": "remote-project",
    "ids": [
      "IDEA-098"
    ],
    "entry": "Choose Start Dev Container from the Welcome screen or from an open project.",
    "interaction": "Select a project/container definition and follow the linked start flow.",
    "result": "The project runs in an isolated Dev Container environment.",
    "next": "Compare Welcome/open-project entry choices, definition selection, progress and opened project context.",
    "bytes": 3167,
    "sha": "4c9945c479618a2610f74d2f0d91043709d344e936cd70da45035a14874593e3"
  },
  {
    "slug": "connect-to-oracle-cloud-by-using-wallets",
    "group": "db-cloud-auth",
    "ids": [
      "DG-003",
      "DG-004",
      "DG-005",
      "DG-009",
      "DG-012"
    ],
    "entry": "Open Database > Data Sources and Drivers, duplicate the Oracle driver under Drivers for Cloud OCI setup.",
    "interaction": "Add native library path and Oracle JARs, configure wallet/TNS or Thin versus OCI connection settings and Test Connection.",
    "result": "An Oracle Cloud data source uses the selected wallet and driver mode to connect.",
    "next": "Compare driver duplicate, native/JAR selectors, wallet file fields, Thin/OCI branch and test result.",
    "bytes": 8751,
    "sha": "b8f9cef5f666db711157c77d7c705b06794de1ecdd6fc0b8742310847d7e43b2"
  },
  {
    "slug": "connecting-to-sql-server-express-localdb",
    "group": "db-local-auth",
    "ids": [
      "DG-003",
      "DG-006",
      "DG-011"
    ],
    "entry": "Choose File > New > Data Source > Microsoft SQL Server LocalDB or Database toolbar New > Data Source > Microsoft SQL Server LocalDB.",
    "interaction": "Choose default or URL-only connection, instance and authentication mode; download driver if needed, then Test Connection.",
    "result": "The LocalDB instance appears as a data source or an auth/driver diagnostic is shown.",
    "next": "Compare both entry paths, instance selector, Windows/domain/Kerberos/no-auth branches, URL mode and test.",
    "bytes": 11177,
    "sha": "1a14901b1b3692294e2b3b6e8d16233cffe1dac50fe7a26a30f5014ce58d0d81"
  },
  {
    "slug": "create-a-cockroachdb-data-source-for-a-cockroachdb-basic-cluster",
    "group": "db-cloud-auth",
    "ids": [
      "DG-003",
      "DG-012",
      "DG-017"
    ],
    "entry": "Database toolbar New > Data Source > CockroachDB.",
    "interaction": "Enter cluster host/credentials or URL, set the Advanced options cluster parameter, Test Connection and select Schemas.",
    "result": "The cloud cluster and selected schemas appear in Database.",
    "next": "Compare URL/default modes, Advanced options table, test feedback and Schemas selector.",
    "bytes": 7657,
    "sha": "0cae5efc2dc4dc12dbd2211f082fe4a7a70601ff12c8044d2b16d571430ef8c4"
  },
  {
    "slug": "create-amazon-redshift-data-source-with-okta",
    "group": "db-cloud-auth",
    "ids": [
      "DG-003",
      "DG-012"
    ],
    "entry": "Database toolbar New > Data Source > Amazon Redshift.",
    "interaction": "Configure IAM JDBC URL with Okta browser SAML credentials provider and login URL, Test Connection and complete browser sign-in.",
    "result": "The data source saves after browser authentication succeeds.",
    "next": "Compare JDBC fields, external-browser prompt, return-to-IDE state, test and save.",
    "bytes": 6743,
    "sha": "b3cb2dd210d7fd916389e375841064362329eb623fd297234175a51906362751"
  },
  {
    "slug": "create-amazon-redshift-data-source-with-saml-authentication",
    "group": "db-cloud-auth",
    "ids": [
      "DG-003",
      "DG-012"
    ],
    "entry": "Database toolbar New > Data Source > Amazon Redshift.",
    "interaction": "Configure SAML credentials provider and JumpCloud login URL in JDBC settings, Test Connection and complete browser sign-in.",
    "result": "The Redshift data source connects after identity-provider confirmation.",
    "next": "Compare SAML URL/provider fields, browser handoff, test result and saved source.",
    "bytes": 6513,
    "sha": "6e3ba68f7098e4e188e8c07e2b551a5677ff17bf7aa2359dbf4d58477ba57fe7"
  },
  {
    "slug": "create-redis-data-source-for-azure-cache-for-redis",
    "group": "db-cloud-auth",
    "ids": [
      "DG-003",
      "DG-008",
      "DG-012"
    ],
    "entry": "Database toolbar New > Data Source > Redis.",
    "interaction": "Enter Azure Redis host/port/database credentials, enable Use SSL on SSH/SSL tab if needed and Test Connection.",
    "result": "Azure Cache for Redis appears as a connected source.",
    "next": "Compare Redis URL, authentication, SSL checkbox, Test Connection and tree.",
    "bytes": 4657,
    "sha": "d1d0723893d2a02f4c97462aed5bfbc5675816a9a8a1f1976d095ba3bb423852"
  },
  {
    "slug": "create-snowflake-data-source-with-google-sso-and-mfa",
    "group": "db-cloud-auth",
    "ids": [
      "DG-003",
      "DG-012"
    ],
    "entry": "Database toolbar New > Data Source > Snowflake.",
    "interaction": "Choose Authenticator mode, enter warehouse/database/schema/user, Test Connection and complete Google SSO and authenticator MFA in browser.",
    "result": "The Snowflake source saves after browser authentication.",
    "next": "Compare Authenticator fields, SSO/MFA browser sequence, test and save.",
    "bytes": 8857,
    "sha": "fdd55be8077c19db5416f37a034a22864af484de2e94bac95b29b439d43b35d4"
  },
  {
    "slug": "create-snowflake-data-source-with-key-pair-authentication",
    "group": "db-cloud-auth",
    "ids": [
      "DG-003",
      "DG-009",
      "DG-012"
    ],
    "entry": "Database toolbar New > Data Source > Snowflake.",
    "interaction": "Choose Authenticator mode, leave password empty, select SSL client key file and configure the key-pair properties, then Test Connection.",
    "result": "The source authenticates with the configured key pair.",
    "next": "Compare auth dropdown, SSL key file picker, password-empty branch and test.",
    "bytes": 5652,
    "sha": "2e92cbe312d0dc955306cd7c337ed2eb3da43e8f38a83992c68c721defab97fb"
  },
  {
    "slug": "create-snowflake-data-sources-with-okta-and-duo",
    "group": "db-cloud-auth",
    "ids": [
      "DG-003",
      "DG-012"
    ],
    "entry": "Database toolbar New > Data Source > Snowflake.",
    "interaction": "Configure external-browser Authenticator and Okta user; Test Connection and finish Okta security method or Duo MFA.",
    "result": "The Snowflake source saves after the identity challenge is completed.",
    "next": "Compare Okta versus Duo MFA branch, browser handoff, return-to-IDE state and test.",
    "bytes": 15199,
    "sha": "40b1091c329075b89809eb89c1378925154b5fb5d2e4782fb22b1b88a7dca20c"
  },
  {
    "slug": "debug-graalvm-native",
    "group": "debug-native",
    "ids": [
      "IDEA-075",
      "IDEA-080"
    ],
    "candidate": {
      "id": "IDEA-CAND-118-005",
      "title": "GraalVM native-image debugging and attach configuration"
    },
    "entry": "Install GraalVM Native Debugger; choose a GraalVM Native Image run configuration or Run widget > Edit Configurations > GraalVM Native Attach.",
    "interaction": "Provide symbol-rich native executable, matching source and optional gdbserver; press Debug and use debugger controls.",
    "result": "The native process stops at breakpoints with source and variables available under supported conditions.",
    "next": "Compare plugin prerequisite, Native Image/Attach dialogs, Debug button, source mapping and stop behavior.",
    "bytes": 7980,
    "sha": "03383f1899537bbb7a13add080def2a33a189a93dab1c412530de1ca84b07197"
  },
  {
    "slug": "debugging-in-kubernetes",
    "group": "kubernetes-debug",
    "ids": [
      "IDEA-100",
      "IDEA-075"
    ],
    "candidate": {
      "id": "IDEA-CAND-118-006",
      "title": "Kubernetes ephemeral debug container and Telepresence controls"
    },
    "entry": "Enable Kubernetes plugin; open View > Tool Windows > Services, right-click a running pod and choose Ephemeral Debug Containers > Attach Busybox or Attach Custom.",
    "interaction": "In custom dialog choose pod, target, image, executable and options; use recent command settings under Build, Execution, Deployment > Kubernetes > Cluster Interaction.",
    "result": "An ephemeral container attaches to the pod and recent kubectl debug configurations can be reused.",
    "next": "Compare Services context/toolbar, custom dialog, recent commands settings, attach output and Telepresence branch.",
    "bytes": 16851,
    "sha": "6b3e12dac79a41ae7bcd124c9c2d4b297c203ef8de4bca58bde47b8303528a36"
  },
  {
    "slug": "debugging-oracle-pl-sql-code",
    "group": "db-debug",
    "ids": [
      "DG-024",
      "DG-081"
    ],
    "candidate": {
      "id": "DG-CAND-118-007",
      "title": "Oracle PL/SQL routine and trigger debugger with stepping modes"
    },
    "entry": "Open Oracle Query Console, create a routine or trigger; choose SQL Scripts > Recompile with DEBUG on the object.",
    "interaction": "Open the object, use Run Procedure or a triggering anonymous block, set breakpoints, choose session/parameters and Debug; select Graceful or Native stepping in Settings > Debugger > Stepping.",
    "result": "Execution pauses in PL/SQL source or trigger with stepping controls.",
    "next": "Compare recompile dialog, Execute Routine/session picker, breakpoint markers, Debug entry and stepping mode.",
    "bytes": 11381,
    "sha": "8041901ef7477c2a36ea624e4c815067092262b3d3fd9633b40311f8fc72ae46"
  },
  {
    "slug": "deploying-a-web-app-into-an-app-server-container",
    "group": "java-deployment",
    "ids": [
      "IDEA-068",
      "IDEA-099"
    ],
    "entry": "Create a Jakarta EE Web application via Welcome New Project or File > New Project; use Build > Build Artifacts.",
    "interaction": "Build WAR, pull Tomcat/WildFly image in Services, choose Create Container, map port and artifact deployment path, then Run.",
    "result": "The Java web application becomes accessible through the container's local URL.",
    "next": "Compare project wizard, artifact build dialog, Services image menu, Create Docker Configuration and browser result.",
    "bytes": 4474,
    "sha": "ec28e195c09d1fb611509908c69218db6f5e0f896054b19e3febdbf523f2585b"
  },
  {
    "slug": "deploying-applications",
    "group": "remote-deployment",
    "ids": [
      "IDEA-111",
      "IDEA-068"
    ],
    "entry": "Enable FTP/SFTP/WebDAV Connectivity and configure server access under deployment settings.",
    "interaction": "Choose in-place, local or remote server mapping; upload local project files or download server files through the configured root.",
    "result": "Project files are transferred or mapped to a server URL as configured.",
    "next": "Compare plugin gate, configuration types, root/path mapping and upload/download actions.",
    "bytes": 4287,
    "sha": "e9fdf6c54b4082594a0612d000afaf2a9a74bc002f502340aadb71e1f3c5f470"
  },
  {
    "slug": "docker-image-run-configuration",
    "group": "docker-run",
    "ids": [
      "IDEA-099",
      "IDEA-073"
    ],
    "entry": "Open Run > Edit Configurations > Add New Configuration > Docker Image.",
    "interaction": "Select Docker server and image; set command, ports, bind mounts, environment, Before launch, tool-window activation and command preview.",
    "result": "A container starts from the selected image with the chosen runtime options.",
    "next": "Compare configuration fields, Modify options menu, command preview and Services/Run output.",
    "bytes": 10474,
    "sha": "8a2cdc2d3ed27b0f0457d4fe83ac91e085932fbdae2492cb079653f38c7d8cbf"
  },
  {
    "slug": "docker-run-configurations",
    "group": "docker-run",
    "ids": [
      "IDEA-099",
      "IDEA-073"
    ],
    "entry": "Open Run > Edit Configurations > Add New Configuration > Docker group.",
    "interaction": "Choose Image, Dockerfile or Compose type, or add a Docker configuration as Before launch for another run configuration.",
    "result": "The chosen container workflow runs before or alongside the target process.",
    "next": "Compare type selector, automatically generated configurations, Before launch picker and execution order.",
    "bytes": 3719,
    "sha": "5d53a1a525a07884dc0f7330a0723bdcf8f67b07a74ec242495b18e643180fbf"
  },
  {
    "slug": "docker-run-targets",
    "group": "docker-run",
    "ids": [
      "IDEA-099",
      "IDEA-073"
    ],
    "entry": "Open Settings > Build, Execution, Deployment > Run Targets and add Docker.",
    "interaction": "Configure Docker target and choose it in an application run/debug configuration.",
    "result": "The application runs or debugs inside the target container environment.",
    "next": "Compare target settings, run-configuration target selector and runtime/debug output.",
    "bytes": 2089,
    "sha": "d87b3a83437b2d43eda8425ed0e3a58b9e9ed684bd414c6f40fd785f02b9a54b"
  },
  {
    "slug": "docker-tutorial-tomcat-debug",
    "group": "java-container-debug",
    "ids": [
      "IDEA-068",
      "IDEA-075",
      "IDEA-099"
    ],
    "entry": "Clone a Java web project via File > New > Project from Version Control, build WAR exploded via Build > Build Artifacts and run Compose from the services gutter icon.",
    "interaction": "Start Remote JVM Debug configuration, set a breakpoint in the Java resource and request the Tomcat endpoint.",
    "result": "The request pauses at the source breakpoint in the remote container process.",
    "next": "Compare clone/window prompt, artifact build, Compose gutter run, remote attach, breakpoint and pause.",
    "bytes": 5352,
    "sha": "603b3bfd62b50af8ee03a1799ee12252275212d2f0bced152bc1cf85664b7004"
  },
  {
    "slug": "dockerfile-run-configuration",
    "group": "docker-run",
    "ids": [
      "IDEA-099",
      "IDEA-073"
    ],
    "entry": "Open Run > Edit Configurations > Add New Configuration > Dockerfile.",
    "interaction": "Choose Docker server, Dockerfile/context and image tag; set runtime ports, mounts, environment, Before launch and command preview.",
    "result": "An image is built from Dockerfile and a container starts from it.",
    "next": "Compare configuration fields, Modify options, build output, image/container nodes and command preview.",
    "bytes": 11938,
    "sha": "73daaab1e36b2b627b7aaf0c0619b2b257f5b47d3f11683c0cb49b30fcb289eb"
  },
  {
    "slug": "dockerize-java-app",
    "group": "java-container-run",
    "ids": [
      "IDEA-099",
      "IDEA-073"
    ],
    "entry": "Create a Java project, add Dockerfile from Project tree New > File and use its gutter Run on Docker action.",
    "interaction": "Build/run the generated Dockerfile configuration; locate image in Services and optionally choose Push Image.",
    "result": "Java output appears from the container and the built image may be pushed to a selected registry.",
    "next": "Compare Java wizard, New File popup, Dockerfile gutter action, Services image menu and Push dialog.",
    "bytes": 6567,
    "sha": "25beb7dd8349d1c37b3caaf96c13a214a8afc760f2c3ecad842973f0f4075a24"
  },
  {
    "slug": "editing-data-in-mongodb",
    "group": "mongodb-grid",
    "ids": [
      "DG-003",
      "DG-062",
      "DG-064",
      "DG-065"
    ],
    "entry": "Double-click a MongoDB collection in Database to open its data editor.",
    "interaction": "Edit cell, preview pending DML, Add/Delete Row or Add/Delete Column through context/toolbar, edit long values/types and Submit.",
    "result": "MongoDB documents and fields change after submission; the grid refreshes.",
    "next": "Compare collection grid context/toolbar, unset fields, type editor, pending preview and Submit result.",
    "bytes": 4107,
    "sha": "9d5e4117493cf641aa648b8392091595edda4ee9024fc45f79bd26badd6b2071"
  },
  {
    "slug": "interactive-debugger-console",
    "group": "javascript-debug",
    "ids": [
      "IDEA-106",
      "IDEA-080"
    ],
    "entry": "Debug a JavaScript application or test in a supported Chromium browser and open the Console pane.",
    "interaction": "Type at the REPL prompt and press Enter; follow source links, filter severities and expand grouped console messages.",
    "result": "Expressions evaluate and console logs/stack traces link to source while debugging.",
    "next": "Compare debug-only pane visibility, completion, object preview, source links and filter/group controls.",
    "bytes": 4732,
    "sha": "0145b083a84ba42c0f386340064b06eabeaef2d4a944497ba07ac09682174d77"
  },
  {
    "slug": "introspection",
    "group": "db-metadata",
    "ids": [
      "DG-017",
      "DG-019",
      "DG-020",
      "DG-021",
      "DG-027"
    ],
    "entry": "In Database click the N-of-M schema selector, or open Data Sources and Drivers > Schemas (properties shortcut).",
    "interaction": "Select schemas/databases, set Load sources for on Options and choose introspection type/level; refresh selected objects when needed.",
    "result": "Selected metadata populates the tree and resolves SQL references; hidden Object filter entries do not change scope.",
    "next": "Compare N-of-M popup, Schemas/Options tabs, introspection level controls, refresh scope and SQL resolution.",
    "bytes": 9258,
    "sha": "cd50328725917025b3f9eb287730ef8744d7b3561f1cbaa8c1ca96721e250c94"
  },
  {
    "slug": "jakarta-data",
    "group": "jakarta-repository",
    "ids": [
      "IDEA-068",
      "IDEA-060",
      "IDEA-062"
    ],
    "candidate": {
      "id": "IDEA-CAND-118-008",
      "title": "Jakarta Data repository and JDQL editor assistance"
    },
    "entry": "Enable Jakarta EE: Data plugin; choose Jakarta EE > Data in New Project wizard or add dependencies to an existing build.",
    "interaction": "Create a repository interface from Project > New > Java Class, annotate it and edit derived methods or JDQL; import build changes with Ctrl+Shift+O.",
    "result": "Repository methods receive completion/validation and may run in JPA Console.",
    "next": "Compare plugin gate, wizard dependency choices, New Class popup, JDQL diagnostics and JPA Console.",
    "bytes": 16608,
    "sha": "d8d7fadc7997b9cc86f1063e0c189a7afce78f8bb97ab86a5f177dd3584e127c"
  },
  {
    "slug": "jpa-buddy-spring-data",
    "group": "optional-jpa-buddy",
    "ids": [
      "IDEA-059",
      "IDEA-061"
    ],
    "candidate": {
      "id": "IDEA-CAND-118-009",
      "title": "Optional JPA Buddy repository and query generation dialogs"
    },
    "entry": "With the separate JPA Buddy plugin and dependencies installed, invoke New JPA Repository or its JPA Palette/editor toolbar.",
    "interaction": "Choose entity, repository parent/package/source root and query conditions; use Alt+Enter on an entity attribute to open Create Spring Data repository method.",
    "result": "The optional plugin generates repository interfaces, derived methods or annotated queries.",
    "next": "Compare optional plugin availability, repository wizard, palette/toolbar, intention popup, query condition grid and generated source.",
    "bytes": 19762,
    "sha": "bee6091d91982b53a6269b1f29dc9124b9f4f16397c599d41dc51fc12cab6dda"
  },
  {
    "slug": "package-analysis",
    "group": "dependency-security",
    "ids": [
      "IDEA-040",
      "IDEA-038"
    ],
    "entry": "Enable Package Checker; open pom.xml or build.gradle, or choose Code > Analyze Code > Vulnerable Dependencies.",
    "interaction": "Inspect highlighted versions, run scoped inspection, use Alt+Enter fixes or ignore with reason; view Security tab in Problems.",
    "result": "Vulnerable dependencies/APIs appear with severity and fix or ignore controls.",
    "next": "Compare plugin gate, editor markers, Analyze Code scope dialog, Problems Security tab, ignore reason and inspection settings.",
    "bytes": 10399,
    "sha": "7055017ed4126afa83cad96cd74d964800ef2d591c100d089395b19191005a9f"
  },
  {
    "slug": "configure-web-app-deployment",
    "group": "java-artifacts",
    "ids": [
      "IDEA-068",
      "IDEA-071"
    ],
    "entry": "Open File > Project Structure > Artifacts for a Web module.",
    "interaction": "Select pre-defined WAR exploded artifact or add Web Application: Exploded/Archive; set output directory and add static resources under Output Layout.",
    "result": "The artifact layout is ready for deployment as a directory or WAR.",
    "next": "Compare Project Structure Artifacts page, artifact type menu, Output Layout directory/copy dialogs and build output.",
    "bytes": 4037,
    "sha": "5ed7c79d99652ced96a322eebb3c3eab098f9e2880a5043968904d56e167abb1"
  },
  {
    "slug": "resource-files",
    "group": "java-resources",
    "ids": [
      "IDEA-014",
      "IDEA-071"
    ],
    "candidate": {
      "id": "IDEA-CAND-118-010",
      "title": "Compiler resource-file pattern and output copy rules"
    },
    "entry": "Open Settings > Build, Execution, Deployment > Compiler and inspect resource-file patterns.",
    "interaction": "Change the regular expression recognizing resources such as properties, images, XML and DTD, then build the project.",
    "result": "Matching non-code files are copied into the compiled output for classpath access.",
    "next": "Compare Compiler resource pattern field, defaults, build copy behavior and classpath resource loading.",
    "bytes": 1612,
    "sha": "9df40f0fd2527060ae54b5a6242119af30b3108feeafff0e6b3627ac78f241e0"
  },
  {
    "slug": "sql-for-mongodb",
    "group": "mongodb-sql",
    "ids": [
      "DG-003",
      "DG-031",
      "DG-044"
    ],
    "candidate": {
      "id": "DG-CAND-118-011",
      "title": "MongoDB SQL-to-JavaScript translation and preview"
    },
    "entry": "Write a SELECT query for a MongoDB or Amazon DocumentDB collection, then right-click it and choose Show Translated Script.",
    "interaction": "Inspect JS Script Preview, copy translated script or modify/run it; test supported JOIN/WHERE/GROUP BY/HAVING/ORDER BY/LIMIT/OFFSET and documented limits.",
    "result": "SQL is translated into a Mongo shell aggregation script or an unsupported construct reports an error.",
    "next": "Compare query context popup, translated preview/copy/run controls, supported clauses and rejection messages.",
    "bytes": 10378,
    "sha": "a35ae29b8c5b84ad71a481b61a8ea5ba275a225b6e552b26abf452dec7952411"
  },
  {
    "slug": "running-a-dbms-image",
    "group": "docker-database",
    "ids": [
      "IDEA-099",
      "DG-003"
    ],
    "entry": "Open Services > Docker connection > Images and pull a DBMS image.",
    "interaction": "Choose Create Container, set port publishing and environment, Run; inspect host port and add a matching Data Source in Database.",
    "result": "The DBMS container starts and a tested local data source appears in the Database tree.",
    "next": "Compare Services pull/container dialogs, port/environment controls, Inspect output and database connection test.",
    "bytes": 6874,
    "sha": "09e007e1860720828ba4a2b8e87c188bc8c63b804aac49bfa9d5526e9ce3169b"
  },
  {
    "slug": "running-ssh-terminal",
    "group": "remote-terminal",
    "ids": [
      "IDEA-101",
      "IDEA-096"
    ],
    "entry": "Enable FTP/SFTP/WebDAV Connectivity; set Tools > SSH Configurations and Settings > Tools > SSH Terminal; choose Tools > Start SSH Session.",
    "interaction": "Choose current Vagrant, fixed SSH configuration or select-on-every-run; configure encoding and choose a host if prompted.",
    "result": "A terminal session opens on the selected remote environment or SSH Session setup appears.",
    "next": "Compare plugin gate, SSH Terminal settings, session picker, missing-config dialog and terminal tab.",
    "bytes": 5569,
    "sha": "3622498f269f303840ca4650696a6f2ecd10d4cafc13735c3f1daf4f4017d3bb"
  },
  {
    "slug": "virtual-columns",
    "group": "db-virtual-schema",
    "ids": [
      "DG-026"
    ],
    "entry": "In Database tree right-click a table and choose New > Virtual Column.",
    "interaction": "Enter Name and Expression in Modify dialog; if prompted, choose where to save external-data XML.",
    "result": "A computed virtual column appears in the data grid and Database tree without altering server schema.",
    "next": "Compare New menu, expression dialog, external data save prompt, virtual icon and grid value.",
    "bytes": 4082,
    "sha": "579a548eeaa0451535d4db6e9d196e8c30dce0b80ea1685a912556b98f0bd76e"
  },
  {
    "slug": "working-with-user-files",
    "group": "sql-files",
    "ids": [
      "DG-032",
      "DG-045",
      "DG-031"
    ],
    "entry": "In Project tree right-click a directory and choose New > File with an .sql extension.",
    "interaction": "Configure file dialect via upper-right editor selector or Settings > Languages & Frameworks > SQL Dialects, then run file against chosen source/schema.",
    "result": "The SQL file uses its assigned dialect and execution configuration.",
    "next": "Compare New File popup, editor dialect selector, settings mapping and SQL-file run configuration.",
    "bytes": 3347,
    "sha": "8800f496acd717986bc547d091543dfcafec2247058808939c2c79d913e3d8f6"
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
  'idea-official-body-review-addendum-117'
];
const priorUrls = new Set();
for (const file of previousFiles) {
  const previous = await readJson(file);
  for (const row of previous.entries ?? previous.topics ?? []) priorUrls.add(normalizedUrl(row.officialUrl));
}
if (priorUrls.size !== 745) throw new Error(`Expected 745 prior unique reviewed topics, found ${priorUrls.size}.`);
const bySlug = new Map(census.topics.map(topic => [topic.slug.replace(/\.html$/u, ''), topic]));
const validIds = new Set(requirements.rows.map(row => row.id));
if (rows.length !== 40 || new Set(rows.map(row => row.slug)).size !== rows.length) throw new Error('The batch must contain 40 unique topics.');
const candidateIds = rows.flatMap(row => row.candidate ? [row.candidate.id] : []);
if (new Set(candidateIds).size !== candidateIds.length || candidateIds.some(id => !/^(?:IDEA|DG)-CAND-118-\d{3}$/u.test(id))) {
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
  '# IntelliJ 공식 본문 검토 0.118', '',
  `2026-12-05. [공식 주제 원장](idea-official-topic-census-20261205.md)의 ${counts.officialTopics}개 중 기존 고유 본문 ${counts.previousUniqueBodyReviewed}개와 겹치지 않는 **${counts.newUniqueBodyReviewed}개**를 검토했다. [항목별 기록](idea-official-body-review-addendum-118.json)은 공식 Markdown 본문 크기·SHA-256, 연결 요구사항과 화면 입력 단계를 보관한다. 누적 고유 검토는 **${counts.currentUniqueBodyReviewed}/${counts.officialTopics}**, 아직 검토 기록이 없는 주제는 **${counts.topicsWithoutRecordedBodyReview}개**다. 기존 요구사항 밖의 후보는 **${counts.newRequirementCandidates}개**다.`, '',
  '| 공식 주제 | 연결 요구사항 | 다음에 대조할 입력 |', '| --- | --- | --- |',
  ...entries.map(entry => `| [${entry.officialTitle}](${entry.officialUrl}) | ${entry.relatedRequirementIds.join(', ')}${entry.newRequirementCandidate ? `; ${entry.newRequirementCandidate.id}` : ''} | ${entry.nextSameInputCheck} |`), '',
  '## 신규 요구사항 후보', '',
  ...document.newRequirementCandidates.map(candidate => `- ${candidate.id}: ${candidate.title} ([공식 문서](${candidate.sourceTopic}))`), '',
  '이 검토는 공식 문서의 동작과 조건만 기록한다. IntelliJ 원본 설치본이나 Rocketbrain 설치본의 버튼·키·마우스 입력을 새로 확인하지 않았고, 소스 구현도 재판정하지 않았다. 원본·설치본 동일 입력 수락은 이번 40개 모두 **0**이다.', '',
  '원격 파일·CLI 도구·컨테이너 실행, 데이터베이스 클라우드 인증·메타데이터·MongoDB 편집의 진입점과 입력·결과 분기를 별도 관찰 단계로 남겼다.', '',
  '`node scripts/build-idea-official-body-overlay-118.mjs --check`는 고유 주제·요구사항 ID·산출물 재생성을 검사한다. `--verify-live`를 더하면 현재 공식 Markdown 본문의 바이트 수와 SHA-256도 확인한다.', ''
].join('\n');
const jsonText = JSON.stringify(document, null, 2) + '\n';
const outputs = [
  [new URL('../docs/idea-official-body-review-addendum-118.json', import.meta.url), jsonText],
  [new URL('../docs/idea-official-body-review-overlay-118.md', import.meta.url), markdown]
];
for (const [file, expected] of outputs) {
  if (args.has('--write')) await writeFile(file, expected);
  else if ((await readFile(file, 'utf8')) !== expected) throw new Error(`Generated output differs: ${file.pathname}`);
}
console.log(JSON.stringify({ counts, verifiedLive: args.has('--verify-live'), checked: !args.has('--write') }));
