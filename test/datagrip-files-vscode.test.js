'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { commands, viewId, registerDataGripFiles } = require('../src/db/datagrip-files-vscode');
const { ensureDefaultConsole } = require('../src/db/provider-default-console');
const manifest = require('../package.json');
const { createDefaultProject } = require('../src/db/datagrip-default-project');
const { ProjectTree } = require('../src/project-tree');

const profileId = '4cd0c83a-629e-4870-852b-98a12f8ca589';
const secondId = 'a1e0b951-2515-4f48-9fea-894f97e15f23';
const uri = fsPath => ({ scheme: 'file', fsPath, path: fsPath, query: '', fragment: '',
  toString: () => 'file:' + fsPath });
class EventEmitter {
  constructor() { this.handlers = new Set(); this.event = handler => {
    this.handlers.add(handler); return { dispose: () => this.handlers.delete(handler) };
  }; }
  fire() { for (const handler of this.handlers) handler(); }
  dispose() { this.handlers.clear(); }
}
class TreeItem { constructor(label, collapsibleState) { this.label = label; this.collapsibleState = collapsibleState; } }

async function host({ storage, profiles, choose, onCommand, onError, projectAnalysis, blank = false,
  providers = {}, jdbc, inputValue } = {}) {
  const root = storage || await fs.mkdtemp(path.join(os.tmpdir(), 'rb-dbfiles-'));
  const project = path.join(root, 'project');
  await fs.mkdir(project, { recursive: true });
  const ownsStorage = !storage;
  const rows = profiles || [{ id: profileId, revision: 1, profile: { name: 'Local', database: 'app' } },
    { id: secondId, revision: 1, profile: { name: 'Second', database: 'other' } }];
  const calls = { executed: [], shown: [], shownOptions: [], revealed: [], errors: [], released: [], warnings: [] };
  const handlers = new Map(), openDocuments = [];
  const events = { changed: new EventEmitter(), visibility: new EventEmitter(),
    activeItem: new EventEmitter(), activeEditor: new EventEmitter() };
  let pick = choose;
  const vscode = {
    EventEmitter, TreeItem, ThemeIcon: class { constructor(id) { this.id = id; } },
    ViewColumn: { Beside: 2 },
    TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 }, FileType: { File: 1, Directory: 2 },
    Uri: { file: uri, joinPath(base, ...parts) { return uri(path.join(base.fsPath, ...parts)); } },
    workspace: { isTrusted: true, workspaceFolders: blank ? [] : [{ uri: uri(project), name: 'project' }], textDocuments: openDocuments,
      fs: {
        async readDirectory(folder) {
          const entries = await fs.readdir(folder.fsPath, { withFileTypes: true });
          return entries.map(row => [row.name, row.isDirectory() ? 2 : 1]);
        },
        createDirectory: folder => fs.mkdir(folder.fsPath, { recursive: true }),
        writeFile: (file, bytes) => fs.writeFile(file.fsPath, bytes)
      },
      async openTextDocument(file) {
        let document = openDocuments.find(row => row.uri.toString() === file.toString() && !row.isClosed);
        if (!document) {
          document = { uri: file, languageId: 'sql', isClosed: false, isDirty: false,
            async save() { return true; } };
          openDocuments.push(document);
        }
        return document;
      } },
    window: { activeTextEditor: null, tabGroups: { all: [], async close(tab) {
      for (const group of vscode.window.tabGroups.all) group.tabs = group.tabs.filter(row => row !== tab);
      const document = openDocuments.find(row => row.uri.toString() === tab.input.uri.toString());
      if (document) document.isClosed = true;
      return true;
    } },
      onDidChangeActiveTextEditor: events.activeEditor.event,
      createTreeView(id, { treeDataProvider }) {
        assert.equal(id, viewId);
        const view = { visible: true, activeItem: null, treeDataProvider,
          async reveal(item, options) { calls.revealed.push({ item, options }); },
          onDidChangeActiveItem: events.activeItem.event, onDidChangeVisibility: events.visibility.event,
          dispose() {} };
        vscode.view = view;
        return view;
      },
      async showQuickPick(items) { return pick ? items.find(row => row.label === pick) : items[0]; },
      async showInputBox(options) { return inputValue ?? options.value ?? 'Reports'; },
      async showWarningMessage(message, _options, label) { calls.warnings.push(message); return label; },
      async showTextDocument(document, options) {
        calls.shown.push(document.uri.toString());
        calls.shownOptions.push(options);
        vscode.window.activeTextEditor = { document };
        vscode.window.tabGroups.all = [{ tabs: [{ input: { uri: document.uri } }] }];
      },
      async showErrorMessage(message) { calls.errors.push(message); return onError?.(message); }
    },
    commands: { registerCommand(id, action) { handlers.set(id, action); return { dispose: () => handlers.delete(id) }; },
      async executeCommand(id, argument) {
        // New Scratch File: the recorded list, where SQL is one of the rows.
        if (id === 'rocketbrain.desktop.newListPopup') return argument.rows.find(row => row.label === 'SQL').id;
        calls.executed.push({ id, argument });
        return onCommand?.(id, argument); } }
  };
  const database = { managedConsoleSession: () => null, async releaseManagedConsoleFile(file) {
    calls.released.push(file.toString()); return { state: 'unbound' };
  }, onDidChangeProfileSessions: events.changed.event };
  const dbConnections = { list: () => rows, onDidChange: events.changed.event,
    onDidChangeSources: events.changed.event, ...providers };
  const defaultProject = blank ? createDefaultProject(root) : undefined;
  const api = registerDataGripFiles({ globalStorageUri: uri(root) }, vscode,
    { database, dbConnections, jdbc, defaultProject, projectAnalysis, isDataGripMode: () => true });
  return { root, project, vscode, api, database, dbConnections, calls, rows, handlers, defaultProject,
    choose(value) { pick = value; },
    async dispose() { api.dispose(); if (ownsStorage) await fs.rm(root, { recursive: true, force: true }); } };
}

