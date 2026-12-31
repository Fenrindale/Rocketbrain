'use strict';

// The statements that Drop, Truncate Table and Rename of Database Explorer write for the engines behind a JDBC driver (src/db/tree-objects.js).
// H2, HSQLDB, Derby, PostgreSQL, Firebird and DuckDB took each of the texts below when they were asked, and refused the forms of MySQL.
// The rows are those of the application. The stand-ins are the editor and what a driver answers.

const assert = require('node:assert/strict');
const test = require('node:test');
const { DatabaseSync } = require('node:sqlite');
const { SchemaTree } = require('../src/db/database-explorer-tree');
const { createDerbyProfileTree, createFirebirdProfileTree } = require('../src/db/engine-trees');
const { defaults } = require('../src/db/explorer-view-options');
const { choicesFor, dependentsFirst, dropSql, namesOf, outermost, renamer, targetOf, truncateAll, truncateSql, withConstraints } = require('../src/db/tree-objects');

const named = (dialect, family = 'jdbc') => namesOf({ family, dialect });
const line = sql => sql.replace(/\s*\n\s*/gu, ' ');
/** The statement, or what the user is told when there is none. */
const said = write => { try { return line(write()); } catch (error) { return `! ${error.message}`; } };

const PARTS = { table: { kind: 'table', name: 'crate' }, view: { kind: 'view', name: 'tall' }, index: { kind: 'index', name: 'by_note', table: 'crate' }, trigger: { kind: 'trigger', name: 'stamp', table: 'crate' },
  column: { kind: 'column', name: 'note', table: 'crate' }, primary: { kind: 'key', primary: true, name: 'crate_pk', table: 'crate' }, unnamed: { kind: 'key', primary: true, name: undefined, table: 'crate' },
  key: { kind: 'key', name: 'crate_uq', table: 'crate' }, foreignKey: { kind: 'foreignKey', name: 'crate_fk', table: 'crate' }, check: { kind: 'check', name: 'crate_ck', table: 'crate' } };
