import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const readJson = async name => JSON.parse(await readFile(new URL(`../docs/${name}.json`, import.meta.url), 'utf8'));
const canonicalUrl = slug => `https://www.jetbrains.com/help/idea/2026.3/${slug}.html`;
const normalizedUrl = url => url.replace(/\.html\.md$/u, '.html');
const rows = [
  {
    "slug": "jdbc-drivers",
    "group": "database-connection",
    "ids": [
      "DG-004",
      "DG-005"
    ],
    "entry": "Open Data Sources and Drivers and select the Drivers tab or a source's Driver link.",
    "interaction": "Change a bundled driver version or add custom JARs, class name and advanced driver properties.",
    "result": "The selected data source uses the saved driver files and class on its next connection.",
    "next": "Compare driver link, version menu, Custom JAR picker, Class/Advanced fields, Apply and Test Connection.",
    "bytes": 5915,
    "sha": "b35262ca8f37b87085cbbfe1a96d321ef4372e7896f6c31a994e041774d4c454"
  },
  {
    "slug": "managing-connection-sessions",
    "group": "database-connection",
    "ids": [
      "DG-046",
      "DG-047",
      "DG-048"
    ],
    "entry": "Open a query console, SQL file or table and inspect sessions in Services.",
    "interaction": "Switch session mode, move a session into a separate tab, select a client and observe connection/transaction state.",
    "result": "The Services tree shows data source, session and client nodes with connected status.",
    "next": "Compare lazy console versus eager table connection, session-mode selector, switching, tab move and reconnect.",
    "bytes": 9418,
    "sha": "f32e6075e6f5fdb2a6b99a32be79cdaa5e2895c1cf30409903a99f313f2cc0d8"
  },
  {
    "slug": "schemas",
    "group": "database-connection",
    "ids": [
      "DG-017",
      "DG-019",
      "DG-022"
    ],
    "entry": "Expand a data source in Database or open Data Sources and Drivers > Schemas.",
    "interaction": "Create a schema, choose default/search path, show or filter schemas, force refresh, compare two schemas or generate a diagram.",
    "result": "The Database tree and SQL resolution use the selected schema visibility and default.",
    "next": "Compare New Schema, Schemas selector, default schema, object filter, refresh, compare and diagram.",
    "bytes": 16051,
    "sha": "d66370e9cedfa96659e15c1d99ae4e85c45edbc7827439022bf5b0ad5837f7b0"
  },
  {
    "slug": "query-consoles",
    "group": "sql-execution",
    "ids": [
      "DG-044",
      "DG-047",
      "DG-053"
    ],
    "entry": "Right-click a data source and choose New > Query Console or use the console shortcut.",
    "interaction": "Write and execute SQL in a data-source-bound console; open, duplicate, rename, group or delete consoles.",
    "result": "SELECT opens a Result tab while non-row statements appear in Output, using the console session.",
    "next": "Compare New and Jump to Console, Scratches and Consoles path, session, rename/duplicate and Result/Output tabs.",
    "bytes": 13987,
    "sha": "b68c45b79ec02a07a18b679eab92c8ce563c4df093870bd950df05c7b4efa802"
  },
  {
    "slug": "query-files",
    "group": "sql-execution",
    "ids": [
      "DG-053",
      "DG-084"
    ],
    "entry": "Choose File > New > Query File for a selected data source.",
    "interaction": "Store the file in the project, attach or change its source, edit SQL, then rename, move or delete it.",
    "result": "The query file remains a reusable project artifact and executes against its attached source.",
    "next": "Compare New Query File, Project/Database trees, source attachment, run output and file persistence.",
    "bytes": 9329,
    "sha": "9a8c98c86c25366afaa152d32c5e65a5f919685c79c4cbe3d11f11657c9ae72f"
  },
  {
    "slug": "run-a-query",
    "group": "sql-execution",
    "ids": [
      "DG-043",
      "DG-044",
      "DG-045",
      "DG-050"
    ],
    "entry": "In a query console or SQL file place the caret in a statement and invoke Run.",
    "interaction": "Run a statement, selection or script, supply parameter values, inspect execution settings and cancel a running statement.",
    "result": "Result/Output displays returned rows or messages for the chosen session.",
    "next": "Compare caret versus selection, parameter dialog, procedure run, cancel control, output and error handling.",
    "bytes": 23272,
    "sha": "256b1c813d1611f448e889bc39e0dc26148fe4e1d477d28d44307ca60ec559fe"
  },
  {
    "slug": "query-execution-plan",
    "group": "sql-execution",
    "ids": [
      "DG-055",
      "DG-056",
      "DG-057"
    ],
    "entry": "Use Explain Plan dropdown on the SQL editor toolbar or the statement context menu.",
    "interaction": "Choose planned or executed analysis where supported, inspect Query Plan tree/table, copy native plan, show diagram/raw plan or flame graph.",
    "result": "The plan tab shows optimizer operators, estimates and available runtime statistics.",
    "next": "Compare dropdown choices, Analyse support, Query Plan tabs, Copy Original, diagram and flame graph.",
    "bytes": 7052,
    "sha": "281910bbe0cd2c0bc67cf45d905bf30c1e273caec5dae54643e6be0e75050bdf"
  },
  {
    "slug": "viewing-query-results",
    "group": "sql-execution",
    "ids": [
      "DG-054",
      "DG-058",
      "DG-062"
    ],
    "entry": "Execute SQL and open its result in Services or an in-editor result tab.",
    "interaction": "Choose result placement, pin or rename result tabs, open multiple sets, view source SQL and edit supported values.",
    "result": "The selected result remains visible and can be explored or edited according to source query.",
    "next": "Compare Services/in-editor modes, tab creation/pin/title, result SQL, JOIN editability and submit.",
    "bytes": 14179,
    "sha": "2f4f2bddd1e49b84579e9fad4d46fbf611acecb73a64d728cc3461580cf58754"
  },
  {
    "slug": "tables-view-data",
    "group": "data-grid",
    "ids": [
      "DG-059",
      "DG-067",
      "DG-068",
      "DG-076"
    ],
    "entry": "Double-click a table or view in Database to open its data editor.",
    "interaction": "Switch table/transpose/record views, reload, pin/fit columns, inspect value editor, aggregate view, DML preview and heatmap.",
    "result": "The grid presents current rows in the selected view and display settings.",
    "next": "Compare mode buttons, column pin/fit, reload, value editor, aggregate, heatmap and DML preview.",
    "bytes": 25667,
    "sha": "cacbde5a62b47df2fcd65797916d65a9203af332665d3848f736b2ab7e7363c2"
  },
  {
    "slug": "tables-filter",
    "group": "data-grid",
    "ids": [
      "DG-061"
    ],
    "entry": "Open a table data editor and use its filter controls.",
    "interaction": "Apply local filtering, quick values, search-based filtering or SQL WHERE filtering.",
    "result": "Only matching rows remain visible, with local versus server filtering distinguished.",
    "next": "Compare local and server filter fields, quick popup, search result, clear action and row count.",
    "bytes": 5070,
    "sha": "f1442a64945852e2db104bf8e100d199d5f3c970f5cdc93026cb29afc640431d"
  },
  {
    "slug": "tables-sort",
    "group": "data-grid",
    "ids": [
      "DG-060"
    ],
    "entry": "Open table data and invoke a column sort or enter an ORDER BY expression.",
    "interaction": "Sort one or more columns, clear sort and set default primary-key ordering.",
    "result": "The visible rows reorder according to selected server-side sort criteria.",
    "next": "Compare header menu, multi-column priority, ORDER BY field, primary-key default and clear.",
    "bytes": 4576,
    "sha": "0b82b9c5a1026c2cd22452f3bd48ac254a946f6e61646fb9402bb8b773548257"
  },
  {
    "slug": "working-with-the-data-editor",
    "group": "data-grid",
    "ids": [
      "DG-062",
      "DG-078",
      "DG-079"
    ],
    "entry": "Double-click a table in Database or right-click a schema and choose New > Table.",
    "interaction": "Create, modify, copy or drop tables; set columns, keys and grants in designer and inspect generated SQL preview.",
    "result": "Accepted DDL changes the target table while its data editor displays records.",
    "next": "Compare table double-click, Create/Modify dialogs, SQL preview, read-only mode, Drop confirmation and refreshed tree.",
    "bytes": 11144,
    "sha": "ef2287aab44b6a1cb10ee4493bb78d60a2457c0b7478fb5e6345662e16bd8097"
  },
  {
    "slug": "compare-data",
    "group": "data-grid",
    "ids": [
      "DG-075"
    ],
    "entry": "Select two tables in Database and choose Tools > Compare Data, or use Compare Data in a table editor.",
    "interaction": "Choose the second table and inspect the data Diff Viewer, column insertion detection and tolerances.",
    "result": "The viewer marks row and cell differences between the two data sets.",
    "next": "Compare both entry points, mapping/keys, diff controls, tolerance and source navigation.",
    "bytes": 5574,
    "sha": "dcf4c7958f41c7a400ef9b8d96792ce0e2df26efe143b314770175c7fc4df7b6"
  },
  {
    "slug": "export-data",
    "group": "data-transfer",
    "ids": [
      "DG-069",
      "DG-070",
      "DG-074",
      "DG-085"
    ],
    "entry": "Select a database object or result and choose Export Data or SQL Generator.",
    "interaction": "Choose extractor/format and destination, copy results, generate DDL, or invoke mysqldump/pg_dump for full dumps.",
    "result": "The selected data or DDL is written to a file, clipboard or query console.",
    "next": "Compare export dialog, format preview, clipboard, SQL Generator settings, native tool path and output.",
    "bytes": 22399,
    "sha": "2229902c20bc4efaaf573fd601eb2bb99300e5fbf8dce6f9468c726325bcc238"
  },
  {
    "slug": "exporting-and-importing-data",
    "group": "data-transfer",
    "ids": [
      "DG-069",
      "DG-072",
      "DG-074"
    ],
    "entry": "Open the Export and import documentation flow from a database object or result.",
    "interaction": "Choose between object structure, row data and full dump paths, then use the corresponding export/import dialog.",
    "result": "The chosen format and destination determine the produced file or imported rows.",
    "next": "Compare Export/Import menu grouping, file-format choices, native dump entry and result.",
    "bytes": 1341,
    "sha": "c37342908f3f897653bdf252ed16bf46dc93401c7af147475c8b675fcdee4bb0"
  },
  {
    "slug": "data-extractors",
    "group": "data-transfer",
    "ids": [
      "DG-069",
      "DG-070",
      "DG-071"
    ],
    "entry": "Open data export settings and select or configure a data extractor.",
    "interaction": "Edit delimiter-separated format or add a custom script-based extractor and inspect its preview.",
    "result": "Exported rows use the selected CSV/TSV/JSON/SQL or custom format.",
    "next": "Compare extractor dropdown, CSV Formats dialog, custom script registration, preview and exported bytes.",
    "bytes": 12458,
    "sha": "5fe221496180668e1438bdb858ac6fa6e3f4cd7e6682ca34e83be7cc3f72cce9"
  },
  {
    "slug": "data-loaders",
    "group": "data-transfer",
    "ids": [
      "DG-072"
    ],
    "candidate": {
      "id": "DG-CAND-112-001",
      "title": "사용자 정의 파일 데이터 로더"
    },
    "entry": "Open a supported tabular file in data editor or Import Data from File(s).",
    "interaction": "Select a built-in loader or register a custom loader with extensions and row/column consume logic.",
    "result": "The loader presents file rows as a table and supplies them to the import mapping dialog.",
    "next": "Compare file open, loader choice, custom registration, table preview, import mapping and errors.",
    "bytes": 5168,
    "sha": "e90e94c0aaf4ec49b721fcce33462713df5c226e4257c014581dd1a89f75e55c"
  },
  {
    "slug": "data-persistence",
    "group": "spring-and-jpa",
    "ids": [
      "IDEA-060",
      "IDEA-061",
      "IDEA-062"
    ],
    "entry": "Open Persistence tooling for a project with JPA or another supported persistence technology.",
    "interaction": "Manage entities and persistence units, inspect schema migration guidance and technology-specific integration.",
    "result": "The persistence model becomes available for navigation and schema synchronization workflows.",
    "next": "Compare Persistence rail, entity tree, technology prerequisites and migration entry.",
    "bytes": 1729,
    "sha": "d843dadb97d1c96960d8ab4cfafe564c6bc7b50a9967d8324a45333ed3bd3e0e"
  },
  {
    "slug": "database-users-and-roles",
    "group": "database-schema",
    "ids": [
      "DG-080"
    ],
    "entry": "Right-click a data source in Database and choose New > User or Role.",
    "interaction": "Set user/role properties and grants in Create or Modify dialog, inspecting generated SQL preview.",
    "result": "The server creates the user/role or changes its privileges after confirmation.",
    "next": "Compare New/Modify dialogs, grant dropdown, SQL preview, apply and refreshed permissions tree.",
    "bytes": 4325,
    "sha": "df6892b3f6f5c5c7e598429a99960885df2b0015d807d2083c7ac62700ee56fa"
  },
  {
    "slug": "database-versioning",
    "group": "spring-and-jpa",
    "ids": [
      "IDEA-061",
      "DG-083"
    ],
    "entry": "Right-click a database source and choose Create Liquibase Changelog or Create Flyway Versioned Migration when dependencies/plugins are present.",
    "interaction": "Choose desired source model/database and old target database/snapshot; inspect and merge differential SQL preview.",
    "result": "A migration script represents the selected model-to-target schema difference.",
    "next": "Compare plugin/dependency condition, source/target chooser, snapshot creation, preview merge and saved migration.",
    "bytes": 26871,
    "sha": "802186c700cc33e2acec9e4eb52019528aa3d6930405f2e8acf9360e20c66ae0"
  },
  {
    "slug": "creating-diagrams",
    "group": "database-schema",
    "ids": [
      "DG-086",
      "DG-087"
    ],
    "entry": "Select a schema or table in Database and choose Diagrams > Show Diagram.",
    "interaction": "Add tables, pan/zoom, color nodes, find elements, enable comments and export or copy the diagram.",
    "result": "An ERD presents objects and relationships and can be saved for review.",
    "next": "Compare Diagrams menu, add-table dialog, graph actions, source jump, layout and export output.",
    "bytes": 41897,
    "sha": "12d503d951751b485cd5e9ed2ef1dceb6e44a93a909f92931a8fdccb1ec21202"
  },
  {
    "slug": "schema-comparison-and-migration",
    "group": "database-schema",
    "ids": [
      "DG-082",
      "DG-083"
    ],
    "entry": "Select two database objects of the same type and choose Compare Structure With or Ctrl+D.",
    "interaction": "Inspect Origin/Target changes, object-property and DDL diff, choose migrations and edit Script Preview.",
    "result": "The Migration dialog builds a script to bring Target toward Origin when reviewed and executed.",
    "next": "Compare two-object selection, colors, diff tabs, change checkboxes, preview edit and apply outcome.",
    "bytes": 12974,
    "sha": "fe167c4ee338c8b4e2460a8e4e6264ec83c797cea8a0de192ec24b75140c88f4"
  },
  {
    "slug": "indexes",
    "group": "database-schema",
    "ids": [
      "DG-079"
    ],
    "entry": "Right-click a table in Database and choose New > Index.",
    "interaction": "Set indexed columns, uniqueness and generated name in the Create dialog, then inspect SQL preview.",
    "result": "The index is created in the selected table after confirmation.",
    "next": "Compare New Index, column picker, naming template, SQL preview and refreshed table tree.",
    "bytes": 5180,
    "sha": "9f959afc80606c384f66be8e72c696fc9e2647dae5513bd94291ae8546f1d3d5"
  },
  {
    "slug": "connect-to-a-database-with-ssh",
    "group": "database-connection",
    "ids": [
      "DG-010"
    ],
    "entry": "Create a MySQL or PostgreSQL data source and open its SSH/SSL tab.",
    "interaction": "Enable SSH tunnel, add an SSH configuration, enter DB connection details and Test Connection.",
    "result": "The source connects through the configured tunnel when both SSH and DB authentication succeed.",
    "next": "Compare SSH configuration dialog, auth methods, General tab, tunnel state, test and failure messages.",
    "bytes": 6990,
    "sha": "65d6c279221a5f84301e7fd3087f076674786960d96b10db4d9046bcf510219d"
  },
  {
    "slug": "cannot-connect-to-a-database-because-of-sslhandshakeexception",
    "group": "database-connection",
    "ids": [
      "DG-008",
      "DG-009"
    ],
    "entry": "Test a MySQL or SQL Server source that reports SSLHandshakeException.",
    "interaction": "Inspect the connection notification and advanced VM/security options offered for the detected protocol issue, then retest.",
    "result": "The test reports whether the selected driver/protocol settings connect successfully.",
    "next": "Compare error notification choices, Advanced field changes, protocol warning and repeated test on a disposable source.",
    "bytes": 4760,
    "sha": "3f8e52b6b0efcb43ff6cca94c785491433e64a8a5b6da808865a569540b5da72"
  },
  {
    "slug": "cannot-find-a-database-object-in-the-database-tree-view",
    "group": "database-connection",
    "ids": [
      "DG-017",
      "DG-019",
      "DG-020"
    ],
    "entry": "Open Database when an expected object is absent from the tree.",
    "interaction": "Refresh state, check selected schemas, introspection level and tree filter, then force refresh or clear/synchronize cache.",
    "result": "An accessible object appears after its schema and metadata are included, or diagnostics identify the remaining gap.",
    "next": "Compare refresh, Schemas picker, introspection setting, filter indicator, force refresh and cache sync.",
    "bytes": 11028,
    "sha": "c7906bf884f829d8c743fa6c7aa6251e21a02e9ad5277c1aa34bb57e38458895"
  },
  {
    "slug": "configure-the-sql-code-style",
    "group": "sql-editor",
    "ids": [
      "DG-040"
    ],
    "entry": "Open Settings > Editor > Code Style > SQL for a dialect or data source.",
    "interaction": "Change style rules, create/import a dialect scheme, set per-source formatting or disable SQL formatting.",
    "result": "Formatting follows the selected dialect/source scheme and case preferences.",
    "next": "Compare dialect tree, import/clone, data-source override, SQL format preview and disabled state.",
    "bytes": 7407,
    "sha": "30064f2f5150a52f453997b86a8214b3e3f2b1e5d221bc808023dceba2450e14"
  },
  {
    "slug": "bigquery",
    "group": "database-connection",
    "ids": [
      "DG-003",
      "DG-012"
    ],
    "entry": "Choose Database > New > Data Source > Google BigQuery.",
    "interaction": "Download its driver if prompted, enter project and authentication details, Test Connection and select visible datasets.",
    "result": "The BigQuery source appears in Database with accessible datasets after successful authentication.",
    "next": "Compare BigQuery form, auth choices, driver state, test feedback, dataset selection and tree.",
    "bytes": 19894,
    "sha": "fdba91b3306eeab8dd6534093f39358e7fc5cf9f89b4df75d4d54133b2194f64"
  },
  {
    "slug": "full-text-search-for-databases",
    "group": "data-grid",
    "ids": [
      "DG-061"
    ],
    "entry": "Select one or more databases, schemas or tables in Database and choose Tools > Full-Text Search or Ctrl+Alt+Shift+F.",
    "interaction": "Enter a search term and options in the dialog, then inspect hits in Find.",
    "result": "Matching row values appear with links back to their database objects.",
    "next": "Compare selection scope, search dialog options, Find tree, double-click target and no-result feedback.",
    "bytes": 4495,
    "sha": "0a14cdb942d80b7911ea951d74ffa3251e7eea34c1f7cae9ab65c9d8f5af15d2"
  },
  {
    "slug": "generate-test-data",
    "group": "sql-editor",
    "ids": [
      "DG-041"
    ],
    "candidate": {
      "id": "DG-CAND-112-002",
      "title": "SQL 편집기의 사용자 정의 테스트 데이터 생성기"
    },
    "entry": "Place the caret in an editor and invoke Generate.",
    "interaction": "Choose built-in literal type or configure custom dictionary, regex and bulk generators with preview.",
    "result": "Generated test values or multiple entries are inserted at the caret.",
    "next": "Compare Generate popup, custom generator dialog, preview, bulk count and inserted text.",
    "bytes": 5516,
    "sha": "2dc859d56099fd2431dcd89cc6955348996828f60157381334816aa676898aaa"
  },
  {
    "slug": "how-to-connect-to-mysql-with-named-pipes",
    "group": "database-connection",
    "ids": [
      "DG-011"
    ],
    "entry": "On Windows, enable MySQL named pipes and create a MySQL data source.",
    "interaction": "Set the pipe connection properties in the driver/source dialog and test the local connection.",
    "result": "The source connects through the named pipe when server and driver settings match.",
    "next": "Compare prerequisite detection, JDBC/socket settings, Test Connection and pipe-specific failure.",
    "bytes": 6805,
    "sha": "540610a488f31c567a9229b8c0341c4490bb597f0dfe0a4f99df27713587894e"
  },
  {
    "slug": "how-to-connect-to-mysql-with-unix-sockets",
    "group": "database-connection",
    "ids": [
      "DG-011",
      "DG-004"
    ],
    "entry": "On a Unix-like host, locate a MySQL socket and create a MySQL data source.",
    "interaction": "Verify socket access, add required third-party driver libraries and configure the socket path.",
    "result": "The source connects through the local Unix socket when permissions and driver options are valid.",
    "next": "Compare socket path, custom JAR registration, URL/Advanced settings, test and permission failure.",
    "bytes": 9102,
    "sha": "1a3f660e16bb4cc0a4fd90c2646133960e13fa9e399f2f997ae01fd0740fd1ca"
  },
  {
    "slug": "microsoft-sql-server",
    "group": "database-connection",
    "ids": [
      "DG-003",
      "DG-004"
    ],
    "entry": "Choose Database > New > Data Source > Microsoft SQL Server.",
    "interaction": "Enable TCP/IP as needed, download driver, enter host/instance/authentication, Test Connection and select schemas.",
    "result": "The SQL Server source connects and exposes selected objects.",
    "next": "Compare TCP prerequisite, source form, auth modes, driver download, Test Connection and tree.",
    "bytes": 17526,
    "sha": "9dfe1f42dbce766e89af2d7c6cebaec5b946400498514e1c887a0dbec7d962ac"
  },
  {
    "slug": "sqlite",
    "group": "database-connection",
    "ids": [
      "DG-003",
      "DG-004"
    ],
    "entry": "Choose Database > New > Data Source > SQLite.",
    "interaction": "Select a database file or create one, download driver if needed, then test and save the source.",
    "result": "SQLite objects from the selected file appear in Database.",
    "next": "Compare file picker, create-new path, driver state, test feedback and opened table.",
    "bytes": 14179,
    "sha": "e5e98c3fb22396ff1a6ee2b32b94dec5c02cda499df584ce1196d7f3e832e187"
  },
  {
    "slug": "azure-sql-database",
    "group": "database-connection",
    "ids": [
      "DG-003",
      "DG-012"
    ],
    "entry": "Choose Database > New > Data Source > Azure SQL Database.",
    "interaction": "Enter server/database and supported authentication settings, download driver, Test Connection and choose schemas.",
    "result": "The Azure SQL source connects and exposes permitted objects.",
    "next": "Compare cloud auth selectors, General/SSH/SSL fields, driver state, test and tree.",
    "bytes": 16721,
    "sha": "d2f546758419449e3695a20ba585b80a13666e6fc742caf8d60de7fe86d32605"
  },
  {
    "slug": "hsqldb",
    "group": "database-connection",
    "ids": [
      "DG-003",
      "DG-004"
    ],
    "entry": "Choose Database > New > Data Source > HSQLDB.",
    "interaction": "Select its connection type, enter file/server details, download driver and test the source.",
    "result": "The HSQLDB source exposes the selected database after connection.",
    "next": "Compare connection-type options, path/host fields, driver version, test and object tree.",
    "bytes": 20526,
    "sha": "6768a3d709a0455267c37735b24fb447e6950ef1e56f3c33a1f3a323f06c48fb"
  },
  {
    "slug": "views",
    "group": "database-schema",
    "ids": [
      "DG-078",
      "DG-081"
    ],
    "entry": "Right-click a schema in Database and choose New > View, or open an existing view source.",
    "interaction": "Write or modify the SELECT definition and inspect generated SQL before applying.",
    "result": "The view appears or its stored source updates after confirmation.",
    "next": "Compare New/Modify dialogs, SQL editor, preview, submit and refreshed view tree.",
    "bytes": 4328,
    "sha": "66dbc28510f07ceca2cb49a18ddf0edfd281d58fa8d1f51b430865efdf36d670"
  },
  {
    "slug": "virtual-views",
    "group": "database-schema",
    "ids": [
      "DG-026"
    ],
    "entry": "Right-click a schema in Database and choose New > Virtual View.",
    "interaction": "Enter a name and SQL query; save the external-data XML file if prompted.",
    "result": "The virtual view appears in the Database tree without creating a server-side view.",
    "next": "Compare New popup, Create fields, external-data save prompt, tree node and query behavior.",
    "bytes": 3210,
    "sha": "db7145964345ee4ad9e0ad8da70c4af77cc68ec939f63f25a48d4e905a2ec6b3"
  },
  {
    "slug": "customizing-views",
    "group": "java-debugging",
    "ids": [
      "IDEA-080",
      "IDEA-089"
    ],
    "candidate": {
      "id": "IDEA-CAND-112-003",
      "title": "디버거 스레드·변수 뷰와 사용자 렌더러 설정"
    },
    "entry": "During a debug session right-click Frames, Threads or Variables, or open Debugger > Data Views settings.",
    "interaction": "Choose thread grouping and frame labels, sort variables, toggle auto expressions/types or add a custom renderer.",
    "result": "Debug views present selected runtime details and object representations.",
    "next": "Compare context menus, settings dialog, grouped threads, inline/Variables values and renderer output.",
    "bytes": 18032,
    "sha": "06b3309179097b5004ed5a9f304e968fd235a84c29aefe7128cd62c43e82fead"
  },
  {
    "slug": "databases",
    "group": "database-schema",
    "ids": [
      "DG-017",
      "DG-019",
      "DG-078"
    ],
    "entry": "Expand a source in Database or right-click it and choose New > Database.",
    "interaction": "Create a database, show/hide or pattern-filter databases, force refresh and generate its diagram.",
    "result": "The tree and selected source expose the created or filtered database objects.",
    "next": "Compare New Database, visibility selector, regex filter, force refresh, diagram and tree persistence.",
    "bytes": 12046,
    "sha": "d77d45f75918f58e7af167a77f460dc1e5477121e0cb6516756cada707f4941c"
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
  'idea-official-body-review-addendum-111'
];
const priorUrls = new Set();
for (const file of previousFiles) {
  const previous = await readJson(file);
  for (const row of previous.entries ?? previous.topics ?? []) priorUrls.add(normalizedUrl(row.officialUrl));
}
if (priorUrls.size !== 505) throw new Error(`Expected 505 prior unique reviewed topics, found ${priorUrls.size}.`);
const bySlug = new Map(census.topics.map(topic => [topic.slug.replace(/\.html$/u, ''), topic]));
const validIds = new Set(requirements.rows.map(row => row.id));
if (rows.length !== 40 || new Set(rows.map(row => row.slug)).size !== rows.length) throw new Error('The batch must contain 40 unique topics.');
const candidateIds = rows.flatMap(row => row.candidate ? [row.candidate.id] : []);
if (new Set(candidateIds).size !== candidateIds.length || candidateIds.some(id => !/^(?:IDEA|DG)-CAND-112-\d{3}$/u.test(id))) {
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
  '# IntelliJ 공식 본문 검토 0.112', '',
  `2026-12-05. [공식 주제 원장](idea-official-topic-census-20261205.md)의 ${counts.officialTopics}개 중 기존 고유 본문 ${counts.previousUniqueBodyReviewed}개와 겹치지 않는 **${counts.newUniqueBodyReviewed}개**를 검토했다. [항목별 기록](idea-official-body-review-addendum-112.json)은 공식 Markdown 본문 크기·SHA-256, 연결 요구사항과 화면 입력 단계를 보관한다. 누적 고유 검토는 **${counts.currentUniqueBodyReviewed}/${counts.officialTopics}**, 아직 검토 기록이 없는 주제는 **${counts.topicsWithoutRecordedBodyReview}개**다. 기존 요구사항 밖의 후보는 **${counts.newRequirementCandidates}개**다.`, '',
  '| 공식 주제 | 연결 요구사항 | 다음에 대조할 입력 |', '| --- | --- | --- |',
  ...entries.map(entry => `| [${entry.officialTitle}](${entry.officialUrl}) | ${entry.relatedRequirementIds.join(', ')}${entry.newRequirementCandidate ? `; ${entry.newRequirementCandidate.id}` : ''} | ${entry.nextSameInputCheck} |`), '',
  '## 신규 요구사항 후보', '',
  ...document.newRequirementCandidates.map(candidate => `- ${candidate.id}: ${candidate.title} ([공식 문서](${candidate.sourceTopic}))`), '',
  '이 검토는 공식 문서의 동작과 조건만 기록한다. IntelliJ 원본 설치본이나 Rocketbrain 설치본의 버튼·키·마우스 입력을 새로 확인하지 않았고, 소스 구현도 재판정하지 않았다. 원본·설치본 동일 입력 수락은 이번 40개 모두 **0**이다.', '',
  'DB 세션·콘솔·결과 그리드, 내보내기·가져오기, 스키마 비교, DBMS 연결과 디버거 변수 뷰의 입력·결과를 별도 관찰 단계로 남겼다.', '',
  '`node scripts/build-idea-official-body-overlay-112.mjs --check`는 고유 주제·요구사항 ID·산출물 재생성을 검사한다. `--verify-live`를 더하면 현재 공식 Markdown 본문의 바이트 수와 SHA-256도 확인한다.', ''
].join('\n');
const jsonText = JSON.stringify(document, null, 2) + '\n';
const outputs = [
  [new URL('../docs/idea-official-body-review-addendum-112.json', import.meta.url), jsonText],
  [new URL('../docs/idea-official-body-review-overlay-112.md', import.meta.url), markdown]
];
for (const [file, expected] of outputs) {
  if (args.has('--write')) await writeFile(file, expected);
  else if ((await readFile(file, 'utf8')) !== expected) throw new Error(`Generated output differs: ${file.pathname}`);
}
console.log(JSON.stringify({ counts, verifiedLive: args.has('--verify-live'), checked: !args.has('--write') }));
