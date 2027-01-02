'use strict';

// What is written of a table whose engine is known through its JDBC driver only (src/db/jdbc-ddl.js, src/db/column-type.js), and the windows
// Confirm Drop, Truncate Table and SQL Generator for such an engine (src/db/tree-objects-vscode.js). The rows are those of Database Explorer.
// The stand-ins are the editor and the driver. What the driver answers is what those of H2, HSQLDB, Derby, PostgreSQL, Firebird and DuckDB answered
// about tables like these, and each engine made the same table again from the statements below.

const assert = require('node:assert/strict');
const test = require('node:test');
const { SchemaTree } = require('../src/db/database-explorer-tree');
const { createDerbyProfileTree, createFirebirdProfileTree, createH2ProfileTree, createHSQLDBProfileTree, createCockroachProfileTree, createOracleProfileTree } = require('../src/db/engine-trees');
const { driverDetail } = require('../src/db/engine-tree');
const { defaults } = require('../src/db/explorer-view-options');
const { createLiveConsoles } = require('../src/db/live/live-consoles');
const { createTreeObjects } = require('../src/db/tree-objects-vscode');
const { typeText } = require('../src/db/column-type');
const { jdbcTable, jdbcView } = require('../src/db/jdbc-ddl');

test('HSQLDB writes a generated not-null check once and preserves named and non-equivalent checks', () => {
  const detail = { columns: [{ name: 'N', type: 'INTEGER', nullable: false }, { name: 'M', type: 'INTEGER', nullable: true }], checks: [
    { name: 'SYS_CT_10093', text: '(PUBLIC.QA_RULES.N IS NOT NULL)' }, { name: 'NONEMPTY', text: '(PUBLIC.QA_RULES.N IS NOT NULL)' },
    { name: 'SYS_CT_10094', text: '(PUBLIC.QA_RULES.N>0)' }, { name: 'SYS_CT_10095', text: '(PUBLIC.QA_RULES.M IS NOT NULL)' }] };
  const options = { name: 'QA_RULES', schema: 'PUBLIC', dialect: 'hsqldb', detail };
  const sql = jdbcTable(options);
  assert.match(sql, /N INTEGER not null/u);
  assert.deepEqual(sql.match(/(?<=constraint )\w+/gu), ['NONEMPTY', 'SYS_CT_10094', 'SYS_CT_10095']);
  assert.match(jdbcTable({ ...options, only: { kind: 'check', name: 'SYS_CT_10093' } }), /constraint SYS_CT_10093/u);
});

test('view definitions preserve quoted columns, materialization, and the query as stored', () => {
  const detail = { columns: [{ name: 'Mixed' }, { name: 'id' }], viewDefinition: 'SELECT title, id FROM shelf;' };
  const options = { name: 'recent', schema: 'reports', qualified: true, dialect: 'postgresql', type: 'materialized view', heading: false, detail };
  assert.equal(jdbcView(options), 'create materialized view reports.recent ("Mixed", id) as\nSELECT title, id FROM shelf;\n\n');
  const marked = { ...detail, comment: "report's view", columns: [{ name: 'Mixed', comment: 'label' }, { name: 'id' }] };
  assert.ok(jdbcView({ ...options, detail: marked }).endsWith(`comment on materialized view reports.recent is 'report''s view';\n\ncomment on column reports.recent."Mixed" is 'label';\n\n`));
  assert.throws(() => jdbcView({ ...options, detail: { ...marked, commentsTruncated: true } }), /complete comments/u);
  assert.throws(() => jdbcView({ ...options, detail: { ...detail, truncated: true } }), /all columns/u);
  const derby = { ...options, type: undefined, dialect: 'derby', name: '$&', schema: 'APP', detail: { viewDefinition: 'CREATE VIEW "old.schema"."ab""c"("Output") AS select 1 from t -- comment' } };
  assert.equal(jdbcView(derby), 'create view APP."$&"("Output") AS select 1 from t -- comment\n;\n\n');
  assert.throws(() => jdbcView({ ...derby, detail: { viewDefinition: 'create view' } }), /header/u);
});