const nameless = '! The name of this primary key is not known, and it can only be dropped by its name.', constraint = name => `alter table crate drop constraint ${name};`;
// Without a choice, and with both.
const FORMS = {
  h2: {
    table: ['drop table crate;', 'drop table if exists crate cascade;'], view: ['drop view tall;', 'drop view if exists tall cascade;'], index: ['drop index by_note;', 'drop index if exists by_note;'],
    trigger: ['drop trigger stamp;', 'drop trigger if exists stamp;'], column: 'alter table crate drop column note;', primary: [constraint('crate_pk'), 'alter table crate drop constraint crate_pk cascade;'],
    unnamed: 'alter table crate drop primary key;', key: [constraint('crate_uq'), 'alter table crate drop constraint crate_uq cascade;'], foreignKey: [constraint('crate_fk'), 'alter table crate drop constraint crate_fk cascade;'],
    check: [constraint('crate_ck'), 'alter table crate drop constraint crate_ck cascade;'] },
  hsqldb: {
    table: ['drop table crate;', 'drop table if exists crate cascade;'], view: ['drop view tall;', 'drop view if exists tall cascade;'], index: ['drop index by_note;', 'drop index if exists by_note;'],
    trigger: ['drop trigger stamp;', 'drop trigger if exists stamp;'], column: ['alter table crate drop column note;', 'alter table crate drop column note cascade;'],
    primary: [constraint('crate_pk'), 'alter table crate drop constraint crate_pk cascade;'], unnamed: 'alter table crate drop primary key;', key: [constraint('crate_uq'), 'alter table crate drop constraint crate_uq cascade;'] },
  derby: {
    table: 'drop table crate;', view: 'drop view tall;', index: 'drop index by_note;', trigger: 'drop trigger stamp;', column: ['alter table crate drop column note restrict;', 'alter table crate drop column note cascade;'],
    primary: constraint('crate_pk'), unnamed: 'alter table crate drop primary key;', key: constraint('crate_uq'), foreignKey: constraint('crate_fk'), check: constraint('crate_ck') },
  postgresql: {
    table: ['drop table crate;', 'drop table if exists crate cascade;'], view: ['drop view tall;', 'drop view if exists tall cascade;'], index: ['drop index by_note;', 'drop index if exists by_note cascade;'],
    trigger: ['drop trigger stamp on crate;', 'drop trigger if exists stamp on crate cascade;'], column: ['alter table crate drop column note;', 'alter table crate drop column note cascade;'],
    primary: [constraint('crate_pk'), 'alter table crate drop constraint crate_pk cascade;'], unnamed: nameless, key: [constraint('crate_uq'), 'alter table crate drop constraint crate_uq cascade;'] },
  firebird: {
    table: 'drop table crate;', view: 'drop view tall;', index: 'drop index by_note;', trigger: 'drop trigger stamp;', column: 'alter table crate drop note;',
    primary: constraint('crate_pk'), unnamed: nameless, key: constraint('crate_uq'), foreignKey: constraint('crate_fk'), check: constraint('crate_ck') },
  duckdb: {
    table: ['drop table crate;', 'drop table if exists crate;'], view: ['drop view tall;', 'drop view if exists tall;'], index: ['drop index by_note;', 'drop index if exists by_note;'], column: 'alter table crate drop column note;',
    primary: '! DuckDB cannot drop a key from a table.', key: '! DuckDB cannot drop a key from a table.', foreignKey: '! DuckDB cannot drop a foreign key from a table.', check: '! DuckDB cannot drop a check from a table.' },
  sqlserver: { table: ['drop table crate;', 'drop table if exists crate;'], index: ['drop index by_note on crate;', 'drop index if exists by_note on crate;'], key: constraint('crate_uq'), unnamed: nameless },
  oracle: { table: ['drop table crate;', 'drop table crate cascade constraints;'], index: 'drop index by_note;', key: [constraint('crate_uq'), 'alter table crate drop constraint crate_uq cascade;'] },
  clickhouse: { table: ['drop table crate;', 'drop table if exists crate;'], index: 'alter table crate drop index by_note;' },
  // MySQL and MariaDB behind a driver of the user take what they take without one.
  mysql: { table: ['drop table crate;', 'drop table if exists crate cascade;'], index: 'drop index by_note on crate;', primary: 'alter table crate drop primary key;', key: 'alter table crate drop key crate_uq;',
    foreignKey: 'alter table crate drop foreign key crate_fk;', check: constraint('crate_ck') },
  mariadb: { index: 'drop index by_note on crate;', key: 'alter table crate drop key crate_uq;' },
  // An engine that is not known gets the words of the standard.
  generic: { table: ['drop table crate;', 'drop table if exists crate cascade;'], key: constraint('crate_uq'), foreignKey: constraint('crate_fk') }
};
for (const [dialect, forms] of Object.entries(FORMS)) test(`${dialect}: each object is dropped with the words of the engine, and a choice it does not have changes nothing`, () => {
  // Oracle and Firebird write names that are not in capitals in quotes: the forms are told without them.
  const plain = text => text.replaceAll('"', '');
  for (const [part, form] of Object.entries(forms)) {
    const [without, both] = Array.isArray(form) ? form : [form, form];
    assert.equal(plain(said(() => dropSql(PARTS[part], named(dialect)))), without, part);
    assert.equal(plain(said(() => dropSql(PARTS[part], named(dialect), { ifExists: true, cascade: true }))), both, `${part} with both`);
  }
});

