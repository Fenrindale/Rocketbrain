import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const read = name => JSON.parse(fs.readFileSync(path.join(root, name), 'utf8'));
const overlay = read('docs/datagrip-official-topic-overlay-20261205.json');
const requirements = read('docs/reference-requirements-20261201.json');
const inventory = read('docs/datagrip-functional-inventory-20261202.json');
const triage = read('docs/datagrip-p0-topic-triage-20261202.json');
const prior = [read('docs/datagrip-requirement-link-proposals-106.json'), read('docs/datagrip-requirement-link-proposals-107.json')];
const screenCandidates = read('docs/datagrip-ui-reference-screen-candidates-104.json');
const extraScreenFlows = read('docs/datagrip-priority-screen-flow-dedupe-20261205.json');

const s = (slug, ids, entry, input, result, finding, newCandidates = []) => ({slug, ids, entry, input, result, finding, newCandidates});
const selections = [
  s('language-injection-settings-sql-injection.html', ['DG-042'],
    'Settings > Editor > Language Injections > Add or Edit > SQL Injection',
    'Set language ID, optional prefix/suffix, SQL dialect/function/argument place patterns, and optional value pattern.',
    'Matching SQL string fragments are edited as the configured injected language.',
    'DG-042 already covers custom injection rules; this article provides the exact pattern editor and SQL-context fields.'),
  s('settings-code-style-sql.html', ['DG-040'],
    'Settings > Editor > Code Style > SQL > dialect',
    'Choose a dialect and configure Case, Queries, DDL, Code, Expressions, Tabs and Indents, Wrapping, or Code Generation.',
    'Formatting and generated SQL follow the chosen dialect style.',
    'DG-040 and its sqlStyleAcceptance already cover this settings surface.'),
  s('settings-smart-keys-sql.html', ['DG-NEW-SMART-KEYS'],
    'Settings > Editor > General > Smart Keys > SQL',
    'Toggle string concatenation on Enter and automatic closing of BEGIN/LOOP blocks on Enter.',
    'Typing Enter changes SQL text according to the two settings.',
    'Prior DG-027/DG-030 completion triage is incorrect; DG-NEW-SMART-KEYS already covers editor typing behavior.'),
  s('sql-for-mongodb.html', ['DG-GAP-PER-VENDOR-CAPABILITY-001'],
    'MongoDB or DocumentDB SQL query editor > query context > Show Translated Script',
    'Write supported SELECT SQL, request JavaScript translation, optionally copy or edit the JS preview and run.',
    'A translated JavaScript script is shown and can be used for execution.',
    'The vendor gap covers MongoDB SQL support, but its current scope does not name the user-visible translated-script preview.',
    ['DG-REQ-CAND-108-MONGODB-SQL-PREVIEW']),
  s('keyboard-shortcuts-troubleshooting.html', ['DG-096'],
    'Settings > Keymap > Find Actions by Shortcut',
    'Press a shortcut, check whether the keystroke reaches the IDE and whether multiple context actions share it.',
    'The action list or empty capture distinguishes mapping/context problems from OS interception.',
    'DG-096 is the keymap workflow; the official body gives diagnostic entry and collision checkpoints, not a new key binding.'),
  s('settings-editor-general-output-console.html', [],
    'Settings > Editor > General > Output Console',
    'Set soft wrap, command history size, cycle buffer, encoding, and fold/exception patterns.',
    'Console output wraps, trims or folds according to the selected settings.',
    'The prior DG-052/DG-054 triage concerns SQL logging and result tabs; this page configures console rendering rather than a result grid.',
    ['DG-REQ-CAND-108-OUTPUT-CONSOLE-CONTROLS']),

  s('bigquery.html', ['DG-012', 'DG-GAP-PER-VENDOR-CAPABILITY-001'],
    'File > New > Data Source > Google BigQuery',
    'Select default or URL-only connection and service account, user account, token, or application-default authentication; Test Connection.',
    'A BigQuery source with a default dataset appears in Database Explorer.',
    'DG-012 covers cloud authentication and the vendor gap requires BigQuery-specific driver, dataset and token branches.'),
  s('connect-to-bigquery.html', ['DG-012', 'DG-GAP-PER-VENDOR-CAPABILITY-001'],
    'Database Explorer > New > Data Source > Google BigQuery',
    'Choose user account authorization code, service account key, ADC, or access/refresh tokens; complete browser/code step if prompted.',
    'A tested BigQuery source exposes selected projects and datasets.',
    'This tutorial refines the same BigQuery vendor capability and cloud-auth row, including the authorization-code popup.'),
  s('connect-to-google-cloud-sql-instances.html', ['DG-004', 'DG-012', 'DG-GAP-PER-VENDOR-CAPABILITY-001'],
    'Cloud SQL instance preparation, then a PostgreSQL/MySQL/SQL Server data source',
    'Choose external Cloud SQL Proxy, Cloud SQL Connector custom JAR, or an authorized public network and enter matching source settings.',
    'The vendor data source tests and connects through the selected route.',
    'The vendor gap already has three Cloud SQL acceptance states; DG-004 applies to the connector-JAR route.'),
  s('cannot-connect-to-a-database-because-of-sslhandshakeexception.html', ['DG-008'],
    'Data Sources and Drivers > source > Test Connection, after a legacy TLS handshake failure',
    'Use the notification to inspect disabled algorithms or select a documented legacy protocol override, then retest.',
    'Connection retest reflects the chosen driver JVM security setting.',
    'DG-008 covers TLS connection settings but not the failure notification and explicit legacy-policy choice; this records an available recovery UI, not a recommendation to weaken TLS.',
    ['DG-REQ-CAND-108-TLS-HANDSHAKE-RECOVERY']),
  s('cannot-connect-to-oracle-with-oci.html', ['DG-005', 'DG-GAP-PER-VENDOR-CAPABILITY-001'],
    'Data Sources and Drivers > Oracle source > Driver > Go to Driver',
    'Check JDBC driver and Instant Client native-library version, required files and OCI environment, then select a compatible driver.',
    'The OCI source can be retested with compatible native components.',
    'DG-005 covers driver version replacement; the Oracle OCI prerequisites belong to the vendor gap.'),
  s('connect-to-oracle-by-using-kerberos.html', ['DG-005', 'DG-GAP-PER-VENDOR-CAPABILITY-001'],
    'File > New > Data Source > Oracle',
    'Obtain a Kerberos ticket, set SID, Thin driver and Kerberos authentication, then Test Connection.',
    'The Oracle source connects using Kerberos; a query can inspect the server-reported authentication method.',
    'The Oracle vendor gap includes authentication branches; DG-005 is relevant to the documented alternate driver-version troubleshooting.'),
  s('connect-to-oracle-cloud-by-using-wallets.html', ['DG-004', 'DG-005', 'DG-009', 'DG-012', 'DG-GAP-PER-VENDOR-CAPABILITY-001'],
    'Drivers > duplicate Oracle > Native Library Path, then New > Oracle source',
    'Match OCI/JDBC versions, add Instant Client/JAR/wallet files, choose TNS and OCI, complete TNSADMIN and alias, then Test Connection.',
    'An Oracle Cloud wallet source connects with the native OCI driver.',
    'The Thin wallet route in the prior batch lacks native-library setup; existing driver/client-certificate/cloud rows plus vendor gap cover this distinct OCI route.'),
  s('connecting-to-sql-server-express-localdb.html', ['DG-GAP-PER-VENDOR-CAPABILITY-001'],
    'File > New > Data Source > Microsoft SQL Server LocalDB',
    'Choose a local instance, database and Windows/domain/Kerberos or user credentials, then Test Connection.',
    'The selected local instance appears as a source in Database Explorer.',
    'The per-vendor gap is the correct unit because LocalDB has instance discovery and Windows authentication distinct from generic SQL Server TCP.'),
  s('connectivity-problems.html', ['DG-005', 'DG-008', 'DG-010', 'DG-CAND-HELP-DIAGNOSTICS'],
    'Failed source connection > Data Sources and Drivers and Help/troubleshooting',
    'Check network and source properties, replace incompatible driver, inspect TLS or SSH configuration, then Test Connection again.',
    'The failing step is narrowed, or logs/support material can be collected if it persists.',
    'The article is a diagnostic sequence across existing driver/TLS/SSH rows, not an independent database feature; the prior free-text target should resolve to those IDs.'),
  s('create-amazon-redshift-data-source-with-okta.html', ['DG-012', 'DG-GAP-PER-VENDOR-CAPABILITY-001'],
    'Database Explorer > New > Data Source > Amazon Redshift',
    'Set cluster/database and Browser SAML provider/Okta login URL, Test Connection, then complete browser sign-in.',
    'A Redshift source is saved after Okta SSO succeeds.',
    'The cloud/vendor rows cover this identity-provider branch; the official article contains a stray Redis label that is not used as a requirement.'),
  s('create-amazon-redshift-data-source-with-saml-authentication.html', ['DG-012', 'DG-GAP-PER-VENDOR-CAPABILITY-001'],
    'Database Explorer > New > Data Source > Amazon Redshift',
    'Configure Browser SAML provider, JumpCloud login URL and optional IdP response timeout, then Test Connection and sign in.',
    'The Redshift source is saved after the browser SAML round trip.',
    'The vendor gap needs IdP/timeout variants; no second generic SAML candidate is needed.'),
  s('create-redis-data-source-for-azure-cache-for-redis.html', ['DG-008', 'DG-012', 'DG-GAP-PER-VENDOR-CAPABILITY-001'],
    'Database Explorer > New > Data Source > Redis',
    'Enter Azure Cache host, managed identity or principal object ID, Entra access token, database and optional SSL, then Test Connection.',
    'The Redis cache source is saved after token-based connection succeeds.',
    'Existing cloud/TLS rows and vendor gap cover this token-to-Redis-password-field route.'),
  s('create-snowflake-data-source-with-google-sso-and-mfa.html', ['DG-012', 'DG-GAP-PER-VENDOR-CAPABILITY-001'],
    'Database Explorer > New > Data Source > Snowflake',
    'Set Authenticator to externalbrowser, warehouse/user, Test Connection, then finish Google Workspace SSO and MFA.',
    'The Snowflake source is saved after the browser confirmation returns to the IDE.',
    'The cloud/vendor gap covers the provider and MFA branch; installed authentication success is unverified.'),
  s('create-snowflake-data-source-with-key-pair-authentication.html', ['DG-012', 'DG-GAP-PER-VENDOR-CAPABILITY-001'],
    'Database Explorer > New > Data Source > Snowflake',
    'Choose snowflake_jwt, browse to the private .p8 key and optional passphrase on SSH/SSL, then Test Connection.',
    'The Snowflake key-pair source is saved after authentication succeeds.',
    'The per-vendor auth gap covers this JWT/key-file route; it is distinct from DG-009 TLS client certificate handling.'),
  s('create-snowflake-data-sources-with-okta-and-duo.html', ['DG-012', 'DG-047', 'DG-GAP-PER-VENDOR-CAPABILITY-001'],
    'Database Explorer > New > Data Source > Snowflake',
    'Choose Okta externalbrowser SSO or Duo push/passcode, Test Connection and complete the IdP challenge; passcode needs Single shared session.',
    'A Snowflake source is saved when the MFA flow succeeds.',
    'DG-047 is specifically required by the Duo passcode session mode; the vendor gap covers Okta/Duo variants.'),
  s('db-tutorial-connecting-to-ms-sql-server.html', ['DG-005', 'DG-GAP-PER-VENDOR-CAPABILITY-001'],
    'File > New > Data Source > Microsoft SQL Server',
    'Select a driver, host/instance and Windows/domain/Kerberos authentication according to OS, then Test Connection.',
    'A SQL Server source with selected databases/schemas appears in Explorer.',
    'Vendor support includes OS-specific domain auth and driver choice; generic user/password DG-006 alone would miss this.'),
  s('driver-is-incompatible-with-the-current-jvm-or-processor-architecture.html', ['DG-005'],
    'Data Sources and Drivers > Drivers > Duplicate > Advanced > VM home path',
    'Choose a Java runtime/version/architecture for the JDBC driver process, attach that driver to the source and Test Connection.',
    'The source runs its driver in the selected JVM process without changing the IDE JVM.',
    'DG-005 covers driver-version/JAR selection but not the independent driver JVM runtime setting.',
    ['DG-REQ-CAND-108-DRIVER-JVM-RUNTIME']),
  s('how-to-connect-to-cassandra-with-ssl.html', ['DG-005', 'DG-008', 'DG-009', 'DG-GAP-PER-VENDOR-CAPABILITY-001'],
    'File > New > Data Source > Apache Cassandra, then Drivers > Advanced',
    'Choose a compatible driver, set truststore and optional keystore VM options, enable SSL in JDBC URL, then Test Connection.',
    'A Cassandra source connects and exposes selected keyspaces.',
    'The vendor gap covers Cassandra; DG-008/DG-009 cover trust and client material, and DG-005 covers the documented driver prerequisite.'),
  s('how-to-connect-to-heroku-postgres.html', ['DG-008', 'DG-GAP-PER-VENDOR-CAPABILITY-001'],
    'File > New > Data Source > PostgreSQL > SSH/SSL and Advanced',
    'Use Heroku Postgres credentials, enable SSL and set the documented non-validating factory before Test Connection.',
    'A PostgreSQL source connects to Heroku; certificate verification is bypassed by that documented option.',
    'This is a vendor/TLS configuration branch, not proof of safe defaults or a new general authentication feature.'),
  s('how-to-connect-to-oracle-with-oci.html', ['DG-004', 'DG-005', 'DG-GAP-PER-VENDOR-CAPABILITY-001'],
    'Drivers > duplicate Oracle > Native Library Path, then New > Oracle',
    'Match Instant Client and JDBC versions, choose TNS/OCI and TNSADMIN alias, enter credentials, then Test Connection.',
    'An Oracle source connects via OCI native libraries.',
    'The existing driver rows cover version and library setup; the vendor gap holds Oracle OCI-specific flow.'),
  s('hsqldb.html', ['DG-GAP-PER-VENDOR-CAPABILITY-001'],
    'File > New > Data Source > HSQLDB',
    'Choose Local Embedded, Local In-memory, Remote or URL-only driver/connection and provide path or host/database; Test Connection.',
    'The chosen HSQLDB source appears in Explorer.',
    'The vendor gap covers these distinct local, temporary and remote connection types; a generic TCP-only row would be incomplete.'),
  s('microsoft-sql-server.html', ['DG-005', 'DG-GAP-PER-VENDOR-CAPABILITY-001'],
    'File > New > Data Source > Microsoft SQL Server',
    'Select Microsoft or jTDS driver, use host/port/database or URL-only settings and authenticate, then Test Connection.',
    'A SQL Server source appears in Explorer.',
    'DG-005 covers the driver choice and the vendor gap covers SQL Server-specific source/auth variants.'),
  s('postgresql.html', ['DG-GAP-PER-VENDOR-CAPABILITY-001'],
    'File > New > Data Source > PostgreSQL',
    'Set host/database or URL-only and select pgpass, user/password or no-auth before Test Connection.',
    'A PostgreSQL source appears in Explorer with selected schemas.',
    'The vendor gap covers PostgreSQL and its pgpass branch; DG-006 only names user/password/no-auth and would not fully represent this page.'),
  s('sqlite.html', ['DG-GAP-PER-VENDOR-CAPABILITY-001'],
    'File > New > Data Source > SQLite, or drag a SQLite file to Database Explorer',
    'Open an existing file, specify a new database-file path, or use a URL-only/WSL path, then Test Connection.',
    'A local SQLite file source is created or opened in Explorer.',
    'The vendor gap covers file-based SQLite source creation and WSL paths, which differ from server connections.')
];

