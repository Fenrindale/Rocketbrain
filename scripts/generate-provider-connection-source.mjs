import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const proposalFile = 'docs/datagrip-provider-specific-census-proposal-20261203.md';
const inventoryFile = 'docs/datagrip-functional-inventory-20261202.json';
const officialTopicFile = 'docs/datagrip-official-topic-census-20261202.json';
const outputFile = 'docs/datagrip-provider-connection-contracts-20261203.json';
const proposal = fs.readFileSync(path.join(root, proposalFile), 'utf8');
const inventory = JSON.parse(fs.readFileSync(path.join(root, inventoryFile), 'utf8'));
const officialTopics = JSON.parse(fs.readFileSync(path.join(root, officialTopicFile), 'utf8')).topics;
const officialTopicByUrl = new Map(officialTopics.map(topic => [topic.url, topic]));
const articleById = new Map([...proposal.matchAll(/^\| (\d{3}) \| ([^|]+) \| \[(?:전용|Basic)\]\((https:\/\/www\.jetbrains\.com\/help\/datagrip\/2026\.3\/[^)]+)\) \|$/gm)]
  .map((match) => [Number(match[1]), { provider: match[2].trim(), officialUrl: match[3] }]));
if (articleById.size !== 51 || inventory.vendorCoverage.length !== 51) {
  throw new Error('The proposal and provider inventory must identify exactly 51 providers.');
}

const p0 = new Set([18, 19, 20, 22, 23, 24, 27]);
const p1 = new Set([1, 2, 3, 5, 7, 11, 13, 15, 16, 21, 25, 26, 30, 34, 38, 50]);
const commonUrl = 'https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html';
const basicUrl = 'https://www.jetbrains.com/help/datagrip/2026.3/other-databases.html';
const article = (slug) => `https://www.jetbrains.com/help/datagrip/2026.3/${slug}.html`;
// Branch names below are only the provider-specific cases already named in the
// official-document proposal. An omitted branch is unknown, not unsupported.
const documentedVariants = {
  1: ['mongodb-compatible', 'retrywrites-disabled'],
  2: ['aws-profile', 'local-endpoint'],
  3: ['aws-authentication'],
  4: ['no-auth', 'keyspace'],
  5: ['embedded', 'server'],
  7: ['default', 'url-only', 'entra-password', 'entra-interactive', 'entra-integrated'],
  10: ['default-bucket'],
  11: ['file', 'in-memory', 'url-only'],
  13: ['service-account', 'browser-account', 'application-default-credentials', 'access-refresh-token'],
  15: ['remote', 'in-memory', 'embedded'],
  16: ['local', 'remote'],
  18: ['tcp', 'unix-socket', 'url-only'],
  19: ['default', 'url-only', 'domain-credentials', 'kerberos', 'windows-credentials'],
  20: ['default', 'url-only', 'local-instance', 'windows-credentials'],
  21: ['scram', 'aws-iam', 'x509', 'kerberos', 'ldap', 'oidc', 'srv', 'replica-set'],
  22: ['tcp', 'unix-socket', 'windows-named-pipe', 'url-only'],
  23: ['sid', 'service-name', 'tns', 'long', 'url-only'],
  24: ['default', 'url-only'],
  25: ['standalone', 'cluster-url'],
  26: ['default', 'url-only', 'user-password', 'authenticator', 'external-browser-sso', 'key-pair'],
  27: ['file', 'url-only', 'wsl-file', 'memory-url'],
};
const variantAdditionalUrls = {
  2: [article('clouds')],
  3: [article('clouds')],
  13: [article('connect-to-bigquery')],
  18: [article('configuring-ssh-and-ssl'), article('jdbc-drivers')],
  19: [article('db-tutorial-connecting-to-ms-sql-server'),
    article('configuring-ssh-and-ssl'), article('jdbc-drivers')],
  20: [article('db-tutorial-connecting-to-ms-sql-server'),
    article('configuring-ssh-and-ssl'), article('jdbc-drivers')],
  22: [article('how-to-connect-to-mysql-with-named-pipes'),
    article('how-to-connect-to-mysql-with-unix-sockets'),
    article('configuring-ssh-and-ssl'), article('jdbc-drivers')],
  23: [article('configuring-ssh-and-ssl'), article('jdbc-drivers')],
  24: [article('configuring-ssh-and-ssl'), article('jdbc-drivers')],
  26: [article('create-snowflake-data-source-with-key-pair-authentication'),
    article('configuring-ssh-and-ssl'), article('jdbc-drivers')],
  27: [article('configuring-ssh-and-ssl'), article('jdbc-drivers')],
  7: [article('configuring-ssh-and-ssl'), article('jdbc-drivers')],
  11: [article('jdbc-drivers')],
};