const NO_LIMIT = 2147483647;
/** A column as a driver tells it: its name, then the name, the number, the size and the decimals of its type. */
const told = (name, typeName, jdbcType, precision = null, scale = null, more) => ({ name, typeName, jdbcType, precision, scale, ...more });
const written = (types, dialect) => types.map(([, ...type]) => typeText(told('C', ...type), dialect));

test('H2: a type keeps the length, the digits and the size it was made with', () => {
  const types = [
    ['TIME', 'TIME', 92, 8, 0], ['TIME(3)', 'TIME', 92, 12, 3], ['TIME(6) WITH TIME ZONE', 'TIME WITH TIME ZONE', 2013, 21, 6], ['TIME WITH TIME ZONE', 'TIME WITH TIME ZONE', 2013, 14, 0],
    ['TIMESTAMP', 'TIMESTAMP', 93, 26, 6], ['TIMESTAMP(3)', 'TIMESTAMP', 93, 23, 3], ['TIMESTAMP(9) WITH TIME ZONE', 'TIMESTAMP WITH TIME ZONE', 2014, 35, 9], ['TIMESTAMP(0) WITH TIME ZONE', 'TIMESTAMP WITH TIME ZONE', 2014, 25, 0],
    ['INTERVAL YEAR', 'INTERVAL YEAR', 1111, 2, 0], ['INTERVAL YEAR(5)', 'INTERVAL YEAR', 1111, 5, 0], ['INTERVAL YEAR(4) TO MONTH', 'INTERVAL YEAR TO MONTH', 1111, 4, 0], ['INTERVAL DAY(6) TO SECOND', 'INTERVAL DAY TO SECOND', 1111, 6, 6],
    ['INTERVAL DAY TO SECOND(3)', 'INTERVAL DAY TO SECOND', 1111, 2, 3], ['INTERVAL MINUTE(3) TO SECOND(0)', 'INTERVAL MINUTE TO SECOND', 1111, 3, 0], ['INTERVAL SECOND', 'INTERVAL SECOND', 1111, 2, 6], ['INTERVAL SECOND(8, 2)', 'INTERVAL SECOND', 1111, 8, 2],
    ['INTEGER ARRAY', 'INTEGER ARRAY', 2003, 65536, 0], ['INTEGER ARRAY[3]', 'INTEGER ARRAY', 2003, 3, 0], ['CHARACTER VARYING ARRAY', 'CHARACTER VARYING ARRAY', 2003, 65536, 0], ['CHARACTER VARYING(20) ARRAY[4]', 'CHARACTER VARYING(20) ARRAY', 2003, 4, 0],
    ['DECFLOAT', 'DECFLOAT', 2, 100000, 0], ['DECFLOAT(20)', 'DECFLOAT', 2, 20, 0], ['NUMERIC(12, 2)', 'NUMERIC', 2, 12, 2], ['INTEGER', 'INTEGER', 4, 32, 0], ['CHARACTER VARYING', 'CHARACTER VARYING', 12, 1000000000, 0],
    ['CHARACTER VARYING(200000)', 'CHARACTER VARYING', 12, 200000, 0], ['BINARY LARGE OBJECT', 'BINARY LARGE OBJECT', 2004, NO_LIMIT, 0], ['BINARY LARGE OBJECT(2000)', 'BINARY LARGE OBJECT', 2004, 2000, 0], ["ENUM('a', 'b')", "ENUM('a', 'b')", 1111, 1, 0]];
  assert.deepEqual(written(types), types.map(([text]) => text));
});