test('Select Opened File reveals project files, scratches and SQL consoles through their Files parents', async t => {
  const h = await host();
  t.after(() => h.dispose());
  const select = h.handlers.get(commands.selectOpenedFile);
  const reveal = async (file, expected) => {
    h.vscode.window.activeTextEditor = { document: { uri: file } };
    await select();
    const last = h.calls.revealed.at(-1);
    assert.equal(last.item.resourceUri.fsPath, file.fsPath);
    assert.equal(last.item.parent.kind, expected);
    assert.deepEqual(last.options, { select: true, focus: true, expand: false });
  };
  const source = path.join(h.project, 'sql', 'lookup.sql');
  await fs.mkdir(path.dirname(source));
  await fs.writeFile(source, 'SELECT 1;');
  await reveal(uri(source), 'directory');
  await reveal(await h.api.newScratch(), 'scratches');
  await reveal(await h.api.newConsole({ kind: 'consoleSource', profileId }), 'consoleSource');
  const count = h.calls.revealed.length;
  h.vscode.window.activeTextEditor = { document: { uri: uri(path.join(h.root, 'outside.sql')) } };
  await select();
  assert.equal(h.calls.revealed.length, count);
  assert.deepEqual(h.calls.errors, []);
});

test('Files marks excluded SQL folders at their original location and offers a distinct restore context', async () => {
  const changes = new EventEmitter();
  let excluded;
  const projectAnalysis = { exclusionState: file => file === excluded ? 'folder' : null,
    isExcluded: file => file === excluded, onDidChangeExclusions: changes.event };
  const first = await host({ projectAnalysis });
  try {
    const target = path.join(first.project, 'history');
    await fs.mkdir(target);
    const [root] = await first.api.provider.getChildren();
    const before = (await first.api.provider.getChildren(root)).find(item => item.label === 'history');
    assert.equal(before.contextValue, 'rocketbrain.dbFiles.directory');
    excluded = target;
    changes.fire();
    const after = (await first.api.provider.getChildren(root)).find(item => item.label === 'history');
    assert.equal(after.contextValue, 'rocketbrain.dbFiles.excludedDirectory');
    assert.equal(after.description, 'Excluded from project analysis');
    assert.equal(after.iconPath.id, 'circle-slash');
  } finally { await first.dispose(); }
});

test('DataGrip Copy dialog copies a named file to a chosen directory and opens it only when selected', async () => {
  const replies = [
    { action: 'copy', values: { newName: 'analysis.sql', directory: '', openInEditor: false } },
    { action: 'copy', values: { newName: 'visible.sql', directory: '', openInEditor: true } },
  ];
  const ui = await host({ onCommand(id, request) {
    if (id !== 'rocketbrain.desktop.copyProjectFileDialog') return;
    assert.equal(request.name, 'source.sql');
    assert.ok(request.destinations.some(row => row.path === request.directory));
    replies[0].values.directory = request.directory;
    return replies.shift();
  } });
  try {
    await fs.writeFile(path.join(ui.project, 'source.sql'), 'SELECT 42;\n');
    const [root] = await ui.api.provider.getChildren();
    const [source] = await ui.api.provider.getChildren(root);
    const first = await ui.api.copyItem(source);
    assert.equal(path.basename(first.fsPath), 'analysis.sql');
    assert.equal(await fs.readFile(first.fsPath, 'utf8'), 'SELECT 42;\n');
    assert.equal(ui.calls.shown.length, 0);
    const second = await ui.api.copyItem(source);
    assert.equal(path.basename(second.fsPath), 'visible.sql');
    assert.equal(ui.calls.shown.at(-1), second.toString());
    assert.equal(await fs.readFile(path.join(ui.project, 'source.sql'), 'utf8'), 'SELECT 42;\n');
  } finally { await ui.dispose(); }
});

test('Files Open in Right Split opens the clicked file beside the active editor', async () => {
  const ui = await host();
  try {
    await fs.writeFile(path.join(ui.project, 'source.sql'), 'SELECT 42;\n');
    const [root] = await ui.api.provider.getChildren();
    const [source] = await ui.api.provider.getChildren(root);
    await ui.handlers.get(commands.openInRightSplit)(source);
    assert.equal(ui.calls.shown.at(-1), source.resourceUri.toString());
    assert.deepEqual(ui.calls.shownOptions.at(-1), { viewColumn: 2, preview: false });
    await ui.handlers.get(commands.openInRightSplit)(root);
    assert.match(ui.calls.errors.at(-1), /Choose a file in Files/);
  } finally { await ui.dispose(); }
});

test('DataGrip editor title Copy accepts the clicked URI even when another editor is active', async () => {
  const ui = await host({ onCommand(id, request) {
    if (id === 'rocketbrain.desktop.copyProjectFileDialog') return {
      action: 'copy', values: { newName: 'clicked-copy.sql', directory: request.directory,
        openInEditor: false },
    };
  } });
  try {
    const clicked = path.join(ui.project, 'clicked.sql');
    await fs.writeFile(clicked, 'SELECT clicked;');
    await fs.writeFile(path.join(ui.project, 'active.sql'), 'SELECT active;');
    ui.vscode.window.activeTextEditor = { document: { uri: uri(path.join(ui.project, 'active.sql')) } };
    const copied = await ui.handlers.get(commands.copyItem)(uri(clicked));
    assert.equal(await fs.readFile(copied.fsPath, 'utf8'), 'SELECT clicked;');
    assert.deepEqual(ui.calls.errors, []);
  } finally { await ui.dispose(); }
});

