'use strict';

// What a console knows of a column: whether a row has to give its value, whether it counts by itself and whether it is calculated. The inspections of INSERT stand on it, and
// a fact that nobody told must not look like "it has none".

const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { LiveConsoleService } = require('../src/db/live/console-service');
const { createJdbcSource } = require('../src/db/live/jdbc-source');
const { take } = require('../src/db/live/jdbc-process');
const { createSqliteSource } = require('../src/db/live/sqlite-source');
const { createMetadataCache, storageKey } = require('../src/db/metadata-cache');
const { createSourceContents } = require('../src/db/source-contents');
const { inspectSql } = require('../src/inspections/sql');
const { catalogFor } = require('../src/inspections/sql-live');

const NEEDS = 'SqlInsertValuesInspection', GENERATED = 'SqlInsertIntoGeneratedColumnInspection';
/** What the inspections of INSERT say with a catalog: their messages. */
const said = (catalog, dialect, sql, ...ids) => inspectSql(sql, { dialect, catalog: catalogFor(catalog, dialect), tools: Object.fromEntries((ids.length ? ids : [NEEDS]).map(id => [id, { on: true, options: {} }])) }).map(problem => problem.message);
const facts = table => Object.fromEntries(table.columns.map(({ name, defaultValue, autoIncrement, generated }) => [name, [defaultValue, autoIncrement, generated]]));
/** A folder for one test. `closing`: what has to end before the folder can go. */
function temporary(t) { const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-column-facts-')), closing = []; t.after(async () => { for (const close of closing) await close(); fs.rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }); return { folder, closing }; }

/** A console whose driver names these columns of the table crate, each { name, nullable, standard, counts, generated } in the words of JDBC. The reader of the worker's lines is the real one. */
function consoleOf(t, dialect, columns, others = []) {
  const answer = {}; for (const { name, type = 'int', nullable = 'NO', standard = null, counts = 'NO', generated = 'NO', unread = null } of columns) take(answer, 'F', [null, 'shop', 'crate', name, '4', type, '10', '0', nullable, standard, counts, generated, unread]);
  take(answer, 'T', [null, 'shop', 'crate', 'TABLE', '']); for (const [name, kind] of others) take(answer, 'T', [null, 'shop', name, kind, '']);
  const connection = { server: { version: '1' }, state: () => ({ open: true, autocommit: true, inTransaction: false, catalog: null, schema: 'shop' }), closed: () => false, onClose() {}, close: async () => {},
    tables: async () => ({ tables: answer.tables, truncated: false }), columns: async () => ({ columns: answer.columns, truncated: false }) };
  const service = new LiveConsoleService({ dialect, engine: dialect, switches: 'schema', connect: async () => connection, close: async () => {} }); t.after(() => service.dispose());
  return service;
}

test('a console on SQLite: the column without a default has to get a value, the one that is calculated must not', async t => {
  const { folder, closing } = temporary(t), file = path.join(folder, 'crates.sqlite'), db = new DatabaseSync(file);
  db.exec('CREATE TABLE crate (id INTEGER PRIMARY KEY AUTOINCREMENT, label TEXT NOT NULL, weight REAL NOT NULL DEFAULT 1.5, twice REAL GENERATED ALWAYS AS (weight * 2)); CREATE TABLE pair (one INTEGER, two TEXT NOT NULL, PRIMARY KEY (one, two))'); db.close();
  const service = new LiveConsoleService(createSqliteSource({ file })); closing.push(() => service.dispose());
  const catalog = await service.metadata(), [crate, pair] = ['crate', 'pair'].map(name => catalog.tables.find(table => table.name === name));
  // The list of all tables does not say of a whole number that is the key whether it has the word AUTOINCREMENT; the question about one table does.
  assert.deepEqual(facts(crate), { id: [undefined, undefined, false], label: [null, false, false], weight: ['1.5', false, false], twice: [null, false, true] });
  assert.deepEqual(facts(pair).two, [null, false, false]);
  assert.deepEqual(facts({ columns: (await service.columnsOf(['crate'])).get('crate') }).id, [null, true, false]);
  assert.match(said(catalog, 'sqlite', 'INSERT INTO crate (weight) VALUES (2);')[0], /\blabel\b/u);
  assert.deepEqual(said(catalog, 'sqlite', "INSERT INTO crate (label) VALUES ('pears');"), [], 'neither the key nor the default is asked for');
});

test('a console with a driver: what the driver says of a column reaches the inspections', async t => {
  const service = consoleOf(t, 'postgresql', [{ name: 'id', standard: "nextval('crate_id_seq'::regclass)", counts: 'YES' }, { name: 'number', counts: 'YES' }, { name: 'label' }, { name: 'weight', standard: '1' }, { name: 'twice', generated: 'YES' }, { name: 'note', nullable: 'YES' }]);
  const catalog = await service.metadata(), [crate] = catalog.tables;
  assert.deepEqual(facts(crate), { id: ["nextval('crate_id_seq'::regclass)", true, false], number: [null, true, false], label: [null, false, false], weight: ['1', false, false], twice: [null, false, true], note: [null, false, false] });
  const [message, ...more] = said(catalog, 'postgresql', "INSERT INTO crate (note) VALUES ('x');"); assert.match(message, /\blabel\b/u); assert.doesNotMatch(message, /\b(?:id|number|weight|twice)\b/u); assert.deepEqual(more, []);
  assert.deepEqual(said(catalog, 'postgresql', "INSERT INTO crate (label) VALUES ('x');"), []);
  assert.match(said(catalog, 'postgresql', "INSERT INTO crate (label, twice) VALUES ('x', 2);", GENERATED)[0], /\btwice\b/u);
  assert.deepEqual([...(await service.columnsOf(['crate'])).get('crate')], crate.columns, 'one table that is asked for later tells the same');
});

test('a console with a driver: what the driver leaves open is not told, and no column is asked for that may fill itself', async t => {
  for (const [column, expected] of [[{ name: 'label', counts: '' }, [undefined, undefined, false]], [{ name: 'label', generated: '' }, [undefined, false, undefined]], [{ name: 'label', counts: null, generated: null }, [undefined, undefined, undefined]],
    [{ name: 'label', unread: '1' }, [undefined, false, false]], [{ name: 'label', standard: "'none'", counts: '', generated: '' }, ["'none'", undefined, undefined]]]) for (const dialect of ['postgresql', 'mysql', 'oracle', 'sqlserver']) {
    const catalog = await consoleOf(t, dialect, [column, { name: 'note', nullable: 'YES' }]).metadata();
    assert.deepEqual(facts(catalog.tables[0]).label, expected); assert.deepEqual(said(catalog, dialect, "INSERT INTO crate (note) VALUES ('x');"), [], `${dialect} ${JSON.stringify(column)}`);
  }
});

test('the driver of MySQL calls a default that is an expression generated, but such a column takes values', async t => {
  for (const dialect of ['mysql', 'mariadb']) {
    const service = consoleOf(t, dialect, [{ name: 'made', standard: 'CURRENT_TIMESTAMP', generated: 'YES' }, { name: 'twice', generated: 'YES' }, { name: 'label' }]), catalog = await service.metadata();
    assert.deepEqual(facts(catalog.tables[0]), { made: ['CURRENT_TIMESTAMP', false, false], twice: [null, false, true], label: [null, false, false] });
    assert.deepEqual(said(catalog, dialect, "INSERT INTO crate (made, label) VALUES (NOW(), 'x');", NEEDS, GENERATED), []);
    assert.match(said(catalog, dialect, 'INSERT INTO crate (label, twice) VALUES (1, 2);', NEEDS, GENERATED).join('\n'), /^twice is calculated[^\n]+\ntwice is calculated[^\n]+$/u);
  }
  // PostgreSQL shows the expression of a calculated column as its default.
  assert.deepEqual(facts((await consoleOf(t, 'postgresql', [{ name: 'twice', standard: 'weight * 2', generated: 'YES' }]).metadata()).tables[0]).twice, ['weight * 2', false, true]);
});

test('a synonym that the driver lists is told as one, and nothing is said of the columns that nobody knows', async t => {
  const catalog = await consoleOf(t, 'h2', [{ name: 'id' }], [['box', 'SYNONYM'], ['full', 'VIEW']]).metadata();
  assert.deepEqual([...catalog.tables, ...catalog.views].map(({ name, kind, synonym }) => [name, kind, synonym]), [['crate', 'table', undefined], ['box', 'table', true], ['full', 'view', undefined]]);
  assert.deepEqual(said(catalog, 'h2', 'SELECT "weight" FROM "box"; INSERT INTO "box" VALUES (1, 2);', 'SqlResolveInspection', NEEDS), []); assert.ok(said(catalog, 'h2', 'SELECT "id" FROM "lost";', 'SqlResolveInspection').some(message => message.includes('lost')));
});

const HOME = process.env.ROCKETBRAIN_TEST_JAVA_HOME || process.env.ROCKETBRAIN_JDBC_JAVA_HOME;
test('the worker reads a default that its driver gives as a stream, and says of one that cannot be read that it is not known', { skip: !HOME, timeout: 60000 }, async t => {
  const { folder, closing } = temporary(t), tool = name => path.join(HOME, 'bin', process.platform === 'win32' ? `${name}.exe` : name), classes = path.join(folder, 'classes'), jar = path.join(folder, 'driver.jar');
  execFileSync(tool('javac'), ['-encoding', 'UTF-8', '-d', classes, path.join(__dirname, 'fixtures', 'column-facts-driver', 'ColumnsDriver.java')], { windowsHide: true });
  execFileSync(tool('jar'), ['--create', '--file', jar, '-C', classes, '.'], { windowsHide: true });
  const source = createJdbcSource({ engine: 'oracle', dialect: 'oracle', profile: { jar, sha256: createHash('sha256').update(fs.readFileSync(jar)).digest('hex'), driverClass: 'fixture.ColumnsDriver', libraries: [] },
    credential: { url: 'jdbc:columns:shop', user: 'reader', password: 'none' }, getJavaHome: () => HOME }); closing.push(() => source.close());
  const connection = await source.connect({ autocommit: true }), { columns } = await connection.columns({ catalog: '', schema: 'shop', table: 'crate' });
  assert.deepEqual(facts({ columns }), { id: ['next(crate)', false, false], label: [null, false, false], weight: ['1', false, false], seal: [undefined, undefined, undefined] });
  assert.deepEqual(columns.map(column => [column.typeName, column.precision, column.nullable]), [['INTEGER', 10, false], ['VARCHAR', 40, false], ['INTEGER', 10, false], ['INTEGER', 10, false]]);
  assert.deepEqual([...await connection.schemaKeys({ schema: 'shop' })], [['crate', ['id']], ['pair', ['one', 'two']]]); assert.deepEqual(await connection.keys({ schema: 'shop', table: 'pair' }), ['one', 'two']);
  await connection.close();
});

/** The catalog of a MySQL connection, as src/db/metadata.js makes it. */
const mysqlCatalog = () => ({ database: 'shop', scope: 'database', dialect: 'mysql', serverVersion: '8.4.3', visibility: 'current-account', semanticContextObserved: true, tableNameCaseSensitive: false, sqlMode: ['STRICT_TRANS_TABLES'], complete: true,
  coverage: { tables: 'loaded', columns: 'loaded' }, views: [], routines: [], tables: [{ name: 'crate', kind: 'table', engine: 'InnoDB', indexes: [], foreignKeys: [], columns: [['id', 'bigint', true, null, 'auto_increment'], ['label', 'varchar(40)', false, null, ''],
    ['state', 'varchar(9)', false, 'secret start', ''], ['made', 'datetime', false, 'CURRENT_TIMESTAMP', 'DEFAULT_GENERATED'], ['twice', 'int', false, null, 'STORED GENERATED']]
    .map(([name, type, primaryKey, defaultValue, extra], at) => ({ name, type, primaryKey, nullable: false, defaultValue, extra, ordinal: at + 1, comment: '' })) }] });
const LEFT = 'INSERT INTO crate (state) VALUES (1);', FULL = 'INSERT INTO crate (label) VALUES (1);', CALCULATED = 'INSERT INTO crate (label, twice) VALUES (1, 2);';
function assertTold(catalog) {
  const [message, ...more] = said(catalog, 'mysql', LEFT); assert.match(message, /\blabel\b/u); assert.doesNotMatch(message, /\b(?:id|made|twice)\b/u); assert.deepEqual(more, []);
  assert.deepEqual(said(catalog, 'mysql', FULL), []); assert.match(said(catalog, 'mysql', CALCULATED, GENERATED)[0], /\btwice\b/u);
}

test('the kept copy of a catalog tells the same as the catalog that was read', async t => {
  const { folder: root, closing } = temporary(t), source = { id: '11111111-aaaa-4aaa-8aaa-111111111111', target: 'a'.repeat(64) }, live = await consoleOf(t, 'postgresql', [{ name: 'id', counts: 'YES' }, { name: 'label' }, { name: 'twice', generated: 'YES' }, { name: 'open', counts: '', generated: '' }]).metadata();
  let store = createSourceContents({ root }); await Promise.all([store.put(source, 'shop', mysqlCatalog(), store.begin()), store.put(source, 'live', { ...live, database: 'live' }, store.begin())]); await store.dispose();
  store = createSourceContents({ root }); closing.push(() => store.dispose());
  const kept = await store.schema(source, 'shop'); assertTold(mysqlCatalog()); assertTold(kept); assert.deepEqual(kept.tables[0].columns, mysqlCatalog().tables[0].columns);
  const again = await store.schema(source, 'live'); assert.deepEqual(facts(again.tables[0]), facts(live.tables[0]));
});

const ID = 'b'.repeat(64), ACCOUNT = 'c'.repeat(64), isCurrent = () => true;
function offline() { const kept = new Map(), state = { get: key => structuredClone(kept.get(key)), update: async (key, value) => { kept.set(key, structuredClone(value)); } }; return { kept, cache: createMetadataCache(state, { isTrusted: isCurrent }) }; }
test('the offline catalog tells the inspections what INSERT needs, without the text of a default', async () => {
  const { kept, cache } = offline(); await cache.capture(ID, ACCOUNT, mysqlCatalog(), isCurrent);
  const { catalog } = cache.open(ID); assert.deepEqual(facts(catalog.tables[0]), { id: [null, true, false], label: [null, false, false], state: [undefined, false, false], made: [undefined, false, false], twice: [null, false, true] });
  assertTold(catalog); assert.doesNotMatch(JSON.stringify([...kept.values()]), /secret start|CURRENT_TIMESTAMP/u);
  assert.equal(await cache.revalidate(ID, ACCOUNT, mysqlCatalog(), isCurrent), 'matched');
  const changed = mysqlCatalog(); changed.tables[0].columns[1].defaultValue = 'none'; assert.equal(await cache.revalidate(ID, ACCOUNT, changed, isCurrent), 'invalidated');
});

test('an offline catalog that an older version kept still opens, tells nothing it does not know, and stays when the server agrees', async () => {
  const { kept, cache } = offline(); await cache.capture(ID, ACCOUNT, mysqlCatalog(), isCurrent);
  // The shape of 0.495.0 had four facts of a column.
  const { version, entries: [entry] } = kept.get(storageKey); for (const table of entry.catalog.tables) table.columns = table.columns.map(({ name, type, nullable, primaryKey }) => ({ name, type, nullable, primaryKey }));
  entry.fingerprint = createHash('sha256').update(JSON.stringify([entry.identity, entry.catalog])).digest('hex'); kept.set(storageKey, { version, entries: [entry] });
  const { catalog, provenance } = cache.open(ID); assert.equal(provenance.fingerprint, entry.fingerprint); assert.deepEqual(said(catalog, 'mysql', LEFT), []);
  const { tables: [crate] } = mysqlCatalog(); assert.equal(await cache.revalidateObjects(ID, ACCOUNT, mysqlCatalog(), [{ name: 'crate', object: crate }], isCurrent), 'unverified'); assert.equal(await cache.revalidate(ID, ACCOUNT, mysqlCatalog(), isCurrent), 'matched');
  const { tables: [other] } = mysqlCatalog(); other.columns.pop(); assert.equal(await cache.revalidateObjects(ID, ACCOUNT, mysqlCatalog(), [{ name: 'crate', object: other }], isCurrent), 'invalidated');
});
