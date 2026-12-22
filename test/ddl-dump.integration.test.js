'use strict';

// A MariaDB schema written into SQL files and read back is the schema of the server (docs/desktop-04840-dump-to-ddl.md). Runs with
// ROCKETBRAIN_DDL_DUMP_LIVE=1 on a server of its own.
const assert = require('node:assert/strict'), { test } = require('node:test');
const { mysqlObjects, mysqlScript } = require('../src/db/managed-table-definition');
const { contextOf, loadSource } = require('../src/db/object-source');
const { DEFAULT_LAYOUT, filesOf } = require('../src/db/ddl-dump');
const { readDdl } = require('../src/db/ddl-files');

test('the files of a MariaDB schema make the tables, columns, keys, indexes and views the server has', { skip: process.env.ROCKETBRAIN_DDL_DUMP_LIVE !== '1', timeout: 300000 }, async t => {
  const server = await require('../scripts/integration-db').startFixture();
  t.after(() => server.stop());
  await server.withAdmin(async admin => {
    const run = sql => admin.query(sql);
    await run("CREATE TABLE rocketbrain_fixture.kinds (a INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, b ENUM('x;y','it''s') DEFAULT 'x;y' COMMENT 'semi; colon', c DECIMAL(10,2) DEFAULT 1.50, d DATETIME(3) DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3), `e f` VARCHAR(20) CHARACTER SET latin1, g INT AS (a + 1) VIRTUAL, h SET('p','q'), KEY by_b (b, c), UNIQUE KEY one (`e f`), CHECK (c > 0))");
    await run('CREATE TRIGGER rocketbrain_fixture.a_first BEFORE UPDATE ON rocketbrain_fixture.kinds FOR EACH ROW SET NEW.c = 3');
    await run('CREATE TRIGGER rocketbrain_fixture.kinds_in BEFORE INSERT ON rocketbrain_fixture.kinds FOR EACH ROW BEGIN IF NEW.c IS NULL THEN SET NEW.c = 2; END IF; END');
    await run('CREATE FUNCTION rocketbrain_fixture.twice(n INT) RETURNS INT DETERMINISTIC BEGIN DECLARE r INT; SET r = n * 2; RETURN r; END');
    await run('CREATE EVENT rocketbrain_fixture.a_nightly ON SCHEDULE EVERY 1 DAY DO DELETE FROM rocketbrain_fixture.kinds WHERE a < 0');
    const query = async (sql, values) => {
      const [rows, fields] = await admin.query({ sql, values, rowsAsArray: true });
      return { rows: rows.map(row => row.map(value => value === null ? null : Buffer.isBuffer(value) ? value.toString('utf8') : String(value))), columns: fields?.map(field => field.name) ?? [] };
    };
    await run('USE rocketbrain_fixture');
    const schema = 'rocketbrain_fixture', context = await contextOf(query), objects = [];
    for (const { name, kind } of await mysqlObjects(query, schema)) objects.push({ schema, kind, name, text: await mysqlScript({ kind, schema, name }, query, object => loadSource(query, context, object), {}) });
    for (const kind of ['table', 'view', 'procedure', 'function', 'trigger', 'event']) assert.ok(objects.some(object => object.kind === kind), kind);
    const files = filesOf(objects, DEFAULT_LAYOUT, { dialect: 'mariadb' });
    assert.equal(files.length, objects.length);
    const { schemas } = readDdl(files.map(file => ({ file: file.path, text: file.text })), { dialect: 'mariadb' });
    assert.deepEqual(schemas.map(item => item.name), [schema]);
    const made = new Map(schemas[0].objects.map(object => [object.name, object])), rowsOf = async sql => (await query(sql, [schema])).rows;
    assert.deepEqual([...made].map(([name, { kind }]) => `${name}:${kind}`).sort(), (await rowsOf('SELECT TABLE_NAME, TABLE_TYPE FROM information_schema.TABLES WHERE TABLE_SCHEMA = ?')).map(([name, type]) => `${name}:${/VIEW/u.test(type) ? 'view' : 'table'}`).sort());
    const plain = type => type.toLowerCase().replaceAll(' ', '').replace(/(?:collate|characterset|charset)\w+/gu, '').replace(/^(bigint|int|smallint|tinyint)\(\d+\)/u, '$1');
    const columns = new Map();
    for (const [table, name, type, nullable, key, extra] of await rowsOf('SELECT TABLE_NAME, COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE, COLUMN_KEY, EXTRA FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? ORDER BY TABLE_NAME, ORDINAL_POSITION')) columns.set(table, [...columns.get(table) ?? [], { name, type, nullable, key, extra }]);
    for (const [name, object] of made) {
      const server = columns.get(name);
      assert.deepEqual(object.columns.map(column => column.name), server.map(column => column.name), name);
      if (object.kind !== 'table') continue;
      assert.deepEqual(object.columns.map(column => [plain(column.type), column.primaryKey === true, column.autoIncrement === true]), server.map(column => [plain(column.type), column.key === 'PRI', /auto_increment/iu.test(column.extra)]), name);
    }
    const names = list => list.map(item => item.name).filter(Boolean).sort();
    for (const [name, object] of made) if (object.kind === 'table') {
      const keys = (await query("SELECT CONSTRAINT_NAME, CONSTRAINT_TYPE FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND CONSTRAINT_TYPE IN ('UNIQUE', 'FOREIGN KEY')", [schema, name])).rows;
      assert.deepEqual([object.keys.filter(key => !key.primary).length, names(object.foreignKeys)], [keys.filter(row => row[1] === 'UNIQUE').length, keys.filter(row => row[1] === 'FOREIGN KEY').map(row => row[0]).sort()], name);
    }
    assert.deepEqual([names(made.get('kinds').indexes), names(made.get('kinds').triggers)], [['by_b'], ['a_first', 'kinds_in']], 'also from a file before the one of the table');
  });
});