test('DataGrip Copy cancellation preserves files and collision can reopen with retained inputs', async () => {
  let call = 0;
  const ui = await host({ onCommand(id, request) {
    if (id !== 'rocketbrain.desktop.copyProjectFileDialog') return;
    call++;
    if (call === 1) return { action: 'cancel', values: {} };
    if (call === 2) return { action: 'copy', values: { newName: 'existing.sql', directory: request.directory,
      openInEditor: false } };
    assert.equal(request.name, 'existing.sql', 'the revised dialog keeps the attempted name');
    return { action: 'copy', values: { newName: 'fixed.sql', directory: request.directory, openInEditor: false } };
  }, onError: () => 'Reopen Copy' });
  try {
    await fs.writeFile(path.join(ui.project, 'source.sql'), 'SELECT 1;');
    await fs.writeFile(path.join(ui.project, 'existing.sql'), 'SELECT 2;');
    const [root] = await ui.api.provider.getChildren();
    const source = (await ui.api.provider.getChildren(root)).find(row => row.label === 'source.sql');
    assert.equal(await ui.api.copyItem(source), undefined);
    assert.deepEqual((await fs.readdir(ui.project)).sort(), ['existing.sql', 'source.sql']);
    const copied = await ui.api.copyItem(source);
    assert.equal(path.basename(copied.fsPath), 'fixed.sql');
    assert.equal(ui.calls.errors.length, 1);
    assert.equal(await fs.readFile(path.join(ui.project, 'existing.sql'), 'utf8'), 'SELECT 2;');
    assert.deepEqual((await fs.readdir(ui.project)).sort(), ['existing.sql', 'fixed.sql', 'source.sql']);
  } finally { await ui.dispose(); }
});

test('DataGrip Copy directory reveals the created tree node when Open in editor is checked', async () => {
  const ui = await host({ onCommand(id, request) {
    if (id === 'rocketbrain.desktop.copyProjectFileDialog') return {
      action: 'copy', values: { newName: 'reports-copy', directory: request.directory, openInEditor: true },
    };
  } });
  try {
    await fs.mkdir(path.join(ui.project, 'reports'));
    await fs.writeFile(path.join(ui.project, 'reports', 'query.sql'), 'SELECT 9;');
    const [root] = await ui.api.provider.getChildren();
    const [reports] = await ui.api.provider.getChildren(root);
    const copied = await ui.api.copyItem(reports);
    assert.equal(await fs.readFile(path.join(copied.fsPath, 'query.sql'), 'utf8'), 'SELECT 9;');
    assert.equal(ui.calls.revealed.length, 1, JSON.stringify({
      project: ui.project, projectReal: await fs.realpath(ui.project),
      copied: copied.fsPath, errors: ui.calls.errors,
    }));
    assert.equal(await fs.realpath(ui.calls.revealed[0].item.resourceUri.fsPath),
      await fs.realpath(copied.fsPath));
    assert.equal(ui.calls.revealed[0].options.select, true);
    assert.equal(ui.calls.shown.length, 0, 'Files reveal is not counted as an editor tab');
  } finally { await ui.dispose(); }
});

test('DataGrip Copy leaves a copied directory closed when Open in editor is unchecked', async () => {
  const ui = await host({ onCommand(id, request) {
    if (id === 'rocketbrain.desktop.copyProjectFileDialog') return {
      action: 'copy', values: { newName: 'reports-closed', directory: request.directory,
        openInEditor: false },
    };
  } });
  try {
    await fs.mkdir(path.join(ui.project, 'reports'));
    await fs.writeFile(path.join(ui.project, 'reports', 'query.sql'), 'SELECT 11;');
    const [root] = await ui.api.provider.getChildren();
    const [reports] = await ui.api.provider.getChildren(root);
    const copied = await ui.api.copyItem(reports);
    assert.equal(await fs.readFile(path.join(copied.fsPath, 'query.sql'), 'utf8'), 'SELECT 11;');
    assert.equal(ui.calls.revealed.length, 0);
    assert.equal(ui.calls.shown.length, 0);
  } finally { await ui.dispose(); }
});

test('DataGrip Copy does not claim an external directory was opened in the project', async () => {
  let external;
  const ui = await host({ onCommand(id) {
    if (id === 'rocketbrain.desktop.copyProjectFileDialog') return {
      action: 'copy', values: { newName: 'reports-external', directory: external,
        openInEditor: true },
    };
  } });
  try {
    external = path.join(ui.root, 'external');
    await fs.mkdir(external);
    await fs.mkdir(path.join(ui.project, 'reports'));
    await fs.writeFile(path.join(ui.project, 'reports', 'query.sql'), 'SELECT 12;');
    const [root] = await ui.api.provider.getChildren();
    const [reports] = await ui.api.provider.getChildren(root);
    const copied = await ui.api.copyItem(reports);
    assert.equal(await fs.realpath(copied.fsPath),
      await fs.realpath(path.join(external, 'reports-external')));
    assert.equal(await fs.readFile(path.join(copied.fsPath, 'query.sql'), 'utf8'), 'SELECT 12;');
    assert.equal(ui.calls.revealed.length, 0, 'external target is absent from Files');
    assert.equal(ui.calls.shown.length, 0, 'no directory editor is implemented');
  } finally { await ui.dispose(); }
});

