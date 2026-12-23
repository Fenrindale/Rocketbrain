'use strict';

// The files that a feature asks for again at every key, kept until something tells that they are other ones (src/kept-project-files.js).

const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const { OLD } = require('../src/disk-events');
const { keepFiles } = require('../src/kept-project-files');
const { rename } = require('./helpers/counted-disk');
const { countedEditor } = require('./helpers/counted-editor');

const NOTHING = { searches: [], stats: [], reads: [] };

function started(t, files, options = {}, more = {}) {
  const editor = countedEditor(t, files, options), made = [], kept = keepFiles(editor.vscode, { pattern: '**/*.txt', named: /\.txt$/iu, skipped: ['build', '.git'], most: 100, make: (text, uri) => { made.push(uri.path.split('/').at(-1)); return text.toUpperCase(); }, ...more });
  t.after(() => kept.dispose());
  const all = async () => { const { uris, look } = await kept.now(), found = {}; for (const uri of uris) found[editor.vscode.workspace.asRelativePath(uri)] = await (await look(uri)).value(); return found; };
  return Object.assign(editor, { kept, made, all, names: async () => Object.keys(await all()).sort(), tell: (what, name) => editor.fire(what, editor.uri(editor.at(name))) });
}

test('what is made of a text is made once, and again of a changed one only', async t => {
  const editor = started(t, { 'a.txt': 'one', 'b/c.txt': 'two', 'build/d.txt': 'three' }); assert.deepEqual(await editor.all(), { 'a.txt': 'ONE', 'b/c.txt': 'TWO' });
  assert.deepEqual(editor.asked(), { searches: ['**/*.txt'], stats: ['a.txt', 'b/c.txt'], reads: ['a.txt', 'b/c.txt'] });
  for (let turn = 0; turn < 3; turn++) await editor.all(); const c = editor.open('b/c.txt'); await editor.all(); c.edit('two and a half'); await editor.all(); assert.equal((await editor.all())['b/c.txt'], 'TWO AND A HALF');
  assert.deepEqual(editor.asked(), NOTHING); assert.deepEqual(editor.made, ['a.txt', 'c.txt', 'c.txt', 'c.txt'], 'the open document twice');
  editor.disk.write('a.txt', 'eno'); assert.equal((await editor.all())['a.txt'], 'ENO', 'as long as before'); assert.deepEqual(editor.asked(), { searches: [], stats: ['a.txt'], reads: ['a.txt'] });
});

test('a file that came, went or was renamed is in the next list', async t => {
  for (const by of ['disk', 'app']) { const editor = started(t, { 'a.txt': 'one', 'b.txt': 'two' }), does = editor[by]; await editor.all(); editor.asked();
    does.write('c.txt', 'three'); assert.deepEqual(await editor.all(), { 'a.txt': 'ONE', 'b.txt': 'TWO', 'c.txt': 'THREE' }); does.move('a.txt', 'd.txt'); assert.deepEqual(await editor.names(), ['b.txt', 'c.txt', 'd.txt']); does.remove('b.txt'); assert.deepEqual(await editor.names(), ['c.txt', 'd.txt']);
    const { searches, reads } = editor.asked(); assert.deepEqual([searches.length, reads], [3, ['c.txt', 'd.txt']]); }
});

test('requests that wait at the same time share the search and the reading', async t => {
  const editor = started(t, { 'a.txt': 'one', 'b.txt': 'two' }); const answers = await Promise.all([editor.all(), editor.all(), editor.all()]); assert.deepEqual(answers[2], { 'a.txt': 'ONE', 'b.txt': 'TWO' });
  assert.deepEqual(editor.asked(), { searches: ['**/*.txt'], stats: ['a.txt', 'b.txt'], reads: ['a.txt', 'b.txt'] });
});