const newCandidates = [
  {
    id: 'DG-REQ-CAND-108-MONGODB-SQL-PREVIEW', sourceSlug: 'sql-for-mongodb.html',
    entry: 'MongoDB or DocumentDB SQL query > Show Translated Script.',
    input: 'Write supported SELECT SQL and request translation; optionally copy or edit the generated JavaScript.',
    result: 'A JavaScript preview appears and can be copied or run.',
    boundary: 'DG-GAP-PER-VENDOR-CAPABILITY-001 covers vendor dialect/execute support but does not specify the translated-script preview and edit action.'
  },
  {
    id: 'DG-REQ-CAND-108-OUTPUT-CONSOLE-CONTROLS', sourceSlug: 'settings-editor-general-output-console.html',
    entry: 'Settings > Editor > General > Output Console.',
    input: 'Choose wrapping, history/buffer limits, encoding and fold/exception patterns.',
    result: 'Output console lines wrap, trim and fold per the saved settings.',
    boundary: 'DG-052 concerns SQL log content and DG-054 concerns result tabs; neither covers generic output-console rendering options.'
  },
  {
    id: 'DG-REQ-CAND-108-TLS-HANDSHAKE-RECOVERY', sourceSlug: 'cannot-connect-to-a-database-because-of-sslhandshakeexception.html',
    entry: 'Data Sources and Drivers > Test Connection > TLS handshake error notification.',
    input: 'Inspect or choose a documented disabled-algorithm override, then retest.',
    result: 'The driver JVM security option changes and the connection is retested.',
    boundary: 'DG-008 covers normal TLS trust/host settings, not the error notification and explicit legacy-protocol recovery choice. The official legacy option is recorded, not endorsed.'
  },
  {
    id: 'DG-REQ-CAND-108-DRIVER-JVM-RUNTIME', sourceSlug: 'driver-is-incompatible-with-the-current-jvm-or-processor-architecture.html',
    entry: 'Data Sources and Drivers > Drivers > Duplicate > Advanced > VM home path.',
    input: 'Choose another Java runtime/version/architecture for the JDBC driver and assign the duplicated driver to a source.',
    result: 'The driver process starts with the selected JVM and can be tested separately from the IDE runtime.',
    boundary: 'DG-005 covers JDBC driver versions and libraries, not a separately selectable driver-process JVM.'
  }
];

