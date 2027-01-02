'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { registerDesktopEditorShortcuts } = require('../src/desktop-editor-shortcuts');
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

test('Advanced Settings say for how many days on which something changed the versions stay', async t => {
  const first = await setting(t, { 'a.txt': 'one\n' }), store = first.history.storeOf(first.at('a.txt')); assert.equal(store.limits.days, 5, 'a window without the setting');
  for (const [days, kept] of [[2, 2], [30, 30], [0, 5], [-1, 5], [1.5, 5], ['many', 5]]) {
    const rig = await setting(t, { 'a.txt': 'one\n' }, { prepare: vscode => { vscode.workspace.getConfiguration = section => ({ get: name => `${section}.${name}` === 'rocketbrain.localHistory.days' ? days : undefined }); } });
    assert.equal(rig.history.storeOf(rig.at('a.txt')).limits.days, kept, `${days}`);
  }
});

test('a command of Git is known when its files are heard of late, and only once', async t => {
  const rig = await setting(t, { 'a.txt': 'one\n' }), line = (ago, text) => `${'0'.repeat(40)} ${'1'.repeat(40)} Solo <solo@example.invalid> ${Math.floor(Date.now() / 1000) - ago} +0900\t${text}\n`;
  const change = async text => { rig.put('a.txt', text); rig.outside('change', 'a.txt'); await rig.history.flush(); };
  let rows; rig.answer(async ({ id }) => { rows = await rig.call('ask', { id, action: 'rows' }); });
  rig.put('.git/logs/HEAD', line(5, 'checkout: moving from a to b')); await change('two\n'); await change('three\n');
  rig.put('.git/logs/HEAD', line(60, 'reset: moving to HEAD~1')); await change('four four\n');
  await rig.call('showProject'); assert.deepEqual(names(rows).filter(name => name.startsWith('Git')), ['Git checkout']); assert.equal(names(rows)[0], 'External change');
});

test('a save has its own name also when the disk tells of it first, and never when it failed long ago', async t => {
  const rig = await setting(t, { 'a.txt': 'one\n', 'b.txt': 'b\n' }, { save: 300 }), { history, outside, put } = rig, doc = rig.document('a.txt'), wait = time => new Promise(done => setTimeout(done, time));
  let rows; rig.answer(async ({ id }) => { rows = await rig.call('ask', { id, action: 'rows' }); });
  // The PC is busy: the editor reports the save long after the disk did. Another file changes meanwhile.
  doc.text = 'two\n'; doc.reported = async () => { outside('change', 'a.txt'); put('b.txt', 'bb\n'); outside('change', 'b.txt'); await wait(80); await rig.call('showProject'); assert.deepEqual(names(rows), ['External change', 'Modify a.txt']); };
  await doc.save(); await history.flush(); await rig.call('showProject'); assert.deepEqual(names(rows), ['External change', 'Modify a.txt']);
  doc.reported = async () => { throw Error('The disk is full.'); }; doc.text = 'two\nthree\n'; await assert.rejects(doc.save()); put('a.txt', 'two\n'); await wait(320);
  put('a.txt', 'by another program\n'); outside('change', 'a.txt'); await history.flush(); await rig.call('showProject'); assert.deepEqual(names(rows), ['External change', 'External change', 'Modify a.txt']); assert.deepEqual(rig.errors, []);
});