test('files that are none of the list, and folders that are left out, start no search', async t => {
  const editor = started(t, { 'a.txt': 'one', 'log.md': '' }); await editor.all(); editor.asked();
  for (const name of ['log.md', 'new.md', 'build/x.txt', '.git/index.lock', 'classes/A.class']) { editor.disk.write(name, 'x'); editor.app.write(name, 'y'); } editor.disk.remove('new.md'); editor.disk.remove('build'); editor.disk.write('log.md', 'more'); await editor.all();
  // Whether the name of the log is a folder is asked once for all that happened to it.
  assert.deepEqual(editor.asked(), { ...NOTHING, stats: ['log.md'] }); assert.deepEqual(editor.made, ['a.txt']);
});

test('a folder that comes, goes, moves or is exchanged brings its files along', async t => {
  const editor = started(t, { 'a.txt': 'one', 'b/c/d.txt': 'two', 'build/e/f.txt': 'three' }); await editor.all();
  editor.disk.move('build/e', 'e'); assert.deepEqual(await editor.names(), ['a.txt', 'b/c/d.txt', 'e/f.txt']);
  editor.disk.move('b', 'g.dir'); assert.deepEqual(await editor.names(), ['a.txt', 'e/f.txt', 'g.dir/c/d.txt']);
  // The editor tells of a folder that went and came again within a moment as a change of the folder.
  fs.writeFileSync(editor.at('g.dir/c/d.txt'), 'four'); fs.writeFileSync(editor.at('g.dir/c/h.txt'), 'five'); editor.tell('disk changed', 'g.dir'); assert.deepEqual(await editor.all(), { 'a.txt': 'ONE', 'e/f.txt': 'THREE', 'g.dir/c/d.txt': 'FOUR', 'g.dir/c/h.txt': 'FIVE' });
  fs.mkdirSync(editor.at('empty')); editor.tell('disk new', 'empty'); await editor.all(); fs.writeFileSync(editor.at('empty/i.txt'), 'six'); editor.tell('disk changed', 'empty'); assert.ok('empty/i.txt' in await editor.all());
  editor.disk.remove('e'); editor.disk.remove('empty'); assert.deepEqual(await editor.names(), ['a.txt', 'g.dir/c/d.txt', 'g.dir/c/h.txt']);
});

test('the editor tells a moment later, and of what is new before what is gone', async t => {
  const editor = started(t, { 'a.txt': 'one', 'b/c.txt': 'two', 'Docs/log.md': '', 'build/d/e.txt': 'three' }), told = (...names) => names.forEach((name, at) => editor.tell(at ? 'disk gone' : 'disk new', name)); await editor.all();
  // Between the move and the word of it somebody asks: the former name is no longer there.
  rename(editor.at('b'), editor.at('f')); assert.deepEqual(await editor.all(), { 'a.txt': 'ONE', 'b/c.txt': 'TWO' }); told('f', 'b'); assert.deepEqual(await editor.names(), ['a.txt', 'f/c.txt']);
  // Windows and macOS hold both names for one: the folder that is gone had none of the files, the one in its place brings one along.
  fs.rmSync(editor.at('Docs'), { recursive: true }); rename(editor.at('build/d'), editor.at('docs')); told('docs', 'Docs'); assert.deepEqual(await editor.names(), ['a.txt', 'docs/e.txt', 'f/c.txt']);
  fs.mkdirSync(editor.at('tmp')); editor.asked(); editor.tell('disk new', 'tmp'); fs.rmSync(editor.at('tmp'), { recursive: true }); editor.tell('disk gone', 'tmp'); await editor.all(); assert.deepEqual(editor.asked(), NOTHING, 'a folder that was there for a moment');
});

test('very many other names cost one search instead of a question each', async t => {
  const editor = started(t, { 'a.txt': 'one' }); await editor.all(); editor.asked(); for (let at = 0; at < 50; at++) editor.disk.write(`out/n${at}.md`, 'x'); await editor.all(); assert.deepEqual(editor.asked(), { ...NOTHING, searches: ['**/*.txt'] });
});