test('DataGrip Copy reveals a copied directory under a default project attached root', async () => {
  const ui = await host({ blank: true, onCommand(id, request) {
    if (id === 'rocketbrain.desktop.copyProjectFileDialog') return {
      action: 'copy', values: { newName: 'reports-copy', directory: request.directory,
        openInEditor: true },
    };
  } });
  const attached = ui.root + '-copy-attached';
  try {
    await fs.mkdir(attached);
    await fs.mkdir(path.join(attached, 'reports'));
    await fs.writeFile(path.join(attached, 'reports', 'query.sql'), 'SELECT 13;');
    await ui.defaultProject.attach(attached);
    const [defaultRoot] = await ui.api.provider.getChildren();
    const [attachedRoot] = await ui.api.provider.getChildren(defaultRoot);
    const [reports] = await ui.api.provider.getChildren(attachedRoot);
    const copied = await ui.api.copyItem(reports);
    assert.equal(await fs.readFile(path.join(copied.fsPath, 'query.sql'), 'utf8'), 'SELECT 13;');
    assert.equal(ui.calls.revealed[0].item.resourceUri.fsPath, copied.fsPath);
    assert.equal(ui.calls.shown.length, 0);
  } finally {
    await ui.dispose();
    assert.ok(path.basename(attached).startsWith('rb-dbfiles-'));
    assert.equal(path.dirname(path.resolve(attached)), path.dirname(path.resolve(ui.root)));
    await fs.rm(attached, { recursive: true, force: true });
  }
});

test('DataGrip Copy keeps a successful copy when the copied editor cannot open', async () => {
  let dialogs = 0;
  const ui = await host({ onCommand(id, request) {
    if (id !== 'rocketbrain.desktop.copyProjectFileDialog') return;
    dialogs++;
    return { action: 'copy', values: { newName: 'copy.sql', directory: request.directory,
      openInEditor: true } };
  } });
  try {
    await fs.writeFile(path.join(ui.project, 'source.sql'), 'SELECT 3;');
    const [root] = await ui.api.provider.getChildren();
    const [source] = await ui.api.provider.getChildren(root);
    ui.vscode.workspace.openTextDocument = async () => { throw Error('Editor unavailable'); };
    const copied = await ui.api.copyItem(source);
    assert.equal(await fs.readFile(copied.fsPath, 'utf8'), 'SELECT 3;');
    assert.equal(dialogs, 1, 'an editor failure does not repeat the copy operation');
    assert.match(ui.calls.errors[0], /Copied the item, but could not open it/);
  } finally { await ui.dispose(); }
});

test('blank DataGrip Files shows a durable default project with attached directories and scratches', async () => {
  const first = await host({ blank: true });
  const outside = first.root + '-attached';
  try {
    await fs.mkdir(outside);
    await fs.writeFile(path.join(outside, 'query.sql'), 'SELECT 7;\n');
    assert.equal((await first.defaultProject.attach(outside)).state, 'attached-default');
    await first.api.newScratch();
    const [defaultNode] = await first.api.provider.getChildren();
    assert.equal(defaultNode.label, 'default');
    const [attached, special] = await first.api.provider.getChildren(defaultNode);
    assert.equal(attached.contextValue, 'rocketbrain.dbFiles.defaultAttachedRoot');
    assert.equal(special.label, 'Scratches and Consoles');
    assert.equal((await first.api.provider.getChildren(attached))[0].label, 'query.sql');
    first.vscode.workspace.workspaceFolders = [{ uri: uri(first.project), name: 'project' }];
    const roots = await first.api.provider.getChildren();
    assert.deepEqual(roots.map(item => item.label), ['project', 'Scratches and Consoles']);
    assert.equal(roots[0].description, first.project);
    first.vscode.workspace.workspaceFolders = [];
    assert.deepEqual((await first.api.provider.getChildren()).map(item => item.label), ['default']);
    const restarted = await host({ storage: first.root, blank: true });
    try {
      const [restored] = await restarted.api.provider.getChildren();
      const [savedAttached, savedSpecial] = await restarted.api.provider.getChildren(restored);
      assert.equal(savedAttached.resourceUri.fsPath, await fs.realpath(outside));
      const [scratches] = await restarted.api.provider.getChildren(savedSpecial);
      assert.equal((await restarted.api.provider.getChildren(scratches)).length, 1);
    } finally { await restarted.dispose(); }
  } finally {
    await first.dispose();
    assert.ok(path.basename(outside).startsWith('rb-dbfiles-'));
    await fs.rm(outside, { recursive: true, force: true });
  }
});

test('Files keeps real per-source console files after restart and opens them with their source', async () => {
  const first = await host();
  try {
    const roots = await first.api.provider.getChildren();
    assert.deepEqual(roots.map(row => row.label), ['project', 'Scratches and Consoles']);
    const [, consoles] = await first.api.provider.getChildren(roots[1]);
    const sources = await first.api.provider.getChildren(consoles);
    assert.deepEqual(sources.map(row => row.label), ['Local', 'Second']);
    const created = await first.api.newConsole(sources[0]);
    assert.equal(path.basename(created.fsPath), 'console.sql');
    assert.equal((await fs.stat(created.fsPath)).isFile(), true);
    assert.equal(first.calls.executed.at(-1).id, 'rocketbrain.connections.openDedicatedConsole');
    assert.equal(first.calls.executed.at(-1).argument.profileId, profileId);
    assert.equal(first.calls.executed.at(-1).argument.fileUri, created.toString());
    const restarted = await host({ storage: first.root });
    try {
      const special = (await restarted.api.provider.getChildren())[1];
      const [, folder] = await restarted.api.provider.getChildren(special);
      const [source] = await restarted.api.provider.getChildren(folder);
      const [file] = await restarted.api.provider.getChildren(source);
      assert.equal(file.label, 'console.sql');
      assert.equal(file.description, 'Offline file');
      await restarted.api.openConsole(file);
      assert.equal(restarted.calls.executed.at(-1).argument.fileUri, created.toString());
    } finally { await restarted.dispose(); }
  } finally { await first.dispose(); }
});

