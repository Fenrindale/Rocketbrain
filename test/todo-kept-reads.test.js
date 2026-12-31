'use strict';

// What the TODO window reads from the disk when it looks for the items again (src/db/todo-vscode.js).

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { countedDisk } = require('./helpers/counted-disk');
const { registerDataGripTodo } = require('../src/db/todo-vscode');

const none = () => ({ dispose() {} }), same = (found, wanted) => assert.deepEqual([...found].sort(), [...wanted].sort());
async function setting(t, files, { attached, isWatchedBeside = false, isPreviewed = false } = {}) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-todo-reads-'))), project = path.join(root, 'project');
  fs.mkdirSync(project); t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const view = countedDisk(project), commands = new Map(), reads = [], messages = [], values = {}, uri = file => view.uri(file); let provider, receive, seen;
  for (const [name, text] of Object.entries(files)) { fs.mkdirSync(path.dirname(view.at(name)), { recursive: true }); fs.writeFileSync(view.at(name), text); }
  const about = (what, { fsPath }) => reads.push(`${what} ${path.relative(project, fsPath).replaceAll('\\', '/') || '.'}`);
  Object.assign(view.workspace, { textDocuments: [], onDidSaveTextDocument: view.on('saved'), onDidChangeTextDocument: view.on('text'), getConfiguration: () => ({ get: (key, other) => values[key] ?? other }), fs: {
    async readDirectory(folder) { about('list', folder); return fs.readdirSync(folder.fsPath, { withFileTypes: true }).map(item => [item.name, item.isDirectory() ? 2 : 1]); },
    async stat(file) { const { size, mtimeMs, ctimeMs } = fs.statSync(file.fsPath); return { size, mtime: mtimeMs, ctime: ctimeMs }; },
    async readFile(file) { about('read', file); return fs.readFileSync(file.fsPath); } } });
  const editors = view.on('editor'), window = { activeTextEditor: undefined, registerWebviewViewProvider(id, value) { provider = value; return none(); }, onDidChangeActiveTextEditor: editors };
  const vscode = { Uri: { file: uri, joinPath: (folder, name) => uri(path.join(folder.fsPath, name)) }, FileType: { File: 1, Directory: 2, SymbolicLink: 64 }, workspace: view.workspace, window,
    commands: { registerCommand(id, run) { commands.set(id, run); return none(); }, executeCommand: async () => undefined } };
  // The editor tells of a folder outside of the project only to a watcher of its own.
  const beside = new Set(), ofProject = view.workspace.createFileSystemWatcher; if (isWatchedBeside) { vscode.RelativePattern = class { constructor(base, pattern) { Object.assign(this, { base, pattern }); } };
    view.workspace.createFileSystemWatcher = (pattern, ...rest) => { if (!pattern.base) return ofProject(pattern, ...rest); const own = { folder: pattern.base.fsPath, runs: {}, dispose: () => beside.delete(own) }; for (const [event, what] of [['onDidCreate', 'new'], ['onDidChange', 'changed'], ['onDidDelete', 'gone']]) own[event] = run => { own.runs[what] = run; }; beside.add(own); return own; }; }
  const tellBeside = (what, name) => { const file = path.join(root, ...name.split('/')); for (const { folder, runs } of beside) if (!path.relative(folder, file).startsWith('..')) runs[what](uri(file)); };
  const todo = registerDataGripTodo({ subscriptions: [] }, vscode, { getMode: () => 'datagrip', defaultProject: attached && { read: async () => ({ attachedDirectories: [path.join(root, attached)] }) } }); t.after(() => todo.dispose());
  const shown = { visible: true, show() {}, onDidDispose: none, onDidChangeVisibility(run) { seen = run; return none(); },
    webview: { cspSource: 'x', options: {}, html: '', onDidReceiveMessage(run) { receive = run; return none(); }, async postMessage(message) { messages.push(message); return true; } } };
  // The files are closed at first; what is read shows in their items.
  provider.resolveWebviewView(shown); receive({ type: 'expandAll' }); receive({ type: 'preview', value: isPreviewed });
  /** The items after a run: the file, and the text of the item. */
  const items = async run => {
    messages.length = 0; run();
    for (let turn = 0; turn < 300; turn++) {
      const last = messages.filter(message => message.type === 'results').at(-1);
      if (last?.rows?.some(row => row.kind === 'summary') && !/^Looking/u.test(last.rows.find(row => row.kind === 'summary').label)) return last.rows.filter(row => row.kind === 'item').map(row => row.label.slice(row.start, row.start + row.length));
      await new Promise(resolve => setTimeout(resolve, 5));
    }
    throw Error('The TODO window did not finish.');
  };
  const names = rows => rows.filter(row => row.kind === 'item').map(row => row.label.slice(row.start, row.start + row.length)), shownNow = () => messages.filter(message => message.type === 'results').at(-1);
  /** Waits until the window shows these items by itself. Answers what it was told until then. */
  const followed = async wanted => {
    const list = [...wanted].sort().join();
    for (let turn = 0; turn < 600 && names(shownNow()?.rows ?? []).sort().join() !== list; turn++) await new Promise(resolve => setTimeout(resolve, 5));
    same(names(shownNow()?.rows ?? []), wanted); await new Promise(resolve => setTimeout(resolve, 20)); return messages.splice(0);
  };
  const saved = name => view.fire('saved', { uri: uri(view.at(name)) });
  return { root, view, vscode, values, window, messages, commands, items, saved, followed, tellBeside, beside, send: message => receive(message), quiet: () => new Promise(resolve => setTimeout(resolve, 420)), ready: () => receive({ type: 'ready' }), refresh: () => commands.get('rocketbrain.todo.refresh')(),
    visible(value) { shown.visible = value; seen(); }, told: () => reads.splice(0).sort() };
}
const FILES = { 'a.sql': '-- TODO a\n', 'in/b.sql': '-- TODO b\nSELECT 1;\n', 'in/c.sql': 'SELECT 2;\n', 'in/deep/d.sql': '-- FIXME d\n', 'note.bin': 'TODO', 'node_modules/e.sql': '-- TODO e' };
const ALL = ['list .', 'list in', 'list in/deep', 'read a.sql', 'read in/b.sql', 'read in/c.sql', 'read in/deep/d.sql'];