const topics = new Map(overlay.topics.map(topic => [topic.slug, topic]));
const validIds = new Set([
  ...requirements.rows.filter(row => row.product === 'DataGrip').map(row => row.id),
  ...inventory.gaps.map(gap => gap.id),
  ...triage.newIndependentCandidates.map(candidate => candidate.id),
  ...prior.flatMap(batch => batch.newCandidates.map(candidate => candidate.id))
]);
const screenSlugs = new Set(screenCandidates.candidates.map(row => new URL(row.officialUrl).pathname.split('/').at(-1)));
const extraSlugs = new Set(extraScreenFlows.rows.map(row => new URL(row.url).pathname.split('/').at(-1)));
const priorSlugs = new Set(prior.flatMap(batch => batch.rows.map(row => row.slug)));
const selectedSlugs = new Set();
for (const item of selections) {
  if (selectedSlugs.has(item.slug)) throw Error(`Duplicate selected topic: ${item.slug}`);
  selectedSlugs.add(item.slug);
  const topic = topics.get(item.slug);
  if (!topic || topic.directRequirementIds.length || topic.screenCandidateIds.length || screenSlugs.has(item.slug) || extraSlugs.has(item.slug) || priorSlugs.has(item.slug)) {
    throw Error(`Selected topic is not a remaining unlinked non-screen topic: ${item.slug}`);
  }
  if ((!item.ids.length && !item.newCandidates.length) || item.ids.some(id => !validIds.has(id))) throw Error(`Unknown or absent requirement/candidate link: ${item.slug}`);
  if (!topic.priorBodyReview?.officialHtmlSha256) throw Error(`No recorded article hash: ${item.slug}`);
  for (const field of ['entry', 'input', 'result', 'finding']) if (!item[field]) throw Error(`Missing ${field}: ${item.slug}`);
}
if (selections.length !== 30) throw Error(`Expected 30 selected topics; got ${selections.length}`);
const candidateIds = new Set();
for (const candidate of newCandidates) {
  if (candidateIds.has(candidate.id) || validIds.has(candidate.id) || !selectedSlugs.has(candidate.sourceSlug)) throw Error(`Duplicate or detached candidate: ${candidate.id}`);
  candidateIds.add(candidate.id);
}
for (const item of selections) for (const id of item.newCandidates) if (!candidateIds.has(id)) throw Error(`Missing candidate definition: ${id}`);
if (newCandidates.some(candidate => !selections.some(item => item.newCandidates.includes(candidate.id)))) throw Error('Unreferenced candidate definition.');

