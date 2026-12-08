'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { renderManagedTable } = require('../src/db/managed-table-definition');
const { ddlDefinitionLocation, ddlUsageTargetAt } = require('../src/db/sql-ddl-location');

const object = { kind: 'table', schema: 'rocketbrain_fixture', name: 'departments' };
const header = '-- auto-generated definition\n';
const source = 'CREATE TABLE `departments` (\n  `id` int(11) NOT NULL,\n  `name` varchar(80) NOT NULL,\n' +
  '  PRIMARY KEY (`id`)\n) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';
const expected = header + 'create table departments\n(\n    id   int         not null\n        primary key,\n' +
  '    name varchar(80) not null\n);\n\n';
const defaults = ['InnoDB', 'utf8mb4', 'utf8mb4_unicode_ci', 'utf8mb4_unicode_ci', 'STRICT_TRANS_TABLES'];
const loaded = { object, dialect: 'mariadb', source };
const metadata = (...words) => async () => ({ rows: words.map(word => [...defaults, word]) });

test('managed DDL uses the observed DataGrip body and anchors refer to the displayed declarations', async () => {
  const body = await renderManagedTable(loaded, metadata('ID', 'NAME'));
  assert.equal(body, expected);
  assert.equal(loaded.source, source);
  const displayed = { ...loaded, source: body };
  const location = ddlDefinitionLocation(displayed, { kind: 'column', name: 'name' });
  assert.equal(body.slice(location.start, location.end), 'name');
  assert.deepEqual(ddlUsageTargetAt(displayed, location.start),
    { kind: 'column', database: object.schema, table: object.name, column: 'name' });
});

test('keywords, significant widths and escaped identifiers keep their SQL meaning', async () => {
  const reserved = { ...loaded, object: { ...object, name: 'order' },
    source: 'CREATE TABLE `order` (`select` tinyint(1) NOT NULL, `odd``name` int(4) unsigned)' };
  assert.equal(await renderManagedTable(reserved, metadata('ORDER', 'SELECT')), header +
    'create table `order`\n(\n    `select`    tinyint(1)      not null,\n    `odd``name` int(4) unsigned\n);\n\n');
});

test('IGNORE_SPACE preserves function identifiers and allows ordinary table and column names', async () => {
  const read = (...words) => async () => ({
    rows: words.map(word => [...defaults.slice(0, 4), 'IGNORE_SPACE,STRICT_TRANS_TABLES', word])
  });
  const functionName = { ...loaded, object: { ...object, name: 'count' }, source: source.replace('departments', 'count') };
  assert.equal(await renderManagedTable(functionName, read('COUNT', 'ID', 'NAME')),
    expected.replace('departments', '`count`'));
  assert.equal(await renderManagedTable({ ...functionName, dialect: 'mysql' }, read(null)),
    expected.replace('departments', '`count`'));
});

test('unsupported clauses and unconfirmed options preserve every character of SHOW CREATE', async () => {
  for (const raw of [source.replace('InnoDB', 'MyISAM'), source.replace('utf8mb4_unicode_ci', 'utf8mb4_bin'),
    source.replace('int(11)', 'int(11) zerofill'), source.replace('PRIMARY KEY (`id`)', 'PRIMARY KEY (`id`,`name`)'),
    source.replace('NOT NULL', "DEFAULT 'UPPER CASE'"), source + ' /*!50100 PARTITION BY HASH(id) PARTITIONS 2 */']) {
    assert.equal(await renderManagedTable({ ...loaded, source: raw }, metadata(null)), header + raw);
  }
  assert.equal(await renderManagedTable(loaded, async () => { throw new Error('missing metadata'); }), header + source);
});

for (const engine of ['mysql', 'mariadb']) {
  test(engine + ' managed DDL loads the real default engine, effective collation and keyword metadata', {
    skip: process.env.ROCKETBRAIN_DDL_DISPLAY_LIVE !== '1', timeout: 360000
  }, async () => {
    const mysql = require('mysql2/promise');
    const { contextOf, loadSource } = require('../src/db/object-source');
    const fixture = await (engine === 'mysql' ? require('../scripts/integration-mysql').startMysqlFixture() :
      require('../scripts/integration-db').startFixture());
    try {
      const connection = await mysql.createConnection({ ...(fixture.readOnlyConfig ?? fixture.config), rowsAsArray: true });
      try {
        const query = async (sql, values) => {
          const [rows, fields] = await connection.execute(sql, values);
          return { rows, columns: fields.map(field => field.name) };
        };
        const context = await contextOf(query);
        const result = await loadSource(query, context, object);
        assert.equal(await renderManagedTable(result, query), expected);
        const reserved = await loadSource(query, context, { ...object, name: 'order' });
        assert.match(await renderManagedTable(reserved, query), /create table `order`\n\(\n/);
      } finally { await connection.end(); }
    } finally { await fixture.stop(); }
  });
}
