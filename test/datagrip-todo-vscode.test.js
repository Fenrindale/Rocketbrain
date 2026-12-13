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
      onDidChangeActiveTextEditor: on,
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
    send(message) { onMessage(message); },
    setVisible(value) { view.visible = value; onVisibility?.(); },
    setActive(uri, text) { activeDocument = { uri, fileName: uri.fsPath, getText: () => text }; },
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
      { defaultProject: { read: async () => ({ attachedDirectories: [attached] }) }, getMode: () => 'datagrip' });
    setup.resolve(); setup.send({ type: 'ready' });
    await waitUntil(() => status(setup.last())?.startsWith('Found 2 TODO'));
    setup.setActive(setup.vscode.Uri.file(path.join(project, 'a.sql')), '-- TODO unsaved edit\n');
    setup.send({ type: 'tab', value: 'current' });
    await waitUntil(() => setup.last().tab === 'current' && texts(setup.last())[0] === 'TODO unsaved edit');
    setup.send({ type: 'navigate', value: { id: itemIds(setup.last())[0] } });
    await waitUntil(() => setup.shown.length === 1);
    assert.equal(setup.shown[0].document.getText(), '-- TODO unsaved edit\n',
      'F4 uses the still-active unsaved editor document for the selected TODO');
    setup.send({ type: 'tab', value: 'scope' });
    await waitUntil(() => setup.last().tab === 'scope' && texts(setup.last())[0] === 'TODO project');
    assert.equal(texts(setup.last())[0], 'TODO project');
    const attachedRoot = setup.last().scopes.find(row => row.label === 'attached');
    setup.send({ type: 'scope', value: attachedRoot.id });
    await waitUntil(() => setup.last().scopeId === attachedRoot.id && texts(setup.last())[0] === 'FIXME attachment');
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

test('named Scope Based scan counts only matching files before the result limit', async () => {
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
    await waitUntil(() => status(setup.last())?.startsWith('Found 0 TODO'));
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
    assert.deepEqual(shape().filter(line => line.endsWith(')')), ['  notes.sql (1 item)', '  daily.sql (2 items)']);
    assert.deepEqual(values.get('rocketbrain.todo.view.v1'), { singleClick: false, preview: true, modules: false, packages: false, flatten: false });
    setup.send({ type: 'group', value: { packages: true } });
    await waitUntil(() => setup.last().packages === true);
    // Selecting an item previews its file with the item's line marked.
    setup.send({ type: 'select', value: daily.id });
    await waitUntil(() => setup.messages.some(message => message.type === 'preview' && message.id === daily.id && message.lines));
    const preview = setup.messages.filter(message => message.type === 'preview' && message.id === daily.id).at(-1);
    assert.deepEqual([preview.first, preview.line, preview.column, preview.lines[1]], [1, 2, 6, '  -- TODO count the rows per day']);
    assert.deepEqual([setup.last().canPrevious, setup.last().canNext], [false, true]);
    // Next TODO selects the next item and shows it in the editor without taking the focus; nothing follows the last item.
    setup.send({ type: 'next' }); setup.send({ type: 'next' });
    await waitUntil(() => setup.shown.length === 2);
    assert.equal(setup.last().selected, itemIds(setup.last())[2]);
    assert.deepEqual([setup.last().canPrevious, setup.last().canNext], [true, false]);
    // A folder row has no preview.
    setup.send({ type: 'select', value: 'folder::reports' });
    await waitUntil(() => setup.messages.at(-1).type === 'preview' && setup.messages.at(-1).id === 'folder::reports');
    assert.equal(setup.messages.at(-1).lines, undefined);
    // The header's tabs: Current File lists the open file even without TODO items and selects nothing.
    setup.setActive(setup.vscode.Uri.file(path.join(project, 'empty.sql')), 'SELECT 2;\n');
    await setup.commands.get('rocketbrain.todo.tab')('current');
    await waitUntil(() => setup.last().tab === 'current');
    assert.deepEqual(shape(), ['empty.sql (0 items)']);
    assert.equal(setup.last().selected, '');
    assert.ok(setup.calls.some(call => call.id === 'setContext' && call.args[0] === 'rocketbrain.todo.tab' && call.args[1] === 'current'));
    // Scope Based's ... button opens the scopes page.
    setup.send({ type: 'scopes' });
    await waitUntil(() => setup.calls.some(call => call.id === 'rocketbrain.desktop.settingsDialog'));
    assert.deepEqual(setup.calls.find(call => call.id === 'rocketbrain.desktop.settingsDialog').args, [{ page: 'file-scopes' }]);
    result.dispose();
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});