test('a stash has its own name, also in a worktree, and a reset to HEAD stays one', async t => {
  const rig = await setting(t, { 'a.txt': 'one\n' }), git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=Solo', '-c', 'user.email=solo@example.invalid', '-c', 'core.autocrlf=false', ...args], { cwd, encoding: 'utf8' });
  let rows; rig.answer(async ({ id }) => { rows = await rig.call('ask', { id, action: 'rows' }); }); const put = async text => { rig.put('a.txt', text); rig.outside('change', 'a.txt'); await rig.history.flush(); };
  git(rig.root, 'init', '-q'); git(rig.root, 'add', '.'); git(rig.root, 'commit', '-qm', 'all');
  await put('two\n'); git(rig.root, 'stash', 'push', '-q'); rig.outside('change', 'a.txt'); await rig.history.flush(); await rig.call('showProject'); assert.deepEqual(names(rows).slice(0, 2), ['Git stash', 'External change']);
  // The log counts whole seconds.
  const second = () => new Promise(done => setTimeout(done, 1100)); await second(); await put('three\n'); git(rig.root, 'reset', '-q', '--hard', 'HEAD'); rig.outside('change', 'a.txt'); await rig.history.flush(); await rig.call('showProject'); assert.equal(names(rows)[0], 'Git reset');
  // On a busy PC the reset of a stash comes some seconds behind it. A reset minutes after a stash of single files, which needs none, is no stash.
  for (const [from, late, name] of [[100, 4, 'Git stash'], [300, 60, 'Git reset']]) {
    const log = rig.at('.git/logs/HEAD'), stashes = rig.at('.git/logs/refs/stash'), now = Math.floor(Date.now() / 1000) + from, [head] = fs.readFileSync(log, 'utf8').split('\n');
    fs.appendFileSync(stashes, `${head.replace(/> .*$/u, `> ${now - late} +0000\tOn main: some`)}\n`); fs.appendFileSync(log, `${head.replace(/> .*$/u, `> ${now} +0000\treset: moving to HEAD`)}\n`);
    await put(`late ${late}\n`); await rig.call('showProject'); assert.equal(names(rows)[0], name);
  }
  // A worktree has a log of its own and the stashes of the repository.
  const beside = path.join(rig.root, '..', 'beside'); git(rig.root, 'worktree', 'add', '-q', beside); rig.vscode.workspace.workspaceFolders.push({ name: 'beside', uri: rig.vscode.Uri.file(beside) }); rig.history.folders(); const file = path.join(beside, 'a.txt'), store = rig.history.storeOf(file); await store.scan();
  await second(); const hear = async () => { rig.watchers.at(-1).kinds.change.fire(rig.vscode.Uri.file(file)); await rig.history.flush(); }; fs.writeFileSync(file, 'four four\n'); await hear(); git(beside, 'stash', 'push', '-q'); await hear(); assert.equal((await store.rows(''))[0].name, 'Git stash');
});

test('files that New and Paste make are told of by name', async t => {
  const rig = await setting(t, { 'a.txt': 'one\n' }); let rows; rig.answer(async ({ id }) => { rows = await rig.call('ask', { id, action: 'rows' }); });
  rig.put('only.txt', ''); rig.outside('create', 'only.txt'); await rig.call('created', [rig.uri('only.txt')]); rig.put('b/one.txt', '1'); rig.put('b/two.txt', '2'); await rig.call('created', [rig.uri('b/one.txt'), rig.uri('b/two.txt')]); await rig.call('created', []);
  await rig.call('showProject'); assert.deepEqual(names(rows), ['Create one.txt and 1 more', 'Create only.txt']);
});

