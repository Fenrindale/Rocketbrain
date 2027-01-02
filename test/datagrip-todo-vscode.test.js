'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { registerDataGripTodo } = require('../src/db/todo-vscode');

function mockVscode(root, values = {}) {
  const commands = new Map(), calls = [], messages = [], warnings = [];
  let provider, onMessage, onVisibility, activeDocument, shown = [];
  class Uri {
    constructor(fsPath) { this.scheme = 'file'; this.fsPath = fsPath; }
    toString() { return 'file:///' + this.fsPath.replaceAll('\\', '/'); }
    static file(value) { return new Uri(path.resolve(value)); }
    static joinPath(uri, name) { return new Uri(path.join(uri.fsPath, name)); }
  }
  const on = () => ({ dispose() {} });
  const editorListeners = [];
  const vscode = {
    Uri, FileType: { File: 1, Directory: 2, SymbolicLink: 64 },
    Position: class { constructor(line, character) { this.line = line; this.character = character; } },
    Selection: class { constructor(start, end) { this.start = start; this.end = end; } },
    Range: class { constructor(start, end) { this.start = start; this.end = end; } },
    TextEditorRevealType: { InCenterIfOutsideViewport: 2 },
    workspace: {
      workspaceFolders: [{ uri: Uri.file(root), name: 'Project' }],
      getConfiguration: () => ({ get(key, fallback) { return Object.hasOwn(values, key) ? values[key] : fallback; } }),
      fs: {
        async readDirectory(uri) {
          const entries = await fs.readdir(uri.fsPath, { withFileTypes: true });
          return entries.map(entry => [entry.name, entry.isSymbolicLink() ? 64 : entry.isDirectory() ? 2 : 1]);
        },
        async stat(uri) { return fs.stat(uri.fsPath); },
        async readFile(uri) { return fs.readFile(uri.fsPath); },
      },
      async openTextDocument(uri) {
        const text = await fs.readFile(uri.fsPath, 'utf8');
        return { uri, fileName: uri.fsPath, getText: () => text };
      },
      onDidChangeConfiguration: on, onDidSaveTextDocument: on,
    },
    window: {
      get activeTextEditor() { return activeDocument && { document: activeDocument }; },
      set activeTextEditor(value) { activeDocument = value?.document; },
      registerWebviewViewProvider(id, value) { assert.equal(id, 'rocketbrain.todo.view'); provider = value; return on(); },
      onDidChangeActiveTextEditor(callback) { editorListeners.push(callback); return on(); },
      showWarningMessage(text) { warnings.push(text); return Promise.resolve(); },
      async showTextDocument(document) {
        const editor = { document, selection: undefined, revealRange() {} };
        shown.push(editor); return editor;
      },
    },
    commands: {
      registerCommand(id, run) { commands.set(id, run); return on(); },
      async executeCommand(id, ...args) { calls.push({ id, args }); return undefined; },
    },
  };
  const view = {
    visible: true, show() {},
    onDidDispose: on,
    onDidChangeVisibility(callback) { onVisibility = callback; return on(); },
    webview: {
      cspSource: 'vscode-resource:', options: {}, html: '',
      onDidReceiveMessage(callback) { onMessage = callback; return on(); },
      async postMessage(message) { messages.push(message); return true; },
    },
  };
  return { vscode, view, commands, calls, messages, shown, warnings,
    resolve() { provider.resolveWebviewView(view); },
    // The files are closed at first, as in the originals; most tests look at the items in them.
    send(message, isFolded = false) { onMessage(message); if (!isFolded && ['ready', 'tab'].includes(message.type)) onMessage({ type: 'expandAll' }); },
    setVisible(value) { view.visible = value; onVisibility?.(); },
    setActive(uri, text) { activeDocument = { uri, fileName: uri.fsPath, getText: () => text }; },
    // Another editor comes to the front, with the event Code OSS fires.
    switchEditor(uri, text) { activeDocument = { uri, fileName: uri.fsPath, getText: () => text }; for (const callback of editorListeners) callback(); },
    last() { return messages.filter(message => message.type === 'results').at(-1); },
  };
}

// The tree's rows: the first row's label, the items' TODO text and the items' row ids.
const status = message => message?.rows?.find(row => row.kind === 'summary')?.label;
const itemRows = message => (message?.rows || []).filter(row => row.kind === 'item');
const texts = message => itemRows(message).map(row => row.label.slice(row.start, row.start + row.length));
const itemIds = message => itemRows(message).map(row => row.id);

