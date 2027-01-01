'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises'), { realpathSync } = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { commands, viewId, registerDataGripFiles } = require('../src/db/datagrip-files-vscode');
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
  providers = {}, inputValue, fileTypeOverride } = {}) {
  const root = storage || await fs.mkdtemp(path.join(realpathSync.native(os.tmpdir()), 'rb-dbfiles-'));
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
      async showInformationMessage(message) { calls.told = message; },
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
    { database, dbConnections, defaultProject, projectAnalysis, isDataGripMode: () => true, fileTypeOverride });
  return { root, project, vscode, api, database, dbConnections, calls, rows, handlers, defaultProject, selection: events.activeItem,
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
  // A closed Files tool window opens for it, as DataGrip's Scroll from Editor opens it.
  h.vscode.view.visible = false;
  const before = h.calls.executed.length;
  await reveal(await h.api.newConsole({ kind: 'consoleSource', profileId }), 'consoleSource');
  // It opens before the folders are read down to the file.
  assert.ok(h.calls.executed.slice(before).some(call => call.id === 'rocketbrain.dbFiles.focus'));
  h.vscode.view.visible = true;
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
    assert.equal(request.isDirectory, false);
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
    assert.deepEqual(ui.calls.executed.filter(({ id }) => id === 'rocketbrain.localHistory.created').map(({ argument }) => argument.map(({ fsPath }) => path.basename(fsPath))), [['analysis.sql'], ['visible.sql']]);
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
    assert.equal(h.calls.executed.at(-1).argument.shown, true);
    h.database.managedConsoleSession = () => ({ sessionId: 'profile-console-1', profileId });
    await h.api.openConsole(item, { right: true });
    assert.equal(h.calls.executed.at(-1).id, 'rocketbrain.connections.revealSession');
    assert.equal(h.calls.executed.at(-1).argument.right, true);
  } finally { await h.dispose(); }
});

