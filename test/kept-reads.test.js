'use strict';

// What is kept of the folders and files that were read (src/db/kept-reads.js).

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { countedDisk, rename } = require('./helpers/counted-disk');
const { folderLook, keepReads, takingTurns } = require('../src/db/kept-reads');

function setting(t, { exclude, leftOut, ...options } = {}) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-kept-'))), project = path.join(root, 'project');
  fs.mkdirSync(project); t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const view = countedDisk(project, options); view.workspace.onDidSaveTextDocument = view.on('saved'); view.workspace.getConfiguration = () => ({ get: key => key === 'watcherExclude' ? exclude : undefined });
  const reads = [], kept = keepReads({ workspace: view.workspace }, undefined, leftOut); t.after(() => kept.dispose());
  const list = name => kept.folder(view.at(name), async () => { reads.push(`list ${name}`); return fs.readdirSync(view.at(name)).sort(); });
  const text = name => kept.file(view.at(name), async () => fs.statSync(view.at(name)), async () => { reads.push(`read ${name}`); return fs.readFileSync(view.at(name), 'utf8'); });
  return { root, view, kept, list, text, told: () => reads.splice(0) };
}

test('a folder and a file are read once, and only what the disk told about is read again', async t => {
  const { view, kept, list, text, told } = setting(t);
  view.app.write('a/one.sql', '1'); view.app.write('a/two.sql', '2'); view.app.write('b/three.sql', '3');
  const all = async () => [await list('.'), await list('a'), await list('b'), await text('a/one.sql'), await text('b/three.sql')];
  assert.deepEqual(await all(), [['a', 'b'], ['one.sql', 'two.sql'], ['three.sql'], '1', '3']); assert.equal(told().length, 5);
  await all(); await all(); assert.deepEqual(told(), []);
  view.disk.write('a/one.sql', 'one'); assert.equal((await all())[3], 'one'); assert.deepEqual(told(), ['read a/one.sql']);
  for (const by of [view.disk, view.app]) {
    by.write('b/four.sql'); assert.deepEqual((await all())[2], ['four.sql', 'three.sql']); assert.deepEqual(told(), ['list b']);
    by.move('b/four.sql', 'a/four.sql'); assert.deepEqual((await all()).slice(1, 3), [['four.sql', 'one.sql', 'two.sql'], ['three.sql']]); assert.deepEqual(told(), ['list a', 'list b']);
    by.remove('a/four.sql'); assert.deepEqual((await all())[1], ['one.sql', 'two.sql']); assert.deepEqual(told(), ['list a']);
  }
  kept.forgetFiles(); await all(); assert.deepEqual(told(), ['read a/one.sql', 'read b/three.sql']); kept.forget(); await all(); assert.equal(told().length, 5);
  view.fire('folders'); await all(); assert.equal(told().length, 5, 'other folders of the project');
});

test('a folder that comes, goes or is put in place of another is told alone, and nothing of the one before is shown', async t => {
  const { view, list, text, told } = setting(t);
  view.app.write('a/in/one.sql', 'old'); view.app.write('other/in/one.sql', 'new'); view.app.write('other/in/two.sql');
  const all = async () => [await list('.'), await list('a'), await list('a/in'), await text('a/in/one.sql')];
  await all(); told();
  view.disk.move('a', 'gone'); assert.deepEqual(await list('.'), ['gone', 'other']); view.disk.move('other', 'a');
  assert.deepEqual(await all(), [['a', 'gone'], ['in'], ['one.sql', 'two.sql'], 'new']); told();
  // Another program can exchange a folder so fast that it is told as a change of the folder. What was known of the folders above was dropped before.
  view.app.write('a/note.txt'); view.app.write('note.txt'); rename(view.at('a'), view.at('b')); rename(view.at('gone'), view.at('a')); view.fire('disk changed', view.uri(view.at('a')));
  assert.deepEqual(await all(), [['a', 'b', 'note.txt'], ['in'], ['one.sql'], 'old']);
});

test('a folder that is a file now, and a file that is a folder, are told as changed and are another entry of their folder', async t => {
  const { view, kept, told } = setting(t), kinds = () => kept.folder(view.at('.'), async () => { told(); return fs.readdirSync(view.at('.'), { withFileTypes: true }).map(item => `${item.name} ${item.isDirectory() ? 'folder' : 'file'}`); });
  view.app.write('x/one.sql', '1'); await kept.folder(view.at('x'), async () => fs.readdirSync(view.at('x'))); assert.deepEqual(await kinds(), ['x folder']);
  fs.rmSync(view.at('x'), { recursive: true }); fs.writeFileSync(view.at('x'), ''); view.fire('disk changed', view.uri(view.at('x'))); assert.deepEqual(await kinds(), ['x file']);
  await view.app.write('y', ''); assert.deepEqual(await kinds(), ['x file', 'y file']);
  fs.rmSync(view.at('y')); fs.mkdirSync(view.at('y')); fs.writeFileSync(view.at('y/two.sql'), ''); view.fire('disk new', view.uri(view.at('y/two.sql'))); view.fire('disk changed', view.uri(view.at('y'))); assert.deepEqual(await kinds(), ['x file', 'y folder']);
});

