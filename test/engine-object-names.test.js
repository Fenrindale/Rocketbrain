'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const test = require('node:test');
const { createH2DialogAdapter } = require('../src/db/h2-dialog-adapter');
const { createHSQLDBDialogAdapter } = require('../src/db/hsqldb-dialog-adapter');
const { createDerbyDialogAdapter } = require('../src/db/derby-dialog-adapter');
const { createCockroachDialogAdapter } = require('../src/db/cockroach-dialog-adapter');
const { createSqlServerDialogAdapter } = require('../src/db/sqlserver-dialog-adapter');
const { createOracleDialogAdapter } = require('../src/db/oracle-dialog-adapter');
const { createOracleProfileTree } = require('../src/db/engine-trees');
const { validateOracleSelect, oracleTableSelect } = require('../src/db/oracle-read-query');
const { reportQuery, runJdbc } = require('../src/db/jdbc');

const jar = name => path.resolve('test', 'fixtures', name), local = { host: '127.0.0.1', port: 9001, database: 'shop', user: 'reader' };
const engines = {
  H2: { create: createH2DialogAdapter, product: 'H2', profile: { ...local, connectionType: 'remote', jar: jar('h2.jar') } },
  HSQLDB: { create: createHSQLDBDialogAdapter, product: 'HSQL Database Engine', profile: { ...local, connectionType: 'remote', jar: jar('hsqldb.jar') } },
  Derby: { create: createDerbyDialogAdapter, product: 'Apache Derby', profile: { ...local, connectionType: 'remote', jar: jar('derbytools.jar') } },
  CockroachDB: { create: createCockroachDialogAdapter, product: 'PostgreSQL', profile: { ...local, connectionType: 'default', schema: 'My Sales', authMode: 'no-auth', tlsMode: 'loopback', jar: jar('postgresql.jar') } },
  'SQL Server': { create: createSqlServerDialogAdapter, product: 'Microsoft SQL Server', profile: { ...local, connectionType: 'default', jar: jar('mssql-jdbc.jar') }, quote: name => '[' + name.replaceAll(']', ']]') + ']' },
  Oracle: { create: createOracleDialogAdapter, product: 'Oracle', profile: { ...local, database: undefined, connectionType: 'sid', sid: 'ORCL', jar: jar('ojdbc.jar') }, quote: name => oracleTableSelect({ schema: 'S', name }).split('.').slice(1).join('.') }
};
const names = ['My-Shop 2', 'a"b]c', "it's; --", 'two\nlines', 'tab\there', '주문 내역', 'x'.repeat(200)];

/** An adapter with an open catalog of these tables, and what it asked its driver. */
async function connected({ create, product, profile }, schema, list) {
  const values = new Map(), asked = [], id = randomUUID();
  const catalog = { connection: { product, version: '1.0', catalog: 'shop', schema, driver: product }, objects: list.map(name => ({ catalog: 'shop', schema, name, kind: 'TABLE' })), truncated: false };
  const answer = async request => { asked.push(request); return request.operation === 'query' ? { columns: [{ name: 'V' }], rows: [['CockroachDB CCL v25.1']], truncated: false } : request.operation === 'describe' ? { columns: [] } : catalog; };
  const examined = async (file, driverClass, _signal, libraries = []) => ({ jar: file, driverClass, sha256: 'a'.repeat(64), size: 1000, classpathFingerprint: 'b'.repeat(64),
    libraries: libraries.map(library => ({ jar: library, sha256: 'c'.repeat(64), size: 10 })) });
  const adapter = create({ state: { get: key => values.get(key), async update(key, value) { values.set(key, structuredClone(value)); } }, getJavaHome: () => path.resolve('jdk'),
    approve: async () => true, approveSource: async () => true, inspect: examined, examine: examined, run: answer, open: async () => ({ catalog, run: answer, close: async () => {}, ended: () => false }) });
  const saved = await adapter.save({ profile: { id, name: product, ...profile } });
  await adapter.openSaved({ id: saved.id, revision: saved.revision, password: '' });
  const now = (adapter.session ?? adapter.active)();
  return { adapter, asked, target: index => ({ profileId: saved.id, revision: saved.revision, connectionId: now.connectionId, objectIndex: index, object: { ...catalog.objects[index] } }) };
}

for (const [label, engine] of Object.entries(engines)) test(`${label}: the row of a table opens and describes it, whatever its name is`, async t => {
  const quote = engine.quote ?? (name => '"' + name.replaceAll('"', '""') + '"');
  // Oracle has no quotation mark in a name and no name of more than 128 bytes, and its schema is one of the names.
  const list = label === 'Oracle' ? ['PEOPLE', 'ORDER', ...names.filter(name => !name.includes('"') && name.length <= 128), 'C:\\temp', 'GET_LOCK'] : names;
  const schema = label === 'Oracle' ? 'S' : 'My Sales';
  const { adapter, asked, target } = await connected(engine, schema, [...list, '', 'x'.repeat(2000), 'nul\0']);
  t.after(() => adapter.dispose());
  for (const [index, name] of list.entries()) {
    const request = adapter.objectRequest(target(index));
    assert.equal(request.sql, `SELECT * FROM ${label === 'Oracle' ? schema : quote(schema)}.${quote(name)}`);
    assert.equal(request.table, name);
    await adapter.describeObject(target(index));
    assert.equal(asked.at(-1).object.name, name);
  }
  // No engine has these. A name without letters or with the end of a text in it does not become a statement.
  for (let index = list.length; index < list.length + 3; index++) assert.throws(() => adapter.objectRequest(target(index)));
});

