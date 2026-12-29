'use strict';

// A SQLite file is read in a process of its own. Quick Documentation and the previews of Search Everywhere start one for a text once, and
// again after a commit (src/db/sqlite-profile-tree.js).

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { DatabaseSync } = require('node:sqlite');
const { createSqliteSource } = require('../src/db/live/sqlite-source');
const { createSqliteProfileTree } = require('../src/db/sqlite-profile-tree');

const vscode = { workspace: { isTrusted: true }, TreeItem: class { constructor(label) { this.label = label; } }, ThemeIcon: class {}, TreeItemCollapsibleState: { None: 0, Collapsed: 1 } };
function setting(t, mode) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-sqlite-texts-')), file = path.join(folder, 'shop.sqlite'), db = new DatabaseSync(file), reads = [];
  t.after(() => { if (db.isOpen) db.close(); fs.rmSync(folder, { recursive: true, force: true }); });
  db.exec(`pragma journal_mode=${mode}; create table item(id integer, name text); create index item_name on item(name); create trigger item_new after insert on item begin select 1; end;`);
  const textOf = async (at, name) => { const own = new DatabaseSync(at, { readOnly: true }); try { return own.prepare('select type, sql from sqlite_master where name = ?').get(name); } finally { own.close(); } };
  const rows = [{ id: 'a', revision: 1, profile: { name: 'shop.sqlite', file } }], counted = (what, run) => async (...given) => { reads.push(what); return run(...given); };
  const tree = createSqliteProfileTree(vscode, { adapter: { list: () => rows },
    read: counted('outline', async () => ({ schemas: [{ name: 'main', objects: [{ name: 'item', kind: 'table', columns: [{ name: 'id' }, { name: 'name' }], indexes: [], triggers: [] }] }] })),
    about: counted('about', async () => ({ version: '3.50', node: '24' })),
    definition: counted('definition', async (at, name) => { const found = await textOf(at, name); if (!found) throw Error(`no such table: ${name}`); return { name, kind: found.type, text: found.sql }; }),
    column: counted('column', async (at, table, column) => ({ table, column, text: `${(await textOf(at, table)).sql} -- ${column}` })),
    script: counted('script', async (at, { name }) => (await textOf(at, name)).sql) });
  const target = more => ({ profileId: 'a', revision: rows[0].revision, object: { name: 'item', kind: 'table' }, ...more });
  const all = async () => [(await tree.tableDocumentation('a', 'item')).code, await tree.definitionText(target()), (await tree.columnDocumentation('a', 'item', 'name')).code, await tree.definitionText(target({ column: 'name' })),
    await tree.definitionText(target({ trigger: 'item_new' })), await tree.definitionText(target({ index: { name: 'item_name', unique: false, columns: ['name'] } })), (await tree.nameDocumentation('a', 'select * from item', 16)).code];
  return { file, db, tree, rows, all, target, told: () => reads.splice(0).sort() };
}

for (const mode of ['delete', 'wal']) test(`a text of a file is read once, and again after a commit (journal mode ${mode})`, async t => {
  const { db, tree, all, told } = setting(t, mode), first = await all();
  assert.match(first[0], /id integer, name text/u); assert.match(first[5], /create index item_name/iu); assert.deepEqual(told(), ['column', 'definition', 'definition', 'outline', 'script']);
  for (let turn = 0; turn < 5; turn++) assert.deepEqual(await all(), first);
  assert.deepEqual(told(), []);
  for (let turn = 0; turn < 5; turn++) {
    db.exec(`alter table item add column more${turn} text`); const now = await all();
    assert.deepEqual([0, 1, 2, 3, 6].map(at => now[at].includes(`more${turn}`)), Array(5).fill(true)); assert.deepEqual(told(), ['column', 'definition', 'definition', 'script']);
  }
  await tree.documentation('a'); await tree.documentation('a'); assert.deepEqual(told(), ['about']);
});

test('a file that nobody has open is read by one process until it is another one, with the reader of the app (journal mode wal)', async t => {
  const { file, db } = setting(t, 'wal'); db.close(); assert.ok(!fs.existsSync(`${file}-wal`)); let started = 0;
  const definition = async (at, name, options) => { started++; const connection = await createSqliteSource({ file: at }).connect({ readOnly: true }); try { return await connection.definition(name, options); } finally { await connection.close(); } };
  const tree = createSqliteProfileTree(vscode, { adapter: { list: () => [{ id: 'a', revision: 1, profile: { name: 'shop.sqlite', file } }] }, definition }), read = async () => (await tree.tableDocumentation('a', 'item')).code;
  for (let turn = 0; turn < 4; turn++) assert.match(await read(), /name/u); assert.equal(started, 1);
  const other = new DatabaseSync(file); other.exec('alter table item add column more text'); other.close(); for (let turn = 0; turn < 4; turn++) assert.match(await read(), /more/u); assert.equal(started, 2);
});

test('Clear Stored Sources reads definitions anew without dropping the selected schemas', async t => {
  const { tree, all, told } = setting(t, 'delete'), before = await all();
  told();
  const [source] = tree.getChildren();
  await assert.rejects(tree.clearCached([source, source], false));
  await all();
  assert.deepEqual(told(), []);
  await tree.clearCached([source], false);
  assert.deepEqual(await all(), before);
  assert.deepEqual(told(), ['column', 'definition', 'definition', 'script']);
});

test('clearing while a file signature is being read cannot refill the text cache with that request', async t => {
  const { tree, target, told } = setting(t, 'delete');
  const [source] = tree.getChildren();
  const pending = tree.definitionText(target());
  await tree.clearCached([source], false);
  const before = await pending;
  assert.equal(await tree.definitionText(target()), before);
  assert.equal(await tree.definitionText(target()), before);
  assert.deepEqual(told(), ['definition', 'definition']);
});

test('two that ask at once share one reading, and what failed is asked again', async t => {
  const { tree, db, target, told } = setting(t, 'delete');
  await Promise.all([1, 2, 3].map(() => tree.tableDocumentation('a', 'item'))); assert.deepEqual(told(), ['definition']);
  const late = target({ object: { name: 'late', kind: 'table' } }); await assert.rejects(tree.definitionText(late), /no such table/u); await assert.rejects(tree.definitionText(late), /no such table/u); assert.equal(told().length, 2);
  db.exec('create table late(id integer)'); assert.match(await tree.definitionText(late), /late/u);
});

test('a refresh, another file of the data source and a file that is not there read again', async t => {
  const { file, tree, rows, target, told } = setting(t, 'delete');
  await tree.definitionText(target()); told();
  await tree.refresh('a', 1); await tree.definitionText(target()); tree.forget('a'); await tree.definitionText(target()); assert.deepEqual(told().filter(what => what === 'definition').length, 2);
  const other = `${file}.other`, db = new DatabaseSync(other); db.exec('create table item(code text)'); db.close();
  rows[0] = { ...rows[0], revision: 2, profile: { ...rows[0].profile, file: other } }; assert.match(await tree.definitionText(target()), /code text/u); told();
  // Nothing says when such a file is another one.
  const lost = createSqliteProfileTree(vscode, { adapter: { list: () => [{ id: 'b', revision: 1, profile: { name: 'b', file: path.join(path.dirname(file), 'none.sqlite') } }] }, definition: async () => ({ text: String(++asked) }) }); let asked = 0;
  assert.deepEqual([await lost.definitionText({ ...target(), profileId: 'b', revision: 1 }), await lost.definitionText({ ...target(), profileId: 'b', revision: 1 })], ['1', '2']);
});
