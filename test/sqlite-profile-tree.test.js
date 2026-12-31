'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createSqliteProfileTree } = require('../src/db/sqlite-profile-tree');
const { SchemaTree } = require('../src/db/database-explorer-tree');
const { rowsBelow } = require('./helpers/tree-rows');

class EventEmitter { constructor() { this.event = () => ({ dispose() {} }); } fire() {} dispose() {} }
class TreeItem { constructor(label, collapsibleState) { this.label = label; this.collapsibleState = collapsibleState; } }
class ThemeIcon { constructor(id) { this.id = id; } }
const vscode = { EventEmitter, TreeItem, ThemeIcon, workspace: { isTrusted: true },
  TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 } };

const object = (name, kind) => ({ name, kind, columns: [], keys: [], indexes: [], foreignKeys: [], checks: [], triggers: [] });

test('a missing virtual table module leaves the rest of a SQLite file searchable and editable', async t => {
  const { DatabaseSync } = require('node:sqlite');
  const { sqliteOutline } = require('../src/db/live/sqlite-outline');
  const { sqliteTable } = require('../src/db/live/sqlite-definition');
  // Simulate a file made with a module this SQLite does not load, entirely in memory.
  const db = new DatabaseSync(':memory:', { defensive: false });
  t.after(() => db.close());
  db.exec(`create table books(id integer primary key, title text);
    create view titles as select title from books;
    pragma writable_schema=on;
    insert into sqlite_schema(type,name,tbl_name,rootpage,sql)
      values('table','lookup','lookup',0,'CREATE VIRTUAL TABLE lookup USING absent_module(title)');
    pragma writable_schema=reset;`);
  const all = sql => db.prepare(sql).all();
  assert.throws(() => all('pragma table_xinfo(lookup)'), /absent_module/u);
  const source = createSqliteProfileTree(vscode, { read: async () => sqliteOutline(all),
    adapter: { list: () => [{ id: 'a', revision: 1, profile: { name: 'shop', file: 'shop.sqlite' } }] } });
  const rows = await rowsBelow(source, source.getChildren()[0]);
  const lookup = rows.find(row => row.kind === 'sqlite-object' && row.label === 'lookup');
  assert.deepEqual((await source.getChildren(lookup)).map(row => [row.kind, row.label]),
    [['source-problem', 'The list of columns may be incomplete.']]);
  assert.deepEqual((await source.search('title', ['column'])).map(row => row.schema), ['main.books', 'main.titles']);
  assert.equal((await source.search('look'))[0].name, 'lookup');
  const edit = sqliteTable(all, 'books');
  assert.deepEqual(edit.tables, [{ name: 'books', columns: ['id', 'title'], key: ['id'] }]);
  assert.ok(edit.names.includes('lookup'));
  assert.throws(() => sqliteTable(all, 'lookup'), /virtual table/u);
  for (const errcode of [5, 10, 11]) {
    const fail = sql => { if (sql.includes('table_xinfo')) throw Object.assign(Error('File failure'), { errcode }); return all(sql); };
    assert.throws(() => sqliteOutline(fail), /File failure/u);
    assert.throws(() => sqliteTable(fail, 'books'), /File failure/u);
  }
});

test('every saved SQLite file has its own tree, read when its row is opened and again after a refresh', async t => {
  const reads = [], saved = ['first', 'second'].map(id => ({ id, revision: 'revision-1', profile: { id, name: id + '.sqlite', file: `C:\\owned\\${id}.sqlite`, connectionType: 'default' } }));
  const source = createSqliteProfileTree(vscode, { adapter: { list: () => saved },
    read: async name => { reads.push(name); if (/second/u.test(name) && reads.length < 3) throw Error('unable to open database file'); return { schemas: [{ name: 'main', objects: [object('probe', 'table'), object('view_probe', 'view')] }], server: {} }; } });
  const tree = new SchemaTree({ desktop: true, mysql: false, sampleData: false }, vscode);
  t.after(() => { tree.dispose(); vscode.workspace.isTrusted = true; });
  tree.attachSqliteSource(source);
  const [first, second] = await tree.getChildren();
  assert.deepEqual([first.kind, first.collapsibleState, first.description, first.command, reads.length], ['sqlite-profile', vscode.TreeItemCollapsibleState.Collapsed, '1', undefined, 0]);
  const objects = async row => (await rowsBelow(tree, row)).filter(item => item.kind === 'sqlite-object');
  const found = await objects(first);
  assert.deepEqual(found.map(row => row.label), ['probe', 'view_probe']);
  assert.equal(found[0].contextValue, 'rocketbrain.sqliteObject');
  assert.deepEqual([found[0].command.command, found[0].command.arguments], ['rocketbrain.sqlite.openSavedObject', [{ profileId: 'first', revision: 'revision-1', object: { name: 'probe', kind: 'table' } }]]);
  assert.deepEqual(found[0].objectTarget, found[0].command.arguments[0]);
  // A file that cannot be read says so below its row, and the other keeps its tables.
  assert.deepEqual((await tree.getChildren(second)).map(row => [row.kind, row.label]), [['source-problem', 'unable to open database file']]);
  assert.equal((await objects(first)).length, 2);
  assert.equal(reads.length, 2);
  await source.refresh('second', 'revision-1');
  assert.deepEqual([(await objects(second)).length, reads.length], [2, 3]);
  source.forget('first');
  await objects(first);
  assert.equal(reads.length, 4);
  saved[0].revision = 'revision-2';
  assert.deepEqual(await tree.getChildren(first), []);
  await assert.rejects(source.refresh('first', 'revision-1'), /changed/u);
  vscode.workspace.isTrusted = false;
  assert.deepEqual(source.getChildren(), []);
});

