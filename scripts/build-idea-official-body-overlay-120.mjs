import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const readJson = async name => JSON.parse(await readFile(new URL(`../docs/${name}.json`, import.meta.url), 'utf8'));
const canonicalUrl = slug => `https://www.jetbrains.com/help/idea/2026.3/${slug}.html`;
const normalizedUrl = url => url.replace(/\.html\.md$/u, '.html');
const rows = [
  {
    "slug": "amazon-redshift",
    "group": "db-driver",
    "ids": [
      "DG-003",
      "DG-006",
      "DG-017"
    ],
    "entry": "Enable Database Tools and SQL; choose Database toolbar New > Data Source > Amazon Redshift or File > New > Data Source.",
    "interaction": "Download driver if prompted, choose connection/authentication type, enter cluster details or JDBC URL, Test Connection and select Schemas.",
    "result": "Redshift source and selected databases/schemas appear in Database tree.",
    "next": "Compare selector, auth/URL branches, driver prompt, Test Connection and Schemas tab.",
    "bytes": 20603,
    "sha": "8458d1dffe3069dddf8e416016e75d78ab761d36e10574c49e24a276c833fa00"
  },
  {
    "slug": "apache-cassandra",
    "group": "db-driver",
    "ids": [
      "DG-003",
      "DG-005",
      "DG-017"
    ],
    "entry": "Enable Database Tools and SQL; choose New > Data Source > Apache Cassandra.",
    "interaction": "Enter host, port, keyspace and credentials or URL; choose driver and auth mode, Test Connection.",
    "result": "Cassandra source and selected keyspaces appear in Database tree.",
    "next": "Compare connection fields, driver/auth branches, test and keyspace selector.",
    "bytes": 15898,
    "sha": "dc12fb490faec6e8f7807d013eae83d896a7e859ce5c8374b573463f1d6e3bbe"
  },
  {
    "slug": "apache-derby",
    "group": "db-driver",
    "ids": [
      "DG-003",
      "DG-005",
      "DG-017"
    ],
    "entry": "Enable Database Tools and SQL; choose New > Data Source > Apache Derby.",
    "interaction": "Choose embedded database path or network connection, optional Create Database, driver and credentials, then Test Connection.",
    "result": "Derby database or selected schemas appear in Database tree.",
    "next": "Compare file picker, Create Database checkbox, network branch, test and tree.",
    "bytes": 20474,
    "sha": "08a3a60868a6fa7a8d5978888d459644c9ccde90f24ec269a982f736126339ea"
  },
  {
    "slug": "apache-hive",
    "group": "db-driver",
    "ids": [
      "DG-003",
      "DG-006",
      "DG-017"
    ],
    "entry": "Enable Database Tools and SQL; choose New > Data Source > Apache Hive.",
    "interaction": "Enter host, port, database and authentication or JDBC URL, download driver if needed and Test Connection.",
    "result": "Hive source and selected schemas appear in Database tree.",
    "next": "Compare Hive fields, auth/URL branches, driver prompt, test and Schemas tab.",
    "bytes": 14227,
    "sha": "17df676309bc52320bc9839be9d1fc384a6a67503100c99fcdd822f9e580e474"
  },
  {
    "slug": "clouds-aws",
    "group": "db-cloud-discovery",
    "ids": [
      "DG-003",
      "DG-012",
      "DG-017"
    ],
    "candidate": {
      "id": "DG-CAND-120-001",
      "title": "Cloud-provider database discovery and source creation wizard"
    },
    "entry": "In Database choose New > Data Source from Cloud Provider > AWS, installing the provider plugin when prompted.",
    "interaction": "Choose default credential chain, credentials-file profile or other auth, optional proxy, select a discovered database and Create data source; Test Connection.",
    "result": "An AWS database source is generated from the cloud account and selected schemas are available.",
    "next": "Compare plugin prompt, AWS auth/proxy fields, resource picker, Create data source and test.",
    "bytes": 6840,
    "sha": "1e40ca6905d85dfa571d838cf7251b18392a96ed210165fc25d1f633396b264e"
  },
  {
    "slug": "clouds-azure",
    "group": "db-cloud-discovery",
    "ids": [
      "DG-003",
      "DG-012",
      "DG-017"
    ],
    "entry": "In Database choose New > Data Source from Cloud Provider > Azure, installing provider plugin if needed.",
    "interaction": "Authenticate with Azure Account or supported CLI/browser option, select a discovered database, Create data source and Test Connection.",
    "result": "An Azure database source is generated and appears in Database tree.",
    "next": "Compare plugin prompt, auth popup, resource picker, generated source, test and schema selection.",
    "bytes": 4917,
    "sha": "222ca27e098b63bcab9880d4b0ec58d2c344c73d58cbea7aed115082dcf2b036"
  },
  {
    "slug": "clouds-google-cloud",
    "group": "db-cloud-discovery",
    "ids": [
      "DG-003",
      "DG-012",
      "DG-017"
    ],
    "entry": "In Database choose New > Data Source from Cloud Provider > Google Cloud, installing provider plugin if needed.",
    "interaction": "Sign in through browser or supported credentials, choose project and database, Create data source and Test Connection.",
    "result": "Google Cloud database source appears in Database tree.",
    "next": "Compare plugin install, browser handoff, Project ID, proxy, resource picker and test.",
    "bytes": 5016,
    "sha": "4992da6f79a91095787df72e01066bf471d357a8dabc8c98a16eb21eb2f63156"
  },
  {
    "slug": "clouds",
    "group": "db-cloud-discovery",
    "ids": [
      "DG-003",
      "DG-012"
    ],
    "entry": "In Database choose New > Data Source from Cloud Provider.",
    "interaction": "Install the cloud-provider plugin, connect account and choose an available database.",
    "result": "The IDE pre-fills a data source from cloud resource metadata.",
    "next": "Compare cloud provider menu, plugin prompt, account flow and generated connection fields.",
    "bytes": 2509,
    "sha": "fcff795cf190680afba25822ec4b470664fd2b248b45a8db7eb8346502a8d784"
  },
  {
    "slug": "cockroachdb",
    "group": "db-driver",
    "ids": [
      "DG-003",
      "DG-006",
      "DG-017"
    ],
    "entry": "Enable Database Tools and SQL; choose New > Data Source > CockroachDB.",
    "interaction": "Enter cluster host/port/database and credentials or URL, download driver if needed, Test Connection and select Schemas.",
    "result": "CockroachDB cluster and selected database objects appear in tree.",
    "next": "Compare connection modes, driver, test, schema picker and tree.",
    "bytes": 14122,
    "sha": "ab39da638378c9510885c8a4888505329806b4737a9ede6cc4a43d8248cf1ca4"
  },
  {
    "slug": "couchbase-query",
    "group": "db-driver",
    "ids": [
      "DG-003",
      "DG-006",
      "DG-017"
    ],
    "entry": "Enable Database Tools and SQL; choose New > Data Source > Couchbase Query Service.",
    "interaction": "Enter server, authentication and query-service connection details or URL, download driver, Test Connection.",
    "result": "Couchbase names and collections become available in Database tree.",
    "next": "Compare Couchbase-specific fields, driver, test, scope selector and tree.",
    "bytes": 15165,
    "sha": "b6644da7bbc9c302e894b173821c0bdeed5ac5a8556ade6a58c7771388949618"
  },
  {
    "slug": "ddl-mappings",
    "group": "db-schema-mapping",
    "ids": [
      "DG-082",
      "DG-083",
      "DG-084",
      "DG-085"
    ],
    "entry": "Open Data Sources and Drivers > DDL Mappings and choose live Data Source plus DDL Data Source.",
    "interaction": "Use Database context DDL Mapping > Update from live, Apply to live or Dump to DDL source.",
    "result": "Selected live schemas and DDL files are synchronized in the chosen direction.",
    "next": "Compare mapping dialog, three context actions, SQL preview/application and generated files.",
    "bytes": 5306,
    "sha": "d019c3a192aefa497cbaee2eaa7ab10a9fcbfcd0f6bd0415c28498e285103d39"
  },
  {
    "slug": "documentdb",
    "group": "db-driver",
    "ids": [
      "DG-003",
      "DG-006",
      "DG-017"
    ],
    "entry": "Enable Database Tools and SQL; choose New > Data Source > Amazon DocumentDB.",
    "interaction": "Enter endpoint/database/authentication or URL, download driver if needed, Test Connection and select databases.",
    "result": "DocumentDB source and selected databases appear in tree.",
    "next": "Compare URL/auth branches, driver, test and database selector.",
    "bytes": 17796,
    "sha": "3abc9ae185d3cac0f6c5ce4f26546eb4c8f096dab9a67fff1b5c83b21eb6fd04"
  },
  {
    "slug": "dynamodb",
    "group": "db-driver",
    "ids": [
      "DG-003",
      "DG-012",
      "DG-017"
    ],
    "entry": "Enable Database Tools and SQL; choose New > Data Source > Amazon DynamoDB.",
    "interaction": "Enter endpoint/region and available authentication or URL settings, download driver and Test Connection.",
    "result": "DynamoDB tables appear under the created source.",
    "next": "Compare AWS-specific connection/auth fields, driver prompt, test and table tree.",
    "bytes": 14974,
    "sha": "be475c5ba8df19859f56786dd138b5f1d738154ae4559184ba91f4f0077bd1bb"
  },
  {
    "slug": "exasol",
    "group": "db-driver",
    "ids": [
      "DG-003",
      "DG-006",
      "DG-017"
    ],
    "entry": "Enable Database Tools and SQL; choose New > Data Source > Exasol.",
    "interaction": "Enter host, port, database and credentials or URL, download driver if needed, Test Connection and select Schemas.",
    "result": "Exasol source and selected databases appear in tree.",
    "next": "Compare fields, auth mode, driver, test and schema selector.",
    "bytes": 12983,
    "sha": "a5cf7e5108aa03f68faab3a9b320c591076823b89a74c43d7552119f64617bbc"
  },
  {
    "slug": "glossary-database-tools-and-sql",
    "group": "db-concepts",
    "ids": [
      "DG-047",
      "DG-054",
      "DG-095"
    ],
    "entry": "The glossary has no direct command; it uses Database table double-click as an example of a session/client.",
    "interaction": "Review distinctions among data source, session, client, query console and query file before observing corresponding UI flows.",
    "result": "Terms define which panes and connection states require separate implementation.",
    "next": "Use linked functional pages for same-input tests; compare table double-click session and editor client.",
    "bytes": 12875,
    "sha": "26bf2914f443c1d4c7b946740f1e677e314b8dcc5f6639d15a504cc0dc127fec"
  },
  {
    "slug": "greenplum",
    "group": "db-driver",
    "ids": [
      "DG-003",
      "DG-006",
      "DG-017"
    ],
    "entry": "Enable Database Tools and SQL; choose New > Data Source > Greenplum.",
    "interaction": "Enter host, port, database and credentials or URL, download driver, Test Connection and select Schemas.",
    "result": "Greenplum source and selected schemas appear in tree.",
    "next": "Compare connection fields, auth/URL branches, test and tree.",
    "bytes": 17199,
    "sha": "744ab5db14665c663cb0555ddf6903ffc447de28421582cf4b43c00ab5ac4fbc"
  },
  {
    "slug": "h2",
    "group": "db-driver",
    "ids": [
      "DG-003",
      "DG-005",
      "DG-017"
    ],
    "entry": "Enable Database Tools and SQL; choose New > Data Source > H2.",
    "interaction": "Choose file path or server connection, enter credentials/URL, download driver if needed, Test Connection and select Schemas.",
    "result": "H2 database and selected schemas appear in tree.",
    "next": "Compare file picker versus network mode, URL, driver, test and schema tree.",
    "bytes": 16982,
    "sha": "b165c632831e3c1f68e399507b4cb5ebf49597b2a387740d2def6e7e7fd8624a"
  },
  {
    "slug": "how-to-fetch-more-fields-for-mongodb-introspection",
    "group": "db-metadata",
    "ids": [
      "DG-019",
      "DG-020"
    ],
    "entry": "Right-click MongoDB source in Database and choose Properties > Advanced.",
    "interaction": "Edit fetch_documents_for_metainfo value from default first-ten-document sample.",
    "result": "Subsequent collection introspection can discover fields from more documents.",
    "next": "Compare Advanced parameter table, value editing, refresh and newly discovered fields.",
    "bytes": 1519,
    "sha": "56fcebb516e51ecc6df07057e554d79a25797ed25842f78a7366d6b4dc47874e"
  },
  {
    "slug": "ibm-db2-luw",
    "group": "db-driver",
    "ids": [
      "DG-003",
      "DG-006",
      "DG-017"
    ],
    "entry": "Enable Database Tools and SQL; choose New > Data Source > IBM Db2 LUW.",
    "interaction": "Select connection type/authentication, enter database endpoint or URL, download driver, Test Connection and select Schemas.",
    "result": "Db2 source and selected objects appear in Database tree.",
    "next": "Compare Db2-specific connection/auth branches, driver, test and schema selector.",
    "bytes": 19949,
    "sha": "ea430f6aca24e49a66ea924c403bb5dee6efcaf9551471641417d190429f3c41"
  },
  {
    "slug": "introspection-levels",
    "group": "db-metadata",
    "ids": [
      "DG-019",
      "DG-020"
    ],
    "entry": "Use Database object context > Introspection Level, or Data Sources and Drivers > Options > Introspection > Default level.",
    "interaction": "Choose level for source/schema, enable View Options > Introspection Level Icons and refresh individual objects when needed.",
    "result": "Metadata loading depth and visible level icons change; child schemas inherit parent level unless overridden.",
    "next": "Compare context levels, defaults/thresholds, View Options icon toggle, auto-sync and object refresh.",
    "bytes": 6884,
    "sha": "debfa60ebd6dec8c0d49ac1cf1a96b95c97ca446c8a264aeb4211a6436cd6274"
  },
  {
    "slug": "pre-introspected-objects-from-system-catalogs",
    "group": "db-metadata",
    "ids": [
      "DG-021",
      "DG-017",
      "DG-027"
    ],
    "entry": "Open source Properties > Options, then the N-of-M schema selection popup in Database.",
    "interaction": "Toggle Use pre-introspected objects for system catalogs; select system catalogs for live introspection or use the lightning icon on an individual catalog.",
    "result": "System metadata is available for completion with or without a visible/introspected system schema according to mode.",
    "next": "Compare Options checkbox, schema popup lightning icon, tree visibility and completion.",
    "bytes": 4372,
    "sha": "79e5cceef65795e191834f8bf2576c514697c9bd07ca91974067caeaab11fa78"
  },
  {
    "slug": "run-queries-and-files",
    "group": "db-documentation-index",
    "ids": [
      "DG-044",
      "DG-045",
      "DG-054",
      "DG-055"
    ],
    "entry": "This official index page has no direct IDE command; it links Run queries, Run SQL files, Query results and Database Output workflows.",
    "interaction": "Follow the linked workflow that matches console, SQL file, result or execution plan.",
    "result": "The index distinguishes those separate user-visible flows without specifying their controls.",
    "next": "Use the linked functional pages for same-input tests; no direct action is asserted by this index.",
    "bytes": 1280,
    "sha": "426fa99aac66fce87cf01b58359bbcb452eadd372f56779d449f7747de2d4518"
  },
  {
    "slug": "sybase-ase",
    "group": "db-driver",
    "ids": [
      "DG-003",
      "DG-005",
      "DG-017"
    ],
    "entry": "Enable Database Tools and SQL; choose New > Data Source > Sybase ASE.",
    "interaction": "Choose driver/connection/authentication type, enter host/database or JDBC URL, Test Connection and select schemas.",
    "result": "Sybase ASE source and selected objects appear in Database tree.",
    "next": "Compare Sybase driver options, authentication/URL branches, test and schema tree.",
    "bytes": 19175,
    "sha": "450d3496d1846ecc14fff1119d962b8163102d6d19aa963643cbe0db3fd5c571"
  },
  {
    "slug": "troubleshooting-materials",
    "group": "db-diagnostics",
    "ids": [
      "DG-004",
      "DG-052"
    ],
    "entry": "Choose Help > Show Log in file browser or Help > Diagnostic Tools > Debug Log Settings.",
    "interaction": "Locate idea.log, change SQL log location and set diagnostic logging categories as directed by troubleshooting material.",
    "result": "IDE and SQL diagnostic logs can be inspected for connection/query problems.",
    "next": "Compare Help menu actions, SQL log setting, log files and debug-category persistence.",
    "bytes": 1957,
    "sha": "5e0d35ba964c27736be6cd39f85d7c73f4ef5fa8f953217ba95a548ebe32844d"
  },
  {
    "slug": "vertica",
    "group": "db-driver",
    "ids": [
      "DG-003",
      "DG-006",
      "DG-017"
    ],
    "entry": "Enable Database Tools and SQL; choose New > Data Source > Vertica.",
    "interaction": "Enter host, port, database, credentials or JDBC URL, download driver if needed, Test Connection and select Schemas.",
    "result": "Vertica source and selected database objects appear in tree.",
    "next": "Compare connection fields, auth/URL branches, driver, test and schema selection.",
    "bytes": 13697,
    "sha": "a813de5b553b33bd17b7ec12055552c567b67550d3a4c20c7007086f2977fa2b"
  },
  {
    "slug": "virtual-foreign-keys",
    "group": "db-virtual-schema",
    "ids": [
      "DG-025",
      "DG-028",
      "DG-066"
    ],
    "entry": "In Database right-click table > New > Virtual Foreign Key, or use Show Context Actions on a query ON relation > Store table relation.",
    "interaction": "Map target table/source/target columns, save external-data XML if prompted; configure regex rules in Settings > Database > Other and Check them in Rule debugger.",
    "result": "A virtual relation supports navigation/JOIN completion without changing server schema.",
    "next": "Compare table action and ON intention, Modify dialog, XML save prompt, rule debugger and completion.",
    "bytes": 10141,
    "sha": "15d15a116e43befa6c8338e11c74c27558a5c536dfa021f3b8d33db82e394444"
  },
  {
    "slug": "configuring-synchronization-with-a-remote-host",
    "group": "remote-deployment",
    "ids": [
      "IDEA-111"
    ],
    "entry": "Enable FTP/SFTP/WebDAV Connectivity and open Settings > Build, Execution, Deployment > Deployment.",
    "interaction": "Create server access configuration and mappings; choose a default server configuration for project synchronization.",
    "result": "Project upload/download actions target the selected server by default.",
    "next": "Compare server list, mapping tabs, default selector and Remote Host/upload behavior.",
    "bytes": 6627,
    "sha": "6bc551209bf5b48ccd67e27c6978dbb3b56132e0074902e6ee64074f06125215"
  },
  {
    "slug": "create-ssh-configurations",
    "group": "ssh-settings",
    "ids": [
      "IDEA-096",
      "IDEA-111"
    ],
    "entry": "Open Settings > Tools > SSH Configurations and add a configuration.",
    "interaction": "Choose OpenSSH or SSHJ backend, project-only visibility, host/user and password/key/agent authentication; Test Connection.",
    "result": "A reusable or project-scoped SSH configuration becomes selectable for remote features.",
    "next": "Compare backend/auth fields, OpenSSH config parser setting, project scope, test feedback and host picker.",
    "bytes": 9724,
    "sha": "e2652922d55d185dd5039d0e4b61f7796ea53d34737b50c039e120015b078db0"
  },
  {
    "slug": "creating-a-remote-server-configuration",
    "group": "remote-deployment",
    "ids": [
      "IDEA-111"
    ],
    "entry": "Open Settings > Build, Execution, Deployment > Deployment > Add > FTP, SFTP, FTPS or WebDAV.",
    "interaction": "Name server, set visibility, credentials/SSH or rsync, root path and web URL, then map project folder to server folder/URL.",
    "result": "A remote server configuration appears in Remote Host and deployment actions.",
    "next": "Compare protocol popup, Connection/Mappings tabs, rsync/SSH branches, root URL and tree.",
    "bytes": 10778,
    "sha": "33186db3bcc71e46ed177eaa99017067714c282bf14c4eea69ad0f3ee9262378"
  },
  {
    "slug": "creating-in-place-server-configuration",
    "group": "remote-deployment",
    "ids": [
      "IDEA-111"
    ],
    "entry": "Open Settings > Build, Execution, Deployment > Deployment > Add > In place.",
    "interaction": "Name server, enter web server document-root URL and map project folder to URL path.",
    "result": "Project files already inside web root are associated with the configured URL.",
    "next": "Compare In place menu, Create New Server dialog, URL validation and mapping.",
    "bytes": 6099,
    "sha": "266f71d1102788588018c8aa8a9f96524a1e5e2f3a67433b176fff2d6b084738"
  },
  {
    "slug": "creating-local-server-configuration",
    "group": "remote-deployment",
    "ids": [
      "IDEA-111"
    ],
    "entry": "Open Settings > Build, Execution, Deployment > Deployment > Add > Local or mounted folder.",
    "interaction": "Name server, choose local root folder/web URL and map project folder to server folder/URL path.",
    "result": "Deployment copies project files to the local or mounted server folder.",
    "next": "Compare Add menu, Connection/Mappings tabs, folder chooser, URL preview and transfer.",
    "bytes": 7793,
    "sha": "7be5b9d49cfa7f5a346fcc04d66e4e876baa6659468a4d14eba91dba9912dc77"
  },
  {
    "slug": "customizing-upload",
    "group": "remote-deployment",
    "ids": [
      "IDEA-111"
    ],
    "entry": "Open Settings > Build, Execution, Deployment > Deployment > Options or select a server's Connection > Advanced.",
    "interaction": "Set overwrite/auto-upload behavior and protocol-specific FTP/FTPS options such as LIST/MLSD and SSL session reuse.",
    "result": "Subsequent transfers follow selected common and server-specific options.",
    "next": "Compare Options versus Advanced fields, protocol-specific visibility, transfer behavior and logs.",
    "bytes": 8158,
    "sha": "6e3cc71c8c40b0a3990fb1bc9439a8d8111f75859e616ac964feffb38a64428a"
  },
  {
    "slug": "docker-compose",
    "group": "docker-compose",
    "ids": [
      "IDEA-099",
      "IDEA-073"
    ],
    "entry": "Enable Docker plugin; create Docker Compose file from Project tree New, or open detected file and use gutter/context Run or Run > Edit Configurations > Docker Compose.",
    "interaction": "Adjust YAML detection setting, complete service fields, run multi-container configuration, scale or stop services in Services.",
    "result": "Compose services appear under Services with run output and control actions.",
    "next": "Compare file detection banner/settings, New File popup, gutter/configuration, Services scale/stop.",
    "bytes": 9966,
    "sha": "2722605ce944c5ab1d96f7b9d440928fa1f8ec3ada2f4a19a5cb227183296f34"
  },
  {
    "slug": "docker-containers",
    "group": "docker-containers",
    "ids": [
      "IDEA-099",
      "IDEA-101"
    ],
    "entry": "In Services choose an image > Create Container, or run a Dockerfile from its gutter.",
    "interaction": "Configure and Run container; use Services context Exec, Inspect, Show Processes or Attach Console.",
    "result": "Container starts and its logs, commands, process list and details appear in Services.",
    "next": "Compare Create popup/configuration, Dockerfile gutter, container tabs and context actions.",
    "bytes": 14378,
    "sha": "04d6807f829561f68504517ef7cac88a5f0edbb02c6b4cc2a16ef6835941941a"
  },
  {
    "slug": "docker-images",
    "group": "docker-images",
    "ids": [
      "IDEA-099"
    ],
    "entry": "In Services add Docker Registry or select Docker Images node.",
    "interaction": "Configure registry, pull image, build from Dockerfile, Push Image with tag, or Copy Docker Image to another daemon.",
    "result": "Images appear in Services and registry/daemon operations show progress.",
    "next": "Compare registry dialog, pull completion, gutter build, push/copy dialogs and image tree.",
    "bytes": 11867,
    "sha": "61734331a46679622eb74da71637cffdeb379f965cb49ca2811aa88ecddcf3e1"
  },
  {
    "slug": "docker-troubleshooting",
    "group": "docker-diagnostics",
    "ids": [
      "IDEA-099",
      "IDEA-114"
    ],
    "entry": "When Dockerfile or Compose recognition or daemon connection fails, inspect Docker settings and Editor > File Types.",
    "interaction": "Remove conflicting Text file-pattern association and retry detection or connection according to the documented error branch.",
    "result": "The file receives Docker language support or the remaining daemon error is exposed.",
    "next": "Compare error messages, File Types pattern table, Docker recognition and retry.",
    "bytes": 5076,
    "sha": "68238dbcb6335cfd5a6cc247cb411a7f76f92a63a629ef67cb6ca8be13f7f43e"
  },
  {
    "slug": "docker",
    "group": "docker-settings",
    "ids": [
      "IDEA-099"
    ],
    "entry": "Enable Docker plugin; open Settings > Build, Execution, Deployment > Docker and Add a daemon connection, or Services > Add Service > Docker Connection.",
    "interaction": "Select socket/TCP/remote daemon connection details, apply and open View > Tool Windows > Services.",
    "result": "Docker daemon node, images and containers appear in Services.",
    "next": "Compare two add paths, connection fields, validation and Services tree.",
    "bytes": 7561,
    "sha": "5f5836c923feb92a89bf0e1e0b6b7c2596890ffbb31bab9873d6c32251c91aa7"
  },
  {
    "slug": "server-groups",
    "group": "remote-deployment",
    "ids": [
      "IDEA-111"
    ],
    "entry": "Open Settings > Build, Execution, Deployment > Deployment > Add > Server group.",
    "interaction": "Name group, optionally restrict to current project, and add existing/new server configurations beneath it.",
    "result": "Grouped servers appear as a selectable deployment target.",
    "next": "Compare group dialog, project-only checkbox, nested server list and Upload target menu.",
    "bytes": 3820,
    "sha": "f5921b2692a2d82f7e46f308fc51800734890872731c29808954357b1204448d"
  },
  {
    "slug": "tutorial-deployment-in-product",
    "group": "remote-deployment",
    "ids": [
      "IDEA-111"
    ],
    "entry": "Configure Local or mounted folder under Settings > Deployment, then open Tools > Deployment > Browse Remote Host.",
    "interaction": "Set destination root/mapping, upload README from Project context Deployment > Upload to, compare remote/local and Download from Here.",
    "result": "File Transfer shows upload and the Remote Host file matches or downloads to local project.",
    "next": "Compare setup dialog, Project upload menu, File Transfer, compare pane and download.",
    "bytes": 10801,
    "sha": "65aead53179f747af4dacbe78d29b7bc6d380f08a3f876c3501b5e8cf20b7d76"
  },
  {
    "slug": "podman",
    "group": "container-runtime",
    "ids": [
      "IDEA-099"
    ],
    "entry": "Enable Docker plugin; run Podman service and open Settings > Build, Execution, Deployment > Docker > Add.",
    "interaction": "Connect via compatible Podman socket/API endpoint and inspect the resulting connection in Services.",
    "result": "Podman-managed images and containers appear through Docker-compatible Services UI.",
    "next": "Compare daemon connection fields, socket path, Podman error branch and Services tree.",
    "bytes": 4848,
    "sha": "0ab1250679bda7620e20c6fcf08026ad6e0089bbc3e8561ee31b84c27c10ef71"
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
  'idea-official-body-review-addendum-119'
];
const priorUrls = new Set();
for (const file of previousFiles) {
  const previous = await readJson(file);
  for (const row of previous.entries ?? previous.topics ?? []) priorUrls.add(normalizedUrl(row.officialUrl));
}
if (priorUrls.size !== 825) throw new Error(`Expected 825 prior unique reviewed topics, found ${priorUrls.size}.`);
const bySlug = new Map(census.topics.map(topic => [topic.slug.replace(/\.html$/u, ''), topic]));
const validIds = new Set(requirements.rows.map(row => row.id));
if (rows.length !== 40 || new Set(rows.map(row => row.slug)).size !== rows.length) throw new Error('The batch must contain 40 unique topics.');
const candidateIds = rows.flatMap(row => row.candidate ? [row.candidate.id] : []);
if (new Set(candidateIds).size !== candidateIds.length || candidateIds.some(id => !/^(?:IDEA|DG)-CAND-120-\d{3}$/u.test(id))) {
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
  '# IntelliJ 공식 본문 검토 0.120', '',
  `2026-12-05. [공식 주제 원장](idea-official-topic-census-20261205.md)의 ${counts.officialTopics}개 중 기존 고유 본문 ${counts.previousUniqueBodyReviewed}개와 겹치지 않는 **${counts.newUniqueBodyReviewed}개**를 검토했다. [항목별 기록](idea-official-body-review-addendum-120.json)은 공식 Markdown 본문 크기·SHA-256, 연결 요구사항과 화면 입력 단계를 보관한다. 누적 고유 검토는 **${counts.currentUniqueBodyReviewed}/${counts.officialTopics}**, 아직 검토 기록이 없는 주제는 **${counts.topicsWithoutRecordedBodyReview}개**다. 기존 요구사항 밖의 후보는 **${counts.newRequirementCandidates}개**다.`, '',
  '| 공식 주제 | 연결 요구사항 | 다음에 대조할 입력 |', '| --- | --- | --- |',
  ...entries.map(entry => `| [${entry.officialTitle}](${entry.officialUrl}) | ${entry.relatedRequirementIds.join(', ')}${entry.newRequirementCandidate ? `; ${entry.newRequirementCandidate.id}` : ''} | ${entry.nextSameInputCheck} |`), '',
  '## 신규 요구사항 후보', '',
  ...document.newRequirementCandidates.map(candidate => `- ${candidate.id}: ${candidate.title} ([공식 문서](${candidate.sourceTopic}))`), '',
  '이 검토는 공식 문서의 동작과 조건만 기록한다. IntelliJ 원본 설치본이나 Rocketbrain 설치본의 버튼·키·마우스 입력을 새로 확인하지 않았고, 소스 구현도 재판정하지 않았다. 원본·설치본 동일 입력 수락은 이번 40개 모두 **0**이다.', '',
  'DB 연결·클라우드 발견·메타데이터, 원격 배포·Docker 도구창의 진입점과 입력·결과 분기를 별도 관찰 단계로 남겼다.', '',
  '`node scripts/build-idea-official-body-overlay-120.mjs --check`는 고유 주제·요구사항 ID·산출물 재생성을 검사한다. `--verify-live`를 더하면 현재 공식 Markdown 본문의 바이트 수와 SHA-256도 확인한다.', ''
].join('\n');
const jsonText = JSON.stringify(document, null, 2) + '\n';
const outputs = [
  [new URL('../docs/idea-official-body-review-addendum-120.json', import.meta.url), jsonText],
  [new URL('../docs/idea-official-body-review-overlay-120.md', import.meta.url), markdown]
];
for (const [file, expected] of outputs) {
  if (args.has('--write')) await writeFile(file, expected);
  else if ((await readFile(file, 'utf8')) !== expected) throw new Error(`Generated output differs: ${file.pathname}`);
}
console.log(JSON.stringify({ counts, verifiedLive: args.has('--verify-live'), checked: !args.has('--write') }));