test('managed console opens once in the requested group, then connects, and keeps the file editable after connection error', async () => {
  const opened = await host({ onCommand: id => id === 'rocketbrain.connections.openDedicatedConsole' ?
    { sessionId: 'profile-console-1' } : undefined });
  try {
    const file = uri(await opened.api.managed.createConsole(profileId));
    await opened.api.openConsole({ kind: 'console', resourceUri: file, profileId },
      { right: true, preview: true });
    assert.deepEqual(opened.calls.shown, [file.toString()]);
    assert.deepEqual(opened.calls.shownOptions, [{ preview: true, viewColumn: 2 }]);
    assert.equal(opened.calls.executed.at(-1).argument.shown, true, 'the connection joins the editor that is open');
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

test('Duplicate of the editor menu of a console copies the console in front (docs/desktop-04290-editor-menu-by-sql-editor.md)', async () => {
  const ui = await host();
  try {
    const source = (await ui.api.provider.getChildren((await ui.api.provider.getChildren(
      (await ui.api.provider.getChildren()).at(-1)))[1]))[0];
    const original = await ui.api.newConsole(source);
    await fs.writeFile(original.fsPath, 'SELECT 7;\n');
    ui.vscode.window.activeTextEditor = { document: { uri: original, languageId: 'sql', isClosed: false, isDirty: false } };
    const copy = await ui.handlers.get('rocketbrain.db.files.duplicateConsole')(original);
    assert.ok(copy.fsPath.endsWith(path.basename(original.fsPath, '.sql') + '_copy.sql'), copy.fsPath);
    assert.equal(await fs.readFile(copy.fsPath, 'utf8'), 'SELECT 7;\n');
    assert.deepEqual(ui.calls.errors, []);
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

// The saved data sources of the other engines, as live-consoles.js lists them.
const liveSources = rows => ({ rows: () => rows, ofNode: node => rows.find(row => row.id === node?.profileId) });
const liveRow = (name, label) => ({ id: require('node:crypto').randomUUID(), revision: 'saved-1', name, label });

test('every data source keeps its consoles in the one Consoles folder, whatever its engine', async () => {
  const rows = [liveRow('Reports', 'PostgreSQL'), liveRow('Ledger', 'Oracle'), liveRow('Notes', 'SQLite')];
  const h = await host({ inputValue: 'renamed.sql', providers: { liveConsoles: liveSources(rows) },
    onCommand: (id, target) => id === 'rocketbrain.connections.openDedicatedConsole' ? { opened: target } : undefined });
  try {
    const consoles = (await h.api.provider.getChildren((await h.api.provider.getChildren()).at(-1)))[1];
    const sources = await h.api.provider.getChildren(consoles);
    assert.deepEqual(sources.map(item => [item.label, item.kind]), ['Local', 'Second', 'Reports', 'Ledger', 'Notes'].map(name => [name, 'consoleSource']));
    assert.deepEqual((await h.api.projectProvider.getChildren(consoles)).map(item => item.label), sources.map(item => item.label));
    const source = sources[2], first = await h.api.newConsole(source), second = await h.api.newConsole(source);
    assert.deepEqual([first, second].map(file => path.basename(file.fsPath)), ['console.sql', 'console_1.sql']);
    const files = await h.api.provider.getChildren(source);
    assert.deepEqual(files.map(item => item.contextValue), ['rocketbrain.dbFiles.console', 'rocketbrain.dbFiles.console']);
    // The file is shown first. Then it connects, if nothing has to be asked.
    assert.equal(h.calls.shown.at(-1), second.toString());
    assert.deepEqual(h.calls.executed.at(-1), { id: 'rocketbrain.connections.openDedicatedConsole',
      argument: { profileId: rows[0].id, fileUri: second.toString(), shown: true, quiet: true } });
    const renamed = await h.api.renameConsole(files[0]);
    assert.deepEqual(await h.api.deleteConsole({ ...files[0], resourceUri: renamed }), { state: 'deleted', uri: renamed.toString() });
    // The files of a data source that is gone stay, and open without a connection.
    rows.shift();
    const orphan = (await h.api.provider.getChildren(consoles)).find(item => item.profileId === source.profileId);
    assert.equal(orphan.kind, 'consoleSourceOrphan');
    assert.equal((await h.api.projectProvider.getChildren(consoles)).some(item => item.profileId === source.profileId), false);
    h.calls.executed.length = 0;
    await h.api.openConsole((await h.api.provider.getChildren(orphan))[0]);
    assert.equal(h.calls.executed.some(call => call.id === 'rocketbrain.connections.openDedicatedConsole'), false);
    assert.deepEqual(h.calls.errors, []);
  } finally { await h.dispose(); }
});

test('New Query Console belongs to the data source in focus and asks only when there is none', async () => {
  const row = liveRow('Reports', 'PostgreSQL'), h = await host({ providers: { liveConsoles: liveSources([row]) }, choose: 'Second' });
  const create = async () => path.basename(path.dirname((await h.api.newConsole()).fsPath));
  try {
    let node, file;
    h.database.selectedDatabaseExplorerItem = () => node;
    h.database.describeEditorFile = () => file;
    assert.equal(await create(), secondId, 'nothing is in focus, so it asks');
    file = { profileId: row.id };
    assert.equal(await create(), row.id, 'the source of the editor in front');
    node = { kind: 'table', parent: { kind: 'schema', parent: { kind: 'profile', profileId } } };
    assert.equal(await create(), profileId, 'the source selected in Database Explorer');
    // The keys and rows of the editor take the source of the editor, whatever is selected in Database Explorer.
    const fromEditor = path.basename(path.dirname((await h.handlers.get(commands.newConsole)('editor')).fsPath)); assert.equal(fromEditor, row.id);
    node = { kind: 'jdbc-profile', profileId: row.id }; file = undefined;
    assert.equal(path.basename(path.dirname((await h.handlers.get(commands.newConsole)('editor')).fsPath)), row.id, 'without a source of its own the one in Database Explorer');
    assert.equal(await create(), row.id);
    node = undefined; h.choose('nothing'); h.rows.length = 0;
    assert.equal(await create(), row.id, 'the only source');
  } finally { await h.dispose(); }
});

test('the console files of earlier versions move to the folder of their data source', async () => {
  const row = liveRow('Reports', 'PostgreSQL'), storage = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-earlier-'));
  const before = path.join(storage, 'provider-query-consoles', 'jdbc', row.id), after = path.join(storage, 'query-consoles', row.id);
  await fs.mkdir(before, { recursive: true }); await fs.mkdir(after, { recursive: true });
  await fs.writeFile(path.join(before, 'console.sql'), 'SELECT 1;'); await fs.writeFile(path.join(before, 'report.sql'), 'SELECT 2;');
  await fs.writeFile(path.join(after, 'console.sql'), 'SELECT 3;');
  const h = await host({ storage, providers: { liveConsoles: liveSources([row]) } });
  try {
    const consoles = (await h.api.provider.getChildren((await h.api.provider.getChildren()).at(-1)))[1];
    const source = (await h.api.provider.getChildren(consoles)).find(item => item.profileId === row.id);
    assert.deepEqual((await h.api.provider.getChildren(source)).map(item => item.label), ['console.sql', 'console_1.sql', 'report.sql']);
    assert.equal(await fs.readFile(path.join(after, 'console.sql'), 'utf8'), 'SELECT 3;');
    assert.equal(await fs.readFile(path.join(after, 'console_1.sql'), 'utf8'), 'SELECT 1;');
    await assert.rejects(fs.stat(path.join(storage, 'provider-query-consoles')), { code: 'ENOENT' });
  } finally { await h.dispose(); await fs.rm(storage, { recursive: true, force: true }); }
});

test('Save As… of a query console starts in the home directory and copies its text into the project', async () => {
  let asked;
  const ui = await host({ onCommand(id, request) {
    if (id === 'rocketbrain.desktop.copyProjectFileDialog') { asked = request; return { action: 'copy', values: { newName: 'kept.sql', directory: ui.project, openInEditor: false } }; }
  } });
  try {
    const made = await ui.api.newConsole({ profileId }); await fs.writeFile(made.fsPath, 'SELECT 7;');
    ui.vscode.window.activeTextEditor = { document: { uri: made } };
    const copied = await ui.handlers.get(commands.copyItem)();
    assert.equal(asked.directory, os.homedir()); assert.equal(asked.destinations[0].path, os.homedir()); assert.equal(asked.name, path.basename(made.fsPath));
    assert.equal(copied.fsPath, path.join(ui.project, 'kept.sql')); assert.equal(await fs.readFile(copied.fsPath, 'utf8'), 'SELECT 7;'); assert.deepEqual(ui.calls.errors, []);
  } finally { await ui.dispose(); }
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

test('the keys of a row work on it without opening it first, and leave a row alone that they have nothing for', async t => {
  const h = await host(); t.after(() => h.dispose()); await fs.mkdir(path.join(h.project, 'daily')); await fs.writeFile(path.join(h.project, 'one.sql'), 'SELECT 1;');
  const [root] = await h.api.provider.getChildren(), rows = await h.api.provider.getChildren(root), sent = [], execute = h.vscode.commands.executeCommand;
  h.vscode.workspace.getWorkspaceFolder = file => file.fsPath.startsWith(h.project) ? { uri: uri(h.project) } : undefined;
  h.vscode.commands.executeCommand = async (id, ...args) => { sent.push([id, ...args]); return execute(id, ...args); };
  const key = async (row, name) => { h.vscode.view.activeItem = row; sent.length = 0; h.calls.shown.length = 0; await h.handlers.get(commands.rowKey)(name); return [...sent.map(([id, ...args]) => [id, ...args.map(String)]), ...h.calls.shown]; };
  const file = rows.find(row => row.kind === 'file'), folder = rows.find(row => row.kind === 'directory'), name = String(file.resourceUri), place = String(folder.resourceUri);
  assert.deepEqual(await key(file, 'split'), [name]); assert.equal(h.calls.shownOptions.at(-1).viewColumn, h.vscode.ViewColumn.Beside);
  // It is open by now, so the new window gets a copy; after its tab is closed it goes there itself.
  assert.deepEqual(await key(file, 'window'), [['workbench.action.copyEditorToNewWindow'], name]); h.vscode.window.tabGroups.all = [];
  assert.deepEqual(await key(file, 'window'), [['workbench.action.moveEditorToNewWindow'], name]);
  assert.deepEqual([await key(folder, 'split'), await key(folder, 'window')], [[], []]);
  for (const row of [file, folder]) {
    const at = row === file ? name : place;
    assert.deepEqual([...await key(row, 'bookmark'), ...await key(row, 'mnemonic'), ...await key(row, '4'), ...await key(row, 'git')], [['rocketbrain.bookmarks.toggleResource', at], ['rocketbrain.bookmarks.assignResource', at],
      ['rocketbrain.bookmarks.setResource', at, '4'], ['rocketbrain.desktop.git', row === file ? 'addFile' : 'addFolder', at]]);
  }
  const console = { kind: 'console', resourceUri: await h.api.newConsole({ kind: 'consoleSource', profileId }), profileId };
  assert.deepEqual([await key(console, 'bookmark'), await key(console, 'git'), await key(null, 'split')], [[], [], []]); assert.deepEqual(await key(console, 'split'), [String(console.resourceUri)]); assert.deepEqual(h.calls.errors, []);
});

test('several chosen rows are told together, and the keys work on all of them', async t => {
  const h = await host(); t.after(() => h.dispose());
  for (const name of ['one.sql', 'two.sql']) await fs.writeFile(path.join(h.project, name), 'SELECT 1;');
  const [folder] = await h.api.provider.getChildren(), files = (await h.api.provider.getChildren(folder)).filter(row => row.kind === 'file');
  assert.equal(files.length, 2); const { view } = h.vscode, sent = [], execute = h.vscode.commands.executeCommand;
  h.vscode.commands.executeCommand = async (id, ...args) => { sent.push([id, ...args]); return execute(id, ...args); };
  view.activeItem = files[1]; view.selection = files; assert.deepEqual(h.api.selectedItems(), files); assert.equal(h.api.selectedItem(), files[1]);
  // F5 copies them together; a menu on a row that is not chosen is for that row.
  await h.handlers.get(commands.copyItem)({ source: 'files' }); assert.deepEqual(sent.at(-1), ['rocketbrain.project.copySelected', undefined, files]);
  view.selection = []; assert.deepEqual(h.api.selectedItems(), [files[1]]);

  // Query consoles: one question, and all of them go.
  const made = []; for (let count = 0; count < 3; count++) made.push(await h.api.newConsole({ kind: 'consoleSource', profileId }));
  const rows = made.map(file => ({ kind: 'console', resourceUri: file, profileId })); view.activeItem = rows[0]; view.selection = rows.slice(0, 2); h.calls.warnings.length = 0;
  const { uris } = await h.api.deleteConsole(); assert.deepEqual([uris, h.calls.warnings], [made.slice(0, 2).map(String), ['Delete 2 query consoles?']]);
  await assert.rejects(fs.access(made[1].fsPath), { code: 'ENOENT' }); await fs.access(made[2].fsPath);
  // The menu of a third one is for that alone, although two are chosen.
  assert.deepEqual(await h.api.deleteConsole(rows[2]), { state: 'deleted', uri: made[2].toString() }); assert.deepEqual(h.calls.errors, []);
});

test('New SQL File and Directory make their file where the row stands, beside a console too', async t => {
  const h = await host({ inputValue: 'orders' }); t.after(() => h.dispose());
  const source = h.api.managed.profileDirectory(profileId), run = (name, ...args) => h.handlers.get(commands[name])(...args);
  const file = await run('newSqlFile', { kind: 'consoleSource', profileId, resourceUri: uri(source) });
  assert.equal(file.fsPath, path.join(source, 'orders.sql')); assert.equal(await fs.readFile(file.fsPath, 'utf8'), ''); assert.equal(h.calls.shown.at(-1), file.toString());
  // A name that is there is said, and its file stays as it is.
  await fs.writeFile(file.fsPath, 'SELECT 1;'); await run('newSqlFile', { kind: 'console', profileId, resourceUri: file });
  assert.match(h.calls.errors.at(-1), /'orders\.sql' is already there/); assert.equal(await fs.readFile(file.fsPath, 'utf8'), 'SELECT 1;');
  const directory = await run('newDirectory', { kind: 'console', profileId, resourceUri: file }); assert.equal(directory.fsPath, path.join(source, 'orders'));
  await run('newSqlFile', { kind: 'consoleDirectory', profileId, resourceUri: directory }); assert.equal(h.calls.shown.at(-1), uri(path.join(directory.fsPath, 'orders.sql')).toString());
  await run('newSqlFile', { kind: 'consoles' }); assert.match(h.calls.errors.at(-1), /Choose a data source/);
  await run('newSqlFile', { kind: 'consoleSourceOrphan', profileId: 'b7d1ff34-90a9-4df5-9d1f-0f4a2b0d9a11', resourceUri: uri(source) }); assert.match(h.calls.errors.at(-1), /Choose a data source/);
});

test('Delete on a folder of consoles deletes the consoles in it and the directories that are empty then', async t => {
  const h = await host(); t.after(() => h.dispose());
  const { managed } = h.api, remove = (row, items) => h.handlers.get(commands.deleteConsoles)(row, items), there = file => fs.stat(file).then(() => true, () => false);
  const own = managed.profileDirectory(profileId), other = managed.profileDirectory(secondId), row = (kind, directory, id = profileId) => ({ kind, profileId: id, resourceUri: uri(directory) });
  const make = async () => { for (const [id, names] of [[profileId, ['console.sql', 'daily/a.sql', 'daily/late/b.sql', 'empty/']], [secondId, ['console.sql']]]) for (const name of names) {
    const file = path.join(managed.profileDirectory(id), ...name.split('/')); await fs.mkdir(name.endsWith('/') ? file : path.dirname(file), { recursive: true }); if (!name.endsWith('/')) await fs.writeFile(file, 'SELECT 1;'); } };
  await make(); h.vscode.window.showWarningMessage = async (message, options, label) => { h.calls.warnings.push([message, options.detail]); return h.answer === undefined ? label : undefined; };
  h.answer = 'no'; assert.equal(await remove(row('consoleDirectory', path.join(own, 'daily'))), undefined); assert.equal(await there(path.join(own, 'daily', 'late', 'b.sql')), true);
  h.answer = undefined; assert.deepEqual(await remove(row('consoleDirectory', path.join(own, 'daily'))), { state: 'deleted', consoles: 2 });
  assert.equal(h.calls.warnings.at(-1)[0], 'Delete 2 query consoles and 2 directories?'); assert.match(h.calls.warnings.at(-1)[1], /belong to Local\./);
  assert.equal(await there(path.join(own, 'daily')), false); assert.equal(await there(path.join(own, 'console.sql')), true); assert.equal(h.calls.released.length, 2);
  // A file the tree does not show keeps its directory.
  await make(); await fs.writeFile(path.join(own, 'daily', 'notes.txt'), 'mine');
  assert.deepEqual(await remove(row('consoleSource', own)), { state: 'deleted', consoles: 3 }); assert.deepEqual(await fs.readdir(path.join(own, 'daily')), ['notes.txt']); assert.equal(await there(path.join(own, 'empty')), false);
  assert.equal(await there(path.join(other, 'console.sql')), true);
  // Several chosen rows count every console once. Database Consoles is all of them.
  await fs.rm(path.join(own, 'daily', 'notes.txt')); await make();
  assert.equal((await remove(undefined, [row('consoleSource', own), row('consoleDirectory', path.join(own, 'daily')), { ...row('console', path.join(own, 'console.sql')) }])).consoles, 3);
  await make(); assert.equal((await remove({ kind: 'consoles' })).consoles, 4); assert.match(h.calls.warnings.at(-1)[1], /Local, Second|Second, Local/);
  assert.equal(await there(path.join(other, 'console.sql')), false);
  assert.deepEqual(await remove({ kind: 'consoles' }), { state: 'empty' }); assert.equal(h.calls.told, 'There is no query console here.');
  // An open transaction stops it, and what stands before it is gone already.
  await make(); h.database.managedConsoleSession = file => file.fsPath.endsWith('b.sql') ? { inTransaction: true } : null;
  assert.equal(await remove(row('consoleSource', own)), undefined); assert.match(h.calls.errors.at(-1), /Commit or roll back/); assert.equal(await there(path.join(own, 'daily', 'late', 'b.sql')), true);
  // Delete… of a console with a folder chosen beside it is for both.
  h.database.managedConsoleSession = () => null; await h.handlers.get(commands.deleteConsole)(undefined, [row('console', path.join(other, 'console.sql'), secondId), row('consoleDirectory', path.join(own, 'daily'))]);
  assert.equal(await there(path.join(own, 'daily')), false); assert.equal(await there(path.join(other, 'console.sql')), false);
});

test('Select In, Refactor This, New and the preview work on the chosen row of Files', async t => {
  const asked = [], sources = [], h = await host({ onCommand: (id, request) => { if (id === 'rocketbrain.desktop.refactoring.choose') { asked.push(request); return h.pick?.(request); } return undefined; } }); t.after(() => h.dispose());
  const again = require('../src/db/datagrip-files-vscode').registerDataGripFiles({ globalStorageUri: uri(h.root) }, h.vscode, { database: h.database, dbConnections: h.dbConnections, isDataGripMode: () => true, revealSource: id => { sources.push(id); } }); t.after(() => again.dispose());
  const choose = title => ({ rows }) => { const at = rows.findIndex(row => row.label === title); assert.ok(at >= 0 && !rows[at].off, title); return at; }, key = name => h.handlers.get(commands.rowKey)(name);
  const names = ({ rows }) => rows.filter(row => !row.off).map(row => row.label), ran = () => h.calls.executed.at(-1);
  const file = path.join(h.project, 'load.sql'); await fs.writeFile(file, 'SELECT 1;');
  const console = uri(path.join(h.api.managed.profileDirectory(profileId), 'console.sql')); await fs.mkdir(path.dirname(console.fsPath), { recursive: true }); await fs.writeFile(console.fsPath, 'SELECT 2;');
  h.vscode.view.activeItem = { kind: 'console', contextValue: 'rocketbrain.dbFiles.console', profileId, resourceUri: console };
  h.pick = choose('Database Explorer'); await key('selectIn'); assert.deepEqual(sources, [profileId]);
  assert.deepEqual(names(asked.at(-1)), ['Files View', 'File Structure', 'Database Explorer', 'Navigation Bar', 'Show in Explorer', 'Terminal']);
  h.pick = choose('Move File…'); await key('refactorThis'); assert.equal(ran().id, commands.moveConsole); assert.deepEqual(names(asked.at(-1)), ['Rename…', 'Move File…', 'Copy File…', 'Safe Delete…']);
  h.vscode.view.activeItem = { kind: 'file', contextValue: 'rocketbrain.dbFiles.file', resourceUri: uri(file) };
  h.pick = choose('Terminal'); await key('selectIn'); assert.deepEqual(ran(), { id: 'workbench.action.terminal.newWithCwd', argument: { cwd: h.project } }); assert.ok(!names(asked.at(-1)).includes('Database Explorer'));
  h.pick = choose('Copy File…'); await key('refactorThis'); assert.deepEqual(ran(), { id: commands.copyItem, argument: { source: 'files' } });
  await h.handlers.get(commands.preview)(); assert.deepEqual([h.calls.shown.at(-1), h.calls.shownOptions.at(-1)], [uri(file).toString(), { preview: true, preserveFocus: true }]);
  // A folder of the project can only be copied, and the folder of a data source has nothing.
  h.vscode.view.activeItem = { kind: 'directory', contextValue: 'rocketbrain.dbFiles.projectRoot', resourceUri: uri(h.project) }; h.pick = undefined; await key('refactorThis'); assert.deepEqual(names(asked.at(-1)), ['Copy Directory…']);
  h.vscode.view.activeItem = { kind: 'consoleSource', contextValue: 'rocketbrain.dbFiles.consoleSource', profileId, resourceUri: uri(path.dirname(console.fsPath)) }; await key('refactorThis'); assert.deepEqual(asked.at(-1).rows, [{ label: 'Nothing here', off: true }]);
  const before = asked.length; h.vscode.view.activeItem = { kind: 'special', contextValue: 'rocketbrain.dbFiles.special' }; await key('selectIn'); await key('refactorThis'); assert.equal(asked.length, before);
  // Alt+Insert there offers what New holds, and only what works at the row.
  const lists = [], execute = h.vscode.commands.executeCommand; h.vscode.commands.executeCommand = async (id, request, ...more) => { if (id !== 'rocketbrain.desktop.newListPopup') return execute(id, request, ...more); lists.push(request.rows.map(row => row.label)); return h.newId; };
  h.vscode.view.activeItem = { kind: 'consoleSource', contextValue: 'rocketbrain.dbFiles.consoleSource', profileId, resourceUri: uri(path.dirname(console.fsPath)) }; h.newId = 'newConsole'; await key('new');
  assert.deepEqual(lists, [['SQL File', 'New Scratch File', 'Directory', 'Query Console', 'Query File…']]); assert.match(h.calls.shown.at(-1), /console_1\.sql$/);
  h.vscode.view.activeItem = { kind: 'consoles', contextValue: 'rocketbrain.dbFiles.consoles' }; h.newId = undefined; await key('new'); assert.deepEqual(lists.at(-1), ['New Scratch File', 'Query Console', 'Query File…']);
});

test('the keys are told what the chosen rows are', async t => {
  const h = await host(), told = new Map(); t.after(() => h.dispose()); h.selectionHandlers = h.selection.handlers;
  h.vscode.commands.executeCommand = async (id, key, value) => { if (id === 'setContext') told.set(key.replace('rocketbrain.dbFiles.', ''), value); };
  const [projectRow, special] = await h.api.provider.getChildren(), [scratches, consoles] = await h.api.provider.getChildren(special); await fs.writeFile(path.join(h.project, 'load.sql'), ''); await h.api.newConsole({ profileId });
  const [file] = await h.api.provider.getChildren(projectRow), source = (await h.api.provider.getChildren(consoles)).find(row => row.profileId === profileId), [console] = await h.api.provider.getChildren(source);
  const keys = ['consoleSelected', 'consoleFolderSelected', 'consolePlaceSelected', 'fileSelected', 'rootSelected', 'takesFiles', 'placeSelected'], on = (...rows) => { h.vscode.view.selection = rows; h.vscode.view.activeItem = rows[0] ?? null; h.publish(); return keys.filter(key => told.get(key)); };
  h.publish = () => { for (const handler of h.selectionHandlers) handler(); };
  assert.deepEqual(on(), []); assert.deepEqual(on(projectRow), ['rootSelected', 'takesFiles', 'placeSelected']); assert.deepEqual(on(file), ['fileSelected', 'takesFiles', 'placeSelected']);
  assert.deepEqual(on(special), []); assert.deepEqual(on(scratches), ['takesFiles', 'placeSelected']); assert.deepEqual(on(consoles), ['consoleFolderSelected', 'consolePlaceSelected', 'placeSelected']);
  assert.deepEqual(on(source), ['consoleFolderSelected', 'consolePlaceSelected', 'placeSelected']); assert.deepEqual(on(console), ['consoleSelected', 'consolePlaceSelected', 'placeSelected']);
  assert.deepEqual(on(console, source), ['consolePlaceSelected', 'placeSelected']); assert.deepEqual(on(console, file), ['placeSelected']);
});

test('Copy File… copies a console and a whole folder of the project, and a scratch file to where one chooses', async t => {
  const h = await host({ onCommand: (id, request) => { if (id !== 'rocketbrain.desktop.copyProjectFileDialog') return undefined; asked.push(request); return { action: 'copy', values: { newName: request.name, directory: h.to, openInEditor: false } }; } }), asked = []; t.after(() => h.dispose());
  const copy = row => h.handlers.get(commands.copyItem)(row), console = await h.api.newConsole({ profileId }); await fs.writeFile(console.fsPath, 'SELECT 3;'); h.to = h.project;
  await copy({ kind: 'console', contextValue: 'rocketbrain.dbFiles.console', profileId, resourceUri: console }); assert.equal(await fs.readFile(path.join(h.project, 'console.sql'), 'utf8'), 'SELECT 3;');
  assert.equal(asked.at(-1).directory, os.homedir()); assert.equal(asked.at(-1).isDirectory, false);
  h.to = path.join(h.root, 'elsewhere'); await fs.mkdir(h.to);
  await copy({ kind: 'directory', contextValue: 'rocketbrain.dbFiles.projectRoot', resourceUri: uri(h.project) }); assert.equal(await fs.readFile(path.join(h.to, 'project', 'console.sql'), 'utf8'), 'SELECT 3;');
  assert.equal(asked.at(-1).directory, h.root); assert.equal(asked.at(-1).isDirectory, true);
  const scratch = await h.api.newScratch(); await fs.writeFile(scratch.fsPath, 'SELECT 4;'); h.to = h.project;
  await copy({ kind: 'file', contextValue: 'rocketbrain.dbFiles.file', resourceUri: scratch }); assert.equal(await fs.readFile(path.join(h.project, path.basename(scratch.fsPath)), 'utf8'), 'SELECT 4;'); assert.deepEqual(h.calls.errors, []);
});