test('two windows with one folder have one history', async t => {
  const rig = await setting(t, { 'a.txt': 'one\n', 'only.txt': '' }), other = await setting(t, {}, { share: rig }), both = async kind => { rig.outside(...kind); other.outside(...kind); }, doc = rig.document('a.txt'); let rows;
  for (const one of [rig, other]) one.answer(async ({ id }) => { rows = await one.call('ask', { id, action: 'rows' }); });
  doc.text = 'two\n'; doc.reported = async () => { await both(['change', 'a.txt']); await other.history.flush(); }; await doc.save(); await rig.history.flush(); fs.rmSync(rig.at('only.txt')); await both(['remove', 'only.txt']); other.events.onDidDeleteFiles.fire({ files: [other.uri('only.txt')] }); await rig.history.flush(); await other.history.flush();
  for (const one of [rig, other]) { await one.call('showProject'); assert.deepEqual(names(rows), ['Delete only.txt', 'Modify a.txt']); }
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

test('a scratch file made with the keys has a history from its first moment, in a new profile too', async t => {
  const rig = await setting(t), { vscode } = rig, { Uri } = vscode, folder = path.join(rig.storage, 'scratches'), opened = [];
  // The storage of the application has an address of its own kind.
  const storage = Object.assign(Uri.file(rig.storage), { scheme: 'vscode-userdata' }), nothing = () => ({ dispose() {} });
  Uri.joinPath = (base, ...names) => Object.assign(Uri.file(path.join(base.fsPath, ...names)), { scheme: base.scheme });
  Object.assign(vscode, { ThemeColor: class {}, CodeActionKind: { RefactorRewrite: {} }, languages: { registerCodeActionsProvider: nothing } });
  Object.assign(vscode.window, { createTextEditorDecorationType: nothing, onDidChangeActiveTextEditor: nothing, showTextDocument: async document => { opened.push(document); vscode.window.activeTextEditor = { document }; } });
  Object.assign(vscode.workspace, { onDidChangeTextDocument: nothing, openTextDocument: async uri => { const document = { uri, isDirty: false, getText: () => fs.readFileSync(uri.fsPath, 'utf8') }; vscode.workspace.textDocuments.push(document); return document; },
    fs: { createDirectory: async uri => { fs.mkdirSync(uri.fsPath, { recursive: true }); }, readDirectory: async uri => fs.readdirSync(uri.fsPath).map(name => [name, 1]), writeFile: async (uri, bytes) => { fs.writeFileSync(uri.fsPath, bytes); } } });
  registerDesktopEditorShortcuts(vscode, { subscriptions: [], globalStorageUri: storage, globalStoragePath: rig.storage });
  rig.answer((request, id) => id === 'rocketbrain.desktop.newListPopup' ? request.rows.find(({ label }) => label === 'Plain text').id : undefined);
  const make = text => vscode.commands.executeCommand('rocketbrain.editor.scratchFile', text), heard = name => rig.watchers.find(({ base }) => base === folder).kinds.create.fire(Uri.file(path.join(folder, name)));
  // The first look, which the start of the application takes, is over.
  await rig.history.storeOf(path.join(folder, 'x'))?.scan();
  await make(); heard('scratch.txt'); await make('one\n'); heard('scratch_1.txt'); await rig.history.flush();
  assert.deepEqual(opened.map(({ uri }) => [uri.scheme, path.relative(folder, uri.fsPath)]), [['file', 'scratch.txt'], ['file', 'scratch_1.txt']]);
  const found = rig.history.storeOf(path.join(folder, 'x')), rows = async name => (await found.rows(name)).map(row => row.name);
  assert.deepEqual([await rows('scratch.txt'), await rows('scratch_1.txt')], [['Create scratch.txt'], ['Create scratch_1.txt']]);
  assert.equal(String(await found.content((await found.changes('scratch_1.txt', [(await found.rows('scratch_1.txt'))[0].id]))[0].after)), 'one\n');
  await rig.call('show'); assert.deepEqual([rig.errors, rig.shown.at(-1).title], [[], 'Local History: scratch_1.txt']);
  // A tab that an earlier version left with the address of the storage.
  const old = { uri: Uri.joinPath(storage, 'scratches', 'scratch.txt'), text: 'typed\n', isDirty: true, getText: () => old.text }; vscode.workspace.textDocuments.splice(0, 9, old); vscode.window.activeTextEditor = { document: old };
  let side; rig.answer(async ({ id }) => { const { rows: [last] } = await rig.call('ask', { id, action: 'rows' }); side = await rig.call('ask', { id, action: 'sides', ids: [last.id] }); });
  await rig.call('show'); assert.deepEqual([rig.errors, side.right.text], [[], 'typed\n']);
  fs.writeFileSync(old.uri.fsPath, old.text); rig.events.onDidSaveTextDocument.fire(old); await rig.history.flush();
  assert.deepEqual(await rows('scratch.txt'), ['Modify scratch.txt', 'Create scratch.txt']);
});