test('the check of a statement reads no words and escapes into the name of the table that a row opens', () => {
  const urls = ['jdbc:h2:file:C:/shop', 'jdbc:hsqldb:hsql://127.0.0.1/shop', 'jdbc:derby:C:/shop', 'jdbc:firebirdsql://127.0.0.1/shop', 'jdbc:firebird://127.0.0.1/shop', 'jdbc:postgresql://127.0.0.1/shop'];
  for (const url of urls) for (const name of [...names, 'back\\slash', 'GET_LOCK', 'nextval']) reportQuery(url, 'SELECT * FROM "S"."' + name.replaceAll('"', '""') + '"');
  for (const name of [...names, 'back\\slash', 'Order Update']) reportQuery('jdbc:sqlserver://127.0.0.1', 'SELECT * FROM [dbo].[' + name.replaceAll(']', ']]') + ']');
  // The statement for Oracle has marks only where the name needs them.
  for (const name of ['PEOPLE', 'people', 'C:\\temp', 'GET_LOCK', 'get_lock', 'REPLACE', 'LOAD', 'UPDATE', 'x$Y#1', ...names.filter(name => !name.includes('"'))]) reportQuery('jdbc:oracle:thin:@//127.0.0.1:1521/shop', oracleTableSelect({ schema: 'HR', name }));
  for (const sql of ['SELECT * FROM HR.GET_LOCK(1)', 'SELECT * FROM "HR"."A"; DROP TABLE B', 'SELECT * FROM GET_LOCK A', 'SELECT GET_LOCK(1) FROM "HR"."A"', 'SELECT * FROM "a"\\"']) assert.throws(() => reportQuery('jdbc:oracle:thin:@//127.0.0.1:1521/shop', sql), sql);
  for (const [url, sql] of [['jdbc:h2:mem:x', 'DELETE FROM "a"'], ['jdbc:h2:mem:x', 'SELECT * FROM "a"; DROP TABLE "b"'], ['jdbc:h2:mem:x', 'SELECT * FROM "a" WHERE GET_LOCK(1, 2)'], ['jdbc:h2:mem:x', 'SELECT * FROM "a\0"'],
    ['jdbc:sqlserver://127.0.0.1', 'SELECT * FROM [a]; DROP TABLE [b]'], ['jdbc:sqlserver://127.0.0.1', "SELECT * FROM [a]']"],
    // Behind this backslash the quotation mark is a part of the name, and the rest is not.
    ['jdbc:mysql://127.0.0.1/shop', 'SELECT * FROM "a\\"" LIMIT 1'], ['jdbc:clickhouse://127.0.0.1/shop', 'SELECT * FROM "a\\""'], ['jdbc:lab:shop', 'SELECT * FROM "a\\b"']]) assert.throws(() => reportQuery(url, sql), sql);
});

test('a table is read for its row by any name that a statement could hold', async () => {
  const read = name => runJdbc({ javaHome: path.resolve('no-such-jdk'), profile: { sha256: 'a'.repeat(64), driverClass: 'lab.sql.Driver', jar: jar('lab.jar'), size: 1 }, credential: { url: 'jdbc:lab:shop', user: 'reader', password: '' },
    operation: 'describe', object: { catalog: 'shop', schema: 'two\nlines', name } });
  // It gets as far as the missing JDK.
  for (const name of names) await assert.rejects(read(name), { code: 'ROCKETBRAIN_JDBC_JAVA' }, name);
  for (const name of ['', 'nul\0', 'x'.repeat(1025)]) await assert.rejects(read(name), { code: 'ROCKETBRAIN_JDBC_OBJECT' });
});

test('an Oracle table with small letters, blanks or a word of SQL for a name has the row of every other table', () => {
  const objects = ['PEOPLE', 'people', 'Order Lines', 'TABLE', '주문', 'a"b'].map(name => ({ schema: 'HR', name, kind: 'TABLE' }));
  const vscode = { EventEmitter: class { event = () => ({ dispose() {} }); fire() {} dispose() {} }, TreeItem: class { constructor(label, state) { Object.assign(this, { label, collapsibleState: state }); } },
    ThemeIcon: class {}, TreeItemCollapsibleState: { None: 0, Collapsed: 1 } };
  assert.equal(typeof createOracleProfileTree(vscode, { adapter: { list: () => [], active: () => null } }).getChildren, 'function');
  const opens = object => { try { return validateOracleSelect(oracleTableSelect(object), objects).object === object; } catch { return false; } };
  assert.deepEqual(objects.map(opens), [true, true, true, true, true, false]);
  assert.deepEqual(objects.slice(0, 4).map(oracleTableSelect), ['SELECT * FROM HR.PEOPLE', 'SELECT * FROM HR."people"', 'SELECT * FROM HR."Order Lines"', 'SELECT * FROM HR."TABLE"']);
  // Quotation marks keep the letters, and without them they are capital ones.
  const found = sql => validateOracleSelect(sql, objects).object.name;
  assert.equal(found('select id, "First Name" from hr."people";'), 'people');
  assert.equal(found('select id from hr.people'), 'PEOPLE');
  assert.equal(found('SELECT "a -- b", "it\'s", "/*" FROM "HR"."Order Lines"'), 'Order Lines');
  for (const sql of ['select * from "hr".people', 'select * from hr."PEOPLE" where 1 = 1', 'select * from hr."people" p', 'select * from hr."people"; drop table x', 'select "f"(1) from hr."people"', 'select * from hr.""',
    'select * from hr."people" -- "', 'select "a" "b" from hr."people"', 'select * from hr."Missing"', `select * from hr."${'x'.repeat(129)}"`]) assert.throws(() => validateOracleSelect(sql, objects), sql);
});