// These are documentation-backed branch requirements, not observations of every
// installed-original state or proof that Rocketbrain passes the seven gates.
const commonP0Details = {
  evidenceKind: 'official-2026.3-documentation',
  entryRoutes: ['File > New > Data Source > provider',
    'Database Explorer > New > Data Source > provider',
    'Data Sources and Drivers > Add > provider'],
  dialogTabs: ['General', 'Options', 'SSH/SSL', 'Schemas', 'Advanced'],
  driverPreparation: ['select default or another configured driver',
    'download missing driver files or add custom driver JAR files'],
  commonDialogBranchSeeds: {
    credentialStorage: ['Never', 'Until restart', 'For session', 'Forever'],
    credentialStorageSemantics: {
      Never: 'prompt on every database connection',
      'Until restart': 'retain for this DataGrip process only',
      'For session': 'retain until the database connection is deactivated',
      Forever: 'retain in DataGrip password storage across restarts',
    },
    credentialStorageSettingsAction: 'IDE Passwords Settings',
    passwordInput: ['blank password', 'Set Empty context action'],
    ssh: ['Use SSH tunnel', 'SSH configuration', 'local port'],
    ssl: ['Use SSL', 'CA file or truststore', 'client certificate and key',
      'Require', 'Verify CA', 'Full Verification'],
    advanced: ['driver properties', 'VM options', 'environment variables'],
    finish: ['Test Connection', 'Schemas selection', 'OK', 'Database Explorer data source'],
  },
  commonSources: [commonUrl, article('configuring-ssh-and-ssl'), article('jdbc-drivers')],
  scopeCaution: 'Common-dialog controls are documented globally; exact provider-conditional visibility, defaults and outcomes require installed observation.',
};
const p0ConnectionDetails = {
  18: {
    ...commonP0Details,
    supportedServerVersions: '5-12',
    defaultPort: 3306,
    connectionTypes: [
      { key: 'tcp', uiLabel: 'Default', fields: ['Host', 'Port', 'Database', 'URL'],
        urlBehavior: 'generated from separate fields and editable' },
      { key: 'unix-socket', uiLabel: 'Unix Socket', fields: ['Socket', 'URL'],
        urlBehavior: 'socket path entered directly or through file chooser' },
      { key: 'url-only', uiLabel: 'URL only', fields: ['User', 'Password', 'URL'],
        urlBehavior: 'URL used as entered' },
    ],
    authenticationByConnectionType: {
      tcp: ['User & Password', 'No auth'],
      'unix-socket': ['User & Password', 'No auth'],
      'url-only': ['User & Password', 'No auth'],
    },
    providerSpecificBranches: [
      'Server connection information and running MariaDB instance are prerequisites.',
      'Schemas tab selects databases beyond the initially introspected default.',
      'URL only may persist credentials in plain text in settings, data source information and logs.',
    ],
    unresolvedForInstalledComparison: ['exact conditional tab and field visibility',
      'whether a Database field is available in MariaDB Unix Socket mode',
      'driver download failure and alternate-driver outcomes',
      'Test/Apply/OK/Cancel/Escape and error-state retention',
      'credential policy and selected-schema persistence after restart'],
  },
  19: {
    ...commonP0Details,
    supportedServerVersions: '10-17',
    defaultPort: 1433,
    connectionTypes: [
      { key: 'default', uiLabel: 'Default',
        fields: ['Host', 'Port', 'Instance', 'Database', 'URL'],
        urlBehavior: 'generated from separate fields and editable' },
      { key: 'url-only', uiLabel: 'URL only', fields: ['User', 'Password', 'URL'],
        urlBehavior: 'URL used as entered' },
    ],
    authenticationByConnectionType: {
      default: ['User & Password', 'Kerberos', 'No auth', 'Domain credentials'],
      'url-only': ['User & Password', 'Kerberos', 'No auth', 'Domain credentials'],
    },
    driverFamilies: ['Microsoft SQL Server', 'Microsoft SQL Server (jTds)'],
    authenticationRecipes: [{ key: 'windows-credentials-jtds',
      connectionType: 'not-explicit-in-tutorial', os: 'Windows',
      driver: 'Microsoft SQL Server (jTds)',
      source: article('db-tutorial-connecting-to-ms-sql-server') }],
    providerSpecificBranches: [
      'TCP/IP and the chosen port must be enabled and reachable; SQL Server Browser permits instance-name routing when running.',
      'Windows credentials is documented by the Windows SSO tutorial with the jTds driver; the main provider article omits it from its four-item Authentication list.',
      'Domain credentials uses Domain, User and Password; Kerberos requires a ticket obtained or checked with kinit/klist.',
      'The default database and schema are introspected first; Schemas can select others.',
      'URL only may persist credentials in plain text in settings, data source information and logs.',
    ],
    branchSources: {
      'windows-credentials-jtds': article('db-tutorial-connecting-to-ms-sql-server'),
      'domain-credentials-jtds': article('db-tutorial-connecting-to-ms-sql-server'),
    },
    unresolvedForInstalledComparison: ['Windows credentials visibility with each driver and connection type',
      'instance discovery and SQL Server Browser or firewall error states',
      'driver download and jTds/native driver differences',
      'Test/Apply/OK/Cancel/Escape and error-state retention',
      'credential policy and selected-database/schema persistence after restart'],
  },
  20: {
    ...commonP0Details,
    supportedServerVersions: null,
    defaultPort: null,
    connectionTypes: [
      { key: 'default', uiLabel: 'Default', fields: ['Instance', 'Database', 'URL'],
        urlBehavior: 'generated from local instance and database fields and editable' },
      { key: 'url-only', uiLabel: 'URL only', fields: ['User', 'Password', 'URL'],
        urlBehavior: 'URL used as entered' },
    ],
    authenticationByConnectionType: {
      default: ['User & Password', 'Windows credentials', 'Kerberos', 'No auth',
        'Domain credentials'],
      'url-only': ['User & Password', 'Windows credentials', 'Kerberos', 'No auth',
        'Domain credentials'],
    },
    providerSpecificBranches: [
      'Choose a LocalDB Instance from the list and enter the Database; the provider article supplies a jTds local JDBC URL example.',
      'Windows credentials uses the current Windows user; Domain credentials uses Domain, User and Password; Kerberos requires a ticket.',
      'The default database and schema are introspected first; Schemas can select others.',
      'URL only may persist credentials in plain text in settings, data source information and logs.',
    ],
    urlExamples: ['jdbc:jtds:sqlserver://./<database_name>'],
    unresolvedForInstalledComparison: ['actual supported driver choices and local-instance enumeration',
      'LocalDB OS availability and domain/Kerberos branch enablement',
      'driver download and custom-driver failures',
      'Test/Apply/OK/Cancel/Escape and error-state retention',
      'credential policy and selected-database/schema persistence after restart'],
  },
  22: {
    ...commonP0Details,
    supportedServerVersions: '5.1-9.x',
    defaultPort: 3306,
    connectionTypes: [
      { key: 'tcp', uiLabel: 'Default', fields: ['Host', 'Port', 'Database', 'URL'],
        urlBehavior: 'generated from separate fields and editable' },
      { key: 'unix-socket', uiLabel: 'Unix Socket', fields: ['Socket', 'Database', 'URL'],
        urlBehavior: 'socket path entered in connection settings' },
      { key: 'url-only', uiLabel: 'URL only', fields: ['User', 'Password', 'URL'],
        urlBehavior: 'URL used as entered' },
    ],
    authenticationByConnectionType: {
      tcp: ['User & Password', 'No auth'],
      'unix-socket': ['User & Password', 'No auth'],
      'url-only': ['User & Password', 'No auth'],
    },
    providerSpecificBranches: [
      'Server connection information and running MySQL instance are prerequisites.',
      'Windows named pipe is a recipe through Default Host or Unix Socket, not a fourth Connection type; server named_pipe must be enabled and the client on the server machine.',
      'The documented Linux Unix-socket recipe uses a duplicated driver plus Junixsocket JARs and socketFactory/junixsocket.file advanced properties.',
      'Schemas tab selects databases beyond the initially introspected default.',
      'URL only may persist credentials in plain text in settings, data source information and logs.',
    ],
    branchSources: {
      'windows-named-pipe': article('how-to-connect-to-mysql-with-named-pipes'),
      'linux-unix-socket': article('how-to-connect-to-mysql-with-unix-sockets'),
    },
    unresolvedForInstalledComparison: ['exact conditional tab and field visibility',
      'OS-specific named-pipe and Unix-socket failure and success states',
      'driver download failure and alternate-driver outcomes',
      'Test/Apply/OK/Cancel/Escape and error-state retention',
      'credential policy and selected-schema persistence after restart'],
  },
  23: {
    ...commonP0Details,
    supportedServerVersions: '9-23',
    defaultPort: 1521,
    connectionTypes: [
      { key: 'sid', uiLabel: 'SID', fields: ['Host', 'Port', 'SID', 'URL'],
        urlBehavior: 'generated SID URL and editable' },
      { key: 'service-name', uiLabel: 'Service name',
        fields: ['Host', 'Port', 'Service', 'URL'],
        urlBehavior: 'generated service-name URL and editable' },
      { key: 'tns', uiLabel: 'TNS', fields: ['TNSADMIN', 'TNS name', 'URL'],
        urlBehavior: 'tnsnames.ora directory and selected name generate URL' },
      { key: 'long', uiLabel: 'Long', fields: ['Host', 'Port', 'Service', 'URL'],
        urlBehavior: 'paste extended JDBC URL with advanced parameters' },
      { key: 'url-only', uiLabel: 'URL only', fields: ['User', 'Password', 'URL'],
        urlBehavior: 'URL used as entered' },
    ],
    authenticationByConnectionType: {
      sid: ['User & Password', 'Kerberos', 'SYSDBA', 'SYSOPER', 'No auth'],
      'service-name': ['User & Password', 'Kerberos', 'SYSDBA', 'SYSOPER', 'No auth'],
      tns: ['User & Password', 'Kerberos', 'SYSDBA', 'SYSOPER', 'No auth'],
      long: ['User & Password', 'Kerberos', 'SYSDBA', 'SYSOPER', 'No auth'],
      'url-only': ['User & Password', 'Kerberos', 'SYSDBA', 'SYSOPER', 'No auth'],
    },
    driverFamilies: ['Oracle', 'Oracle for 9.X, 10.X, 11.1'],
    documentedTransportModesForNonUrlTypes: ['Thin', 'OCI', 'OCI8'],
    providerSpecificBranches: [
      'TNSADMIN selects the directory containing tnsnames.ora; TNS name chooses a service when more than one is present.',
      'Thin connects directly; OCI and OCI8 require native libraries.',
      'Kerberos requires a ticket; SYSDBA and SYSOPER are distinct Authentication dropdown options.',
      'The default schema is introspected first; Schemas can select others.',
      'URL only may persist credentials in plain text in settings, data source information and logs.',
    ],
    urlExamples: ['jdbc:oracle:thin:@<host>:<port>:<sid>',
      'jdbc:oracle:thin:@//<host>:<port>/<service>',
      'jdbc:oracle:thin:@<tns_name>'],
    unresolvedForInstalledComparison: ['OCI/OCI8 native library requirements and failure states',
      'TNSADMIN missing-file and TNS name selection outcomes',
      'driver family and transport-mode visibility per Connection type',
      'Test/Apply/OK/Cancel/Escape and error-state retention',
      'credential policy and selected-schema persistence after restart'],
  },
  24: {
    ...commonP0Details,
    supportedServerVersions: '9.1-19',
    defaultPort: 5432,
    connectionTypes: [
      { key: 'default', uiLabel: 'Default', fields: ['Host', 'Port', 'Database', 'URL'],
        urlBehavior: 'generated from separate fields and editable' },
      { key: 'url-only', uiLabel: 'URL only', fields: ['User', 'Password', 'URL'],
        urlBehavior: 'URL used as entered' },
    ],
    authenticationByConnectionType: {
      default: ['pgpass', 'User & Password', 'No auth'],
      'url-only': ['User & Password', 'No auth'],
    },
    providerSpecificBranches: [
      'Server connection information and running PostgreSQL instance are prerequisites.',
      'Kerberos is a separate ticket and Advanced/URL GSS configuration recipe, not a listed Authentication dropdown option.',
      'Schemas tab can select other databases and schemas; default database and schema are introspected initially.',
      'URL only may persist credentials in plain text in settings, data source information and logs.',
    ],
    advancedAuthenticationRecipe: {
      key: 'kerberos-gss',
      prerequisites: ['Kerberos ticket', 'Windows krb5.ini when applicable'],
      controls: ['Advanced VM options for JAAS configuration',
        'Advanced gsslib=sspi or URL parameter'],
      source: article('postgresql'),
    },
    unresolvedForInstalledComparison: ['pgpass file selection and failure states',
      'exact URL-only pgpass availability and conditional field visibility',
      'driver download failure and alternate-driver outcomes',
      'Test/Apply/OK/Cancel/Escape and error-state retention',
      'credential policy and multi-database/schema persistence after restart'],
  },
  27: {
    ...commonP0Details,
    supportedServerVersions: null,
    defaultPort: null,
    connectionTypes: [
      { key: 'default', uiLabel: 'Default', fields: ['File', 'URL'],
        urlBehavior: 'file path generates an editable JDBC URL' },
      { key: 'url-only', uiLabel: 'URL only', fields: ['URL'],
        urlBehavior: 'URL used as entered, including file and in-memory examples' },
    ],
    authenticationByConnectionType: { default: [], 'url-only': [] },
    authenticationEvidence: 'The SQLite provider article does not enumerate an Authentication dropdown or provider Password field; installed visibility remains unobserved.',
    providerSpecificBranches: [
      'The database file must be accessible; choose an existing file or create a new one from the default identifier.sqlite name.',
      'A database file can also be dragged into Database Explorer.',
      'WSL database files use a documented UNC File path and a JDBC URL with nolock=1.',
      'The URL-only article includes jdbc:sqlite::memory: as a separate input example.',
      'The default schema is introspected first; Schemas can select others.',
      'URL only is stored as entered in plain text and appears in settings, data source information and logs.',
    ],
    urlExamples: ['jdbc:sqlite:<database-file-path>', 'jdbc:sqlite::memory:'],
    unresolvedForInstalledComparison: ['whether Password/Save controls appear for either SQLite connection type',
      'new-file creation, overwrite and drag-to-Explorer outcomes',
      'WSL path and in-memory database lifecycle',
      'custom-driver and missing-driver outcomes',
      'Test/Apply/OK/Cancel/Escape and error-state retention',
      'file path and schema persistence after restart'],
  },
};
const p1ConnectionDetails = {
  7: {
    ...commonP0Details,
    supportedServerVersions: '10-17',
    defaultPort: 10000,
    connectionTypes: [
      { key: 'default', uiLabel: 'Default', fields: ['Host', 'Port', 'Database', 'URL'],
        urlBehavior: 'separate fields generate an editable JDBC URL' },
      { key: 'url-only', uiLabel: 'URL only', fields: ['User', 'Password', 'URL'],
        urlBehavior: 'URL used as entered and retained in plain text' },
    ],
    authenticationByConnectionType: {
      default: ['User & Password', 'Kerberos', 'Azure Active Directory password',
        'Azure Active Directory interactive', 'Azure Active Directory integrated', 'No auth'],
      'url-only': ['User & Password', 'Kerberos', 'Azure Active Directory password',
        'Azure Active Directory interactive', 'Azure Active Directory integrated', 'No auth'],
    },
    providerSpecificBranches: [
      'An Azure account with an existing SQL data source is a prerequisite; Azure PostgreSQL, MySQL and MariaDB use their own providers.',
      'The article calls the default Port 10000 but its JDBC example uses 1433; the installed default must be observed rather than inferred.',
      'Azure Active Directory interactive redirects to a browser for authorization and returns the result to the IDE.',
      'Azure Active Directory integrated requires a Windows native auth library or cross-platform Kerberos ticket and federated identity setup.',
      'Kerberos requires a ticket; Azure Active Directory password uses the User and Password fields.',
      'URL only retains the entered JDBC URL in plain text in settings, data source information and logs.',
    ],
    urlExamples: ['jdbc:sqlserver://<host>:<port>;database=<database>'],
    unresolvedForInstalledComparison: [
      'whether the actual Port default is 10000 or 1433 and how generated URL changes',
      'actual authentication menu, conditional fields, native library and browser return states',
      'driver acquisition, Test/Apply/OK/Cancel/Escape and failure-state retention',
      'credential policy and selected database/schema after restart',
    ],
  },
  11: {
    ...commonP0Details,
    commonSources: [commonUrl, article('jdbc-drivers')],
    commonDialogBranchSeeds: { ...commonP0Details.commonDialogBranchSeeds, ssh: [], ssl: [] },
    supportedServerVersions: null,
    defaultPort: null,
    connectionTypes: [
      { key: 'default', uiLabel: 'Default', fields: ['File', 'URL'],
        urlBehavior: 'file path generates an editable JDBC URL' },
      { key: 'in-memory', uiLabel: 'In-memory', fields: ['URL'],
        urlBehavior: 'the article gives jdbc:duckdb: as the in-memory URL' },
      { key: 'url-only', uiLabel: 'URL only', fields: ['URL'],
        urlBehavior: 'URL used as entered and retained in plain text' },
    ],
    authenticationByConnectionType: { default: [], 'in-memory': [], 'url-only': [] },
    authenticationEvidence: 'The DuckDB provider article does not enumerate an Authentication dropdown or provider Password field; installed visibility remains unknown.',
    providerSpecificBranches: [
      'Default can open an existing database file or create a new database file using the New action.',
      'A database file can also be dragged into Database Explorer.',
      'In-memory is a distinct Connection type and the article gives jdbc:duckdb: as its URL.',
      'The provider article does not enumerate Authentication choices; absence in the installed UI is not established.',
      'URL only retains the entered JDBC URL in plain text in settings, data source information and logs.',
    ],
    urlExamples: ['jdbc:duckdb:<database-file-path>', 'jdbc:duckdb:'],
    unresolvedForInstalledComparison: [
      'whether authentication and password controls appear in each mode',
      'file chooser, new-file creation, overwrite and drag-to-Explorer results',
      'in-memory database lifetime and URL-only field visibility',
      'driver acquisition, Test/Apply/OK/Cancel/Escape and failure-state retention',
      'file path and schema selection after restart',
    ],
  },
  26: {
    ...commonP0Details,
    supportedServerVersions: null,
    defaultPort: 443,
    connectionTypes: [
      { key: 'default', uiLabel: 'Default', fields: ['Host', 'Port', 'Database', 'Warehouse', 'URL'],
        urlBehavior: 'separate fields generate an editable JDBC URL' },
      { key: 'url-only', uiLabel: 'URL only', fields: ['User', 'Password', 'URL'],
        urlBehavior: 'URL used as entered and retained in plain text' },
    ],
    authenticationByConnectionType: {
      default: ['User & Password', 'Authenticator', 'No auth'],
      'url-only': ['User & Password', 'Authenticator', 'No auth'],
    },
    providerSpecificBranches: [
      'More Options conditionally adds Schema and Role fields to the default connection form.',
      'Authenticator accepts externalbrowser for browser-based SSO.',
      'The key-pair tutorial uses Authenticator snowflake_jwt, User, an empty Password and a .p8 Client key on SSH/SSL with Use SSL enabled.',
      'Encrypted private keys require Client key password; the tutorial also documents a Windows WSL private-key path.',
      'The key-pair tutorial supplies a separate JDBC URL including warehouse, database, schema, user and private_key_file.',
      'URL only retains the entered JDBC URL in plain text in settings, data source information and logs.',
    ],
    branchSources: {
      'key-pair': article('create-snowflake-data-source-with-key-pair-authentication'),
    },
    urlExamples: ['jdbc:snowflake://<account-host>:443?warehouse=<warehouse>&db=<database>'],
    unresolvedForInstalledComparison: [
      'actual More Options, Authenticator and role/schema conditional field visibility',
      'browser SSO, key-pair file, passphrase and WSL path error outcomes',
      'driver acquisition, Test/Apply/OK/Cancel/Escape and failure-state retention',
      'credential policy, warehouse, schema and role after restart',
    ],
  },
};
// These are direct observations of the untouched General page only. Opening a
// Connection type menu, editing a field, clicking Test/Apply/Cancel and saving
// a data source were not observed in these original-product captures.
const originalInitialGeneral = {
  18: {
    evidenceKind: 'craft-cli-original-initial-general-only',
    sourceFile: 'docs/datagrip-mysql-mariadb-default-dialog-cli-observation-20261203.md',
    name: '@localhost', driver: 'MariaDB Not downloaded', driverDownloadVisible: true,
    problemsIndicator: '1', connectionTypeDisplayed: 'default',
    host: 'localhost', port: '3306', user: '', database: '',
    authentication: 'User & Password', save: 'Forever',
    url: 'jdbc:mariadb://localhost:3306',
    actionsVisible: ['Test Connection', 'OK', 'Cancel', 'Apply'],
    unobservedResults: ['Connection type selection', 'Authentication selection',
      'Driver Download', 'field edit', 'Test Connection', 'OK', 'Cancel', 'Apply'],
  },
  22: {
    evidenceKind: 'craft-cli-original-initial-general-only',
    sourceFile: 'docs/datagrip-mysql-mariadb-default-dialog-cli-observation-20261203.md',
    name: '@localhost', driver: 'MySQL', driverDownloadVisible: false,
    problemsIndicator: null, connectionTypeDisplayed: 'default',
    host: 'localhost', port: '3306', user: '', database: '',
    authentication: 'User & Password', save: 'Forever',
    url: 'jdbc:mysql://localhost:3306',
    actionsVisible: ['Test Connection', 'OK', 'Cancel', 'Apply'],
    unobservedResults: ['Connection type selection', 'Authentication selection',
      'field edit', 'Test Connection', 'OK', 'Cancel', 'Apply'],
  },
  24: {
    evidenceKind: 'craft-cli-original-initial-general-only',
    sourceFile: 'docs/datagrip-postgresql-data-source-dialog-observation-20261203.md',
    name: 'postgres@localhost', driver: 'PostgreSQL',
    host: 'localhost', port: '5432', user: '', database: 'postgres',
    authentication: 'User & Password', save: null,
    url: 'jdbc:postgresql://localhost:5432/postgres',
    actionsVisible: ['Test Connection', 'OK', 'Cancel', 'Apply'],
    unobservedResults: ['Connection type menu', 'Authentication selection',
      'field edit', 'Test Connection', 'OK', 'Cancel', 'Apply'],
  },
};
function branchAcceptanceCases(number, details, referenceArticle, articleHash) {
  return details.connectionTypes.map(branch => {
    const authentication = details.authenticationByConnectionType[branch.key];
    if (!authentication || !branch.fields?.length || !branch.uiLabel || !branch.urlBehavior) {
      throw new Error(`P0 ${number}/${branch.key} has no documented field and authentication inventory.`);
    }
    return {
      id: `DG-PROV-CONNECT-${String(number).padStart(3, '0')}/mode/${branch.key}`,
      connectionTypeKey: branch.key,
      documentedConnectionTypeLabel: branch.uiLabel,
      documentedFieldNames: branch.fields,
      documentedAuthenticationChoices: authentication,
      authenticationEvidence: authentication.length ? 'listed-in-provider-article'
        : 'not-enumerated-in-provider-article',
      documentedUrlBehavior: branch.urlBehavior,
      sourceArticle: referenceArticle,
      sourceArticleHtmlSha256: articleHash,
      acceptanceChecks: [
        { check: 'mode-menu-and-general-fields', documented: {
          connectionTypeLabel: branch.uiLabel, fieldNames: branch.fields,
        }, installedOriginalResult: 'not-observed', installedRocketbrainResult: 'not-compared' },
        { check: 'authentication-menu-and-conditional-fields', documented: {
          choices: authentication, evidence: authentication.length ? 'listed' : 'not-enumerated',
        }, installedOriginalResult: 'not-observed', installedRocketbrainResult: 'not-compared' },
        { check: 'url-after-field-edit', documented: { behavior: branch.urlBehavior },
          installedOriginalResult: 'not-observed', installedRocketbrainResult: 'not-compared' },
        { check: 'test-apply-ok-cancel-escape', documented: null,
          installedOriginalResult: 'not-observed', installedRocketbrainResult: 'not-compared' },
        { check: 'error-success-restart', documented: null,
          installedOriginalResult: 'not-observed', installedRocketbrainResult: 'not-compared' },
      ],
    };
  });
}
if (JSON.stringify(Object.keys(p0ConnectionDetails).map(Number).sort((a, b) => a - b))
  !== JSON.stringify([...p0].sort((a, b) => a - b))) {
  throw new Error('Every P0 provider must have an official connection-branch inventory.');
}