const rows = selections.map(item => {
  const topic = topics.get(item.slug);
  return {
    slug: item.slug, url: topic.url, title: topic.title,
    priorWorkGroup: topic.category.workGroup, priorTriageTarget: topic.triageTarget,
    recordedOfficialHtmlSha256: topic.priorBodyReview.officialHtmlSha256,
    proposedRequirementIds: item.ids, newCandidateIds: item.newCandidates,
    documentedEntry: item.entry, documentedInput: item.input, documentedResult: item.result,
    reviewFinding: item.finding,
    originalInstalledObserved: false, rocketbrainInstalledObserved: false, rocketbrainSourceReassessed: false
  };
});
const priorCount = prior.reduce((sum, batch) => sum + batch.rows.length, 0);
const output = {
  schemaVersion: 1, asOf: '2026-12-05', product: 'DataGrip 2026.3',
  baseOverlay: 'docs/datagrip-official-topic-overlay-20261205.json',
  priorProposals: ['docs/datagrip-requirement-link-proposals-106.json', 'docs/datagrip-requirement-link-proposals-107.json'],
  sourceMethod: 'A third bounded review of 30 remaining official help topics without an exact canonical requirement URL. Official page bodies were reopened; recorded HTML hashes are from the prior census. Original and Rocketbrain installed behavior was not observed.',
  counts: {
    previouslyUnlinkedOfficialTopics: overlay.counts.topicsWithoutDirectRequirementLink,
    priorProposalTopics: priorCount, remainingBeforeThisBatch: overlay.counts.topicsWithoutDirectRequirementLink - priorCount,
    selectedTopics: rows.length, remainingAfterThisBatch: overlay.counts.topicsWithoutDirectRequirementLink - priorCount - rows.length,
    existingRequirementGapOrCandidateLinksProposed: rows.reduce((sum, row) => sum + row.proposedRequirementIds.length, 0),
    newRequirementCandidates: newCandidates.length, originalInstalledObserved: 0, rocketbrainInstalledObserved: 0
  },
  rows,
  newCandidates: newCandidates.map(candidate => ({...candidate, evidenceUrl: topics.get(candidate.sourceSlug).url}))
};