test('a SQLite refresh failure marks only the last successful outline of the same file', async () => {
  const row = { id: 'a', revision: 1, profile: { name: 'books', file: 'a.sqlite' } };
  let name = 'book', reads = 0;
  const tree = createSqliteProfileTree(vscode, { adapter: { list: () => [row] }, read: async () => {
    reads++;
    if (!name) throw Error('file locked');
    return { schemas: [{ name: 'main', objects: [object(name, 'table')] }] };
  } });
  const objects = async () => (await rowsBelow(tree, tree.getChildren()[0])).filter(item => item.kind === 'sqlite-object')
    .map(item => [item.label, item.description]);
  assert.deepEqual(await tree.search('books', ['data-source']), []);
  assert.equal(reads, 0);
  assert.deepEqual(await objects(), [['book', undefined]]);
  const loaded = await tree.schemaDocumentation('a', 'main');
  name = '';
  for (let n = 0; n < 2; n++) {
    await assert.rejects(tree.refresh('a', 1), /locked/u);
    assert.deepEqual(await objects(), [['book', 'last known']]);
    assert.deepEqual(await tree.schemaDocumentation('a', 'main'), loaded);
    assert.deepEqual((await tree.search('book')).map(item => item.name), ['book']);
  }
  assert.equal(reads, 3);
  name = 'edition';
  await tree.refresh('a', 1);
  assert.deepEqual(await objects(), [['edition', undefined]]);
  assert.deepEqual(await tree.search('book'), []);
  name = '';
  tree.forget('a');
  assert.deepEqual(await objects(), [['edition', 'last known']]);
  row.profile.file = 'other.sqlite';
  assert.deepEqual(await objects(), []);
  assert.deepEqual(await tree.search('edition'), []);
  assert.equal((await tree.getChildren(tree.getChildren()[0]))[0].label, 'file locked');
  name = 'series';
  await tree.refresh('a', 1);
  name = '';
  row.revision++;
  assert.deepEqual(await objects(), []);
});

test('SQLite search and the tree discard an overlapping read after a newer refresh or a change of source', async () => {
  const rows = [{ id: 'a', revision: 1, profile: { name: 'books', file: 'a.sqlite' } }];
  const pending = [];
  const tree = createSqliteProfileTree(vscode, { adapter: { list: () => rows },
    read: () => new Promise(resolve => pending.push(name => resolve({ schemas: [{ name: 'main', objects: [object(name, 'table')] }] }))) });
  const first = tree.search('book'), refresh = tree.refresh('a', 1);
  await Promise.resolve();
  pending[1]('new_book');
  await refresh;
  pending[0]('old_book');
  assert.deepEqual((await first).map(item => item.name), ['new_book']);
  tree.forget('a');
  const changed = tree.search('book');
  await Promise.resolve();
  rows.length = 0;
  pending[2]('private_book');
  assert.deepEqual(await changed, []);
});