test('Project Appearance shows shared scratches and consoles alongside Java scratch files', async () => {
  let h;
  h = await host({ onCommand: async (id, argument) => {
    if (id === 'vscode.open') {
      const document = await h.vscode.workspace.openTextDocument(argument);
      await h.vscode.window.showTextDocument(document);
    }
  } });
  const projectTree = new ProjectTree(h.vscode);
  try {
    const javaScratch = path.join(h.root, 'java-scratch', 'JavaProbe.jsh');
    await fs.mkdir(path.dirname(javaScratch));
    await fs.writeFile(javaScratch, '1 + 1;\n');
    let refreshes = 0;
    const subscription = projectTree.onDidChangeTreeData(() => { refreshes++; });
    projectTree.setSpecialFilesProvider(h.api.projectProvider);
    projectTree.setJavaScratchSource({ listScratchFiles: async () => {
      try { await fs.stat(javaScratch); return [uri(javaScratch)]; }
      catch (error) { if (error.code === 'ENOENT') return []; throw error; }
    } });
    const roots = await projectTree.getChildren();
    assert.deepEqual(roots.map(row => row.label), ['project', 'Scratches and Consoles']);
    const [scratchFolder, consoleFolder] = await projectTree.getChildren(roots[1]);
    assert.deepEqual([scratchFolder.label, consoleFolder.label], ['Scratch Files', 'Database Consoles']);
    assert.equal(projectTree.getParent(scratchFolder), roots[1]);
    const sqlScratch = await h.api.newScratch();
    const scratchFiles = await projectTree.getChildren(scratchFolder);
    assert.deepEqual(scratchFiles.map(row => row.resourceUri.fsPath).sort(),
      [javaScratch, sqlScratch.fsPath].sort());
    assert.ok(scratchFiles.every(row => row.command.command === 'rocketbrain.project.activateSpecial' &&
      projectTree.getParent(row) === scratchFolder));
    assert.ok(scratchFiles.every(row => row.command.arguments[0] === row));
    const sources = await projectTree.getChildren(consoleFolder);
    assert.deepEqual(sources.map(row => row.label), ['Local', 'Second']);
    assert.equal(projectTree.getParent(sources[0]), consoleFolder);
    const consoleUri = await h.api.newConsole(sources[0]);
    const [consoleFile] = await projectTree.getChildren(sources[0]);
    assert.equal(consoleFile.resourceUri.fsPath, consoleUri.fsPath);
    assert.equal(consoleFile.command.arguments[0], consoleFile);
    await h.api.openConsole(consoleFile.command.arguments[0]);
    assert.equal(h.calls.executed.at(-1).id, 'rocketbrain.connections.openDedicatedConsole');
    assert.equal(h.calls.executed.at(-1).argument.fileUri, consoleUri.toString());
    projectTree.setOption('scratchesAndConsoles', false);
    assert.deepEqual((await projectTree.getChildren()).map(row => row.label), ['project']);
    assert.deepEqual(await projectTree.getChildren(roots[1]), [], 'the old root cannot repopulate after hiding');
    assert.deepEqual(await projectTree.getChildren(scratchFolder), [], 'old scratch children stay hidden');
    projectTree.setViewMode('packages');
    projectTree.setOption('scratchesAndConsoles', true);
    assert.ok(!(await projectTree.getChildren()).some(row => row.label === 'Scratches and Consoles'));
    assert.deepEqual(await projectTree.getChildren(consoleFolder), [], 'old console children stay hidden in Packages');
    await h.api.deleteConsole(consoleFile);
    await fs.rm(sqlScratch.fsPath);
    await fs.rm(javaScratch);
    const beforeRefresh = refreshes;
    h.api.refresh();
    projectTree.setViewMode('project');
    assert.ok(refreshes > beforeRefresh);
    assert.deepEqual(await projectTree.getChildren(scratchFolder), []);
    assert.deepEqual(await projectTree.getChildren(sources[0]), []);
    subscription.dispose();
  } finally { projectTree.dispose(); await h.dispose(); }
});

test('Project consoles show only data sources in the current project, even with shared app storage', async () => {
  const first = await host();
  try {
    const created = await first.api.newConsole({ kind: 'consoleSource', profileId });
    const second = await host({ storage: first.root, profiles: [
      { id: '3d62a560-6fb9-4e6b-8385-a77d385f2531', revision: 1,
        profile: { name: 'Other project', database: 'separate' } }
    ] });
    try {
      const special = (await second.api.projectProvider.getChildren()).at(-1);
      const consoles = (await second.api.projectProvider.getChildren(special))[1];
      assert.deepEqual((await second.api.projectProvider.getChildren(consoles)).map(row => row.label),
        ['Other project']);
      assert.ok((await second.api.provider.getChildren(consoles)).some(row =>
        row.label.startsWith('Unassigned data source')), 'DataGrip recovery view keeps removed sources');
      assert.equal((await fs.stat(created.fsPath)).isFile(), true, 'filtering never deletes saved files');
    } finally { await second.dispose(); }
  } finally { await first.dispose(); }
});