const md = [
  '# DataGrip 공식 문서 요구사항 연결 제안: 세 번째 묶음', '',
  `2026-12-05. 직접 요구사항 URL이 없던 ${output.counts.previouslyUnlinkedOfficialTopics}개 중 앞선 ${priorCount}개를 제외한 ${output.counts.remainingBeforeThisBatch}개에서 30개를 검토했다. 기존 216행 원장이나 설치본 동등성 판정은 바꾸지 않는다.`, '',
  `기존 요구사항·갭·기존 후보 연결 **${output.counts.existingRequirementGapOrCandidateLinksProposed}건**, 새 독립 후보 **${newCandidates.length}건**. 누적 공식 주제 검토는 **${priorCount + rows.length}/${output.counts.previouslyUnlinkedOfficialTopics}개**이고, 원본·Rocketbrain 설치본 입력 관찰은 **0/30**이다.`, '',
  '| 공식 주제 | 제안 연결 | 사용자 흐름과 검토 결과 |', '| --- | --- | --- |',
  ...rows.map(row => `| [${row.title.replace(' | DataGrip Documentation', '').replaceAll('|', '\\|')}](${row.url}) | ${[...row.proposedRequirementIds, ...row.newCandidateIds].join(', ')} | ${row.documentedEntry}; ${row.documentedInput} ${row.documentedResult} ${row.reviewFinding} |`),
  '', '## 새 요구사항 후보', '',
  '| 후보 | 진입·입력·결과 | 기존 범위와 경계 |', '| --- | --- | --- |',
  ...output.newCandidates.map(candidate => `| [${candidate.id}](${candidate.evidenceUrl}) | ${candidate.entry} ${candidate.input} ${candidate.result} | ${candidate.boundary} |`),
  '', '## 분류 정정', '',
  '- [SQL Smart Keys](https://www.jetbrains.com/help/datagrip/2026.3/settings-smart-keys-sql.html)는 이름·열 완성(DG-027/DG-030)이 아니라 기존 DG-NEW-SMART-KEYS의 Enter 입력 동작이다.',
  '- [Output Console](https://www.jetbrains.com/help/datagrip/2026.3/settings-editor-general-output-console.html)는 SQL 로그/결과 탭(DG-052/DG-054)이 아닌 콘솔 표시 설정이다.',
  '- [Editor gutter](https://www.jetbrains.com/help/datagrip/2026.3/editor-gutter.html)의 코드 접기는 기존 DG-NEW-CODE-FOLDING에 연결했다. 앞선 0.107 새 후보는 줄 번호와 아이콘 표시로 좁혔다.',
  '- [SQL for MongoDB](https://www.jetbrains.com/help/datagrip/2026.3/sql-for-mongodb.html)는 MongoDB 연결만이 아니라 SQL을 JavaScript로 변환해 보여 주는 작업을 포함한다.', '',
  '이번 묶음은 공식 문서 본문에 한정된다. 원본 앱·Rocketbrain 설치본의 같은 입력과 결과 비교는 아직 수행되지 않았다. 재생성 검사: `node scripts/build-datagrip-requirement-links-108.mjs --check`.', ''
].join('\n');

const jsonPath = path.join(root, 'docs/datagrip-requirement-link-proposals-108.json');
const mdPath = path.join(root, 'docs/datagrip-requirement-link-proposals-108.md');
const json = JSON.stringify(output, null, 2) + '\n';
if (process.argv.includes('--check')) {
  if (fs.readFileSync(jsonPath, 'utf8') !== json || fs.readFileSync(mdPath, 'utf8') !== md) throw Error('DataGrip 108 proposal differs from deterministic source.');
} else {
  fs.writeFileSync(jsonPath, json);
  fs.writeFileSync(mdPath, md);
}
console.log(JSON.stringify(output.counts));