test('Truncate Table empties a table with DELETE where the engine has no TRUNCATE', () => {
  const crate = { kind: 'table', name: 'CRATE' };
  for (const dialect of ['h2', 'hsqldb', 'derby', 'oracle']) assert.deepEqual([{}, { useDelete: true }].map(choice => truncateSql(crate, named(dialect), choice)), ['truncate table CRATE;', 'delete\nfrom CRATE;'], dialect);
  // Nobody knows how another engine folds a name without quotes.
  assert.deepEqual([truncateSql(crate, named('generic')), dropSql(crate, named('generic'))], ['truncate table "CRATE";', 'drop table "CRATE";']);
  for (const useDelete of [false, true]) assert.equal(truncateSql(crate, named('firebird'), { useDelete }), 'delete\nfrom CRATE;');
  assert.equal(truncateSql({ ...crate, name: 'crate' }, named('sqlite')), 'delete\nfrom crate;');
  // ClickHouse deletes nothing without a condition.
  assert.equal(truncateSql(crate, named('clickhouse'), { useDelete: true }), 'delete\nfrom CRATE\nwhere true;');
});

test('Drop and Truncate name the table they were asked for where the engine keeps names in small letters', () => {
  // H2 with DATABASE_TO_LOWER=TRUE: ITEMS without quotes is the table items.
  const names = namesOf({ family: 'jdbc', dialect: 'h2', current: 'public', naming: { fold: 'lower', mark: '"' } }), at = name => ({ kind: 'table', schema: 'public', name });
  assert.deepEqual(['ITEMS', 'items'].map(name => [dropSql(at(name), names), truncateSql(at(name), names), truncateSql(at(name), names, { useDelete: true })]),
    [['drop table "ITEMS";', 'truncate table "ITEMS";', 'delete\nfrom "ITEMS";'], ['drop table items;', 'truncate table items;', 'delete\nfrom items;']]);
});

/** A table with the tables it refers to, as its row tells it. */
const linked = (name, ...links) => ({ kind: 'table', name, node: { details: async () => ({ foreignKeys: links.map(table => ({ table })) }) } });
test('Truncate of tables that refer to each other empties all of them or none', async () => {
  const both = await dependentsFirst([linked('BOX'), linked('CRATE', 'BOX')]), alone = await dependentsFirst([linked('BOX'), linked('LAMP')]), texts = (targets, dialect, choice) => truncateAll(targets, named(dialect), choice);
  // These refuse TRUNCATE of a table that another one refers to, also when that is empty: H2 [90106], Derby [XCL48], SQL Server and Oracle.
  for (const dialect of ['h2', 'derby', 'sqlserver', 'oracle']) assert.deepEqual(texts(both, dialect), ['truncate table CRATE;', 'delete\nfrom BOX;'], dialect);
  // PostgreSQL takes them together only.
  assert.deepEqual(texts(both.map(target => ({ ...target, name: target.name.toLowerCase() })), 'postgresql'), ['truncate table crate, box;']);
  assert.deepEqual(texts(both, 'h2', { useDelete: true }), ['delete\nfrom CRATE;', 'delete\nfrom BOX;']);
  assert.deepEqual([texts(alone, 'h2'), texts(both, 'hsqldb')], [['truncate table BOX;', 'truncate table LAMP;'], ['truncate table CRATE;', 'truncate table BOX;']]);
});

test('Drop goes from the parts of other tables over the views to the tables, and what stands below a chosen table goes with it', async () => {
  const view = { kind: 'view', name: 'TALL' }, key = { kind: 'foreignKey', name: 'TO_LAMP', table: 'SHELF' };
  assert.deepEqual((await dependentsFirst([linked('BOX'), view, linked('CRATE', 'BOX'), key])).map(target => target.name), ['TO_LAMP', 'TALL', 'CRATE', 'BOX']);
  // Without a table nothing depends on anything here, and the order is that of the selection.
  const some = [view, key];
  assert.equal(await dependentsFirst(some), some);
  const table = { id: 'crate' }, columns = { parent: table }, column = { id: 'crate.note', parent: columns }, other = { id: 'lamp.note', parent: { parent: { id: 'lamp' } } };
  assert.deepEqual(outermost([column, table, other]), [table, other]);
  // The tree makes its rows anew when it reads them again.
  assert.deepEqual(outermost([column, { id: 'crate' }]), [{ id: 'crate' }]);
});

