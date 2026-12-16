'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { setting } = require('./helpers/history-setting');

const names = ({ rows }) => rows.map(({ name }) => name);

test('saves, file operations, outside changes and Git have their names', async t => {
  const rig = await setting(t, { 'a.txt': 'one\n', 'src/b.txt': 'b\n' }), { at, put, uri, events, history, outside } = rig;
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Solo', '-c', 'user.email=solo@example.invalid', '-c', 'core.autocrlf=false', ...args], { cwd: rig.root, encoding: 'utf8' });
  const doc = rig.document('a.txt'); doc.text = 'two\n'; await doc.save(); outside('change', 'a.txt'); await history.flush();
  put('c.txt', 'c\n'); events.onDidCreateFiles.fire({ files: [uri('c.txt')] }); await history.flush(); await history.storeOf(at('a.txt')).settled();
  fs.renameSync(at('c.txt'), at('d.txt')); events.onDidRenameFiles.fire({ files: [{ oldUri: uri('c.txt'), newUri: uri('d.txt') }] }); await history.storeOf(at('a.txt')).settled();
  fs.rmSync(at('src'), { recursive: true }); events.onDidDeleteFiles.fire({ files: [uri('src')] }); await history.storeOf(at('a.txt')).settled();
  put('e.txt', 'e\n'); put('a.txt', 'three\n'); outside('create', 'e.txt'); outside('change', 'a.txt'); await history.flush();
  await rig.call('putLabel', ' checked '); await history.mark('Build started', { system: true });
  git('init', '-q'); git('add', '.'); git('commit', '-qm', 'all'); git('checkout', '-q', '-b', 'other'); put('a.txt', 'four\n'); git('commit', '-qam', 'four'); await history.flush();
  outside('change', 'a.txt'); await history.flush(); git('checkout', '-q', '-'); outside('change', 'a.txt'); await history.flush();

  let rows, folder;
  rig.answer(async ({ id, folder: is }) => { folder = is; rows = await rig.call('ask', { id, action: 'rows' }); });
  await rig.call('showProject'); assert.equal(folder, true); assert.equal(rig.shown.at(-1).title, 'Local History: shop');
  assert.deepEqual(names(rows), ['Git checkout', 'External change', 'Build started', 'checked', 'External change', 'Delete src', 'Rename c.txt to d.txt', 'Create c.txt', 'Modify a.txt']);
  assert.deepEqual(rows.rows[2].system, true);
  await rig.call('show', { resourceUri: uri('d.txt') }); assert.equal(folder, false); assert.deepEqual(names(rows), ['Build started', 'checked', 'Rename c.txt to d.txt', 'Create c.txt']);
  assert.deepEqual(await rig.call('ask', { id: 'gone', action: 'rows' }), { error: 'The window was closed.' }); assert.deepEqual(rig.errors, []);
  await rig.call('show', rig.vscode.Uri.file(path.join(rig.root, '..', 'other.txt'))); assert.deepEqual(rig.errors, ['Local History: other.txt does not belong to the project.']);
});

test('a command of Git is known when its files are heard of late, and only once', async t => {
  const rig = await setting(t, { 'a.txt': 'one\n' }), line = (ago, text) => `${'0'.repeat(40)} ${'1'.repeat(40)} Solo <solo@example.invalid> ${Math.floor(Date.now() / 1000) - ago} +0900\t${text}\n`;
  const change = async text => { rig.put('a.txt', text); rig.outside('change', 'a.txt'); await rig.history.flush(); };
  let rows; rig.answer(async ({ id }) => { rows = await rig.call('ask', { id, action: 'rows' }); });
  rig.put('.git/logs/HEAD', line(5, 'checkout: moving from a to b')); await change('two\n'); await change('three\n');
  rig.put('.git/logs/HEAD', line(60, 'reset: moving to HEAD~1')); await change('four four\n');
  await rig.call('showProject'); assert.deepEqual(names(rows).filter(name => name.startsWith('Git')), ['Git checkout']); assert.equal(names(rows)[0], 'External change');
});

test('a deleted file is gone even while its document is still open', async t => {
  const rig = await setting(t, { 'a.txt': 'one\n' }), doc = rig.document('a.txt'); let rows, sides;
  require('node:fs').rmSync(rig.at('a.txt')); rig.outside('remove', 'a.txt'); await rig.history.flush();
  rig.answer(async ({ id }) => { ({ rows } = await rig.call('ask', { id, action: 'rows' })); sides = await rig.call('ask', { id, action: 'sides', ids: [rows[0].id], file: 'a.txt' }); });
  await rig.call('showProject'); assert.equal(doc.getText(), 'one\n'); assert.deepEqual([sides.left.text, sides.right.state], ['one\n', 'none']);
});

