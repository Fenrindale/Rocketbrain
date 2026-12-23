'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { renderDefinition } = require('../src/db/managed-table-definition');
const { placeOf } = require('../src/db/table-ddl');
const recorded = require('./fixtures/mariadb-definitions.json');
const { ddlDefinitionLocation, ddlUsageTargetAt } = require('../src/db/sql-ddl-location');

const object = { kind: 'table', schema: 'rocketbrain_fixture', name: 'departments' };
const header = '-- auto-generated definition\n';
const source = 'CREATE TABLE `departments` (\n  `id` int(11) NOT NULL,\n  `name` varchar(80) NOT NULL,\n' +
  '  PRIMARY KEY (`id`)\n) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';
const expected = header + 'create table departments\n(\n    id   int         not null\n        primary key,\n' +
  '    name varchar(80) not null\n);\n\n';
const facts = { engine: 'InnoDB', collation: 'utf8mb4_unicode_ci', mode: 'STRICT_TRANS_TABLES' };
const loaded = { object, dialect: 'mariadb', source };
/** Answers what the writer asks information_schema. */
const metadata = (more = {}) => async sql => {
  const { engine, collation, mode, options = '', query } = { ...facts, ...more };
  if (sql.includes('SCHEMATA')) return { rows: [[engine, collation, mode]] };
  if (sql.includes('CHARACTER_SETS')) return { rows: Object.entries(recorded.collations) };
  return { rows: [[sql.includes('VIEW_DEFINITION') ? query : options]] };
};

test('the DDL editor shows the observed DataGrip body and anchors refer to the displayed declarations', async () => {
  const body = await renderDefinition(loaded, metadata());
  assert.equal(body, expected);
  assert.equal(loaded.source, source);
  const displayed = { ...loaded, source: body };
  const location = ddlDefinitionLocation(displayed, { kind: 'column', name: 'name' });
  assert.equal(body.slice(location.start, location.end), 'name');
  assert.deepEqual(ddlUsageTargetAt(displayed, location.start),
    { kind: 'column', database: object.schema, table: object.name, column: 'name' });
});

test('definitions of MariaDB objects read as DataGrip writes them', async () => {
  // What DataGrip leaves out here the server needs to make the same object again.
  const kept = {
    qe_cols: text => text.replace('a \\ and\na line', 'a \\\\ and\\na line'),
    qe_part: text => text.replace('range (`y`);', 'range (`y`)\n        (PARTITION `p0` VALUES LESS THAN (10) ENGINE = InnoDB,\n         PARTITION `p1` VALUES LESS THAN MAXVALUE ENGINE = InnoDB);'),
    qf_cols: text => text.replace('create definer', 'create algorithm = temptable definer'),
    qf_merge: text => text.replace('create definer', 'create algorithm = merge definer').replace(' view', ' sql security invoker view').replace(/;$/u, '\nwith local check option;'),
    qf_begin: text => text.replace('varchar(20)', 'varchar(20) charset latin1')
  };
  for (const { name, kind, source: statement, options, query, text } of recorded.objects) {
    const written = await renderDefinition({ object: { schema: 'rocketbrain_fixture', name, kind }, dialect: 'mariadb', source: statement }, metadata({ options, query }), { heading: false });
    assert.equal(written.trim(), kept[name]?.(text) ?? text, name);
  }
});