test('the preview of the first item reads its file once, until the file is another one', async t => {
  const item = await setting(t, FILES, { isPreviewed: true }), deep = 'read in/deep/d.sql', times = async run => { await item.items(run); await new Promise(resolve => setTimeout(resolve, 40)); return item.told().filter(read => read === deep).length; };
  // Once for the items, and once for the preview.
  assert.equal(await times(item.ready), 2); assert.equal(await times(item.ready), 0);
  fs.writeFileSync(item.view.at('in/deep/d.sql'), '-- FIXME d, longer\n'); item.view.fire('saved', { uri: item.view.uri(item.view.at('in/deep/d.sql')) }); await item.quiet(); item.told(); assert.equal(await times(item.ready), 0);
  assert.match(item.messages.filter(message => message.type === 'preview').at(-1)?.lines?.[0] ?? '-- FIXME d, longer', /longer/u);
});

test('a save reads the saved file and nothing else', async t => {
  const { view, items, saved, ready, refresh, told } = await setting(t, FILES);
  same(await items(ready), ['TODO a', 'TODO b', 'FIXME d']); assert.deepEqual(told(), ALL);
  for (let turn = 0; turn < 4; turn++) {
    fs.writeFileSync(view.at('in/c.sql'), `-- TODO c${turn}\n`);
    same(await items(() => saved('in/c.sql')), ['TODO a', 'TODO b', `TODO c${turn}`, 'FIXME d']); assert.deepEqual(told(), ['read in/c.sql']);
  }
  view.app.write('other.txt', 'x'); told(); await items(() => saved('other.txt')); await items(ready); assert.deepEqual(told().filter(line => !/other|list \.$/u.test(line)), []);
  await items(refresh); assert.deepEqual(told().filter(line => !/other/u.test(line)), ALL, 'Refresh reads everything');
});