test('Search Everywhere finds the schemas, tables, views and columns of the saved files whose names hold the text', async () => {
  const saved = ['first', 'second'].map(id => ({ id, revision: 'r1', profile: { id, name: id + '.sqlite', file: `C:\\owned\\${id}.sqlite`, connectionType: 'default' } }));
  const source = createSqliteProfileTree(vscode, { adapter: { list: () => saved }, definition: async (file, name) => ({ name, kind: 'table', text: `-- auto-generated definition\ncreate table ${name} in ${file}` }),
    column: async (file, table, column) => ({ table, column, text: `alter table ${table}\n    add ${column} text;` }),
    script: async (file, what, options) => `create ${what.unique ? 'unique ' : ''}index ${what.name}\n    on ${what.table} (${what.columns.join(', ')}); ${JSON.stringify(options)}`, read: async file => {
    if (/first/u.test(file)) return { schemas: [{ name: 'main', objects: [{ ...object('crate', 'table'), columns: [{ name: 'id' }, { name: 'label' }],
      indexes: [{ name: 'sqlite_autoindex_crate_1', unique: true, automatic: true, columns: ['id'] }, { name: 'crate_label', unique: false, columns: ['label'] }],
      triggers: [{ name: 'crate_touch', event: 'after insert' }], keys: [{ name: 'crate_pk', primary: true, columns: ['id'] }],
      foreignKeys: [{ name: null, table: 'shelf', columns: ['id'] }, { name: 'crate_shelf', table: 'shelf', columns: ['id'] }], checks: [{ name: 'crate_size', text: '(id > 0)' }] }, object('crate_view', 'view'),
      { ...object('sqlite_sequence', 'table'), system: true, columns: [{ name: 'label_seq' }] }] }] };
    throw Error('unable to open database file');
  } });
  assert.deepEqual(await source.search('CRA'), [
    { name: 'crate', kind: 'table', schema: 'main', source: 'first.sqlite', rank: 1, marks: [[0, 3]], target: { profileId: 'first', revision: 'r1', object: { name: 'crate', kind: 'table' } } },
    { name: 'crate_view', kind: 'view', schema: 'main', source: 'first.sqlite', rank: 1, marks: [[0, 3]], target: { profileId: 'first', revision: 'r1', object: { name: 'crate_view', kind: 'view' } } }]);
  // The kinds asked, and nothing for an empty text or a system table; the file that cannot be read is left out.
  assert.deepEqual((await source.search('cra', ['view'])).map(found => found.name), ['crate_view']);
  assert.deepEqual([await source.search('  '), await source.search('sequence')], [[], []]);
  // A schema stands in its data source, a column in its schema and table.
  assert.deepEqual(await source.search('mai', ['schema']), [{ name: 'main', kind: 'schema', schema: 'first.sqlite', source: 'first.sqlite', rank: 1, marks: [[0, 3]], target: { profileId: 'first', revision: 'r1', schema: 'main' } }]);
  assert.deepEqual(await source.search('lab', ['column']), [{ name: 'label', kind: 'column', schema: 'main.crate', source: 'first.sqlite', rank: 1, marks: [[0, 3]],
    target: { profileId: 'first', revision: 'r1', object: { name: 'crate', kind: 'table' }, column: 'label' } }]);
  const [main] = await source.search('main', ['schema']), [label] = await source.search('label', ['column']);
  assert.deepEqual([await source.definitionText(main.target), await source.definitionText(label.target)], ['-- SQLite stores no definition for it', 'alter table crate\n    add label text;']);
  // Indexes, those SQLite made for keys too, and triggers stand in their table; an index is written without its schema.
  const marks = await source.search('crate_', ['index', 'trigger']);
  assert.deepEqual(marks.map(found => [found.name, found.kind, found.schema]), [['sqlite_autoindex_crate_1', 'index', 'main.crate'], ['crate_label', 'index', 'main.crate'], ['crate_touch', 'trigger', 'main.crate']]);
  assert.deepEqual(marks[0].target, { profileId: 'first', revision: 'r1', object: { name: 'crate', kind: 'table' }, index: { name: 'sqlite_autoindex_crate_1', unique: true, columns: ['id'] } });
  // Keys, and named foreign keys and checks, stand in their table without text.
  const parts = await source.search('crate_', ['constraint']);
  assert.deepEqual(parts.map(found => [found.name, found.schema]), [['crate_pk', 'main.crate'], ['crate_shelf', 'main.crate'], ['crate_size', 'main.crate']]);
  assert.equal(await source.definitionText(parts[0].target), '-- SQLite stores no definition for it');
  assert.deepEqual([await source.definitionText(marks[0].target), await source.definitionText(marks[2].target)],
    ['create unique index sqlite_autoindex_crate_1\n    on crate (id); {"bare":true}', '-- auto-generated definition\ncreate table crate_touch in C:\\owned\\first.sqlite']);
  // The Preview reads the definition of a row found; a row of a file saved again since says so.
  const [crate] = await source.search('crate');
  assert.equal(await source.definitionText(crate.target), '-- auto-generated definition\ncreate table crate in C:\\owned\\first.sqlite');
  saved[0].revision = 'r2';
  assert.equal(await source.definitionText(crate.target), '-- The SQLite data source changed. Search again.');
});