test('Project right split request reaches the managed console session path', async () => {
  const h = await host();
  try {
    const source = (await h.api.projectProvider.getChildren((await h.api.projectProvider.getChildren(
      (await h.api.projectProvider.getChildren()).at(-1)))[1]))[0];
    const file = await h.api.newConsole(source);
    const item = { kind: 'console', resourceUri: file, profileId };
    await h.api.openConsole(item, { right: true });
    assert.equal(h.calls.shownOptions.at(-1).viewColumn, 2);
    assert.equal(h.calls.executed.at(-1).id, 'rocketbrain.connections.openDedicatedConsole');
    assert.equal(h.calls.executed.at(-1).argument.right, true);
    h.database.managedConsoleSession = () => ({ sessionId: 'profile-console-1', profileId });
    await h.api.openConsole(item, { right: true });
    assert.equal(h.calls.executed.at(-1).id, 'rocketbrain.connections.revealSession');
    assert.equal(h.calls.executed.at(-1).argument.right, true);
  } finally { await h.dispose(); }
});

test('managed console opens once in the requested group and keeps the file editable after connection error', async () => {
  const opened = await host({ onCommand: id => id === 'rocketbrain.connections.openDedicatedConsole' ?
    { sessionId: 'profile-console-1' } : undefined });
  try {
    const file = uri(await opened.api.managed.createConsole(profileId));
    await opened.api.openConsole({ kind: 'console', resourceUri: file, profileId },
      { right: true, preview: true });
    assert.equal(opened.calls.shown.length, 0, 'the database session owns the one editor opening');
    assert.equal(opened.calls.executed.at(-1).argument.right, true);
    assert.equal(opened.calls.executed.at(-1).argument.preview, true);
  } finally { await opened.dispose(); }
  const failed = await host({ onCommand: id => {
    if (id === 'rocketbrain.connections.openDedicatedConsole') throw Error('connection unavailable');
  } });
  try {
    const file = uri(await failed.api.managed.createConsole(profileId));
    await assert.rejects(failed.api.openConsole({ kind: 'console', resourceUri: file, profileId },
      { right: true }), /connection unavailable/);
    assert.deepEqual(failed.calls.shown, [file.toString()]);
    assert.equal(failed.calls.shownOptions[0].viewColumn, 2);
  } finally { await failed.dispose(); }
});

test('Rename, duplicate, move and delete act on stored SQL files and release sessions before relocation', async () => {
  const ui = await host();
  try {
    const source = (await ui.api.provider.getChildren((await ui.api.provider.getChildren(
      (await ui.api.provider.getChildren()).at(-1)))[1]))[0];
    const original = await ui.api.newConsole(source);
    await fs.writeFile(original.fsPath, 'SELECT 42;\n');
    const [originalNode] = await ui.api.provider.getChildren(source);
    ui.vscode.window.showInputBox = async () => 'report.sql';
    const renamed = await ui.api.renameConsole(originalNode);
    assert.equal(await fs.readFile(renamed.fsPath, 'utf8'), 'SELECT 42;\n');
    await assert.rejects(fs.stat(original.fsPath), { code: 'ENOENT' });
    assert.deepEqual(ui.calls.released, [original.toString()]);
    const [renamedNode] = await ui.api.provider.getChildren(source);
    const copy = await ui.api.duplicateConsole(renamedNode);
    assert.equal(await fs.readFile(copy.fsPath, 'utf8'), 'SELECT 42;\n');
    assert.ok(copy.fsPath.endsWith('report_copy.sql'));
    ui.vscode.window.showInputBox = async () => 'Reports';
    const directory = await ui.api.newDirectory(source);
    assert.equal((await fs.stat(directory.fsPath)).isDirectory(), true);
    const [copyNode] = (await ui.api.provider.getChildren(source)).filter(row => row.label === 'report_copy.sql');
    ui.vscode.window.showQuickPick = async items => items.find(row => row.label === 'Reports');
    const moved = await ui.api.moveConsole(copyNode);
    assert.equal(path.dirname(moved.fsPath), directory.fsPath);
    assert.equal(await fs.readFile(moved.fsPath, 'utf8'), 'SELECT 42;\n');
    const [directoryNode] = (await ui.api.provider.getChildren(source)).filter(row => row.kind === 'consoleDirectory');
    const [movedNode] = await ui.api.provider.getChildren(directoryNode);
    assert.deepEqual(await ui.api.deleteConsole(movedNode), { state: 'deleted', uri: moved.toString() });
    await assert.rejects(fs.stat(moved.fsPath), { code: 'ENOENT' });
    assert.equal(await fs.readFile(renamed.fsPath, 'utf8'), 'SELECT 42;\n');
  } finally { await ui.dispose(); }
});

test('A removed profile retains its console file offline and stale selections cannot create files', async () => {
  const ui = await host();
  try {
    const created = await ui.api.newConsole();
    ui.rows.splice(0, ui.rows.length);
    const special = (await ui.api.provider.getChildren()).at(-1);
    const [, consoles] = await ui.api.provider.getChildren(special);
    const [orphan] = await ui.api.provider.getChildren(consoles);
    assert.equal(orphan.contextValue, 'rocketbrain.dbFiles.consoleSourceOrphan');
    const [file] = await ui.api.provider.getChildren(orphan);
    assert.equal((await ui.api.openConsole(file)).state, 'offline-source-removed');
    assert.equal((await fs.stat(created.fsPath)).isFile(), true);
    const before = await fs.readdir(path.dirname(created.fsPath));
    await assert.rejects(ui.api.newConsole(orphan), /data source was removed/);
    assert.deepEqual(await fs.readdir(path.dirname(created.fsPath)), before);
  } finally { await ui.dispose(); }
});

