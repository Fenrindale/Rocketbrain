'use strict';

// Which SQL files of the DDL data sources are read again when something happened to one of them (src/db/ddl-sources.js).

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createDdlStore, registerDdlSources } = require('../src/db/ddl-sources');

const disk = fs.promises, none = () => ({ dispose() {} }), later = ms => new Promise(resolve => setTimeout(resolve, ms));
async function setting(t, sources) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-ddl-reads-'))), at = name => path.join(root, ...name.split('/')), reads = [], watched = [], values = new Map(); let refreshed = 0, told = 0;
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const write = (name, text) => { fs.mkdirSync(path.dirname(at(name)), { recursive: true }); fs.writeFileSync(at(name), text); };
  write('shop/a.sql', 'create table crate (id int);'); write('shop/in/b.sql', 'create table item (id int);'); write('shop/in/deep/c.ddl', 'create view labels as select id from crate;'); write('store/d.sql', 'create table shelf (id int);');
  for (const [name, word] of [['readFile', 'read'], ['readdir', 'list']]) { const own = disk[name]; t.mock.method(disk, name, (file, ...rest) => { if (String(file).startsWith(root)) reads.push(`${word} ${path.relative(root, file).replaceAll('\\', '/')}`); return own.call(disk, file, ...rest); }); }
  const vscode = { Uri: { file: fsPath => ({ scheme: 'file', fsPath }) }, TreeItem: class { constructor(label, state) { Object.assign(this, { label, collapsibleState: state }); } }, TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 }, ThemeIcon: class {},
    RelativePattern: class { constructor(base, pattern) { Object.assign(this, { base: base.fsPath, pattern }); } }, window: {}, commands: { registerCommand: none },
    workspace: { isTrusted: true, createFileSystemWatcher(pattern) { const one = { pattern, runs: {}, dispose() { watched.splice(watched.indexOf(one), 1); } }; for (const [event, what] of [['onDidCreate', 'new'], ['onDidChange', 'changed'], ['onDidDelete', 'gone']]) one[event] = run => { one.runs[what] = run; }; watched.push(one); return one; } } };
  // What the editor tells: the watchers of that place hear it, a folder is told without its files.
  const tell = (what, name) => { const file = at(name); for (const { pattern, runs } of [...watched]) { const below = path.relative(pattern.base, file).replaceAll('\\', '/'); if (below.startsWith('..')) continue;
    if (pattern.pattern === '**/*' ? below !== '' : pattern.pattern.startsWith('**/*.') ? /\.(?:sql|ddl)$/u.test(below) : below === pattern.pattern) runs[what]({ scheme: 'file', fsPath: file }); } };
  const state = { get: key => values.get(key), update: async (key, value) => { values.set(key, structuredClone(value)); } };
  await createDdlStore(state).save(sources(at));
  const made = registerDdlSources(vscode, { state, refresh: () => { refreshed++; } }); t.after(() => made.dispose()); made.onDidChange(() => { told++; });
  const names = async () => { const found = []; for (const source of made.store.list()) found.push((await made.tree.outline(source)).schemas.flatMap(schema => schema.objects.map(object => object.name)).sort().join(' ')); return found; };
  return { at, write, tell, made, names, settle: async () => { await later(380); await made.looked(); return names(); }, reads: () => reads.splice(0).sort(), counts: () => [refreshed, told] };
}
const two = at => [{ id: 'one', name: 'shop', files: [at('shop')], dialect: 'SQLite', autoSync: true }, { id: 'two', name: 'store', files: [at('store')], dialect: 'SQLite', autoSync: true }];
const ALL = ['list shop', 'list shop/in', 'list shop/in/deep', 'list store', 'read shop/a.sql', 'read shop/in/b.sql', 'read shop/in/deep/c.ddl', 'read store/d.sql'], SHOP = ALL.slice(0, 3);