test('a definition for the console names the schema, and a part of a table is a statement of its own', async () => {
  const found = recorded.objects.find(item => item.name === 'qd_child'), table = { object: { schema: 'rocketbrain_fixture', name: 'qd_child', kind: 'table' }, dialect: 'mariadb', source: found.source };
  const write = (only, from = table) => renderDefinition(from, metadata(), { qualified: true, heading: false, only });
  assert.match(await write(), /^create table rocketbrain_fixture\.qd_child\n[^]+ references rocketbrain_fixture\.qd_parent \(c\)\n/u);
  assert.equal(await write({ kind: 'key', name: 'PRIMARY' }), 'alter table rocketbrain_fixture.qd_child\n    add primary key (id);\n\n');
  assert.equal(await write({ kind: 'foreignKey', name: 'fk_one' }), 'alter table rocketbrain_fixture.qd_child\n    add constraint fk_one\n        foreign key (pc) references rocketbrain_fixture.qd_parent (c)\n            on delete set null;\n\n');
  const trig = recorded.objects.find(item => item.name === 'qd_trig'), other = { ...table, object: { ...table.object, name: 'qd_trig' }, source: trig.source };
  assert.equal(await write({ kind: 'check', name: 'CONSTRAINT_1' }, other), 'alter table rocketbrain_fixture.qd_trig\n    add check (`n` > 0);\n\n');
  assert.equal(await write({ kind: 'index', name: 'PRIMARY' }, other), 'create unique index `PRIMARY`\n    on rocketbrain_fixture.qd_trig (id);\n\n');
  await assert.rejects(write({ kind: 'key', name: 'gone' }), /no longer in the table/u);
  // A column has its words alone, without its key and without the schema.
  assert.equal(await renderDefinition(loaded, metadata(), { qualified: true, heading: false, only: { kind: 'column', name: 'id' } }), 'alter table departments\n    add id int not null;\n\n');
  await assert.rejects(write({ kind: 'column', name: 'gone' }), /gone is no longer in the table/u);
  // A counter that gets its word after its index, as recorded for this table, has it in the statement of the column.
  const plain = recorded.objects.find(item => item.name === 'qd_plain'), late = { ...table, object: { ...table.object, name: 'qd_plain' }, source: plain.source };
  assert.match(plain.text, /\(\n {4}id int,\n[^]+\n {4}modify id int auto_increment;$/u);
  assert.equal(await write({ kind: 'column', name: 'id' }, late), 'alter table qd_plain\n    add id int auto_increment;\n\n');
  assert.equal(await write({ kind: 'column', name: 'k' }, late), 'alter table qd_plain\n    add k int null;\n\n');
  const trigger = { object: { schema: 'rocketbrain_fixture', name: 'qd_before', kind: 'trigger' }, dialect: 'mariadb', source: 'CREATE DEFINER=`rb_fixture`@`127.0.0.1` TRIGGER qd_before BEFORE INSERT ON qd_trig FOR EACH ROW SET NEW.n = 1' };
  assert.equal(await write(undefined, trigger), 'create definer = rb_fixture@`127.0.0.1` trigger rocketbrain_fixture.qd_before\n    before insert\n    on rocketbrain_fixture.qd_trig\n    for each row\n    SET NEW.n = 1;\n\n');
});

test('the caret goes to the name of a part, and to the start when it has none', async () => {
  const text = await renderDefinition({ object: { schema: 'x', name: 'qd_child', kind: 'table' }, dialect: 'mariadb', source: recorded.objects.find(item => item.name === 'qd_child').source }, metadata());
  const at = (kind, name) => { const place = placeOf(text, kind, name); return [text.slice(0, place).split('\n').length, text.slice(place, place + name.length)]; };
  assert.deepEqual([at('table', 'qd_child'), at('column', 'pa'), at('foreignKey', 'fk_one'), at('check', 'ck_pc')], [[2, 'qd_child'], [6, 'pa'], [16, 'fk_one'], [22, 'ck_pc']]);
  assert.equal(placeOf(text, 'key', '`PRIMARY`'), 0);
});

test('names that need them keep their backticks', async () => {
  const reserved = { ...loaded, object: { ...object, name: 'order' },
    source: 'CREATE TABLE `order` (`select` tinyint(1) NOT NULL, `odd``name` int(4) unsigned)' };
  assert.equal(await renderDefinition(reserved, metadata()), header +
    'create table `order`\n(\n    `select`    tinyint(1)      not null,\n    `odd``name` int(4) unsigned null\n);\n\n');
  const named = { ...loaded, object: { ...object, name: 'count' }, source: source.replace('departments', 'count') };
  assert.equal(await renderDefinition(named, metadata()), expected.replace('departments', 'count'));
  // With IGNORE_SPACE the server would read this name as a function.
  assert.equal(await renderDefinition(named, metadata({ mode: 'IGNORE_SPACE,STRICT_TRANS_TABLES' })), expected.replace('departments', '`count`'));
});

test('a statement that cannot be read keeps every character of SHOW CREATE', async () => {
  for (const raw of [source.replace('NOT NULL,', 'NOT NULL SOMETHING NEW,'), source.replaceAll('`', '"')]) assert.equal(await renderDefinition({ ...loaded, source: raw }, metadata()), header + raw);
  assert.equal(await renderDefinition(loaded, metadata({ mode: 'ANSI_QUOTES' })), header + source);
  assert.equal(await renderDefinition(loaded, async () => { throw new Error('missing metadata'); }), header + source);
});

for (const engine of ['mysql', 'mariadb']) {
  test(engine + ' managed DDL loads the real default engine and effective collation', {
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
        assert.equal(await renderDefinition(result, query), expected);
        const reserved = await loadSource(query, context, { ...object, name: 'order' });
        assert.match(await renderDefinition(reserved, query), /create table `order`\n\(\n/);
      } finally { await connection.end(); }
    } finally { await fixture.stop(); }
  });
}