test('files and folders that come, go or move are seen at the next look, whoever did it', async t => {
  const { view, items, ready, told } = await setting(t, FILES); await items(ready); told();
  for (const by of [view.disk, view.app]) {
    by.write('in/new.sql', '-- TODO new\n'); same(await items(ready), ['TODO a', 'TODO b', 'FIXME d', 'TODO new']); assert.deepEqual(told(), ['list in', 'read in/new.sql']);
    by.remove('in/new.sql'); same(await items(ready), ['TODO a', 'TODO b', 'FIXME d']); assert.deepEqual(told(), ['list in']);
    by.move('a.sql', 'z.sql'); same(await items(ready), ['TODO b', 'FIXME d', 'TODO a']); assert.deepEqual(told(), ['list .', 'read z.sql']); by.move('z.sql', 'a.sql'); await items(ready); told();
    by.move('in', 'on'); same(await items(ready), ['TODO a', 'TODO b', 'FIXME d']); assert.deepEqual(told(), ['list .', 'list on', 'list on/deep', 'read on/b.sql', 'read on/c.sql', 'read on/deep/d.sql']);
    by.move('on', '../away'); same(await items(ready), ['TODO a']); by.move('../away', 'in'); assert.equal((await items(ready)).length, 3); told();
  }
  view.disk.write('a.sql', '-- TODO by Git\n'); same(await items(ready), ['TODO by Git', 'TODO b', 'FIXME d']); assert.deepEqual(told(), ['read a.sql']);
});

test('what files.watcherExclude names is looked at each time, since nobody tells of it', async t => {
  const { view, values, items, saved, ready, told } = await setting(t, FILES); values.watcherExclude = { '**/in/**': true, '**/node_modules/**': true }; view.fire('configuration', { affectsConfiguration: key => key === 'files.watcherExclude' });
  await items(ready); told(); fs.writeFileSync(view.at('in/c.sql'), '-- TODO c\n'); fs.writeFileSync(view.at('in/new.sql'), '-- TODO new\n'); fs.rmSync(view.at('in/deep'), { recursive: true });
  same(await items(() => saved('a.sql')), ['TODO a', 'TODO b', 'TODO c', 'TODO new']); assert.deepEqual(told(), ['list .', 'list in', 'read a.sql', 'read in/c.sql', 'read in/new.sql']);
  // Nobody looks for items in there, so that alone costs nothing.
  values.watcherExclude = { '**/node_modules/**': true }; view.fire('configuration', { affectsConfiguration: key => key === 'files.watcherExclude' }); await items(ready); told(); await items(() => saved('a.sql')); assert.deepEqual(told(), ['read a.sql']);
});

test('an open document counts with the text it has now, and its file again when it is closed', async t => {
  const { view, items, saved, ready, told } = await setting(t, FILES); await items(ready); told();
  let text = '-- TODO not saved\n', asked = 0; const document = { uri: view.uri(view.at('in/b.sql')), version: 1, isClosed: false, getText() { asked++; return text; } };
  view.workspace.textDocuments = [document]; same(await items(() => saved('a.sql')), ['TODO a', 'TODO not saved', 'FIXME d']); assert.deepEqual(told(), ['read a.sql']);
  await items(ready); assert.equal(asked, 1, 'the same version is not looked through again'); text = 'SELECT 1;\n'; document.version++; same(await items(ready), ['TODO a', 'FIXME d']);
  view.workspace.textDocuments = []; same(await items(ready), ['TODO a', 'TODO b', 'FIXME d']);
  // Too long for the window, like a file on the disk.
  text = `-- TODO long\n${'a'.repeat(1024 * 1024)}`; document.version++; view.workspace.textDocuments = [document]; same(await items(ready), ['TODO a', 'FIXME d']); assert.deepEqual(told(), []);
});

test('other patterns look through the files again, and a hidden window reads nothing', async t => {
  const { view, values, items, saved, ready, visible, window, told, messages } = await setting(t, FILES); await items(ready); told();
  values.todoPatterns = [{ id: 'fixme', pattern: '\\bfixme\\b.*', icon: 'warning', caseSensitive: false }]; const affectsConfiguration = key => key === 'rocketbrain.database.todoPatterns';
  same(await items(() => view.fire('configuration', { affectsConfiguration })), ['FIXME d']); assert.deepEqual(told(), ALL.slice(3));
  visible(false); messages.length = 0; fs.writeFileSync(view.at('a.sql'), '-- FIXME a\n'); saved('a.sql'); view.fire('configuration', { affectsConfiguration }); window.activeTextEditor = { document: { uri: view.uri(view.at('a.sql')), getText: () => '' } }; view.fire('editor');
  await new Promise(resolve => setTimeout(resolve, 60)); assert.deepEqual([told(), messages], [[], []]);
  same(await items(() => visible(true)), ['FIXME a', 'FIXME d']); assert.deepEqual(told(), ['read a.sql']);
});

