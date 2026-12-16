'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { LocalHistoryStore } = require('../src/local-history-store');

async function project(t, files = {}) {
  const folder = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'rb-history-')), root = path.join(folder, 'project'), directory = path.join(folder, 'history');
  t.after(() => fs.promises.rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  let time = Date.UTC(2026, 0, 5, 9), tick = 0;
  const put = async (name, text) => { const file = path.join(root, name); await fs.promises.mkdir(path.dirname(file), { recursive: true }); await fs.promises.writeFile(file, text); tick += 10; await fs.promises.utimes(file, time / 1000 + tick, time / 1000 + tick); return file; };
  await fs.promises.mkdir(root, { recursive: true });
  for (const [name, text] of Object.entries(files)) await put(name, text);
  const open = limits => new LocalHistoryStore({ root, directory, now: () => time, limits });
  const text = async (store, hash) => hash && (await store.content(hash)).toString('utf8');
  const names = async (store, ...given) => (await store.rows(...given)).map(({ name }) => name);
  return { root, directory, put, at: name => path.join(root, name), open, text, names, later: (minutes = 1) => { time += minutes * 60_000; } };
}

test('the history of a file goes back through changes, a rename and its creation', async t => {
  const { put, at, open, text, names, later } = await project(t, { 'src/A.java': 'one', 'src/B.java': 'b' }), store = open();
  t.after(() => store.dispose());
  await store.scan(); assert.deepEqual(await names(store, 'src/A.java'), [], 'what was there at the start is no change');
  await put('src/A.java', 'two'); await store.record([at('src/A.java')], 'Modify A.java'); later();
  await store.label('before the rename'); later();
  await fs.promises.rename(at('src/A.java'), at('src/C.java')); await store.record([], 'Rename A.java to C.java', { moved: [[at('src/A.java'), at('src/C.java')]] }); later();
  await put('src/C.java', 'three'); await store.record([at('src/C.java')], 'Modify C.java'); later();
  await put('src/B.java', 'bb'); await store.record([at('src/B.java')], 'Modify B.java'); later();
  await put('src/New.java', 'new'); await store.record([at('src/New.java')], 'Create New.java');
  const rows = await store.rows('src/C.java'); assert.deepEqual(rows.map(({ name }) => name), ['Modify C.java', 'Rename A.java to C.java', 'before the rename', 'Modify A.java']);
  const before = async (file, row) => { const { name, hash } = await store.before(file, row.id); return [name, await text(store, hash)]; };
  assert.deepEqual(await Promise.all(rows.map(row => before('src/C.java', row))), [['src/C.java', 'two'], ['src/A.java', 'two'], ['src/A.java', 'two'], ['src/A.java', 'one']]);
  const [made] = await store.rows('src/New.java'); assert.deepEqual(await before('src/New.java', made), [undefined, undefined], 'before it was made there was no file');

  // A folder: what differs from now, and what one entry did.
  const all = await store.rows(''); assert.equal(all.length, 6);
  const brief = async changes => Promise.all(changes.map(async ({ file, was, kind, before: left, after }) => [kind, was ? `${was} > ${file}` : file, await text(store, left), await text(store, after)]));
  assert.deepEqual(await brief(await store.changes('', [all.at(-1).id])), [['modify', 'src/B.java', 'b', 'bb'], ['rename', 'src/A.java > src/C.java', 'one', 'three'], ['create', 'src/New.java', undefined, 'new']]);
  assert.deepEqual(await brief(await store.changes('', [all[4].id, all[2].id], { next: true })), [['rename', 'src/A.java > src/C.java', 'two', 'three']], 'between the oldest and the newest of the chosen rows');
  assert.deepEqual(await store.changes('', [all[4].id], { next: true }), [], 'a label changes nothing');
  assert.deepEqual(await names(store, '', { names: 'new' }), ['Create New.java']); assert.deepEqual(await names(store, 'src/C.java', { text: 'ONE' }), ['Modify A.java']);
  await assert.rejects(store.before('src/C.java', 'gone'), /no longer in the history/u);
});

