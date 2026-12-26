'use strict';

// The consoles and grids of JDBC data sources with real drivers. Not part of a plain run:
//   ROCKETBRAIN_JDBC_JAVA_HOME     a JDK 25 or later
//   ROCKETBRAIN_JDBC_SQLITE_JAR    the SQLite driver, for a file of this test
//   ROCKETBRAIN_JDBC_H2_JAR        the H2 database, for one in the memory of the driver process
//   ROCKETBRAIN_JDBC_MYSQL_JARS    the MySQL driver and its libraries, separated like a PATH, for the server of ROCKETBRAIN_TEST_MYSQL_CONFIG
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { gridStatements } = require('../src/db/grid-statements');
const { LiveConsoleService } = require('../src/db/live/console-service');
const { createJdbcSource } = require('../src/db/live/jdbc-source');

const { ROCKETBRAIN_JDBC_JAVA_HOME: javaHome, ROCKETBRAIN_JDBC_SQLITE_JAR: sqliteJar, ROCKETBRAIN_JDBC_H2_JAR: h2Jar, ROCKETBRAIN_JDBC_MYSQL_JARS: mysqlJars, ROCKETBRAIN_TEST_MYSQL_CONFIG: mysqlConfig } = process.env;
const artifact = jar => ({ jar: path.resolve(jar), sha256: crypto.createHash('sha256').update(fs.readFileSync(jar)).digest('hex') });

async function consoleOf(t, { jars, driverClass, credential, dialect }) {
  const [driver, ...libraries] = jars.map(artifact);
  const service = new LiveConsoleService(createJdbcSource({ engine: 'custom', dialect, profile: { ...driver, driverClass, libraries }, credential, getJavaHome: () => javaHome }));
  t.after(() => service.dispose());
  await service.openSession('a', { readOnly: false });
  return (sql, options) => service.query(sql, { sessionId: 'a', allowUnboundedDml: true, ...options }).then(result => Object.assign(result, { service }));
}

/** `long` writes a text of so many characters. */
async function longValues(t, run, long) {
  await t.test('a value that is longer than a grid takes is named, and all of it is read for an export', async () => {
    const { service, ...result } = await run(`SELECT 1, ${long(204800)}, ${long(204801)}, 'a'`);
    assert.deepEqual([result.rows.map(row => row.map(value => String(value).length)), result.cut], [[[1, 204800, 204800, 1]], [[0, 2]]]);
    const lengths = [];
    await service.readRows(`SELECT ${long(600000)}`, { sessionId: 'a' }, ({ rows }) => { lengths.push(rows[0][0].length); });
    assert.deepEqual(lengths, [600000]);
  });
}
async function scenario(t, run, { dialect, big, box, long }) {
  await longValues(t, run, long);
  const text = rows => rows.map(row => row.map(value => value === null ? null : String(value)));
  const { service } = await run(`SELECT n FROM ${big} WHERE n = 1`);
  await t.test('pages and the last rows', async () => {
    const page = options => run(`SELECT n FROM ${big} ORDER BY n`, options).then(({ rows, startRow, truncated, totalRowCount }) => [rows.length, String(rows[0]), startRow, truncated, totalRowCount]);
    assert.deepEqual(await page({ maxRows: 500 }), [500, '1', undefined, true, undefined]);
    assert.deepEqual(await page({ maxRows: 500, skipRows: 1000 }), [200, '1001', 1001, false, 1200]);
    assert.deepEqual(await page({ maxRows: 500, skipRows: -500 }), [500, '701', 701, false, 1200]);
  });
  await t.test('all rows come in parts', async () => {
    const parts = [], all = `SELECT n FROM ${big} ORDER BY n`;
    assert.deepEqual(await service.readRows(all, { sessionId: 'a', size: 500 }, async ({ columns, rows }) => { await null; parts.push([columns[0].toLowerCase(), rows.length, String(rows[0])]); }), { rowCount: 1200 });
    assert.deepEqual(parts, [['n', 500, '1'], ['n', 500, '501'], ['n', 200, '1001']]);
    await assert.rejects(service.readRows(all, { sessionId: 'a', size: 100 }, () => { throw Error('No room.'); }), /No room/u);
    const stop = new AbortController();
    await assert.rejects(service.readRows(all, { sessionId: 'a', size: 100, signal: stop.signal }, () => stop.abort()), { code: 'ROCKETBRAIN_CANCELLED' });
    assert.deepEqual([service.getSessionState('a').autocommit, (await run(`SELECT count(*) FROM ${big}`)).rows.map(String)], [true, ['1200']]);
  });
  const read = async () => text((await run(`SELECT id, label FROM ${box} ORDER BY id`)).rows);
  const submit = async changes => {
    const result = await run(`SELECT * FROM ${box} ORDER BY id`), about = await service.gridTable({ table: box }, 'a');
    assert.ok(about, 'the driver tells the columns and the key of the table');
    assert.deepEqual([about.keySize, about.columns.map(column => [column.name.toLowerCase(), column.kind, column.primaryKey, column.nullable])],
      [1, [['id', 'integer', true, about.columns[0].nullable], ['label', 'text', false, true]]]);
    const rowIds = result.rows.map((_, index) => 'r' + index);
    return service.submitRows(gridStatements({ dialect, name: box, columns: about.columns, keySize: about.keySize, rowIds, rows: result.rows }, { updates: [], inserts: [], deletes: [], ...changes }), { sessionId: 'a' });
  };
  await t.test('a grid changes, adds and deletes rows as one unit', async () => {
    await submit({ updates: [{ rowId: 'r0', values: { label: "it's" } }], deletes: ['r1'], inserts: [{ id: 'new', values: { id: '9', label: 'nine' } }] });
    assert.deepEqual(await read(), [['1', "it's"], ['9', 'nine']]);
    await assert.rejects(submit({ updates: [{ rowId: 'r0', values: { label: 'lost' } }], inserts: [{ id: 'twice', values: { id: '9', label: 'again' } }] }));
    assert.deepEqual(await read(), [['1', "it's"], ['9', 'nine']], 'a refused row takes back the others');
    assert.equal(service.getSessionState('a').inTransaction, false);
  });
  await t.test('outside auto-commit a refused Submit leaves the transaction as it was', async () => {
    await service.setAutocommit(false, { sessionId: 'a' });
    await run(`UPDATE ${box} SET label = 'mine' WHERE id = 1`);
    await assert.rejects(submit({ updates: [{ rowId: 'r0', values: { label: 'lost' } }], inserts: [{ id: 'twice', values: { id: '9', label: 'again' } }] }));
    assert.deepEqual(await read(), [['1', 'mine'], ['9', 'nine']]);
    await service.rollback({ sessionId: 'a' });
    assert.deepEqual(await read(), [['1', "it's"], ['9', 'nine']]);
    await service.commit({ sessionId: 'a' });
    await service.setAutocommit(true, { sessionId: 'a' });
  });
  await t.test('foreign keys are read from both ends', async () => {
    const part = box + '_part';
    await run(`CREATE TABLE ${part}(id INTEGER PRIMARY KEY, box_id INT, FOREIGN KEY(box_id) REFERENCES ${box}(id))`);
    try {
      const links = async table => (await service.gridLinks({ table, ...(await service.gridTable({ table }, 'a')) }, 'a')).map(({ table: other, columns, referenced, incoming }) => [other, columns, referenced, incoming]);
      assert.deepEqual(await links(part), [[box, ['box_id'], ['id'], false]]);
      assert.deepEqual(await links(box), [[part, ['id'], ['box_id'], true]]);
      assert.deepEqual((await service.gridTable({ table: part }, 'a')).columns.map(column => column.foreignKey), [false, true]);
    } finally { await run(`DROP TABLE ${part}`); }
  });
}
const numbers = 'WITH RECURSIVE c(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM c WHERE i < 600) SELECT i FROM c UNION ALL SELECT i + 600 FROM c';