test('SQLite: a check and a foreign key leave the table, and a key is told to stay', () => {
  const db = new DatabaseSync(':memory:'), names = named('sqlite', 'sqlite'), at = more => ({ schema: 'main', table: 'crate', ...more });
  db.exec('create table shelf (id integer primary key); create table crate (id integer primary key, size integer, constraint size_ck check (size > 0), constraint size_uq unique (size), constraint size_fk foreign key (size) references shelf (id))');
  const link = at({ kind: 'foreignKey', name: 'size_fk' }), text = () => db.prepare("select sql from sqlite_master where name = 'crate'").get().sql;
  db.exec(dropSql(at({ kind: 'check', name: 'size_ck' }), names, { ifExists: true, cascade: true }));
  assert.doesNotMatch(text(), /_ck/u);
  // SQLite takes a foreign key out since 3.54. An older one, as the desktop app can have it, is not asked at all: Modify Table makes the table again.
  const refused = version => ({ message: `SQLite ${version} cannot drop a foreign key from a table. Take it out in Modify Table…, which makes the table again.` }), statement = dropSql(link, names, { sqlite: '3.54.0' });
  assert.equal(statement, 'alter table main.crate\n    drop constraint size_fk;');
  assert.throws(() => dropSql(link, names, { sqlite: '3.53.4' }), refused('3.53.4'));
  if (Number(process.versions.sqlite.split('.')[1]) >= 54) { db.exec(dropSql(link, names)); assert.doesNotMatch(text(), /_fk/u); }
  else { assert.throws(() => db.exec(statement), /may not be dropped/u); assert.throws(() => dropSql(link, names), refused(process.versions.sqlite)); }
  assert.throws(() => db.exec('alter table crate drop constraint size_uq'), 'SQLite itself');
  assert.throws(() => dropSql(at({ kind: 'key', name: 'size_uq' }), names), { message: 'SQLite cannot drop a key from a table.' });
  db.close();
});

test('the choices that change something are told, so that a window shows no box without effect', () => {
  const choices = (dialect, ...kinds) => { const { ifExists, cascade, useDelete } = choicesFor(kinds.map(kind => PARTS[kind]), named(dialect)); return [ifExists && 'exists', cascade && 'cascade', useDelete && 'delete'].filter(Boolean).join(' '); };
  assert.equal(choices('h2', 'table'), 'exists cascade delete');
  assert.equal(choices('derby', 'table'), 'delete');
  assert.equal(choices('derby', 'table', 'column'), 'cascade');
  assert.equal(choices('firebird', 'table', 'view', 'index'), '');
  assert.equal(choices('duckdb', 'table'), 'exists delete');
  assert.equal(choices('postgresql', 'key'), 'cascade');
  assert.equal(choices('h2', 'unnamed'), '');
  assert.throws(() => choices('duckdb', 'table', 'key'), { message: 'DuckDB cannot drop a key from a table.' });
});