test('what happens during a search counts for the next answer', async t => {
  const editor = started(t, { 'a.txt': 'one', 'b/c.txt': 'two', 'log.md': '' }); let release; editor.gate = new Promise(resolve => { release = resolve; });
  const early = editor.all(); await new Promise(resolve => setImmediate(resolve)); editor.disk.move('b', 'd'); editor.disk.write('log.md', 'x'); release(); editor.gate = undefined; await assert.rejects(early, /ENOENT/u); editor.asked();
  assert.deepEqual(await editor.names(), ['a.txt', 'd/c.txt']); assert.equal(editor.asked().searches.length, 1);
  editor.gate = new Promise(resolve => { release = resolve; }); editor.kept.checkAll(); const late = editor.all(); await new Promise(resolve => setImmediate(resolve)); editor.disk.remove('d'); release(); editor.gate = undefined; await assert.rejects(late, /ENOENT/u); assert.deepEqual(await editor.names(), ['a.txt']); editor.disk.write('d/c.txt', 'two');
  // A file that was away in the moment of the search, and is told as changed only.
  rename(editor.at('a.txt'), editor.at('a.away')); editor.kept.checkAll(); assert.deepEqual(await editor.names(), ['d/c.txt']); rename(editor.at('a.away'), editor.at('a.txt')); editor.tell('disk changed', 'a.txt'); assert.deepEqual(await editor.names(), ['a.txt', 'd/c.txt']);
  // The same for a file that is opened before anybody told of it.
  fs.writeFileSync(editor.at('e.txt'), 'three'); editor.open('e.txt'); assert.deepEqual(await editor.names(), ['a.txt', 'd/c.txt', 'e.txt']);
});

test('a file that the search passes by is looked for once, not at each of its changes', async t => {
  const editor = started(t, { 'a.txt': 'one', 'b.txt': 'two' }, { settings: { 'files.exclude': { '**/b.txt': true } } }); await editor.all(); editor.asked(); const b = editor.open('b.txt');
  for (let turn = 0; turn < 4; turn++) { b.edit(`${turn}`); b.save(); assert.deepEqual(await editor.names(), ['a.txt']); } assert.equal(editor.asked().searches.length, 1);
  editor.settings['files.exclude'] = {}; editor.fire('configuration', { affectsConfiguration: name => name === 'files.exclude' }); assert.deepEqual(await editor.all(), { 'a.txt': 'ONE', 'b.txt': '3' });
  const full = started(t, { 'a.txt': 'one', 'b.txt': 'two', 'c.txt': 'three' }, {}, { most: 2 }); assert.deepEqual(await full.names(), ['a.txt', 'b.txt']); full.asked(); full.disk.write('c.txt', 'four'); await full.all(); assert.deepEqual(full.asked().searches, [], 'more files than the list takes');
});

test('other folders of the project are searched, and what is on another computer is never kept', async t => {
  const editor = started(t, { 'one/a.txt': 'one', 'two/b.txt': 'two' }), folder = name => ({ name, uri: editor.uri(editor.at(name)) }), { folders } = editor; folders.workspaceFolders = [folder('one')]; assert.deepEqual(await editor.names(), ['one/a.txt']);
  folders.workspaceFolders = [folder('one'), folder('two')]; editor.fire('folders'); assert.deepEqual(await editor.names(), ['one/a.txt', 'two/b.txt']); editor.asked();
  folders.workspaceFolders = [folder('one'), { ...folder('two'), uri: { ...folder('two').uri, authority: 'server' } }]; editor.fire('folders'); await editor.all(); editor.asked();
  fs.writeFileSync(editor.at('two/b.txt'), 'another'); fs.writeFileSync(editor.at('two/c.txt'), 'three'); assert.deepEqual(await editor.all(), { 'one/a.txt': 'ONE', 'two/b.txt': 'ANOTHER', 'two/c.txt': 'THREE' }); assert.deepEqual(editor.asked(), { searches: ['**/*.txt'], stats: ['one/a.txt', 'two/b.txt', 'two/c.txt'], reads: ['two/b.txt', 'two/c.txt'] });
});

