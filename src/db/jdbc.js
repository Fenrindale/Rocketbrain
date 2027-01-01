'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { createHash } = require('node:crypto');
const { spawn } = require('node:child_process');
const { Transform } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const { visitJar } = require('../java/signature-compiler');
const { validateQuery } = require('./sql-policy');
const { postgresJdbcUrl, validatePostgreSqlQuery } = require('./postgresql-jdbc');
const { parsePostgreSqlPlanQuery, wirePostgreSqlPlan, normalizePostgreSqlPlan } = require('./postgresql-plan');
const { gridNames, wireGridEdit } = require('./postgresql-grid');
const { isName } = require('./postgresql-names');
const { driverDetails } = require('./connection-test-diagnostics');
const { engineSentence, withEngineSentence, withoutPassword } = require('./jdbc-safe-error');
const { credentialFreeJdbcUrl } = require('./jdbc-url-credentials');
const { firebirdUrlWithCharacterSet } = require('./firebird-jdbc-route');
const { brackets } = require('./table-ddl');
const { wireScope } = require('./schema-scope');
const source = require('./jdbc-worker-source.json');
const sessionSource = require('./jdbc-session-worker-source');

const jarLimit = 64 * 1024 * 1024;
const bundleLimit = 128 * 1024 * 1024;
const maxLibraries = 6;
const outputLimit = 4 * 1024 * 1024;
const protocol = 'RBJDBC1';
const planOperations = new Set(['plan', 'plan-review', 'plan-measure']);
const fail = (code, message) => Object.assign(Error(message), { code: 'ROCKETBRAIN_JDBC_' + code });
const text = (value, maximum) => typeof value === 'string' && Buffer.byteLength(value) <= maximum && !/[\x00-\x1f\x7f]/.test(value);
/** A name as a driver listed it, or nothing where an engine has none. It goes to the worker encoded, so it may hold every other character. */
const listedName = value => typeof value === 'string' && Buffer.byteLength(value) <= 1024 && !value.includes('\0');
const isHash = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const classPattern = /^(?:[A-Za-z_$][A-Za-z0-9_$]*\.)+[A-Za-z_$][A-Za-z0-9_$]*$/;
const localPath = value => text(value, 4096) && path.isAbsolute(value) && !/^\\\\/.test(value);
// Drivers and Java itself write their messages in the language of Windows. The program speaks English; the country stays the user's.
const jvmLanguage = '-Duser.language=en';
/** `more`: what the way of a data source to its server needs (source-tls.js). */
const workerOptions = (more = []) => ['-Xmx256m', '-XX:ActiveProcessorCount=2', jvmLanguage, '-Duser.home=.', '-Djava.io.tmpdir=.', ...more,
  '--class-path', '.', '--source', '25', 'DriverWorker.java'];

async function driverCopy(file, destination, signal) {
  if (!localPath(file) || path.extname(file).toLowerCase() !== '.jar') throw fail('JAR', 'Choose one local JDBC driver JAR.');
  const resolved = await fs.realpath(file);
  if (!localPath(resolved)) throw fail('JAR', 'Choose one local JDBC driver JAR.');
  const handle = await fs.open(resolved, 'r');
  try {
    const info = await handle.stat();
    if (!info.isFile() || !info.size || info.size > jarLimit) throw fail('JAR', 'Choose a JDBC driver JAR of at most 64 MiB.');
    const output = await fs.open(destination, 'wx', 0o600);
    const digest = createHash('sha256');
    let size = 0;
    const meter = new Transform({ transform(chunk, encoding, done) {
      size += chunk.length;
      if (signal?.aborted || size > jarLimit) return done(fail('JAR', 'The JDBC driver copy was cancelled or exceeded 64 MiB.'));
      digest.update(chunk);
      done(null, chunk);
    } });
    try {
      await pipeline(handle.createReadStream(), meter, output.createWriteStream());
      return { sha256: digest.digest('hex'), size };
    } finally { await output.close(); }
  } finally { await handle.close(); }
}

/**
 * Removes the folder of a worker with everything the driver left in it: Derby writes a log, DuckDB unpacks its library there, and a JVM
 * does not remove either. A link is removed, not followed. An answer that is there already must not be lost because a file stays.
 */
const removeWorkerFolder = folder => fs.rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }).catch(() => {});

async function scratch(action) {
  const folder = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'rocketbrain-jdbc-'));
  const driver = path.join(folder, 'driver.jar'), worker = path.join(folder, 'DriverWorker.java');
  const libraries = Array.from({ length: maxLibraries }, (_, index) => path.join(folder, 'library-' + index + '.jar'));
  try { return await action({ folder, driver, worker, libraries }); }
  finally { await removeWorkerFolder(folder); }
}