class TreeItem { constructor(label, collapsibleState) { this.label = label; this.collapsibleState = collapsibleState; } }
/** Database Explorer with one connected source. `tables`: what the driver tells of each. It has one connection, and refuses a question while it answers another. */
function explorer(createTree, connection, place, tables) {
  const vscode = { TreeItem, ThemeIcon: class {}, EventEmitter: class { constructor() { this.event = () => ({ dispose() {} }); } fire() {} }, TreeItemCollapsibleState: { None: 0, Collapsed: 1 }, workspace: { isTrusted: true } };
  const tree = new SchemaTree({ desktop: true, mysql: false, sampleData: false }, vscode, () => defaults), asked = []; let busy = false;
  const session = { profileId: 'p', revision: 'r', connectionId: 'c', connection, objects: Object.keys(tables).map(name => ({ ...place, name, kind: 'TABLE' })) };
  const source = createTree(vscode, { options: () => defaults, adapter: { list: () => [{ id: 'p', revision: 'r', profile: { name: 'shop' } }], session: () => session,
    async describeObject({ object }) {
      if (busy) throw Error('The connection is answering another question.');
      busy = true; asked.push(object.name);
      await new Promise(setImmediate);
      busy = false;
      return { columns: [{ name: 'ID', typeName: 'INTEGER' }], keys: [], foreignKeys: [], indexes: [], ...tables[object.name] };
    } } });
  tree[createTree === createDerbyProfileTree ? 'attachDerbySource' : 'attachFirebirdSource'](source);
  return { asked, async row(...labels) {
    let at;
    for (const label of ['shop', ...labels]) { const rows = await tree.getChildren(at); at = rows.find(row => (row.label?.label ?? row.label) === label); assert.ok(at, `${label} is one of ${rows.map(row => row.label?.label ?? row.label)}`); }
    return at;
  } };
}

test('tables that are dropped together are described one after the other, and one that refers to another goes first', async () => {
  const link = table => ({ foreignKeys: [{ name: `TO_${table}`, columns: ['ID'], table, referencedColumns: ['ID'] }] });
  const { asked, row } = explorer(createDerbyProfileTree, { schema: 'APP' }, { schema: 'APP' }, { BOX: {}, CRATE: link('BOX'), DEPOT: link('CRATE') });
  const targets = [];
  for (const name of ['BOX', 'CRATE', 'DEPOT']) targets.push(targetOf(await row('APP', 'tables', name)));
  const names = namesOf({ family: 'jdbc', dialect: 'derby', current: 'APP' });
  assert.deepEqual((await dependentsFirst(targets)).map(target => dropSql(target, names)), ['drop table DEPOT;', 'drop table CRATE;', 'drop table BOX;']);
  assert.deepEqual(asked, ['BOX', 'CRATE', 'DEPOT']);
});

test('two tables of the same name in two schemas are told apart', async () => {
  const table = (schema, name, ...links) => ({ kind: 'table', schema, name, node: { details: async () => ({ foreignKeys: links.map(other => ({ table: other })) }) } });
  const ordered = await dependentsFirst([table('ONE', 'BOX'), table('ONE', 'CRATE', 'BOX'), table('TWO', 'CRATE')]);
  assert.deepEqual(ordered.map(target => `${target.schema}.${target.name}`).filter(name => name.startsWith('ONE')), ['ONE.CRATE', 'ONE.BOX']);
});

test('an engine without schemas: no statement holds the label of the row its tables are in', async () => {
  const { row } = explorer(createFirebirdProfileTree, {}, {}, { CRATE: {} }), names = named('firebird');
  const [table, column, schema] = [await row('default', 'tables', 'CRATE'), await row('default', 'tables', 'CRATE', 'columns', 'ID'), await row('default')].map(targetOf);
  assert.deepEqual([table, column, schema].map(target => target.schema), [undefined, undefined, undefined]);
  for (const qualify of ['auto', 'always', 'never']) assert.deepEqual([table, column].map(target => line(dropSql(target, names, { qualify }))), ['drop table CRATE;', 'alter table CRATE drop ID;']);
  assert.equal(truncateSql(table, names), 'delete\nfrom CRATE;');
  assert.equal(line((await renamer(column, names))('CODE')[0]), 'alter table CRATE alter column ID to CODE;');
});

test('a catalog names the tables of a driver that leaves the schema empty', async () => {
  const { row } = explorer(createDerbyProfileTree, { catalog: 'depot' }, { catalog: 'depot', schema: '' }, { CRATE: {} });
  const table = await row('depot', 'tables', 'CRATE');
  assert.equal(targetOf(table).schema, 'depot');
  // The rows of an added driver hold the object of the driver a second time (src/db/jdbc-vscode.js), with its empty schema.
  assert.equal(targetOf(Object.assign(table, { kind: 'jdbc-object', object: { ...table.objectTarget.object } })).schema, 'depot');
});