test('HSQLDB: the digits of a time and of an interval are told by the length of their text', () => {
  const types = [
    ['BIT', 'BIT', -7, 1], ['BIT(8)', 'BIT', -7, 8], ['BIT VARYING(16)', 'BIT VARYING', -7, 16], ['BIT VARYING(1)', 'BIT VARYING', -7, 1], ['TIME', 'TIME', 92, 8], ['TIME(3)', 'TIME', 92, 12], ['TIME(6) WITH TIME ZONE', 'TIME WITH TIME ZONE', 2013, 21],
    ['TIMESTAMP', 'TIMESTAMP', 93, 26], ['TIMESTAMP(9)', 'TIMESTAMP', 93, 29], ['TIMESTAMP WITH TIME ZONE', 'TIMESTAMP WITH TIME ZONE', 2014, 32], ['TIMESTAMP(9) WITH TIME ZONE', 'TIMESTAMP WITH TIME ZONE', 2014, 35],
    ['INTERVAL YEAR(5)', 'INTERVAL YEAR', 12, 6], ['INTERVAL YEAR TO MONTH', 'INTERVAL YEAR TO MONTH', 12, 6], ['INTERVAL YEAR(4) TO MONTH', 'INTERVAL YEAR TO MONTH', 12, 8], ['INTERVAL HOUR(5) TO MINUTE', 'INTERVAL HOUR TO MINUTE', 12, 9],
    ['INTERVAL DAY TO SECOND', 'INTERVAL DAY TO SECOND', 12, 19], ['VARCHAR(16777216)', 'VARCHAR', 12, 16777216], ['VARBINARY(200)', 'VARBINARY', -3, 200], ['BLOB', 'BLOB', 2004, 1073741824], ['CLOB(300)', 'CLOB', 2005, 300],
    ['VARCHAR(20) ARRAY[4]', 'VARCHAR(20) ARRAY[4]', 2003, 0], ['DECIMAL(38, 10)', 'DECIMAL', 3, 38, 10]];
  assert.deepEqual(written(types), types.map(([text]) => text));
});

test('digits that only the engine tells are written where the engine keeps them', () => {
  const h2 = [['TIMESTAMP(9)', 'TIMESTAMP', 93, 29, 9], ['TIMESTAMP(0)', 'TIMESTAMP', 93, 19, 0], ['TIMESTAMP', 'TIMESTAMP', 93, 26, 6], ['TIME(4)', 'TIME', 92, 13, 4], ['TIME', 'TIME', 92, 8, 0]];
  const hsqldb = [['TIMESTAMP(4)', 'TIMESTAMP', 93, 24], ['TIME(4)', 'TIME', 92, 13], ['TIME(4) WITH TIME ZONE', 'TIME WITH TIME ZONE', 2013, 19], ['TIMESTAMP(0)', 'TIMESTAMP', 93, 19], ['TIMESTAMP', 'TIMESTAMP', 93, 26]];
  assert.deepEqual([written(h2, 'h2'), written(hsqldb, 'hsqldb')], [h2, hsqldb].map(types => types.map(([text]) => text)));
  // The same numbers of the engines that have no such digits: they would refuse them.
  assert.deepEqual([typeText(told('C', 'TIMESTAMP', 93, 29, 9), 'derby'), typeText(told('C', 'TIMESTAMP', 93, 24), 'firebird'), typeText(told('C', 'TIME', 92, 13), 'firebird')], ['TIMESTAMP', 'TIMESTAMP', 'TIME']);
});

test('Derby: a type is written as Derby reads it', () => {
  const types = [
    ['CHAR(4) FOR BIT DATA', 'CHAR () FOR BIT DATA', -2, 4], ['VARCHAR(16) FOR BIT DATA', 'VARCHAR () FOR BIT DATA', -3, 16], ['LONG VARCHAR', 'LONG VARCHAR', -1, 32700], ['LONG VARCHAR FOR BIT DATA', 'LONG VARCHAR FOR BIT DATA', -4, 32700],
    ['BLOB', 'BLOB', 2004, NO_LIMIT], ['BLOB(1024)', 'BLOB', 2004, 1024], ['CLOB(65536)', 'CLOB', 2005, 65536], ['TIMESTAMP', 'TIMESTAMP', 93, 29, 9], ['TIME', 'TIME', 92, 8, 0], ['VARCHAR(80)', 'VARCHAR', 12, 80], ['DECIMAL(12, 2)', 'DECIMAL', 3, 12, 2]];
  assert.deepEqual(written(types), types.map(([text]) => text));
});