test('a file that another program holds for a moment is written all the same', async t => {
  const { directory, put, at, open, names } = await project(t, { 'a.txt': 'one' }), store = open(); t.after(() => store.dispose());
  await store.scan(); const { rename } = fs.promises; let refused = 0;
  t.mock.method(fs.promises, 'rename', async (...paths) => { if (refused < 3) { refused++; throw Object.assign(Error('held'), { code: 'EPERM' }); } return rename(...paths); });
  await put('a.txt', 'two'); await store.record([at('a.txt')], 'Modify a.txt'); await store.settled();
  assert.equal(refused, 3); assert.deepEqual(await names(store, 'a.txt'), ['Modify a.txt']); assert.deepEqual((await fs.promises.readdir(directory)).filter(name => /\.[0-9a-f]{8}$/u.test(name)), []);
});

test('deleted folders and changes from outside are found, also while nothing ran', async t => {
  const { root, put, at, open, text, names, later } = await project(t, { 'a/one.txt': '1', 'a/b/two.txt': '2', 'keep.txt': 'k', 'node_modules/x/index.js': 'x', 'target/App.class': 'c', 'src/build/Plan.java': 'p', 'module/pom.xml': '<p/>', 'module/target/x.class': 'x' });
  let store = open(); await store.scan();
  assert.deepEqual(['keep.txt', 'src/build/Plan.java', 'node_modules/x/index.js', 'target/App.class', 'module/target/x.class'].map(file => store.has(file)), [true, true, false, false, false]);
  assert.equal(store.relative(path.join(root, '..', 'else.txt')), undefined); assert.equal(store.relative(root), '');
  await fs.promises.rm(at('a'), { recursive: true }); const entry = await store.record([at('a')], changes => `Delete ${changes.length} files`);
  assert.equal(entry.name, 'Delete 2 files'); later();
  await put('c/three.txt', '3'); await put('c/four.txt', '4'); await store.record([at('c')], 'External change'); later();
  await store.dispose();

  await put('keep.txt', 'kk'); await fs.promises.unlink(at('c/four.txt')); store = open(); t.after(() => store.dispose());
  assert.deepEqual(await names(store, ''), ['External change', 'External change', 'Delete 2 files']);
  const rows = await store.rows(''), changes = await store.changes('', [rows[0].id]);
  assert.deepEqual(changes.map(({ kind, file }) => [kind, file]), [['delete', 'c/four.txt'], ['modify', 'keep.txt']]);
  assert.equal(await text(store, changes[0].before), '4');
  const gone = await store.changes('a', [rows[2].id]); assert.deepEqual(await Promise.all(gone.map(async ({ kind, file, before }) => [kind, file, await text(store, before)])), [['delete', 'a/b/two.txt', '2'], ['delete', 'a/one.txt', '1']]);
  assert.deepEqual(await names(store, 'a'), ['Delete 2 files']);
});

test('saving again and again is one change, and old days go away', async t => {
  const { directory, put, at, open, text, names, later } = await project(t, { 'a.txt': '0', 'big.bin': 'x'.repeat(50) });
  let store = open({ file: 40 }); await store.scan();
  for (const value of ['1', '2', '3']) { await put('a.txt', value); await store.record([at('a.txt')], 'Modify a.txt'); }
  assert.deepEqual(await names(store, 'a.txt'), ['Modify a.txt']); assert.equal(await text(store, (await store.before('a.txt', (await store.rows('a.txt'))[0].id)).hash), '0');
  later(); await put('a.txt', '4'); await store.record([at('a.txt')], 'Modify a.txt'); assert.equal((await names(store, 'a.txt')).length, 2);
  assert.equal(await store.record([at('a.txt')], 'Modify a.txt'), undefined, 'nothing changed');
  await put('big.bin', 'y'.repeat(50)); await store.record([at('big.bin')], 'External change');
  const [change] = await store.changes('big.bin', [(await store.rows('big.bin'))[0].id]); assert.deepEqual([change.kind, change.before, change.after], ['modify', null, null], 'too large to keep');
  for (let day = 0; day < 6; day++) { later(24 * 60); await put('a.txt', `day ${day}`); await store.record([at('a.txt')], 'Modify a.txt'); }
  await store.dispose();
  fs.appendFileSync(path.join(directory, 'log.jsonl'), '{"id":"cut');
  const count = () => fs.readdirSync(path.join(directory, 'content')).flatMap(part => fs.readdirSync(path.join(directory, 'content', part))).length, kept = count();
  store = open({ file: 40 }); t.after(() => store.dispose());
  assert.equal((await names(store, 'a.txt')).length, 5); assert.ok(count() < kept, 'contents that nothing needs are removed');
  assert.equal(await text(store, (await store.before('a.txt', (await store.rows('a.txt')).at(-1).id)).hash), 'day 0');
});