test('the folders among many new places are found, a few looks at a time, and none is looked at that nobody wants', async t => {
  const { view } = setting(t), own = fs.promises.lstat, look = folderLook(), found = []; let now = 0, most = 0, all = 0, isWanted = true;
  t.mock.method(fs.promises, 'lstat', async (...given) => { all++; most = Math.max(most, ++now); try { return await own.apply(fs.promises, given); } finally { now--; } });
  const tell = async () => { for (let number = 0; number < 300; number++) look(view.at(number === 150 ? 'folder' : `${number}.txt`), () => isWanted, () => found.push(number)); await new Promise(resolve => setTimeout(resolve, 200)); };
  view.app.write('folder/one.sql'); view.app.write('1.txt'); await tell(); assert.deepEqual([found, all, most <= 20], [[150], 300, true]);
  isWanted = false; await tell(); assert.deepEqual([found, all], [[150], 300]);
  isWanted = true; for (let number = 0; number < 300; number++) look(view.at('folder'), () => found.length < 2, () => found.push('again')); await new Promise(resolve => setTimeout(resolve, 200)); assert.equal(found.length, 2); assert.ok(all <= 340);
});

test('a long list of what is kept lets others work in between', async () => {
  const turn = takingTurns(10); let between = 0, isOver = false; const other = () => { between++; if (!isOver) setImmediate(other); }; setImmediate(other);
  for (let number = 0; number < 100; number++) await turn(); isOver = true; assert.ok(between >= 9, String(between));
});

test('a save counts before the watcher tells of it, also that of a new file; what failed is tried again', async t => {
  const { view, list, text, told } = setting(t);
  view.app.write('a/one.sql', '1'); await list('a'); await text('a/one.sql'); told();
  const save = name => view.fire('saved', { uri: view.uri(view.at(name)) });
  fs.writeFileSync(view.at('a/one.sql'), '2'); save('a/one.sql'); assert.deepEqual([await text('a/one.sql'), await list('a')], ['2', ['one.sql']]); assert.deepEqual(told(), ['read a/one.sql']);
  fs.writeFileSync(view.at('a/two.sql'), '2'); save('a/two.sql'); assert.deepEqual(await list('a'), ['one.sql', 'two.sql']); told();
  await assert.rejects(list('c')); await assert.rejects(text('c/one.sql')); fs.mkdirSync(view.at('c')); fs.writeFileSync(view.at('c/one.sql'), '3');
  assert.deepEqual([await list('c'), await text('c/one.sql')], [['one.sql'], '3']);
  // An event in the middle of a reading: the next one reads again.
  view.app.write('a/one.sql', 'before'); const reading = text('a/one.sql'); view.app.write('a/one.sql', 'after'); await reading; assert.equal(await text('a/one.sql'), 'after');
});

test('nobody tells of what is outside of the project, on another computer or not watched: a folder is read each time, a file when it differs', async t => {
  const outside = setting(t), unwatched = setting(t, { isWatched: false }), shared = setting(t); shared.view.workspace.workspaceFolders[0].uri.authority = 'server';
  for (const [{ view, list, text, told }, folder] of [[outside, '../beside'], [unwatched, 'a'], [shared, 'a']]) {
    const file = `${folder}/one.sql`; fs.mkdirSync(view.at(folder)); fs.writeFileSync(view.at(file), '1');
    for (let turn = 0; turn < 3; turn++) assert.deepEqual([await list(folder), await text(file)], [['one.sql'], '1']);
    assert.deepEqual(told(), [`list ${folder}`, `read ${file}`, `list ${folder}`, `list ${folder}`]);
    fs.writeFileSync(view.at(file), 'other'); fs.writeFileSync(view.at(`${folder}/two.sql`), ''); assert.deepEqual([await list(folder), await text(file)], [['one.sql', 'two.sql'], 'other']);
  }
});

test('what files.watcherExclude names is not kept: its folders are read each time, a file of it when it differs, and all others once', async t => {
  const { view, list, text, told } = setting(t, { exclude: { '**/in/**': true, 'gen/deep/**': true } }), all = async () => [await list('in'), await text('in/one.sql'), await list('gen'), await list('gen/deep'), await text('gen/deep/two.sql'), await text('gen/three.sql')];
  view.app.write('in/one.sql', '1'); view.app.write('gen/deep/two.sql', '2'); view.app.write('gen/three.sql', '3'); await all(); told();
  await all(); assert.deepEqual(told(), ['list in', 'list gen', 'list gen/deep']);
  // Another program writes, and nobody tells.
  fs.writeFileSync(view.at('in/one.sql'), 'one'); fs.writeFileSync(view.at('in/new.sql'), ''); fs.writeFileSync(view.at('gen/deep/two.sql'), 'two');
  assert.deepEqual(await all(), [['new.sql', 'one.sql'], 'one', ['deep', 'three.sql'], ['two.sql'], 'two', '3']); assert.deepEqual(told(), ['list in', 'read in/one.sql', 'list gen', 'list gen/deep', 'read gen/deep/two.sql']);
  // Who does not look into these folders reads all the others once.
  const other = setting(t, { exclude: { '**/node_modules/**': true }, leftOut: ['node_modules'] }); other.view.app.write('a/one.sql'); await other.list('.'); await other.list('a'); await other.list('.'); await other.list('a'); assert.deepEqual(other.told(), ['list .', 'list a']);
});