test('PostgreSQL, Firebird and DuckDB: bits, digits and bytes stay what they are', () => {
  const types = [
    // PostgreSQL. Its driver gives a scale of -2 as 2046.
    ['bit', 'bit', -7, 1, 0], ['bit(8)', 'bit', -7, 8, 0], ['varbit', 'varbit', 1111, NO_LIMIT, 0], ['varbit(5)', 'varbit', 1111, 5, 0], ['bool', 'bool', -7, 1, 0], ['time', 'time', 92, 15, 6], ['time(0)', 'time', 92, 8, 0], ['timetz(2)', 'timetz', 92, 17, 2],
    ['timestamp', 'timestamp', 93, 29, 6], ['timestamp(0)', 'timestamp', 93, 22, 0], ['timestamptz(3)', 'timestamptz', 93, 32, 3], ['interval', 'interval', 1111, 49, 65535], ['interval(3)', 'interval', 1111, 49, 3], ['_timestamp(3)', '_timestamp', 2003, 26, 3],
    ['_int4', '_int4', 2003, 10, 0], ['numeric', 'numeric', 2, 0], ['numeric(5, -2)', 'numeric', 2, 5, 2046], ['varchar', 'varchar', 12, NO_LIMIT, 0], ['bpchar(10)', 'bpchar', 1, 10, 0], ['text', 'text', 12, NO_LIMIT, 0],
    // Firebird. A result says 0 decimals of its timestamps.
    ['DECFLOAT(16)', 'DECFLOAT', 2015, 16], ['CHAR(4) CHARACTER SET OCTETS', 'CHAR', -2, 4], ['VARCHAR(16) CHARACTER SET OCTETS', 'VARCHAR', -3, 16], ['CHAR(4)', 'CHAR', 1, 4], ['BLOB SUB_TYPE TEXT', 'BLOB SUB_TYPE TEXT', -1], ['TIME', 'TIME', 92, 13],
    ['TIMESTAMP', 'TIMESTAMP', 93, 24], ['TIMESTAMP', 'TIMESTAMP', 93, 19, 0], ['TIMESTAMP WITH TIME ZONE', 'TIMESTAMP WITH TIME ZONE', 2014, 30, 0], ['TIME WITH TIME ZONE', 'TIME WITH TIME ZONE', 2013, 19],
    // DuckDB.
    ['DECIMAL(12,2)', 'DECIMAL(12,2)', 3, 12, 2], ['INTEGER[3]', 'INTEGER[3]', 2003], ['TIMESTAMP', 'TIMESTAMP', 93], ['STRUCT(a INTEGER)', 'STRUCT(a INTEGER)', 2002]];
  assert.deepEqual(written(types), types.map(([text]) => text));
});

test('other drivers: a size that is none of the type is not written', () => {
  const types = [
    // Oracle takes no size for a large object but wants one for RAW; SQL Server counts the bytes of a timestamp; MySQL keeps no digits without being asked.
    ['CLOB', 'CLOB', 2005, 4000], ['RAW(16)', 'RAW', -3, 16], ['NUMBER(38)', 'NUMBER', 3, 38, -127], ['TIMESTAMP(6)', 'TIMESTAMP(6)', 93, 11, 6], ['timestamp', 'timestamp', -2, 8], ['timestamp', 'timestamp', -2, 8, 0], ['TIMESTAMP', 'TIMESTAMP', 93, 19], ['TIME(3)', 'TIME', 92, 12]];
  assert.deepEqual(written(types), types.map(([text]) => text));
  assert.equal(typeText({}), '');
});

class EventEmitter { constructor() { this.event = () => ({ dispose() {} }); } fire() {} dispose() {} }
class TreeItem { constructor(label, collapsibleState) { this.label = label; this.collapsibleState = collapsibleState; } }
class ThemeIcon { constructor(id) { this.id = id; } }
const TREES = { derby: ['attachDerbySource', createDerbyProfileTree], firebird: ['attachFirebirdSource', createFirebirdProfileTree], h2: ['attachH2Source', createH2ProfileTree], hsqldb: ['attachHSQLDBSource', createHSQLDBProfileTree],
  cockroach: ['attachCockroachSource', createCockroachProfileTree], oracle: ['attachOracleSource', createOracleProfileTree] };