test('Next TODO of a hidden window goes through the file that is in front now', async t => {
  const { view, items, ready, visible, window, told, messages, commands, vscode } = await setting(t, { ...FILES, 'two.sql': '-- TODO first\nSELECT 1;\n-- TODO second\n' }), opened = [], showDocument = name => { window.activeTextEditor = { document: { uri: view.uri(view.at(name)), version: 1, getText: () => fs.readFileSync(view.at(name), 'utf8') } }; view.fire('editor'); };
  Object.assign(vscode, { Position: class { constructor(line, character) { Object.assign(this, { line, character }); } }, Range: class {}, Selection: class {}, TextEditorRevealType: {} }); view.workspace.openTextDocument = async uri => ({ uri, getText: () => fs.readFileSync(uri.fsPath, 'utf8') });
  window.showTextDocument = async document => { opened.push(path.basename(document.uri.fsPath)); return {}; };
  await items(ready); showDocument('a.sql'); await commands.get('rocketbrain.todo.tab')('current'); await commands.get('rocketbrain.todo.next')(); assert.deepEqual(opened, ['a.sql']);
  visible(false); told(); messages.length = 0; showDocument('in/b.sql'); showDocument('two.sql'); await new Promise(resolve => setTimeout(resolve, 30)); assert.deepEqual([told(), messages], [[], []]);
  await commands.get('rocketbrain.todo.next')(); assert.deepEqual(opened, ['a.sql', 'two.sql']);
});

test('an attached directory is not watched: its folders are listed at each look, and only a file that differs is read again', async t => {
  const { root, items, ready, told } = await setting(t, { 'a.sql': '-- TODO a\n', '../beside/b.sql': '-- TODO b\n', '../beside/c.sql': '' }, { attached: 'beside' });
  assert.equal((await items(ready)).length, 2); assert.deepEqual(told(), ['list .', 'list ../beside', 'read ../beside/b.sql', 'read ../beside/c.sql', 'read a.sql']);
  await items(ready); assert.deepEqual(told(), ['list ../beside']);
  fs.writeFileSync(path.join(root, 'beside', 'c.sql'), '-- TODO c\n'); fs.writeFileSync(path.join(root, 'beside', 'new.sql'), '-- TODO new\n');
  assert.equal((await items(ready)).length, 4); assert.deepEqual(told(), ['list ../beside', 'read ../beside/c.sql', 'read ../beside/new.sql']);
});

const isLooking = message => message.rows?.some(row => /^Looking/u.test(row.label));

test('the window follows files and folders that come, go or change, whoever did it, without saying that it looks', async t => {
  const { view, items, ready, told, followed, messages } = await setting(t, FILES); await items(ready); told(); messages.length = 0;
  for (const by of [view.disk, view.app]) {
    const steps = [[() => by.write('in/new.sql', '-- TODO new\n'), ['TODO a', 'TODO b', 'FIXME d', 'TODO new']], [() => by.remove('in/new.sql'), ['TODO a', 'TODO b', 'FIXME d']],
      // A folder is told without the files in it.
      [() => by.move('in', '../away'), ['TODO a']], [() => by.move('../away', 'sub'), ['TODO a', 'TODO b', 'FIXME d']], [() => by.move('sub/deep', '../deep'), ['TODO a', 'TODO b']],
      [() => by.move('../deep', 'sub/deep'), ['TODO a', 'TODO b', 'FIXME d']], [() => by.move('sub', 'in'), ['TODO a', 'TODO b', 'FIXME d']]];
    for (const [step, wanted] of steps) { step(); assert.equal((await followed(wanted)).some(isLooking), false); }
  }
  view.disk.write('a.sql', '-- TODO by Git\n'); await followed(['TODO by Git', 'TODO b', 'FIXME d']); told();
});

