import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const readJson = async name => JSON.parse(await readFile(new URL(`../docs/${name}.json`, import.meta.url), 'utf8'));
const canonicalUrl = slug => `https://www.jetbrains.com/help/idea/2026.3/${slug}.html`;
const normalizedUrl = url => url.replace(/\.html\.md$/u, '.html');
const rows = [
  {
    "slug": "cannot-connect-to-mysql-5-1",
    "group": "db-legacy-driver",
    "ids": [
      "DG-001",
      "DG-004",
      "DG-005"
    ],
    "entry": "Choose File > New > Data Source > MySQL or Database toolbar New > Data Source > MySQL.",
    "interaction": "Follow either Driver > MySQL for 5.1 and Download, or Go to Driver > Driver Files version 5.1.40; enter URL/credentials, Test Connection and select schemas.",
    "result": "A MySQL 5.1 source appears or the connection error remains visible.",
    "next": "Compare both driver-version routes, download prompt, test feedback, Schemas tab and tree.",
    "bytes": 6565,
    "sha": "e397fd54abd479aa2b03def81cfa894748fd454628abe8fe013c000b451655b4"
  },
  {
    "slug": "connect-to-bigquery",
    "group": "db-cloud-auth",
    "ids": [
      "DG-003",
      "DG-012",
      "DG-017"
    ],
    "entry": "Choose File > New > Data Source > Google BigQuery or Database toolbar New > Data Source > Google BigQuery.",
    "interaction": "Select Google User Account, service account key, application default credentials or access/refresh token; complete authorization-code dialog when required, Test Connection and select project/datasets.",
    "result": "A BigQuery data source and selected datasets appear after authentication.",
    "next": "Compare all auth modes, browser/code handoff, key-file picker, Test Connection and Schemas tab.",
    "bytes": 20353,
    "sha": "a6ce548831ea8012e84a68a30a91d6c570752d93b04b8c30615a2921b9a50ab9"
  },
  {
    "slug": "how-to-connect-to-cassandra-with-ssl",
    "group": "db-secure-connection",
    "ids": [
      "DG-003",
      "DG-005",
      "DG-008",
      "DG-009"
    ],
    "entry": "Create Apache Cassandra source from File > New or Database toolbar New > Data Source.",
    "interaction": "Enter host/keyspace/credentials, choose driver version, set truststore/keystore VM options and JDBC sslenabled=true, then Test Connection.",
    "result": "The SSL connection succeeds and selected keyspaces appear in Database.",
    "next": "Compare driver version, Advanced VM options, JDBC URL, Test Connection and keyspace selector.",
    "bytes": 6771,
    "sha": "665c54e18fa1c0abe043c93e0457201fd9e1c03341e88e318cedff70c760e575"
  },
  {
    "slug": "how-to-connect-to-heroku-postgres",
    "group": "db-cloud-connection",
    "ids": [
      "DG-003",
      "DG-008",
      "DG-012"
    ],
    "entry": "Create a PostgreSQL source from File > New or Database toolbar New > Data Source.",
    "interaction": "Enter Heroku Postgres credentials, enable Use SSL and set the documented non-validating SSL factory property, then Test Connection.",
    "result": "The Heroku database connects under the selected certificate-validation setting.",
    "next": "Compare General/SSH-SSL/Advanced tabs, property editing, test and schema selection.",
    "bytes": 5470,
    "sha": "b0e1fda02ac605d568d2cdcdaf5e0c7560bee40bdd57acfbd5b9992df18ae197"
  },
  {
    "slug": "how-to-connect-to-oracle-with-oci",
    "group": "db-oci-driver",
    "ids": [
      "DG-003",
      "DG-004",
      "DG-005",
      "DG-012"
    ],
    "entry": "In Data Sources and Drivers duplicate Oracle driver, then add Native Library Path for Instant Client.",
    "interaction": "Create Oracle source using TNS connection type and OCI driver, choose the duplicated driver/TNSADMIN/TNS name and Test Connection.",
    "result": "The Oracle service connects using the OCI native libraries.",
    "next": "Compare duplicate driver flow, native path, TNS completion, driver-mode branch and test result.",
    "bytes": 7289,
    "sha": "d1eb6b3fd1d32375faa44c2f781f720f0c074940c503343564191fceb4fb3f48"
  },
  {
    "slug": "editing-individual-files-on-remote-hosts",
    "group": "remote-files",
    "ids": [
      "IDEA-111"
    ],
    "entry": "With FTP/SFTP/WebDAV plugin enabled, choose Deployment > Edit Remote File or open Remote Host via Tools > Deployment > Browse Remote Host.",
    "interaction": "Double-click a server file, edit in its temporary editor with status toolbar, then upload, compare or revert before closing.",
    "result": "Uploaded edits reach the remote file; unuploaded edits prompt and are discarded on close.",
    "next": "Compare default-host menu, Remote Host tree, editor status toolbar, upload/compare/revert and close prompt.",
    "bytes": 5248,
    "sha": "d0db9397134ba736e700e5608a25a80fe3a8b4160f373f7ccc87049cb0e64a3a"
  },
  {
    "slug": "excluding-files-and-folders-from-deployment",
    "group": "remote-deployment",
    "ids": [
      "IDEA-111"
    ],
    "entry": "Open Tools > Deployment > Configuration > Excluded Paths, Remote Host context Exclude Path, or Deployment > Options.",
    "interaction": "Add remote/local path exclusions or Exclude items by name patterns.",
    "result": "Matching files are omitted from later upload and download operations.",
    "next": "Compare Excluded Paths tab, remote context menu, pattern field and actual transfer list.",
    "bytes": 9414,
    "sha": "d7d379e6118555f9351ee285dd2a2ad85cae26aa0b15c4079edb498a2c3d6a02"
  },
  {
    "slug": "uploading-and-downloading-files",
    "group": "remote-deployment",
    "ids": [
      "IDEA-111"
    ],
    "entry": "From Project/Commit context choose Deployment > Upload to; use Remote Host context Download from Here or Tools > Deployment > Options.",
    "interaction": "Choose target server/group and manual upload, After Commit upload, or Always/On explicit save/Never automatic mode with skip/delete options.",
    "result": "Files transfer according to selected timing and File Transfer tool window records activity.",
    "next": "Compare context actions, Commit menu, Options branches, File Transfer log and download result.",
    "bytes": 9584,
    "sha": "617905785a42fbc52e616cb0063823f96604e7e6ef80f943b8afd1cc86eb758d"
  },
  {
    "slug": "configuring-javascript-debugger",
    "group": "javascript-debug-settings",
    "ids": [
      "IDEA-106",
      "IDEA-079"
    ],
    "entry": "Enable JavaScript and TypeScript plus JavaScript Debugger plugins; open Settings > Tools > Web Browsers and Preview or Debugger settings.",
    "interaction": "Set built-in server port/access, breakpoint-removal behavior, stepping skip patterns/source-map ignore list and Chrome user-data configuration.",
    "result": "Subsequent JavaScript debug sessions use the configured browser/server and stepping behavior.",
    "next": "Compare settings paths, checkbox/pattern controls, browser profile selector and actual debug session.",
    "bytes": 14121,
    "sha": "b61851d4f62c34b6cc827cf2be1ddbd9a91ff692e6061cabdf5dd31a7ed8d0bc"
  },
  {
    "slug": "debug-kotlin-coroutines",
    "group": "kotlin-debug",
    "ids": [
      "IDEA-083",
      "IDEA-089"
    ],
    "entry": "Set a breakpoint in coroutine code, debug and select Coroutines tab through Debug tool window Layout Settings.",
    "interaction": "Inspect CREATED/RUNNING/SUSPENDED coroutines, stack and variables; use Debug toolbar More for thread/coroutine dump.",
    "result": "Coroutine states and stack/dump information appear while execution is suspended.",
    "next": "Compare Layout Settings tab visibility, coroutine tree, state labels and dump action.",
    "bytes": 3757,
    "sha": "6f49e76640ace15737dd63ab0e8ce86b51e9b94b17c352f23f5d4d9ba81fc35e"
  },
  {
    "slug": "debug-your-first-kotlin-application",
    "group": "kotlin-debug",
    "ids": [
      "IDEA-044",
      "IDEA-075",
      "IDEA-080"
    ],
    "entry": "Click Kotlin main gutter Run icon > Modify Run Configuration, add program arguments, then choose Debug.",
    "interaction": "Set a gutter breakpoint, inspect Threads & Variables, Step Into, Resume, Stop and rerun from gutter.",
    "result": "Execution pauses at breakpoint and variable state changes through stepping.",
    "next": "Compare gutter popup, run-config argument field, breakpoint, Debug pane and step controls.",
    "bytes": 9415,
    "sha": "66986ad335c6e7e07fbff9c441523d38ca8bfc683651d3853e362773bbd6ba4e"
  },
  {
    "slug": "debugging-with-mozilla-rr",
    "group": "go-debug",
    "ids": [
      "IDEA-075",
      "IDEA-079"
    ],
    "candidate": {
      "id": "IDEA-CAND-119-001",
      "title": "Go rr execution recording and reverse debugger workflow"
    },
    "entry": "For a supported Go process with Mozilla rr installed, set a gutter breakpoint and choose Record and Debug from gutter, or Run > Debug Saved Trace.",
    "interaction": "Select trace directory and move forward with Resume or backward with Rewind; remote variant uses Delve and SSH forwarding.",
    "result": "Recorded execution can be replayed around breakpoints in either direction.",
    "next": "Compare Go-only prerequisite, gutter menu, trace chooser, Rewind control and remote attach variant.",
    "bytes": 3904,
    "sha": "133644ad2f037581029932d55d7006c2ac39a056db45a74ec1f89e442c9ec574"
  },
  {
    "slug": "exploring-windows-minidumps",
    "group": "go-debug",
    "ids": [
      "IDEA-075",
      "IDEA-080"
    ],
    "entry": "Create a Go run/debug configuration, collect a Windows process dump and choose Run > Open Core Dump.",
    "interaction": "Select executable and dump files in the dialog.",
    "result": "The debugger opens the Go process state from the minidump.",
    "next": "Compare Go configuration, Open Core Dump path, file fields and resulting stack/variables.",
    "bytes": 3157,
    "sha": "a0dc4f2b7c8b440ecce600f7935b304f7790bc9ffec9b2c28a6b720113fffb21"
  },
  {
    "slug": "using-profiler-labels",
    "group": "go-profiler",
    "ids": [
      "IDEA-087"
    ],
    "entry": "In a Go program add pprof labels, create a profile and open its profiler view.",
    "interaction": "Select labeled profile data and inspect Graph tab when the Diagrams plugin is enabled.",
    "result": "Profile samples are organized by the selected Go labels.",
    "next": "Compare Go-only prerequisite, label filter, Graph plugin prompt and profile visualization.",
    "bytes": 4000,
    "sha": "f2d0fa1302a6838a9f7488ef26bc270a24e1e00ee11b05202ab9e9c3e4d78cc7"
  },
  {
    "slug": "switching-boot-jdk",
    "group": "ide-runtime",
    "ids": [
      "IDEA-042",
      "IDEA-113"
    ],
    "candidate": {
      "id": "IDEA-CAND-119-002",
      "title": "IDE boot Java runtime selector separate from project SDK"
    },
    "entry": "Open Help > Find Action and choose Choose Boot Java Runtime for the IDE.",
    "interaction": "Select a listed runtime, Add Custom Runtime/JDK or Use Default Runtime, then confirm restart.",
    "result": "The IDE restarts on the selected boot runtime, separately from project JDK.",
    "next": "Compare Find Action result, runtime dialog, custom/default branches, restart and runtime persistence.",
    "bytes": 3122,
    "sha": "d1daca94a219b3f0323551d3d5a9ba1bee6490da8546040bcb6e81f77f1bda84"
  },
  {
    "slug": "quarkus-run-configuration",
    "group": "java-framework-run",
    "ids": [
      "IDEA-066",
      "IDEA-073",
      "IDEA-075"
    ],
    "entry": "Open Run > Edit Configurations for a Quarkus project; Quarkus and Quarkus Application configurations can be auto-created.",
    "interaction": "Choose module, run target, environment, logs, Before launch and Maven terminal emulation; run or debug.",
    "result": "Quarkus starts through build-tool tasks or Java command depending on configuration type.",
    "next": "Compare two configuration types, fields, gutter creation, run target and Run/Debug output.",
    "bytes": 5239,
    "sha": "931aed6fd08c639a766106e27fddedc46bd4448bc966f02755158bae30e35af7"
  },
  {
    "slug": "javafx",
    "group": "javafx-project",
    "ids": [
      "IDEA-120",
      "IDEA-042"
    ],
    "entry": "Enable JavaFX plugin; choose New > Project > JavaFX from Welcome or File > New > Project.",
    "interaction": "Set language, build system, group, JDK and libraries, Create, then use main gutter Run; optionally Run Anything jlink task.",
    "result": "A JavaFX window launches and a temporary run configuration is created.",
    "next": "Compare plugin gate, project wizard, JDK add/download, gutter Run, window and package task.",
    "bytes": 6571,
    "sha": "c9ade9c95b639ec1ce4614dfeada98874559be5d3ba7f9a97044b4df636dab96"
  },
  {
    "slug": "packaging-javafx-applications",
    "group": "javafx-artifact",
    "ids": [
      "IDEA-120",
      "IDEA-073"
    ],
    "entry": "Open File > Project Structure > Artifacts and add JavaFX Application > From module.",
    "interaction": "Name artifact, set Application class on JavaFX tab and choose Build > Build Artifacts > Build.",
    "result": "A packaged JavaFX artifact is produced according to configuration.",
    "next": "Compare artifact type menu, JavaFX tab, main-class field, build popup and output.",
    "bytes": 3608,
    "sha": "113b1051d08d71c086279af0a4a68a881e848054c237216efdc5097ffdd10ca1"
  },
  {
    "slug": "setting-up-jni-development-in-gradle-project",
    "group": "java-native-build",
    "ids": [
      "IDEA-070",
      "IDEA-071",
      "IDEA-073"
    ],
    "entry": "Open a Gradle project and edit build.gradle for Java Native Interface build tasks.",
    "interaction": "Create Java and C source files from Project tree, set native library path in run configuration and run.",
    "result": "The Gradle build compiles native library and the Java application calls it.",
    "next": "Compare Gradle import, source tree, native build tasks, VM option and run output.",
    "bytes": 7324,
    "sha": "53780dd6e7eeb8cd286199e443d18d3f8ec8ca6fbeca74f325ca09fb464c4bf6"
  },
  {
    "slug": "tdd-with-kotlin",
    "group": "kotlin-test",
    "ids": [
      "IDEA-044",
      "IDEA-084",
      "IDEA-085"
    ],
    "entry": "Create Kotlin Gradle project; in test root choose New > Kotlin Class/File and Generate > Test Function.",
    "interaction": "Use Alt+Enter to create missing class/member or import assertion, run individual test, navigate to implementation, fix and rerun.",
    "result": "Test status changes from failure to pass in Run results and gutter icon.",
    "next": "Compare Kotlin wizard, Generate menu, intentions, test run key, result icons and navigation.",
    "bytes": 10989,
    "sha": "ee0f8bee5f71ec05de1feede5dec56b2297239e21df7179cd907e2dbfc75b10a"
  },
  {
    "slug": "ui-test-automation",
    "group": "web-tests",
    "ids": [
      "IDEA-084",
      "IDEA-085",
      "IDEA-106"
    ],
    "candidate": {
      "id": "IDEA-CAND-119-003",
      "title": "Optional web test automation and Web Inspector locator workflow"
    },
    "entry": "Install Test Automation plugin in Settings > Plugins; open supported Selenium, Cypress or Playwright test project.",
    "interaction": "Use Web Inspector to select an element and generate CSS/XPath locator, then run or debug tests via configurations and inspect per-test logs.",
    "result": "The optional plugin recognizes tests, validates locators and shows test execution results.",
    "next": "Compare plugin gate, Web Inspector selection, locator insertion, run/debug configuration and results.",
    "bytes": 8673,
    "sha": "de6063188a857b5f95072bc927232673edc0934285a1f762df501aff0f26f673"
  },
  {
    "slug": "run-debug-configuration-glassfish-server",
    "group": "app-server-run",
    "ids": [
      "IDEA-068",
      "IDEA-073"
    ],
    "entry": "Install GlassFish plugin and open Run > Edit Configurations > GlassFish Server > Local or Remote.",
    "interaction": "Choose application server, artifact/deployment, JRE, domain, update/redeploy behavior and remote staging/SSL as applicable.",
    "result": "The configuration launches or connects to GlassFish and deploys selected artifacts.",
    "next": "Compare Local/Remote tabs, Configure server dialog, staging fields, update action and deployment output.",
    "bytes": 35609,
    "sha": "d95f9fc006bd595db500def977a6d2d59f7dc05f3028fe640cc5927760f39de5"
  },
  {
    "slug": "run-debug-configuration-tomee",
    "group": "app-server-run",
    "ids": [
      "IDEA-068",
      "IDEA-073"
    ],
    "entry": "Enable Tomcat and TomEE plugin and open Run > Edit Configurations > TomEE Server > Local or Remote.",
    "interaction": "Choose server/JRE, artifact, update/redeploy behavior, session preservation and remote staging as applicable.",
    "result": "The TomEE server starts or connects and deploys the artifact.",
    "next": "Compare Local/Remote Server and Deployment tabs, staging, update dialog and output.",
    "bytes": 32575,
    "sha": "b50148069279f5e1ee95f1c3420ce17bec67cd310e114765c5d164b40bf9b787"
  },
  {
    "slug": "web-application-static-content",
    "group": "web-facet",
    "ids": [
      "IDEA-068",
      "IDEA-071"
    ],
    "entry": "Open File > Project Structure > Modules > selected module > Web facet.",
    "interaction": "In Web Resource Directories add, edit or remove local-to-deployment resource mappings.",
    "result": "Static web resources map to the configured directories in the deployed artifact.",
    "next": "Compare Web facet list, path dialog, target mapping and artifact output.",
    "bytes": 3254,
    "sha": "9a7a555b71f2dece85c2971b4c27aeb9da2ad67ca2e4040fdcb477fee767c61b"
  },
  {
    "slug": "web-resource-directory-path-dialog",
    "group": "web-facet",
    "ids": [
      "IDEA-068",
      "IDEA-071"
    ],
    "entry": "Open File > Project Structure > Facets > Web > module > Web Resource Directories > Add.",
    "interaction": "Set Web resource directory path and Relative path in deployment directory.",
    "result": "The web facet records the local directory and deployment path mapping.",
    "next": "Compare two dialog fields, root slash handling and resulting mapping row.",
    "bytes": 731,
    "sha": "f03a21686444cff8d1c3d9877c1dbf580c5ade53a7e4b2a76dbf461404867856"
  },
  {
    "slug": "java-ee-application-facet-page",
    "group": "jakarta-facet",
    "ids": [
      "IDEA-068",
      "IDEA-071"
    ],
    "entry": "Open File > Project Structure > Modules or Facets > javaEEApplication for the module.",
    "interaction": "Name the facet and add, remove or replace application.xml or server-specific deployment descriptors.",
    "result": "The module's Jakarta EE application facet references selected descriptors.",
    "next": "Compare Facet page, descriptor list, add/edit/remove actions and duplicate-descriptor behavior.",
    "bytes": 1798,
    "sha": "285042d5582aae4bcd236110ed901890e559e5e81b4a1ec74f8ea56362d16c4f"
  },
  {
    "slug": "generating-xml-schema-from-java-code",
    "group": "xml-java-generation",
    "ids": [
      "IDEA-068",
      "IDEA-103"
    ],
    "candidate": {
      "id": "IDEA-CAND-119-004",
      "title": "Optional XML Schema, JAXB, XmlBeans and WSDL generation dialogs"
    },
    "entry": "Enable Jakarta EE: Web Services plugin, open a Java class and choose Tools > XML Actions > Generate XML Schema From Java Using JAXB.",
    "interaction": "Include all methods or select parameter/return types from specific methods in the dialog.",
    "result": "An XSD schema is generated from the chosen Java method types.",
    "next": "Compare plugin gate, Tools menu, method selector dialog and generated schema.",
    "bytes": 1800,
    "sha": "924142433d1dfda0f660d77c64f98bf01c5992218d006b3134aec8a7e9059cb1"
  },
  {
    "slug": "creating-and-running-your-first-jakarta-ee-application",
    "group": "jakarta-project",
    "ids": [
      "IDEA-068",
      "IDEA-073"
    ],
    "entry": "Choose New > Project > Jakarta EE > Web application from Welcome or File > New > Project.",
    "interaction": "Set Java/Maven/JDK/version, create project, add application server in Settings and Local server run configuration, then run.",
    "result": "The WAR artifact deploys and the servlet/JSP page responds in a browser.",
    "next": "Compare wizard steps, dependency defaults, server settings, run configuration warnings and deployed URL.",
    "bytes": 24427,
    "sha": "aa13039cee66639b68bcd547971d9fe509c22f5e4eca041d7c8a4b381f9fc242"
  },
  {
    "slug": "creating-and-running-your-first-restful-web-service",
    "group": "jakarta-project",
    "ids": [
      "IDEA-068",
      "IDEA-073",
      "IDEA-065"
    ],
    "entry": "Choose New > Project > Jakarta EE > REST service from Welcome or File > New > Project.",
    "interaction": "Select version/Jersey/Weld dependencies, create project, register GlassFish/Tomcat and configure Local run/deployment.",
    "result": "The REST resource endpoint becomes available after artifact deployment.",
    "next": "Compare REST template wizard, dependency page, server registration, run config and endpoint response.",
    "bytes": 20984,
    "sha": "7db8ecf5df703e97762deb4a7bca84cf49c21d3c538d1a51ff29c3615db1e634"
  },
  {
    "slug": "generate-java-code-from-wsdl-or-wadl-dialog",
    "group": "xml-java-generation",
    "ids": [
      "IDEA-068",
      "IDEA-103"
    ],
    "entry": "With Jakarta EE: Web Services plugin enabled, select client module and choose Tools > XML WebServices and WSDL > Generate Java Code From WSDL.",
    "interaction": "Enter WSDL URL/auth, output path/package and service-client-specific code generation options.",
    "result": "Client-side Java bindings are generated under selected source root.",
    "next": "Compare plugin/module gate, dialog fields by client type, status, output and generated source.",
    "bytes": 4330,
    "sha": "4c3235dda2e1e03744d407724d986d95b4c3eb4c6773e37172064113bc178f45"
  },
  {
    "slug": "generate-java-code-from-xml-schema-using-xmlbeans-dialog",
    "group": "xml-java-generation",
    "ids": [
      "IDEA-068",
      "IDEA-103"
    ],
    "entry": "Open an XSD and choose Tools > XML Actions > Generate Java Code From XML Schema Using XmlBeans.",
    "interaction": "Select schema path, output JAR path and optional library addition.",
    "result": "XmlBeans classes are generated and compiled into the chosen JAR.",
    "next": "Compare active-XSD gate, schema/JAR browse fields, library checkbox and output.",
    "bytes": 2783,
    "sha": "912910a8c9a91255cbbaf43f2a73bc2fbafecb152dc06eab91c4095ee1c2747c"
  },
  {
    "slug": "generate-java-from-xml-schema-using-jaxb-dialog",
    "group": "xml-java-generation",
    "ids": [
      "IDEA-068",
      "IDEA-103"
    ],
    "entry": "Open an XSD and choose Tools > XML Actions > Generate Java Code From XML Schema Using JAXB.",
    "interaction": "Set schema/WSDL/DTD path, output source root, package and annotation/read-only/library/binding options.",
    "result": "JAXB Java stubs appear in the selected source directory.",
    "next": "Compare active-XSD gate, dialog options and generated Java package/files.",
    "bytes": 3421,
    "sha": "a1203744bf4de9f150c0b640213209208c9fa106057cfd43d1c8453baf180152"
  },
  {
    "slug": "generate-schema-from-instance-document-dialog",
    "group": "xml-schema-generation",
    "ids": [
      "IDEA-068",
      "IDEA-103"
    ],
    "entry": "Open XML and choose Tools > XML Actions > Generate XSD Schema from XML File.",
    "interaction": "Choose input XML, output schema file/location, design type, simple-content inference and enumeration threshold.",
    "result": "An XSD is generated describing the instance document.",
    "next": "Compare active-XML gate, input/output browse, design/inference controls and XSD.",
    "bytes": 4032,
    "sha": "f0f4693d6784655f69dab905e84da2997bd5f834ccd2ace278415bf2a1af7f61"
  },
  {
    "slug": "generate-wsdl-from-java-dialog",
    "group": "xml-java-generation",
    "ids": [
      "IDEA-068",
      "IDEA-103"
    ],
    "entry": "Select a Java class and choose Tools > XML WebServices and WSDL > Generate WSDL From Java Code.",
    "interaction": "Choose service URL, exposed methods, namespace, SOAP action, binding style and literal/encoded options where supported.",
    "result": "A WSDL descriptor is generated for selected service operations.",
    "next": "Compare plugin/class gate, method checkboxes, service-type-dependent controls and WSDL.",
    "bytes": 3097,
    "sha": "9f7079733315c5d31cda06b925a28fff475b43c3c455a4261509a1116a1abc7d"
  },
  {
    "slug": "generate-xml-schema-from-java-using-jaxb-dialog",
    "group": "xml-java-generation",
    "ids": [
      "IDEA-068",
      "IDEA-103"
    ],
    "entry": "Open Java class and choose Tools > XML Actions > Generate XML Schema From Java Using JAXB.",
    "interaction": "Toggle all method parameter/return types or select individual methods with Add to JAXB generation.",
    "result": "Generated schema includes the selected Java types.",
    "next": "Compare active-class gate, method list checkbox and output XSD.",
    "bytes": 2392,
    "sha": "731faff2ad3fe066d584bd27c7edc290acb8f760b952d803a9dcbd08074ae98a"
  },
  {
    "slug": "generating-client-side-xml-java-binding",
    "group": "xml-java-generation",
    "ids": [
      "IDEA-068",
      "IDEA-103"
    ],
    "entry": "Select client module in Project and choose Tools > XML WebServices and WSDL > Generate Java Code from WSDL.",
    "interaction": "Provide WSDL URL, output source directory, package prefix and Apache Axis options if relevant.",
    "result": "Client-side XML-Java binding classes are generated.",
    "next": "Compare module selection, dialog service type branch, URL, output/package and generated files.",
    "bytes": 3140,
    "sha": "01c38a245873d1cdc464af50649d0596b044298414d1c9fcdd2f685f0d332cc6"
  },
  {
    "slug": "generating-instance-document-from-xml-schema",
    "group": "xml-schema-generation",
    "ids": [
      "IDEA-068",
      "IDEA-103"
    ],
    "entry": "Open an XSD and choose Tools > XML Actions > Generate XML Document from XSD Schema.",
    "interaction": "Choose schema path, instance name/output directory, root element and restriction/uniqueness switches.",
    "result": "An XML instance document is generated from the XSD.",
    "next": "Compare XSD gate, root selector, option checkboxes and generated XML.",
    "bytes": 2523,
    "sha": "5ade8af533658132327444c0633428816f39301fd3f8ec98ea8da2ef402abfb2"
  },
  {
    "slug": "generating-java-code-from-xml-schema",
    "group": "xml-java-generation",
    "ids": [
      "IDEA-068",
      "IDEA-103"
    ],
    "entry": "Enable Jakarta EE: Web Services plugin, open XSD or embedded schema and choose Tools > XML Actions > JAXB or XmlBeans generation.",
    "interaction": "For JAXB choose source output/package/annotations; for XmlBeans choose compiled JAR and library handling.",
    "result": "Java source stubs or a types JAR are generated from schema.",
    "next": "Compare JAXB/XmlBeans menu branches, dialogs, plugin gate and output types.",
    "bytes": 4823,
    "sha": "5eb3d230b133121e99a08e6064970fdb1d82ba423f3d250e2ed574ee56480679"
  },
  {
    "slug": "generating-wsdl-document-from-java-code",
    "group": "xml-java-generation",
    "ids": [
      "IDEA-068",
      "IDEA-103"
    ],
    "entry": "Select Java class in editor and choose Tools > XML WebServices and WSDL > Generate WSDL From Java Code.",
    "interaction": "Set service name/URL, protocol/encoding and operation/type details, then confirm.",
    "result": "WSDL descriptor represents the selected Java web service.",
    "next": "Compare class selection, menu, WSDL dialog and generated descriptor.",
    "bytes": 2386,
    "sha": "9ba2a076e5f5692bf8953a0328b6403056920964105b7bbd18e1ae5c0b92b2ec"
  },
  {
    "slug": "generating-xml-schema-from-instance-document",
    "group": "xml-schema-generation",
    "ids": [
      "IDEA-068",
      "IDEA-103"
    ],
    "entry": "Open XML and choose Tools > XML Actions > Generate XSD Schema from XML File.",
    "interaction": "Set source file, output XSD name/path, design type, leaf text inference and enumeration limit.",
    "result": "Generated XSD describes the source XML shape.",
    "next": "Compare active-XML gate, generation dialog defaults and produced schema.",
    "bytes": 2981,
    "sha": "dee7745e40b6370853deb7b843a9ae55bc04d5e5304112824eb52ecf3ff93a2f"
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
  'idea-official-body-review-addendum-118'
];
const priorUrls = new Set();
for (const file of previousFiles) {
  const previous = await readJson(file);
  for (const row of previous.entries ?? previous.topics ?? []) priorUrls.add(normalizedUrl(row.officialUrl));
}
if (priorUrls.size !== 785) throw new Error(`Expected 785 prior unique reviewed topics, found ${priorUrls.size}.`);
const bySlug = new Map(census.topics.map(topic => [topic.slug.replace(/\.html$/u, ''), topic]));
const validIds = new Set(requirements.rows.map(row => row.id));
if (rows.length !== 40 || new Set(rows.map(row => row.slug)).size !== rows.length) throw new Error('The batch must contain 40 unique topics.');
const candidateIds = rows.flatMap(row => row.candidate ? [row.candidate.id] : []);
if (new Set(candidateIds).size !== candidateIds.length || candidateIds.some(id => !/^(?:IDEA|DG)-CAND-119-\d{3}$/u.test(id))) {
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
  '# IntelliJ 공식 본문 검토 0.119', '',
  `2026-12-05. [공식 주제 원장](idea-official-topic-census-20261205.md)의 ${counts.officialTopics}개 중 기존 고유 본문 ${counts.previousUniqueBodyReviewed}개와 겹치지 않는 **${counts.newUniqueBodyReviewed}개**를 검토했다. [항목별 기록](idea-official-body-review-addendum-119.json)은 공식 Markdown 본문 크기·SHA-256, 연결 요구사항과 화면 입력 단계를 보관한다. 누적 고유 검토는 **${counts.currentUniqueBodyReviewed}/${counts.officialTopics}**, 아직 검토 기록이 없는 주제는 **${counts.topicsWithoutRecordedBodyReview}개**다. 기존 요구사항 밖의 후보는 **${counts.newRequirementCandidates}개**다.`, '',
  '| 공식 주제 | 연결 요구사항 | 다음에 대조할 입력 |', '| --- | --- | --- |',
  ...entries.map(entry => `| [${entry.officialTitle}](${entry.officialUrl}) | ${entry.relatedRequirementIds.join(', ')}${entry.newRequirementCandidate ? `; ${entry.newRequirementCandidate.id}` : ''} | ${entry.nextSameInputCheck} |`), '',
  '## 신규 요구사항 후보', '',
  ...document.newRequirementCandidates.map(candidate => `- ${candidate.id}: ${candidate.title} ([공식 문서](${candidate.sourceTopic}))`), '',
  '이 검토는 공식 문서의 동작과 조건만 기록한다. IntelliJ 원본 설치본이나 Rocketbrain 설치본의 버튼·키·마우스 입력을 새로 확인하지 않았고, 소스 구현도 재판정하지 않았다. 원본·설치본 동일 입력 수락은 이번 40개 모두 **0**이다.', '',
  '클라우드 DB·원격 배포, Kotlin/Go 디버깅, Jakarta EE·XML 생성 대화상자의 진입점과 입력·결과 분기를 별도 관찰 단계로 남겼다.', '',
  '`node scripts/build-idea-official-body-overlay-119.mjs --check`는 고유 주제·요구사항 ID·산출물 재생성을 검사한다. `--verify-live`를 더하면 현재 공식 Markdown 본문의 바이트 수와 SHA-256도 확인한다.', ''
].join('\n');
const jsonText = JSON.stringify(document, null, 2) + '\n';
const outputs = [
  [new URL('../docs/idea-official-body-review-addendum-119.json', import.meta.url), jsonText],
  [new URL('../docs/idea-official-body-review-overlay-119.md', import.meta.url), markdown]
];
for (const [file, expected] of outputs) {
  if (args.has('--write')) await writeFile(file, expected);
  else if ((await readFile(file, 'utf8')) !== expected) throw new Error(`Generated output differs: ${file.pathname}`);
}
console.log(JSON.stringify({ counts, verifiedLive: args.has('--verify-live'), checked: !args.has('--write') }));
