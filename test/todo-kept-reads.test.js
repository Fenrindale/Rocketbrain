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
async function setting(t, files, { attached } = {}) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-todo-reads-'))), project = path.join(root, 'project');
  fs.mkdirSync(project); t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const view = countedDisk(project), commands = new Map(), reads = [], messages = [], values = {}, uri = file => view.uri(file); let provider, receive, seen;
  for (const [name, text] of Object.entries(files)) { fs.mkdirSync(path.dirname(view.at(name)), { recursive: true }); fs.writeFileSync(view.at(name), text); }
  const about = (what, { fsPath }) => reads.push(`${what} ${path.relative(project, fsPath).replaceAll('\\', '/') || '.'}`);
  Object.assign(view.workspace, { textDocuments: [], onDidSaveTextDocument: view.on('saved'), getConfiguration: () => ({ get: (key, other) => values[key] ?? other }), fs: {
    async readDirectory(folder) { about('list', folder); return fs.readdirSync(folder.fsPath, { withFileTypes: true }).map(item => [item.name, item.isDirectory() ? 2 : 1]); },
    async stat(file) { const { size, mtimeMs, ctimeMs } = fs.statSync(file.fsPath); return { size, mtime: mtimeMs, ctime: ctimeMs }; },
    async readFile(file) { about('read', file); return fs.readFileSync(file.fsPath); } } });
  const editors = view.on('editor'), window = { activeTextEditor: undefined, registerWebviewViewProvider(id, value) { provider = value; return none(); }, onDidChangeActiveTextEditor: editors };
  const vscode = { Uri: { file: uri, joinPath: (folder, name) => uri(path.join(folder.fsPath, name)) }, FileType: { File: 1, Directory: 2, SymbolicLink: 64 }, workspace: view.workspace, window,
    commands: { registerCommand(id, run) { commands.set(id, run); return none(); }, executeCommand: async () => undefined } };
  const todo = registerDataGripTodo({ subscriptions: [] }, vscode, { getMode: () => 'datagrip', defaultProject: attached && { read: async () => ({ attachedDirectories: [path.join(root, attached)] }) } }); t.after(() => todo.dispose());
  const shown = { visible: true, show() {}, onDidDispose: none, onDidChangeVisibility(run) { seen = run; return none(); },
    webview: { cspSource: 'x', options: {}, html: '', onDidReceiveMessage(run) { receive = run; return none(); }, async postMessage(message) { messages.push(message); return true; } } };
  provider.resolveWebviewView(shown);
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
  const saved = name => view.fire('saved', { uri: uri(view.at(name)) });
  return { root, view, vscode, values, window, messages, commands, items, saved, ready: () => receive({ type: 'ready' }), refresh: () => commands.get('rocketbrain.todo.refresh')(),
    visible(value) { shown.visible = value; seen(); }, told: () => reads.splice(0).sort() };
}
const FILES = { 'a.sql': '-- TODO a\n', 'in/b.sql': '-- TODO b\nSELECT 1;\n', 'in/c.sql': 'SELECT 2;\n', 'in/deep/d.sql': '-- FIXME d\n', 'note.bin': 'TODO', 'node_modules/e.sql': '-- TODO e' };
const ALL = ['list .', 'list in', 'list in/deep', 'read a.sql', 'read in/b.sql', 'read in/c.sql', 'read in/deep/d.sql'];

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