// The editor says nothing of what files.watcherExclude names, of what lies below a linked folder, and of all when too much happens at once.
test('a text that files.watcherExclude names is looked at each time, and read when it is another one', async t => {
  const editor = started(t, { 'a.txt': 'one', 'in/b.txt': 'two' }, { settings: { 'files.watcherExclude': { '**/in/**': true } } }); await editor.all(); editor.asked(); await editor.all(); assert.deepEqual(editor.asked(), { ...NOTHING, stats: ['in/b.txt'] });
  fs.writeFileSync(editor.at('in/b.txt'), 'three'); assert.deepEqual(await editor.all(), { 'a.txt': 'ONE', 'in/b.txt': 'THREE' }); assert.deepEqual(editor.asked(), { ...NOTHING, stats: ['in/b.txt'], reads: ['in/b.txt'] });
  editor.settings['files.watcherExclude'] = {}; editor.fire('configuration', { affectsConfiguration: name => name === 'files.watcherExclude' }); await editor.all(); editor.asked(); await editor.all(); assert.deepEqual(editor.asked(), NOTHING);
});

test('what nobody told is found behind the answer once the list is some seconds old', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() }); const editor = started(t, { 'a.txt': 'one', 'far/b.txt': 'two', 'far/c.txt': 'three' }), before = { 'a.txt': 'ONE', 'far/b.txt': 'TWO', 'far/c.txt': 'THREE' }; await editor.all(); editor.asked();
  fs.writeFileSync(editor.at('far/b.txt'), 'other'); fs.writeFileSync(editor.at('far/d.txt'), 'four'); t.mock.timers.tick(OLD - 1); assert.deepEqual(await editor.all(), before); assert.deepEqual(editor.asked(), NOTHING);
  // The answer does not wait for the search, and there is one at a time.
  let release; editor.gate = new Promise(resolve => { release = resolve; }); t.mock.timers.tick(1); assert.deepEqual([await editor.all(), await editor.all()], [before, before]); assert.equal(editor.asked().searches.length, 1); release(); editor.gate = undefined;
  const after = { 'a.txt': 'ONE', 'far/b.txt': 'OTHER', 'far/c.txt': 'THREE', 'far/d.txt': 'FOUR' }; for (let turn = 0; turn < 200 && !('far/d.txt' in await editor.all()); turn++) await new Promise(resolve => setTimeout(resolve, 5)); assert.deepEqual(await editor.all(), after);
  const { searches, reads } = editor.asked(); assert.deepEqual([searches, reads], [[], ['far/b.txt', 'far/d.txt']], 'only what is another one is read'); await editor.all(); assert.deepEqual(editor.asked(), NOTHING);
  fs.rmSync(editor.at('far/d.txt')); t.mock.timers.tick(OLD); await editor.all().catch(() => {}); for (let turn = 0; turn < 200 && (await editor.names().catch(() => [])).join() !== 'a.txt,far/b.txt,far/c.txt'; turn++) await new Promise(resolve => setTimeout(resolve, 5)); assert.deepEqual(await editor.names(), ['a.txt', 'far/b.txt', 'far/c.txt']);
});

test('a search or a reading that failed is tried again', async t => {
  const editor = started(t, { 'a.txt': 'one' }), { workspace } = editor.vscode, { findFiles } = workspace, { readFile } = workspace.fs; workspace.findFiles = async () => { throw Error('busy'); }; await assert.rejects(editor.all(), /busy/u); workspace.findFiles = findFiles;
  workspace.fs.readFile = async () => { throw Error('locked'); }; await assert.rejects(editor.all(), /locked/u); workspace.fs.readFile = readFile; assert.deepEqual(await editor.all(), { 'a.txt': 'ONE' });
  fs.rmSync(editor.at('a.txt')); editor.tell('disk changed', 'a.txt'); await assert.rejects(editor.all(), /ENOENT/u); fs.writeFileSync(editor.at('a.txt'), 'two'); assert.deepEqual(await editor.all(), { 'a.txt': 'TWO' });
});