test('a SQLite file through the JDBC driver', { skip: !(javaHome && sqliteJar) && 'set ROCKETBRAIN_JDBC_JAVA_HOME and ROCKETBRAIN_JDBC_SQLITE_JAR', timeout: 120000 }, async t => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-live-jdbc-'));
  const run = await consoleOf(t, { jars: [sqliteJar], driverClass: 'org.sqlite.JDBC', dialect: 'sqlite',
    credential: { url: 'jdbc:sqlite:' + path.join(folder, 'own.sqlite').replaceAll('\\', '/'), user: '', password: '', noAuth: true } });
  t.after(() => fs.rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  for (const sql of ['CREATE TABLE big(n INTEGER PRIMARY KEY)', `INSERT INTO big ${numbers}`, 'CREATE TABLE box(id INTEGER PRIMARY KEY, label TEXT)', "INSERT INTO box VALUES (1, 'a'), (2, NULL)"]) await run(sql);
  await scenario(t, run, { dialect: 'sqlite', big: 'big', box: 'box', long: length => `replace(hex(zeroblob(${length})), '00', 'x')` });
});

test('an H2 database in memory through the JDBC driver', { skip: !(javaHome && h2Jar) && 'set ROCKETBRAIN_JDBC_JAVA_HOME and ROCKETBRAIN_JDBC_H2_JAR', timeout: 120000 }, async t => {
  const run = await consoleOf(t, { jars: [h2Jar], driverClass: 'org.h2.Driver', dialect: 'h2', credential: { url: 'jdbc:h2:mem:own', user: 'sa', password: '' } });
  await longValues(t, run, length => `REPEAT('x', ${length})`);
  await longValues(t, run, length => `CAST(REPEAT('x', ${length}) AS CLOB)`);
});

test('a MariaDB or MySQL server through the JDBC driver', { skip: !(javaHome && mysqlJars && mysqlConfig) && 'set ROCKETBRAIN_JDBC_JAVA_HOME, ROCKETBRAIN_JDBC_MYSQL_JARS and ROCKETBRAIN_TEST_MYSQL_CONFIG', timeout: 120000 }, async t => {
  const config = JSON.parse(fs.readFileSync(mysqlConfig, 'utf8')), mark = 'rb_jdbc_' + crypto.randomBytes(4).toString('hex'), big = mark + '_big', box = mark + '_box';
  const run = await consoleOf(t, { jars: mysqlJars.split(path.delimiter), driverClass: 'com.mysql.cj.jdbc.Driver', dialect: 'mysql',
    credential: { url: `jdbc:mysql://${config.host ?? '127.0.0.1'}:${config.port}/${config.database}`, user: config.user, password: config.password } });
  try {
    for (const sql of [`CREATE TABLE ${big}(n INT PRIMARY KEY)`, `INSERT INTO ${big} ${numbers}`, `CREATE TABLE ${box}(id INT PRIMARY KEY, label VARCHAR(20)) ENGINE=InnoDB`, `INSERT INTO ${box} VALUES (1, 'a'), (2, NULL)`]) await run(sql);
    await scenario(t, run, { dialect: 'mysql', big, box, long: length => `REPEAT('x', ${length})` });
  } finally { await run(`DROP TABLE IF EXISTS ${big}, ${box}`); }
});