test('what has no items tells the window nothing: a build, files of other kinds, and a file whose items are the same', async t => {
  const { view, items, ready, told, messages, quiet } = await setting(t, FILES); await items(ready); told(); messages.length = 0;
  for (let number = 0; number < 30; number++) { view.disk.write(`build/classes/p${number}/A.java`, '// TODO made'); view.disk.write(`node_modules/x${number}.js`, '// TODO x'); view.disk.write(`in/${number}.bin`, 'x'); }
  await quiet(); assert.deepEqual([messages, told()], [[], []]);
  // The files that may hold an item are looked at again, but the rows are not drawn anew for the same items.
  view.disk.write('in/c.sql', 'SELECT 3;\n'); view.disk.write('out/B.java', 'class B {}\n'); await quiet();
  assert.deepEqual([messages, told()], [[], ['list .', 'list in', 'list out', 'read in/c.sql', 'read out/B.java']]);
});

test('a build that goes on writing does not hold the window back', async t => {
  const { view, items, ready, followed, messages } = await setting(t, FILES); await items(ready); messages.length = 0;
  let number = 0, isOn = true; t.after(() => { isOn = false; }); const writing = (async () => { while (isOn) { view.disk.write('in/c.sql', `SELECT ${number++};\n`); await new Promise(resolve => setTimeout(resolve, 60)); } })();
  view.disk.write('in/new.sql', '-- TODO new\n'); await followed(['TODO a', 'TODO b', 'FIXME d', 'TODO new']); isOn = false; await writing; assert.ok(number > 5);
});

test('the chosen item stays the chosen one while rows come and go before it', async t => {
  const { view, items, ready, send, followed, messages } = await setting(t, { 'a.sql': '-- TODO a\n', 'm.sql': 'SELECT 1;\n-- TODO m\n-- TODO n\n' }); await items(ready);
  const rows = () => messages.filter(message => message.type === 'results').at(-1), chosen = shown => shown.rows.find(row => row.id === shown.selected), last = told => told.filter(message => message.type === 'results').at(-1);
  send({ type: 'select', value: rows().rows.find(row => row.label === '-- TODO n').id }); assert.equal(chosen(rows()).line, 3); messages.length = 0;
  view.disk.write('b.sql', '-- TODO b\n'); assert.equal(chosen(last(await followed(['TODO a', 'TODO b', 'TODO m', 'TODO n']))).label, '-- TODO n');
  view.disk.write('m.sql', '-- TODO m\n-- TODO first\n-- TODO n\n'); assert.equal(chosen(last(await followed(['TODO a', 'TODO b', 'TODO m', 'TODO first', 'TODO n']))).label, '-- TODO n');
  // Written in another way it is the item of the same line; gone, its file is chosen; without the file the first row.
  view.disk.write('m.sql', '-- TODO m\n\n-- TODO other\n'); assert.equal(chosen(last(await followed(['TODO a', 'TODO b', 'TODO m', 'TODO other']))).label, '-- TODO other');
  view.disk.write('m.sql', '-- TODO m\n'); assert.equal(chosen(last(await followed(['TODO a', 'TODO b', 'TODO m']))).label, 'm.sql');
  send({ type: 'select', value: rows()?.rows.find(row => row.label === '-- TODO m').id ?? 'item:2' }); messages.length = 0;
  view.disk.remove('m.sql'); assert.equal(last(await followed(['TODO a', 'TODO b'])).selected, 'summary');
});

test('a row whose file is gone or another one, without a word of the editor, is looked at again when it is opened', async t => {
  const { view, items, ready, send, followed, window, vscode, messages, told } = await setting(t, FILES), warnings = [];
  Object.assign(window, { showWarningMessage: async text => { warnings.push(text); }, showTextDocument: async () => ({}) }); view.workspace.openTextDocument = async uri => { const text = fs.readFileSync(uri.fsPath, 'utf8'); return { uri, getText: () => text }; };
  Object.assign(vscode, { Position: class {}, Range: class {}, Selection: class {}, TextEditorRevealType: {} });
  await items(ready); told(); const idOf = label => messages.filter(message => message.type === 'results').at(-1).rows.find(row => row.label === label).id, open = label => send({ type: 'navigate', value: { id: idOf(label) } });
  fs.rmSync(view.at('in/deep'), { recursive: true }); open('-- FIXME d'); await followed(['TODO a', 'TODO b']); assert.deepEqual(told(), ['list .', 'list in']); assert.deepEqual(warnings.splice(0), ['This TODO file could not be opened.']);
  await items(ready); fs.writeFileSync(view.at('a.sql'), '\n-- TODO a now\n'); open('-- TODO a'); await followed(['TODO a now', 'TODO b']); assert.deepEqual(warnings.splice(0), ['This TODO changed. The list has been updated.']); told();
  await items(ready); fs.rmSync(view.at('in/b.sql')); open('b.sql'); await followed(['TODO a now']); assert.deepEqual(told(), ['list .', 'list in']); assert.deepEqual(warnings, ['This TODO file could not be opened.']);
});

