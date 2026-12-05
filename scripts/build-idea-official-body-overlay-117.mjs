import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const readJson = async name => JSON.parse(await readFile(new URL(`../docs/${name}.json`, import.meta.url), 'utf8'));
const canonicalUrl = slug => `https://www.jetbrains.com/help/idea/2026.3/${slug}.html`;
const normalizedUrl = url => url.replace(/\.html\.md$/u, '.html');
const rows = [
  {
    "slug": "add-new-field-or-constant",
    "group": "java-diagram-edit",
    "ids": [
      "IDEA-022",
      "IDEA-035"
    ],
    "candidate": {
      "id": "IDEA-CAND-117-001",
      "title": "UML diagram node editor for new Java fields and constructors"
    },
    "entry": "Right-click a class node in a UML Class Diagram and choose New > Field or Constant.",
    "interaction": "Set visibility, type, name and initializer in the diagram dialog, using type completion.",
    "result": "A corresponding field or constant is added to the Java class and diagram.",
    "next": "Compare diagram node context menu, field dialog completion/validation and generated source.",
    "bytes": 1853,
    "sha": "b00fdcc062b76b9018af81d0c5d8590781e0a7eba7230c9ffb90265158626c01"
  },
  {
    "slug": "completing-punctuation",
    "group": "editor-smart-keys",
    "ids": [
      "IDEA-007",
      "IDEA-113"
    ],
    "entry": "Open Settings > Editor > General > Smart Keys.",
    "interaction": "Toggle paired brackets, quotes, JSP delimiters and HTML closing-tag behavior, then type opening characters in the editor.",
    "result": "The editor inserts the matching closing element when the configured context permits it.",
    "next": "Compare Smart Keys checkboxes and typing outcomes for braces, quotes, JSP and HTML.",
    "bytes": 1199,
    "sha": "31ee2f91f19dfada187e77ca95b6bdeea16858cc3e699673ef30d083d5b3813c"
  },
  {
    "slug": "convert-anonymous-to-inner",
    "group": "java-refactor",
    "ids": [
      "IDEA-034",
      "IDEA-033"
    ],
    "entry": "Place the caret in an anonymous Java class and choose Refactor > Convert Anonymous To Inner.",
    "interaction": "Name the inner class, select captured variables as constructor parameters and choose static if applicable.",
    "result": "A named inner class replaces the anonymous expression and callers update.",
    "next": "Compare dialog name/constructor/static controls, preview and generated inner class.",
    "bytes": 2149,
    "sha": "0ee3cced568da1673969e3ea6cdd602183252c5f06a7ad2ca3863c6655852869"
  },
  {
    "slug": "cpu-and-memory-live-charts",
    "group": "profiler-live",
    "ids": [
      "IDEA-087",
      "IDEA-088"
    ],
    "entry": "Run or debug a supported Java application or test and open its Run/Debug tool window live charts.",
    "interaction": "Inspect CPU and heap-memory plots over time and use chart controls during execution.",
    "result": "Live charts update for the process and show changes tied to runtime activity.",
    "next": "Compare chart presence by configuration type, CPU/memory axes, refresh and process lifetime.",
    "bytes": 5016,
    "sha": "095d66be71c738f92157bbd3c8708d68f31cc2352b150b585c70a95b9f2b98eb"
  },
  {
    "slug": "custom-profiler-configurations",
    "group": "profiler-settings",
    "ids": [
      "IDEA-087"
    ],
    "entry": "Open Settings > Build, Execution, Deployment > Java Profiler or profiling configuration actions.",
    "interaction": "Create Async Profiler or Java Flight Recorder configuration and tune recording options.",
    "result": "A profiling session uses the selected recorder and produces compatible snapshots.",
    "next": "Compare profiler configuration picker, Async/JFR option fields and snapshot type.",
    "bytes": 7039,
    "sha": "a5fdf03231dd152ab8cb2baee52b9a3ba0775437fd8b2c7fab62b0c0c7f8fb72"
  },
  {
    "slug": "detect-concurrency-issues",
    "group": "debugger-tutorial",
    "ids": [
      "IDEA-075",
      "IDEA-080",
      "IDEA-089"
    ],
    "entry": "Open the tutorial's multithreaded Java sample and run it under the debugger.",
    "interaction": "Reproduce the race, suspend threads, inspect shared values/frames and apply the tutorial fix.",
    "result": "The failing scenario becomes explainable in Debug and passes after synchronization changes.",
    "next": "Reproduce tutorial run/debug steps, thread selection, value inspection and post-fix result.",
    "bytes": 6794,
    "sha": "56cb71b76a380c86f19d6a5fd4a6c3d0a1d463c7f0e691f341b6f574e9813398"
  },
  {
    "slug": "dependencies-analysis",
    "group": "project-analysis",
    "ids": [
      "IDEA-023"
    ],
    "entry": "Open Code > Analyze Code > Analyze Dependencies or select a module for dependency analysis.",
    "interaction": "Choose scope, inspect dependency viewer/module tree, cycles and backward dependencies, then validate constraints.",
    "result": "The tool window shows package/class/module dependency paths and violations.",
    "next": "Compare Analyze Dependencies scope dialog, Module Dependencies tab, cycle/backward views and source jump.",
    "bytes": 16813,
    "sha": "23df2d96d730aa56c370a9eaade55f254dd42fd630dba1f2125e6f6d99341528"
  },
  {
    "slug": "create-new-constructor",
    "group": "java-diagram-edit",
    "ids": [
      "IDEA-022",
      "IDEA-035"
    ],
    "entry": "Right-click a class node in a UML Class Diagram and choose New > Constructor.",
    "interaction": "Set visibility, add/reorder parameters and exceptions with type completion.",
    "result": "A constructor with the selected signature is added to the Java class.",
    "next": "Compare diagram node menu, parameter/exception controls and generated declaration.",
    "bytes": 1826,
    "sha": "42ed87698ae4cb754f0a45d8e6ce9320e1cf53609c568276b181526ef4f3c5cf"
  },
  {
    "slug": "inline",
    "group": "java-refactor",
    "ids": [
      "IDEA-027",
      "IDEA-033"
    ],
    "entry": "Place the caret on a supported symbol and press Ctrl+Alt+N or choose Refactor > Inline.",
    "interaction": "Choose scope/options for variable, method, constructor, superclass, anonymous class or parameter and preview.",
    "result": "The declaration/usage is replaced with inlined code at the chosen occurrences.",
    "next": "Compare Ctrl+Alt+N context branch, each Inline dialog, Preview and caller edits.",
    "bytes": 7244,
    "sha": "5fe2fc995b90f106c9cb5fc809a7a75e75ed629bf8f66e2ee9ff292992ecb082"
  },
  {
    "slug": "remove-middleman",
    "group": "java-refactor",
    "ids": [
      "IDEA-028",
      "IDEA-033"
    ],
    "candidate": {
      "id": "IDEA-CAND-117-002",
      "title": "Additional Java refactorings for delegate removal and return wrapping"
    },
    "entry": "Install Additional Java Refactorings plugin, then select a delegating class and invoke Remove Middleman.",
    "interaction": "Choose forwarding methods to replace with direct field calls and whether to remove now-unused delegates.",
    "result": "Call sites address the delegated object directly and redundant methods disappear if selected.",
    "next": "Compare plugin availability, Refactor entry, delegate checklist, preview and call-site rewrite.",
    "bytes": 2816,
    "sha": "d0ef68ffb2c22835660022acdf9647f15bab6648d3589fb19c08e43aa48f76ab"
  },
  {
    "slug": "replace-inheritance-with-delegation",
    "group": "java-refactor",
    "ids": [
      "IDEA-032",
      "IDEA-033"
    ],
    "candidate": {
      "id": "IDEA-CAND-117-003",
      "title": "Replace class inheritance with delegation"
    },
    "entry": "Select a Java class and choose Refactor > Replace Inheritance With Delegation.",
    "interaction": "Choose parent object, new inner class name, delegated members and getter options.",
    "result": "The class no longer inherits directly and forwards selected behavior through the new inner class.",
    "next": "Compare dialog parent/member choices, Preview and generated delegate/callers.",
    "bytes": 3005,
    "sha": "16cc4b5a2fcc42263770b2c19f195d9042e69c04717c25a5356ec61af4300c26"
  },
  {
    "slug": "type-migration",
    "group": "java-refactor",
    "ids": [
      "IDEA-029",
      "IDEA-033"
    ],
    "candidate": {
      "id": "IDEA-CAND-117-004",
      "title": "Project-wide Java type migration with data-flow propagation"
    },
    "entry": "Place the caret on a Java type and choose Refactor > Type Migration.",
    "interaction": "Set target type and search scope, review conversions/conflicts and apply.",
    "result": "Dependent variables, parameters, return types and usages migrate to compatible types.",
    "next": "Compare Type Migration dialog, scope, conflict preview and propagated type edits.",
    "bytes": 3514,
    "sha": "9a7356ad47fdb62f8bfebbc10ee4d249cdfbd7826a66daf719ccad51a302c785"
  },
  {
    "slug": "wrap-return-value",
    "group": "java-refactor",
    "ids": [
      "IDEA-029",
      "IDEA-033"
    ],
    "entry": "Install Additional Java Refactorings plugin and select a method for Wrap Return Value.",
    "interaction": "Create a wrapper or select a compatible existing wrapper and preview the change.",
    "result": "Returns are wrapped and call sites unwrap the returned value where required.",
    "next": "Compare plugin action, wrapper-selection dialog, preview and method/caller edits.",
    "bytes": 5196,
    "sha": "ed9188e5efa1a64887b0e1c1a5096310766463db2a5f2ae44c3851cc232ad8d7"
  },
  {
    "slug": "use-interface-where-possible",
    "group": "java-refactor",
    "ids": [
      "IDEA-031",
      "IDEA-033"
    ],
    "entry": "Place the caret on a Java class and choose Refactor > Use Interface Where Possible.",
    "interaction": "Select parent interface/superclass, choose instanceof handling and preview usage replacement.",
    "result": "Eligible references use the selected abstraction while implementation remains.",
    "next": "Compare parent selector, instanceof checkbox, preview and updated type usages.",
    "bytes": 3352,
    "sha": "f9284fd9c4a7b6e693319ecc7cd643fb5b0290113aac0f9eabc8a355bfcbcd66"
  },
  {
    "slug": "resource-bundle",
    "group": "java-i18n",
    "ids": [
      "IDEA-014",
      "IDEA-037"
    ],
    "candidate": {
      "id": "IDEA-CAND-117-005",
      "title": "Resource bundle creation and locale-aware properties grouping"
    },
    "entry": "Select a directory in Project and choose File > New > Resource Bundle or Alt+Insert > Resource Bundle.",
    "interaction": "Choose base name, XML properties option and locales, then edit bundle keys/values.",
    "result": "Locale-suffixed properties files are grouped as one bundle in Project.",
    "next": "Compare New popup, Create Resource Bundle dialog, locale list, icon/grouping and key navigation.",
    "bytes": 3247,
    "sha": "95776143cae48d5c228a5566e4d449ebc017c242a71b799cc825afca2596f99f"
  },
  {
    "slug": "properties-files",
    "group": "java-i18n",
    "ids": [
      "IDEA-014",
      "IDEA-056"
    ],
    "entry": "Right-click a directory and choose New > File with a .properties name.",
    "interaction": "Edit key/value pairs or XML properties, set encoding and inspect bundle grouping for locale suffixes.",
    "result": "The IDE recognizes properties syntax and combines related locale files.",
    "next": "Compare New File dialog, property editing, encoding choice and bundle grouping.",
    "bytes": 3502,
    "sha": "09c5efc133e1b670096a6db7344d7b7f2f9a5ae593198ed7f4833240a6b9af02"
  },
  {
    "slug": "migrating-from-eclipse-to-intellij-idea",
    "group": "project-import",
    "ids": [
      "IDEA-001",
      "IDEA-071",
      "IDEA-113"
    ],
    "entry": "Use Open on the Home screen or File > Open and choose an Eclipse workspace/project or Maven/Gradle build file.",
    "interaction": "Follow import prompts, map workspace projects to modules and compare View > Tool Windows, layouts and shortcut differences.",
    "result": "An IntelliJ project opens with imported modules and documented UI mapping.",
    "next": "Compare Eclipse Open/import choices, build-file branch, module tree, View tool windows and saved layout actions.",
    "bytes": 42296,
    "sha": "20442c444b8e69230606c9cca2d27328f204a9c739b675bc6517ede9b47e8565"
  },
  {
    "slug": "netbeans",
    "group": "project-import",
    "ids": [
      "IDEA-001",
      "IDEA-071",
      "IDEA-113"
    ],
    "entry": "Use Open on the Home screen or File > Open and choose a NetBeans project folder or pom.xml.",
    "interaction": "Choose New Window, configure project JDK/libraries and optionally select NetBeans key bindings.",
    "result": "The imported project appears with .idea settings, modules and runnable configuration.",
    "next": "Compare Open Project dialog, New Window choice, project SDK and keymap settings.",
    "bytes": 20123,
    "sha": "a9844b5b073f72b88089eb86d57d37ed5522e7daabb40a229b9f112f1764a1f2"
  },
  {
    "slug": "docker-compose-run-configuration",
    "group": "container-run",
    "ids": [
      "IDEA-073",
      "IDEA-099"
    ],
    "entry": "Open Run > Edit Configurations > Add > Docker compose.",
    "interaction": "Select Compose file/services, command/options and before-launch tasks, then run the configuration.",
    "result": "The requested multi-container Compose application starts with output in Run/Services.",
    "next": "Compare configuration fields, Compose V2 handling, service picker and Run/Services output.",
    "bytes": 12561,
    "sha": "52de0925e862b18cc09aa2f0dcdea2f60e0ccedc01efda623100affb340de079"
  },
  {
    "slug": "running-a-java-app-in-a-container",
    "group": "container-run",
    "ids": [
      "IDEA-075",
      "IDEA-099"
    ],
    "entry": "Create/open a Java app and configure a Docker run target after connecting the Docker daemon.",
    "interaction": "Choose container JDK/runtime, run or debug the app and inspect its output.",
    "result": "The Java process starts inside a container while Run/Debug remains available in the IDE.",
    "next": "Compare Docker connection, target wizard, JDK mapping, Run/Debug button and container process output.",
    "bytes": 4667,
    "sha": "26a6d6b4d57fcdd5b492604d543c972faab3cbbdf2001d9d657ccf9fbe47e679"
  },
  {
    "slug": "cells",
    "group": "db-grid",
    "ids": [
      "DG-062",
      "DG-065"
    ],
    "entry": "Open a result grid cell context menu or quick actions toolbar and choose Edit as SQL Expression.",
    "interaction": "Enter an expression, inspect the Value editor, submit changes; configure quick actions in Settings > Tools > Database and Appearance > Menus and Toolbars.",
    "result": "The submitted UPDATE or INSERT evaluates the expression and refreshes the cell.",
    "next": "Compare context popup, expression editor, settings switches, DML preview and refreshed value.",
    "bytes": 21695,
    "sha": "22ed380df1012a775a23271e5d5f7ccbeee402c62ed053bd9bcf9cade5fedcda"
  },
  {
    "slug": "rows",
    "group": "db-grid",
    "ids": [
      "DG-064",
      "DG-059",
      "DG-066"
    ],
    "entry": "In the data editor toolbar or row context menu select Add Row, Clone Row or Delete Row.",
    "interaction": "Select rows by the row number gutter, edit pending rows, then submit or revert.",
    "result": "Selected rows are inserted, cloned or deleted and row count/navigation update.",
    "next": "Compare row gutter, toolbar actions, pending markers, submit and navigation.",
    "bytes": 9754,
    "sha": "a57c8ce257c4450238ad53b92e7270f871840178254a05c5a8b792d02d7f829e"
  },
  {
    "slug": "columns",
    "group": "db-schema",
    "ids": [
      "DG-078",
      "DG-079"
    ],
    "entry": "In the Database tree choose table New > Column or Modify a column.",
    "interaction": "Set name and type in the Create or Modify dialog, review Preview SQL and apply.",
    "result": "The table column definition changes and tree refreshes.",
    "next": "Compare menu, dialog, SQL preview and add/alter/drop results.",
    "bytes": 9049,
    "sha": "bbc80d32a1cc1d5eaaa97f2bc98c4d1fa4a89b9f63558565776a01eaecefbac7"
  },
  {
    "slug": "primary-keys",
    "group": "db-schema",
    "ids": [
      "DG-079"
    ],
    "entry": "In the Database tree choose table New > Primary Key.",
    "interaction": "Select one or more columns in the dialog Columns pane, preview SQL and apply.",
    "result": "The simple or composite primary key appears under the table.",
    "next": "Compare composite picker, column order, generated DDL and tree.",
    "bytes": 5599,
    "sha": "5504094a2ec20e6d6c35d43a2af7bf9154ed77ece785fd5b13c3015d3a6794c4"
  },
  {
    "slug": "foreign-keys",
    "group": "db-schema",
    "ids": [
      "DG-079",
      "DG-028",
      "DG-066"
    ],
    "entry": "In the Database tree choose table New > Foreign Key.",
    "interaction": "Select target table, map source and target columns, preview SQL and apply.",
    "result": "The foreign key appears and relationship navigation/JOIN completion can use it.",
    "next": "Compare target picker, composite mapping, DDL and navigation.",
    "bytes": 7317,
    "sha": "002af55fb9eae6b5199ccb63c8d94fbca22685be0b102dd39602dc7406805bc4"
  },
  {
    "slug": "create-and-modify-dialogs",
    "group": "db-schema",
    "ids": [
      "DG-078",
      "DG-083"
    ],
    "entry": "Use Database tree New or Modify, including Ctrl+F6 for Modify.",
    "interaction": "Edit fields in the non-modal dialog and inspect or edit Preview SQL.",
    "result": "The selected object is created or altered after applying SQL.",
    "next": "Compare menu, non-modal layout, validation, editable preview and apply.",
    "bytes": 33559,
    "sha": "f70156fdce2180e3731bf44551c9012949dd7c0af6a9871273d6ceab93a8a655"
  },
  {
    "slug": "create-edit-relationship",
    "group": "jpa-diagram",
    "ids": [
      "IDEA-062",
      "IDEA-061"
    ],
    "entry": "Open a JPA persistence ER diagram; draw a link or double-click an existing relationship.",
    "interaction": "Choose Attribute, Multiplicity, Optional, Owner, Fetch and Cascade for both sides.",
    "result": "Entity mapping and diagram relationship are added or changed.",
    "next": "Compare gesture, dialog sides, mapping source and link rendering.",
    "bytes": 1180,
    "sha": "ebb6ebce6a29bdb6da687f75174a820d4d82613ebd74111db6a1aa411920bab3"
  },
  {
    "slug": "confirm-drop-dialog",
    "group": "db-schema",
    "ids": [
      "DG-078",
      "DG-083"
    ],
    "entry": "In the Database tree choose Object Actions > Drop or press Delete.",
    "interaction": "Review SQL; choose qualified name, IF EXISTS, CASCADE or Open query in console, then confirm.",
    "result": "The dropped object disappears from the refreshed tree.",
    "next": "Compare dialog, SQL, options, console branch and tree.",
    "bytes": 2026,
    "sha": "248b4356d1bf26e574df920a80f9309aa2e3ddc924974629175042fdea45520e"
  },
  {
    "slug": "submitting-and-reverting-changes",
    "group": "db-grid",
    "ids": [
      "DG-048",
      "DG-062",
      "DG-063"
    ],
    "entry": "Edit grid cells and use Tx dropdown, Submit button or Ctrl+Enter.",
    "interaction": "Review Preview Pending Changes DML popup, Revert Selected with Ctrl+Alt+Z or resolve concurrent edits in three-way merge.",
    "result": "Edits persist, selected pending edits revert, or conflicts show resolution choices.",
    "next": "Compare transaction controls, DML preview, selection scope, key and merge dialog.",
    "bytes": 4510,
    "sha": "306e5b7177c5cd432de7362557b8418283efb5402eaf4a93875a676de5f3222f"
  },
  {
    "slug": "working-with-ddl-definitions",
    "group": "db-schema",
    "ids": [
      "DG-023",
      "DG-085"
    ],
    "entry": "Select a Database tree object and use Source Editor or Go to Declaration (Ctrl+B), or SQL Scripts > SQL Generator.",
    "interaction": "Inspect DDL, choose File Output Options and save ordered or per-object SQL files.",
    "result": "Source editor or generated files show object DDL.",
    "next": "Compare Ctrl+B, source action, generator options and output order.",
    "bytes": 2455,
    "sha": "2f9d68c07cf9fd0fe3e292c90fb08eeeb3b1386b31c2b601ec9a6d3663b55afa"
  },
  {
    "slug": "configuring-ssh-and-ssl",
    "group": "db-connection",
    "ids": [
      "DG-008",
      "DG-009",
      "DG-010"
    ],
    "entry": "Open Data Sources and Drivers, select source and SSH/SSL tab.",
    "interaction": "Configure SSH tunnel, SSL certificates or trust, then Test Connection.",
    "result": "Connection succeeds securely or shows a diagnostic.",
    "next": "Compare tabs, conditional fields, credentials, test and errors.",
    "bytes": 16581,
    "sha": "60606c714e9017d64c3382f54f73f171fe558cc857097a1e9e4779fbe9be7235"
  },
  {
    "slug": "connectivity-problems",
    "group": "db-connection",
    "ids": [
      "DG-001",
      "DG-003",
      "DG-004",
      "DG-010"
    ],
    "entry": "Run Test Connection for a failing source in Data Sources and Drivers.",
    "interaction": "Inspect network, driver, JDBC property, Windows path and SSH/SSL troubleshooting branches.",
    "result": "Source connects after correction or gives a specific error.",
    "next": "Compare error popup, driver, URL, secure transport and retry.",
    "bytes": 29450,
    "sha": "c29a8adb48b235a3034e72d174994a10a006a935c88cf283500866f605280273"
  },
  {
    "slug": "mariadb",
    "group": "db-driver",
    "ids": [
      "DG-002",
      "DG-003"
    ],
    "entry": "Database tree New > Data Source > MariaDB.",
    "interaction": "Download driver if asked; fill host, port, user, password and database or JDBC URL; Test Connection.",
    "result": "Connected MariaDB source appears with objects in tree.",
    "next": "Compare selector, driver prompt, fields, test and tree.",
    "bytes": 16440,
    "sha": "02c02ac8c1b22e34a8f7871d6b3b3ff2283d5cd9ef69e98cf80252aea470bb2f"
  },
  {
    "slug": "oracle",
    "group": "db-driver",
    "ids": [
      "DG-003"
    ],
    "entry": "Database tree New > Data Source > Oracle.",
    "interaction": "Choose SID, Service Name or TNS mode, credentials and driver; Test Connection.",
    "result": "Connected Oracle source appears in tree.",
    "next": "Compare mode fields, driver, test and schema selection.",
    "bytes": 22441,
    "sha": "c981b0e1a7b2bfa610491c5942ea3a400df92cf843803637241e29384e328133"
  },
  {
    "slug": "duckdb",
    "group": "db-driver",
    "ids": [
      "DG-003",
      "DG-093"
    ],
    "entry": "Database tree New > Data Source > DuckDB.",
    "interaction": "Choose database file/path or JDBC URL, download driver if asked, then Test Connection.",
    "result": "Connected DuckDB source appears in tree.",
    "next": "Compare file and memory modes, URL, driver and tree.",
    "bytes": 11673,
    "sha": "1ae54573b97c86cf1ae92897f7eb6c2325733450b783434adc3adc5477e98332"
  },
  {
    "slug": "clickhouse",
    "group": "db-driver",
    "ids": [
      "DG-003"
    ],
    "entry": "Database tree New > Data Source > ClickHouse.",
    "interaction": "Fill host, port, user, password and database, then Test Connection.",
    "result": "Connected ClickHouse source appears in tree.",
    "next": "Compare connection fields, transport, driver and objects.",
    "bytes": 14979,
    "sha": "b71ae904a50e2192d2f9c9bcf998be1696e9d5f5711b6dec7096d4b22f195ca1"
  },
  {
    "slug": "redis",
    "group": "db-driver",
    "ids": [
      "DG-003"
    ],
    "entry": "Database tree New > Data Source > Redis.",
    "interaction": "Fill host, port, credentials, database index, optional key filter or separator; Test Connection.",
    "result": "Redis keys and data structures appear in tree.",
    "next": "Compare index, key filter, test and tree.",
    "bytes": 17505,
    "sha": "6101829da957bdd9ff2fb73434618848ac6e93821f3c6c940bf923c617cc5e3e"
  },
  {
    "slug": "snowflake",
    "group": "db-driver",
    "ids": [
      "DG-003"
    ],
    "entry": "Database tree New > Data Source > Snowflake.",
    "interaction": "Fill account/host, user, database, optional role, schema and warehouse; Test Connection.",
    "result": "Connected Snowflake source appears in tree.",
    "next": "Compare URL, role/schema/warehouse, auth and tree.",
    "bytes": 16591,
    "sha": "ab9c4df273eb77a62517bc1b168165e1d4a2dae2503e93bcbd2e1b6a16e73ae9"
  },
  {
    "slug": "mongodb",
    "group": "db-driver",
    "ids": [
      "DG-003"
    ],
    "entry": "Database tree New > Data Source > MongoDB.",
    "interaction": "Enter URI or host/port/db/credentials; choose auth, replica set or direct connection; Test Connection.",
    "result": "Databases and collections appear in tree.",
    "next": "Compare URI and field modes, auth, replica set, test and tree.",
    "bytes": 25120,
    "sha": "eb1ccf584bace58a915c5f41ee89554265a4f568041090344728a6232cc5229a"
  },
  {
    "slug": "db-tutorial-connecting-to-ms-sql-server",
    "group": "db-driver",
    "ids": [
      "DG-003",
      "DG-006"
    ],
    "entry": "Database tree New > Data Source > Microsoft SQL Server.",
    "interaction": "Set host, port, database and authentication, including Kerberos where configured; Test Connection.",
    "result": "SQL Server schemas become available in tree.",
    "next": "Compare auth modes, OS Kerberos setup, driver, test and tree.",
    "bytes": 25907,
    "sha": "1b338da5626fc2f3c81c0a3fc33b3ce5f02fe8ebc93d7c338e067ccba01e9a82"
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
  'idea-official-body-review-addendum-116'
];
const priorUrls = new Set();
for (const file of previousFiles) {
  const previous = await readJson(file);
  for (const row of previous.entries ?? previous.topics ?? []) priorUrls.add(normalizedUrl(row.officialUrl));
}
if (priorUrls.size !== 705) throw new Error(`Expected 705 prior unique reviewed topics, found ${priorUrls.size}.`);
const bySlug = new Map(census.topics.map(topic => [topic.slug.replace(/\.html$/u, ''), topic]));
const validIds = new Set(requirements.rows.map(row => row.id));
if (rows.length !== 40 || new Set(rows.map(row => row.slug)).size !== rows.length) throw new Error('The batch must contain 40 unique topics.');
const candidateIds = rows.flatMap(row => row.candidate ? [row.candidate.id] : []);
if (new Set(candidateIds).size !== candidateIds.length || candidateIds.some(id => !/^(?:IDEA|DG)-CAND-117-\d{3}$/u.test(id))) {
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
  '# IntelliJ 공식 본문 검토 0.117', '',
  `2026-12-05. [공식 주제 원장](idea-official-topic-census-20261205.md)의 ${counts.officialTopics}개 중 기존 고유 본문 ${counts.previousUniqueBodyReviewed}개와 겹치지 않는 **${counts.newUniqueBodyReviewed}개**를 검토했다. [항목별 기록](idea-official-body-review-addendum-117.json)은 공식 Markdown 본문 크기·SHA-256, 연결 요구사항과 화면 입력 단계를 보관한다. 누적 고유 검토는 **${counts.currentUniqueBodyReviewed}/${counts.officialTopics}**, 아직 검토 기록이 없는 주제는 **${counts.topicsWithoutRecordedBodyReview}개**다. 기존 요구사항 밖의 후보는 **${counts.newRequirementCandidates}개**다.`, '',
  '| 공식 주제 | 연결 요구사항 | 다음에 대조할 입력 |', '| --- | --- | --- |',
  ...entries.map(entry => `| [${entry.officialTitle}](${entry.officialUrl}) | ${entry.relatedRequirementIds.join(', ')}${entry.newRequirementCandidate ? `; ${entry.newRequirementCandidate.id}` : ''} | ${entry.nextSameInputCheck} |`), '',
  '## 신규 요구사항 후보', '',
  ...document.newRequirementCandidates.map(candidate => `- ${candidate.id}: ${candidate.title} ([공식 문서](${candidate.sourceTopic}))`), '',
  '이 검토는 공식 문서의 동작과 조건만 기록한다. IntelliJ 원본 설치본이나 Rocketbrain 설치본의 버튼·키·마우스 입력을 새로 확인하지 않았고, 소스 구현도 재판정하지 않았다. 원본·설치본 동일 입력 수락은 이번 40개 모두 **0**이다.', '',
  'Java 리팩터링·프로젝트 가져오기, 데이터베이스 그리드·스키마·연결 화면의 진입점과 입력·결과 분기를 별도 관찰 단계로 남겼다.', '',
  '`node scripts/build-idea-official-body-overlay-117.mjs --check`는 고유 주제·요구사항 ID·산출물 재생성을 검사한다. `--verify-live`를 더하면 현재 공식 Markdown 본문의 바이트 수와 SHA-256도 확인한다.', ''
].join('\n');
const jsonText = JSON.stringify(document, null, 2) + '\n';
const outputs = [
  [new URL('../docs/idea-official-body-review-addendum-117.json', import.meta.url), jsonText],
  [new URL('../docs/idea-official-body-review-overlay-117.md', import.meta.url), markdown]
];
for (const [file, expected] of outputs) {
  if (args.has('--write')) await writeFile(file, expected);
  else if ((await readFile(file, 'utf8')) !== expected) throw new Error(`Generated output differs: ${file.pathname}`);
}
console.log(JSON.stringify({ counts, verifiedLive: args.has('--verify-live'), checked: !args.has('--write') }));