test('a changed file is read again, and no other file and no other data source', async t => {
  const { write, tell, names, settle, reads, counts, made } = await setting(t, two);
  assert.deepEqual(await names(), ['crate item labels', 'shelf']); assert.deepEqual(reads(), ALL); await names(); assert.deepEqual(reads(), []);
  write('shop/a.sql', 'create table crate (id int); create table box (id int);'); for (let turn = 0; turn < 3; turn++) tell('changed', 'shop/a.sql');
  const [, store] = made.store.list(), before = made.tree.read(store);
  assert.deepEqual(await settle(), ['box crate item labels', 'shelf']); assert.deepEqual(reads(), [...SHOP, 'read shop/a.sql']); assert.deepEqual(counts(), [1, 1]); assert.equal(made.tree.read(store), before);
  // Written with the same text: what the files make is not worked out again.
  const [shop] = made.store.list(), { schemas } = await made.tree.outline(shop); fs.utimesSync(made.tree.read(shop).files[0], new Date(), new Date(Date.now() + 5000)); tell('changed', 'shop/a.sql'); await settle();
  assert.deepEqual(reads(), [...SHOP, 'read shop/a.sql']); assert.equal((await made.tree.outline(shop)).schemas, schemas);
  await made.refresh({ kind: 'ddl-source', ddlSourceId: 'one' }); await names(); assert.deepEqual(reads(), [...SHOP, 'read shop/a.sql', 'read shop/in/b.sql', 'read shop/in/deep/c.ddl'], 'Refresh reads all files');
});

test('files and folders that come, go or move are seen, also a folder that is told without its files', async t => {
  const { at, write, tell, names, settle, reads } = await setting(t, two); await names(); reads();
  write('shop/in/new.sql', 'create table fresh (id int);'); tell('new', 'shop/in/new.sql'); assert.deepEqual(await settle(), ['crate fresh item labels', 'shelf']); assert.deepEqual(reads(), [...SHOP, 'read shop/in/new.sql']);
  fs.rmSync(at('shop/in/new.sql')); tell('gone', 'shop/in/new.sql'); assert.deepEqual(await settle(), ['crate item labels', 'shelf']); assert.deepEqual(reads(), SHOP);
  fs.renameSync(at('shop/in'), at('away')); tell('gone', 'shop/in'); assert.deepEqual(await settle(), ['crate', 'shelf']); reads();
  fs.renameSync(at('away'), at('shop/back')); tell('new', 'shop/back'); assert.deepEqual(await settle(), ['crate item labels', 'shelf']); reads();
  fs.renameSync(at('shop'), at('hidden')); tell('gone', 'shop'); assert.deepEqual(await settle(), ['', 'shelf']); fs.renameSync(at('hidden'), at('shop')); tell('new', 'shop'); assert.deepEqual(await settle(), ['crate item labels', 'shelf']);
});

test('what is not SQL of a data source reads nothing', async t => {
  const { at, write, tell, names, settle, reads, counts } = await setting(t, two); await names(); reads();
  write('shop/note.txt', 'x'); tell('new', 'shop/note.txt'); tell('changed', 'shop/note.txt'); write('shop/node_modules/x.sql', ''); tell('new', 'shop/node_modules'); tell('new', 'shop/node_modules/x.sql'); tell('changed', 'shop/.git/index');
  fs.rmSync(at('shop/note.txt')); tell('gone', 'shop/note.txt'); await settle(); assert.deepEqual([reads(), counts()], [[], [0, 0]]);
  // Many new files at once, of a build in the directory: none of them is SQL. A folder among them may hold some.
  const many = () => { for (let number = 0; number < 200; number++) { write(`shop/many/${number}.txt`, ''); tell('new', `shop/many/${number}.txt`); } };
  many(); await settle(); assert.deepEqual([reads(), counts()], [[], [0, 0]]);
  write('away/e.sql', 'create table extra (id int);'); many(); fs.renameSync(at('away'), at('shop/away')); tell('new', 'shop/away'); many(); for (let turn = 0; turn < 100 && !counts()[0]; turn++) await later(50); assert.deepEqual(await settle(), ['crate extra item labels', 'shelf']); assert.deepEqual(counts(), [1, 1]); assert.ok(reads().includes('read shop/away/e.sql'));
});