async function waitUntil(predicate) {
  for (let attempt = 0; attempt < 80; attempt++) {
    if (predicate()) return;
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  throw Error('TODO view did not reach the expected state.');
}

test('DataGrip TODO scans project and attached SQL, applies a named filter, and revalidates F4 navigation', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-todo-view-'));
  try {
    const project = path.join(root, 'project'), attached = path.join(root, 'attached');
    await fs.mkdir(project); await fs.mkdir(attached);
    await fs.writeFile(path.join(project, 'main.sql'), "SELECT '-- TODO false'; -- TODO review join\n");
    await fs.writeFile(path.join(attached, 'other.sql'), '-- FIXME index\n');
    await fs.writeFile(path.join(project, 'too-big.sql'), '-- TODO should be skipped\n' + 'a'.repeat(1024 * 1024));
    const setup = mockVscode(project, { todoFilters: [{ name: 'Fixes', patterns: ['fixme'] }] });
    const context = { subscriptions: [] };
    const result = registerDataGripTodo(context, setup.vscode,
      { defaultProject: { read: async () => ({ attachedDirectories: [attached] }) }, getMode: () => 'datagrip' });
    setup.resolve(); setup.send({ type: 'ready' });
    await waitUntil(() => status(setup.last())?.startsWith('Found 2 TODO'));
    assert.ok(setup.view.webview.html.includes('Previous TODO'));
    assert.ok(setup.view.webview.html.includes('Preview Source'));
    assert.ok(setup.view.webview.html.includes('F4'));
    assert.ok(setup.view.webview.html.includes('Content-Security-Policy'));
    assert.deepEqual(texts(setup.last()).sort(), ['FIXME index', 'TODO review join']);
    assert.equal(setup.last().selected, 'summary');
    assert.deepEqual([setup.last().canPrevious, setup.last().canNext], [false, true]);
    setup.send({ type: 'next' });
    await waitUntil(() => setup.shown.length === 1);
    assert.equal(setup.shown[0].document.fileName, path.join(project, 'main.sql'));
    setup.send({ type: 'next' });
    await waitUntil(() => setup.shown.length === 2);
    assert.equal(setup.shown[1].document.fileName, path.join(attached, 'other.sql'));
    setup.send({ type: 'filter', value: 'Fixes' });
    await waitUntil(() => setup.last().filter === 'Fixes' && status(setup.last())?.startsWith('Found 1 TODO'));
    assert.deepEqual(texts(setup.last()), ['FIXME index']);
    setup.send({ type: 'navigate', value: { id: itemIds(setup.last())[0] } });
    await waitUntil(() => setup.shown.length === 3);
    assert.equal(setup.shown[2].selection.start.line, 0);
    assert.equal(setup.shown[2].document.fileName, path.join(attached, 'other.sql'));
    await fs.writeFile(path.join(attached, 'other.sql'), '-- changed\n');
    setup.send({ type: 'navigate', value: { id: itemIds(setup.last())[0] } });
    await waitUntil(() => setup.warnings.some(text => text.startsWith('This TODO changed')));
    assert.equal(setup.shown.length, 3, 'stale row must not navigate');
    result.dispose();
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('DataGrip TODO Current File and Scope Based tabs preserve selection and do not scan other roots', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-todo-tabs-'));
  try {
    const project = path.join(root, 'project'), attached = path.join(root, 'attached');
    await fs.mkdir(project); await fs.mkdir(attached);
    await fs.writeFile(path.join(project, 'a.sql'), '-- TODO project\n');
    await fs.writeFile(path.join(attached, 'b.sql'), '-- FIXME attachment\n');
    const setup = mockVscode(project);
    const result = registerDataGripTodo({ subscriptions: [] }, setup.vscode,
      { defaultProject: { read: async () => ({ attachedDirectories: [attached] }) }, getMode: () => 'datagrip',
        dataSourceNames: () => ['local.sqlite', undefined] });
    setup.resolve(); setup.send({ type: 'ready' });
    await waitUntil(() => status(setup.last())?.startsWith('Found 2 TODO'));
    setup.setActive(setup.vscode.Uri.file(path.join(project, 'a.sql')), '-- TODO unsaved edit\n');
    setup.send({ type: 'tab', value: 'current' });
    await waitUntil(() => setup.last().tab === 'current' && texts(setup.last())[0] === 'TODO unsaved edit');
    setup.send({ type: 'navigate', value: { id: itemIds(setup.last())[0] } });
    await waitUntil(() => setup.shown.length === 1);
    assert.equal(setup.shown[0].document.getText(), '-- TODO unsaved edit\n',
      'F4 uses the still-active unsaved editor document for the selected TODO');
    // Scope Based lists DataGrip's scopes in its order (orig-dg/todo-scope-combo-0283.json) and starts on All Places; the ones without
    // Rocketbrain behavior are disabled and cannot be chosen.
    setup.send({ type: 'tab', value: 'scope' });
    await waitUntil(() => setup.last().tab === 'scope' && texts(setup.last()).length === 2);
    assert.equal(setup.last().scopeId, 'all');
    assert.deepEqual(setup.last().scopes.map(row => `${row.disabled ? '-' : ''}${row.label}`), ['All Places', 'Project Files',
      'Attached Directories', 'Scratches and Consoles', 'Recently Viewed Files', 'Recently Changed Files', 'Current File',
      'Only changes uncommitted to VCS in all files', `Only changes uncommitted to VCS in file …${path.sep}a.sql`, '-Context Data Sources',
      '-Connected Data Sources', '-Cached Database Sources', '-All Data Sources', '-local.sqlite']);
    setup.send({ type: 'scope', value: 'off:connected' });
    setup.send({ type: 'scope', value: 'attached' });
    await waitUntil(() => setup.last().scopeId === 'attached' && texts(setup.last()).length === 1);
    assert.deepEqual(texts(setup.last()), ['FIXME attachment'], 'Attached Directories scans only the attached directory');
    setup.send({ type: 'settings' });
    await waitUntil(() => setup.calls.some(call => call.id === 'rocketbrain.desktop.settingsDialog'));
    assert.deepEqual(setup.calls.find(call => call.id === 'rocketbrain.desktop.settingsDialog').args,
      [{ page: 'todo' }]);
    result.dispose();
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('DataGrip TODO Scope Based uses a saved named file scope across project roots and reopen', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-todo-file-scope-'));
  try {
    const project = path.join(root, 'project'), attached = path.join(root, 'attached');
    await fs.mkdir(path.join(project, 'src'), { recursive: true });
    await fs.mkdir(path.join(project, 'private'), { recursive: true });
    await fs.mkdir(attached);
    await fs.writeFile(path.join(project, 'src', 'first.sql'), '-- TODO selected\n');
    await fs.writeFile(path.join(project, 'src', 'other.java'), '// TODO omitted\n');
    await fs.writeFile(path.join(project, 'private', 'hidden.sql'), '-- TODO hidden\n');
    await fs.writeFile(path.join(attached, 'second.sql'), '-- FIXME selected too\n');
    const setup = mockVscode(project);
    const values = new Map();
    const context = { subscriptions: [], workspaceState: {
      get: key => values.get(key), async update(key, value) { values.set(key, value); }
    } };
    const fileScopes = { snapshot: () => ({ scopes: [{ id: 'scope:sql', name: 'SQL Review',
      pattern: 'file:*.sql&&!file:private//*' }] }), onDidChange: () => ({ dispose() {} }) };
    const options = { defaultProject: { read: async () => ({ attachedDirectories: [attached] }) },
      fileScopes, getMode: () => 'datagrip' };
    const first = registerDataGripTodo(context, setup.vscode, options);
    setup.resolve(); setup.send({ type: 'ready' });
    await waitUntil(() => status(setup.last())?.startsWith('Found 4 TODO'));
    setup.send({ type: 'tab', value: 'scope' });
    await waitUntil(() => setup.last()?.tab === 'scope');
    assert.ok(setup.last().scopes.some(row => row.id === 'scope:sql' && row.label === 'SQL Review'));
    setup.send({ type: 'scope', value: 'scope:sql' });
    await waitUntil(() => setup.last()?.scopeId === 'scope:sql' && status(setup.last())?.startsWith('Found 2 TODO'));
    assert.deepEqual(texts(setup.last()).sort(), ['FIXME selected too', 'TODO selected']);
    assert.equal(values.get('rocketbrain.todo.selectedScope.v1'), 'scope:sql');
    first.dispose();
    const second = registerDataGripTodo(context, setup.vscode, options);
    setup.resolve(); setup.send({ type: 'ready' });
    await waitUntil(() => status(setup.last())?.startsWith('Found 4 TODO'));
    setup.send({ type: 'tab', value: 'scope' });
    await waitUntil(() => setup.last()?.scopeId === 'scope:sql' && status(setup.last())?.startsWith('Found 2 TODO'));
    second.dispose();
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('a file behind 1,500 others is read, on Project and by a named scope', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-todo-scope-limit-'));
  try {
    const project = path.join(root, 'project');
    await fs.mkdir(path.join(project, 'z'), { recursive: true });
    await fs.writeFile(path.join(project, 'z', 'target.sql'), '-- TODO in selected scope\n');
    const setup = mockVscode(project);
    const readDirectory = setup.vscode.workspace.fs.readDirectory;
    setup.vscode.workspace.fs.readDirectory = async uri => uri.fsPath === project
      ? [...Array.from({ length: 1500 }, (_, index) => [`a${index}.java`, 1]), ['z', 2]]
      : readDirectory(uri);
    const fileScopes = { snapshot: () => ({ scopes: [{ id: 'scope:z', name: 'Z', pattern: 'file:z//*' }] }) };
    const result = registerDataGripTodo({ subscriptions: [] }, setup.vscode,
      { fileScopes, getMode: () => 'datagrip' });
    setup.resolve(); setup.send({ type: 'ready' });
    await waitUntil(() => status(setup.last()) === 'Found 1 TODO item in 1 file'); assert.equal(setup.last().rows[0].detail, undefined);
    setup.send({ type: 'tab', value: 'scope' });
    await waitUntil(() => setup.last()?.tab === 'scope');
    setup.send({ type: 'scope', value: 'scope:z' });
    await waitUntil(() => setup.last()?.scopeId === 'scope:z' && status(setup.last())?.startsWith('Found 1 TODO'));
    assert.deepEqual(texts(setup.last()), ['TODO in selected scope']);
    result.dispose();
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('a hidden TODO view reloads a changed named scope when reopened from its tool button', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-todo-scope-show-'));
  try {
    const project = path.join(root, 'project');
    await fs.mkdir(project);
    await fs.writeFile(path.join(project, 'query.sql'), '-- TODO before scope change\n');
    const setup = mockVscode(project);
    let onScopeChange;
    const scope = { id: 'scope:review', name: 'Review', pattern: 'file:*.sql' };
    const fileScopes = { snapshot: () => ({ scopes: [scope] }),
      onDidChange(callback) { onScopeChange = callback; return { dispose() {} }; } };
    const result = registerDataGripTodo({ subscriptions: [] }, setup.vscode,
      { fileScopes, getMode: () => 'datagrip' });
    setup.resolve(); setup.send({ type: 'ready' });
    await waitUntil(() => status(setup.last())?.startsWith('Found 1 TODO'));
    setup.send({ type: 'tab', value: 'scope' });
    await waitUntil(() => setup.last()?.tab === 'scope');
    setup.send({ type: 'scope', value: scope.id });
    await waitUntil(() => setup.last()?.scopeId === scope.id && status(setup.last())?.startsWith('Found 1 TODO'));
    setup.setVisible(false);
    scope.pattern = 'file:missing//*'; onScopeChange();
    assert.equal(texts(setup.last()).length, 1, 'hidden retained view has not yet reloaded');
    setup.setVisible(true);
    await waitUntil(() => status(setup.last())?.startsWith('Found 0 TODO'));
    assert.deepEqual(texts(setup.last()), []);
    result.dispose();
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

// IntelliJ IDEA has the same TODO tool window (orig-idea/todo-toolwindow-0281.png); it scans the open project, not DataGrip's attached
// directories, and the view goes quiet in a mode without it.
test('TODO tool window works in IntelliJ IDEA mode over the open project only', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-todo-idea-'));
  try {
    const project = path.join(root, 'project'), attached = path.join(root, 'attached');
    await fs.mkdir(project); await fs.mkdir(attached);
    await fs.writeFile(path.join(project, 'Main.java'), 'class Main { // TODO split this class\n}\n');
    await fs.writeFile(path.join(attached, 'other.sql'), '-- FIXME attached only\n');
    let mode = 'intellij', reads = 0;
    const setup = mockVscode(project);
    const context = { subscriptions: [] };
    const result = registerDataGripTodo(context, setup.vscode,
      { defaultProject: { read: async () => { reads++; return { attachedDirectories: [attached] }; } }, getMode: () => mode });
    setup.resolve(); setup.send({ type: 'ready' });
    await waitUntil(() => status(setup.last())?.startsWith('Found 1 TODO'));
    assert.deepEqual(texts(setup.last()), ['TODO split this class']);
    assert.equal(reads, 0, 'IntelliJ IDEA mode does not read DataGrip attached directories');
    mode = 'datagrip';
    await setup.commands.get('rocketbrain.todo.refresh')();
    await waitUntil(() => status(setup.last())?.startsWith('Found 2 TODO'));
    assert.ok(reads > 0);
    result.dispose();
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('the tool window lists what stands in a text of any kind, and shows the item of a very long line', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-todo-kinds-'));
  try {
    const long = `${'word '.repeat(400)}TODO weigh the box`;
    for (const [name, text] of Object.entries({ README: 'TODO a\n', 'box.conf': 'b = 1 // TODO b\n', 'box.ps1': '# TODO c\n', 'long.txt': `short\n${long}\n`, 'box.png': 'TODO no\n', 'box.pem': 'TODO no\n', 'mixed.other': 'TODO no\0\n' })) await fs.writeFile(path.join(root, name), text);
    const setup = mockVscode(root); registerDataGripTodo({ subscriptions: [] }, setup.vscode); setup.resolve(); setup.send({ type: 'ready' });
    await waitUntil(() => status(setup.last())?.startsWith('Found')); assert.deepEqual(texts(setup.last()).sort(), ['TODO a', 'TODO b', 'TODO c', 'TODO weigh the box']);
    const row = itemRows(setup.last()).find(item => item.line === 2); setup.send({ type: 'select', value: row.id }); const shown = () => setup.messages.findLast(message => message.type === 'preview' && message.id === row.id && message.lines);
    await waitUntil(shown); const { lines, column, length } = shown(); assert.deepEqual([lines[0], lines[1].slice(column - 1, column - 1 + length), lines[1].length], ['short', 'TODO weigh the box', 1 + 99 + 18]);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

// The tree as the originals lay it out (orig-idea/todo-current-file-0282.png, todo-view-options-0282.png, todo-item-preview-0282.png):
// the first row counts items and files and is selected; Packages puts files under their folders; a file row counts its items; an item
// row is its line number and trimmed source line with the TODO marked. Selecting an item shows its source in the preview.
test('TODO tree groups by folders, folds, previews the selected item and switches tabs from the header command', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-todo-tree-'));
  try {
    const project = path.join(root, 'project');
    await fs.mkdir(path.join(project, 'reports'), { recursive: true });
    await fs.writeFile(path.join(project, 'reports', 'daily.sql'), 'SELECT 1;\n  -- TODO count the rows per day\n-- FIXME drop the old column\n');
    await fs.writeFile(path.join(project, 'notes.sql'), '-- TODO add an index\n');
    await fs.writeFile(path.join(project, 'empty.sql'), 'SELECT 2;\n');
    const setup = mockVscode(project);
    const values = new Map();
    const context = { subscriptions: [], workspaceState: { get: key => values.get(key), async update(key, value) { values.set(key, value); } } };
    const result = registerDataGripTodo(context, setup.vscode, { getMode: () => 'intellij' });
    setup.resolve(); setup.send({ type: 'ready' });
    await waitUntil(() => status(setup.last())?.startsWith('Found 3 TODO'));
    const shape = () => setup.last().rows.map(row => `${'  '.repeat(row.depth - 1)}${row.kind === 'item' ? row.line + ' ' : ''}${row.label}${row.detail ? ` (${row.detail})` : ''}`);
    assert.deepEqual(shape(), ['Found 3 TODO items in 2 files', '  reports', '    daily.sql (2 items)', '      2 -- TODO count the rows per day',
      '      3 -- FIXME drop the old column', '  notes.sql (1 item)', '    1 -- TODO add an index']);
    const daily = itemRows(setup.last())[0];
    assert.deepEqual([daily.start, daily.length], [3, 'TODO count the rows per day'.length]);
    assert.equal(setup.last().selected, 'summary');
    assert.deepEqual([setup.last().preview, setup.last().packages, setup.last().modules, setup.last().flatten], [true, true, false, false]);
    // Folding and Expand All / Collapse All.
    setup.send({ type: 'toggle', value: 'folder::reports' });
    await waitUntil(() => setup.last().rows.length === 4);
    setup.send({ type: 'collapseAll' });
    await waitUntil(() => setup.last().rows.length === 1);
    setup.send({ type: 'expandAll' });
    await waitUntil(() => setup.last().rows.length === 7);
    // Flatten View and Modules.
    setup.send({ type: 'group', value: { modules: true } });
    await waitUntil(() => setup.last().modules === true);
    assert.deepEqual(shape().slice(0, 3), ['Found 3 TODO items in 2 files', '  Project', '    reports']);
    setup.send({ type: 'group', value: { modules: false, packages: false } });
    await waitUntil(() => setup.last().packages === false);
    assert.deepEqual(shape().filter(line => line.endsWith(')')).map(line => line.replace(/^( +)[A-Za-z]:\\?.*[\\/](?=project[\\/])|^( +)\/.*\/(?=project\/)/u, '$1$2').replaceAll('\\', '/')), ['  project/notes.sql (1 item)', '  project/reports/daily.sql (2 items)'], 'without folders each file has its whole path');
    const none = { modules: false, packages: false, flatten: false };
    assert.deepEqual(values.get('rocketbrain.todo.view.v1'), { singleClick: false, preview: true, grouping: { project: none, current: none, scope: none, changes: none } });
    setup.send({ type: 'group', value: { packages: true } });
    await waitUntil(() => setup.last().packages === true);
    // Selecting an item previews its file with the item's line marked.
    setup.send({ type: 'select', value: daily.id });
    await waitUntil(() => setup.messages.some(message => message.type === 'preview' && message.id === daily.id && message.lines));
    const preview = setup.messages.filter(message => message.type === 'preview' && message.id === daily.id).at(-1);
    assert.deepEqual([preview.first, preview.line, preview.column, preview.lines[1]], [1, 2, 6, '  -- TODO count the rows per day']);
    assert.deepEqual([setup.last().canPrevious, setup.last().canNext], [false, true]);
    // Next TODO selects the next item and shows it in the editor without taking the focus; nothing follows the last item.
    setup.send({ type: 'next' });
    await waitUntil(() => setup.shown.length === 1);
    setup.send({ type: 'next' });
    await waitUntil(() => setup.shown.length === 2 && setup.last().selected === itemIds(setup.last())[2]);
    assert.deepEqual([setup.last().canPrevious, setup.last().canNext], [true, false]);
    // A folder row shows the first item below it.
    setup.send({ type: 'select', value: 'folder::reports' });
    await waitUntil(() => setup.messages.at(-1).type === 'preview' && setup.messages.at(-1).id === 'folder::reports');
    assert.equal(setup.messages.at(-1).line, 2);
    // The header's tabs: Current File lists the open file even without TODO items and selects nothing.
    setup.setActive(setup.vscode.Uri.file(path.join(project, 'empty.sql')), 'SELECT 2;\n');
    await setup.commands.get('rocketbrain.todo.tab')('current');
    await waitUntil(() => setup.last().tab === 'current');
    assert.deepEqual(shape(), ['empty.sql (0 items)']);
    assert.equal(setup.last().selected, '');
    assert.ok(setup.calls.some(call => call.id === 'setContext' && call.args[0] === 'rocketbrain.todo.tab' && call.args[1] === 'current'));
    // Each tab has marks of its own under Group By, and the menus of the tool window know them.
    const mark = name => setup.calls.filter(call => call.id === 'setContext' && call.args[0] === 'rocketbrain.todo.' + name).at(-1)?.args[1];
    const marks = () => ['singleClick', 'modules', 'packages', 'flatten'].filter(mark);
    assert.deepEqual([marks(), setup.last().packages], [[], false]);
    await setup.commands.get('rocketbrain.todo.flatten')(); assert.deepEqual(marks(), [], 'Flatten View needs Packages');
    await setup.commands.get('rocketbrain.todo.packages')(); await setup.commands.get('rocketbrain.todo.flatten')();
    assert.deepEqual(marks(), ['packages', 'flatten']);
    await setup.commands.get('rocketbrain.todo.packages')(); assert.deepEqual(marks(), []);
    // Navigate with Single Click is the same in all three.
    await setup.commands.get('rocketbrain.todo.singleClick')(); await setup.commands.get('rocketbrain.todo.tab')('project');
    await waitUntil(() => setup.last().tab === 'project'); assert.deepEqual(marks(), ['singleClick', 'packages']);
    await setup.commands.get('rocketbrain.todo.singleClick')(); assert.deepEqual(marks(), ['packages']);
    await setup.commands.get('rocketbrain.todo.speedSearch')(); assert.ok(setup.messages.some(message => message.type === 'speedSearch'));
    // Scope Based's ... button opens the scopes page.
    setup.send({ type: 'scopes' });
    await waitUntil(() => setup.calls.some(call => call.id === 'rocketbrain.desktop.settingsDialog'));
    assert.deepEqual(setup.calls.find(call => call.id === 'rocketbrain.desktop.settingsDialog').args, [{ page: 'file-scopes', alone: true }]);
    result.dispose();
    // The marks kept by 0.455.0 and older belong to Project.
    values.set('rocketbrain.todo.view.v1', { singleClick: true, preview: false, modules: true, packages: true, flatten: true });
    const later = mockVscode(project), next = registerDataGripTodo(context, later.vscode, { getMode: () => 'intellij' });
    later.resolve(); later.send({ type: 'ready' }); await waitUntil(() => status(later.last())?.startsWith('Found 3 TODO'));
    const shown = () => ['singleClick', 'preview', 'modules', 'packages', 'flatten'].filter(name => later.last()[name]);
    assert.deepEqual(shown(), ['singleClick', 'modules', 'packages', 'flatten']);
    await later.commands.get('rocketbrain.todo.tab')('scope'); await waitUntil(() => later.last().tab === 'scope'); assert.deepEqual(shown(), ['singleClick']);
    next.dispose();
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('the tree begins with closed files, and the first row shows its first item in the preview', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-todo-folds-'));
  try {
    await fs.mkdir(path.join(root, 'shop'));
    await fs.writeFile(path.join(root, 'shop', 'A.java'), '// TODO one\n// TODO two\n'); await fs.writeFile(path.join(root, 'shop', 'B.java'), '\n// TODO three\n');
    const setup = mockVscode(root), context = { subscriptions: [], workspaceState: { get: () => undefined, update: async () => {} } };
    registerDataGripTodo(context, setup.vscode, { getMode: () => 'intellij' }); setup.resolve();
    const last = type => setup.messages.filter(message => message.type === type).at(-1), rows = () => last('results')?.rows.map(row => [row.id.replace(/^file:.*\//u, 'file:'), row.expanded]);
    setup.send({ type: 'ready' }, true); await waitUntil(() => rows()?.length === 4);
    assert.deepEqual(rows(), [['summary', true], ['folder::shop', true], ['file:A.java', false], ['file:B.java', false]]);
    await waitUntil(() => last('preview')?.lines); assert.deepEqual([last('preview').id, last('preview').line], ['summary', 1]);
    // A closed file shows its first item, too.
    const file = last('results').rows.at(-1).id; setup.send({ type: 'select', value: file }); await waitUntil(() => last('preview').id === file && last('preview').lines); assert.equal(last('preview').line, 2);
    setup.send({ type: 'toggle', value: file }); assert.equal(rows().length, 5); setup.send({ type: 'collapseAll' }); assert.deepEqual(rows(), [['summary', false]]);
    setup.send({ type: 'expandAll' }); assert.equal(rows().length, 7);
    // Without folders the files have their whole paths, and the first row is closed.
    setup.send({ type: 'group', value: { packages: false } }); assert.equal(last('results').rows[1].label.toLowerCase(), path.join(root, 'shop', 'A.java').toLowerCase()); assert.match(last('results').rows[1].label, /^[A-Z]:|^\//u);
    setup.send({ type: 'tab', value: 'scope' }, true); await waitUntil(() => last('results').tab === 'scope' && rows()[0][1] === false && rows().length === 1);
    // Next TODO opens what is above the item.
    setup.send({ type: 'next' }); await waitUntil(() => last('results').selected === 'item:0'); assert.deepEqual(rows().map(([, open]) => open), [true, true, undefined, undefined, false]);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('the tab of the active changelist has its name and every item of its files, and all files have the color of Git', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-todo-changes-'));
  try {
    for (const [name, text] of [['Shelf.java', '// TODO old\n// FIXME new\n'], ['Added.java', '// TODO added\n'], ['Quiet.java', '// TODO quiet\n'], ['Loose.java', '// TODO loose\n']]) await fs.writeFile(path.join(root, name), text);
    const setup = mockVscode(root), context = { subscriptions: [], workspaceState: { get: () => undefined, update: async () => {} } }, place = name => path.join(root, name);
    let found, hear, reads = 0; const todo = registerDataGripTodo(context, setup.vscode, { getMode: () => 'intellij' });
    todo.useChanges({ read: async () => { reads++; return found; }, onDidChange: listener => { hear = listener; return { dispose() {} }; } }); setup.resolve();
    const last = type => setup.messages.filter(message => message.type === type).at(-1), label = () => setup.calls.filter(({ id, args }) => id === 'setContext' && args[0] === 'rocketbrain.todo.changes').at(-1)?.args[1];
    const files = () => last('results').rows.filter(row => row.kind === 'file').map(row => [path.basename(row.label), row.detail, row.state]);
    // Without Git the tab is not there, and its command does nothing.
    setup.send({ type: 'ready' }, true); await waitUntil(() => last('results')?.rows.length === 5); await setup.commands.get('rocketbrain.todo.tab')('changes'); assert.equal(last('results').tab, 'project'); assert.equal(label(), undefined); assert.deepEqual(files().map(([, , state]) => state), [undefined, undefined, undefined, undefined]);
    found = { name: 'Changes', files: [place('Shelf.java'), place('Added.java'), path.join(os.tmpdir(), 'Elsewhere.java')], states: [[place('Shelf.java'), 'M'], [place('Added.java'), 'A'], [place('Loose.java'), '?']] };
    hear(); await waitUntil(() => label() === 'Changes Changelist' && files()[0][2] === 'A');
    assert.deepEqual(files(), [['Added.java', '1 item', 'A'], ['Loose.java', '1 item', '?'], ['Quiet.java', '1 item', undefined], ['Shelf.java', '2 items', 'M']]);
    await setup.commands.get('rocketbrain.todo.tab')('changes'); assert.deepEqual([last('results').tab, last('results').rows.map(row => [row.label, row.expanded])], ['changes', [['Found 3 TODO items in 2 files', false]]]);
    setup.send({ type: 'expandAll' }); assert.deepEqual(files(), [['Added.java', '1 item', 'A'], ['Shelf.java', '2 items', 'M']]); assert.equal(last('results').rows.length, 6);
    // Another list becomes the active one, and it is empty.
    const before = reads; found = { ...found, name: 'New changelist', files: [] }; hear(); hear(); await waitUntil(() => label() === 'New changelist' && last('results').rows.length === 1);
    assert.deepEqual([last('results').rows[0].label, reads - before], ['Found 0 TODO items in 0 files', 1]);
    // The repository is gone.
    found = undefined; hear(); await waitUntil(() => label() === '' && last('results').tab === 'project' && last('results').rows.length === 5); todo.dispose();
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

// IntelliJ IDEA's Scope Based list (orig-idea/todo-scope-combo-0283.json): All Places at first, then its scopes in order, Module per
// project root; the ones without Rocketbrain behavior are disabled. All Places adds scratch files and consoles to the project.
test('the scopes of Find in Files: folders, files, changed lines and a class, and what Git can not tell', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-todo-places-'));
  try {
    const project = path.join(root, 'project'), file = (...names) => path.join(project, ...names), asked = []; await fs.mkdir(file('src', 'test'), { recursive: true });
    await fs.writeFile(file('App.java'), '// TODO one\n// TODO two\n'); await fs.writeFile(file('src', 'test', 'AppTest.java'), '// TODO test\n'); await fs.writeFile(path.join(root, 'beside.sql'), '-- TODO beside\n');
    const setup = mockVscode(project), answers = { test: { folders: [file('src', 'test')] }, viewed: { files: [path.join(root, 'beside.sql'), file('App.java'), file('logo.png')] }, changes: { files: [file('App.java')], lines: { [file('App.java')]: [[2, 2]] } }, hierarchy: { files: [file('App.java')], lines: { [file('App.java')]: [[1, 1]] } } };
    let chosen = 'shop.App'; const execute = setup.vscode.commands.executeCommand;
    setup.vscode.commands.executeCommand = async (id, ...args) => { if (id === 'rocketbrain.project.findScope') { asked.push(args[0]); if (!answers[args[0].id]) throw Error('Trust this project to use the scopes of Git.'); return answers[args[0].id]; } return id === 'rocketbrain.desktop.chooseClassDialog' ? chosen : execute(id, ...args); };
    const kept = [], context = { subscriptions: [], workspaceState: { get: () => undefined, update: async (key, value) => { kept.push([key, value]); } } }, result = registerDataGripTodo(context, setup.vscode, { getMode: () => 'intellij' }); setup.resolve(); setup.send({ type: 'ready' });
    await setup.commands.get('rocketbrain.todo.tab')('scope'); setup.send({ type: 'expandAll' });
    const choose = async (value, count) => { setup.send({ type: 'scope', value }); await waitUntil(() => setup.last().scopeId === value && status(setup.last())?.startsWith(`Found ${count} TODO`)); return texts(setup.last()); };
    assert.deepEqual(await choose('test', 1), ['TODO test']); assert.deepEqual(await choose('viewed', 3), ['TODO one', 'TODO two', 'TODO beside']);
    assert.deepEqual(await choose('uncommitted', 1), ['TODO two'], 'only what was changed'); assert.deepEqual(await choose('libraries', 3), ['TODO one', 'TODO two', 'TODO test']);
    assert.deepEqual(await choose('hierarchy', 1), ['TODO one']); assert.deepEqual(asked.at(-1), { id: 'hierarchy', base: 'shop.App' }); assert.equal(setup.last().scopes.find(row => row.id === 'hierarchy').label, 'Class Hierarchy of App');
    assert.deepEqual(kept.filter(([key]) => key.includes('selectedScope')).map(([, value]) => value), ['test', 'viewed', 'uncommitted', 'libraries'], 'the class is not kept, so neither is its scope');
    chosen = undefined; await choose('test', 1); setup.send({ type: 'scope', value: 'hierarchy' }); await new Promise(resolve => setTimeout(resolve, 20)); assert.equal(setup.last().scopeId, 'test', 'without a class the scope stays');
    await choose('changed', 0); assert.equal(setup.last().rows[0].detail, 'Trust this project to use the scopes of Git.');
    // The menu of a row is one of the window of the app.
    await choose('uncommitted', 1); setup.send({ type: 'select', value: itemIds(setup.last())[0] }); setup.send({ type: 'menu', value: { x: 40, y: 50 } }); await waitUntil(() => setup.calls.some(call => call.id === 'rocketbrain.desktop.pageMenu'));
    const [menu] = setup.calls.find(call => call.id === 'rocketbrain.desktop.pageMenu').args; assert.deepEqual([menu.x, menu.y, menu.uri], [40, 50, setup.vscode.Uri.file(file('App.java')).toString()]);
    assert.deepEqual(menu.rows.map(row => row === '-' ? row : row.more ?? `${row.title}${row.command ? '' : ' (off)'}`), ['Jump to Source', '-', 'Expand All', 'Collapse All', '-', 'Git', 'Local History']);
    await setup.commands.get(menu.rows[0].command)(...menu.rows[0].args); assert.equal(setup.shown.at(-1).document.uri.fsPath, file('App.java')); assert.equal(setup.shown.at(-1).selection.start.line, 1);
    result.dispose();
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('IntelliJ IDEA Scope Based lists the original scopes and scans All Places, scratches, a module and the current file', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-todo-idea-scopes-'));
  try {
    const project = path.join(root, 'project'), scratches = path.join(root, 'scratches');
    await fs.mkdir(project); await fs.mkdir(scratches);
    await fs.writeFile(path.join(project, 'App.java'), '// TODO in the project\n');
    await fs.writeFile(path.join(project, 'Other.java'), '// FIXME in another file\n');
    await fs.writeFile(path.join(scratches, 'scratch.sql'), '-- TODO in a scratch\n');
    const setup = mockVscode(project);
    let mode = 'intellij';
    const result = registerDataGripTodo({ subscriptions: [] }, setup.vscode, { getMode: () => mode,
      specialRoots: () => [{ uri: setup.vscode.Uri.file(scratches), label: 'Scratch Files' }] });
    setup.resolve(); setup.send({ type: 'ready' });
    await waitUntil(() => status(setup.last())?.startsWith('Found 2 TODO'));
    assert.deepEqual(texts(setup.last()).sort(), ['FIXME in another file', 'TODO in the project'], 'Project leaves scratches out');
    await setup.commands.get('rocketbrain.todo.tab')('scope');
    await waitUntil(() => setup.last().tab === 'scope' && status(setup.last())?.startsWith('Found 3 TODO')); setup.send({ type: 'expandAll' });
    assert.equal(setup.last().scopeId, 'all');
    assert.deepEqual(setup.last().scopes.map(row => `${row.disabled ? '-' : ''}${row.label}`), ['All Places', 'Project Files',
      'Project and Libraries', 'Project Production Files', 'Project Test Files', 'Scratches and Consoles', 'Recently Viewed Files',
      'Recently Changed Files', "Module 'Project'", 'Current File', 'Class Hierarchy', 'Only changes uncommitted to VCS in all files']);
    setup.send({ type: 'scope', value: 'scratches' });
    await waitUntil(() => setup.last().scopeId === 'scratches' && status(setup.last())?.startsWith('Found 1 TODO'));
    assert.deepEqual(texts(setup.last()), ['TODO in a scratch']);
    const module = setup.last().scopes.find(row => row.label === "Module 'Project'");
    setup.send({ type: 'scope', value: module.id });
    await waitUntil(() => setup.last().scopeId === module.id && status(setup.last())?.startsWith('Found 2 TODO'));
    setup.setActive(setup.vscode.Uri.file(path.join(project, 'Other.java')), '// FIXME in another file\n');
    setup.send({ type: 'scope', value: 'current' });
    await waitUntil(() => setup.last().scopeId === 'current' && status(setup.last())?.startsWith('Found 1 TODO'));
    assert.deepEqual(texts(setup.last()), ['FIXME in another file']);
    setup.switchEditor(setup.vscode.Uri.file(path.join(project, 'App.java')), '// TODO in the project\n');
    await waitUntil(() => texts(setup.last())[0] === 'TODO in the project');
    // With a file open the list ends with its uncommitted changes, named by its path in the project.
    assert.equal(setup.last().scopes.at(-1).label, `Only changes uncommitted to VCS in file …${path.sep}App.java`);
    assert.equal(setup.last().scopes.at(-1).disabled, undefined);
    setup.send({ type: 'scope', value: 'off:production' });
    setup.send({ type: 'refresh' });
    await waitUntil(() => setup.last().scopeId === 'current' && status(setup.last())?.startsWith('Found 1 TODO'));
    // A scratch file opens under the user data address; the list still names it, by its full path outside the project.
    const scratch = Object.assign(setup.vscode.Uri.file(path.join(scratches, 'scratch.sql')), { scheme: 'vscode-userdata' });
    setup.switchEditor(scratch, '-- TODO in a scratch\n');
    await waitUntil(() => setup.last().scopes.at(-1).label === `Only changes uncommitted to VCS in file ${scratch.fsPath}`);
    // Code OSS gives a lower-case drive letter; the list keeps it as Windows shows it (the installed 0.285.0 showed d:\).
    const lower = Object.assign(setup.vscode.Uri.file('d:\\Rocketbrain-scratch\\lower.sql'), { scheme: 'vscode-userdata' });
    setup.switchEditor(lower, '-- lower\n');
    await waitUntil(() => setup.last().scopes.at(-1).label === 'Only changes uncommitted to VCS in file D:\\Rocketbrain-scratch\\lower.sql');
    setup.switchEditor(scratch, '-- TODO in a scratch\n');
    // A mode switch redraws the window with that mode's list (the installed 0.284.0 kept the other mode's until a tab changed).
    setup.send({ type: 'scope', value: 'all' });
    await waitUntil(() => setup.last().scopeId === 'all' && status(setup.last())?.startsWith('Found 3 TODO'));
    mode = 'datagrip'; result.refreshMode();
    await waitUntil(() => setup.last().scopes.some(row => row.label === 'Attached Directories'));
    assert.equal(setup.last().scopes.some(row => row.label.startsWith('Module ')), false);
    result.dispose();
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});
