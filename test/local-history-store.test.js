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

test('a full disk leaves no parts of the contents it cut off', async t => {
  const { directory, at, open } = await project(t, { 'a.txt': 'one' }), store = open(); t.after(() => store.dispose()); await store.scan(); const { writeFile } = fs.promises;
  const held = t.mock.method(fs.promises, 'writeFile', async (file, content, ...rest) => { if (!/\.[0-9a-f]{8}$/u.test(file)) return writeFile(file, content, ...rest); await writeFile(file, content.subarray(0, 4)); throw Object.assign(Error('no space left'), { code: 'ENOSPC' }); });
  await writeFile(at('a.txt'), 'two'); await store.record([at('a.txt')], 'Modify a.txt').catch(() => {}); assert.ok(held.mock.callCount()); held.mock.restore();
  assert.deepEqual((await fs.promises.readdir(directory, { recursive: true })).filter(name => /\.[0-9a-f]{8}$/u.test(name)), []);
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

test('a save adds a line and leaves the list of all files alone, and nothing is lost when the IDE ends without a word', async t => {
  const names_ = Array.from({ length: 60 }, (_, index) => `src/part${index % 6}/File${index}.java`), { directory, put, at, open, names, later } = await project(t, Object.fromEntries(names_.map(name => [name, 'one'])));
  let store = open(); t.after(() => store.dispose()); await store.scan();
  const { writeFile, readFile } = fs.promises, written = [], read = []; t.mock.method(fs.promises, 'writeFile', async (file, ...rest) => { written.push(path.basename(file)); return writeFile(file, ...rest); });
  t.mock.method(fs.promises, 'readFile', async (file, ...rest) => { read.push(file); return readFile(file, ...rest); });
  const lists = () => written.filter(name => name.startsWith('files.json.')).length, readAgain = () => read.splice(0).filter(file => !file.startsWith(directory)).length;
  for (let count = 0; count < 10; count++) { await put(names_[0], `two ${count}`); await store.record([at(names_[0])], 'Modify File0.java'); assert.equal((await names(store, names_[0])).length, 1); }
  assert.deepEqual([lists(), readAgain()], [0, 10], 'only the saved file is read');
  later(); await fs.promises.unlink(at(names_[1])); await store.record([at(names_[1])], 'Delete File1.java');
  later(); await fs.promises.rename(at('src/part2'), at('src/other')); await store.record([], 'Rename part2 to other', { moved: [[at('src/part2'), at('src/other')]] });
  assert.deepEqual([lists(), readAgain()], [0, 0], 'a moved file is the same file');
  const before = await names(store, ''); assert.deepEqual(before, ['Rename part2 to other', 'Delete File1.java', 'Modify File0.java']);

  // The next start knows all of it, and finds what was changed meanwhile and nothing else.
  store = open(); assert.deepEqual(await names(store, ''), before);
  later(); await put(names_[3], 'while closed'); store = open(); assert.deepEqual(await names(store, ''), ['External change', ...before]);
  assert.deepEqual((await store.changes('', [(await store.rows(''))[0].id])).map(({ kind, file }) => [kind, file]), [['modify', names_[3]]]);
  // A line that was cut off spoils neither the ones before it nor those after it.
  fs.appendFileSync(path.join(directory, 'files.jsonl'), '["src/part4/fi'); store = open(); await store.scan();
  for (const name of [names_[4], names_[5]]) { later(); await put(name, 'after'); await store.record([at(name)], `Modify ${path.basename(name)}`); }
  store = open(); assert.deepEqual(await names(store, ''), ['Modify File5.java', 'Modify File4.java', 'External change', ...before]);
});

test('the list of all files is written again when many lines follow it', async t => {
  const { directory, put, at, open, names, later } = await project(t, { 'a.txt': '0', 'b.txt': '0' }), lines = () => fs.existsSync(path.join(directory, 'files.jsonl')) ? fs.readFileSync(path.join(directory, 'files.jsonl'), 'utf8').split('\n').length - 1 : 0;
  let store = open({ lines: 3 }); t.after(() => store.dispose()); await store.scan(); const counts = [];
  for (let count = 0; count < 9; count++) { later(); await put('a.txt', `text ${count}`); await store.record([at('a.txt')], 'Modify a.txt'); counts.push(lines()); }
  assert.deepEqual(counts, [1, 2, 3, 0, 1, 2, 3, 0, 1]);
  store = open({ lines: 3 }); assert.equal((await names(store, '')).length, 9);
  // Another program keeps the lines from going, or the IDE ends before they are gone: they belong to the list before and say nothing.
  for (const text of ['x', 'xx']) { later(); await put('a.txt', text); await store.record([at('a.txt')], 'Modify a.txt'); } assert.equal(lines(), 3);
  const file = path.join(directory, 'files.jsonl'), old = fs.readFileSync(file, 'utf8'), { rm } = fs.promises, held = t.mock.method(fs.promises, 'rm', async (name, ...rest) => { if (name === file) throw Object.assign(Error('held'), { code: 'EBUSY' }); return rm(name, ...rest); });
  later(); await put('a.txt', 'while held'); await store.record([at('a.txt')], 'Modify a.txt'); assert.equal((await names(store, '')).length, 12);
  const next = open({ lines: 3 }); assert.equal((await names(next, '')).length, 12, 'nothing changed since then'); later(); await put('b.txt', 'while held'); await next.record([at('b.txt')], 'Modify b.txt'); assert.equal((await names(next, '')).length, 13);
  held.mock.restore(); assert.equal(fs.readFileSync(file, 'utf8'), old); store = open({ lines: 3 }); assert.equal((await names(store, '')).length, 13);
  // Many files at once are no lines at all.
  for (let count = 0; count < 5; count++) await put(`c/${count}.txt`, 'new'); await store.record([at('c')], 'External change'); assert.equal(lines(), 0);
  store = open({ lines: 3 }); assert.equal((await names(store, '')).length, 14); assert.equal(store.has('c/4.txt'), true);
});

test('a start that cannot write down what it saw does it with the next change, and an entry behind a cut-off one stays', async t => {
  const { directory, put, at, open, names, later } = await project(t, { 'a.txt': 'one' }), { appendFile } = fs.promises, file = path.join(directory, 'files.jsonl');
  await open().scan(); later(); await put('a.txt', 'while closed'); let store = open(); t.after(() => store.dispose());
  const held = t.mock.method(fs.promises, 'appendFile', async (name, ...rest) => { if (name === file) throw Object.assign(Error('held'), { code: 'EBUSY' }); return appendFile(name, ...rest); });
  await store.scan(); held.mock.restore(); assert.equal(fs.existsSync(file), false);
  later(); await put('a.txt', 'two'); await store.record([at('a.txt')], 'Modify a.txt'); assert.deepEqual(await names(store, ''), ['Modify a.txt', 'External change']);

  // The IDE ended in the middle of an entry.
  fs.appendFileSync(path.join(directory, 'log.jsonl'), '{"id":"cut'); store = open(); await store.scan(); later(); await put('a.txt', 'three'); await store.record([at('a.txt')], 'Modify a.txt');
  store = open(); assert.deepEqual(await names(store, ''), ['Modify a.txt', 'Modify a.txt', 'External change']);
});

test('two windows with the same history lose nothing of each other, whoever writes the list of all files', async t => {
  for (const [isOld, lines] of [[true, 2000], [false, 2]]) {
    const { directory, put, at, open, names, later } = await project(t, { 'a.txt': '0', 'b.txt': '0', 'c.txt': '0', 'd.txt': '0' }), file = path.join(directory, 'files.json'), change = async (store, name, text) => { later(); await put(name, text); assert.ok(await store.record([at(name)], `Modify ${name}`)); };
    // The list of a former version has no id.
    await open().scan(); if (isOld) fs.writeFileSync(file, JSON.stringify({ files: JSON.parse(fs.readFileSync(file, 'utf8')).files }));
    const one = open({ lines }), other = open({ lines }); t.after(() => { one.dispose(); other.dispose(); }); await one.scan(); await other.scan();
    // Both hear of a change of the same file. Then only one of them is left for a while.
    later(); await put('a.txt', '1'); await one.record([at('a.txt')], 'Modify a.txt'); await other.record([at('a.txt')], 'Modify a.txt'); await change(one, 'b.txt', '1'); await change(one, 'c.txt', '1');
    let next = open({ lines }); assert.deepEqual(await names(next, ''), ['Modify c.txt', 'Modify b.txt', 'Modify a.txt'], 'one change is one entry');
    // A file that comes and goes is told to both, and the first one that looks writes it down.
    for (let turn = 0; turn < 4; turn++) { await change(one, 'b.txt', `one ${turn}`); await change(other, 'd.txt', `other ${turn}`); later(); if (turn % 2) fs.rmSync(at('new.txt')); else await put('new.txt', `${turn}`); for (const store of turn < 2 ? [one, other] : [other, one]) await store.record([at('new.txt')], 'Say so'); }
    next = open({ lines }); const found = await names(next, ''); assert.equal(found.includes('External change'), false); assert.deepEqual([found.length, next.has('new.txt')], [15, false]);
    // A list that is written by turns costs one writing for each limit, not one for each save.
    if (isOld) { const written = t.mock.method(fs.promises, 'writeFile'); for (let turn = 0; turn < 5; turn++) { await change(one, 'b.txt', `b ${turn}`); await change(other, 'd.txt', `d ${turn}`); } assert.equal(written.mock.calls.filter(({ arguments: [name] }) => path.basename(name).startsWith('files.json')).length, 0); written.mock.restore(); }
  }
});

test('a change that two windows hear of is one entry, with the name of the window that made it', async t => {
  const { directory, put, at, open, text, names, later } = await project(t, { 'a.txt': '0', 'b.txt': '0', 'src/c.txt': 'c', 'src/d.txt': 'd', 'big.bin': 'x'.repeat(50) }); await open().scan();
  const one = open({ file: 40 }), other = open({ file: 40 }), outside = (store, ...files) => store.record(files.map(at), 'External change'), log = path.join(directory, 'log.jsonl'); t.after(() => { one.dispose(); other.dispose(); }); await one.scan(); await other.scan();
  const say = async (...wanted) => { for (const store of [one, other, open({ file: 40 })]) assert.deepEqual(await names(store, ''), wanted); };
  // The window that did not save is told by the disk, before the other one writes its save down or behind it.
  await put('a.txt', '1'); await outside(other, 'a.txt'); await one.record([at('a.txt')], 'Modify a.txt'); await say('Modify a.txt');
  later(); await put('b.txt', '1'); await other.record([at('b.txt')], 'Modify b.txt'); assert.equal(await outside(one, 'b.txt'), undefined); await say('Modify b.txt', 'Modify a.txt');
  // Saved again and again it stays one entry, whichever window hears of it first.
  await put('b.txt', '2'); await outside(one, 'b.txt'); await other.record([at('b.txt')], 'Modify b.txt'); await put('b.txt', '3'); await other.record([at('b.txt')], 'Modify b.txt'); await outside(one, 'b.txt'); await say('Modify b.txt', 'Modify a.txt');
  assert.equal(await text(one, (await one.before('b.txt', (await one.rows('b.txt'))[0].id)).hash), '0');
  // Only the part of a change from outside that the other window did gets its name.
  later(); await put('a.txt', '2'); await fs.promises.rm(at('b.txt')); await outside(one, 'a.txt', 'b.txt'); await other.record([at('b.txt')], 'Delete b.txt'); await say('Delete b.txt', 'External change', 'Modify b.txt', 'Modify a.txt');
  const [gone, rest] = await one.rows(''); assert.deepEqual((await one.changes('', [gone.id], { next: true })).map(({ kind, file }) => [kind, file]), [['delete', 'b.txt']]); assert.deepEqual((await one.changes('', [rest.id], { next: true })).map(({ file }) => file), ['a.txt']);
  // A folder that is renamed goes and comes for the disk.
  later(); await fs.promises.rename(at('src'), at('text')); await outside(other, 'src', 'text'); await one.record([], 'Rename src to text', { moved: [[at('src'), at('text')]] }); await say('Rename src to text', 'Delete b.txt', 'External change', 'Modify b.txt', 'Modify a.txt');
  later(); await fs.promises.rename(at('text'), at('src')); await one.record([], 'Rename text to src', { moved: [[at('text'), at('src')]] }); await outside(other, 'src', 'text'); assert.equal((await names(other, '')).length, 6);
  // The same text again is another change, also when it comes from outside, and so is another content that is too large to be kept.
  later(); await put('a.txt', '1'); await outside(one, 'a.txt'); await outside(other, 'a.txt'); later(); await put('a.txt', '2'); await outside(other, 'a.txt'); await outside(one, 'a.txt'); later(); await put('big.bin', 'y'.repeat(60)); await outside(one, 'big.bin'); await outside(other, 'big.bin'); later(); await put('big.bin', 'z'.repeat(70)); await outside(one, 'big.bin'); await outside(other, 'big.bin');
  await say('External change', 'External change', 'External change', 'External change', 'Rename text to src', 'Rename src to text', 'Delete b.txt', 'External change', 'Modify b.txt', 'Modify a.txt');
  assert.ok(fs.readFileSync(log, 'utf8').split('\n').length < 25);
});

test('two windows that write at the same moment, or while the days that are over go, have one entry as well', async t => {
  const { directory, put, at, open, names, later } = await project(t, { 'a.txt': '0', 'b.txt': '0' }), log = path.join(directory, 'log.jsonl'), { appendFile } = fs.promises; await open().scan(); const one = open(), other = open(); t.after(() => { one.dispose(); other.dispose(); }); await one.scan(); await other.scan();
  for (const [first, second] of [[one, other], [other, one]]) {
    // The second one has looked into the log, and the first one writes before it does.
    later(); await put('a.txt', first === one ? '1' : '2'); let inBetween = () => first.record([at('a.txt')], first === one ? 'Modify a.txt' : 'External change');
    const held = t.mock.method(fs.promises, 'appendFile', async (file, ...rest) => { if (file === log) { const run = inBetween; inBetween = undefined; await run?.(); } return appendFile(file, ...rest); });
    await second.record([at('a.txt')], second === one ? 'Modify a.txt' : 'External change'); held.mock.restore();
  }
  for (const store of [one, other, open()]) assert.deepEqual(await names(store, ''), ['Modify a.txt', 'Modify a.txt']); assert.equal(fs.readFileSync(log, 'utf8').split('\n').length, 5);
  // A third window starts days later and writes the log anew.
  for (let day = 0; day < 6; day++) { later(24 * 60); await put('b.txt', `${day}`); await one.record([at('b.txt')], 'Modify b.txt'); }
  const third = open(); t.after(() => third.dispose()); await third.scan(); later(); await put('a.txt', '3'); await third.record([at('a.txt')], 'Modify a.txt'); await other.record([at('a.txt'), at('b.txt')], 'External change');
  for (const store of [one, other, third, open()]) assert.deepEqual(await names(store, ''), ['Modify a.txt', ...Array(5).fill('Modify b.txt')]);
});

test('a window goes on with the list that another one has written meanwhile', async t => {
  const { directory, put, at, open, names, later } = await project(t, { 'a.txt': '0', 'b.txt': '0', 'c.txt': '0' }), id = () => JSON.parse(fs.readFileSync(path.join(directory, 'files.json'), 'utf8')).id, change = async (store, name, text) => { later(); await put(name, text); await store.record([at(name)], `Modify ${name}`); };
  await open().scan(); const first = id(), one = open({ lines: 3 }), other = open({ lines: 3 }); t.after(() => { one.dispose(); other.dispose(); }); await one.scan(); await other.scan();
  // The first window has a line in the list and room for more when the other one writes the next list.
  await change(one, 'a.txt', '1'); for (let turn = 0; id() === first; turn++) await change(other, 'b.txt', `${turn}`); await other.dispose(); await change(one, 'c.txt', '1'); await change(one, 'a.txt', '2');
  assert.deepEqual(await names(open(), ''), ['Modify a.txt', 'Modify c.txt', 'Modify b.txt', 'Modify b.txt', 'Modify b.txt', 'Modify a.txt']);
});

test('a list of all files that is gone or broken is written anew, while the window is open and at a start', async t => {
  for (const broken of ['', '\0'.repeat(300), '{"id":"0a1b2c3d","files":[["a.txt",1', undefined]) {
    const { directory, put, at, open, names, later } = await project(t, { 'a.txt': '0', 'b.txt': '0', 'c.txt': '0' }), file = path.join(directory, 'files.json'), spoil = () => { if (broken === undefined) fs.rmSync(file); else fs.writeFileSync(file, broken); };
    const change = async (store, name, text) => { later(); await put(name, text); await store.record([at(name)], `Modify ${name}`); }; await open().scan(); let store = open(); await store.scan();
    await change(store, 'a.txt', '1'); spoil(); await change(store, 'b.txt', '1'); await store.dispose(); assert.deepEqual(await names(open(), ''), ['Modify b.txt', 'Modify a.txt']);
    // What was changed while the window was closed can't be known then, but from there on everything is written down.
    spoil(); await put('c.txt', 'while closed'); store = open(); await store.scan(); await change(store, 'a.txt', '2'); await store.dispose(); assert.deepEqual(await names(open(), ''), ['Modify a.txt', 'Modify b.txt', 'Modify a.txt']);
  }
});

test('a line that another window or a full disk cut off spoils no line behind it', async t => {
  const { directory, put, at, open, names, later } = await project(t, { 'a.txt': '0', 'b.txt': '0' }), store = open(), log = path.join(directory, 'log.jsonl'), { appendFile } = fs.promises; t.after(() => store.dispose()); await store.scan();
  const change = async (name, text) => { later(); await put(name, text); await store.record([at(name)], `Modify ${name}`); }; await change('a.txt', '1');
  fs.appendFileSync(log, '{"id":"cut'); fs.appendFileSync(path.join(directory, 'files.jsonl'), '["cut'); await change('b.txt', '1'); assert.deepEqual(await names(open(), ''), ['Modify b.txt', 'Modify a.txt']);
  // The disk is full in the middle of an entry, and has room again later.
  const full = t.mock.method(fs.promises, 'appendFile', async (file, text, ...rest) => { await appendFile(file, text.slice(0, 9), ...rest); throw Object.assign(Error('full'), { code: 'ENOSPC' }); }); await assert.rejects(change('a.txt', '2'), /full/u); full.mock.restore();
  await change('b.txt', '2'); const found = await names(open(), ''); assert.equal(found.filter(name => name === 'Modify b.txt').length, 2); assert.ok(found.length >= 3);
});

test('only a folder is compared with all files that were seen, also one that became a file', async t => {
  const { put, at, open, names, later } = await project(t, Object.fromEntries(Array.from({ length: 300 }, (_, index) => [`src/part${index % 3}/File${index}.java`, 'one']))), store = open(); t.after(() => store.dispose()); await store.scan();
  const paths = Array.from({ length: 20 }, (_, index) => `src/part${index % 3}/File${index}.java`); for (const file of paths) await put(file, 'two');
  const { startsWith } = String.prototype; let compared = 0; const counting = t.mock.method(String.prototype, 'startsWith', function (...given) { compared++; return startsWith.apply(this, given); });
  await store.record(paths.map(at), 'Git checkout'); counting.mock.restore(); assert.ok(compared < 300, `${compared} comparisons for 20 files`);
  const did = async row => (await store.changes('', [row.id], { next: true })).map(({ kind, file }) => `${kind} ${file}`);

  later(); await fs.promises.rm(at('src/part0'), { recursive: true }); await put('src/part0', 'a file now'); await store.record([at('src/part0')], 'External change');
  const [first] = await store.rows(''), changes = await did(first); assert.equal(changes.length, 101); assert.ok(changes.includes('create src/part0') && changes.includes('delete src/part0/File0.java'));
  later(); await fs.promises.unlink(at('src/part0')); await put('src/part0/File0.java', 'back'); await store.record([at('src/part0')], 'External change');
  assert.deepEqual((await did((await store.rows(''))[0])).sort(), ['create src/part0/File0.java', 'delete src/part0']); assert.equal((await names(store, '')).length, 3);
  // The project itself is a folder as well.
  later(); await fs.promises.rm(at('src/part1'), { recursive: true }); await store.record([at('')], 'External change'); assert.equal((await did((await store.rows(''))[0])).length, 100);
});