async function inspect(file, destination, signal, knownClasses) {
  const copied = await driverCopy(file, destination, signal);
  const classes = new Set();
  await visitJar(destination, async (entry, read) => {
    if (signal?.aborted) throw fail('CANCELLED', 'JDBC driver approval cancelled.');
    if (/^META-INF\/MANIFEST\.MF$/i.test(entry.fileName)) {
      if (entry.uncompressedSize > 65536) throw fail('JAR', 'The JDBC archive manifest exceeds 64 KiB.');
      await read();
    }
    const logicalClass = entry.fileName.replace(/^META-INF\/versions\/\d+\//, '');
    if (!logicalClass.endsWith('.class') || logicalClass === 'module-info.class') return;
    if (knownClasses.has(logicalClass)) throw fail('JAR', 'The selected JDBC JARs contain duplicate class definitions.');
    classes.add(logicalClass);
    if (knownClasses.size + classes.size > 60000) throw fail('JAR', 'The JDBC classpath exceeds 60,000 class definitions.');
  }, { allowCaseDistinctClasses: true }).catch(cause => {
    if (cause.code?.startsWith('ROCKETBRAIN_JDBC_')) throw cause;
    throw fail('JAR', 'The selected JDBC artifact is not a supported regular JAR.');
  });
  for (const entry of classes) knownClasses.add(entry);
  return { ...copied, classes };
}

function driverClass(value) {
  if (!text(value, 256) || !classPattern.test(value)) throw fail('CLASS', 'Enter the JDBC driver’s fully qualified Java class name.');
  return value;
}

function classpathFingerprint(driver, artifacts) {
  return createHash('sha256').update(JSON.stringify([driver, ...artifacts.map(item => item.sha256)])).digest('hex');
}

async function inspectClasspath(file, driver, requested, scratchFiles, signal) {
  if (!Array.isArray(requested) || requested.length > maxLibraries) throw fail('JAR', 'Choose at most six explicit JDBC library JARs.');
  const input = [file, ...requested], output = [scratchFiles.driver, ...scratchFiles.libraries];
  const artifacts = [], paths = new Set(), hashes = new Set(), knownClasses = new Set();
  let bytes = 0;
  for (let index = 0; index < input.length; index++) {
    if (!localPath(input[index])) throw fail('JAR', 'Choose a local JDBC driver or library JAR.');
    let jar;
    try { jar = await fs.realpath(input[index]); }
    catch { throw fail('JAR', 'A selected JDBC JAR is unavailable.'); }
    const key = process.platform === 'win32' ? jar.toLowerCase() : jar;
    if (paths.has(key)) throw fail('JAR', 'Choose each JDBC JAR only once.');
    paths.add(key);
    const { sha256, size, classes } = await inspect(jar, output[index], signal, knownClasses);
    if (hashes.has(sha256) || (bytes += size) > bundleLimit) throw fail('JAR', 'The approved JDBC artifacts must be distinct and below 128 MiB combined.');
    hashes.add(sha256);
    if (index === 0 && !classes.has(driver.replaceAll('.', '/') + '.class')) throw fail('CLASS', 'The selected JDBC driver class is missing from the primary JAR.');
    artifacts.push({ jar, sha256, size });
  }
  return artifacts;
}

async function examineJdbcDriver(file, driver, signal, libraries = []) {
  driverClass(driver);
  const artifacts = await scratch(paths => inspectClasspath(file, driver, libraries, paths, signal));
  const [primary, ...additional] = artifacts;
  return { ...primary, driverClass: driver, libraries: additional, classpathFingerprint: classpathFingerprint(driver, artifacts) };
}

/** The same with the paths as they were chosen. The window of Windows gives a small drive letter, a folder may be a link or have a short name, and a
 * data source is found again by the path it was saved with. The contents are compared at every start of the driver. */
async function examineChosenDriver(file, driver, signal, libraries = []) {
  const plan = await examineJdbcDriver(file, driver, signal, libraries);
  return { ...plan, jar: file, libraries: plan.libraries.map((item, index) => ({ ...item, jar: libraries[index] })) };
}

async function javaExecutable(home, purpose = 'JDBC') {
  if (!localPath(home)) throw fail('JAVA', 'Configure an independent Rocketbrain Java JDK for ' + purpose + '.');
  try {
    const root = await fs.realpath(home);
    const descriptor = path.join(root, 'release');
    if ((await fs.stat(descriptor)).size > 65536) throw Error('release descriptor too large');
    const release = await fs.readFile(descriptor, 'utf8');
    const major = Number(/(?:^|\n)JAVA_VERSION="(\d+)/.exec(release)?.[1]);
    if (!Number.isInteger(major) || major < 25 || /JetBrains/i.test(release) || /(?:^|[\\/])(?:JetBrains|jbr)(?:[\\/]|$)/i.test(root)) {
      throw Error('unsupported java distribution');
    }
    for (const name of ['java', 'javac']) {
      if (!(await fs.stat(path.join(root, 'bin', name + (process.platform === 'win32' ? '.exe' : '')))).isFile()) throw Error('JDK is incomplete');
    }
    return { root, executable: path.join(root, 'bin', process.platform === 'win32' ? 'java.exe' : 'java') };
  } catch { throw fail('JAVA', 'Use a complete independent JDK 25 or newer for ' + purpose + '.'); }
}

function credentials(value) {
  if (!text(value?.url, 4096) || !/^jdbc:[a-z][a-z0-9_-]{0,63}:/i.test(value.url) || !text(value.user, 1024) ||
      typeof value.password !== 'string' || Buffer.byteLength(value.password) > 16384 || value.password.includes('\0')) {
    throw fail('CONNECTION', 'Enter a bounded JDBC URL, user name and password.');
  }
  const noAuth = value.authMode === 'no-auth';
  if (noAuth && (value.user !== '' || value.password !== ''))
    throw fail('CONNECTION', 'No auth cannot send a JDBC user name or password.');
  return { url: firebirdUrlWithCharacterSet(value.url), user: value.user, password: value.password, noAuth };
}

/** What the driver said, for the window. A driver may repeat what it was given, so nothing is taken from it where the URL holds a secret. */
function tellerOf({ url, password }, secrets = []) {
  if (!credentialFreeJdbcUrl(url, true)) return () => undefined;
  const hide = [password, ...secrets].map(withoutPassword);
  return (state, number, sentence) => engineSentence(state, number, hide.reduce((said, without) => without(said), sentence));
}

/**
 * Goes the way of a data source to its server, which `credential.via` has (source-network.js), for one connection: { url, options, secrets, explain,
 * release }. `options` are for the Java of the driver, whose folder is `folder`. Without it the driver goes straight to what the URL says.
 */
async function enterWay(via, url, { folder, signal, onLost } = {}) {
  if (!via) return { url, options: [], secrets: [], explain: error => error, release: async () => {} };
  const options = folder ? await via.stage(folder) : [];
  return { options, ...await via.open(url, { signal, onLost }) };
}

function wire(value) { return Buffer.from(String(value), 'utf8').toString('base64'); }
/** The names of a schema besides its tables and views: what a line B says of the kind of one, and the line that ends the list of them. */
const NAME_LISTS = { routines: { kinds: ['FUNCTION', 'PROCEDURE', 'TABLE_FUNCTION'], end: 'V' }, sequences: { kinds: ['SEQUENCE'], end: 'Y' }, types: { kinds: ['TYPE'], end: 'TYPES' },
  synonyms: { kinds: ['SYNONYM'], end: 'SYNONYMS' }, constants: { kinds: ['CONSTANT'], end: 'CONSTANTS' }, packages: { kinds: ['PACKAGE'], end: 'PACKAGES' } };
const LIST_OF = new Map(Object.entries(NAME_LISTS).flatMap(([key, { kinds }]) => kinds.map(kind => [kind, key]))), LIST_ENDS = new Map(Object.entries(NAME_LISTS).map(([key, { end }]) => [end, key]));

const reportOperation = (operation, object) => operation === 'describe' && /^(?:materialized )?view$/iu.test(object?.kind) ? 'describeView' : operation;

function response(output, operation, onDriverLog, tell = () => undefined) {
  const isPlan = planOperations.has(operation);
  const lines = output.trimEnd().split(/\r?\n/);
  const columns = [], rows = [], objects = [], keys = [], links = [], indexes = [], untold = [];
  // The names of the current schema, and then those of each one that was read besides it.
  let lists = new Map(), schema;
  const schemas = [], others = [];
  const checks = [], triggers = new Map(), rules = [], partial = new Set();
  let triggerEvents = 0, viewDefinition, tableComment;
  const identities = new Map();
  const integer = value => typeof value === 'string' && /^-?\d{1,40}$/u.test(value);
  let connection, truncated, schemasTruncated, withoutCurrent, plan, relation, updated, gone = false;
  const listed = key => { if (!lists.has(key)) lists.set(key, { items: [], isPartial: undefined }); return lists.get(key); };
  const names = () => Object.fromEntries([...lists].filter(([, { isPartial }]) => isPartial !== undefined).flatMap(([key, { items, isPartial }]) => [[key, items], [`${key}Truncated`, isPartial]]));
  /** A list that has names and no end was cut off on the way. */
  const isCut = () => [...lists.values()].some(({ items, isPartial }) => items.length && isPartial === undefined);
  /** Takes the name of a line B: { name, type, table, specific, detail }. `detail` is what stands behind the name in Database Explorer. */
  function addName([kind, name, specific, detail, ...more]) {
    const key = LIST_OF.get(kind); if (!key || operation !== 'catalog' && operation !== key || more.length) return false;
    const { items, isPartial } = listed(key);
    if (isPartial !== undefined || items.length >= 5000 || !name || !listedName(name) || specific !== null && (key !== 'routines' || !listedName(specific)) || detail !== undefined && (!detail || !listedName(detail))) return false;
    items.push({ ...(key === 'routines' && (kind === 'TABLE_FUNCTION' ? { type: 'FUNCTION', table: true } : { type: kind })), name, ...(specific && { specific }), ...(detail && { detail }) });
    return true;
  }
  function endNames(key, fields) {
    if (operation !== 'catalog' || fields.length !== 1 || !['true', 'false'].includes(fields[0]) || listed(key).isPartial !== undefined) return false;
    listed(key).isPartial = fields[0] === 'true'; return true;
  }
  let current;
  const ended = () => { if (schema === undefined) current = names(); else others.push({ name: schema, ...names() }); };
  for (const line of lines) {
    const [marker, type, ...encoded] = line.split('\t');
    if (marker !== protocol) throw fail('PROTOCOL', 'The JDBC driver returned an unsupported response.');
    const fields = encoded.map(item => item === '-' ? null : Buffer.from(item, 'base64').toString('utf8'));
    if (type === 'L' && fields.length === 2 && ['mariadb', 'postgresql', 'mysql'].includes(fields[0]) &&
        ['SEVERE', 'WARNING', 'INFO', 'CONFIG', 'FINE', 'FINER', 'FINEST'].includes(fields[1])) {
      try { onDriverLog?.({ provider: fields[0], level: fields[1] }); } catch { }
      continue;
    }
    if (type === 'E' && fields.length === 3 && (fields[0] === null || /^[A-Z0-9]{5}$/.test(fields[0]))) {
      if (fields[0] === 'RB001') throw fail('LIMIT', 'The JDBC result has a column or value above the supported limit.');
      if (fields[0] === 'RB002') throw fail('JAR', 'The JDBC driver bytes changed after approval.');
      if (fields[0] === 'RB003') throw fail('READ_ONLY', 'The JDBC driver did not accept a read-only connection.');
      if (fields[0] === 'RB004') throw fail('CLASS', 'The approved JDBC driver class must be loaded from its primary JAR.');
      if (fields[0] === 'RB005') {
        const problem = fail('CONNECTION', 'The server did not open the database and the schema of this data source. Check that the schema exists, that its name is written as the server keeps it, and that the user may use it.');
        throw withEngineSentence(problem, problem.message);
      }
      if (fields[0] === 'RB006') throw fail('PLAN_SCOPE', 'Estimate a visible ordinary PostgreSQL table with built-in columns and an in-range integer filter. Table policies, inheritance and custom planner expressions are outside this workflow.');
      if (fields[0] === 'RB007') throw fail('GRID_SCOPE', 'Choose an ordinary PostgreSQL table with one integer primary key and supported text or integer cells. Triggers, generated columns, and custom planner expressions are outside this workflow.');
      if (fields[0] === 'RB008') throw fail('GRID_STALE', 'The PostgreSQL row or table changed since review. Reload the grid and review a new edit.');
      if (fields[0] === 'RB009') throw fail('PLAN_STALE', 'The reviewed PostgreSQL relation, query identity or server changed. Prepare a new measurement review.');
      if (fields[0] === 'RB010') throw fail('PLAN_LOCK', 'Measured PostgreSQL plans require scoped MAINTAIN permission, table ownership or equivalent lock privileges.');
      if (fields[0] === 'RB011') throw fail('PLAN_BUSY', 'The PostgreSQL table has a conflicting schema or maintenance lock. Prepare another review when the table is available.');
      if (fields[0] === 'RB013') throw fail('PLAN_NAME', 'Put the names with capital letters outside of A to Z in quotation marks. This database makes small letters of them.');
      if (fields[0] === 'RB012') throw fail('LOG_UNSUPPORTED', 'This JDBC driver logging configuration is unavailable.');
      const [state, number, sentence] = fields;
      if (state === 'JDBC0') {
        const problem = fail('DRIVER', 'The JDBC driver could not be initialized. Check its class and separate dependencies.'), said = tell(null, 0, sentence);
        throw withEngineSentence(problem, said && problem.message + '\n' + said);
      }
      throw withEngineSentence(Object.assign(fail('SERVER', state ? 'The JDBC operation failed (SQLSTATE ' + state + ').' : 'The JDBC operation failed.'),
        driverDetails({ sqlState: state }, connection?.version)), tell(state, Number(number), sentence));
    }
    if (type === 'P' && isPlan && !plan) {
      const [version, relation] = fields;
      const raw = fields.at(-1);
      const reviewed = operation !== 'plan';
      if (!version || !/^\d{1,10}$/u.test(relation || '') || !raw || fields.length !== (reviewed ? 5 : 3) ||
          reviewed && (!isHash(fields[2]) || !fields[3]?.startsWith('SELECT ') || fields[3].length > 8192)) {
        throw fail('PROTOCOL', 'The JDBC driver returned an invalid reviewed plan response.');
      }
      plan = { version, relation, raw, ...(reviewed && { scopeFingerprint: fields[2], executionSql: fields[3] }) };
    } else if (type === 'G' && operation === 'grid-read' && relation === undefined && fields.length === 1 && /^\d{1,10}$/.test(fields[0])) {
      [relation] = fields;
    } else if (type === 'F' && operation === 'grid-read' && relation && columns.length < 128 && !rows.length && fields.length === 5) {
      const [name, type, nullable, number, typeModifier] = fields;
      if (!isName(name) || !['int2', 'int4', 'int8', 'text', 'varchar'].includes(type) ||
          !['true', 'false'].includes(nullable) || !/^\d{1,4}$/.test(number) || !/^-?\d{1,9}$/.test(typeModifier)) {
        throw fail('PROTOCOL', 'The PostgreSQL grid metadata is invalid.');
      }
      columns.push({ name, type, nullable: nullable === 'true', number: Number(number), typeModifier: Number(typeModifier) });
    } else if (type === 'R' && operation === 'grid-read' && rows.length < 100 && columns.length >= 2 &&
        fields.length === columns.length + 1 && /^\d{1,10}$/.test(fields[0]) && /^-?\d{1,19}$/.test(fields[1])) {
      const [version, ...values] = fields;
      rows.push({ version, values });
    } else if (type === 'U' && operation === 'grid-update' && !updated && fields.length === 2 && /^-?\d{1,19}$/.test(fields[0])) {
      updated = { identity: fields[0], value: fields[1], committed: true };
    } else if (type === 'I' && operation === 'catalog' && fields.length === 8) {
      const [product, version, driver, driverVersion, catalog, schema, fold, mark] = fields;
      connection = { product, version, driver, driverVersion, catalog, schema, names: namesFrom(fold, mark) };
    } else if (type === 'S' && operation === 'catalog' && connection && schemasTruncated === undefined && fields.length === 1 && fields[0] && listedName(fields[0]) && schemas.length < 2000) {
      schemas.push(fields[0]);
    } else if (type === 'SCHEMAS' && operation === 'catalog' && fields.length === 2 && fields.every(field => ['true', 'false'].includes(field)) && schemasTruncated === undefined) {
      schemasTruncated = fields[0] === 'true';
      withoutCurrent = fields[1] === 'false';
    } else if (type === 'W' && operation === 'catalog' && fields.length === 1 && schemas.includes(fields[0]) && others.length < 200 && !isCut()) {
      ended();
      [schema] = fields;
      lists = new Map();
    } else if (type === 'T' && operation === 'catalog' && (fields.length === 4 || fields.length === 5 && fields[4]?.length <= 1000) && objects.length < 5000) {
      const [catalog, schema, name, kind, comment] = fields;
      objects.push({ catalog, schema, name, kind, ...(comment && { comment }) });
    } else if (type === 'B' ? addName(fields) : LIST_ENDS.has(type) && endNames(LIST_ENDS.get(type), fields)) {
      // The name or the end of its list is kept already.
    } else if (type === 'C' && ['query', 'describe'].includes(operation) && fields.length === 6 && columns.length < (operation === 'query' ? 250 : 5000)) {
      const [name, jdbcType, typeName, nullable, precision, scale] = fields;
      columns.push({ name, jdbcType: Number(jdbcType), typeName, nullable: nullable === '1' || nullable === 'YES' ? true :
        nullable === '0' || nullable === 'NO' ? false : null,
      precision: precision === null ? null : Number(precision), scale: scale === null ? null : Number(scale) });
    } else if (type === 'A' && operation === 'describe' && columns.length && fields.length === 4) {
      const [comment, defaultValue, autoIncrement, generated] = fields;
      // The driver of Firebird says both of a column that numbers itself.
      Object.assign(columns.at(-1), { ...(comment && { comment }), ...(defaultValue && { defaultValue: defaultValue.trim() }),
        ...(autoIncrement === 'YES' ? { autoIncrement: true } : generated === 'YES' && { generated: true }) });
    } else if (type === 'IDENTITY' && operation === 'describe' && fields.length === 7 && listedName(fields[0]) &&
        !identities.has(fields[0]) && identities.size < columns.length && ['ALWAYS', 'BY DEFAULT'].includes(fields[1]) &&
        integer(fields[2]) && integer(fields[3]) && !/^-?0+$/u.test(fields[3]) && ['YES', 'NO'].includes(fields[6]) &&
        (fields[4] === null && fields[5] === null || integer(fields[4]) && integer(fields[5]))) {
      const [name, mode, start, increment, min, max, cycle] = fields;
      identities.set(name, { mode, start, increment, min, max, cycle: cycle === 'YES' });
    } else if (type === 'COMMENT' && operation === 'describe' && fields.length === 1 && tableComment === undefined &&
        fields[0] && Buffer.byteLength(fields[0]) <= 65536 && !fields[0].includes('\0')) tableComment = fields[0];
    else if (type === 'K' && operation === 'describe' && fields.length === 3) keys.push(fields);
    else if (type === 'X' && operation === 'describe' && fields.length === 8) links.push(fields);
    else if (type === 'N' && operation === 'describe' && fields.length === 4) indexes.push(fields);
    else if (type === 'VIEW' && operation === 'describe' && viewDefinition === undefined && fields.length === 1 &&
        fields[0]?.trim() && Buffer.byteLength(fields[0]) <= 65536) viewDefinition = fields[0];
    else if (type === 'CHECK' && operation === 'describe' && checks.length < 500 && fields.length === 2 &&
        (fields[0] === null || listedName(fields[0])) && fields[1]?.trim() && Buffer.byteLength(fields[1]) <= 65536) {
      const [name, value] = fields, expression = value.trim();
      // PostgreSQL, DuckDB and Firebird include the keyword. Keep any suffix such as NO INHERIT.
      const text = /^check\s*\(/iu.test(expression) ? expression.replace(/^check\s*/iu, '') : brackets(expression);
      checks.push({ name, number: checks.length + 1, text });
    } else if (type === 'TRIGGER' && operation === 'describe' && triggerEvents < 500 && fields.length === 3 &&
        fields[0] && fields.every(listedName) && fields[1].trim() && fields[2].trim()) {
      const [name, timing, event] = fields;
      ++triggerEvents;
      if (!triggers.has(name)) triggers.set(name, { name, timing: timing.trim().toLowerCase(), events: new Set() });
      triggers.get(name).events.add(event.trim().toLowerCase());
    } else if (type === 'PARTIAL' && operation === 'describe' && fields.length === 1 && ['checks', 'triggers', 'rules', 'comments'].includes(fields[0])) partial.add(fields[0]);
    else if (type === 'RULE' && operation === 'describe' && rules.length < 500 && fields.length === 3 && fields[0] && fields.every(listedName)) rules.push({ name: fields[0], when: fields[1], event: fields[2] });
    else if (operation === 'describe' && fields.length === 2 && (['U', 'Q', 'J'].includes(type) ||
      type === 'GENERATION' && ['virtual', 'unknown'].includes(fields[1]))) untold.push([type, ...fields]);
    else if (type === 'G' && operation === 'describe' && fields.length === 1 && !columns.length) gone = true;
    else if (type === 'R' && operation === 'query' && rows.length < 500 && fields.length === columns.length) rows.push(fields);
    else if (type === 'D' && !isPlan && operation !== 'grid-update' && fields.length === 1 && ['true', 'false'].includes(fields[0]) &&
        truncated === undefined) truncated = fields[0] === 'true';
    else throw fail('PROTOCOL', 'The JDBC driver returned an unsupported response.');
  }
  const incomplete = isPlan ? !plan : operation === 'grid-update' ? !updated :
    truncated === undefined || operation === 'catalog' && (!connection || isCut() || schemas.length && schemasTruncated === undefined) || operation === 'query' && !columns.length ||
      operation === 'grid-read' && (!relation || columns.length < 2);
  if (incomplete) {
    throw fail('PROTOCOL', 'The JDBC driver response is incomplete.');
  }
  if (isPlan) return plan;
  if (operation === 'grid-update') return updated;
  if (operation === 'grid-read') return { relation, columns, rows, truncated };
  if (operation === 'catalog') {
    ended();
    return { connection, objects, truncated, ...current, ...(schemasTruncated !== undefined && { schemas, schemasTruncated }), ...(withoutCurrent && { withoutCurrent }), ...(others.length && { others }) };
  }
  if (Object.hasOwn(NAME_LISTS, operation)) return { [operation]: listed(operation).items, truncated };
  if (operation === 'query') return { columns, rows, truncated };
  const parts = constraints(keys, links, indexes);
  if (tableComment !== undefined && !gone) parts.comment = tableComment;
  for (const column of columns) if (column.autoIncrement && identities.has(column.name)) column.identity = identities.get(column.name);
  if (viewDefinition !== undefined && !gone) parts.viewDefinition = viewDefinition;
  for (const [type, name, told] of untold) {
    const column = columns.find(item => item.name === name), index = parts.indexes.find(item => item.name === name);
    if (type === 'Q' && column) Object.assign(column, { generated: true, defaultValue: told ?? undefined });
    if (type === 'GENERATION' && column?.generated) column.generation = told;
    if (type === 'J' && index) index.definition = told;
    // The columns of a key have no direction.
    if (type === 'U' && index) parts.keys.push({ name: told, primary: false, columns: index.columns.map(column => column.replace(/ desc$/u, '')), index: name });
  }
  if (checks.length) parts.checks = checks;
  if (rules.length) parts.rules = rules;
  if (triggers.size) parts.triggers = [...triggers.values()].map(({ name, timing, events }) => ({ name, event: `${timing} ${[...events].join(' or ')}` }));
  for (const key of partial) parts[`${key}Truncated`] = true;
  return { columns, ...parts, truncated, ...(gone && { gone }) };
}

/** How a connection takes a name without quotes, as src/db/grid-statements.js asks for it: { fold: 'upper' | 'lower' | 'any' | 'none', mark }. */
const namesFrom = (fold, mark) => ({ fold: ['upper', 'lower', 'any'].includes(fold) ? fold : 'none', mark: (mark ?? '"').trim() });

// What happens to a row when the one it refers to is changed or deleted (java.sql.DatabaseMetaData.importedKey…). The others change nothing.
const RULES = { 0: 'cascade', 2: 'set null', 4: 'set default' };

/** The rows of a driver, one for each column, as the keys, foreign keys and indexes of a table. */
function constraints(keys, links, indexes) {
  const bySequence = (one, other) => Number(one[0]) - Number(other[0]), found = { keys: [], foreignKeys: [], indexes: [] };
  if (keys.length) found.keys.push({ name: keys[0][1] || null, primary: true, columns: [...keys].sort(bySequence).map(([, , column]) => column) });
  for (const [sequence, name, schema, table, column, referenced, onUpdate, onDelete] of links) {
    let link = found.foreignKeys.at(-1);
    // A driver without names starts every key with its first column.
    if (!link || Number(sequence) === 1 || link.name !== (name || null)) found.foreignKeys.push(link = { name: name || null, schema: schema || undefined, table, columns: [], referenced: [],
      ...(RULES[onUpdate] && { onUpdate: RULES[onUpdate] }), ...(RULES[onDelete] && { onDelete: RULES[onDelete] }) });
    link.columns.push(column); link.referenced.push(referenced);
  }
  for (const [name, unique, column, where] of indexes) {
    let index = found.indexes.find(item => item.name === name);
    if (!index) found.indexes.push(index = { name, unique: unique === 'true', columns: [], where: where || '' });
    index.columns.push(column);
  }
  return found;
}

/** The answer of a reader that ran in a console process, checked like the answer of the one-shot worker. */
const readReport = (lines, operation) => response(lines.map(([tag, ...fields]) => [protocol, tag, ...fields.map(field => field === null ? '-' : wire(field))].join('\t')).join('\n'), operation);

function execute(java, operation, directory, args, signal, onDriverLog, tell, options) {
  if (signal?.aborted) return Promise.reject(fail('CANCELLED', 'JDBC operation cancelled.'));
  const allowed = new Set(['SYSTEMROOT', 'WINDIR', 'TEMP', 'TMP', 'TMPDIR', 'LANG', 'LC_ALL']);
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => allowed.has(name.toUpperCase())));
  const child = spawn(java.executable, workerOptions(options), { cwd: directory, windowsHide: true, shell: false,
    env, stdio: ['pipe', 'pipe', 'ignore'] });
  const parts = [];
  let bytes = 0, interrupted, grace;
  const stop = reason => {
    if (interrupted) return;
    interrupted = reason;
    try { child.stdin.write('CANCEL\n'); } catch { }
    grace = setTimeout(() => child.kill('SIGKILL'), 700);
    grace.unref();
  };
  const cancel = () => stop(fail('CANCELLED', 'JDBC operation cancelled.'));
  signal?.addEventListener('abort', cancel, { once: true });
  const timer = setTimeout(() => stop(fail('TIMEOUT', 'The JDBC operation reached its time limit.')), 18000);
  timer.unref();
  return new Promise((resolve, reject) => {
    child.stdin.on('error', () => {});
    child.stdout.on('data', chunk => {
      bytes += chunk.length;
      if (bytes > outputLimit) stop(fail('LIMIT', 'The JDBC output exceeded 4 MiB. Select fewer columns or rows.'));
      else parts.push(chunk);
    });
    child.once('error', () => reject(fail('JAVA', 'The independent JDBC JVM could not start.')));
    child.once('close', code => {
      if (interrupted) return reject(interrupted);
      try {
        const result = response(Buffer.concat(parts).toString('utf8'), operation, onDriverLog, tell);
        if (code) throw fail('DRIVER', 'The JDBC JVM did not complete this operation.');
        resolve(result);
      } catch (cause) { reject(cause); }
    });
    child.stdin.write(protocol + '\n' + args.map(wire).join('\n') + '\n');
  }).finally(() => { clearTimeout(timer); clearTimeout(grace); signal?.removeEventListener('abort', cancel); });
}

async function awaitSessionExit(child, termination, graceMs = 5000) {
  let killTimer, limitTimer;
  try {
    killTimer = setTimeout(() => child.kill('SIGKILL'), graceMs);
    await Promise.race([termination, new Promise((_, reject) => {
      limitTimer = setTimeout(() => reject(fail('TIMEOUT', 'The JDBC session did not stop.')), graceMs + 3000);
    })]);
  } finally { clearTimeout(killTimer); clearTimeout(limitTimer); }
}

// What a row of the tree asks: all of one table, by names in the quotation marks of its engine. Nothing in them ends them, while the check of a
// statement would find functions, words that write and escapes in a name. In MySQL and ClickHouse a backslash is an escape there as well. The
// statement for Oracle has marks only where it needs them (oracle-read-query.js).
const wholeTable = name => new RegExp(`^SELECT \\* FROM (?:${name}\\.)?${name}(?: LIMIT \\d{1,6})?$`, 'u');
const wholeTables = [[/^jdbc:(?:h2|hsqldb|derby|firebird(?:sql)?|postgresql):/iu, wholeTable('"(?:[^"\\0]|"")+"')], [/^jdbc:sqlserver:/iu, wholeTable('\\[(?:[^\\]\\0]|\\]\\])+\\]')],
  [/^jdbc:oracle:/iu, wholeTable('(?:"[^"\\0]+"|[A-Z][A-Z0-9_]*)')]];
const readsWholeTable = (url, sql) => typeof sql === 'string' && Buffer.byteLength(sql) <= 8192 && wholeTables.some(([engine, statement]) => engine.test(url) && statement.test(sql));

/** Database Explorer sends reading statements only. */
function reportQuery(url, sql) {
  if (readsWholeTable(url, sql)) return;
  if (/^jdbc:postgresql:/iu.test(url)) validatePostgreSqlQuery(sql);
  else validateQuery(sql, { readOnly: true, allowOptimizerHints: false });
}

async function runJdbc({ javaHome, profile, credential, operation, sql = '', object = {}, scope, grid, planApproval,
  maxRows = 200, signal, logLevel = '', onDriverLog }) {
  const isPlan = planOperations.has(operation);
  if (!isPlan && !['catalog', 'describe', 'query', 'grid-read', 'grid-update'].includes(operation)) {
    throw fail('OPERATION', 'Select a supported JDBC operation.');
  }
  if (!Number.isInteger(maxRows) || maxRows < 1 || maxRows > 500) throw fail('LIMIT', 'Choose a JDBC result size between one and 500 rows.');
  if (!isHash(profile?.sha256)) throw fail('JAR', 'Review the JDBC driver and its exact SHA-256 before connecting.');
  const driver = driverClass(profile.driverClass);
  if (logLevel && (!['INFO', 'FINE', 'FINEST'].includes(logLevel) ||
      !['org.mariadb.jdbc.Driver', 'org.postgresql.Driver', 'com.mysql.cj.jdbc.Driver'].includes(driver))) {
    throw fail('LOG_UNSUPPORTED', 'Select a supported JDBC driver and log level.');
  }
  if (logLevel && driver === 'org.mariadb.jdbc.Driver' && profile.libraries?.length) {
    throw fail('LOG_UNSUPPORTED', 'MariaDB JUL capture requires the approved driver without extra logging libraries.');
  }
  const auth = credentials(profile.postgresql ? { ...credential, url: postgresJdbcUrl(profile.postgresql) } : credential);
  if (logLevel && driver === 'com.mysql.cj.jdbc.Driver' &&
      /(?:[?;&])(?:logger|profileSQL|traceProtocol)=/iu.test(auth.url)) {
    throw fail('LOG_UNSUPPORTED', 'Remove conflicting JDBC URL logging properties before enabling managed driver logging.');
  }
  if (operation === 'query') reportQuery(auth.url, sql);
  if (isPlan && (!profile.postgresql || driver !== 'org.postgresql.Driver')) {
    throw fail('PLAN_SCOPE', 'Open an approved PostgreSQL JDBC profile to estimate a plan.');
  }
  const request = isPlan ? parsePostgreSqlPlanQuery(sql, profile.postgresql.schema) : null;
  const measured = operation === 'plan-measure';
  if (measured && (!isHash(planApproval?.scopeFingerprint) || !/^\d{1,10}$/u.test(planApproval?.relation || '') ||
      planApproval.canonicalSql !== request.canonicalSql)) throw fail('PLAN_STALE', 'Review the exact PostgreSQL SELECT before measurement.');
  const gridRoute = ['grid-read', 'grid-update'].includes(operation) ? gridNames(profile, grid?.table) : null;
  const asked = request && wirePostgreSqlPlan(request, measured ? planApproval : undefined);
  const names = request ? [request.schema, request.table, asked.columns] : gridRoute ? [gridRoute.schema, gridRoute.table, grid.column?.name || ''] :
    [object.catalog ?? '', object.schema ?? '', object.name ?? ''];
  if (!request && (names.some(name => !listedName(name)) || operation === 'describe' && !names[2])) {
    throw fail('OBJECT', 'Choose an observed JDBC table or view.');
  }
  const payload = request ? asked.payload : operation === 'grid-update' ? wireGridEdit(grid) : operation === 'catalog' ? wireScope(scope) : sql;
  const java = await javaExecutable(javaHome);
  const approved = [profile, ...(Array.isArray(profile.libraries) ? profile.libraries : [])];
  return scratch(async paths => {
    const observed = await inspectClasspath(profile.jar, driver, approved.slice(1).map(item => item.jar), paths, signal);
    if (observed.some((item, index) => item.sha256 !== approved[index].sha256) ||
        profile.classpathFingerprint && classpathFingerprint(driver, observed) !== profile.classpathFingerprint) {
      throw fail('JAR', 'The JDBC JAR bytes changed. Review the driver version before launching it.');
    }
    await fs.writeFile(paths.worker, source, { flag: 'wx', mode: 0o600 });
    const way = await enterWay(credential?.via, auth.url, { folder: paths.folder, signal });
    let result;
    try {
      result = await execute(java, operation, paths.folder, [profile.sha256, driver, way.url, auth.user, auth.password, reportOperation(operation, object),
        payload, ...names,
        maxRows, approved.length - 1, ...approved.slice(1).map(item => item.sha256),
        profile.postgresql?.database || '', profile.postgresql?.schema || '', logLevel,
        auth.noAuth ? '1' : '0'], signal, onDriverLog, tellerOf(auth, way.secrets), way.options);
    } catch (error) { throw way.explain(error); }
    finally { await way.release(); }
    return request ? normalizePostgreSqlPlan({ ...result, database: profile.postgresql.database, request, measured }) : result;
  });
}

// A session owns exactly one JVM and JDBC connection. Requests are serialized
// and bounded. Transactional drivers are rolled back before the next request;
// ClickHouse is auto-commit only and requires a least-privilege database account.
async function openJdbcSession({ javaHome, profile, credential, scope, signal }) {
  if (signal?.aborted) throw fail('CANCELLED', 'JDBC connection cancelled.');
  if (!isHash(profile?.sha256)) throw fail('JAR', 'Review the JDBC driver and its exact SHA-256 before connecting.');
  const driver = driverClass(profile.driverClass);
  const auth = credentials(credential);
  const java = await javaExecutable(javaHome);
  const approved = [profile, ...(Array.isArray(profile.libraries) ? profile.libraries : [])];
  const root = await fs.realpath(os.tmpdir());
  const folder = await fs.mkdtemp(path.join(root, 'rocketbrain-jdbc-session-'));
  const files = { folder, driver: path.join(folder, 'driver.jar'),
    worker: path.join(folder, 'DriverWorker.java'),
    libraries: Array.from({ length: maxLibraries }, (_, index) => path.join(folder, 'library-' + index + '.jar')) };
  let child, termination, clean = false, way, wayLost;
  const cleanup = async () => { if (clean) return; clean = true; await way?.release(); await removeWorkerFolder(folder); };
  try {
    const observed = await inspectClasspath(profile.jar, driver,
      approved.slice(1).map(item => item.jar), files, signal);
    if (observed.some((item, index) => item.sha256 !== approved[index].sha256) ||
        profile.classpathFingerprint && classpathFingerprint(driver, observed) !== profile.classpathFingerprint) {
      throw fail('JAR', 'The JDBC JAR bytes changed. Review the driver version before launching it.');
    }
    await fs.writeFile(files.worker, sessionSource, { flag: 'wx', mode: 0o600 });
    const allowed = new Set(['SYSTEMROOT', 'WINDIR', 'TEMP', 'TMP', 'TMPDIR', 'LANG', 'LC_ALL']);
    const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => allowed.has(name.toUpperCase())));
    way = await enterWay(credential?.via, auth.url, { folder, signal, onLost: error => wayLost?.(error) });
    const tell = tellerOf(auth, way.secrets);
    child = spawn(java.executable, workerOptions(way.options), { cwd: folder, windowsHide: true, shell: false, env, stdio: ['pipe', 'pipe', 'ignore'] });
    let output = '', active, stopped = false, failure, tail = Promise.resolve();
    termination = new Promise(resolve => {
      child.once('error', () => { failure = fail('JAVA', 'The independent JDBC JVM could not start.');
        if (active) active.reject(failure); });
      child.once('close', code => { stopped = true;
        failure ??= fail('DRIVER', 'The JDBC session closed before the operation completed.');
        if (active) active.reject(failure);
        resolve(code); });
    });
    const stop = reason => {
      failure ??= reason;
      if (active) active.reject(reason);
      if (!stopped) child.kill('SIGKILL');
    };
    wayLost = stop;
    child.stdin.on('error', () => {});
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', chunk => {
      output += chunk;
      if (Buffer.byteLength(output) > outputLimit) {
        stop(fail('LIMIT', 'The JDBC output exceeded 4 MiB. Select fewer columns or rows.'));
        return;
      }
      for (let newline; (newline = output.indexOf('\n')) >= 0;) {
        const line = output.slice(0, newline).replace(/\r$/, '');
        output = output.slice(newline + 1);
        if (!active) { stop(fail('PROTOCOL', 'The JDBC worker sent an unsolicited response.')); return; }
        active.lines.push(line);
        active.bytes += Buffer.byteLength(line) + 1;
        if (active.bytes > outputLimit) {
          stop(fail('LIMIT', 'The JDBC output exceeded 4 MiB. Select fewer columns or rows.'));
          return;
        }
        const [marker, type] = line.split('\t', 2);
        if (marker !== protocol) { stop(fail('PROTOCOL', 'The JDBC worker returned an unsupported response.')); return; }
        if (type === 'D' || type === 'E') {
          const pending = active; active = undefined;
          try { pending.resolve(response(pending.lines.join('\n'), pending.operation, undefined, tell)); }
          catch (cause) { pending.reject(cause); }
        }
      }
    });
    const frame = (operation, lines, abort) => new Promise((resolve, reject) => {
      if (stopped || failure) return reject(failure || fail('DRIVER', 'The JDBC session is closed.'));
      if (abort?.aborted) return reject(fail('CANCELLED', 'JDBC operation cancelled.'));
      let timer;
      const onAbort = () => stop(fail('CANCELLED', 'JDBC operation cancelled.'));
      const settle = result => { clearTimeout(timer); abort?.removeEventListener('abort', onAbort); resolve(result); };
      const refuse = reason => { clearTimeout(timer); abort?.removeEventListener('abort', onAbort); reject(reason); };
      active = { operation, lines: [], bytes: 0, resolve: settle, reject: refuse };
      abort?.addEventListener('abort', onAbort, { once: true });
      timer = setTimeout(() => stop(fail('TIMEOUT', 'The JDBC operation reached its time limit.')), 18000);
      timer.unref();
      child.stdin.write(lines.join('\n') + '\n');
    });
    const opening = [ 'RBJDBCSESSION1', profile.sha256, driver, way.url, auth.user, auth.password,
      auth.noAuth ? '1' : '0',
      approved.length - 1, ...approved.slice(1).map(item => item.sha256), wireScope(scope) ];
    const catalog = await frame('catalog', [opening[0], ...opening.slice(1).map(wire)], signal);
    let closing = false, closingPromise;
    const session = {
      catalog,
      /** Whether nothing answers here any more, since the process or its connection ended. */
      ended: () => stopped || Boolean(failure),
      run({ operation, sql = '', object = {}, scope: asked, maxRows = 200, signal: requestSignal } = {}) {
        if (closing) return Promise.reject(fail('DRIVER', 'The JDBC session is closed.'));
        if (!['catalog', 'describe', 'query'].includes(operation)) return Promise.reject(fail('OPERATION', 'Select a supported JDBC operation.'));
        if (!Number.isInteger(maxRows) || maxRows < 1 || maxRows > 500) return Promise.reject(fail('LIMIT', 'Choose a JDBC result size between one and 500 rows.'));
        if (operation === 'query') {
          try { if (!readsWholeTable(auth.url, sql)) validateQuery(sql, { readOnly: true, allowOptimizerHints: false }); }
          catch (cause) { return Promise.reject(cause); }
        }
        if (operation === 'describe' &&
            [object.catalog ?? '', object.schema ?? '', object.name ?? ''].some(value => !listedName(value))) {
          return Promise.reject(fail('OBJECT', 'Choose an observed JDBC table or view.'));
        }
        const fields = operation === 'query' ? [sql, maxRows] : operation === 'describe' ?
          [object.catalog ?? '', object.schema ?? '', object.name ?? ''] : [wireScope(asked)];
        const request = [reportOperation(operation, object), ...fields.map(wire)];
        const job = tail.then(() => frame(operation, request, requestSignal));
        tail = job.catch(() => {});
        return job;
      },
      close() {
        if (closingPromise) return closingPromise;
        closing = true;
        closingPromise = (async () => {
          try {
            await tail;
            if (!stopped) child.stdin.end('close\n');
            await awaitSessionExit(child, termination);
          } finally { await cleanup(); }
        })();
        return closingPromise;
      }
    };
    return session;
  } catch (cause) {
    if (child) {
      child.kill('SIGKILL');
      await awaitSessionExit(child, termination, 1000).catch(() => {});
    }
    const told = way ? way.explain(cause) : cause;
    await cleanup();
    throw told;
  }
}

module.exports = { listedName, examineChosenDriver, examineJdbcDriver, runJdbc, openJdbcSession, namesFrom, readReport, reportQuery, inspectClasspath, credentials, enterWay, classpathFingerprint, maxLibraries, javaExecutable,
  jvmLanguage, removeWorkerFolder, reportOperation, copyJdbcDriverArtifact: driverCopy };
