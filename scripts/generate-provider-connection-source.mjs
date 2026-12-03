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
  1: ['default', 'url-only', 'mongodb-compatible', 'retrywrites-disabled'],
  2: ['default', 'url-only', 'aws-profile', 'local-endpoint'],
  3: ['default', 'iam-cluster-region', 'url-only', 'aws-authentication', 'saml-browser-plugin'],
  4: ['default', 'url-only', 'no-auth', 'keyspace', 'ssl-driver-options'],
  5: ['embedded-file', 'embedded-in-memory', 'embedded-url-only',
    'remote-default', 'remote-url-only'],
  6: ['default', 'url-only', 'schema'],
  7: ['default', 'url-only', 'entra-password', 'entra-interactive', 'entra-integrated'],
  8: ['default', 'url-only', 'database'],
  9: ['default', 'url-only', 'serverless-options'],
  10: ['default', 'url-only', 'default-bucket'],
  11: ['file', 'in-memory', 'url-only'],
  12: ['default', 'url-only'],
  13: ['default', 'url-only', 'service-account', 'browser-account', 'application-default-credentials', 'access-refresh-token'],
  14: ['default', 'url-only', 'kerberos-advanced'],
  15: ['remote', 'in-memory', 'embedded', 'url-only'],
  16: ['local-embedded', 'local-in-memory', 'local-url-only',
    'remote-default', 'remote-url-only', 'if-exists'],
  17: ['db2-type-4', 'db2-type-2', 'db2-url-only',
    'db2-legacy-type-4', 'db2-legacy-type-2', 'db2-legacy-url-only',
    'jtopen-default', 'jtopen-url-only'],
  18: ['tcp', 'unix-socket', 'url-only'],
  19: ['default', 'url-only', 'domain-credentials', 'kerberos', 'windows-credentials'],
  20: ['default', 'url-only', 'local-instance', 'windows-credentials'],
  21: ['default', 'atlas-srv', 'url-only', 'scram', 'aws-iam', 'x509',
    'kerberos', 'ldap', 'oidc', 'replica-set'],
  22: ['tcp', 'unix-socket', 'windows-named-pipe', 'url-only'],
  23: ['sid', 'service-name', 'tns', 'long', 'url-only'],
  24: ['default', 'url-only'],
  25: ['standalone', 'cluster', 'url-only', 'cluster-url'],
  26: ['default', 'url-only', 'user-password', 'authenticator', 'external-browser-sso', 'key-pair'],
  27: ['file', 'url-only', 'wsl-file', 'memory-url'],
  28: ['sybase-default', 'sybase-url-only', 'jtds-default',
    'jtds-url-only', 'jtds-domain-credentials', 'jtds-named-instance'],
  29: ['default', 'url-only'],
};
const variantAdditionalUrls = {
  1: [article('configuring-ssh-and-ssl'), article('jdbc-drivers')],
  2: [article('clouds'), article('configuring-ssh-and-ssl'), article('jdbc-drivers')],
  3: [article('clouds'), article('create-amazon-redshift-data-source-with-saml-authentication'),
    article('configuring-ssh-and-ssl'), article('jdbc-drivers')],
  4: [article('how-to-connect-to-cassandra-with-ssl'),
    article('configuring-ssh-and-ssl'), article('jdbc-drivers')],
  5: [article('configuring-ssh-and-ssl'), article('jdbc-drivers')],
  6: [article('configuring-ssh-and-ssl'), article('jdbc-drivers')],
  8: [article('configuring-ssh-and-ssl'), article('jdbc-drivers')],
  9: [article('configuring-ssh-and-ssl'), article('jdbc-drivers')],
  10: [article('configuring-ssh-and-ssl'), article('jdbc-drivers')],
  12: [article('configuring-ssh-and-ssl'), article('jdbc-drivers')],
  14: [article('configuring-ssh-and-ssl'), article('jdbc-drivers')],
  13: [article('connect-to-bigquery'), article('configuring-ssh-and-ssl'), article('jdbc-drivers')],
  15: [article('configuring-ssh-and-ssl'), article('jdbc-drivers')],
  16: [article('configuring-ssh-and-ssl'), article('jdbc-drivers')],
  17: [article('configuring-ssh-and-ssl'), article('jdbc-drivers')],
  18: [article('configuring-ssh-and-ssl'), article('jdbc-drivers')],
  19: [article('db-tutorial-connecting-to-ms-sql-server'),
    article('configuring-ssh-and-ssl'), article('jdbc-drivers')],
  20: [article('db-tutorial-connecting-to-ms-sql-server'),
    article('configuring-ssh-and-ssl'), article('jdbc-drivers')],
  21: [article('configuring-ssh-and-ssl'), article('jdbc-drivers')],
  22: [article('how-to-connect-to-mysql-with-named-pipes'),
    article('how-to-connect-to-mysql-with-unix-sockets'),
    article('configuring-ssh-and-ssl'), article('jdbc-drivers')],
  23: [article('configuring-ssh-and-ssl'), article('jdbc-drivers')],
  24: [article('configuring-ssh-and-ssl'), article('jdbc-drivers')],
  25: [article('configuring-ssh-and-ssl'), article('jdbc-drivers')],
  26: [article('create-snowflake-data-source-with-key-pair-authentication'),
    article('configuring-ssh-and-ssl'), article('jdbc-drivers')],
  27: [article('configuring-ssh-and-ssl'), article('jdbc-drivers')],
  28: [article('configuring-ssh-and-ssl'), article('jdbc-drivers')],
  29: [article('configuring-ssh-and-ssl'), article('jdbc-drivers')],
  30: [article('jdbc-drivers')],
  31: [article('jdbc-drivers')],
  32: [article('jdbc-drivers')],
  33: [article('jdbc-drivers')],
  34: [article('jdbc-drivers')],
  35: [article('jdbc-drivers')],
  36: [article('jdbc-drivers')],
  37: [article('jdbc-drivers')],
  38: [article('jdbc-drivers')],
  39: [article('jdbc-drivers')],
  40: [article('jdbc-drivers')],
  41: [article('jdbc-drivers')],
  42: [article('jdbc-drivers')],
  43: [article('jdbc-drivers')],
  44: [article('jdbc-drivers')],
  45: [article('jdbc-drivers')],
  46: [article('jdbc-drivers')],
  47: [article('jdbc-drivers')],
  48: [article('jdbc-drivers')],
  49: [article('jdbc-drivers')],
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
  1: {
    ...commonP0Details,
    documentationConfidence: {
      modesFieldsAndAuthentication: 'high: directly listed in the 2026.3 provider article',
      scramHashDescriptions: 'ambiguous: article reverses SHA-1 and SHA-256 in its SCRAM descriptions',
      serviceAuthenticationCompatibility: 'unknown: article lists MongoDB authentication choices without proving every one works with the DocumentDB service',
      installedUiAndResults: 'unknown: original and Rocketbrain have not been paired',
    },
    supportedServerVersions: null,
    defaultPort: 27017,
    connectionTypes: [
      { key: 'default', uiLabel: 'default', fields: ['Host', 'Port', 'Database', 'URL'],
        urlBehavior: 'separate fields generate an editable mongodb:// connection string' },
      { key: 'url-only', uiLabel: 'URL only', fields: ['User', 'Password', 'URL'],
        urlBehavior: 'entered connection string is used as is and retained in plain text' },
    ],
    authenticationByConnectionType: Object.fromEntries(
      ['default', 'url-only'].map(key =>
        [key, ['User & Password', 'SCRAM-SHA-1', 'SCRAM-SHA-256', 'AWS IAM',
          'x.509', 'GSSAPI (Kerberos)', 'Plain (LDAP)', 'No auth']])),
    conditionalFieldsByAuthentication: {
      'User & Password': ['User', 'Password'],
      'SCRAM-SHA-1': ['User', 'Password', 'Authentication database'],
      'SCRAM-SHA-256': ['User', 'Password', 'Authentication database'],
      'AWS IAM': ['AWS access key id', 'AWS secret access key', 'AWS session token'],
      'GSSAPI (Kerberos)': ['Principal', 'Service name', 'Service realm', 'Canonicalize host name'],
      'No auth': [],
    },
    conditionalFieldsEvidence: 'Only fields explicitly listed in the provider article are mapped. x.509 and Plain (LDAP) General-field visibility is not established.',
    providerSpecificBranches: [
      'The Amazon DocumentDB driver notes retryWrites=false because the service does not support retryable writes; actual generated URL and driver state remain to be observed.',
      'The article lists MongoDB authentication choices; service support for each method is not inferred from the menu list.',
      'SCRAM uses User, Password and Authentication database, with authSource as a URL alternative when it differs from the target database.',
      'AWS IAM names access key id, secret access key and session token; GSSAPI names Principal, Service name, Service realm and Canonicalize host name.',
      'More Options can enable Read preference and Replica set.',
      'The article reverses SHA-1/SHA-256 in its SCRAM explanations, so only the method labels are treated as direct evidence.',
      'URL only retains the entered connection string in plain text in settings, data source information and logs.',
    ],
    documentedOutcomeFlow: {
      test: 'Test Connection link checks the supplied details.',
      scope: 'Schemas can add databases beyond the default database.',
      save: 'OK creates a data source in Database Explorer.',
    },
    modeOutcomeQuestions: {
      default: {
        testCancel: 'After editing Host, Port, Database or authentication, what do Test, Apply, OK, Cancel and Escape retain?',
        errorSuccessRestart: 'How do unsupported retryable writes, invalid authSource, TLS and unavailable service appear, what database succeeds, and which settings survive restart?',
      },
      'url-only': {
        testCancel: 'After editing User, Password or URL, what do Test, Apply, OK, Cancel and Escape retain?',
        errorSuccessRestart: 'How do missing retryWrites=false, malformed URL and authentication failure appear, what database succeeds, and which URL settings survive restart?',
      },
    },
    urlExamples: ['mongodb://127.0.0.1:27017/myDatabase',
      'mongodb://localhost:27017/local?authSource=admin'],
    unresolvedForInstalledComparison: [
      'actual retryWrites default, URL generation, conditional authentication fields and More Options',
      'service compatibility and observed failures for listed authentication methods',
      'driver acquisition, Test/Apply/OK/Cancel/Escape and failure-state retention',
      'selected database, URL, driver and credential policy after restart',
    ],
  },
  2: {
    ...commonP0Details,
    documentationConfidence: {
      modesAndAuthentication: 'high: directly enumerated in the 2026.3 provider article',
      urlOnlyProfileVisibility: 'ambiguous: URL only says only URL, but its procedure also names Profile',
      installedUiAndResults: 'unknown: original and Rocketbrain have not been paired',
    },
    supportedServerVersions: null,
    defaultPort: null,
    connectionTypes: [
      { key: 'default', uiLabel: 'default', fields: ['Host', 'Port', 'Region', 'URL'],
        urlBehavior: 'separate fields generate an editable jdbc:dynamodb:// URL' },
      { key: 'url-only', uiLabel: 'URL only', fields: ['Profile', 'URL'],
        urlBehavior: 'entered JDBC URL is used as is and retained in plain text' },
    ],
    authenticationByConnectionType: {
      default: ['AWS Profile', 'No auth'],
      'url-only': ['AWS Profile', 'No auth'],
    },
    conditionalFieldsByAuthentication: {
      'AWS Profile': ['Profile'],
      'No auth': [],
    },
    providerSpecificBranches: [
      'Host is optional for a local instance; Port is optional, and the article states no default port.',
      'Region identifies the AWS Region; AWS Profile selects a named profile stored outside the data source.',
      'The article gives separate local endpoint, named profile and named profile with region-override JDBC URL examples.',
      'The URL only introduction says only URL, while the URL-only procedure also instructs Profile entry; actual visibility requires installed observation.',
      'URL only retains the entered JDBC URL in plain text in settings, data source information and logs.',
    ],
    documentedOutcomeFlow: {
      test: 'Test Connection link checks the supplied details.',
      scope: 'Schemas can add scopes beyond the default schema.',
      save: 'OK creates a data source in Database Explorer.',
    },
    modeOutcomeQuestions: {
      default: {
        testCancel: 'After editing local Host/Port, Region or AWS Profile, what do Test, Apply, OK, Cancel and Escape retain?',
        errorSuccessRestart: 'How do missing profile, invalid region, denied AWS permission and unreachable local endpoint appear; what source succeeds; which settings survive restart?',
      },
      'url-only': {
        testCancel: 'Is Profile actually visible with URL, and what do Test, Apply, OK, Cancel and Escape retain after editing either value?',
        errorSuccessRestart: 'How do malformed URL, missing profile and denied permission appear; what source succeeds; do URL and profile selection survive restart?',
      },
    },
    urlExamples: ['jdbc:dynamodb://localhost:8000', 'jdbc:dynamodb://',
      'jdbc:dynamodb://?region=eu-west-1'],
    unresolvedForInstalledComparison: [
      'actual URL-only Profile visibility, field defaults and generated URL transitions',
      'profile lookup, local endpoint, region and permission error or cancel outcomes',
      'driver acquisition, Test/Apply/OK/Cancel/Escape and failure-state retention',
      'saved scope, profile selection and credential policy after restart',
    ],
  },
  3: {
    ...commonP0Details,
    documentationConfidence: {
      modesFieldsAndAuthentication: 'high: directly listed in the 2026.3 provider article',
      samlPluginPath: 'high: separate official 2026.3 tutorial; not an Authentication menu choice',
      samlTutorialWording: 'ambiguous: tutorial mistakenly says Redis account in its Redshift Host step',
      urlOnlyUserPasswordVisibility: 'uncertain: global procedure names User and Password after the URL-only steps',
      installedUiAndResults: 'unknown: original and Rocketbrain have not been paired',
    },
    supportedServerVersions: null,
    defaultPort: 5439,
    connectionTypes: [
      { key: 'default', uiLabel: 'default', fields: ['Host', 'Port', 'Database', 'URL'],
        urlBehavior: 'separate fields generate an editable jdbc:redshift:// URL' },
      { key: 'iam-cluster-region', uiLabel: 'IAM cluster/region',
        fields: ['Database', 'Region', 'Cluster', 'URL'],
        urlBehavior: 'Database, Region and Cluster generate an editable jdbc:redshift:iam:// URL' },
      { key: 'url-only', uiLabel: 'URL only', fields: ['User', 'Password', 'URL'],
        urlBehavior: 'entered JDBC URL is used as is and retained in plain text' },
    ],
    authenticationByConnectionType: Object.fromEntries(
      ['default', 'iam-cluster-region', 'url-only'].map(key =>
        [key, ['pgpass', 'User & Password', 'AWS Profile', 'No auth']])),
    conditionalFieldsByAuthentication: {
      'User & Password': ['User', 'Password'],
      'AWS Profile': ['Profile'],
      'No auth': [],
    },
    conditionalFieldsEvidence: 'The provider article specifies a pgpass file in the user home directory, not a provider-specific path field.',
    providerSpecificBranches: [
      'An existing Amazon Redshift cluster is a prerequisite; a private cluster may be accessed through an EC2 SSH tunnel.',
      'IAM cluster/region uses Database, Region and Cluster rather than Host and Port, with a jdbc:redshift:iam:// URL.',
      'pgpass reads a password file, AWS Profile reads a named profile, and User & Password uses separate fields.',
      'The separate SAML tutorial adds BrowserSamlCredentialsProvider plugin_name, login_url and optional idp_response_timeout to the JDBC URL, then Test opens a browser login.',
      'The SAML tutorial is a URL/plugin workflow, not evidence of a SAML item in the Authentication menu; it also mistakenly says Redis account in a Redshift step.',
      'Schemas can include additional databases, schemas and shared databases; internal system schemas and template databases have documented controls.',
      'URL only retains the entered JDBC URL in plain text in settings, data source information and logs.',
    ],
    branchSources: { samlPlugin: article('create-amazon-redshift-data-source-with-saml-authentication') },
    documentedOutcomeFlow: {
      test: 'Test Connection link checks the supplied details; the SAML tutorial opens a browser login during Test.',
      scope: 'Schemas can add databases, schemas and shared databases.',
      save: 'OK creates a data source in Database Explorer.',
    },
    modeOutcomeQuestions: {
      default: {
        testCancel: 'After editing Host, Port, Database, pgpass/Profile or SAML URL properties, what do Test, Apply, OK, Cancel and Escape retain?',
        errorSuccessRestart: 'How do unreachable private cluster, SSH failure, missing pgpass and canceled SAML login appear, what source succeeds, and which settings survive restart?',
      },
      'iam-cluster-region': {
        testCancel: 'After editing Database, Region, Cluster or AWS Profile, what do Test, Apply, OK, Cancel and Escape retain?',
        errorSuccessRestart: 'How do wrong region or cluster, missing profile and denied IAM permission appear, what source succeeds, and which settings survive restart?',
      },
      'url-only': {
        testCancel: 'Are User and Password visible beside URL, and after editing them what do Test, Apply, OK, Cancel and Escape retain?',
        errorSuccessRestart: 'How do malformed URL and canceled or timed-out SAML browser login appear, what source succeeds, and which URL or credentials survive restart?',
      },
    },
    urlExamples: ['jdbc:redshift://server.redshift.amazonaws.com:5439/myDatabase',
      'jdbc:redshift:iam://example-cluster:eu-south-2/example-database'],
    unresolvedForInstalledComparison: [
      'actual IAM mode layout, URL-only credentials, pgpass and Profile fields',
      'SAML plugin, browser cancellation, private cluster SSH and IAM failure results',
      'driver acquisition, Test/Apply/OK/Cancel/Escape and failure-state retention',
      'selected databases, shared schemas, profile and credential policy after restart',
    ],
  },
  5: {
    ...commonP0Details,
    documentationConfidence: {
      driverAndModeBranches: 'high: both drivers and their connection types are listed in the 2026.3 provider article',
      embeddedModeLabel: 'ambiguous: procedure names Embedded while the DBMS-specific table says default',
      installedUiAndResults: 'unknown: original and Rocketbrain have not been paired',
    },
    supportedServerVersions: '10',
    defaultPort: 1527,
    connectionTypes: [
      { key: 'embedded-file', driverLabel: 'Apache Derby (Embedded)', uiLabel: 'Embedded',
        fields: ['Path', 'Create Database', 'URL'],
        urlBehavior: 'Path generates an editable jdbc:derby: file or folder URL' },
      { key: 'embedded-in-memory', driverLabel: 'Apache Derby (Embedded)', uiLabel: 'In-Memory',
        fields: ['Path', 'Create Database', 'URL'],
        urlBehavior: 'Path generates an editable jdbc:derby:memory: URL' },
      { key: 'embedded-url-only', driverLabel: 'Apache Derby (Embedded)', uiLabel: 'URL only',
        fields: ['User', 'Password', 'URL'],
        urlBehavior: 'entered JDBC URL is used as is and retained in plain text' },
      { key: 'remote-default', driverLabel: 'Apache Derby (Remote)', uiLabel: 'default',
        fields: ['Host', 'Port', 'Database', 'URL'],
        urlBehavior: 'Host, Port and Database generate an editable network JDBC URL' },
      { key: 'remote-url-only', driverLabel: 'Apache Derby (Remote)', uiLabel: 'URL only',
        fields: ['User', 'Password', 'URL'],
        urlBehavior: 'entered JDBC URL is used as is and retained in plain text' },
    ],
    authenticationByConnectionType: Object.fromEntries(
      ['embedded-file', 'embedded-in-memory', 'embedded-url-only',
        'remote-default', 'remote-url-only'].map(key =>
        [key, ['User & Password', 'No auth']])),
    providerSpecificBranches: [
      'The Driver list separates Apache Derby (Embedded) from Apache Derby (Remote); each driver has its own Connection type list.',
      'The Embedded driver offers Embedded, In-Memory and URL only; the DBMS-specific table calls the file-path mode default, so installed wording is unresolved.',
      'Embedded and In-Memory accept Path through an Open chooser and a Create Database checkbox that adds a create argument to the URL.',
      'The Remote driver offers default and URL only, with Host, Port (article default 1527), Database and URL in default mode.',
      'URL only retains the entered JDBC URL in plain text in settings, data source information and logs.',
    ],
    documentedOutcomeFlow: {
      test: 'Test Connection link checks the supplied details.',
      scope: 'Schemas can add schemas beyond the default schema.',
      save: 'OK creates a data source in Database Explorer.',
    },
    modeOutcomeQuestions: {
      'embedded-file': {
        testCancel: 'After choosing Path or toggling Create Database, what do Test, Apply, OK, Cancel and Escape retain or create on disk?',
        errorSuccessRestart: 'How do missing or locked files fail, what Explorer node succeeds, and which path, create flag and credentials survive restart?',
      },
      'embedded-in-memory': {
        testCancel: 'After choosing Path or toggling Create Database, what do Test, Apply, OK, Cancel and Escape retain?',
        errorSuccessRestart: 'When does the in-memory database disappear, what Explorer node succeeds, and how does reopening after restart behave?',
      },
      'embedded-url-only': {
        testCancel: 'After editing User, Password or URL, what do Test, Apply, OK, Cancel and Escape retain?',
        errorSuccessRestart: 'How does an invalid embedded URL fail, what Explorer node succeeds, and which URL and credential policy survive restart?',
      },
      'remote-default': {
        testCancel: 'After editing Host, Port or Database, what do Test, Apply, OK, Cancel and Escape retain?',
        errorSuccessRestart: 'How does an unreachable network server fail, what Explorer node succeeds, and which network settings survive restart?',
      },
      'remote-url-only': {
        testCancel: 'After editing User, Password or URL, what do Test, Apply, OK, Cancel and Escape retain?',
        errorSuccessRestart: 'How does a malformed network URL fail, what Explorer node succeeds, and which URL and credential policy survive restart?',
      },
    },
    urlExamples: ['jdbc:derby:myDatabase', 'jdbc:derby:memory:myDatabase',
      'jdbc:derby://127.0.0.1:1527/myDatabase'],
    unresolvedForInstalledComparison: [
      'actual driver switch, Embedded/default label, menu order and conditional fields',
      'file chooser, Create Database effects, memory lifetime and generated URL changes',
      'driver acquisition, Test/Apply/OK/Cancel/Escape and failure-state retention',
      'saved driver, path or host, schema and credential policy after restart',
    ],
  },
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
  13: {
    ...commonP0Details,
    documentationConfidence: {
      modesAndAuthentication: 'high: directly enumerated in the 2026.3 provider article',
      conditionalFields: 'high: directly listed in the provider article and authentication tutorial',
      urlOnlyProjectIdVisibility: 'ambiguous: URL only says only URL, but its procedure also names Project ID',
      installedUiAndResults: 'unknown: original and Rocketbrain have not been paired',
    },
    supportedServerVersions: null,
    defaultPort: 443,
    connectionTypes: [
      { key: 'default', uiLabel: 'default',
        fields: ['Host', 'Port', 'Project ID', 'Default dataset', 'URL'],
        urlBehavior: 'separate fields generate an editable JDBC URL' },
      { key: 'url-only', uiLabel: 'URL only', fields: ['Project ID', 'URL'],
        urlBehavior: 'entered JDBC URL is used as is and retained in plain text' },
    ],
    authenticationByConnectionType: {
      default: ['Google Service Account', 'Google User Account',
        'Access and Refresh Tokens', 'Application Default Credentials', 'No auth'],
      'url-only': ['Google Service Account', 'Google User Account',
        'Access and Refresh Tokens', 'Application Default Credentials', 'No auth'],
    },
    conditionalFieldsByAuthentication: {
      'Google Service Account': ['Service account email', 'Key file'],
      'Google User Account': [],
      'Access and Refresh Tokens': ['Access token', 'Refresh token', 'Client ID', 'Client secret'],
      'Application Default Credentials': ['Service account key file'],
      'No auth': [],
    },
    providerSpecificBranches: [
      'Google User Account opens an Authorization Code Required dialog; the documented flow transfers its URL to a browser and pastes the returned code into the dialog, on every connection.',
      'Google Service Account uses a service-account email and JSON key file; Access and Refresh Tokens uses both tokens, Client ID and Client secret.',
      'Application Default Credentials can use the documented gcloud credentials file, GOOGLE_APPLICATION_CREDENTIALS or the Service account key file field.',
      'Schemas can select additional projects and datasets for introspection after the default project and dataset.',
      'URL only retains the entered JDBC URL in plain text in settings, data source information and logs.',
    ],
    branchSources: { authenticationRecipes: article('connect-to-bigquery') },
    documentedOutcomeFlow: {
      test: 'Test Connection link checks the supplied details.',
      scope: 'Schemas can add projects and datasets beyond the default project and dataset.',
      save: 'OK creates a data source in Database Explorer.',
    },
    modeOutcomeQuestions: {
      default: {
        testCancel: 'After editing Host, Port, Project ID or Default dataset, what do Test, Apply, OK, Cancel and Escape retain, and can a browser authorization be canceled?',
        errorSuccessRestart: 'How are invalid project/dataset, denied browser consent, missing JSON key and expired token shown, and which credentials or scopes survive restart?',
      },
      'url-only': {
        testCancel: 'Is Project ID actually visible beside URL, and what do Test, Apply, OK, Cancel and Escape retain after editing either value?',
        errorSuccessRestart: 'How are malformed URL and each authentication failure shown, what Explorer scope succeeds, and does entered URL or authorization survive restart?',
      },
    },
    urlExamples: ['jdbc:bigquery://https://www.googleapis.com/bigquery/v2:443;DefaultDataset=myDataset'],
    unresolvedForInstalledComparison: [
      'actual default and URL-only field layout, selected authentication defaults and conditional field visibility',
      'browser authorization, service-account file and token error or cancel outcomes',
      'driver acquisition, Test/Apply/OK/Cancel/Escape and failure-state retention',
      'selected project and datasets, credential policy and authorization after restart',
    ],
  },
  15: {
    ...commonP0Details,
    documentationConfidence: {
      modesFieldsAndAuthentication: 'high: directly listed in the 2026.3 provider article',
      embeddedUrlOption: 'example only: MV_STORE=false is shown in the article, not established as mandatory',
      installedUiAndResults: 'unknown: original and Rocketbrain have not been paired',
    },
    supportedServerVersions: '1.4-2.2',
    defaultPort: 9092,
    connectionTypes: [
      { key: 'remote', uiLabel: 'Remote', fields: ['Host', 'Port', 'Database', 'URL'],
        urlBehavior: 'Host, Port and Database generate an editable TCP JDBC URL' },
      { key: 'in-memory', uiLabel: 'In-memory', fields: ['Database', 'URL'],
        urlBehavior: 'Database generates an editable jdbc:h2:mem: URL' },
      { key: 'embedded', uiLabel: 'Embedded', fields: ['Path', 'URL'],
        urlBehavior: 'file or folder Path generates an editable JDBC file URL' },
      { key: 'url-only', uiLabel: 'URL only', fields: ['User', 'Password', 'URL'],
        urlBehavior: 'entered JDBC URL is used as is and retained in plain text' },
    ],
    authenticationByConnectionType: Object.fromEntries(
      ['remote', 'in-memory', 'embedded', 'url-only'].map(key =>
        [key, ['User & Password', 'No auth']])),
    providerSpecificBranches: [
      'Remote uses Host, Port (the article states default 9092) and Database with a jdbc:h2:tcp:// URL.',
      'In-memory uses Database and the jdbc:h2:mem: URL form.',
      'Embedded accepts a database file or folder Path, with an Open chooser; the article shows a jdbc:h2:file: URL with MV_STORE=false as an example.',
      'URL only retains the entered JDBC URL in plain text in settings, data source information and logs.',
    ],
    urlExamples: ['jdbc:h2:tcp://127.0.0.1:9092/myDatabase',
      'jdbc:h2:mem:myDatabase', 'jdbc:h2:file:/example/myDatabase;MV_STORE=false'],
    documentedOutcomeFlow: {
      test: 'Test Connection link checks the supplied details.',
      scope: 'Schemas can add databases and schemas beyond the defaults.',
      save: 'OK creates a data source in Database Explorer.',
    },
    modeOutcomeQuestions: {
      remote: {
        testCancel: 'After editing Host, Port or Database, what do Test, Apply, OK, Cancel and Escape retain?',
        errorSuccessRestart: 'How does an unreachable server fail, what Explorer node succeeds, and which host, database and credentials survive restart?',
      },
      'in-memory': {
        testCancel: 'After editing Database or URL, what do Test, Apply, OK, Cancel and Escape retain?',
        errorSuccessRestart: 'When does the named in-memory database disappear, what Explorer node succeeds, and how does reopening after restart behave?',
      },
      embedded: {
        testCancel: 'After choosing or typing Path, what do Test, Apply, OK, Cancel and Escape retain or create on disk?',
        errorSuccessRestart: 'How are missing, locked or invalid files shown, what Explorer node succeeds, and which path and credentials survive restart?',
      },
      'url-only': {
        testCancel: 'After editing User, Password or URL, what do Test, Apply, OK, Cancel and Escape retain?',
        errorSuccessRestart: 'How is a malformed JDBC URL shown, what Explorer node succeeds, and which URL and credential policy survive restart?',
      },
    },
    unresolvedForInstalledComparison: [
      'actual connection-mode menu, default fields, embedded file chooser and generated URL changes',
      'in-memory database lifetime, file creation and lock or missing-file outcomes',
      'driver acquisition, Test/Apply/OK/Cancel/Escape and failure-state retention',
      'saved path or Database, schema selection and credential policy after restart',
    ],
  },
  16: {
    ...commonP0Details,
    documentationConfidence: {
      modesFieldsAndAuthentication: 'high: the 2026.3 article separates Local and Remote drivers and their connection types',
      ifExistsSemantics: 'ambiguous: the connection steps and General-property table disagree on selected versus deselected If Exists behavior',
      urlOnlyCredentialVisibility: 'uncertain: URL only says only URL, while its procedure also lists Authentication, User and Password',
      installedUiAndResults: 'unknown: original and Rocketbrain have not been paired',
    },
    supportedServerVersions: '2.3-2.7',
    defaultPort: 9001,
    connectionTypes: [
      { key: 'local-embedded', driverLabel: 'HSQLDB (Local)', uiLabel: 'Embedded',
        fields: ['Path', 'Database', 'If Exists', 'URL'],
        urlBehavior: 'Path and Database generate an editable jdbc:hsqldb:file: URL; If Exists can affect its suffix' },
      { key: 'local-in-memory', driverLabel: 'HSQLDB (Local)', uiLabel: 'In-memory',
        fields: ['Database', 'URL'],
        urlBehavior: 'Database generates an editable jdbc:hsqldb:mem: URL' },
      { key: 'local-url-only', driverLabel: 'HSQLDB (Local)', uiLabel: 'URL only',
        fields: ['User', 'Password', 'URL'],
        urlBehavior: 'entered JDBC URL is used as is and retained in plain text' },
      { key: 'remote-default', driverLabel: 'HSQLDB (Remote)', uiLabel: 'default',
        fields: ['Host', 'Port', 'Database', 'URL'],
        urlBehavior: 'Host, Port and Database generate an editable jdbc:hsqldb:hsql:// URL' },
      { key: 'remote-url-only', driverLabel: 'HSQLDB (Remote)', uiLabel: 'URL only',
        fields: ['User', 'Password', 'URL'],
        urlBehavior: 'entered JDBC URL is used as is and retained in plain text' },
    ],
    authenticationByConnectionType: Object.fromEntries(
      ['local-embedded', 'local-in-memory', 'local-url-only',
        'remote-default', 'remote-url-only'].map(key =>
        [key, ['User & Password', 'No auth']])),
    conditionalFieldsByAuthentication: {
      'User & Password': ['User', 'Password'],
      'No auth': [],
    },
    providerSpecificBranches: [
      'HSQLDB (Local) offers Embedded, In-memory and URL only; HSQLDB (Remote) offers default and URL only.',
      'Embedded has a Path file or folder chooser, Database name and If Exists checkbox. The article contradicts itself about the selected-checkbox behavior, so that behavior is unresolved.',
      'In-memory uses jdbc:hsqldb:mem:<database_name>; its lifetime across connections and IDE restart is not documented here.',
      'Remote default uses Host, Port (article default 9001), Database and jdbc:hsqldb:hsql:// URL.',
      'Both URL-only procedures list User, Password and Authentication despite the summary saying URL only; actual conditional visibility needs installed observation.',
      'URL only retains the entered JDBC URL in plain text in settings, data source information and logs.',
    ],
    documentedOutcomeFlow: {
      test: 'Test Connection link checks the supplied details.',
      scope: 'Schemas can add databases and schemas beyond the defaults.',
      save: 'OK creates a data source in Database Explorer.',
    },
    modeOutcomeQuestions: {
      'local-embedded': {
        testCancel: 'After choosing Path, Database or If Exists, what do Test, Apply, OK, Cancel and Escape retain or create on disk?',
        errorSuccessRestart: 'What happens for a missing file and both If Exists states, what Explorer node succeeds, and which path and flag survive restart?',
      },
      'local-in-memory': {
        testCancel: 'After editing Database or URL, what do Test, Apply, OK, Cancel and Escape retain or create in memory?',
        errorSuccessRestart: 'How do an invalid memory name and lost connection appear, what Explorer node succeeds, and what survives restart?',
      },
      'local-url-only': {
        testCancel: 'Are User and Password visible beside URL, and what do Test, Apply, OK, Cancel and Escape retain after editing them?',
        errorSuccessRestart: 'How do malformed file or memory URL and authentication failure appear, what succeeds, and which URL settings survive restart?',
      },
      'remote-default': {
        testCancel: 'After editing Host, Port, Database or authentication, what do Test, Apply, OK, Cancel and Escape retain?',
        errorSuccessRestart: 'How do an unreachable server, wrong port or database appear, what Explorer node succeeds, and which settings survive restart?',
      },
      'remote-url-only': {
        testCancel: 'Are User and Password visible beside URL, and what do Test, Apply, OK, Cancel and Escape retain after editing them?',
        errorSuccessRestart: 'How do malformed remote URL and authentication failure appear, what succeeds, and which URL settings survive restart?',
      },
    },
    urlExamples: ['jdbc:hsqldb:file:/example/db/myDatabase;ifexists=true',
      'jdbc:hsqldb:mem:myDatabase', 'jdbc:hsqldb:hsql://127.0.0.1:9001/myDatabase'],
    unresolvedForInstalledComparison: [
      'actual Local/Remote driver switch, mode order, URL-only credential controls and If Exists semantics',
      'file chooser, disk creation, in-memory lifetime and remote connection failure outcomes',
      'driver acquisition, Test/Apply/OK/Cancel/Escape and failure-state retention',
      'selected driver, path, database, schema and credential policy after restart',
    ],
  },
  21: {
    ...commonP0Details,
    documentationConfidence: {
      modesAndAuthentication: 'high: directly enumerated in the 2026.3 provider article',
      scramHashDescriptions: 'ambiguous: article reverses SHA-1 and SHA-256 in its SCRAM descriptions; method labels are retained without accepting those descriptions',
      srvPortVisibility: 'uncertain: the SRV procedure names Port while its DNS seedlist URL example omits it',
      installedUiAndResults: 'unknown: original and Rocketbrain have not been paired',
    },
    supportedServerVersions: '3-8',
    defaultPort: 27017,
    connectionTypes: [
      { key: 'default', uiLabel: 'default',
        fields: ['Host', 'Port', 'Database', 'URL'],
        urlBehavior: 'separate fields generate an editable mongodb:// connection string' },
      { key: 'atlas-srv', uiLabel: 'MongoDB Atlas (SRV protocol)',
        fields: ['Host', 'Port', 'Database', 'URL'],
        urlBehavior: 'separate fields generate an editable mongodb+srv:// connection string; actual Port visibility requires observation' },
      { key: 'url-only', uiLabel: 'URL only', fields: ['User', 'Password', 'URL'],
        urlBehavior: 'entered connection string is used as is and retained in plain text' },
    ],
    authenticationByConnectionType: Object.fromEntries(
      ['default', 'atlas-srv', 'url-only'].map(key =>
        [key, ['User & Password', 'SCRAM-SHA-1', 'SCRAM-SHA-256', 'AWS IAM',
          'x.509', 'GSSAPI (Kerberos)', 'Plain (LDAP)', 'OIDC/OAuth', 'No auth']])),
    conditionalFieldsByAuthentication: {
      'User & Password': ['User', 'Password'],
      'SCRAM-SHA-1': ['User', 'Password', 'Authentication database'],
      'SCRAM-SHA-256': ['User', 'Password', 'Authentication database'],
      'AWS IAM': ['AWS access key id', 'AWS secret access key', 'AWS session token'],
      'GSSAPI (Kerberos)': ['Principal', 'Service name', 'Service realm', 'Canonicalize host name'],
      'No auth': [],
    },
    conditionalFieldsEvidence: 'Only fields explicitly listed in the provider article are mapped. x.509, Plain (LDAP) and OIDC/OAuth General-field visibility is not established.',
    providerSpecificBranches: [
      'The default type uses mongodb:// and Atlas (SRV protocol) uses mongodb+srv://; the article names Host and Port in both procedures, but the SRV example omits Port.',
      'SCRAM-SHA-1 and SCRAM-SHA-256 use User, Password and Authentication database; authSource in the URL can identify a different auth database.',
      'AWS IAM names AWS access key id, AWS secret access key and AWS session token; GSSAPI names Principal, Service name, Service realm and Canonicalize host name.',
      'OIDC/OAuth is specified in a separate provider section: Advanced oidcAllowedHosts, optional callback host/port, then Test Connection opens a browser sign-in and returns to the IDE.',
      'More Options can enable Read preference and Replica set; directConnection=true can avoid unwanted member discovery for a one-endpoint replica set.',
      'The article reverses SHA-1/SHA-256 in its explanatory text, so those algorithm descriptions remain unresolved rather than being treated as implementation truth.',
      'URL only retains the entered connection string in plain text in settings, data source information and logs.',
    ],
    advancedPropertiesByAuthentication: {
      'OIDC/OAuth': ['oidcAllowedHosts', 'oidcCallbackHost', 'oidcCallbackPort'],
    },
    documentedOutcomeFlow: {
      test: 'Test Connection link checks the supplied details; OIDC/OAuth opens a browser sign-in during Test.',
      scope: 'Schemas can add databases beyond the default database.',
      save: 'OK creates a data source in Database Explorer.',
    },
    modeOutcomeQuestions: {
      default: {
        testCancel: 'After editing Host, Port, Database or authentication, what do Test, Apply, OK, Cancel and Escape retain; can OIDC browser sign-in be canceled?',
        errorSuccessRestart: 'How do invalid SCRAM, AWS IAM, x.509, LDAP, Kerberos and OIDC credentials fail, what database appears, and which settings survive restart?',
      },
      'atlas-srv': {
        testCancel: 'Is Port visible in SRV mode, and after editing Host, Database or auth, what do Test, Apply, OK, Cancel and Escape retain?',
        errorSuccessRestart: 'How do DNS seedlist, replica discovery and OIDC callback failures appear, what databases succeed, and which SRV settings survive restart?',
      },
      'url-only': {
        testCancel: 'After editing User, Password, URL or OIDC Advanced properties, what do Test, Apply, OK, Cancel and Escape retain?',
        errorSuccessRestart: 'How do malformed URL, authSource and directConnection errors appear, what databases succeed, and which URL or auth settings survive restart?',
      },
    },
    urlExamples: ['mongodb://127.0.0.1:27017/myDatabase',
      'mongodb+srv://server.example.com/myDatabase',
      'mongodb://localhost:27017/local?authSource=admin'],
    unresolvedForInstalledComparison: [
      'actual SRV Port, conditional auth fields, More Options and generated URL transitions',
      'OIDC browser cancellation and callback, x.509, LDAP, IAM, Kerberos and SCRAM failure states',
      'driver acquisition, Test/Apply/OK/Cancel/Escape and failure-state retention',
      'selected database, connection string, auth settings and credential policy after restart',
    ],
  },
  25: {
    ...commonP0Details,
    documentationConfidence: {
      modesFieldsAndAuthentication: 'high: directly listed in the 2026.3 provider article',
      clusterGeneratedUrl: 'unknown: the article shows a special multi-node URL for SSH but not an observed generated URL',
      installedUiAndResults: 'unknown: original and Rocketbrain have not been paired',
    },
    supportedServerVersions: '5-8',
    defaultPort: 6379,
    connectionTypes: [
      { key: 'standalone', uiLabel: 'standalone',
        fields: ['Host', 'Port', 'Database', 'URL', 'Default key filter', 'Key separator'],
        urlBehavior: 'Host, Port and Database generate an editable JDBC URL' },
      { key: 'cluster', uiLabel: 'cluster',
        fields: ['Host', 'Port', 'Database', 'URL', 'Default key filter', 'Key separator'],
        urlBehavior: 'cluster fields generate an editable JDBC URL; multiple node addresses may be needed for SSH tunneling' },
      { key: 'url-only', uiLabel: 'URL only',
        fields: ['User', 'Password', 'URL', 'Default key filter', 'Key separator'],
        urlBehavior: 'entered JDBC URL is used as is and retained in plain text' },
    ],
    authenticationByConnectionType: Object.fromEntries(
      ['standalone', 'cluster', 'url-only'].map(key =>
        [key, ['User & Password', 'No auth']])),
    providerSpecificBranches: [
      'Standalone and cluster each expose Host, Port, Database and URL; the article states default port 6379.',
      'Cluster with SSH tunneling may require every cluster node host and port in a jdbc:redis:cluster:// URL.',
      'Default key filter uses a regular expression to limit SCAN-based introspection; Key separator splits key-name segments in all three modes.',
      'The Options tab documents a COUNT option hint for SCAN introspection.',
      'The official Redis provider article explicitly says data editing is not supported.',
      'URL only retains the entered JDBC URL in plain text in settings, data source information and logs.',
    ],
    urlExamples: ['jdbc:redis://127.0.0.1:6379/myDatabase',
      'jdbc:redis:cluster://host1:6379,host2:6379/myDatabase'],
    documentedOutcomeFlow: {
      test: 'Test Connection link checks the supplied details.',
      scope: 'Schemas can add Redis databases beyond the default database.',
      save: 'OK creates a data source in Database Explorer.',
    },
    modeOutcomeQuestions: {
      standalone: {
        testCancel: 'After editing Host, Port, Database or Default key filter, what do Test, Apply, OK, Cancel and Escape retain?',
        errorSuccessRestart: 'How do unreachable server, denied CONFIG GET and invalid key-filter regex appear, what keys succeed, and which settings survive restart?',
      },
      cluster: {
        testCancel: 'After editing node addresses, SSH settings or key filter, what do Test, Apply, OK, Cancel and Escape retain?',
        errorSuccessRestart: 'How are incomplete node list, SSH failure and cluster redirection shown, what keys succeed, and which settings survive restart?',
      },
      'url-only': {
        testCancel: 'After editing User, Password, URL or key filter, what do Test, Apply, OK, Cancel and Escape retain?',
        errorSuccessRestart: 'How do malformed URL and authentication failure appear, what keys succeed, and which URL and key settings survive restart?',
      },
    },
    unresolvedForInstalledComparison: [
      'actual standalone, cluster and URL-only field layout, key-filter defaults and generated URL changes',
      'cluster node discovery, SSH tunneling and CONFIG GET databases fallback outcomes',
      'driver acquisition, Test/Apply/OK/Cancel/Escape and failure-state retention',
      'selected database, key filter, credential policy and reconnect behavior after restart',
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
const p2ConnectionDetails = {
  4: {
    ...commonP0Details,
    documentationConfidence: {
      modesFieldsAndAuthentication: 'high: directly listed in the 2026.3 provider article',
      sslDriverOptions: 'high: separate official 2026.3 SSL tutorial; not a third Connection type',
      installedUiAndResults: 'unknown: original and Rocketbrain have not been paired',
    },
    supportedServerVersions: '2.1-5',
    defaultPort: 9042,
    connectionTypes: [
      { key: 'default', uiLabel: 'default', fields: ['Host', 'Port', 'Keyspace', 'URL'],
        urlBehavior: 'Host, Port and Keyspace generate an editable jdbc:cassandra:// URL' },
      { key: 'url-only', uiLabel: 'URL only', fields: ['User', 'Password', 'URL'],
        urlBehavior: 'entered JDBC URL is used as is and retained in plain text' },
    ],
    authenticationByConnectionType: {
      default: ['User & Password', 'No auth'],
      'url-only': ['User & Password', 'No auth'],
    },
    conditionalFieldsByAuthentication: {
      'User & Password': ['User', 'Password'],
      'No auth': [],
    },
    providerSpecificBranches: [
      'Keyspace is a first-class default-mode field, and Port is documented as 9042.',
      'The article documents requesttimeout, connecttimeout, localdatacenter, consistency, tcpnodelay, keepalive and reconnection as JDBC URL parameters.',
      'The separate SSL tutorial requires driver version 1.3 or later, Advanced driver VM options for truststore or keystore, and sslenabled=true in the JDBC URL.',
      'The SSL tutorial is an extra driver and URL configuration path, not evidence of a third Connection type.',
      'URL only retains the entered JDBC URL in plain text in settings, data source information and logs.',
    ],
    branchSources: { sslTutorial: article('how-to-connect-to-cassandra-with-ssl') },
    documentedOutcomeFlow: {
      test: 'Test Connection link checks the supplied details.',
      scope: 'Schemas can add keyspaces beyond the default keyspace.',
      save: 'OK creates a data source in Database Explorer.',
    },
    modeOutcomeQuestions: {
      default: {
        testCancel: 'After editing Host, Port, Keyspace, URL parameters or SSL driver options, what do Test, Apply, OK, Cancel and Escape retain?',
        errorSuccessRestart: 'How do wrong datacenter, timeout, unavailable node and invalid truststore or keystore appear, what keyspaces succeed, and which settings survive restart?',
      },
      'url-only': {
        testCancel: 'After editing User, Password, URL or sslenabled, what do Test, Apply, OK, Cancel and Escape retain?',
        errorSuccessRestart: 'How do malformed URL, wrong keyspace and SSL or authentication failure appear, what keyspaces succeed, and which URL settings survive restart?',
      },
    },
    urlExamples: ['jdbc:cassandra://127.0.0.1:9042/myKeyspace',
      'jdbc:cassandra://127.0.0.1:9042/myKeyspace?requesttimeout=5000&connecttimeout=10000',
      'jdbc:cassandra://localhost:9042/?sslenabled=true'],
    unresolvedForInstalledComparison: [
      'actual keyspace, URL-parameter, driver-version and SSL control visibility',
      'SSL truststore or keystore, timeout, datacenter and unavailable-node errors',
      'driver acquisition, Test/Apply/OK/Cancel/Escape and failure-state retention',
      'selected keyspaces, URL, SSL settings and credential policy after restart',
    ],
  },
  6: {
    ...commonP0Details,
    documentationConfidence: {
      modesFieldsAndAuthentication: 'high: directly listed in the 2026.3 provider article',
      urlOnlyCredentialVisibility: 'uncertain: URL only says only URL while the procedure also names User and Password',
      installedUiAndResults: 'unknown: original and Rocketbrain have not been paired',
    },
    supportedServerVersions: '2-4',
    defaultPort: 10000,
    connectionTypes: [
      { key: 'default', uiLabel: 'default', fields: ['Host', 'Port', 'Schema', 'URL'],
        urlBehavior: 'Host, Port and Schema generate an editable jdbc:hive2:// URL' },
      { key: 'url-only', uiLabel: 'URL only', fields: ['User', 'Password', 'URL'],
        urlBehavior: 'entered JDBC URL is used as is and retained in plain text' },
    ],
    authenticationByConnectionType: {
      default: ['User & Password', 'No auth'],
      'url-only': ['User & Password', 'No auth'],
    },
    conditionalFieldsByAuthentication: {
      'User & Password': ['User', 'Password'],
      'No auth': [],
    },
    providerSpecificBranches: [
      'The default connection uses Schema rather than Database and the article states Port 10000.',
      'The article gives jdbc:hive2://host:port/schema as the URL form.',
      'URL only retains the entered JDBC URL in plain text in settings, data source information and logs.',
      'The article lists no additional Hive-specific authentication method; actual installed menus remain unobserved.',
    ],
    documentedOutcomeFlow: {
      test: 'Test Connection link checks the supplied details.',
      scope: 'Schemas can add schemas beyond the default schema.',
      save: 'OK creates a data source in Database Explorer.',
    },
    modeOutcomeQuestions: {
      default: {
        testCancel: 'After editing Host, Port, Schema or authentication, what do Test, Apply, OK, Cancel and Escape retain?',
        errorSuccessRestart: 'How do unreachable HiveServer2, wrong schema and denied credentials appear, what schemas succeed, and which settings survive restart?',
      },
      'url-only': {
        testCancel: 'Are User and Password visible beside URL, and after editing them what do Test, Apply, OK, Cancel and Escape retain?',
        errorSuccessRestart: 'How do malformed jdbc:hive2 URL and authentication failure appear, what schemas succeed, and which URL settings survive restart?',
      },
    },
    urlExamples: ['jdbc:hive2://127.0.0.1:10000/mySchema'],
    unresolvedForInstalledComparison: [
      'actual URL-only credential controls, mode menu and generated URL transitions',
      'HiveServer2, schema and authentication failure results',
      'driver acquisition, Test/Apply/OK/Cancel/Escape and failure-state retention',
      'selected schemas, URL and credential policy after restart',
    ],
  },
  8: {
    ...commonP0Details,
    documentationConfidence: {
      modesFieldsAndAuthentication: 'high: directly listed in the 2026.3 provider article',
      urlOnlyCredentialVisibility: 'uncertain: URL only says only URL while the procedure also names User and Password',
      installedUiAndResults: 'unknown: original and Rocketbrain have not been paired',
    },
    supportedServerVersions: '19-25',
    defaultPort: 8123,
    connectionTypes: [
      { key: 'default', uiLabel: 'default', fields: ['Host', 'Port', 'Database', 'URL'],
        urlBehavior: 'Host, Port and Database generate an editable jdbc:clickhouse:// URL' },
      { key: 'url-only', uiLabel: 'URL only', fields: ['User', 'Password', 'URL'],
        urlBehavior: 'entered JDBC URL is used as is and retained in plain text' },
    ],
    authenticationByConnectionType: {
      default: ['User & Password', 'No auth'],
      'url-only': ['User & Password', 'No auth'],
    },
    conditionalFieldsByAuthentication: {
      'User & Password': ['User', 'Password'],
      'No auth': [],
    },
    providerSpecificBranches: [
      'The default connection uses Host, Port (article default 8123), Database and a jdbc:clickhouse:// URL.',
      'The article also documents read-only projection DDL navigation; that feature is separate from connection-mode acceptance.',
      'URL only retains the entered JDBC URL in plain text in settings, data source information and logs.',
      'The article lists User & Password and No auth; actual installed conditional controls remain unobserved.',
    ],
    documentedOutcomeFlow: {
      test: 'Test Connection link checks the supplied details.',
      scope: 'Schemas can add schemas beyond the default schema.',
      save: 'OK creates a data source in Database Explorer.',
    },
    modeOutcomeQuestions: {
      default: {
        testCancel: 'After editing Host, Port, Database or authentication, what do Test, Apply, OK, Cancel and Escape retain?',
        errorSuccessRestart: 'How do unreachable endpoint, wrong database and denied credentials appear, what Explorer scope succeeds, and which settings survive restart?',
      },
      'url-only': {
        testCancel: 'Are User and Password visible beside URL, and after editing them what do Test, Apply, OK, Cancel and Escape retain?',
        errorSuccessRestart: 'How do malformed jdbc:clickhouse URL and authentication failure appear, what Explorer scope succeeds, and which URL settings survive restart?',
      },
    },
    urlExamples: ['jdbc:clickhouse://127.0.0.1:8123/myDatabase'],
    unresolvedForInstalledComparison: [
      'actual URL-only credential controls, mode menu and generated URL transitions',
      'endpoint, database and authentication failure results',
      'driver acquisition, Test/Apply/OK/Cancel/Escape and failure-state retention',
      'selected schema, URL and credential policy after restart',
    ],
  },
  9: {
    ...commonP0Details,
    documentationConfidence: {
      modesFieldsAndAuthentication: 'high: directly listed in the 2026.3 provider article',
      jdbcUrlTemplate: 'unknown: the provider article gives no exact JDBC URL template',
      serverlessOptions: 'high: same provider article documents an Advanced options value for cluster selection; not a third Connection type',
      installedUiAndResults: 'unknown: original and Rocketbrain have not been paired',
    },
    supportedServerVersions: '19-26',
    defaultPort: 26257,
    connectionTypes: [
      { key: 'default', uiLabel: 'default', fields: ['Host', 'Port', 'Database', 'URL'],
        urlBehavior: 'separate fields generate an editable URL; article does not supply its exact template' },
      { key: 'url-only', uiLabel: 'URL only', fields: ['User', 'Password', 'URL'],
        urlBehavior: 'entered JDBC URL is used as is and retained in plain text' },
    ],
    authenticationByConnectionType: {
      default: ['pgpass', 'User & Password', 'No auth'],
      'url-only': ['pgpass', 'User & Password', 'No auth'],
    },
    conditionalFieldsByAuthentication: {
      'User & Password': ['User', 'Password'],
      'No auth': [],
    },
    conditionalFieldsEvidence: 'The article names a pgpass file in the user home directory, not a provider-specific path field.',
    providerSpecificBranches: [
      'The default connection uses Host, Port (article default 26257), Database and URL, but the article gives no exact JDBC URL template.',
      'The Serverless tutorial keeps default and URL only as the connection types and adds an Advanced options property containing the cluster name.',
      'The Serverless credential dialog initially supplies a connection string with password; the article says a later reopening does not contain that password.',
      'The provider article lists pgpass, User & Password and No auth.',
      'URL only retains the entered JDBC URL in plain text in settings, data source information and logs.',
    ],
    documentedOutcomeFlow: {
      test: 'Test Connection link checks the supplied details.',
      scope: 'Schemas can add databases and schemas beyond the defaults.',
      save: 'OK creates a data source in Database Explorer.',
    },
    modeOutcomeQuestions: {
      default: {
        testCancel: 'After editing Host, Port, Database, pgpass or Serverless Advanced options, what do Test, Apply, OK, Cancel and Escape retain?',
        errorSuccessRestart: 'How do wrong Serverless cluster name, lost password, SSL failure or unavailable node appear, what source succeeds, and which settings survive restart?',
      },
      'url-only': {
        testCancel: 'After editing User, Password, URL or Serverless Advanced options, what do Test, Apply, OK, Cancel and Escape retain?',
        errorSuccessRestart: 'How do malformed URL, missing pgpass or Serverless options and denied credentials appear, what source succeeds, and which URL settings survive restart?',
      },
    },
    urlExamples: [],
    unresolvedForInstalledComparison: [
      'actual generated JDBC URL format, URL-only credentials and Serverless Advanced options',
      'Serverless password, cluster selection, SSL and pgpass failure outcomes',
      'driver acquisition, Test/Apply/OK/Cancel/Escape and failure-state retention',
      'selected database and schemas, URL and credential policy after restart',
    ],
  },
  10: {
    ...commonP0Details,
    documentationConfidence: {
      modesFieldsAndAuthentication: 'high: directly listed in the 2026.3 provider article',
      bucketUrlNaming: 'ambiguous: default-mode field is Default bucket while the URL format calls the path database_name',
      urlOnlyCredentialVisibility: 'uncertain: URL only says only URL while the procedure also names User and Password',
      installedUiAndResults: 'unknown: original and Rocketbrain have not been paired',
    },
    supportedServerVersions: '6.6-7',
    defaultPort: 11210,
    connectionTypes: [
      { key: 'default', uiLabel: 'default',
        fields: ['Host', 'Port', 'Default bucket', 'URL'],
        urlBehavior: 'Host, Port and Default bucket generate an editable jdbc:couchbase: URL; path naming is ambiguous in the article' },
      { key: 'url-only', uiLabel: 'URL only', fields: ['User', 'Password', 'URL'],
        urlBehavior: 'entered JDBC URL is used as is and retained in plain text' },
    ],
    authenticationByConnectionType: {
      default: ['User & Password', 'No auth'],
      'url-only': ['User & Password', 'No auth'],
    },
    conditionalFieldsByAuthentication: {
      'User & Password': ['User', 'Password'],
      'No auth': [],
    },
    providerSpecificBranches: [
      'The provider article supports Couchbase Query Service, not Couchbase Analytics, and explicitly says data editing is not supported.',
      'Default mode uses Default bucket rather than Database; Port can be omitted or set to article default 11210.',
      'The URL template calls the path database_name even though the form calls the field Default bucket; actual generation is unobserved.',
      'Schemas can select additional namespaces beyond the default namespace.',
      'URL only retains the entered JDBC URL in plain text in settings, data source information and logs.',
    ],
    documentedOutcomeFlow: {
      test: 'Test Connection link checks the supplied details.',
      scope: 'Schemas can add namespaces beyond the default namespace.',
      save: 'OK creates a data source in Database Explorer.',
    },
    modeOutcomeQuestions: {
      default: {
        testCancel: 'After editing Host, optional Port or Default bucket, what URL is generated and what do Test, Apply, OK, Cancel and Escape retain?',
        errorSuccessRestart: 'How do wrong bucket, missing Query Service or unreachable port appear, what namespaces succeed, and which settings survive restart?',
      },
      'url-only': {
        testCancel: 'Are User and Password visible beside URL, and after editing them what do Test, Apply, OK, Cancel and Escape retain?',
        errorSuccessRestart: 'How do malformed URL, unsupported Analytics endpoint or authentication failure appear, what namespaces succeed, and which URL settings survive restart?',
      },
    },
    urlExamples: ['jdbc:couchbase:127.0.0.1:11210/myDatabase'],
    unresolvedForInstalledComparison: [
      'actual Default bucket to URL path mapping, optional Port and URL-only credential controls',
      'Query Service versus Analytics endpoint, bucket and authentication error outcomes',
      'driver acquisition, Test/Apply/OK/Cancel/Escape and failure-state retention',
      'selected namespaces, bucket, URL and credential policy after restart',
    ],
  },
  12: {
    ...commonP0Details,
    documentationConfidence: {
      modesFieldsAndAuthentication: 'high: directly listed in the 2026.3 provider article',
      defaultPort: 'unknown: article gives 8563 in a URL example but does not label it the default',
      urlOnlyCredentialVisibility: 'uncertain: URL only says only URL while the procedure also names User and Password',
      installedUiAndResults: 'unknown: original and Rocketbrain have not been paired',
    },
    supportedServerVersions: '6-8',
    defaultPort: null,
    connectionTypes: [
      { key: 'default', uiLabel: 'default', fields: ['Host', 'Port', 'URL'],
        urlBehavior: 'Host and Port generate an editable jdbc:exa: URL' },
      { key: 'url-only', uiLabel: 'URL only', fields: ['User', 'Password', 'URL'],
        urlBehavior: 'entered JDBC URL is used as is and retained in plain text' },
    ],
    authenticationByConnectionType: {
      default: ['User & Password', 'No auth'],
      'url-only': ['User & Password', 'No auth'],
    },
    conditionalFieldsByAuthentication: {
      'User & Password': ['User', 'Password'],
      'No auth': [],
    },
    providerSpecificBranches: [
      'Default mode uses Host, Port and URL; no Database field is listed.',
      'The article gives jdbc:exa:host:port and uses 8563 in an example, without declaring a default Port value.',
      'Schemas can add databases beyond the default database.',
      'URL only retains the entered JDBC URL in plain text in settings, data source information and logs.',
    ],
    documentedOutcomeFlow: {
      test: 'Test Connection link checks the supplied details.',
      scope: 'Schemas can add databases beyond the default database.',
      save: 'OK creates a data source in Database Explorer.',
    },
    modeOutcomeQuestions: {
      default: {
        testCancel: 'After editing Host or Port, what default Port and URL appear, and what do Test, Apply, OK, Cancel and Escape retain?',
        errorSuccessRestart: 'How do unreachable server, wrong port and denied credentials appear, what database scope succeeds, and which settings survive restart?',
      },
      'url-only': {
        testCancel: 'Are User and Password visible beside URL, and after editing them what do Test, Apply, OK, Cancel and Escape retain?',
        errorSuccessRestart: 'How do malformed jdbc:exa URL and authentication failure appear, what database scope succeeds, and which URL settings survive restart?',
      },
    },
    urlExamples: ['jdbc:exa:127.0.0.1:8563'],
    unresolvedForInstalledComparison: [
      'actual default Port, URL-only credential controls and URL generation',
      'server, database scope and authentication failure outcomes',
      'driver acquisition, Test/Apply/OK/Cancel/Escape and failure-state retention',
      'selected databases, URL and credential policy after restart',
    ],
  },
  14: {
    ...commonP0Details,
    documentationConfidence: {
      modesFieldsAndAuthentication: 'high: directly listed in the 2026.3 provider article',
      kerberosPath: 'high: separate section in the same article; not listed as an Authentication menu item',
      urlOnlyCredentialVisibility: 'uncertain: URL only says only URL while the procedure also names User and Password',
      installedUiAndResults: 'unknown: original and Rocketbrain have not been paired',
    },
    supportedServerVersions: '5.17-7.x',
    defaultPort: 5432,
    connectionTypes: [
      { key: 'default', uiLabel: 'default', fields: ['Host', 'Port', 'Database', 'URL'],
        urlBehavior: 'Host, Port and Database generate an editable jdbc:postgresql:// URL' },
      { key: 'url-only', uiLabel: 'URL only', fields: ['User', 'Password', 'URL'],
        urlBehavior: 'entered JDBC URL is used as is and retained in plain text' },
    ],
    authenticationByConnectionType: {
      default: ['pgpass', 'User & Password', 'No auth'],
      'url-only': ['pgpass', 'User & Password', 'No auth'],
    },
    conditionalFieldsByAuthentication: {
      'User & Password': ['User', 'Password'],
      'No auth': [],
    },
    conditionalFieldsEvidence: 'The article names a pgpass file in the user home directory, not a provider-specific path field.',
    providerSpecificBranches: [
      'Default mode uses Host, Port (article default 5432), Database and a jdbc:postgresql:// URL.',
      'The separate Kerberos section requires a ticket; Windows configuration can involve krb5.ini.',
      'Kerberos setup uses an Advanced VM Options JAAS configuration and a gsslib=sspi driver property or URL parameter; it is not listed as an Authentication menu item.',
      'pgpass reads a password file outside the data-source fields.',
      'Schemas can add databases and schemas beyond the defaults, with internal/template display controls.',
      'URL only retains the entered JDBC URL in plain text in settings, data source information and logs.',
    ],
    documentedOutcomeFlow: {
      test: 'Test Connection link checks the supplied details; the Kerberos section also directs Test after configuring driver properties.',
      scope: 'Schemas can add databases and schemas beyond the defaults.',
      save: 'OK creates a data source in Database Explorer.',
    },
    modeOutcomeQuestions: {
      default: {
        testCancel: 'After editing Host, Port, Database, pgpass or Kerberos Advanced properties, what do Test, Apply, OK, Cancel and Escape retain?',
        errorSuccessRestart: 'How do missing ticket, JAAS or krb5.ini, wrong gsslib and unreachable server appear, what scopes succeed, and which settings survive restart?',
      },
      'url-only': {
        testCancel: 'Are User and Password visible beside URL, and after editing URL or Kerberos properties what do Test, Apply, OK, Cancel and Escape retain?',
        errorSuccessRestart: 'How do malformed URL, missing pgpass or expired Kerberos ticket appear, what scopes succeed, and which URL settings survive restart?',
      },
    },
    urlExamples: ['jdbc:postgresql://127.0.0.1:5432/myDatabase'],
    unresolvedForInstalledComparison: [
      'actual URL-only credentials, Kerberos Advanced fields and generated URL transitions',
      'ticket, JAAS, krb5.ini, gsslib and pgpass error outcomes',
      'driver acquisition, Test/Apply/OK/Cancel/Escape and failure-state retention',
      'selected databases and schemas, URL and credential policy after restart',
    ],
  },
  17: {
    ...commonP0Details,
    documentationConfidence: {
      driverAndModes: 'high: the 2026.3 article enumerates three drivers and their connection types',
      jtopenCompatibility: 'uncertain: this Db2 LUW article gives a jdbc:as400:// URL for JTOpen without establishing LUW server compatibility',
      legacyDriverVersions: 'uncertain: supported DBMS versions 10-12 and a driver named for 9.X, 10.X do not establish a version matrix',
      urlOnlyCredentialVisibility: 'uncertain: URL only says only URL, while each driver procedure lists Authentication, User and Password',
      installedUiAndResults: 'unknown: original and Rocketbrain have not been paired',
    },
    supportedServerVersions: '10-12',
    defaultPort: 50000,
    connectionTypes: [
      { key: 'db2-type-4', driverLabel: 'IBM Db2', uiLabel: 'Type 4',
        fields: ['Host', 'Port', 'Database', 'URL'],
        urlBehavior: 'Host, Port and Database generate an editable jdbc:db2:// URL' },
      { key: 'db2-type-2', driverLabel: 'IBM Db2', uiLabel: 'Type 2',
        fields: ['Database', 'URL'],
        urlBehavior: 'Database generates an editable jdbc:db2:<database_name> URL' },
      { key: 'db2-url-only', driverLabel: 'IBM Db2', uiLabel: 'URL only',
        fields: ['User', 'Password', 'URL'],
        urlBehavior: 'entered JDBC URL is used as is and retained in plain text' },
      { key: 'db2-legacy-type-4', driverLabel: 'IBM Db2 for 9.X, 10.X', uiLabel: 'Type 4',
        fields: ['Host', 'Port', 'Database', 'URL'],
        urlBehavior: 'Host, Port and Database generate an editable jdbc:db2:// URL' },
      { key: 'db2-legacy-type-2', driverLabel: 'IBM Db2 for 9.X, 10.X', uiLabel: 'Type 2',
        fields: ['Database', 'URL'],
        urlBehavior: 'Database generates an editable jdbc:db2:<database_name> URL' },
      { key: 'db2-legacy-url-only', driverLabel: 'IBM Db2 for 9.X, 10.X', uiLabel: 'URL only',
        fields: ['User', 'Password', 'URL'],
        urlBehavior: 'entered JDBC URL is used as is and retained in plain text' },
      { key: 'jtopen-default', driverLabel: 'IBM Db2 (JTOpen)', uiLabel: 'default',
        fields: ['Host', 'Port', 'Database', 'URL'],
        urlBehavior: 'Host, Port and Database generate an editable jdbc:as400:// URL according to this article' },
      { key: 'jtopen-url-only', driverLabel: 'IBM Db2 (JTOpen)', uiLabel: 'URL only',
        fields: ['User', 'Password', 'URL'],
        urlBehavior: 'entered JDBC URL is used as is and retained in plain text' },
    ],
    authenticationByConnectionType: Object.fromEntries(
      ['db2-type-4', 'db2-type-2', 'db2-url-only', 'db2-legacy-type-4',
        'db2-legacy-type-2', 'db2-legacy-url-only', 'jtopen-default', 'jtopen-url-only']
        .map(key => [key, ['User & Password', 'No auth']])),
    conditionalFieldsByAuthentication: {
      'User & Password': ['User', 'Password'],
      'No auth': [],
    },
    providerSpecificBranches: [
      'IBM Db2 and IBM Db2 for 9.X, 10.X each offer Type 4, Type 2 and URL only; IBM Db2 (JTOpen) offers default and URL only.',
      'Type 4 uses Host, Port (article default 50000), Database and jdbc:db2://; Type 2 uses Database and jdbc:db2:<database_name>.',
      'The JTOpen default uses Host, Port, Database and jdbc:as400:// in the Db2 LUW article; server-family compatibility is not proven by that example.',
      'Supported DBMS versions are listed as 10-12 while one driver label names 9.X, 10.X; no complete driver-version compatibility table is supplied.',
      'All procedures list User & Password and No auth; URL-only credential-field visibility needs installed observation.',
      'URL only retains the entered JDBC URL in plain text in settings, data source information and logs.',
    ],
    documentedOutcomeFlow: {
      test: 'Test Connection link checks the supplied details.',
      scope: 'Schemas can add schemas beyond the default schema.',
      save: 'OK creates a data source in Database Explorer.',
    },
    modeOutcomeQuestions: {
      'db2-type-4': {
        testCancel: 'After editing Type 4 Host, Port, Database or auth, what do Test, Apply, OK, Cancel and Escape retain?',
        errorSuccessRestart: 'How do wrong host, port or database fail, what schema succeeds, and which Type 4 settings survive restart?',
      },
      'db2-type-2': {
        testCancel: 'After editing Type 2 Database or auth, what do Test, Apply, OK, Cancel and Escape retain?',
        errorSuccessRestart: 'How does an unresolved database name fail, what schema succeeds, and which Type 2 settings survive restart?',
      },
      'db2-url-only': {
        testCancel: 'Are User and Password visible beside IBM Db2 URL, and what do Test, Apply, OK, Cancel and Escape retain?',
        errorSuccessRestart: 'How do malformed URL and bad credentials fail, what schema succeeds, and which URL settings survive restart?',
      },
      'db2-legacy-type-4': {
        testCancel: 'After choosing the 9.X, 10.X driver and editing Type 4 fields, what do Test, Apply, OK, Cancel and Escape retain?',
        errorSuccessRestart: 'How does a driver/server version mismatch fail, what schema succeeds, and does driver choice survive restart?',
      },
      'db2-legacy-type-2': {
        testCancel: 'After choosing the 9.X, 10.X driver and editing Type 2 Database, what do Test, Apply, OK, Cancel and Escape retain?',
        errorSuccessRestart: 'How do unresolved database and driver-version mismatch fail, what succeeds, and which settings survive restart?',
      },
      'db2-legacy-url-only': {
        testCancel: 'Are User and Password visible with the legacy URL, and what do Test, Apply, OK, Cancel and Escape retain?',
        errorSuccessRestart: 'How do malformed URL and driver-version mismatch fail, what succeeds, and which settings survive restart?',
      },
      'jtopen-default': {
        testCancel: 'After choosing JTOpen and editing Host, Port or Database, what do Test, Apply, OK, Cancel and Escape retain?',
        errorSuccessRestart: 'How does a JTOpen URL or server-family mismatch fail, what succeeds, and which settings survive restart?',
      },
      'jtopen-url-only': {
        testCancel: 'Are User and Password visible with JTOpen URL, and what do Test, Apply, OK, Cancel and Escape retain?',
        errorSuccessRestart: 'How do malformed as400 URL and unsupported server fail, what succeeds, and which settings survive restart?',
      },
    },
    urlExamples: ['jdbc:db2://127.0.0.1:50000/myDatabase',
      'jdbc:db2:myDatabase', 'jdbc:as400://127.0.0.1:50000/myDatabase'],
    unresolvedForInstalledComparison: [
      'actual three-driver switch, eight type menus, URL-only credential fields and generated URLs',
      'Type 2 name resolution, JTOpen server compatibility and driver-version errors',
      'driver acquisition, Test/Apply/OK/Cancel/Escape and failure-state retention',
      'saved driver, type, database, schema and credential policy after restart',
    ],
  },
  28: {
    ...commonP0Details,
    documentationConfidence: {
      driverAndModes: 'high: the 2026.3 article enumerates Sybase ASE and jTds drivers with default and URL only',
      domainCredentials: 'ambiguous: non-jTds procedure repeats Domain credentials with a jTds-only qualifier; actual non-jTds menu needs observation',
      urlOnlyCredentialVisibility: 'uncertain: URL only says only URL, while its procedure also lists Authentication, User and Password',
      installedUiAndResults: 'unknown: original and Rocketbrain have not been paired',
    },
    supportedServerVersions: '15-16',
    defaultPort: 5000,
    connectionTypes: [
      { key: 'sybase-default', driverLabel: 'Sybase ASE', uiLabel: 'default',
        fields: ['Host', 'Port', 'Database', 'URL'],
        urlBehavior: 'Host, Port and Database generate an editable jdbc:sybase:Tds: URL' },
      { key: 'sybase-url-only', driverLabel: 'Sybase ASE', uiLabel: 'URL only',
        fields: ['User', 'Password', 'URL'],
        urlBehavior: 'entered JDBC URL is used as is and retained in plain text' },
      { key: 'jtds-default', driverLabel: 'Sybase ASE (jTds)', uiLabel: 'default',
        fields: ['Host', 'Port', 'Database', 'URL'],
        urlBehavior: 'Host, Port and Database generate an editable jdbc:jtds:sybase:// URL' },
      { key: 'jtds-url-only', driverLabel: 'Sybase ASE (jTds)', uiLabel: 'URL only',
        fields: ['User', 'Password', 'URL'],
        urlBehavior: 'entered JDBC URL is used as is and retained in plain text' },
    ],
    authenticationByConnectionType: {
      'sybase-default': ['User & Password', 'No auth'],
      'sybase-url-only': ['User & Password', 'No auth'],
      'jtds-default': ['User & Password', 'Domain credentials', 'No auth'],
      'jtds-url-only': ['User & Password', 'Domain credentials', 'No auth'],
    },
    conditionalFieldsByAuthentication: {
      'User & Password': ['User', 'Password'],
      'Domain credentials': ['Domain'],
      'No auth': [],
    },
    conditionalFieldsEvidence: 'The provider article documents Domain only for jTds Domain credentials; other conditional fields and the non-jTds menu need installed observation.',
    providerSpecificBranches: [
      'Sybase ASE and Sybase ASE (jTds) each offer default and URL only, with different jdbc:sybase:Tds: and jdbc:jtds:sybase:// URL schemes.',
      'Default uses Host, Port (article default 5000), Database and URL.',
      'Only jTds is explicitly said to offer Domain credentials and a Domain field, though the non-jTds procedure repeats that option with a jTds-only qualifier.',
      'A named instance uses the jTds URL-only type and an instance JDBC URL parameter; this is not a fifth Connection type.',
      'URL only retains the entered JDBC URL in plain text in settings, data source information and logs.',
    ],
    documentedOutcomeFlow: {
      test: 'Test Connection link checks the supplied details.',
      scope: 'Schemas can add databases and schemas beyond the defaults.',
      save: 'OK creates a data source in Database Explorer.',
    },
    modeOutcomeQuestions: {
      'sybase-default': {
        testCancel: 'After editing Sybase Host, Port, Database or auth, what do Test, Apply, OK, Cancel and Escape retain?',
        errorSuccessRestart: 'How do unreachable server and invalid database fail, what scope succeeds, and which settings survive restart?',
      },
      'sybase-url-only': {
        testCancel: 'Are User and Password visible beside Sybase URL, and what do Test, Apply, OK, Cancel and Escape retain?',
        errorSuccessRestart: 'How do malformed Tds URL and bad credentials fail, what scope succeeds, and which settings survive restart?',
      },
      'jtds-default': {
        testCancel: 'After choosing jTds and Domain credentials, what do Test, Apply, OK, Cancel and Escape retain?',
        errorSuccessRestart: 'How do wrong Domain, port and authentication fail, what scope succeeds, and which settings survive restart?',
      },
      'jtds-url-only': {
        testCancel: 'After editing jTds URL, Domain or instance parameter, what do Test, Apply, OK, Cancel and Escape retain?',
        errorSuccessRestart: 'How do missing named instance, invalid Domain or malformed URL fail, what succeeds, and which settings survive restart?',
      },
    },
    urlExamples: ['jdbc:sybase:Tds:127.0.0.1:5000/myDatabase',
      'jdbc:jtds:sybase://127.0.0.1:5000/myDatabase',
      'jdbc:jtds:sybase://<host>:<port>/<database>;instance=<instance_name>'],
    unresolvedForInstalledComparison: [
      'actual driver switch, Domain credentials menu and conditional fields, URL-only credential controls',
      'jTds named instance, generated URL transitions and authentication or network errors',
      'driver acquisition, Test/Apply/OK/Cancel/Escape and failure-state retention',
      'saved driver, URL, domain, schema and credential policy after restart',
    ],
  },
  29: {
    ...commonP0Details,
    documentationConfidence: {
      modesFieldsAndAuthentication: 'high: the 2026.3 Vertica article directly lists both connection types and authentication choices',
      urlOnlyCredentialVisibility: 'uncertain: URL only says only URL, while the procedure also lists Authentication, User and Password',
      resultGridEditing: 'unknown: this provider article describes viewing data, not an observed edit result',
      installedUiAndResults: 'unknown: original and Rocketbrain have not been paired',
    },
    supportedServerVersions: '7.1-9.1',
    defaultPort: 5433,
    connectionTypes: [
      { key: 'default', uiLabel: 'default', fields: ['Host', 'Port', 'Database', 'URL'],
        urlBehavior: 'Host, Port and Database generate an editable jdbc:vertica:// URL' },
      { key: 'url-only', uiLabel: 'URL only', fields: ['User', 'Password', 'URL'],
        urlBehavior: 'entered JDBC URL is used as is and retained in plain text' },
    ],
    authenticationByConnectionType: {
      default: ['User & Password', 'No auth'],
      'url-only': ['User & Password', 'No auth'],
    },
    conditionalFieldsByAuthentication: {
      'User & Password': ['User', 'Password'],
      'No auth': [],
    },
    providerSpecificBranches: [
      'Default uses Host, Port (article default 5433), Database and an editable jdbc:vertica:// URL.',
      'URL only uses the entered JDBC URL as is; its procedure lists User and Password although its summary says only URL.',
      'The Authentication menu is documented as User & Password or No auth for both connection types.',
      'The provider article describes opening the data viewer, but does not establish result-grid editing for this provider.',
      'URL only retains the entered JDBC URL in plain text in settings, data source information and logs.',
    ],
    documentedOutcomeFlow: {
      test: 'Test Connection link checks the supplied details.',
      scope: 'Schemas can add databases and schemas beyond the defaults.',
      save: 'OK creates a data source in Database Explorer.',
    },
    modeOutcomeQuestions: {
      default: {
        testCancel: 'After editing Host, Port, Database or authentication, what do Test, Apply, OK, Cancel and Escape retain?',
        errorSuccessRestart: 'How do unavailable server, wrong port or database fail, what Explorer scope succeeds, and which settings survive restart?',
      },
      'url-only': {
        testCancel: 'Are User and Password visible beside URL, and what do Test, Apply, OK, Cancel and Escape retain after editing them?',
        errorSuccessRestart: 'How do malformed URL and bad credentials fail, what Explorer scope succeeds, and which URL settings survive restart?',
      },
    },
    urlExamples: ['jdbc:vertica://127.0.0.1:5433/myDatabase'],
    unresolvedForInstalledComparison: [
      'actual default and URL-only fields, credentials and generated URL transitions',
      'driver acquisition, authentication or network errors and result-grid edit availability',
      'Test/Apply/OK/Cancel/Escape and failure-state retention',
      'saved database, schemas, URL and credential policy after restart',
    ],
  },
};
// The Basic Support article names these vendors and a shared driver workflow,
// but no vendor-specific Connection type, field, authentication or URL format.
// These are generic procedure questions, not documented provider modes.
function basicGenericProcedure(provider, articleHash) {
  const checks = [
    ['entry-and-driver-selection',
      'The Basic Support article lists the vendor, Other submenu, Drivers-tab Create Data Source and Data Source from URL routes.',
      `For ${provider}, which Other submenu and Drivers-tab entries open a source, and does Data Source from URL select the same driver?`],
    ['driver-files-class-and-conditions',
      'The generic article documents download of missing files or user driver Name, Custom JARs, Class and Apply; native library paths depend on the driver.',
      `For ${provider}, which driver files, Class and optional native libraries are actually required, and what changes when they are missing?`],
    ['fields-authentication-and-url',
      'The generic article says to enter connection details or a JDBC URL and credentials, but does not enumerate this vendor\'s fields, Authentication menu or URL template.',
      `For ${provider}, which Connection type, fields, Authentication choices and URL form actually appear, and how do edited fields affect the URL?`],
    ['test-apply-ok-cancel-escape',
      'The generic article documents Test Connection and OK for the data source, and Apply for custom driver setup; Cancel and Escape results are not described.',
      `For ${provider}, after editing the driver or URL, what do Test, Apply, OK, Cancel and Escape retain?`],
    ['error-success-and-restart',
      'The generic article links connection issues and says OK creates an Explorer source; provider-specific errors and restart retention are not described.',
      `For ${provider}, how do driver, URL and authentication errors appear, what Explorer scope succeeds, and which settings survive restart?`],
  ];
  return {
    evidenceKind: 'official-2026.3-basic-generic-procedure',
    scope: 'shared Basic Support workflow only; no provider-specific Connection type or successful result established',
    sourceArticle: basicUrl,
    sourceArticleHtmlSha256: articleHash,
    genericEntryRoutes: [
      'Data Sources and Drivers > Data Sources > Add > Other > vendor',
      'Data Sources and Drivers > Drivers > vendor > Create Data Source',
      'File or Database Explorer > Data Source from URL > choose driver',
    ],
    genericDriverPreparation: [
      'download missing driver files when offered',
      'or add a user driver with Name, Custom JARs, Class, Apply and Create Data Source',
      'add Native Library Path only if that JDBC driver requires native library files',
    ],
    genericOutcomeFlow: {
      test: 'Test Connection checks the supplied details.',
      save: 'OK creates a data source in Database Explorer.',
      basicIntrospection: 'JDBC metadata supplies objects and SQL 2016 highlighting; this does not prove vendor-specific completion or editing.',
    },
    providerSpecificUnknowns: ['Connection type menu', 'General field names and defaults',
      'Authentication choices and conditional fields', 'JDBC URL template and default port',
      'driver class, file versions, required native libraries', 'error, cancel, success and restart outcomes'],
    documentedGenericAcceptanceQuestions: checks.map(([check, documentedBasis, installedQuestion]) => ({
      check,
      documented: { sourceArticle: basicUrl, documentedBasis, installedQuestion,
        evidenceLimit: 'generic Basic Support procedure; provider-specific UI and result unknown' },
      installedOriginalResult: 'not-observed',
      installedRocketbrainResult: 'not-compared',
    })),
  };
}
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
      throw new Error(`Provider ${number}/${branch.key} has no documented field and authentication inventory.`);
    }
    return {
      id: `DG-PROV-CONNECT-${String(number).padStart(3, '0')}/mode/${branch.key}`,
      connectionTypeKey: branch.key,
      documentedConnectionTypeLabel: branch.uiLabel,
      ...(branch.driverLabel ? { documentedDriverLabel: branch.driverLabel } : {}),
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
          ...(branch.driverLabel ? { driverLabel: branch.driverLabel } : {}),
        }, installedOriginalResult: 'not-observed', installedRocketbrainResult: 'not-compared' },
        { check: 'authentication-menu-and-conditional-fields', documented: {
          choices: authentication, evidence: authentication.length ? 'listed' : 'not-enumerated',
          ...(details.conditionalFieldsByAuthentication
            ? { conditionalFieldsByAuthentication: details.conditionalFieldsByAuthentication } : {}),
        }, installedOriginalResult: 'not-observed', installedRocketbrainResult: 'not-compared' },
        { check: 'url-after-field-edit', documented: { behavior: branch.urlBehavior },
          installedOriginalResult: 'not-observed', installedRocketbrainResult: 'not-compared' },
        { check: 'test-apply-ok-cancel-escape', documented: details.documentedOutcomeFlow
          ? { officialFlow: details.documentedOutcomeFlow,
            installedQuestion: details.modeOutcomeQuestions[branch.key].testCancel } : null,
          installedOriginalResult: 'not-observed', installedRocketbrainResult: 'not-compared' },
        { check: 'error-success-restart', documented: details.documentedOutcomeFlow
          ? { officialFlow: details.documentedOutcomeFlow,
            installedQuestion: details.modeOutcomeQuestions[branch.key].errorSuccessRestart } : null,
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
  const details = p0ConnectionDetails[number] ?? p1ConnectionDetails[number]
    ?? p2ConnectionDetails[number];
  const topic = officialTopicByUrl.get(proposed.officialUrl);
  const basicProcedure = [30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43,
    44, 45, 46, 47, 48, 49]
    .includes(number)
    ? basicGenericProcedure(vendor.name, topic?.officialHtmlSha256) : null;
  if (details && (!topic?.officialHtmlCached || !/^[\da-f]{64}$/.test(topic.officialHtmlSha256))) {
    throw new Error(`Detailed provider ${number} lacks a cached official article hash.`);
  }
  if (basicProcedure && (!topic?.officialHtmlCached || !/^[\da-f]{64}$/.test(topic.officialHtmlSha256))) {
    throw new Error(`Basic provider ${number} lacks a cached official article hash.`);
  }
  return {
    id: `DG-PROV-CONNECT-${String(number).padStart(3, '0')}`,
    provider: vendor.name,
    supportTier: vendor.supportTier,
    priority: p0.has(number) ? 'P0' : p1.has(number) ? 'P1' : 'P2',
    referenceArticle: proposed.officialUrl,
    additionalOfficialUrls: secondary,
    documentedVariantKeys: documentedVariants[number] ?? [],
    documentationScope: basic ? basicProcedure
      ? 'basic-generic-procedure-only' : 'basic-generic-entry-only'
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
    ...(basicProcedure ? { officialDocumentedBasicProcedure: basicProcedure } : {}),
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