/**
 * Database Explorer over one source of `engine` whose driver tells of `tables`: { name: { kind, columns, keys, foreignKeys, indexes } }. `answer`
 * is what the windows are answered with, `reply(sql)` the rows the engine gives when it is asked.
 */
function explorer(t, engine, tables, { schema = 'SHOP', reply = () => [] } = {}) {
  const asked = [], copied = [], generated = [], opened = [], queries = [], answers = {};
  const vscode = { EventEmitter, TreeItem, ThemeIcon, TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 }, workspace: { isTrusted: true }, window: {}, env: { clipboard: { writeText: async text => { copied.push(text); } } },
    commands: { executeCommand: async (command, request) => { if (command === 'rocketbrain.desktop.statements') asked.push(request); return answers[command]; } } };
  const at = schema ? { schema } : {}, objects = Object.entries(tables).map(([name, { kind = 'TABLE' }]) => ({ ...at, name, kind })), saved = { id: 'one', revision: 'r1', profile: { name: 'one source', schema } };
  const now = { id: 'one', profileId: 'one', revision: 'r1', connectionId: 'c1', connection: at, objects }, adapter = { list: () => [saved], session: () => now, active: () => ({ ...now, catalog: { connection: at, objects } }), closeSaved() {},
    consoleRoute: () => ({ profile: {}, credential: {}, database: schema }), describeObject: async ({ object }) => { const { columns = [told('ID', 'INTEGER', 4)], keys = [], foreignKeys = [], indexes = [] } = tables[object.name]; return { columns, keys, foreignKeys, indexes }; } };
  const [attach, create] = TREES[engine], tree = new SchemaTree({ desktop: true, mysql: false, sampleData: false }, vscode, () => defaults);
  tree[attach](create(vscode, { adapter, options: () => defaults })); t.after(() => tree.dispose());
  const database = { databaseExplorerChildren: row => tree.getChildren(row), selectedDatabaseExplorerItem: () => undefined };
  const live = createLiveConsoles({ execute: vscode.commands.executeCommand, database, sources: {}, sqliteTree: {}, sqliteAdapter: { list: () => [] }, adapters: { [engine]: adapter } });
  const service = { openSession: async () => {}, closeSession: async () => {}, query: async sql => { queries.push(sql); return { rows: reply(sql) }; } };
  const actions = createTreeObjects(vscode, { database, dbConnections: { liveConsoles: { ...live, lend: async (_item, work) => work(service) } }, generator: { show: async target => { generated.push(target); } },
    objectSources: { openSourceDefinition: async ({ read }) => { const { text, at: place } = await read(); opened.push(text.slice(place).split('\n')[0]); } } });
  /** The row under these names, from the schema down. */
  async function row(...names) {
    const [source] = await tree.getChildren(); let [found] = await tree.getChildren(source);
    for (const name of names) { const rows = await tree.getChildren(found); found = rows.find(item => String(item.label?.label ?? item.label) === name); assert.ok(found, `${name} is a row among ${rows.map(item => item.label).join(', ')}`); }
    return found;
  }
  /** The boxes a window has, and its statements without a tick and with all of them. */
  async function windowOf(action, ...names) {
    assert.deepEqual(await actions[action](await row(...names)), { state: 'cancelled' });
    const { boxes, texts } = asked.pop(), way = action === 'truncate' ? '' : 'auto';
    const of = tick => texts[[...way ? [way] : [], ...boxes.map(() => tick)].join('.')].replace(/\s*\n\s*/gu, ' ');
    return [boxes, of(0), of(1)];
  }
  return { actions, copied, generated, opened, queries, row, windowOf, ddl: async (...names) => { await actions.copyDdl(await row(...names)); return copied.pop(); } };
}