test('saved settings list the files again, and read those that differ or are new to the data source', async t => {
  const { write, names, reads, made } = await setting(t, two); await names(); reads();
  write('shop/a.sql', 'create table box (id int);'); write('other/e.sql', 'create table extra (id int);');
  const list = made.store.list(); assert.equal(made.store.list(), list, 'the list is worked out once for each saved value');
  await made.store.save([{ ...list[0], files: [...list[0].files, path.join(path.dirname(list[0].files[0]), 'other')] }, list[1]]); assert.notEqual(made.store.list(), list); assert.equal(made.store.list()[0].files.length, 2);
  assert.deepEqual(await names(), ['box extra item labels', 'shelf']); assert.deepEqual(reads(), ['list other', ...SHOP, 'read other/e.sql', 'read shop/a.sql']);
});

test('a build below a directory of a data source draws nothing anew, and what was read stays while the files are looked at', async t => {
  const { at, write, tell, made, names, settle, reads, counts } = await setting(t, two); await names(); reads();
  const [shop] = made.store.list(), before = made.tree.read(shop), looks = []; t.mock.method(disk, 'stat', (own => (file, ...rest) => { looks.push(path.relative(path.dirname(at('shop')), String(file)).replaceAll('\\', '/')); return own.call(disk, file, ...rest); })(disk.stat));
  for (let turn = 0; turn < 3; turn++) {
    write(`shop/build/classes/p${turn}/A.class`, 'x'); for (const name of ['shop/build', 'shop/build/classes', `shop/build/classes/p${turn}`, `shop/build/classes/p${turn}/A.class`]) tell('new', name);
    // Whoever asks while the files are looked at gets what was read before, at once.
    const wait = settle(); await later(310); assert.equal(made.tree.read(shop), before); assert.deepEqual(await wait, ['crate item labels', 'shelf']);
  }
  assert.ok(reads().includes('list shop/build/classes'), 'a new folder may hold SQL files'); assert.deepEqual(counts(), [0, 0]); assert.equal(made.tree.read(shop), before);
  assert.equal(looks.some(name => name.endsWith('.class')), false, 'a file that is not SQL is not looked at');
  // A file that was written again with its text, and a folder that is gone without having had one.
  write('shop/a.sql', 'create table crate (id int);'); tell('changed', 'shop/a.sql'); fs.rmSync(at('shop/build'), { recursive: true }); tell('gone', 'shop/build'); await settle(); assert.deepEqual(counts(), [0, 0]);
  // What makes a difference is shown once: SQL files in such a folder, one that is gone, and one that cannot be read.
  write('shop/build/generated/schema.sql', 'create table made (id int);'); for (const name of ['shop/build', 'shop/build/generated']) tell('new', name);
  assert.deepEqual(await settle(), ['crate item labels made', 'shelf']); assert.deepEqual(counts(), [1, 1]);
  fs.rmSync(at('shop/build'), { recursive: true }); tell('gone', 'shop/build'); assert.deepEqual(await settle(), ['crate item labels', 'shelf']); assert.deepEqual(counts(), [2, 2]);
  // A file without a table adds none, but it is one of the files.
  write('shop/empty.sql', '-- nothing yet'); tell('new', 'shop/empty.sql'); await settle(); assert.deepEqual(counts(), [3, 3]);
});

test('a data source that nobody asked for is not read when its files change', async t => {
  const { write, tell, names, settle, reads, counts, made } = await setting(t, two);
  write('shop/a.sql', 'create table box (id int);'); tell('changed', 'shop/a.sql'); await later(380); assert.deepEqual([reads(), counts()], [[], [0, 0]]);
  assert.deepEqual(await names(), ['box item labels', 'shelf']); reads();
  write('shop/a.sql', 'create table crate (id int);'); tell('changed', 'shop/a.sql'); made.dispose(); await settle(); assert.deepEqual(counts(), [0, 0]);
});
