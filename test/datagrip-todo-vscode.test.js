'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { registerDataGripTodo } = require('../src/db/todo-vscode');

function mockVscode(root, values = {}) {
  const commands = new Map(), calls = [], messages = [];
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
  return { vscode, view, commands, calls, messages, shown,
    resolve() { provider.resolveWebviewView(view); },
    send(message) { onMessage(message); },
    setVisible(value) { view.visible = value; onVisibility?.(); },
    setActive(uri, text) { activeDocument = { uri, fileName: uri.fsPath, getText: () => text }; },
    last() { return messages.filter(message => message.type === 'results').at(-1); },
  };
}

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
    await waitUntil(() => setup.last()?.status.startsWith('2 TODO'));
    assert.ok(setup.view.webview.html.includes('Current File'));
    assert.ok(setup.view.webview.html.includes('F4'));
    assert.ok(setup.view.webview.html.includes('Content-Security-Policy'));
    assert.deepEqual(setup.last().items.map(item => item.text).sort(), ['FIXME index', 'TODO review join']);
    setup.send({ type: 'previous' });
    await waitUntil(() => setup.shown.length === 1);
    assert.equal(setup.shown[0].document.fileName, path.join(project, 'main.sql'));
    setup.send({ type: 'next' });
    await waitUntil(() => setup.shown.length === 2);
    assert.equal(setup.shown[1].document.fileName, path.join(attached, 'other.sql'));
    setup.send({ type: 'filter', value: 'Fixes' });
    await waitUntil(() => setup.last().filter === 'Fixes' && setup.last().status.startsWith('1 TODO'));
    assert.deepEqual(setup.last().items.map(item => item.text), ['FIXME index']);
    setup.send({ type: 'navigate', value: 0 });
    await waitUntil(() => setup.shown.length === 3);
    assert.equal(setup.shown[2].selection.start.line, 0);
    assert.equal(setup.shown[2].document.fileName, path.join(attached, 'other.sql'));
    await fs.writeFile(path.join(attached, 'other.sql'), '-- changed\n');
    setup.send({ type: 'navigate', value: 0 });
    await waitUntil(() => setup.last().status.startsWith('This TODO changed'));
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
    await waitUntil(() => setup.last()?.status.startsWith('2 TODO'));
    setup.setActive(setup.vscode.Uri.file(path.join(project, 'a.sql')), '-- TODO unsaved edit\n');
    setup.send({ type: 'tab', value: 'current' });
    await waitUntil(() => setup.last().tab === 'current' && setup.last().items[0]?.text === 'TODO unsaved edit');
    setup.send({ type: 'navigate', value: 0 });
    await waitUntil(() => setup.shown.length === 1);
    assert.equal(setup.shown[0].document.getText(), '-- TODO unsaved edit\n',
      'F4 uses the still-active unsaved editor document for the selected TODO');
    setup.send({ type: 'tab', value: 'scope' });
    await waitUntil(() => setup.last().tab === 'scope' && setup.last().items[0]?.text === 'TODO project');
    assert.equal(setup.last().items[0].text, 'TODO project');
    const attachedRoot = setup.last().roots.find(row => row.label === 'attached');
    setup.send({ type: 'scope', value: attachedRoot.id });
    await waitUntil(() => setup.last().scopeId === attachedRoot.id && setup.last().items[0]?.text === 'FIXME attachment');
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
    await waitUntil(() => setup.last()?.status.startsWith('4 TODO'));
    setup.send({ type: 'tab', value: 'scope' });
    await waitUntil(() => setup.last()?.tab === 'scope');
    assert.ok(setup.last().roots.some(row => row.id === 'scope:sql' && row.label === 'SQL Review'));
    setup.send({ type: 'scope', value: 'scope:sql' });
    await waitUntil(() => setup.last()?.scopeId === 'scope:sql' && setup.last()?.status.startsWith('2 TODO'));
    assert.deepEqual(setup.last().items.map(item => item.text).sort(), ['FIXME selected too', 'TODO selected']);
    assert.equal(values.get('rocketbrain.todo.selectedScope.v1'), 'scope:sql');
    first.dispose();
    const second = registerDataGripTodo(context, setup.vscode, options);
    setup.resolve(); setup.send({ type: 'ready' });
    await waitUntil(() => setup.last()?.status.startsWith('4 TODO'));
    setup.send({ type: 'tab', value: 'scope' });
    await waitUntil(() => setup.last()?.scopeId === 'scope:sql' && setup.last()?.status.startsWith('2 TODO'));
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
    await waitUntil(() => setup.last()?.status.startsWith('0 TODO'));
    setup.send({ type: 'tab', value: 'scope' });
    await waitUntil(() => setup.last()?.tab === 'scope');
    setup.send({ type: 'scope', value: 'scope:z' });
    await waitUntil(() => setup.last()?.scopeId === 'scope:z' && setup.last()?.status.startsWith('1 TODO'));
    assert.deepEqual(setup.last().items.map(item => item.text), ['TODO in selected scope']);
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
    await waitUntil(() => setup.last()?.status.startsWith('1 TODO'));
    setup.send({ type: 'tab', value: 'scope' });
    await waitUntil(() => setup.last()?.tab === 'scope');
    setup.send({ type: 'scope', value: scope.id });
    await waitUntil(() => setup.last()?.scopeId === scope.id && setup.last()?.status.startsWith('1 TODO'));
    setup.setVisible(false);
    scope.pattern = 'file:missing//*'; onScopeChange();
    assert.equal(setup.last().items.length, 1, 'hidden retained view has not yet reloaded');
    setup.setVisible(true);
    await waitUntil(() => setup.last()?.status.startsWith('0 TODO'));
    assert.deepEqual(setup.last().items, []);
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
    await waitUntil(() => setup.last()?.status.startsWith('1 TODO'));
    assert.deepEqual(setup.last().items.map(item => item.text), ['TODO split this class']);
    assert.equal(reads, 0, 'IntelliJ IDEA mode does not read DataGrip attached directories');
    mode = 'datagrip';
    await setup.commands.get('rocketbrain.todo.refresh')();
    await waitUntil(() => setup.last()?.status.startsWith('2 TODO'));
    assert.ok(reads > 0);
    result.dispose();
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});