const EXISTS = 'Use IF EXISTS syntax', CASCADE = 'Use DROP CASCADE syntax', DELETE = 'Use DELETE statement instead of TRUNCATE';
const id = told('ID', 'INTEGER', 4, 10, 0, { nullable: false }), box = told('BOX_ID', 'INTEGER', 4, 10, 0), size = told('SIZE_CM', 'INTEGER', 4, 10, 0);
const link = (name, more) => ({ name, schema: 'SHOP', table: 'BOX', columns: ['BOX_ID'], referenced: ['ID'], ...more });
const madeByDerby = 'SQL0000000084-7d1c40aa-019f-4c1e-9b7e-0000285a1e30';

test('Derby: a table is written with types Derby reads, and without the index it made for the foreign key', async t => {
  const { ddl } = explorer(t, 'derby', { BOX: {}, ITEM: { columns: [id, box, told('CODE', 'CHAR () FOR BIT DATA', -2, 4), told('NOTE', 'LONG VARCHAR', -1, 32700), told('PHOTO', 'BLOB', 2004, 1048576)], keys: [{ name: 'ITEM_PK', primary: true, columns: ['ID'] }],
    foreignKeys: [link('ITEM_BOX')], indexes: [{ name: 'SQL0000000083-7d1c40aa-019f-4c1e-9b7e-0000285a1e30', unique: true, columns: ['ID'], where: '' }, { name: madeByDerby, unique: false, columns: ['BOX_ID'], where: '' }] } });
  assert.equal(await ddl('tables', 'ITEM'), `create table SHOP.ITEM
(
    ID     INTEGER not null
        constraint ITEM_PK
            primary key,
    BOX_ID INTEGER
        constraint ITEM_BOX
            references SHOP.BOX (ID),
    CODE   CHAR(4) FOR BIT DATA,
    NOTE   LONG VARCHAR,
    PHOTO  BLOB(1048576)
);

`);
  assert.equal(await ddl('tables', 'ITEM', 'columns', 'CODE'), 'alter table ITEM\n    add CODE CHAR(4) FOR BIT DATA;\n\n');
});

test('H2: the index of a foreign key is made by the key, and an index of the user on the same column stays', async t => {
  const indexes = [{ name: 'PRIMARY_KEY_2', unique: true, columns: ['ID'], where: '' }, { name: 'ITEM_BOX_INDEX_2', unique: false, columns: ['BOX_ID'], where: '' }, { name: 'BY_BOX', unique: false, columns: ['BOX_ID'], where: '' }, { name: 'ITEM_SIZE_INDEX_7', unique: false, columns: ['SIZE_CM'], where: '' }];
  const { ddl } = explorer(t, 'h2', { BOX: {}, ITEM: { columns: [id, box, size], keys: [{ name: 'ITEM_PK', primary: true, columns: ['ID'] }], foreignKeys: [link('ITEM_BOX')], indexes },
    // A key without a name of its own.
    CRATE: { columns: [box], foreignKeys: [link('CONSTRAINT_3D')], indexes: [{ name: 'CONSTRAINT_INDEX_3', unique: false, columns: ['BOX_ID'], where: '' }] } });
  const text = await ddl('tables', 'ITEM');
  assert.deepEqual([...text.matchAll(/^create.* index .*\n.*/gmu)].map(([found]) => found), ['create index BY_BOX\n    on SHOP.ITEM (BOX_ID);', 'create index ITEM_SIZE_INDEX_7\n    on SHOP.ITEM (SIZE_CM);']);
  assert.doesNotMatch(await ddl('tables', 'CRATE'), /index/iu);
  assert.equal(await ddl('tables', 'ITEM', 'indexes', 'ITEM_BOX_INDEX_2'), 'create index ITEM_BOX_INDEX_2\n    on SHOP.ITEM (BOX_ID);\n\n', 'its own row still says what it is');
});