test('a window reads both sides, reverts and writes a patch', async t => {
  const rig = await setting(t, { 'a.txt': 'one\n', 'b.txt': 'b\n', 'image.png': Buffer.from([1, 0, 2]) }), { at, put, uri, events, history } = rig, store = () => history.storeOf(at('a.txt'));
  const doc = rig.document('a.txt'); doc.text = 'one\ntwo\n'; await doc.save(); await history.flush(); await rig.call('putLabel', 'middle');
  put('b.txt', 'bb\n'); rig.outside('change', 'b.txt'); await history.flush(); put('new.txt', 'n\n'); events.onDidCreateFiles.fire({ files: [uri('new.txt')] }); await store().settled();
  fs.rmSync(at('image.png')); events.onDidDeleteFiles.fire({ files: [uri('image.png')] }); await store().settled();
  doc.text = 'one\ntwo\nnot saved\n';

  rig.answer(async ({ id }) => {
    const ask = (action, more) => rig.call('ask', { id, action, ...more }), { rows } = await ask('rows'), [label, modify] = rows;
    assert.deepEqual([label.name, modify.name], ['middle', 'Modify a.txt']);
    const side = await ask('sides', { ids: [modify.id] }); assert.deepEqual([side.left.text, side.right.text, side.right.uri], ['one\n', doc.text, uri('a.txt').toString()], 'the right side is the open document');
    const after = await ask('sides', { ids: [modify.id], next: true }); assert.deepEqual([after.left.text, after.right.text, after.right.uri], ['one\n', 'one\ntwo\n', undefined]);
  });
  await rig.call('show', uri('a.txt'));

  rig.answer(async ({ id }) => {
    const ask = (action, more) => rig.call('ask', { id, action, ...more }), { rows } = await ask('rows'), ids = [rows.at(-1).id], { changes } = await ask('changes', { ids });
    assert.deepEqual(changes.map(({ kind, file }) => [kind, file]), [['modify', 'a.txt'], ['modify', 'b.txt'], ['delete', 'image.png'], ['create', 'new.txt']]);
    const of = async file => ask('sides', { ids, file, known: true, ...changes.find(one => one.file === file) });
    assert.deepEqual([(await of('image.png')).left.state, (await of('image.png')).right.state, (await of('new.txt')).left.state, (await of('new.txt')).right.text], ['binary', 'none', 'none', 'n\n']);
    assert.deepEqual(await ask('patch', { ids, clipboard: true }), { files: 3, left: 1 }); assert.match(rig.copied[0], /^diff --git a\/a\.txt b\/a\.txt[\s\S]*\+not saved[\s\S]*new file mode/u);
    assert.deepEqual(await ask('patch', { ids, reverse: true, file: at('../x.patch') }), { files: 3, left: 1 }); assert.match(fs.readFileSync(at('../x.patch'), 'utf8'), /deleted file mode/u);
    assert.deepEqual(await ask('revert', { ids, files: ['b.txt'], name: 'Revert b.txt' }), { count: 1 }); assert.equal(fs.readFileSync(at('b.txt'), 'utf8'), 'b\n');
    assert.deepEqual(await ask('revert', { ids, name: 'Revert to the start' }), { count: 3 });
    assert.deepEqual([doc.text, fs.readFileSync(at('a.txt'), 'utf8'), fs.existsSync(at('new.txt')), [...fs.readFileSync(at('image.png'))]], ['one\n', 'one\n', false, [1, 0, 2]]);
    const again = await ask('rows'); assert.deepEqual(names(again).slice(0, 2), ['Revert to the start', 'Revert b.txt']);
    assert.deepEqual(await ask('changes', { ids }), { changes: [] }); assert.deepEqual(await ask('patch', { ids, clipboard: true }), { error: 'There are no changes for a patch.' });
    assert.deepEqual(await ask('revert', { ids: [again.rows[0].id], name: 'Undo' }), { count: 3 }); assert.equal(fs.readFileSync(at('a.txt'), 'utf8'), 'one\ntwo\nnot saved\n', 'a revert can be reverted');
  });
  await rig.call('showProject'); assert.deepEqual(rig.errors, []);
});

test('the history of chosen lines shows only these lines', async t => {
  const rig = await setting(t, { 'a.txt': 'head\none\ntwo\ntail\n' }), doc = rig.document('a.txt');
  doc.text = 'new\nhead\none\nTWO\ntail\n'; await doc.save(); await rig.history.flush();
  rig.vscode.window.activeTextEditor = { document: doc, selection: { start: { line: 2, character: 0 }, end: { line: 4, character: 0 }, isEmpty: false } };
  let side; rig.answer(async ({ id }) => { const { rows } = await rig.call('ask', { id, action: 'rows' }); side = await rig.call('ask', { id, action: 'sides', ids: [rows[0].id] }); });
  await rig.call('showSelection'); assert.equal(rig.shown[0].title, 'Local History: a.txt 3:4');
  assert.deepEqual([side.left.text, side.left.from, side.right.text, side.right.from], ['one\ntwo', 1, 'one\nTWO', 2]);
  // Consoles have a history of their own.
  const file = path.join(rig.storage, 'query-consoles', 'console.sql'); fs.writeFileSync(file, 'select 1'); assert.ok(rig.history.storeOf(file)); assert.notEqual(rig.history.storeOf(file), rig.history.storeOf(rig.at('a.txt')));
});