function gatesFor(provider, basic) {
  return {
    entryPoint: {
      requirement: basic
        ? `Open ${provider} from Other or Drivers and record the exact File, Database Explorer and central-dialog entry route.`
        : `Open ${provider} from its provider entry and record the exact File, Database Explorer and central-dialog entry route.`,
      documentationState: basic ? 'generic-basic-entry-only' : 'provider-article-entry-only',
    },
    enabledConditions: {
      requirement: `Record ${provider}-specific driver, server, account, file, plugin, OS and permission prerequisites and the enabled or disabled controls for each tested state.`,
      documentationState: 'provider-specific-conditions-pending',
    },
    dialogOrPopup: {
      requirement: `Record which Driver, Connection type, Authentication, General, Options, SSH/SSL, Schemas and Advanced controls ${provider} actually offers or omits, plus default values, conditional fields and child dialogs.`,
      documentationState: 'full-provider-field-layout-pending',
    },
    inputAndCancel: {
      requirement: `Compare the ${provider} field or URL modes, credentials, driver acquisition and Test, Apply, OK, Cancel and Escape where offered, including edited drafts and interruption points.`,
      documentationState: 'provider-specific-input-outcomes-pending',
    },
    errorOutcome: {
      requirement: `Compare applicable ${provider} driver, URL, authentication, TLS/SSH, permission and unreachable-server errors, their displayed details and retained draft or saved state; mark absent conditions explicitly.`,
      documentationState: 'provider-specific-error-outcomes-pending',
    },
    successOutcome: {
      requirement: `Confirm ${provider} Test and saved connection results, Database Explorer node, selected scope or schema and default console where supported on a permitted disposable fixture.`,
      documentationState: 'provider-specific-live-success-pending',
    },
    restartOrPersistence: {
      requirement: `Reopen ${provider} after restart and compare project/global scope, selected driver and schema, credential policy, reconnection and discarded drafts.`,
      documentationState: 'provider-specific-persistence-pending',
    },
  };
}