test('no statement is written for a part whose table is not known', async () => {
  const lost = kind => ({ kind, name: 'note', schema: 'APP', table: undefined }), names = named('derby'), message = 'Database Explorer does not know the table of note. Refresh Database Explorer.';
  for (const kind of ['column', 'key', 'foreignKey', 'check']) assert.throws(() => dropSql(lost(kind), names), { message }, kind);
  await assert.rejects(renamer(lost('column'), names), { message });
});

/** What a data source lends: a service with sessions, which answers with `rows`. */
function lender(rows, fails) {
  const calls = [], service = { consoleQueryLimits: {}, openSession: async (id, options) => { calls.push(['open', options]); service.id = id; }, closeSession: async id => { calls.push(['close', id === service.id]); },
    async query(sql, { sessionId }) { assert.equal(sessionId, service.id); calls.push(['ask', sql]); if (fails) throw Error('The connection was lost.'); return { rows }; } };
  return { calls, lend: work => work(service) };
}
test('a unique key is dropped by the name of its constraint, and a unique index that has none as an index', async () => {
  const key = name => ({ kind: 'key', name, schema: 'APP', table: "CRATE'S" }), column = { kind: 'column', name: 'NOTE', schema: 'APP', table: 'CRATE' };
  for (const dialect of ['h2', 'derby', 'firebird', 'hsqldb', 'postgresql', 'duckdb']) {
    const names = named(dialect), { calls, lend } = lender([['CRATE_UQ_INDEX_8', 'CRATE_UQ']]);
    const found = await withConstraints([key('CRATE_UQ_INDEX_8'), column, key('BY_NOTE')], { names, lend });
    assert.deepEqual(found.map(({ kind, name }) => [kind, name]), [['key', 'CRATE_UQ'], ['column', 'NOTE'], ['index', 'BY_NOTE']], dialect);
    assert.deepEqual([calls[0], calls.at(-1)], [['open', { readOnly: true }], ['close', true]]);
    // The names are texts of the question, and an engine without schemas is not asked for one.
    const [, question] = calls[1];
    assert.match(question, /= 'CRATE''S'/u);
    assert.equal(question.includes("= 'APP'"), dialect !== 'firebird');
  }
  const failed = lender([], true);
  await assert.rejects(withConstraints([key('CRATE_UQ')], { names: named('h2'), lend: failed.lend }), /connection was lost/u);
  assert.deepEqual(failed.calls.at(-1), ['close', true]);
});

test('nothing is asked where the name of a key is its own', async () => {
  const lend = () => assert.fail('no connection is needed'), key = { kind: 'key', name: 'crate_uq', table: 'crate' };
  for (const [targets, names] of [[[key], named('mariadb', 'mysql')], [[key], named('mariadb')], [[{ ...key, primary: true }, { ...key, kind: 'foreignKey' }], named('h2')]]) assert.equal(await withConstraints(targets, { names, lend }), targets);
});

test('a new name behind a driver: MySQL keeps the table in its schema, and what cannot be renamed is named in words', async () => {
  const crate = { kind: 'table', name: 'crate', schema: 'stock' };
  for (const dialect of ['mysql', 'mariadb']) assert.deepEqual((await renamer(crate, namesOf({ family: 'jdbc', dialect, current: 'shop' })))('box'), ['rename table stock.crate to stock.box;']);
  for (const [kind, words] of [['index', 'an index'], ['foreignKey', 'a foreign key'], ['key', 'a key'], ['view', 'a view']])
    await assert.rejects(renamer({ kind, name: 'x', table: 'crate' }, named('derby')), { message: `Rocketbrain cannot rename ${words} of this engine.` });
});