test('an open file that another program wrote counts as soon as its editor has the text', async t => {
  const { view, items, ready, followed, messages, quiet } = await setting(t, FILES); let text = '-- TODO b\nSELECT 1;\n';
  const document = { uri: view.uri(view.at('in/b.sql')), version: 1, isClosed: false, isDirty: false, getText: () => text }; view.workspace.textDocuments = [document]; await items(ready);
  view.disk.write('in/b.sql', '-- TODO of the branch\n'); await quiet(); messages.length = 0;
  text = '-- TODO of the branch\n'; document.version++; view.fire('text', { document, contentChanges: [{}] }); await followed(['TODO a', 'TODO of the branch', 'FIXME d']);
  // Typing does not look for items.
  text += '-- TODO typed\n'; document.version++; document.isDirty = true; view.fire('text', { document, contentChanges: [{}] }); await quiet(); assert.deepEqual(messages, []);
});

test('a hidden window reads nothing, and Next TODO finds what came in the meantime', async t => {
  const { view, items, ready, visible, told, messages, quiet, commands, vscode, window } = await setting(t, FILES), opened = [];
  Object.assign(vscode, { Position: class {}, Range: class {}, Selection: class {}, TextEditorRevealType: {} }); view.workspace.openTextDocument = async uri => ({ uri, getText: () => fs.readFileSync(uri.fsPath, 'utf8') });
  window.showTextDocument = async document => { opened.push(path.basename(document.uri.fsPath)); return {}; };
  await items(ready); told(); visible(false); messages.length = 0; view.disk.write('0.sql', '-- TODO zero\n'); view.disk.remove('a.sql'); await quiet(); assert.deepEqual([messages, told()], [[], []]);
  for (let turn = 0; turn < 4; turn++) await commands.get('rocketbrain.todo.next')();
  assert.deepEqual(opened, ['d.sql', 'b.sql', '0.sql']);
});

test('an attached directory and its folders are followed as long as the window looks through them', async t => {
  const { root, items, ready, told, followed, tellBeside, beside, send, messages, quiet } = await setting(t, { 'a.sql': '-- TODO a\n', '../beside/b.sql': '-- TODO b\n', '../beside/deep/c.sql': '-- TODO c\n' }, { attached: 'beside', isWatchedBeside: true });
  const at = name => path.join(root, ...name.split('/')); await items(ready); told(); messages.length = 0; assert.deepEqual([...beside].map(({ folder }) => path.relative(root, folder)), ['beside']);
  fs.writeFileSync(at('beside/new.sql'), '-- TODO new\n'); tellBeside('new', 'beside/new.sql'); await followed(['TODO a', 'TODO b', 'TODO c', 'TODO new']);
  fs.writeFileSync(at('beside/b.sql'), '-- TODO bb\n'); tellBeside('changed', 'beside/b.sql'); await followed(['TODO a', 'TODO bb', 'TODO c', 'TODO new']);
  fs.rmSync(at('beside/deep'), { recursive: true }); tellBeside('gone', 'beside/deep'); await followed(['TODO a', 'TODO bb', 'TODO new']);
  tellBeside('new', 'beside/.git/index.sql'); tellBeside('changed', 'beside/note.bin'); await quiet(); assert.deepEqual(messages, []);
  // The module of the project alone needs no watcher beside it.
  send({ type: 'tab', value: 'scope' }); send({ type: 'scope', value: 'scratches' }); await quiet(); assert.equal(beside.size, 0);
});