const contracts = inventory.vendorCoverage.map((vendor, index) => {
  const number = index + 1;
  const proposed = articleById.get(number);
  if (proposed?.provider !== vendor.name) {
    throw new Error(`Provider ${number} differs between the proposal and official inventory.`);
  }
  const basic = vendor.supportTier === 'basic';
  if (!['basic', 'complete'].includes(vendor.supportTier)
    || basic !== (proposed.officialUrl === basicUrl)) {
    throw new Error(`Provider ${number} has an inconsistent support tier or article.`);
  }
  const secondary = variantAdditionalUrls[number] ?? [];
  const details = p0ConnectionDetails[number] ?? p1ConnectionDetails[number];
  const topic = officialTopicByUrl.get(proposed.officialUrl);
  if (details && (!topic?.officialHtmlCached || !/^[\da-f]{64}$/.test(topic.officialHtmlSha256))) {
    throw new Error(`Detailed provider ${number} lacks a cached official article hash.`);
  }
  return {
    id: `DG-PROV-CONNECT-${String(number).padStart(3, '0')}`,
    provider: vendor.name,
    supportTier: vendor.supportTier,
    priority: p0.has(number) ? 'P0' : p1.has(number) ? 'P1' : 'P2',
    referenceArticle: proposed.officialUrl,
    additionalOfficialUrls: secondary,
    documentedVariantKeys: documentedVariants[number] ?? [],
    documentationScope: basic ? 'basic-generic-entry-only'
      : documentedVariants[number]?.length ? 'provider-article-with-selected-branch-seeds'
        : 'provider-article-entry-only',
    unresolvedProviderDetails: details
      ? details.unresolvedForInstalledComparison
      : basic
      ? ['authentication-methods', 'jdbc-url-template', 'provider-default-fields',
        'driver-class-and-files', 'error-and-persistence-results']
      : ['complete-authentication-and-connection-branch-inventory',
        'all-default-field-values', 'driver-acquisition', 'error-and-persistence-results'],
    ...(details ? { officialDocumentedConnectionDetails: {
      ...details,
      referenceArticleHtmlSha256: topic.officialHtmlSha256,
      documentedBranchAcceptanceCases: branchAcceptanceCases(number, details,
        proposed.officialUrl, topic.officialHtmlSha256),
      ...(originalInitialGeneral[number]
        ? { originalInitialGeneralObservation: originalInitialGeneral[number] } : {}),
    } } : {}),
    gates: gatesFor(vendor.name, basic),
  };
});
export const providerConnectionSource = {
  schemaVersion: 1,
  asOf: '2026-12-03',
  purpose: 'Provider-specific connection acceptance to observe; not implementation or parity.',
  proposalFile,
  inventoryFile,
  commonDialogOfficialUrl: commonUrl,
  basicSupportOfficialUrl: basicUrl,
  contracts,
};
const content = `${JSON.stringify(providerConnectionSource, null, 2)}\n`;
const target = path.join(root, outputFile);
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === '--check') {
    if (!fs.existsSync(target) || fs.readFileSync(target, 'utf8') !== content) {
      throw new Error(`${outputFile} is stale; run node scripts/generate-provider-connection-source.mjs`);
    }
  } else if (!process.argv[2]) {
    fs.writeFileSync(target, content);
    console.log(`Wrote ${contracts.length} provider connection acceptance sources.`);
  } else {
    throw new Error('Usage: node scripts/generate-provider-connection-source.mjs [--check]');
  }
}
