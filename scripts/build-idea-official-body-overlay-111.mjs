import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const readJson = async name => JSON.parse(await readFile(new URL(`../docs/${name}.json`, import.meta.url), 'utf8'));
const canonicalUrl = slug => `https://www.jetbrains.com/help/idea/2026.3/${slug}.html`;
const normalizedUrl = url => url.replace(/\.html\.md$/u, '.html');
const rows = [
  {
    "slug": "extract-constant",
    "group": "java-editor-and-refactor",
    "ids": [
      "IDEA-025",
      "IDEA-033"
    ],
    "entry": "Select an expression or variable declaration in Java and choose Refactor > Extract/Introduce > Constant.",
    "interaction": "Choose the occurrence set, constant name and destination/visibility in the inline or dialog flow.",
    "result": "The selected expression becomes a constant and accepted occurrences refer to it.",
    "next": "Compare entry key, expression chooser, replace-all popup, name/visibility choices, preview and generated code.",
    "bytes": 3136,
    "sha": "bfced21b927636719d040c5367275bed668633eb7f43edde288372224aff6e5a"
  },
  {
    "slug": "extract-field",
    "group": "java-editor-and-refactor",
    "ids": [
      "IDEA-025",
      "IDEA-033"
    ],
    "entry": "Place the caret in an expression and use Refactor > Extract/Introduce > Field or Ctrl+Alt+F.",
    "interaction": "Select the expression and occurrences; repeat the shortcut for dialog options such as visibility and initialization.",
    "result": "A new field is declared and selected uses are replaced by its reference.",
    "next": "Compare inline chooser, repeated shortcut dialog, initialization placement, occurrence selection and resulting source.",
    "bytes": 2478,
    "sha": "b4cc60c9fbb7edcaa834a3dd48dc1cf52318244a2d15ed5d501fb5d80f079005"
  },
  {
    "slug": "extract-interface",
    "group": "java-editor-and-refactor",
    "ids": [
      "IDEA-031",
      "IDEA-033"
    ],
    "entry": "Select a Java class in Project/Structure or place the caret within it and invoke Extract Interface.",
    "interaction": "Name the interface, select members and destination, then review affected declarations and usages.",
    "result": "A new interface is created and the class implements the extracted contract.",
    "next": "Compare Refactor entry, member checklist, destination selector, preview, class/interface output and caller effects.",
    "bytes": 4832,
    "sha": "ca64cec3fe1d26f079982d93510c18ddca76572fc2205d1cabd0d066041e35b9"
  },
  {
    "slug": "extract-parameter",
    "group": "java-editor-and-refactor",
    "ids": [
      "IDEA-029",
      "IDEA-033"
    ],
    "entry": "Place the caret in a Java expression and invoke Extract/Introduce Parameter or Functional Parameter.",
    "interaction": "Name and type the parameter, choose occurrence and call-site behavior, and inspect the popup/dialog when fields or getters are involved.",
    "result": "The method signature and selected callers are rewritten with the new argument.",
    "next": "Compare inline gear, functional variant, type cycling, getter options, side-effect warning and changed callers.",
    "bytes": 14423,
    "sha": "62ea9c9b4e865411a05f8f35ebb7e19ecde401dcd11866406aa775f737f7d1da"
  },
  {
    "slug": "extract-superclass",
    "group": "java-editor-and-refactor",
    "ids": [
      "IDEA-032",
      "IDEA-033"
    ],
    "candidate": {
      "id": "IDEA-CAND-111-001",
      "title": "클래스에서 상위 클래스 추출"
    },
    "entry": "Open a Java class and choose Refactor > Extract > Superclass.",
    "interaction": "Name the superclass and select members to move from the existing class.",
    "result": "The new superclass is generated and the original class extends it.",
    "next": "Compare dialog member list, package destination, preview, generated inheritance and affected references.",
    "bytes": 1605,
    "sha": "762c2a5cd46385e4729287d7954a9032cb2df770a6d6916b8a10df5da3901e77"
  },
  {
    "slug": "extract-variable",
    "group": "java-editor-and-refactor",
    "ids": [
      "IDEA-025",
      "IDEA-033"
    ],
    "entry": "Select an expression or place the caret within it and invoke Extract/Introduce Variable.",
    "interaction": "Choose the expression, name, type and occurrence replacement; use the functional-variable variant where available.",
    "result": "A local variable holds the selected expression and chosen uses refer to it.",
    "next": "Compare expression picker, inline name/type, replace-all choice, functional variant and source output.",
    "bytes": 8751,
    "sha": "7a31e75c72f186a56cc4186eb93ff15e875bec7a1cd70a4bc6b4da221a72b3a9"
  },
  {
    "slug": "safe-delete",
    "group": "java-editor-and-refactor",
    "ids": [
      "IDEA-030",
      "IDEA-033"
    ],
    "entry": "Select a symbol or item and choose Refactor > Safe Delete.",
    "interaction": "Search code and optional text/comment occurrences, inspect Usages Detected problems and decide whether to proceed.",
    "result": "The item is deleted only after the detected usages are reviewed or handled.",
    "next": "Compare dialog options, usages list, cancel/proceed controls, parameter/method cases and resulting project.",
    "bytes": 3278,
    "sha": "a8cb83bb0804c318f5a394d0310132897d504d065e75a9b08b279d341a7a7c45"
  },
  {
    "slug": "intention-actions",
    "group": "java-editor-and-refactor",
    "ids": [
      "IDEA-037"
    ],
    "entry": "Place the caret on a code element and open the light-bulb context actions popup.",
    "interaction": "Preview and apply an intention, assign a shortcut, or disable the action/bulb from settings.",
    "result": "The chosen transformation changes code or navigation as described by the popup.",
    "next": "Compare bulb position, action list, preview, shortcut binding, disabled state and applied diff.",
    "bytes": 6946,
    "sha": "898d3eb7bab962fffeb4153b76d290df020be6ae3029f43e88211e5a6128f7aa"
  },
  {
    "slug": "generating-code",
    "group": "java-editor-and-refactor",
    "ids": [
      "IDEA-035"
    ],
    "entry": "In a Java class invoke Code > Generate.",
    "interaction": "Choose constructor, delegation, equals/hashCode, getter/setter or toString and select fields/methods in the follow-up dialog.",
    "result": "The generated members appear in the class at the selected location.",
    "next": "Compare Generate popup order, each wizard, selection defaults, insertion point and generated source.",
    "bytes": 15082,
    "sha": "cb5a8462fd454c967a902280b353afd170cb73049ebc20de9d3fe22215bbe29e"
  },
  {
    "slug": "generate-equals-and-hashcode-wizard",
    "group": "java-editor-and-refactor",
    "ids": [
      "IDEA-035"
    ],
    "entry": "Choose Code > Generate > equals() and hashCode() in a Java class.",
    "interaction": "Step through method generation options and select participating fields.",
    "result": "The class receives equals() and hashCode() implementations based on the chosen fields.",
    "next": "Compare wizard pages, field selectors, inherited-method options, preview and generated methods.",
    "bytes": 2650,
    "sha": "3bedf93e1937fd0cbca179deeff4ef675785c19c7827073ac85a834ad8ec8057"
  },
  {
    "slug": "surrounding-blocks-of-code-with-language-constructs",
    "group": "java-editor-and-refactor",
    "ids": [
      "IDEA-034"
    ],
    "entry": "Select Java statements and choose Code > Surround With.",
    "interaction": "Select a language construct from the popup, such as if or try/catch, and fill inserted placeholders.",
    "result": "The selected code is wrapped in the chosen construct.",
    "next": "Compare popup choices, selection expansion, generated wrapper, caret positions and undo.",
    "bytes": 4061,
    "sha": "ff426443da5f4de7d3079701276dc142e5bf7dd544a3e1e9a24646331c1dfe38"
  },
  {
    "slug": "reformat-and-rearrange-code",
    "group": "java-editor-and-refactor",
    "ids": [
      "IDEA-010"
    ],
    "entry": "Select code, open a file or select a Project directory and invoke Reformat Code.",
    "interaction": "Choose scope and optional optimization/rearrangement, or enable reformat on save/commit and define exclusions.",
    "result": "The chosen code follows the active style while excluded regions remain untouched.",
    "next": "Compare fragment/file/directory dialogs, preview/options, save/commit actions, exclusions and formatted diff.",
    "bytes": 14945,
    "sha": "ae3afc806952ea211d228e63272c3271dbc364a764a65ad108bb0649a11e8876"
  },
  {
    "slug": "creating-and-editing-live-templates",
    "group": "java-editor-and-refactor",
    "ids": [
      "IDEA-009"
    ],
    "entry": "Open Settings > Editor > Live Templates or select code and choose Save as Live Template.",
    "interaction": "Create a template/group, set abbreviation, body, variables, context and expansion key, or copy an existing template.",
    "result": "Typing the abbreviation in a matching context expands the template.",
    "next": "Compare editor selection action, template dialog, variable editor, context checkboxes, expansion key and result.",
    "bytes": 4001,
    "sha": "ee1ddf13a8cd381afeab63ae223b935ec5679ca0cc5412a2462778012c992e3c"
  },
  {
    "slug": "using-live-templates",
    "group": "java-editor-and-refactor",
    "ids": [
      "IDEA-009"
    ],
    "entry": "Type a live-template abbreviation in an editor and expand it with the configured key.",
    "interaction": "Choose among matching templates, fill variable placeholders and adjust template availability in settings.",
    "result": "The abbreviation expands into the configured code fragment with editable fields.",
    "next": "Compare completion popup, expansion key, variable navigation, context mismatch and restored default template.",
    "bytes": 5033,
    "sha": "5c747f5396d2eb59aebe16e4e786647843246d7a8fb1ab442d712b8cc08e1c99"
  },
  {
    "slug": "working-with-source-code",
    "group": "java-editor-and-refactor",
    "ids": [
      "IDEA-005",
      "IDEA-006"
    ],
    "entry": "Edit source in the main editor using caret, selection, copy/paste and line actions.",
    "interaction": "Transpose characters, use floating toolbar, select code semantically and manipulate lines or blocks.",
    "result": "The editor updates the selected source while caret and selection follow the chosen action.",
    "next": "Compare editor context menu, floating toolbar toggle, multicaret/selection behavior and line operations.",
    "bytes": 21315,
    "sha": "915bc38b61effbc093057e1254dd7c9d1869fa7ccd5d8381dce0d401374f6b57"
  },
  {
    "slug": "structural-search-and-replace",
    "group": "java-editor-and-refactor",
    "ids": [
      "IDEA-021"
    ],
    "entry": "Choose Edit > Find > Search Structurally or Replace Structurally.",
    "interaction": "Enter code-shaped templates and constraints, choose scope, inspect matches and share or apply replacement templates.",
    "result": "Semantic matches appear in Find and accepted replacements rewrite corresponding code structures.",
    "next": "Compare both dialogs, template variables, scope, result preview, replacement confirmation and source diff.",
    "bytes": 9212,
    "sha": "9d45ef19b2fd2a30e6a54351da2c06bf9ad30e7c8abb000a456d0ea2d9870901"
  },
  {
    "slug": "search-templates",
    "group": "java-editor-and-refactor",
    "ids": [
      "IDEA-021"
    ],
    "entry": "Open Structural Search or Replace and edit a template variable.",
    "interaction": "Apply count, reference, type, text or script constraints to narrow a pattern.",
    "result": "Only code elements meeting the selected structural constraints match.",
    "next": "Compare modifier popup, each filter field, invalid script feedback and match-set change.",
    "bytes": 5610,
    "sha": "c0445e51cbe3fcfead8c95cfd0483b43135386e578ea55ceb708a8a6d79afd67"
  },
  {
    "slug": "find-and-replace-code-duplicates",
    "group": "java-editor-and-refactor",
    "ids": [
      "IDEA-039"
    ],
    "entry": "Place the caret in a method or constant and choose Refactor > Find and Replace Code Duplicates.",
    "interaction": "Select search scope and confirm each proposed duplicate replacement.",
    "result": "Accepted duplicates are replaced with calls or references to the selected element.",
    "next": "Compare scope dialog, found-duplicate preview, per-match confirmation, skipped match and resulting code.",
    "bytes": 1224,
    "sha": "be6b91b2d5b2e019961a73ebd43a3aa51a97f5601cee12228034a102a35834ab"
  },
  {
    "slug": "managing-data-sources",
    "group": "database-connection",
    "ids": [
      "DG-001",
      "DG-003",
      "DG-015",
      "DG-017"
    ],
    "entry": "Open Database > Data Sources and Drivers or use Shift+Enter.",
    "interaction": "Create, copy, delete, group, color and share database or DDL data sources; select schemas for introspection.",
    "result": "The configured source appears in the Database tree with its chosen connection and display settings.",
    "next": "Compare New/Copy/Delete, folders and colors, schema selection, project sharing and reopened tree.",
    "bytes": 27174,
    "sha": "bfda9d1b7f646c19829240a0ac226ce38ddbd397477b9aee92ddef98ea660cc7"
  },
  {
    "slug": "data-sources-and-drivers-dialog",
    "group": "database-connection",
    "ids": [
      "DG-004",
      "DG-005",
      "DG-008",
      "DG-010",
      "DG-017"
    ],
    "entry": "Open the Data Sources and Drivers dialog from the Database toolbar or Shift+Enter.",
    "interaction": "Select source/driver in the left pane and configure General, Options, SSH/SSL, Schemas and Advanced tabs.",
    "result": "The dialog saves a source and driver definition used for connection and introspection.",
    "next": "Compare left tree and controls, tab order, driver download, test connection, Apply/Cancel and persisted values.",
    "bytes": 48227,
    "sha": "9553f5c7543b438297e1ae4e2bcaff07a7ebe25f190a4ebd1a97b9e9f722a5d7"
  },
  {
    "slug": "configuring-database-connections",
    "group": "database-connection",
    "ids": [
      "DG-013",
      "DG-016",
      "DG-017",
      "DG-048",
      "DG-049"
    ],
    "entry": "Open a data source's properties in Data Sources and Drivers.",
    "interaction": "Configure time zone, keep-alive, idle disconnect, startup query, object filters, read-only mode, transaction mode and isolation.",
    "result": "New sessions use the saved connection and transaction behavior.",
    "next": "Compare Options/Schemas tabs, read-only toggle, isolation selector, reconnect and live session state.",
    "bytes": 17772,
    "sha": "e8b37d0633e5e4b50d3e81eb083ad757bcd18403090000bab3f07bd1a7ec4d4d"
  },
  {
    "slug": "connecting-to-a-database",
    "group": "database-connection",
    "ids": [
      "DG-001",
      "DG-047"
    ],
    "entry": "Create or select a data source in the Database tool window.",
    "interaction": "Use its stored connection details to open a session, then inspect how consoles and editors share or separate sessions.",
    "result": "A session connects to the DBMS and supports queries under the selected source.",
    "next": "Compare data-source versus session indicators, connect/disconnect, console session choice and failure state.",
    "bytes": 5037,
    "sha": "ef5ad146e5c05dccd8a36f80f0a7aef17cf676251bf4536652a136f01b1ae8cb"
  },
  {
    "slug": "mysql",
    "group": "database-connection",
    "ids": [
      "DG-001",
      "DG-004",
      "DG-017"
    ],
    "entry": "Choose Database > New > Data Source > MySQL.",
    "interaction": "Download the driver if needed, enter host/port/user/password/database or JDBC URL, Test Connection, choose schemas and confirm.",
    "result": "A MySQL source appears in Database and introspects selected schemas after connection.",
    "next": "Compare New popup, driver download, URL/host form, test result, Schemas tab and created tree.",
    "bytes": 16055,
    "sha": "f65ad41d0f785bf542381133ff616649ed78857943b8348f9c32a3ac1f31f278"
  },
  {
    "slug": "postgresql",
    "group": "database-connection",
    "ids": [
      "DG-003",
      "DG-004",
      "DG-017"
    ],
    "entry": "Choose Database > New > Data Source > PostgreSQL.",
    "interaction": "Download the driver, enter connection details, Test Connection, choose schemas and optional Kerberos settings.",
    "result": "The PostgreSQL source connects and exposes selected database objects.",
    "next": "Compare PostgreSQL form, driver state, authentication variants, schema selector, test feedback and tree.",
    "bytes": 17424,
    "sha": "b36a1b5c5a434464dececeb90cf8c221f3fc0a1ea2fa3d8e0a52ee49c7caa915"
  },
  {
    "slug": "other-databases",
    "group": "database-connection",
    "ids": [
      "DG-003",
      "DG-004"
    ],
    "entry": "Use Database > New > Data Source > Other or create one from user JDBC driver files.",
    "interaction": "Add driver libraries/class or paste JDBC URL and configure the resulting basic-support source.",
    "result": "The IDE can connect to the selected DBMS with limited completion and introspection compared with complete support.",
    "next": "Compare Other submenu, custom driver dialog, library path, JDBC URL creation, test and basic-support limits.",
    "bytes": 11433,
    "sha": "8df0c8bbd837f4d3d99ae34be7b58913b713642297be3687ac54dc6b1f0f788e"
  },
  {
    "slug": "data-source-templates",
    "group": "database-connection",
    "ids": [
      "DG-015"
    ],
    "candidate": {
      "id": "DG-CAND-111-002",
      "title": "데이터 소스 템플릿 저장·재생성"
    },
    "entry": "With Database and Backup and Sync plugins enabled, select a source in Data Sources and Drivers and click Save as Template.",
    "interaction": "Name the template, then select it under Data Source Templates and click Create Data Source.",
    "result": "A new source inherits the saved template settings.",
    "next": "Compare plugin prerequisites, Save as Template dialog, template list, Create Data Source and credential fields.",
    "bytes": 3118,
    "sha": "8ec5617260c7e0e64351ead64a1887b7cfba913666dd68beb119021f114d532b"
  },
  {
    "slug": "quick-start-with-database-functionality",
    "group": "database-workflow",
    "ids": [
      "DG-001",
      "DG-044",
      "DG-059",
      "DG-061"
    ],
    "entry": "Open Database, create a data source and complete the test connection.",
    "interaction": "Write and run SQL, explore schema objects, then view, sort and filter data in a table tab.",
    "result": "The connected source exposes query output and browsable table records.",
    "next": "Compare full first-run sequence: empty state, source dialog, SQL console, result tab and data sort/filter.",
    "bytes": 25015,
    "sha": "379cfbe6191b4eb736efc5a4b4d68aa0698ae901e38268e49cd5ac995513a860"
  },
  {
    "slug": "relational-databases",
    "group": "database-workflow",
    "ids": [
      "DG-003",
      "IDEA-105"
    ],
    "entry": "Enable Database Tools and SQL plugin in IntelliJ IDEA.",
    "interaction": "Inspect available SQL/data tools and the Ultimate subscription conditions in the Database entry points.",
    "result": "The Database tool window and related editing flows are available according to plugin and edition.",
    "next": "Compare plugin/edition state, Database rail entry, source creation and disabled-feature messaging.",
    "bytes": 7089,
    "sha": "7854001656d32c68498ae0d17425f0f49fb4bf0a2f89a23058820c376f687dd1"
  },
  {
    "slug": "database-objects",
    "group": "database-workflow",
    "ids": [
      "DG-022",
      "DG-023",
      "DG-024",
      "DG-026"
    ],
    "entry": "Expand a connected data source in Database.",
    "interaction": "Select physical or virtual objects and open their source, schema, data or code editor.",
    "result": "Object-specific editors and dialogs expose structure and content.",
    "next": "Compare object tree kinds, icons, source/data tabs, virtual object action and context menu.",
    "bytes": 3166,
    "sha": "fa5cfb9feae3cfb26d06330635cad4e9a0d70a1f9bca2b879bc3f5cac5600290"
  },
  {
    "slug": "ddl-data-sources",
    "group": "database-workflow",
    "ids": [
      "DG-084",
      "DG-085"
    ],
    "entry": "Choose New > Data Source > DDL, dump a live source or select existing SQL files.",
    "interaction": "Assign files/folders and dialect, filter with scopes, create objects and resolve references in the virtual DDL model.",
    "result": "The file-backed DDL source appears in Database for offline structure navigation.",
    "next": "Compare DDL source wizard, live dump, file picker, dialect, virtual tree and reference resolution.",
    "bytes": 14638,
    "sha": "e296a84b510fb411bd3138074e50ef1a07ba18b1851bfbaaef5e4fb4bfd770c4"
  },
  {
    "slug": "import-data",
    "group": "database-workflow",
    "ids": [
      "DG-072",
      "DG-073",
      "DG-074"
    ],
    "entry": "From Database, choose Import/Export > Import Data from File(s), copy tables, or Restore with a native tool.",
    "interaction": "Choose CSV/tabular source, map columns and conversions in Import dialog, inspect preview, then execute import or MySQL/PostgreSQL restore.",
    "result": "The destination table or schema receives mapped rows from the selected source.",
    "next": "Compare context entry, file picker, mapping tree, preview, conversion errors, destination and restore dialog.",
    "bytes": 24701,
    "sha": "1694600fb04739b3444990433ae9b25eb3535d2e319b85de9a54e2001c44171e"
  },
  {
    "slug": "modifying-source-code-of-database-objects",
    "group": "database-workflow",
    "ids": [
      "DG-081",
      "DG-083"
    ],
    "entry": "Open a view, routine or trigger source from Database and edit it.",
    "interaction": "Load object source, inspect pending status and diff against server version, then submit or discard changes.",
    "result": "The source editor and Database Changes pane track the object's local versus stored definition.",
    "next": "Compare source loading, modified colors, Diff, Submit/Roll back and server DDL after apply.",
    "bytes": 10377,
    "sha": "e63c0d644f23bb7ff074c07d7bb730f85b2466ceded657da1fd9332f6bf6fc11"
  },
  {
    "slug": "run-sql-files",
    "group": "database-workflow",
    "ids": [
      "DG-044",
      "DG-045",
      "DG-050",
      "DG-052"
    ],
    "entry": "Open an SQL file and select a data source or choose Run SQL Script from Database.",
    "interaction": "Run the file for one or several sources, attach/switch/detach its data source, stop execution and inspect output.",
    "result": "Statements execute against selected sessions and output appears in Database Output.",
    "next": "Compare run menu, source selector, multi-source prompt, stop control, Output tab and attachment indicator.",
    "bytes": 12901,
    "sha": "d7dc4a2e118e67d0f0a34ef97b896cab17318eb0a4baca6cdd834e0dc3a7b30a"
  },
  {
    "slug": "cross-database-queries",
    "group": "database-workflow",
    "ids": [
      "DG-092",
      "DG-093"
    ],
    "entry": "In Database choose Add > Workspace Data Source.",
    "interaction": "Open its query console and reference tables from other sources with the documented special syntax and completion.",
    "result": "The DuckDB-backed workspace executes cross-source queries and shows combined results.",
    "next": "Compare workspace creation, source qualifiers, completion, query output and unsupported source/error behavior.",
    "bytes": 4468,
    "sha": "c1f6f426fa169719c9974f61d2e4c1d580848b9ac3109cd365ea13deb1ef0dab"
  },
  {
    "slug": "how-to-move-to-intellij-idea-from-vs-code",
    "group": "project-and-runtime",
    "ids": [
      "IDEA-071",
      "IDEA-112",
      "IDEA-113"
    ],
    "entry": "Use the IntelliJ project open/create flow and optionally import settings from VS Code.",
    "interaction": "Switch keymap/theme, install needed plugins and use Search Everywhere, Project and build-tool views for familiar workflows.",
    "result": "The imported project and selected preferences become available in IntelliJ IDEA.",
    "next": "Compare import-settings prompt, project open, keymap choice, plugin screen and resulting layout.",
    "bytes": 11003,
    "sha": "611b49bac75b8cbe7de294a94b66d1d577ede8f8a2921bea9af63e8ed3198408"
  },
  {
    "slug": "supported-java-versions",
    "group": "project-and-runtime",
    "ids": [
      "IDEA-042"
    ],
    "entry": "Choose a project or module JDK and language level in project setup.",
    "interaction": "Compare the documented Java-version support table to selectable SDK/language levels and feature highlighting.",
    "result": "The chosen Java language level governs accepted syntax and inspections.",
    "next": "Compare wizard JDK list, Project Structure language level, code feature warning and build result.",
    "bytes": 52728,
    "sha": "4493d0fc080189a5f51860430ec1497d66c42ea06dbe575df029bbc8f22b3f69"
  },
  {
    "slug": "enabling-java-ee-application-support",
    "group": "project-and-runtime",
    "ids": [
      "IDEA-068",
      "IDEA-071"
    ],
    "entry": "Select a module and enable enterprise/Jakarta EE support in Project Structure.",
    "interaction": "Manage deployment descriptors and artifacts, or invoke package/class migration from Java EE to Jakarta EE.",
    "result": "The module gains the selected enterprise facet and deployable artifacts.",
    "next": "Compare module context action, facet/deployment pages, artifact output and migration preview.",
    "bytes": 3636,
    "sha": "c5e355003fe7ae91aa5ec61d5b36717bd2febefd393a25adec13c743d42d6515"
  },
  {
    "slug": "run-and-debug-a-spring-boot-application-using-docker-compose",
    "group": "project-and-runtime",
    "ids": [
      "IDEA-057",
      "IDEA-073",
      "IDEA-099"
    ],
    "entry": "Choose File > New > Project from Version Control to clone the sample Spring Boot/MySQL project.",
    "interaction": "Set a Docker Compose Run on target for Boot, add a DB service run configuration before launch, then run/debug and connect to MySQL.",
    "result": "Both containers start and breakpoints stop in the Spring application with database service available.",
    "next": "Compare clone/window choice, target wizard, Before Launch order, Services output, DB source and breakpoint.",
    "bytes": 7812,
    "sha": "a0ecf1f5b6ed2382603e7cfb063b37d9e01d1d654dace31bf048ec7acbf66e8c"
  },
  {
    "slug": "test-management-systems",
    "group": "project-and-runtime",
    "ids": [
      "IDEA-084"
    ],
    "candidate": {
      "id": "IDEA-CAND-111-003",
      "title": "테스트 관리 시스템 연결·케이스 탐색"
    },
    "entry": "Enable Test Management plugin and open Settings > Tools > TMS.",
    "interaction": "Connect a supported TestRail server, browse/filter/search cases in TMS, preview referenced items and generate unit tests.",
    "result": "The TMS tool window links remote test cases to code and highlights automation candidates.",
    "next": "Compare plugin condition, connection form, TMS rail, filter, /tms search, comment preview and generated test.",
    "bytes": 8164,
    "sha": "e2c96eca90ed8f3139215a7acd083ec1dc94bed0cef15646d3b5d9d77577530c"
  },
  {
    "slug": "work-with-gradle-dependency-diagram",
    "group": "project-and-runtime",
    "ids": [
      "IDEA-070",
      "IDEA-023"
    ],
    "entry": "Open a Gradle project and click Show Dependencies in the Gradle tool window.",
    "interaction": "Inspect dependency graph, change visibility, show path/neighbors, search nodes and open Dependency Analyzer.",
    "result": "The diagram and analyzer display resolved dependency relationships.",
    "next": "Compare Gradle toolbar button, graph context actions, search popup, Analyzer pane and selected dependency path.",
    "bytes": 11369,
    "sha": "3c4fef838ac2c2ff9d12f585353f85cdd9e0c7b013fed7462b2dcb5602a2a110"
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
  'idea-official-body-review-addendum-110'
];
const priorUrls = new Set();
for (const file of previousFiles) {
  const previous = await readJson(file);
  for (const row of previous.entries ?? previous.topics ?? []) priorUrls.add(normalizedUrl(row.officialUrl));
}
if (priorUrls.size !== 465) throw new Error(`Expected 465 prior unique reviewed topics, found ${priorUrls.size}.`);
const bySlug = new Map(census.topics.map(topic => [topic.slug.replace(/\.html$/u, ''), topic]));
const validIds = new Set(requirements.rows.map(row => row.id));
if (rows.length !== 40 || new Set(rows.map(row => row.slug)).size !== rows.length) throw new Error('The batch must contain 40 unique topics.');
const candidateIds = rows.flatMap(row => row.candidate ? [row.candidate.id] : []);
if (new Set(candidateIds).size !== candidateIds.length || candidateIds.some(id => !/^(?:IDEA|DG)-CAND-111-\d{3}$/u.test(id))) {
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
  '# IntelliJ 공식 본문 검토 0.111', '',
  `2026-12-05. [공식 주제 원장](idea-official-topic-census-20261205.md)의 ${counts.officialTopics}개 중 기존 고유 본문 ${counts.previousUniqueBodyReviewed}개와 겹치지 않는 **${counts.newUniqueBodyReviewed}개**를 검토했다. [항목별 기록](idea-official-body-review-addendum-111.json)은 공식 Markdown 본문 크기·SHA-256, 연결 요구사항과 화면 입력 단계를 보관한다. 누적 고유 검토는 **${counts.currentUniqueBodyReviewed}/${counts.officialTopics}**, 아직 검토 기록이 없는 주제는 **${counts.topicsWithoutRecordedBodyReview}개**다. 기존 요구사항 밖의 후보는 **${counts.newRequirementCandidates}개**다.`, '',
  '| 공식 주제 | 연결 요구사항 | 다음에 대조할 입력 |', '| --- | --- | --- |',
  ...entries.map(entry => `| [${entry.officialTitle}](${entry.officialUrl}) | ${entry.relatedRequirementIds.join(', ')}${entry.newRequirementCandidate ? `; ${entry.newRequirementCandidate.id}` : ''} | ${entry.nextSameInputCheck} |`), '',
  '## 신규 요구사항 후보', '',
  ...document.newRequirementCandidates.map(candidate => `- ${candidate.id}: ${candidate.title} ([공식 문서](${candidate.sourceTopic}))`), '',
  '이 검토는 공식 문서의 동작과 조건만 기록한다. IntelliJ 원본 설치본이나 Rocketbrain 설치본의 버튼·키·마우스 입력을 새로 확인하지 않았고, 소스 구현도 재판정하지 않았다. 원본·설치본 동일 입력 수락은 이번 40개 모두 **0**이다.', '',
  'Java 추출·Safe Delete 팝업, 데이터 소스·드라이버·DBMS 연결, SQL 파일·데이터 가져오기, Spring Boot Compose와 테스트 관리 흐름의 입력·결과를 별도 관찰 단계로 남겼다.', '',
  '`node scripts/build-idea-official-body-overlay-111.mjs --check`는 고유 주제·요구사항 ID·산출물 재생성을 검사한다. `--verify-live`를 더하면 현재 공식 Markdown 본문의 바이트 수와 SHA-256도 확인한다.', ''
].join('\n');
const jsonText = JSON.stringify(document, null, 2) + '\n';
const outputs = [
  [new URL('../docs/idea-official-body-review-addendum-111.json', import.meta.url), jsonText],
  [new URL('../docs/idea-official-body-review-overlay-111.md', import.meta.url), markdown]
];
for (const [file, expected] of outputs) {
  if (args.has('--write')) await writeFile(file, expected);
  else if ((await readFile(file, 'utf8')) !== expected) throw new Error(`Generated output differs: ${file.pathname}`);
}
console.log(JSON.stringify({ counts, verifiedLive: args.has('--verify-live'), checked: !args.has('--write') }));