const falling = [{ name: 'ITEM_FALLING', unique: false, columns: ['SIZE_CM desc'], where: '' }, { name: 'ITEM_ONCE', unique: true, columns: ['BOX_ID', 'SIZE_CM desc'], where: '' }];
test('a unique index with a direction is written as an index and not as a constraint over a column that does not exist', async t => {
  const { actions, ddl, opened, row } = explorer(t, 'h2', { ITEM: { columns: [box, size], indexes: falling } });
  assert.equal(await ddl('tables', 'ITEM'), 'create table SHOP.ITEM\n(\n    BOX_ID  INTEGER,\n    SIZE_CM INTEGER\n);\n\ncreate index ITEM_FALLING\n    on SHOP.ITEM (SIZE_CM desc);\n\ncreate unique index ITEM_ONCE\n    on SHOP.ITEM (BOX_ID asc, SIZE_CM desc);\n\n');
  // Database Explorer shows it among the keys too.
  assert.equal(await ddl('tables', 'ITEM', 'keys', 'ITEM_ONCE'), 'create unique index ITEM_ONCE\n    on SHOP.ITEM (BOX_ID asc, SIZE_CM desc);\n\n');
  await actions.goToDdl(await row('tables', 'ITEM', 'keys', 'ITEM_ONCE'));
  assert.deepEqual(opened, ['ITEM_ONCE']);
});