test('F4 default console route reopens one persistent file while New creates another', async () => {
  const ui = await host();
  try {
    await assert.rejects(ui.api.openDefaultConsole({ profileId, profileRevision: 0 }),
      /data source changed/);
    assert.equal(ui.calls.executed.filter(call =>
      call.id === 'rocketbrain.connections.openDedicatedConsole').length, 0);
    await ui.api.openDefaultConsole({ profileId, profileRevision: 1 });
    const directory = ui.api.managed.profileDirectory(profileId);
    assert.deepEqual(await fs.readdir(directory), ['console.sql']);
    await ui.api.openDefaultConsole({ profileId });
    assert.deepEqual(await fs.readdir(directory), ['console.sql']);
    await ui.api.newConsole({ profileId });
    assert.deepEqual((await fs.readdir(directory)).sort(), ['console.sql', 'console_1.sql']);
    ui.choose('console.sql');
    await ui.api.pickSourceConsole({ profileId });
    assert.equal(ui.calls.executed.at(-1).argument.fileUri, uri(path.join(directory, 'console.sql')).toString());
  } finally { await ui.dispose(); }
});

test('A pending transaction prevents console rename before editor or file changes', async () => {
  const ui = await host();
  try {
    const created = await ui.api.newConsole({ profileId });
    const special = (await ui.api.provider.getChildren()).at(-1);
    const [, consoles] = await ui.api.provider.getChildren(special);
    const [source] = await ui.api.provider.getChildren(consoles);
    const [file] = await ui.api.provider.getChildren(source);
    ui.database.managedConsoleSession = () => ({ profileId, sessionId: 'owned-session', inTransaction: true });
    ui.vscode.window.showInputBox = async () => 'renamed.sql';
    await assert.rejects(ui.api.renameConsole(file), /Commit or roll back/);
    assert.equal((await fs.stat(created.fsPath)).isFile(), true);
    assert.equal(ui.calls.released.length, 0);
    assert.equal(ui.vscode.window.tabGroups.all.length, 1);
  } finally { await ui.dispose(); }
});

test('Files commands register and dispose without changing the stored files', async () => {
  const ui = await host();
  try {
    assert.deepEqual([...ui.handlers.keys()].sort(), Object.values(commands).sort());
    ui.api.dispose();
    assert.equal(ui.handlers.size, 0);
  } finally { await ui.dispose(); }
});

test('Files and Project expose five provider default consoles and route the selected source', async () => {
  const ids = Array.from({ length: 5 }, () => require('node:crypto').randomUUID());
  const revision = 'saved-1';
  const postgres = [{ id: ids[0], revision, profile: { name: 'PostgreSQL reports' } }];
  const custom = [{ id: ids[1], revision, profile: { name: 'Custom JDBC reports', driverId: 'driver' } }];
  const sqlserver = [{ id: ids[2], revision, profile: { name: 'SQL Server reports' } }];
  const oracle = [{ id: ids[3], revision, profile: { name: 'Oracle reports' } }];
  const clickhouse = [{ id: ids[4], revision, profile: { name: 'ClickHouse reports' } }];
  const opened = { jdbc: null, custom: null, sqlserver: null, oracle: null, clickhouse: null };
  const routed = [];
  const jdbc = { dialogAdapter: { list: () => postgres },
    dialogSourceAdapter: { list: () => custom, active: () => opened.custom },
    active: () => opened.jdbc };
  const adapters = {
    sqlServerDialogAdapter: { list: () => sqlserver, session: () => opened.sqlserver },
    oracleDialogAdapter: { list: () => oracle, active: () => opened.oracle },
    clickhouseDialogAdapter: { list: () => clickhouse, session: () => opened.clickhouse }
  };
  const h = await host({ jdbc, providers: adapters, onCommand(id, target) {
    routed.push({ id, target });
    if (id === 'rocketbrain.jdbc.openProfile') opened.jdbc = { id: target.profileId };
    if (id === 'rocketbrain.jdbc.openSource') {
      opened.jdbc = { id: 'driver' }; opened.custom = { id: target.sourceId, revision };
    }
    if (id === 'rocketbrain.sqlServer.openSaved')
      opened.sqlserver = { profileId: target.profileId, revision };
    if (id === 'rocketbrain.oracle.openSaved') opened.oracle = { id: target.profileId, revision };
    if (id === 'rocketbrain.clickhouse.openSaved')
      opened.clickhouse = { profileId: target.profileId, revision };
    return id.endsWith('.openDefaultQuery') ? 'bound-provider-file' : { connected: true };
  } });
  try {
    const context = { globalStorageUri: uri(h.root) };
    for (const [provider, id] of [
      ['jdbc', ids[0]], ['jdbc', ids[1]], ['sqlserver', ids[2]],
      ['oracle', ids[3]], ['clickhouse', ids[4]]
    ]) await ensureDefaultConsole(context, h.vscode,
      { provider, profileId: id, content: 'SELECT 1;\n' });
    const special = (await h.api.provider.getChildren()).at(-1);
    const consoles = (await h.api.provider.getChildren(special))[1];
    const all = await h.api.provider.getChildren(consoles);
    const providerSources = all.filter(item => item.kind === 'providerConsoleSource');
    assert.deepEqual(providerSources.map(item => item.label), [
      'PostgreSQL reports', 'Custom JDBC reports', 'SQL Server reports',
      'Oracle reports', 'ClickHouse reports']);
    const menu = manifest.contributes.menus['view/item/context'];
    for (const command of [commands.openConsole, commands.renameConsole, commands.deleteConsole]) {
      assert.ok(menu.some(row => row.command === command &&
        row.when.includes('viewItem == rocketbrain.dbFiles.providerConsole')));
    }
    assert.ok(menu.some(row => row.command === 'rocketbrain.project.openSpecial' &&
      row.when.includes('viewItem == rocketbrain.dbFiles.providerConsole')));
    assert.ok(manifest.contributes.keybindings.some(row => row.key === 'shift+f6' &&
      row.when.includes('rocketbrain.dbFiles.providerConsoleSelected')));
    assert.ok(manifest.contributes.keybindings.some(row => row.key === 'delete' &&
      row.when.includes('rocketbrain.dbFiles.providerConsoleSelected')));
    const project = await h.api.projectProvider.getChildren(consoles);
    assert.equal(project.filter(item => item.kind === 'providerConsoleSource').length, 5);
    for (const source of providerSources) {
      const [file] = await h.api.provider.getChildren(source);
      assert.equal(file.label, 'console.sql');
      assert.equal(file.contextValue, 'rocketbrain.dbFiles.providerConsole');
      assert.equal((await h.api.projectProvider.getChildren(source))[0].id, file.id);
      assert.equal(await h.api.openConsole(file), 'bound-provider-file');
      const query = routed.at(-1);
      assert.equal(query.target.fileUri.toString(), file.resourceUri.toString());
      assert.equal(query.target.revision, revision);
      assert.equal(query.target.sourceId || query.target.profileId, source.profileId);
    }
    assert.equal(routed.filter(item => item.id.endsWith('.openDefaultQuery')).length, 5);
    const [first] = await h.api.provider.getChildren(providerSources[0]);
    await assert.rejects(h.api.openConsole({ ...first, profileId: ids[2] }), /another data source/);
    postgres.length = 0;
    const retained = await h.api.provider.getChildren(consoles);
    const orphan = retained.find(item => item.provider === 'jdbc' && item.profileId === ids[0]);
    assert.equal(orphan.kind, 'providerConsoleSourceOrphan');
    assert.equal((await h.api.projectProvider.getChildren(consoles))
      .some(item => item.provider === 'jdbc' && item.profileId === ids[0]), false);
    const [offline] = await h.api.provider.getChildren(orphan);
    assert.equal((await h.api.openConsole(offline)).state, 'offline-source-removed');
  } finally { await h.dispose(); }
});