test('Firebird: a whole index is descending, and one over an expression is computed', async t => {
  const { ddl } = explorer(t, 'firebird', { BOX: {}, ITEM: { columns: [box, size, told('NOTE', 'VARCHAR', 12, 20)], foreignKeys: [link('INTEG_12', { schema: undefined })], indexes: [{ name: 'ITEM_FALLING', unique: false, columns: ['BOX_ID desc', 'SIZE_CM desc'], where: '' },
    { name: 'ITEM_ONCE', unique: true, columns: ['SIZE_CM desc'], where: '' }, { name: 'ITEM_LOUD', unique: false, columns: ['(upper(NOTE))'], where: '' }, { name: 'RDB$FOREIGN7', unique: false, columns: ['BOX_ID'], where: '' }] } }, { schema: '' });
  const text = await ddl('tables', 'ITEM');
  assert.equal(text.slice(text.indexOf(');\n') + 4), 'create descending index ITEM_FALLING\n    on ITEM (BOX_ID, SIZE_CM);\n\ncreate index ITEM_LOUD\n    on ITEM computed by (upper(NOTE));\n\ncreate unique descending index ITEM_ONCE\n    on ITEM (SIZE_CM);\n\n');
  assert.doesNotMatch(text, /RDB\$|unique \(|\n {8}unique| desc\b/u);
});

test('PostgreSQL: an expression in an index is no name, and a unique index with a condition is no constraint', () => {
  const columns = [told('id', 'int4', 4, 10, 0), told('note', 'varchar', 12, 20, 0), told('b desc', 'int4', 4, 10, 0)];
  const detail = driverDetail({ columns, indexes: [{ name: 'by_text', unique: false, columns: ['lower((note)::text)', 'id desc'], where: '' }, { name: 'once', unique: true, columns: ['id'], where: '(note IS NOT NULL)' },
    { name: 'plain', unique: true, columns: ['note'], where: '' }, { name: 'odd', unique: false, columns: ['b desc'], where: '' }] });
  assert.equal(jdbcTable({ name: 'item', detail, dialect: 'postgresql', heading: false }), `create table item
(
    id       int4,
    note     varchar(20)
        constraint plain
            unique,
    "b desc" int4
);

create index by_text
    on item (lower((note)::text) asc, id desc);

create index odd
    on item ("b desc");

create unique index once
    on item (id)
    where (note IS NOT NULL);

`);
});

test('Confirm Drop has the boxes the engine has a word for, and each does what it says', async t => {
  const crate = { columns: [id, size], keys: [{ name: 'CRATE_PK', primary: true, columns: ['ID'] }], indexes: [{ name: 'BY_SIZE', unique: false, columns: ['SIZE_CM'], where: '' }] }, on = (engine, more) => explorer(t, engine, { CRATE: crate }, more).windowOf;
  assert.deepEqual(await on('derby')('drop', 'tables', 'CRATE'), [[], 'drop table CRATE;', 'drop table CRATE;']);
  // Dropping a column of Derby takes what needs it along only when it is asked to.
  assert.deepEqual(await on('derby')('drop', 'tables', 'CRATE', 'columns', 'SIZE_CM'), [[CASCADE], 'alter table CRATE drop column SIZE_CM restrict;', 'alter table CRATE drop column SIZE_CM cascade;']);
  assert.deepEqual(await on('firebird', { schema: '' })('drop', 'tables', 'CRATE'), [[], 'drop table CRATE;', 'drop table CRATE;']);
  assert.deepEqual(await on('h2')('drop', 'tables', 'CRATE'), [[EXISTS, CASCADE], 'drop table CRATE;', 'drop table if exists CRATE cascade;']);
  assert.deepEqual(await on('h2')('drop', 'tables', 'CRATE', 'indexes', 'BY_SIZE'), [[EXISTS], 'drop index BY_SIZE;', 'drop index if exists BY_SIZE;']);
  // The only box of a window stands for its own choice, also where the one before it is missing.
  assert.deepEqual(await on('oracle')('drop', 'tables', 'CRATE'), [[CASCADE], 'drop table CRATE;', 'drop table CRATE cascade constraints;']);
});

test('Truncate Table offers DELETE where there is a TRUNCATE to replace', async t => {
  assert.deepEqual(await explorer(t, 'derby', { CRATE: {} }).windowOf('truncate', 'tables', 'CRATE'), [[DELETE], 'truncate table CRATE;', 'delete from CRATE;']);
  assert.deepEqual(await explorer(t, 'firebird', { CRATE: {} }, { schema: '' }).windowOf('truncate', 'tables', 'CRATE'), [[], 'delete from CRATE;', 'delete from CRATE;']);
});

test('Drop of a unique key names its constraint, and Drop Primary Key the name the key has', async t => {
  const crate = { columns: [id, size, box], keys: [{ name: 'CRATE_PK', primary: true, columns: ['ID'] }], indexes: [{ name: 'CRATE_UQ_INDEX_3', unique: true, columns: ['SIZE_CM'], where: '' }, { name: 'ONE_BOX', unique: true, columns: ['BOX_ID'], where: '' }] };
  const h2 = explorer(t, 'h2', { CRATE: crate, LOOSE: {} }, { reply: sql => /TABLE_NAME = 'CRATE'/u.test(sql) ? [['CRATE_UQ_INDEX_3', 'CRATE_UQ']] : [] });
  assert.deepEqual((await h2.windowOf('drop', 'tables', 'CRATE', 'keys', 'CRATE_UQ_INDEX_3'))[1], 'alter table CRATE drop constraint CRATE_UQ;');
  assert.deepEqual((await h2.windowOf('drop', 'tables', 'CRATE', 'keys', 'ONE_BOX'))[1], 'drop index ONE_BOX;', 'a unique index without a constraint is an index');
  assert.equal(h2.queries.length, 2);
  assert.deepEqual((await h2.windowOf('dropPrimaryKey', 'tables', 'CRATE'))[1], 'alter table CRATE drop constraint CRATE_PK;');
  await assert.rejects(async () => h2.actions.dropPrimaryKey(await h2.row('tables', 'LOOSE')), { message: 'This table has no primary key.' });
  assert.deepEqual((await explorer(t, 'cockroach', { CRATE: { ...crate, keys: [{ name: 'crate_pkey', primary: true, columns: ['ID'] }] } }, { schema: 'public' }).windowOf('dropPrimaryKey', 'tables', 'CRATE', 'columns', 'ID'))[1], 'alter table "CRATE" drop constraint crate_pkey;');
});

test('SQL Generator says what the DROP of the engine has', async t => {
  const canOf = async (engine, more) => { const { actions, generated, row } = explorer(t, engine, { CRATE: {} }, more); await actions.sqlGenerator(await row('tables')); return generated[0].can; };
  const can = (exists, cascade) => ({ modes: ['create', 'truncate', 'drop'], place: true, cascade, surrogate: true, ...(!exists && { exists }) });
  assert.deepEqual(await canOf('h2'), can(true, true));
  assert.deepEqual(await canOf('derby'), can(false, false));
  assert.deepEqual(await canOf('firebird', { schema: '' }), can(false, false));
  assert.deepEqual(await canOf('oracle'), can(false, true));
});