test('provider console rename and delete release bindings and reject stale source revisions', async () => {
  const id = require('node:crypto').randomUUID();
  const saved = [{ id, revision: 1, profile: { name: 'SQL Server files' } }];
  const released = [], routed = [];
  const h = await host({ inputValue: 'renamed.sql', providers: {
    sqlServerDialogAdapter: { list: () => saved,
      session: () => ({ profileId: id, revision: saved[0]?.revision }) },
    releaseProviderConsoleBinding(value) { released.push(value.toString()); }
  }, onCommand(command, target) {
    routed.push({ command, target });
    return command === 'rocketbrain.sqlServer.openDefaultQuery' ? 'rebound' : undefined;
  } });
  try {
    await ensureDefaultConsole({ globalStorageUri: uri(h.root) }, h.vscode,
      { provider: 'sqlserver', profileId: id, content: 'SELECT 1;\n' });
    const special = (await h.api.provider.getChildren()).at(-1);
    const consoles = (await h.api.provider.getChildren(special))[1];
    const source = (await h.api.provider.getChildren(consoles))
      .find(item => item.provider === 'sqlserver');
    const [file] = await h.api.provider.getChildren(source);
    const document = await h.vscode.workspace.openTextDocument(file.resourceUri);
    await h.vscode.window.showTextDocument(document);
    saved[0].revision = 2;
    await assert.rejects(h.api.renameConsole(file), /data source changed/);
    assert.equal((await fs.stat(file.resourceUri.fsPath)).isFile(), true);
    saved[0].revision = 1;
    const renamed = await h.api.renameConsole(file);
    assert.equal(path.basename(renamed.fsPath), 'renamed.sql');
    assert.equal(released.length, 1);
    assert.equal(released[0], file.resourceUri.toString());
    assert.equal(routed.at(-1).command, 'rocketbrain.sqlServer.openDefaultQuery');
    assert.equal(routed.at(-1).target.fileUri.toString(), renamed.toString());
    await assert.rejects(fs.stat(file.resourceUri.fsPath), { code: 'ENOENT' });
    const [renamedNode] = await h.api.provider.getChildren(source);
    assert.equal(renamedNode.label, 'renamed.sql');
    assert.deepEqual(await h.api.deleteConsole(renamedNode),
      { state: 'deleted', uri: renamed.toString() });
    assert.equal(released.length, 2);
    await assert.rejects(fs.stat(renamed.fsPath), { code: 'ENOENT' });
    assert.deepEqual(await h.api.provider.getChildren(source), []);
    assert.equal(h.calls.released.length, 0, 'provider files must not release MySQL sessions');
  } finally { await h.dispose(); }
});

test('F5 in Files copies the selected Files item even when an editor shows another file', async () => {
  const ui = await host({ onCommand(id, request) {
    if (id === 'rocketbrain.desktop.copyProjectFileDialog') return {
      action: 'copy', values: { newName: request.name.replace('.sql', '-copy.sql'), directory: request.directory, openInEditor: false },
    };
  } });
  try {
    await fs.writeFile(path.join(ui.project, 'tree.sql'), 'SELECT tree;');
    await fs.writeFile(path.join(ui.project, 'active.sql'), 'SELECT active;');
    ui.vscode.window.activeTextEditor = { document: { uri: uri(path.join(ui.project, 'active.sql')) } };
    ui.vscode.view.activeItem = { kind: 'file', resourceUri: uri(path.join(ui.project, 'tree.sql')) };
    const copied = await ui.handlers.get(commands.copyItem)({ source: 'files' });
    assert.equal(await fs.readFile(copied.fsPath, 'utf8'), 'SELECT tree;');
    // Ctrl+Shift+S and F5 in the editor copy the file shown there.
    const fromEditor = await ui.handlers.get(commands.copyItem)();
    assert.equal(await fs.readFile(fromEditor.fsPath, 'utf8'), 'SELECT active;');
    assert.deepEqual(ui.calls.errors, []);
  } finally { await ui.dispose(); }
});
