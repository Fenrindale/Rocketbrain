'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { ProjectTree } = require('../src/project-tree');
const { COMMANDS, registerProjectWindow } = require('../src/project-window-vscode');
const { registerDataGripFileScopes } = require('../src/db/scopes-vscode');

async function writeStoredJar(file, names) {
  const locals = [], central = [];
  let offset = 0;
  for (const name of names) {
    const bytes = Buffer.from(name);
    const local = Buffer.alloc(30), record = Buffer.alloc(46);
    local.writeUInt32LE(0x04034b50);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x800, 6);
    local.writeUInt16LE(bytes.length, 26);
    record.writeUInt32LE(0x02014b50);
    record.writeUInt16LE(20, 4);
    record.writeUInt16LE(20, 6);
    record.writeUInt16LE(0x800, 8);
    record.writeUInt16LE(bytes.length, 28);
    record.writeUInt32LE(offset, 42);
    locals.push(local, bytes); central.push(record, bytes);
    offset += local.length + bytes.length;
  }
  const index = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(names.length, 8); end.writeUInt16LE(names.length, 10);
  end.writeUInt32LE(index.length, 12); end.writeUInt32LE(offset, 16);
  await fs.writeFile(file, Buffer.concat([...locals, index, end]));
}

const uri = fsPath => ({ scheme: 'file', fsPath, path: fsPath.replaceAll('\\', '/'),
  toString: () => pathToFileURL(fsPath).href });

async function host(t, projectWindowOptions = {}, setup = {}) {
  const parent = await fs.realpath(os.tmpdir());
  const root = await fs.mkdtemp(path.join(parent, 'rb-project-window-'));
  t.after(async () => {
    const real = await fs.realpath(root);
    assert.equal(path.dirname(real), parent);
    assert.match(path.basename(real), /^rb-project-window-/);
    await fs.rm(real, { recursive: true, force: true });
  });
  const source = path.join(root, 'src', 'main', 'java');
  const packagePath = path.join(source, 'com', 'example');
  await fs.mkdir(packagePath, { recursive: true });
  await fs.mkdir(path.join(root, 'target'));
  const file = path.join(packagePath, 'Service.java');
  await fs.writeFile(file, 'package com.example; class Service {}');
  const selection = [], opened = [], previews = [], quickPicks = [], commands = new Map(), errors = [], stored = new Map(), contextKeys = new Map(), viewUpdates = [], scopeUpdates = [];
  let activePreview, webviewCalls = 0;
  class EventEmitter {
    listeners = new Set();
    event = listener => { this.listeners.add(listener); return { dispose: () => this.listeners.delete(listener) }; };
    fire(value) { return Promise.all([...this.listeners].map(listener => listener(value))); }
    dispose() { this.listeners.clear(); }
  }
  class TreeItem { constructor(label, collapsibleState) { Object.assign(this, { label, collapsibleState }); } }
  const activeEditors = new EventEmitter(), tabs = new EventEmitter();
  const vscode = {
    EventEmitter, TreeItem, TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
    FileType: { File: 1, Directory: 2 }, ViewColumn: { Beside: 2 },
    Uri: { file: uri, joinPath: (owner, ...parts) => uri(path.join(owner.fsPath, ...parts)) },
    workspace: { workspaceFolders: [{ uri: uri(root), name: 'Fixture' }], isTrusted: true,
      getWorkspaceFolder: value => value?.fsPath &&
        (value.fsPath === root || value.fsPath.startsWith(root + path.sep)) ? { uri: uri(root), name: 'Fixture' } : undefined,
      fs: {
        async readDirectory(value) {
          return (await fs.readdir(value.fsPath, { withFileTypes: true }))
            .map(entry => [entry.name, entry.isDirectory() ? 2 : 1]);
        },
        async stat(value) { const stat = await fs.stat(value.fsPath);
          return { type: stat.isDirectory() ? 2 : 1, size: stat.size, mtime: stat.mtimeMs }; }
      },
      async openTextDocument(value) { const text = await fs.readFile(value.fsPath, 'utf8');
        return { uri: value, isClosed: false, getText: () => text }; },
      asRelativePath: value => path.relative(root, value.fsPath)
    },
    window: {
      tabGroups: { all: [{ tabs: [{ input: { uri: uri(file) } }] }], onDidChangeTabs: tabs.event },
      activeTextEditor: undefined, onDidChangeActiveTextEditor: activeEditors.event,
      async showTextDocument(document, options) { opened.push({ document, options }); return document; },
      async showErrorMessage(message) { errors.push(message); },
      async showQuickPick(items, options) { quickPicks.push({ items, options }); return selection.shift()?.(items); },
      createWebviewPanel() { webviewCalls++; throw Error('Space must not create an editor-group Webview tab.'); },
      async showInputBox() { return selection.shift()?.(); }
    },
    commands: { registerCommand(id, action) { commands.set(id, action);
      return { dispose() { commands.delete(id); } }; },
      async executeCommand(id, ...args) {
        if (id === 'setContext') { contextKeys.set(args[0], args[1]); return; }
        if (id === 'rocketbrain.desktop.projectViewChanged') { viewUpdates.push(args[0]); return true; }
        if (id === 'rocketbrain.desktop.projectScopesChanged') { scopeUpdates.push(args[0]); return true; }
        if (id === 'rocketbrain.desktop.projectSpacePreview') {
          const payload = args[0];
          if (activePreview && !activePreview.disposed && activePreview.payload.key === payload.key &&
              activePreview.payload.text === payload.text) {
            activePreview.payload = payload;
            activePreview.reveals++;
          } else {
            if (activePreview) activePreview.disposed = true;
            const preview = { payload, disposed: false, reveals: 0,
              send: async type => {
                if (type === 'close') {
                  preview.disposed = true;
                  if (activePreview === preview) activePreview = undefined;
                  return commands.get(COMMANDS.previewDismissed)({ key: preview.payload.key, token: preview.payload.token });
                }
                if (type === 'open') return commands.get(COMMANDS.previewOpen)();
              } };
            previews.push(preview); activePreview = preview;
          }
          return true;
        }
        if (id === 'rocketbrain.desktop.closeProjectSpacePreview') {
          if (activePreview) activePreview.disposed = true;
          activePreview = undefined;
          return true;
        }
        return commands.get(id)?.(...args);
      } }
  };
  setup.vscode?.(vscode);
  const project = new ProjectTree(vscode);
  const activeItems = new EventEmitter(), treeSelection = new EventEmitter(), visibility = new EventEmitter();
  const projectView = { visible: true, activeItem: undefined, reveals: [],
    onDidChangeActiveItem: activeItems.event, onDidChangeSelection: treeSelection.event,
    onDidChangeVisibility: visibility.event,
    async reveal(item, options) { this.reveals.push({ item, options }); } };
  const context = { subscriptions: [], workspaceState: {
    get: key => stored.get(key), update: async (key, value) => stored.set(key, value) } };
  for (const [key, value] of Object.entries(setup.stored || {})) stored.set(key, value);
  const fileScopes = setup.fileScopes ? registerDataGripFileScopes(context, vscode, { getMode: () => 'intellij' }) : undefined;
  const controller = registerProjectWindow(context, vscode, { project, projectView, fileScopes, ...projectWindowOptions });
  return { root, source, packagePath, file, project, projectView, controller, context, vscode, selection, previews, quickPicks, fileScopes,
    opened, commands, errors, stored, contextKeys, viewUpdates, scopeUpdates, activeItems, treeSelection,
    visibility, activeEditors, tabs,
    webviewCalls: () => webviewCalls };
}

test('Project and Packages views project real roots and files, then restore persisted options', async t => {
  const h = await host(t);
  const [workspace] = await h.project.getChildren();
  assert.equal(workspace.label, 'Fixture');
  assert.deepEqual((await h.project.getChildren(workspace)).map(item => item.label), ['src']);
  h.selection.push(items => items.find(item => item.id === 'packages'));
  await h.commands.get(COMMANDS.chooseView)();
  assert.equal(h.project.viewMode, 'packages');
  const [sourceRoot] = await h.project.getChildren();
  assert.equal(sourceRoot.resourceUri.fsPath, h.source);
  const [compact] = await h.project.getChildren(sourceRoot);
  assert.equal(compact.label, 'com.example');
  const [sourceFile] = await h.project.getChildren(compact);
  assert.equal(sourceFile.resourceUri.fsPath, h.file);
  assert.equal((await h.project.findFile(uri(h.file))).id, uri(h.file).toString());
  h.selection.push(items => items.find(item => item.name === 'flattenPackages'));
  await h.commands.get(COMMANDS.options)();
  assert.equal(h.project.options.flattenPackages, true);
  assert.equal((await h.project.getChildren(sourceRoot)).some(item => item.label === 'com.example'), true);
  assert.equal(h.stored.get('rocketbrain.project.window.v1').viewMode, 'packages');
  const restored = new ProjectTree(h.vscode);
  restored.restoreState(h.stored.get('rocketbrain.project.window.v1'));
  assert.equal(restored.viewMode, 'packages');
  assert.equal(restored.options.flattenPackages, true);
});

test('Navigation Bar target reveals the actual Project tree and restores Project view for a hidden path', async t => {
  const h = await host(t);
  assert.equal(await h.commands.get(COMMANDS.revealUri)(uri(h.root)), true);
  assert.equal(h.projectView.reveals.at(-1).item.resourceUri.fsPath, h.root);
  assert.equal(h.projectView.reveals.at(-1).options.select, true);
  h.project.setViewMode('packages');
  assert.equal(await h.commands.get(COMMANDS.revealUri)(uri(path.join(h.root, 'src'))), true);
  assert.equal(h.project.viewMode, 'project');
  assert.equal(h.projectView.reveals.at(-1).item.resourceUri.fsPath, path.join(h.root, 'src'));
  assert.equal(await h.commands.get(COMMANDS.revealUri)(uri(path.dirname(h.root))), null);
});

test('a row shown after a change leaves the keyboard where it is, and is looked for again when the tree was read meanwhile', async t => {
  const h = await host(t), reveal = h.commands.get(COMMANDS.revealUri), options = () => h.projectView.reveals.at(-1).options;
  await reveal(uri(h.file)); assert.equal(options().focus, true); await reveal(uri(h.file), { focus: false }); assert.deepEqual(options(), { select: true, focus: false, expand: true });
  // The editor knows only the rows of the last reading.
  const { reveal: show } = h.projectView, asked = []; let isLate = true;
  h.projectView.reveal = async function (item, given) { asked.push(item); if (isLate) { isLate = false; h.project.refresh(); throw Error('Cannot resolve tree item'); } return show.call(this, item, given); };
  assert.equal(await reveal(uri(h.file), { focus: false }), true); assert.deepEqual([asked.length, asked[0] !== asked[1], options().focus, h.projectView.reveals.at(-1).item.resourceUri.fsPath], [2, true, false, h.file]); assert.deepEqual(h.errors, []);
  h.projectView.reveal = async () => { throw Error('Cannot resolve tree item'); }; assert.equal(await reveal(uri(h.file)), null, 'and not for ever'); assert.deepEqual(h.errors.length, 1);
});

test('Settings Scopes become Project views that filter the tree, restore after restart, and fall back when removed', async t => {
  const h = await host(t, {}, { fileScopes: true });
  await fs.writeFile(path.join(h.root, 'README.md'), 'Project notes');
  const other = path.join(h.packagePath, 'Other.java');
  await fs.writeFile(other, 'class Other {}');
  assert.deepEqual((await h.commands.get(COMMANDS.scopeState)()).scopes, []);
  assert.equal(h.commands.get('rocketbrain.project.saveScopes'), undefined);
  const definition = { id: 'scope:service', name: 'Service files', pattern: 'file:src/main/java/com/example/Service.java' };
  await h.fileScopes.save([definition], h.fileScopes.snapshot().revision);
  assert.deepEqual((await h.commands.get(COMMANDS.scopeState)()).scopes, [{ id: definition.id, name: definition.name }]);
  assert.deepEqual(h.scopeUpdates.at(-1), [{ id: definition.id, label: definition.name }]);
  assert.deepEqual(h.project.views().map(view => view.label), ['Project', 'Packages', 'Project Files', 'Production', 'Tests',
    'Markdown', 'Open Files', 'Scratches and Consoles', 'Service files']);
  assert.equal(await h.commands.get(COMMANDS.selectView)(definition.id), definition.id);
  assert.equal(h.project.viewMode, definition.id);
  assert.equal(await h.commands.get(COMMANDS.nextView)(), 'project');
  assert.equal(await h.commands.get(COMMANDS.previousView)(), definition.id);
  const [workspace] = await h.project.getChildren();
  assert.deepEqual((await h.project.getChildren(workspace)).map(item => item.label), ['src']);
  assert.equal((await h.project.findFile(uri(h.file))).resourceUri.fsPath, h.file);
  assert.equal(await h.project.findFile(uri(other)), undefined);
  assert.equal(await h.project.findFile(uri(path.join(h.root, 'README.md'))), undefined);
  const restarted = new ProjectTree(h.vscode);
  restarted.restoreState(h.stored.get('rocketbrain.project.window.v1'));
  assert.equal(restarted.viewMode, definition.id);
  restarted.setScopes(h.fileScopes.snapshot().scopes);
  assert.equal(restarted.viewMode, definition.id);
  assert.deepEqual(restarted.views().at(-1), { id: definition.id, label: definition.name });
  assert.equal((await restarted.findFile(uri(h.file))).resourceUri.fsPath, h.file);
  await h.fileScopes.save([], h.fileScopes.snapshot().revision);
  assert.equal(h.project.viewMode, 'projectFiles');
  assert.equal(h.stored.get('rocketbrain.project.window.v1').viewMode, 'projectFiles');
  assert.deepEqual(h.scopeUpdates.at(-1), []);
});

test('scopes of the former Project scope list move to Settings Scopes once and keep the chosen view', async t => {
  const legacy = [
    { id: 'scope:service', name: 'Service files', include: ['file:src/main/java//*'], exclude: ['file:src/main/java/com/example/Other.java'] },
    { id: 'scope:docs', name: 'Docs', include: ['file:README.md', 'file:docs//*'], exclude: [] }
  ];
  const h = await host(t, {}, { fileScopes: true, stored: { 'rocketbrain.project.window.v1': { viewMode: 'scope:service', scopes: legacy } } });
  assert.equal(h.project.viewMode, 'scope:service');
  for (let index = 0; index < 20 && h.fileScopes.snapshot().scopes.length < 2; index++) await new Promise(resolve => setTimeout(resolve, 5));
  assert.deepEqual(h.fileScopes.snapshot().scopes, [
    { id: 'scope:service', name: 'Service files', pattern: 'file:src/main/java//*&&!file:src/main/java/com/example/Other.java' },
    { id: 'scope:docs', name: 'Docs', pattern: 'file:README.md||file:docs//*' }
  ]);
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(h.project.viewMode, 'scope:service');
  assert.equal(h.stored.get('rocketbrain.project.window.v1').scopes, undefined);
  assert.deepEqual(h.scopeUpdates.at(-1), [{ id: 'scope:service', label: 'Service files' }, { id: 'scope:docs', label: 'Docs' }]);
  const other = path.join(h.packagePath, 'Other.java');
  await fs.writeFile(other, 'class Other {}');
  h.project.refresh();
  assert.equal((await h.project.findFile(uri(h.file))).resourceUri.fsPath, h.file);
  assert.equal(await h.project.findFile(uri(other)), undefined);
});

test('Project header option groups use existing choices and persist only a completed selection', async t => {
  const h = await host(t);
  h.selection.push(items => {
    assert.deepEqual(items.map(item => item.name),
      ['previewTab', 'openSingleClick', 'alwaysSelectOpenedFile']);
    return items.find(item => item.name === 'previewTab');
  });
  await h.commands.get(COMMANDS.options)('behavior');
  assert.equal(h.quickPicks.at(-1).options.title, 'Project Behavior');
  assert.equal(h.project.options.previewTab, true);
  assert.equal(h.stored.get('rocketbrain.project.window.v1').options.previewTab, true);

  h.selection.push(items => {
    assert.deepEqual(items.map(item => item.name),
      ['members', 'excludedFiles', 'scratchesAndConsoles', 'fileDetails', 'fileNesting', 'foldersOnTop']);
    return items.find(item => item.name === 'fileDetails');
  });
  await h.commands.get(COMMANDS.options)('appearance');
  assert.equal(h.quickPicks.at(-1).options.title, 'Project Appearance');
  assert.equal(h.project.options.fileDetails, true);

  const persisted = h.stored.get('rocketbrain.project.window.v1');
  h.selection.push(() => undefined);
  await h.commands.get(COMMANDS.options)('sortBy');
  assert.equal(h.quickPicks.at(-1).options.title, 'Project Sort By');
  assert.deepEqual(h.quickPicks.at(-1).items.map(item => item.id),
    ['name', 'type', 'modifiedNewest', 'modifiedOldest']);
  assert.equal(h.stored.get('rocketbrain.project.window.v1'), persisted,
    'cancelling Sort By must not save an option');

  h.selection.push(items => items.find(item => item.id === 'type'));
  await h.commands.get(COMMANDS.options)('sortBy');
  assert.equal(h.project.options.sortBy, 'type');
  assert.equal(h.stored.get('rocketbrain.project.window.v1').options.sortBy, 'type');
  const quickPickCount = h.quickPicks.length;
  await h.commands.get(COMMANDS.options)('unknown');
  assert.equal(h.quickPicks.length, quickPickCount);
});

test('Project option submenu commands expose live scoped values and reject stale clicks', async t => {
  const h = await host(t);
  const state = () => h.commands.get(COMMANDS.optionState)();
  const apply = request => h.commands.get(COMMANDS.applyOption)(request);
  const initial = await state();
  assert.equal(initial.viewMode, 'project');
  assert.deepEqual(initial.groups.behavior.map(row => row.label),
    ['Enable Preview Tab', 'Open Files with Single Click', 'Always Select Opened File']);
  assert.deepEqual(initial.groups.appearance.map(row => row.id),
    ['members', 'excludedFiles', 'scratchesAndConsoles', 'fileDetails']);
  assert.equal(initial.groups.appearance.find(row => row.id === 'scratchesAndConsoles').checked, true);
  const hidden = await apply({ group: 'appearance', id: 'scratchesAndConsoles',
    expectedViewMode: 'project', expectedChecked: true });
  assert.equal(hidden.groups.appearance.find(row => row.id === 'scratchesAndConsoles').checked, false);
  assert.equal(h.stored.get('rocketbrain.project.window.v1').options.scratchesAndConsoles, false);
  const restarted = new ProjectTree(h.vscode);
  restarted.restoreState(h.stored.get('rocketbrain.project.window.v1'));
  assert.equal(restarted.options.scratchesAndConsoles, false);
  restarted.dispose();
  assert.deepEqual(initial.groups.sortBy.map(row => row.checked), [true, false, false, false, true]);
  const quickPicksBefore = h.quickPicks.length;
  const preview = await apply({ group: 'behavior', id: 'previewTab', expectedViewMode: 'project',
    expectedChecked: false });
  assert.equal(preview.groups.behavior[0].checked, true);
  assert.equal(preview.groups.behavior[1].checked, true);
  assert.equal(preview.groups.behavior[1].enabled, false);
  assert.equal(h.stored.get('rocketbrain.project.window.v1').options.previewTab, true);
  assert.equal(h.quickPicks.length, quickPicksBefore, 'the header action must stay in its menu');
  assert.equal(await apply({ group: 'behavior', id: 'openSingleClick', expectedViewMode: 'project',
    expectedChecked: true }), null);
  assert.equal(h.project.options.openSingleClick, false, 'the row is marked while the other one is on, and is what it was after that');
  assert.match(h.errors.at(-1), /Project option changed/);
  h.project.setViewMode('packages');
  assert.equal(await apply({ group: 'appearance', id: 'excludedFiles', expectedViewMode: 'project',
    expectedChecked: false }), null);
  assert.match(h.errors.at(-1), /Project view changed/);
  const packages = await state();
  assert.deepEqual(packages.groups.appearance.map(row => row.id),
    ['modules', 'members', 'libraryContents', 'flattenPackages', 'compactMiddlePackages', 'fileDetails']);
  const flattened = await apply({ group: 'appearance', id: 'flattenPackages', expectedViewMode: 'packages',
    expectedChecked: false });
  assert.equal(flattened.groups.appearance.find(row => row.id === 'flattenPackages').checked, true);
  assert.deepEqual(flattened.groups.appearance.map(row => row.id),
    ['modules', 'members', 'libraryContents', 'flattenPackages', 'abbreviateQualifiedNames',
      'compactMiddlePackages', 'fileDetails']);
  const sorted = await apply({ group: 'sortBy', id: 'type', expectedViewMode: 'packages',
    expectedChecked: false });
  assert.deepEqual(sorted.groups.sortBy.map(row => row.checked), [false, true, false, false, true]);
  assert.equal(h.stored.get('rocketbrain.project.window.v1').options.sortBy, 'type');
  const folders = await apply({ group: 'sortBy', id: 'foldersOnTop', expectedViewMode: 'packages',
    expectedChecked: true });
  assert.equal(folders.groups.sortBy.at(-1).checked, false);
  assert.equal(h.stored.get('rocketbrain.project.window.v1').options.foldersOnTop, false);
  assert.equal(h.quickPicks.length, quickPicksBefore);
  h.context.workspaceState.update = async () => { throw Error('The Project state could not be saved.'); };
  assert.equal(await apply({ group: 'appearance', id: 'fileDetails', expectedViewMode: 'packages',
    expectedChecked: false }), null);
  assert.equal(h.project.options.fileDetails, false, 'a failed save restores the prior tree option');
  assert.match(h.errors.at(-1), /could not be saved/);
});

test('Project Options quick picker opens the File Nesting dialog without changing saved rules', async t => {
  const h = await host(t);
  const calls = [];
  const execute = h.vscode.commands.executeCommand;
  h.vscode.commands.executeCommand = async (id, ...args) => {
    if (id === 'rocketbrain.desktop.projectFileNestingDialog') { calls.push(id); return; }
    return execute.call(h.vscode.commands, id, ...args);
  };
  const before = h.project.getState().fileNesting;
  h.selection.push(items => items.find(item => item.name === 'fileNesting'));
  await h.commands.get(COMMANDS.options)('appearance');
  assert.deepEqual(calls, ['rocketbrain.desktop.projectFileNestingDialog']);
  assert.deepEqual(h.project.getState().fileNesting, before);
});

test('Appearance abbreviates flattened package names with collision fallback and restores full names', async t => {
  const h = await host(t);
  const source = path.join(h.root, 'src', 'main', 'java');
  await fs.mkdir(path.join(source, 'core', 'example'), { recursive: true });
  await fs.writeFile(path.join(source, 'core', 'example', 'Other.java'), 'class Other {}');
  h.project.setViewMode('packages');
  h.project.setOption('flattenPackages', true);
  const [root] = await h.project.getChildren();
  const names = async () => (await h.project.getChildren(root)).map(row => row.label);
  assert.ok((await names()).includes('com.example'));
  const before = await h.commands.get(COMMANDS.optionState)();
  assert.ok(before.groups.appearance.some(row => row.id === 'abbreviateQualifiedNames' && !row.checked));
  await h.commands.get(COMMANDS.applyOption)({ group: 'appearance', id: 'abbreviateQualifiedNames',
    expectedViewMode: 'packages', expectedChecked: false });
  assert.deepEqual((await names()).filter(name => name.endsWith('.example')),
    ['com.example', 'core.example'], 'identical abbreviated labels retain their distinct qualified names');
  assert.equal(h.project.options.abbreviateQualifiedNames, true);
  assert.equal(h.stored.get('rocketbrain.project.window.v1').options.abbreviateQualifiedNames, true);
  const [qualified] = (await h.project.getChildren(root)).filter(row => row.label === 'com.example');
  assert.equal((await h.project.findFile(uri(h.file))).resourceUri.fsPath, h.file);
  assert.equal(qualified.tooltip, 'com.example');
  await fs.mkdir(path.join(source, 'org', 'alpha'), { recursive: true });
  const abbreviated = await names();
  assert.ok(abbreviated.includes('o.alpha'));
  h.project.setOption('abbreviateQualifiedNames', false);
  assert.ok((await names()).includes('org.alpha'));
  h.project.setOption('flattenPackages', false);
  assert.equal((await h.commands.get(COMMANDS.optionState)()).groups.appearance
    .some(row => row.id === 'abbreviateQualifiedNames'), false);
});

test('File Nesting keeps real files in one directory, reveals nested children, and persists only a reviewed apply', async t => {
  const h = await host(t);
  const directory = path.join(h.root, 'nesting');
  const elsewhere = path.join(h.root, 'elsewhere');
  await fs.mkdir(directory); await fs.mkdir(elsewhere);
  for (const name of ['file.ts', 'file.js', 'file.js.map']) await fs.writeFile(path.join(directory, name), name);
  await fs.writeFile(path.join(elsewhere, 'file.js'), 'other directory');
  const initial = await h.commands.get(COMMANDS.fileNestingState)();
  assert.equal(initial.enabled, false);
  const unchanged = (await h.project.getChildren((await h.project.getChildren())[0]))
    .find(item => item.label === 'nesting');
  assert.deepEqual((await h.project.getChildren(unchanged)).map(item => item.label),
    ['file.js', 'file.js.map', 'file.ts']);
  const settings = {enabled: true, rules: [
    {parentSuffix: '.ts', childSuffixes: ['.js']},
    {parentSuffix: '.js', childSuffixes: ['.js.map']},
  ]};
  const applied = await h.commands.get(COMMANDS.saveFileNesting)({expected: initial, settings});
  assert.deepEqual(applied, settings);
  assert.deepEqual(h.stored.get('rocketbrain.project.window.v1').fileNesting, settings);
  const root = (await h.project.getChildren())[0];
  const folder = (await h.project.getChildren(root)).find(item => item.label === 'nesting');
  const [parent] = await h.project.getChildren(folder);
  assert.equal(parent.label, 'file.ts');
  assert.equal(parent.resourceUri.fsPath, path.join(directory, 'file.ts'));
  assert.equal(parent.command.command, 'rocketbrain.project.activateFile');
  const children = await h.project.getChildren(parent);
  assert.deepEqual(children.map(item => item.label), ['file.js', 'file.js.map']);
  assert.equal(h.project.getParent(children[0]), parent);
  assert.equal((await h.project.findFile(uri(path.join(directory, 'file.js')))).id, children[0].id);
  assert.equal((await h.project.findPath(uri(path.join(directory, 'file.js.map')))).id, children[1].id);
  const elsewhereNode = (await h.project.getChildren(root)).find(item => item.label === 'elsewhere');
  assert.deepEqual((await h.project.getChildren(elsewhereNode)).map(item => item.label), ['file.js']);
  assert.equal(await fs.readFile(path.join(directory, 'file.js'), 'utf8'), 'file.js');
  const restarted = new ProjectTree(h.vscode);
  restarted.restoreState(h.stored.get('rocketbrain.project.window.v1'));
  assert.deepEqual(restarted.getState().fileNesting, settings);
  assert.equal(await h.commands.get(COMMANDS.saveFileNesting)({expected: initial, settings}), null);
  assert.match(h.errors.at(-1), /rules changed/);
  h.context.workspaceState.update = async () => { throw Error('The Project state could not be saved.'); };
  assert.equal(await h.commands.get(COMMANDS.saveFileNesting)({expected: settings, settings: initial}), null);
  assert.deepEqual(h.project.getState().fileNesting, settings,
    'a failed persistence write restores the previously visible nesting rules');
  assert.match(h.errors.at(-1), /could not be saved/);
});

test('File Nesting uses the same sibling rule in Packages and Project Files views', async t => {
  const h = await host(t);
  const parentFile = path.join(h.packagePath, 'widget.ts');
  const childFile = path.join(h.packagePath, 'widget.js');
  await fs.writeFile(parentFile, 'source'); await fs.writeFile(childFile, 'output');
  h.project.setFileNesting({enabled: true, rules: [{parentSuffix: '.ts', childSuffixes: ['.js']}]});
  for (const viewMode of ['packages', 'projectFiles']) {
    h.project.setViewMode(viewMode);
    const child = await h.project.findFile(uri(childFile));
    assert.ok(child, `nested child should remain findable in ${viewMode}`);
    assert.equal(h.project.getParent(child).resourceUri.fsPath, parentFile);
    assert.equal((await h.project.getChildren(h.project.getParent(child)))[0].id, child.id);
  }
});

test('Members turns Java files with type symbols into navigable class, field and method nodes', async t => {
  const h = await host(t);
  const original = h.vscode.commands.executeCommand;
  const range = line => ({ start: { line, character: 2 }, end: { line, character: 9 } });
  const field = { name: 'name', detail: 'String', kind: 7, selectionRange: range(2), children: [] };
  const method = { name: 'run()', detail: 'void', kind: 5, selectionRange: range(4), children: [] };
  const type = { name: 'Service', detail: '', kind: 4, selectionRange: range(0), children: [field, method] };
  h.vscode.commands.executeCommand = async (id, ...args) => id === 'vscode.executeDocumentSymbolProvider'
    ? [{ name: 'com.example', kind: 3, selectionRange: range(0), children: [type] }]
    : original(id, ...args);
  const state = await h.commands.get(COMMANDS.optionState)();
  assert.ok(state.groups.appearance.some(row => row.id === 'members' && !row.checked));
  await h.commands.get(COMMANDS.applyOption)({ group: 'appearance', id: 'members',
    expectedViewMode: 'project', expectedChecked: false });
  assert.equal((await h.project.findFile(uri(h.file))).collapsibleState, h.vscode.TreeItemCollapsibleState.None,
    'a file remains a leaf while symbols are loading');
  await new Promise(resolve => setImmediate(resolve));
  const source = await h.project.findFile(uri(h.file));
  assert.equal(source.nodeKind, 'memberFile');
  const [classRow] = await h.project.getChildren(source);
  assert.equal(classRow.label, 'Service');
  const [fieldRow, methodRow] = await h.project.getChildren(classRow);
  assert.deepEqual([fieldRow.label, methodRow.label], ['name', 'run()']);
  assert.equal(methodRow.command.arguments[0].fsPath, h.file);
  assert.deepEqual(methodRow.command.arguments[1], { selection: range(4) });
  assert.equal(methodRow.contextValue, 'rocketbrain.project.member');
  h.project.setOption('members', false);
  assert.equal((await h.project.findFile(uri(h.file))).collapsibleState, h.vscode.TreeItemCollapsibleState.None);
});

test('Members ignores delayed symbols after the option is turned off', async t => {
  const h = await host(t);
  let resolveSymbols;
  const original = h.vscode.commands.executeCommand;
  h.vscode.commands.executeCommand = (id, ...args) => id === 'vscode.executeDocumentSymbolProvider'
    ? new Promise(resolve => { resolveSymbols = resolve; }) : original(id, ...args);
  h.project.setOption('members', true);
  await h.project.findFile(uri(h.file));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(typeof resolveSymbols, 'function');
  h.project.setOption('members', false);
  resolveSymbols([{ name: 'Service', kind: 4,
    selectionRange: { start: { line: 0, character: 0 }, end: { line: 0, character: 7 } }, children: [] }]);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal((await h.project.findFile(uri(h.file))).nodeKind, undefined);
});

test('Library Contents reveals imported JAR packages only in Packages view', async t => {
  const h = await host(t);
  const jar = path.join(h.root, 'example.jar');
  await writeStoredJar(jar, ['org/example/Service.class', 'org/example/README.txt', 'META-INF/MANIFEST.MF']);
  h.project.setImportedProjects(() => [{ libraries: [{ path: jar, kind: 'classpath' }] }]);
  h.project.setViewMode('packages');
  assert.equal((await h.project.getChildren()).some(row => row.label === 'Libraries'), false);
  const state = await h.commands.get(COMMANDS.optionState)();
  assert.ok(state.groups.appearance.some(row => row.id === 'libraryContents' && !row.checked));
  await h.commands.get(COMMANDS.applyOption)({ group: 'appearance', id: 'libraryContents',
    expectedViewMode: 'packages', expectedChecked: false });
  const libraries = (await h.project.getChildren()).find(row => row.label === 'Libraries');
  const [archive] = await h.project.getChildren(libraries);
  assert.equal(archive.label, 'example.jar');
  assert.equal(archive.collapsibleState, h.vscode.TreeItemCollapsibleState.Collapsed);
  const org = (await h.project.getChildren(archive)).find(row => row.label === 'org');
  const example = (await h.project.getChildren(org)).find(row => row.label === 'example');
  assert.deepEqual((await h.project.getChildren(example)).map(row => row.label), ['README.txt', 'Service.class']);
  const classEntry = (await h.project.getChildren(example))[1];
  assert.equal(classEntry.command.command, COMMANDS.openLibraryEntry);
  assert.equal(classEntry.command.arguments[0], classEntry);
  assert.equal(typeof classEntry.libraryIdentity, 'string');
  const routed = [];
  h.commands.set('rocketbrain.java.openProjectLibraryClass', request => { routed.push(request); return request; });
  await h.commands.get(COMMANDS.openLibraryEntry)(classEntry);
  assert.deepEqual(routed, [{ libraryPath: jar, classPath: 'org/example/Service.class',
    expectedIdentity: classEntry.libraryIdentity }]);
  h.projectView.activeItem = await h.project.findFile(uri(h.file));
  await h.commands.get(COMMANDS.openRight)(classEntry);
  assert.deepEqual(routed.at(-1), { libraryPath: jar, classPath: 'org/example/Service.class',
    expectedIdentity: classEntry.libraryIdentity, right: true },
  'the context action must open the clicked JAR class rather than the previously selected file');
  assert.equal(h.opened.length, 0);
  h.project.setOption('modules', true);
  assert.ok((await h.project.getChildren()).some(row => row.label === 'Libraries'),
    'module grouping must not hide an enabled Library Contents node');
  h.project.setViewMode('projectFiles');
  assert.equal((await h.project.getChildren()).some(row => row.label === 'Libraries'), false);
  h.project.setViewMode('project');
  assert.equal((await h.project.getChildren()).some(row => row.label === 'External Libraries'), true);
  h.project.setViewMode('packages');
  h.project.setOption('libraryContents', false);
  assert.equal((await h.project.getChildren()).some(row => row.label === 'Libraries'), false);
});

test('Library Contents expands imported class directories and refreshes changed JAR entries', async t => {
  const h = await host(t);
  const classes = path.join(h.root, 'classes');
  await fs.mkdir(path.join(classes, 'org', 'example'), { recursive: true });
  await fs.writeFile(path.join(classes, 'org', 'example', 'Service.class'), '');
  const jar = path.join(h.root, 'sample.jar');
  await writeStoredJar(jar, ['first/One.class']);
  h.project.setImportedProjects(() => [{ libraries: [
    { path: classes, kind: 'classpath' }, { path: jar, kind: 'classpath' }
  ] }]);
  h.project.setViewMode('packages');
  h.project.setOption('libraryContents', true);
  const libraries = (await h.project.getChildren()).find(row => row.label === 'Libraries');
  const roots = await h.project.getChildren(libraries);
  const directory = roots.find(row => row.label === 'classes');
  const org = (await h.project.getChildren(directory)).find(row => row.label === 'org');
  const example = (await h.project.getChildren(org)).find(row => row.label === 'example');
  assert.deepEqual((await h.project.getChildren(example)).map(row => row.label), ['Service.class']);
  const classEntry = (await h.project.getChildren(example))[0];
  assert.equal(classEntry.command.command, COMMANDS.openLibraryEntry);
  await fs.writeFile(path.join(classes, 'org', 'example', 'Service.java'), 'package org.example; class Service {}');
  await h.commands.get(COMMANDS.openLibraryEntry)(classEntry);
  assert.equal(h.opened.at(-1).document.uri.fsPath,
    path.join(classes, 'org', 'example', 'Service.java'));
  await fs.rm(path.join(classes, 'org', 'example', 'Service.java'));
  await h.commands.get(COMMANDS.openLibraryEntry)(classEntry);
  assert.match(h.errors.at(-1), /ENOENT|source/i);
  assert.equal(h.opened.length, 1, 'a class file without source is not opened as binary text');
  const archive = roots.find(row => row.label === 'sample.jar');
  assert.deepEqual((await h.project.getChildren(archive)).map(row => row.label), ['first']);
  await writeStoredJar(jar, ['second/Two.class', 'second/Three.class']);
  assert.deepEqual((await h.project.getChildren(archive)).map(row => row.label), ['second']);
});

test('Project Enter opens the selected file through the stable TreeView selection API', async t => {
  const h = await host(t);
  const file = await h.project.findFile(uri(h.file));
  h.projectView.activeItem = undefined;
  h.projectView.selection = [file];
  await h.treeSelection.fire({ selection: [file] });
  assert.equal(h.contextKeys.get('rocketbrain.project.fileSelected'), true);
  await h.commands.get(COMMANDS.open)();
  assert.equal(h.opened.length, 1, h.errors.join('; '));
  assert.equal(h.opened[0].document.uri.fsPath, h.file);
  assert.deepEqual(h.opened[0].options, { preview: false, preserveFocus: false });
  h.projectView.selection = [];
  await h.treeSelection.fire({ selection: [] });
  assert.equal(h.contextKeys.get('rocketbrain.project.fileSelected'), false);
});

// The tree as the editor keeps it: a refresh makes it forget every row, a row counts again when all rows of its folder were drawn, and it
// tells of a selection only when other rows are selected than before.
function editorRows(h) {
  const known = new Map();
  let selected = [];
  h.project.onDidChangeTreeData(row => { if (!row) void Promise.resolve().then(() => known.clear()); });
  const rowsOf = () => selected.map(id => known.get(id)).filter(Boolean);
  Object.defineProperty(h.projectView, 'selection', { get: rowsOf });
  Object.defineProperty(h.projectView, 'activeItem', { get: () => rowsOf()[0] });
  const draw = async (to, parent) => {
    const rows = await h.project.getChildren(parent);
    await Promise.all(rows.map(row => h.project.getTreeItem(row)));
    for (const row of rows) known.set(row.id, row);
    const next = rows.find(row => row.contextValue === 'rocketbrain.project.directory' && row.resourceUri.fsPath !== to && to.startsWith(row.resourceUri.fsPath + path.sep));
    if (next) await draw(to, next);
  };
  return { draw, select(...ids) { selected = ids; h.treeSelection.fire({ selection: rowsOf() }); } };
}

test('the keys of a selected row stay when the tree is refreshed twice before its rows are drawn again', async t => {
  const h = await host(t), editor = editorRows(h), key = 'rocketbrain.project.directorySelected', told = [];
  const execute = h.vscode.commands.executeCommand;
  h.vscode.commands.executeCommand = async (id, ...args) => { if (id === 'setContext' && args[0] === key) told.push(args[1]); return execute(id, ...args); };
  await editor.draw(h.packagePath);
  editor.select(uri(h.packagePath).toString());
  assert.deepEqual(told, [true]);
  // The second refresh finds no row. The rows are back a little later, and the editor says nothing of it.
  h.project.refresh(); await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(h.projectView.selection.length, 0);
  h.project.refresh(); await new Promise(resolve => setTimeout(resolve, 20));
  await editor.draw(h.packagePath);
  assert.equal(h.projectView.selection.length, 1);
  await new Promise(resolve => setTimeout(resolve, 700));
  assert.deepEqual(told, [true]);
  // A slow disk: the rows come after the selection was given up.
  h.project.refresh(); await Promise.resolve(); h.project.refresh();
  await new Promise(resolve => setTimeout(resolve, 700));
  assert.deepEqual(told, [true, false]);
  await editor.draw(h.packagePath); await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(told, [true, false, true]);
  // The folder is gone, and its row does not come back.
  await fs.rm(h.packagePath, { recursive: true });
  h.project.refresh(); await Promise.resolve(); h.project.refresh();
  await editor.draw(h.packagePath); await new Promise(resolve => setTimeout(resolve, 700));
  assert.deepEqual(told, [true, false, true, false]);
  // A selection that is told before its row is drawn counts from the moment the row is there.
  h.project.refresh(); await Promise.resolve();
  editor.select(uri(h.source).toString());
  assert.equal(h.contextKeys.get(key), false);
  await editor.draw(h.source); await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.contextKeys.get(key), true);
  assert.deepEqual(h.errors, []);
});

test('a double-click opens a Project file, and a click alone only when the user asks for it', async t => {
  const h = await host(t);
  const file = await h.project.findFile(uri(h.file));
  // Code OSS calls the row's command once for a double-click (workbench.list.openMode is doubleClick in Rocketbrain).
  await h.commands.get(COMMANDS.activate)(uri(h.file));
  assert.equal(h.opened.length, 1, h.errors.join('; '));
  assert.deepEqual(h.opened[0].options, { preview: false, preserveFocus: false });
  // With singleClick in the user's settings each click is a call, and two of them are a double-click.
  h.vscode.workspace.getConfiguration = section => ({ get: key => section === 'workbench.list' && key === 'openMode' ? 'singleClick' : undefined });
  const other = path.join(path.dirname(h.file), 'Other.java');
  await fs.writeFile(other, 'class Other {}'); h.project.refresh();
  await h.commands.get(COMMANDS.activate)(uri(other));
  assert.equal(h.opened.length, 1, 'the first click only selects');
  await h.commands.get(COMMANDS.activate)(uri(other));
  assert.equal(h.opened.length, 2, h.errors.join('; '));
  delete h.vscode.workspace.getConfiguration;
  // Open Files with Single Click: the row under the click or the arrow keys opens and the tree keeps the focus
  // (orig-idea/project-single-click-on-0287.png).
  h.projectView.activeItem = file;
  await h.commands.get(COMMANDS.followRow)();
  assert.equal(h.opened.length, 2, 'off until the option is chosen');
  h.project.setOption('openSingleClick', true);
  await h.activeItems.fire();
  assert.equal(h.contextKeys.get('rocketbrain.project.openSingleClick'), true);
  await h.commands.get(COMMANDS.followRow)();
  assert.equal(h.opened.at(-1).document.uri.fsPath, h.file);
  assert.deepEqual(h.opened.at(-1).options, { preview: false, preserveFocus: true });
  const folder = await h.project.findPath(uri(path.dirname(h.file))), count = h.opened.length;
  h.projectView.activeItem = folder;
  await h.commands.get(COMMANDS.followRow)();
  assert.equal(h.opened.length, count, 'a folder is only selected');
});

test('Open Files scope tracks editor tabs and Space requests a transient popup without opening a tab', async t => {
  const h = await host(t);
  h.project.setViewMode('openFiles');
  // Open Files keeps the folders on the way to each open file (orig-idea/project-view-openfiles-0284.png).
  let [row] = await h.project.getChildren();
  const labels = [row.label];
  while (row.contextValue !== 'rocketbrain.project.file') { [row] = await h.project.getChildren(row); labels.push(row.label); }
  assert.deepEqual(labels, ['Fixture', 'src', 'main', 'java', 'com', 'example', 'Service.java']);
  const file = row;
  h.projectView.activeItem = file;
  await h.commands.get(COMMANDS.preview)(file);
  assert.equal(h.opened.length, 0);
  assert.equal(h.previews.length, 1);
  assert.equal(h.previews[0].payload.text, 'package com.example; class Service {}');
  assert.ok(h.previews[0].payload.title.endsWith('Service.java'));
  assert.equal(h.webviewCalls(), 0);
  assert.equal(h.vscode.window.tabGroups.all[0].tabs.length, 1);
  assert.equal(h.quickPicks.length, 0);
  await h.previews[0].send('close');
  assert.equal(h.previews[0].disposed, true);
  assert.equal(h.opened.length, 0);
  await h.commands.get(COMMANDS.activate)(uri(h.file));
  assert.equal(h.opened.length, 1);
  h.vscode.window.tabGroups.all[0].tabs = [];
  h.tabs.fire();
  assert.deepEqual(await h.project.getChildren(), []);
});

test('Preview Open in Editor and preview-tab double click have separate results', async t => {
  const h = await host(t);
  const file = await h.project.findFile(uri(h.file));
  await h.commands.get(COMMANDS.preview)(file);
  await h.previews[0].send('open');
  assert.equal(h.previews[0].disposed, true);
  assert.equal(h.opened.length, 1, h.errors.join('; '));
  assert.deepEqual(h.opened[0].options, { preview: false, preserveFocus: false });
  h.project.setOption('previewTab', true);
  h.projectView.activeItem = file;
  await h.commands.get(COMMANDS.followRow)();
  assert.deepEqual(h.opened.at(-1).options, { preview: true, preserveFocus: true });
  await h.commands.get(COMMANDS.activate)(uri(h.file));
  assert.deepEqual(h.opened.at(-1).options, { preview: false, preserveFocus: false });
  h.selection.push(items => items.find(item => item.name === 'openSingleClick'));
  await h.commands.get(COMMANDS.options)();
  assert.equal(h.quickPicks.at(-1).items.some(item => item.name === 'openSingleClick'), false);
});

test('Space reuses the preview and a changed Project selection closes it', async t => {
  const h = await host(t);
  const file = await h.project.findFile(uri(h.file));
  h.projectView.activeItem = file;
  await h.commands.get(COMMANDS.preview)(file);
  const firstToken = h.previews[0].payload.token;
  await h.commands.get(COMMANDS.preview)(file);
  assert.equal(h.previews.length, 1);
  assert.equal(h.previews[0].reveals, 1);
  assert.equal(h.webviewCalls(), 0);
  assert.equal(await h.commands.get(COMMANDS.previewDismissed)({ key: uri(h.file).toString(), token: firstToken }), false,
    'an older popup dismissal must not invalidate the current preview');
  const [workspace] = await h.project.getChildren();
  h.projectView.activeItem = workspace;
  await h.activeItems.fire();
  assert.equal(h.previews[0].disposed, true);
  assert.equal(h.opened.length, 0);
});

test('Preview shows the full small file and closes when the Project tool window hides', async t => {
  const h = await host(t);
  await fs.writeFile(h.file, Array.from({ length: 140 }, (_, index) => `line ${index + 1}`).join('\n'));
  const file = await h.project.findFile(uri(h.file));
  h.projectView.activeItem = file;
  await h.commands.get(COMMANDS.preview)(file);
  assert.equal(h.previews[0].payload.text.split('\n').length, 140);
  assert.equal(h.previews[0].payload.text.split('\n').at(-1), 'line 140');
  h.projectView.visible = false;
  await h.visibility.fire(false);
  assert.equal(h.previews[0].disposed, true);
  assert.equal(h.opened.length, 0);
});

test('Preview passes exact text to the native popup and never creates a Webview', async t => {
  const h = await host(t);
  const source = 'class Service { String x = "<script>bad()</script>"; }\n// second line';
  await fs.writeFile(h.file, source);
  const file = await h.project.findFile(uri(h.file));
  await h.commands.get(COMMANDS.preview)(file);
  assert.equal(h.previews[0].payload.text, source);
  assert.equal(h.webviewCalls(), 0);
  assert.equal(h.opened.length, 0);
});

test('Always Select Opened File reveals only the current editor', async t => {
  const h = await host(t);
  h.project.setOption('alwaysSelectOpenedFile', true);
  const document = { uri: uri(h.file), isClosed: false };
  const editor = { document };
  h.vscode.window.activeTextEditor = editor;
  await h.activeEditors.fire(editor);
  assert.equal(h.projectView.reveals.at(-1).item.resourceUri.fsPath, h.file);
  assert.deepEqual(h.projectView.reveals.at(-1).options, { select: true, focus: false });
});

test('Module… of the New list opens the New Module window at the chosen folder', async t => {
  const h = await host(t), calls = [], execute = h.vscode.commands.executeCommand;
  h.vscode.commands.executeCommand = async (id, ...args) => id === 'rocketbrain.desktop.newModuleDialog' ? (calls.push(args), 'opened') : execute(id, ...args);
  assert.equal(await h.controller.newModule(path.join(h.root, 'src')), 'opened');
  assert.deepEqual(calls[0], [path.join(h.root, 'src')]);
  // New Module of Project Structure: the project's own folder.
  await h.commands.get(COMMANDS.newModule)();
  assert.deepEqual(calls[1], [h.root]);
});

test('a stale active file does not open or appear in the workspace', async t => {
  const h = await host(t);
  const stale = uri(path.join(h.root, 'missing.java'));
  await h.commands.get(COMMANDS.activate)(stale);
  assert.match(h.errors.at(-1), /no longer in this view/);
  assert.equal((await fs.readdir(h.root)).includes('missing.java'), false);
});

test('Packages view honors imported nonstandard source roots before directory fallback', async t => {
  const h = await host(t);
  const custom = path.join(h.root, 'generated', 'sources');
  await fs.mkdir(custom, { recursive: true });
  await fs.writeFile(path.join(custom, 'Generated.java'), 'class Generated {}');
  h.project.setSourceRoots(() => [{ path: custom, unavailable: false }]);
  h.project.setViewMode('packages');
  const roots = await h.project.getChildren();
  assert.deepEqual(roots.map(item => item.resourceUri.fsPath), [custom]);
  assert.equal((await h.project.findFile(uri(path.join(custom, 'Generated.java')))).label, 'Generated.java');
});

test('excluded directory option changes only Project view and refuses invalid stored choices', async t => {
  const h = await host(t);
  const [workspace] = await h.project.getChildren();
  assert.equal((await h.project.getChildren(workspace)).some(item => item.label === 'target'), false);
  h.project.setOption('excludedFiles', true);
  assert.equal((await h.project.getChildren(workspace)).some(item => item.label === 'target'), true);
  h.project.setViewMode('projectFiles');
  const [scopeRoot] = await h.project.getChildren();
  assert.equal((await h.project.getChildren(scopeRoot)).some(item => item.label === 'target'), false);
  h.project.restoreState({ viewMode: 'foreign', options: { sortBy: 'invalid', modules: 'yes' } });
  assert.equal(h.project.viewMode, 'project');
  assert.equal(h.project.options.sortBy, 'name');
  assert.equal(h.project.options.modules, false);
});

test('Project view bridge selects and cycles the same persisted view used by the tree', async t => {
  const h = await host(t);
  assert.equal(await h.commands.get(COMMANDS.getView)(), 'project');
  assert.equal(await h.commands.get(COMMANDS.selectView)('projectFiles'), 'projectFiles');
  assert.equal(h.project.viewMode, 'projectFiles');
  assert.equal(h.stored.get('rocketbrain.project.window.v1').viewMode, 'projectFiles');
  assert.equal(h.viewUpdates.at(-1), 'projectFiles');
  assert.equal(await h.commands.get(COMMANDS.nextView)(), 'production');
  assert.equal(await h.commands.get(COMMANDS.previousView)(), 'projectFiles');
  assert.equal(await h.commands.get(COMMANDS.selectView)('invalid'), null);
  assert.equal(h.project.viewMode, 'projectFiles');
  assert.equal(h.viewUpdates.at(-1), 'projectFiles');
});

test('Project title, item menu and navigation keys stay in the IntelliJ Project view', () => {
  const manifest = require('../package.json');
  assert.ok(manifest.activationEvents.includes('onCommand:rocketbrain.project.revealUri'));
  assert.ok(manifest.activationEvents.includes('onCommand:rocketbrain.project.optionState'));
  assert.ok(manifest.activationEvents.includes('onCommand:rocketbrain.project.applyOption'));
  assert.ok(manifest.activationEvents.includes('onCommand:rocketbrain.project.fileNestingState'));
  assert.ok(manifest.activationEvents.includes('onCommand:rocketbrain.project.saveFileNesting'));
  const registered = new Set(manifest.contributes.commands.map(item => item.command));
  for (const id of Object.values(COMMANDS).filter(id => ![COMMANDS.previewOpen, COMMANDS.previewDismissed,
    COMMANDS.selectView, COMMANDS.getView, COMMANDS.scopeState, COMMANDS.newModule,
    COMMANDS.optionState, COMMANDS.applyOption, COMMANDS.fileNestingState, COMMANDS.saveFileNesting,
    COMMANDS.fileTypesState, COMMANDS.fileTypesReplace,
    COMMANDS.revealUri].includes(id))) {
    assert.ok(registered.has(id), `${id} is missing from commands`);
  }
  const menus = manifest.contributes.menus;
  const title = menus['view/title'].filter(item => item.command?.startsWith('rocketbrain.project.'));
  // IntelliJ IDEA 2026.3's Project header: New File or Directory…, Select Opened File, Expand Selected, then Collapse All
  // (the tree view's own), Options and Hide (the workbench's). The view choice is the header title's list.
  assert.deepEqual(title.map(item => item.command), ['rocketbrain.project.newFileOrDirectory', 'rocketbrain.project.selectOpenedFile',
    'rocketbrain.project.expandSelected']);
  assert.deepEqual(title.map(item => item.group), ['navigation@1', 'navigation@2', 'navigation@3']);
  assert.ok(!menus['view/title'].some(item => /view == rocketbrain\.project\b/.test(item.when ?? '') &&
    !item.command.startsWith('rocketbrain.project.')), 'no other buttons or More Actions rows');
  assert.ok(title.every(item => item.when.includes('view == rocketbrain.project') &&
    item.when.includes('rocketbrain.workspaceMode == intellij')));
  const items = menus['view/item/context'].filter(item => item.command?.startsWith('rocketbrain.project.'));
  assert.ok(items.some(item => item.command === COMMANDS.newItem && item.when.includes('viewItem =~ /^rocketbrain\\.project\\.directory/')));
  assert.ok(items.some(item => item.command === COMMANDS.preview && item.when.includes('viewItem =~ /^rocketbrain\\.project\\.file/')));
  const keys = new Map(manifest.contributes.keybindings.filter(item => Object.values(COMMANDS).includes(item.command))
    .map(item => [item.command, item]));
  for (const [command, key] of [[COMMANDS.previousView, 'alt+left'], [COMMANDS.nextView, 'alt+right'],
    [COMMANDS.preview, 'space'], [COMMANDS.open, 'enter'], [COMMANDS.openRight, 'shift+enter'],
    [COMMANDS.newItem, 'alt+insert']]) {
    assert.equal(keys.get(command)?.key, key);
    assert.match(keys.get(command).when, /focusedView == rocketbrain\.project && listFocus && .*?!inputFocus/);
    assert.match(keys.get(command).when, /rocketbrain\.workspaceMode == intellij/);
  }
  for (const id of [COMMANDS.previousView, COMMANDS.nextView]) {
    assert.doesNotMatch(keys.get(id).when, /groupTabs/, 'the keys also work with Group Tabs');
  }
  const viewList = manifest.contributes.keybindings.find(item =>
    item.command === 'rocketbrain.desktop.showProjectViewList');
  assert.equal(viewList.key, 'alt+down');
  assert.doesNotMatch(viewList.when, /groupTabs/);
});

test('Production, Tests and Markdown keep the folders on the way to their files and an empty view links back to Project', async t => {
  const h = await host(t);
  const testFolder = path.join(h.root, 'src', 'test', 'java', 'com', 'example');
  await fs.mkdir(testFolder, { recursive: true });
  await fs.writeFile(path.join(testFolder, 'ServiceTest.java'), 'class ServiceTest {}');
  await fs.mkdir(path.join(h.root, 'docs', 'empty'), { recursive: true });
  await fs.writeFile(path.join(h.root, 'docs', 'guide.md'), '# Guide');
  await fs.writeFile(path.join(h.root, 'README.md'), '# Fixture');
  await fs.writeFile(path.join(h.root, 'pom.xml'), '<project/>');
  const tree = async (row, depth = 0) => {
    const rows = await h.project.getChildren(row);
    const lines = [];
    for (const child of rows) {
      lines.push('  '.repeat(depth) + child.label);
      if (child.collapsibleState) lines.push(...await tree(child, depth + 1));
    }
    return lines;
  };
  assert.equal(await h.commands.get(COMMANDS.selectView)('production'), 'production');
  assert.deepEqual(await tree(), ['Fixture', '  src', '    main', '      java', '        com', '          example',
    '            Service.java']);
  assert.equal(h.contextKeys.get('rocketbrain.project.emptyView'), false);
  assert.equal(await h.commands.get(COMMANDS.selectView)('tests'), 'tests');
  assert.deepEqual(await tree(), ['Fixture', '  src', '    test', '      java', '        com', '          example',
    '            ServiceTest.java']);
  assert.equal(await h.commands.get(COMMANDS.selectView)('markdown'), 'markdown');
  assert.deepEqual(await tree(), ['Fixture', '  docs', '    guide.md', '  README.md']);
  await fs.rm(path.join(h.root, 'src', 'test'), { recursive: true });
  assert.equal(await h.commands.get(COMMANDS.selectView)('tests'), 'tests');
  assert.deepEqual(await h.project.getChildren(), []);
  assert.equal(h.contextKeys.get('rocketbrain.project.emptyView'), true);
  // The view's link switches back to Project, as the original's link does (orig-idea/project-view-show-all-0284.png).
  const welcome = require('../package.json').contributes.viewsWelcome.find(entry => entry.view === 'rocketbrain.project');
  assert.equal(welcome.when, 'rocketbrain.project.emptyView');
  const link = /\[Show all project files\]\(command:([^?]+)\?([^)]+)\)/u.exec(welcome.contents);
  assert.equal(link[1], COMMANDS.selectView);
  assert.equal(await h.commands.get(link[1])(...JSON.parse(decodeURIComponent(link[2]))), 'project');
  assert.equal((await h.project.getChildren())[0].label, 'Fixture');
  assert.equal(h.contextKeys.get('rocketbrain.project.emptyView'), false);
});

test('Production and Tests follow the imported source roots', async t => {
  const h = await host(t);
  const generated = path.join(h.root, 'gen');
  await fs.mkdir(generated);
  await fs.writeFile(path.join(generated, 'Made.java'), 'class Made {}');
  const project = new ProjectTree(h.vscode, { sourceRoots: () => [
    { path: generated, scope: 'main' }, { path: h.source, scope: 'test' }] });
  project.setViewMode('production');
  const [workspace] = await project.getChildren();
  assert.deepEqual((await project.getChildren(workspace)).map(row => row.label), ['gen']);
  project.setViewMode('tests');
  assert.deepEqual((await project.getChildren(workspace)).map(row => row.label), ['src']);
  assert.equal((await project.findFile(uri(h.file))).resourceUri.fsPath, h.file);
});

test('Scratches and Consoles lists the scratch and console folders at the top of its own view', async t => {
  const h = await host(t);
  const scratchPath = path.join(h.root, 'scratch.sql');
  await fs.writeFile(scratchPath, 'SELECT 1;');
  const scratchFolder = { kind: 'scratches', id: 'scratches', label: 'Scratch Files', collapsibleState: 1 };
  const consoleFolder = { kind: 'consoles', id: 'consoles', label: 'Database Consoles', collapsibleState: 1 };
  const scratch = { kind: 'file', id: uri(scratchPath).toString(), label: 'scratch.sql',
    resourceUri: uri(scratchPath), contextValue: 'rocketbrain.dbFiles.file' };
  h.project.setSpecialFilesProvider({ onDidChangeTreeData: () => ({ dispose() {} }),
    getChildren: async parent => parent.kind === 'special' ? [scratchFolder, consoleFolder] :
      parent.kind === 'scratches' ? [scratch] : [] });
  h.project.setOption('scratchesAndConsoles', false);
  assert.equal((await h.project.getChildren()).some(row => row.label === 'Scratches and Consoles'), false);
  assert.equal(await h.commands.get(COMMANDS.selectView)('scratches'), 'scratches');
  const rows = await h.project.getChildren();
  assert.deepEqual(rows.map(row => row.label), ['Scratch Files', 'Database Consoles']);
  assert.equal(h.project.getParent(rows[0]), undefined);
  const [scratchItem] = await h.project.getChildren(rows[0]);
  assert.equal(scratchItem.label, 'scratch.sql');
  assert.equal(h.project.getParent(scratchItem), rows[0]);
  h.projectView.activeItem = scratchItem;
  await h.activeItems.fire();
  assert.equal(h.contextKeys.get('rocketbrain.project.specialFileSelected'), true);
  await h.commands.get(COMMANDS.openSpecial)(scratchItem);
  assert.equal(h.opened.at(-1).document.uri.fsPath, scratchPath);
  assert.equal(await h.commands.get(COMMANDS.selectView)('projectFiles'), 'projectFiles');
  assert.equal(await h.commands.get(COMMANDS.openSpecial)(scratchItem), null);
  assert.match(h.errors.at(-1), /current scratch file or database console/);
});

test('Project special files receive keyboard selection and open/rename/delete through their own commands', async t => {
  const h = await host(t);
  const scratchPath = path.join(h.root, 'scratch.sql');
  const consolePath = path.join(h.root, 'query.sql');
  await fs.writeFile(scratchPath, 'SELECT 1;');
  await fs.writeFile(consolePath, 'SELECT 2;');
  const calls = [];
  const source = { kind: 'consoleSource', id: 'source-1', label: 'Local' };
  const scratchFolder = { kind: 'scratches', id: 'scratches', label: 'Scratch Files' };
  const consoleFolder = { kind: 'consoles', id: 'consoles', label: 'Database Consoles' };
  const scratch = { kind: 'file', id: uri(scratchPath).toString(), label: 'scratch.sql',
    resourceUri: uri(scratchPath), contextValue: 'rocketbrain.dbFiles.file' };
  const consoleFile = { kind: 'console', id: uri(consolePath).toString(), label: 'query.sql',
    resourceUri: uri(consolePath), profileId: 'source-1', contextValue: 'rocketbrain.dbFiles.console' };
  h.project.setSpecialFilesProvider({
    onDidChangeTreeData: () => ({ dispose() {} }),
    getChildren: async parent => parent.kind === 'special' ? [scratchFolder, consoleFolder] :
      parent.kind === 'scratches' ? [scratch] : parent.kind === 'consoles' ? [source] :
        parent.kind === 'consoleSource' ? [consoleFile] : []
  });
  for (const id of ['rocketbrain.db.files.openConsole', 'rocketbrain.db.files.renameConsole',
    'rocketbrain.db.files.deleteConsole']) h.commands.set(id, (...args) => { calls.push({ id, args }); return true; });
  const root = (await h.project.getChildren()).at(-1);
  const [scratches, consoles] = await h.project.getChildren(root);
  const [scratchItem] = await h.project.getChildren(scratches);
  h.projectView.activeItem = scratchItem;
  await h.activeItems.fire();
  assert.equal(h.contextKeys.get('rocketbrain.project.specialFileSelected'), true);
  assert.equal(h.contextKeys.get('rocketbrain.project.fileSelected'), false);
  await h.commands.get(COMMANDS.activateSpecial)(scratchItem);
  assert.equal(h.opened.length, 1, 'the double-click opens the file');
  const openedBeforePreview = h.opened.length;
  await h.commands.get(COMMANDS.previewSpecial)();
  assert.equal(h.previews.at(-1).payload.text, 'SELECT 1;');
  assert.equal(h.opened.length, openedBeforePreview, 'Space uses the transient preview instead of an editor tab');
  await h.commands.get(COMMANDS.openSpecialRight)();
  assert.equal(h.opened.at(-1).options.viewColumn, 2);
  const [sourceItem] = await h.project.getChildren(consoles);
  const [consoleItem] = await h.project.getChildren(sourceItem);
  h.projectView.selection = [scratchItem, consoleItem];
  await h.activeItems.fire();
  assert.equal(h.contextKeys.get('rocketbrain.project.comparableSelection'), false,
    'special files cannot trigger workspace-only Compare');
  h.projectView.activeItem = consoleItem;
  await h.activeItems.fire();
  assert.equal(h.contextKeys.get('rocketbrain.project.specialConsoleSelected'), true);
  const beforePreviewCalls = calls.length;
  await h.commands.get(COMMANDS.previewSpecial)();
  assert.equal(h.previews.at(-1).payload.text, 'SELECT 2;');
  assert.equal(calls.length, beforePreviewCalls, 'console Space never starts a database connection');
  await h.commands.get(COMMANDS.openSpecial)();
  await h.commands.get(COMMANDS.renameSpecialConsole)();
  await h.commands.get(COMMANDS.deleteSpecialConsole)();
  assert.deepEqual(calls.map(call => call.id), ['rocketbrain.db.files.openConsole',
    'rocketbrain.db.files.renameConsole', 'rocketbrain.db.files.deleteConsole']);
  assert.ok(calls.every(call => call.args[0].resourceUri.toString() === uri(consolePath).toString()));
  h.project.setOption('scratchesAndConsoles', false);
  assert.equal(await h.commands.get(COMMANDS.openSpecial)(consoleItem), null);
  assert.match(h.errors.at(-1), /current scratch file or database console/);
});

test('Project special New chooses scratch or console actions from the selected folder', async t => {
  const h = await host(t);
  const calls = [];
  const folder = { kind: 'scratches', id: 'scratches', label: 'Scratch Files',
    contextValue: 'rocketbrain.dbFiles.scratches' };
  const consoles = { kind: 'consoles', id: 'consoles', label: 'Database Consoles',
    contextValue: 'rocketbrain.dbFiles.consoles' };
  h.project.setSpecialFilesProvider({ onDidChangeTreeData: () => ({ dispose() {} }),
    getChildren: async parent => parent.kind === 'special' ? [folder, consoles] : [] });
  h.commands.set('rocketbrain.java.openScratch', item => { calls.push(['java', item]); });
  h.commands.set('rocketbrain.db.files.newConsole', item => { calls.push(['console', item]); });
  const special = (await h.project.getChildren()).at(-1);
  const [scratchNode, consoleNode] = await h.project.getChildren(special);
  h.projectView.activeItem = scratchNode;
  await h.activeItems.fire();
  assert.equal(h.contextKeys.get('rocketbrain.project.specialFolderSelected'), true);
  h.selection.push(items => items.find(row => row.label === 'Java Scratch File'));
  await h.commands.get(COMMANDS.newSpecial)();
  h.projectView.activeItem = consoleNode;
  h.selection.push(items => items.find(row => row.label === 'Query Console'));
  await h.commands.get(COMMANDS.newSpecial)();
  assert.deepEqual(calls.map(row => row[0]), ['java', 'console']);
  assert.equal(calls[1][1].kind, 'consoles');
});

test('Project special menus and keys are scoped to IntelliJ Project items', () => {
  const manifest = require('../package.json');
  const menu = manifest.contributes.menus['view/item/context'];
  const keybindings = manifest.contributes.keybindings;
  const commands = new Map(manifest.contributes.commands.map(row => [row.command, row]));
  for (const id of ['rocketbrain.db.files.newScratch', 'rocketbrain.db.files.newConsole',
    'rocketbrain.db.files.openConsole', 'rocketbrain.db.files.renameConsole',
    'rocketbrain.db.files.deleteConsole']) {
    assert.match(commands.get(id).enablement, /rocketbrain.workspaceMode == intellij/);
    assert.ok(menu.some(row => row.command === id || row.command?.startsWith('rocketbrain.project.') &&
      row.when?.includes('viewItem == rocketbrain.dbFiles.console')));
  }
  const project = id => menu.find(row => row.command === id &&
    row.when.includes('view == rocketbrain.project'));
  // A Files row whose file type is overridden is "rocketbrain.dbFiles.file.typed" (docs/desktop-04030-files-override-file-type.md).
  assert.ok(project(COMMANDS.openSpecial).when.includes(String.raw`viewItem =~ /^rocketbrain\.dbFiles\.file(\.typed)?$/`));
  assert.match(project(COMMANDS.renameSpecialConsole).when, /rocketbrain.dbFiles.console/);
  assert.match(project(COMMANDS.deleteSpecialConsole).when, /rocketbrain.dbFiles.console/);
  for (const [key, command] of [['enter', COMMANDS.openSpecial], ['space', COMMANDS.previewSpecial],
    ['shift+enter', COMMANDS.openSpecialRight], ['shift+f6', COMMANDS.renameSpecialConsole],
    ['delete', COMMANDS.deleteSpecialConsole], ['alt+insert', COMMANDS.newSpecial]]) {
    assert.ok(keybindings.some(row => row.key === key && row.command === command &&
      row.when.includes('focusedView == rocketbrain.project')));
  }
  for (const id of [COMMANDS.context, 'rocketbrain.java.importProject']) assert.ok(project(id).when.includes('viewItem =~ /^rocketbrain\\.project\\.file/'));
  assert.match(project(COMMANDS.newSpecial).when, /rocketbrain.dbFiles.scratches/);
  assert.match(project(COMMANDS.duplicateSpecialConsole).when, /rocketbrain.dbFiles.console/);
  assert.match(project(COMMANDS.moveSpecialConsole).when, /rocketbrain.dbFiles.console/);
  assert.match(project(COMMANDS.compareSelected).when, /rocketbrain.project.comparableSelection/);
});

test('Project QuickPick option rolls back when saving fails', async t => {
  const h = await host(t);
  h.context.workspaceState.update = async () => { throw Error('Cannot save Project state.'); };
  h.selection.push(items => items.find(item => item.name === 'scratchesAndConsoles'));
  assert.equal(await h.commands.get(COMMANDS.options)('appearance'), null);
  assert.equal(h.project.options.scratchesAndConsoles, true);
  assert.match(h.errors.at(-1), /Cannot save Project state/);
});

test('Project discards pending special-file children after view or provider changes', async t => {
  const h = await host(t);
  let resolveRows;
  const provider = { onDidChangeTreeData: () => ({ dispose() {} }),
    getChildren: parent => parent.kind === 'special' ? [{ kind: 'scratches', label: 'Scratch Files' }] :
      new Promise(resolve => { resolveRows = resolve; }) };
  h.project.setSpecialFilesProvider(provider);
  const root = (await h.project.getChildren()).at(-1);
  const [scratches] = await h.project.getChildren(root);
  const pending = h.project.getChildren(scratches);
  h.project.setViewMode('packages');
  resolveRows([{ kind: 'file', label: 'stale.sql', resourceUri: uri(h.file) }]);
  assert.deepEqual(await pending, []);
  h.project.setViewMode('project');
  const current = (await h.project.getChildren()).at(-1);
  const [currentScratches] = await h.project.getChildren(current);
  const next = h.project.getChildren(currentScratches);
  h.project.setSpecialFilesProvider({ onDidChangeTreeData: () => ({ dispose() {} }),
    getChildren: async () => [] });
  resolveRows([{ kind: 'file', label: 'stale.sql', resourceUri: uri(h.file) }]);
  assert.deepEqual(await next, []);
});

test('Project context Compare Files opens the selected pair; Compare With cancellation is inert', async t => {
  const h = await host(t);
  const other = path.join(h.packagePath, 'Other.java');
  await fs.writeFile(other, 'class Other {}');
  const first = await h.project.findPath(uri(h.file)), second = await h.project.findPath(uri(other));
  h.projectView.activeItem = first;
  h.projectView.selection = [first, second];
  const native = [], execute = h.vscode.commands.executeCommand;
  h.vscode.commands.executeCommand = async (id, ...args) => {
    if (id === 'vscode.diff') { native.push(args); return true; }
    return execute(id, ...args);
  };
  h.selection.push(items => {
    assert.ok(items.some(item => item.label === 'Compare Files'));
    assert.ok(items.some(item => item.label === 'Compare With File…'));
    return items.find(item => item.label === 'Compare Files');
  });
  await h.commands.get(COMMANDS.context)(first);
  assert.deepEqual(native[0].slice(0, 2).map(value => value.fsPath), [h.file, other]);
  assert.equal(native[0][3].preview, false);

  h.vscode.window.showOpenDialog = async options => {
    assert.equal(options.canSelectFiles, true);
    return undefined;
  };
  h.selection.push(items => items.find(item => item.label === 'Compare With File…'));
  await h.commands.get(COMMANDS.context)(first);
  assert.equal(native.length, 1, 'cancelled picker must not open a diff');
  h.projectView.selection = [first];
  assert.equal(await h.commands.get(COMMANDS.compareSelected)(), null);
  assert.match(h.errors.at(-1), /exactly two/);
  assert.equal(native.length, 1);
});

test('Project unknown file opens file type modal, and its context item reopens the association', async t => {
  const h = await host(t);
  const file = path.join(h.root, 'unrecognized.zzcase');
  await fs.writeFile(file, 'fixture');
  const item = await h.project.findPath(uri(file));
  h.projectView.activeItem = item;
  let associations = {}, dialogs = 0;
  h.vscode.workspace.getConfiguration = section => {
    assert.equal(section, 'files');
    return { get: () => associations, inspect: () => ({ globalValue: associations }),
      async update(key, next) { assert.equal(key, 'associations'); associations = next; } };
  };
  h.vscode.languages = { async getLanguages() { return ['plaintext', 'java']; },
    async setTextDocumentLanguage(document, languageId) { document.languageId = languageId; return document; } };
  h.vscode.workspace.openTextDocument = async value => ({ uri: value, isClosed: false,
    languageId: 'plaintext', getText: () => 'fixture' });
  const execute = h.vscode.commands.executeCommand;
  h.vscode.commands.executeCommand = async (id, ...args) => {
    if (id === 'rocketbrain.desktop.promptForm') {
      dialogs++;
      assert.equal(args[0].title, 'Register New File Type Association');
      return dialogs === 1 ? { action: 'ok', values: { filePattern: '*.zzcase', openAs: 'ide', language: 'java' } } :
        { action: 'cancel', values: {} };
    }
    return execute(id, ...args);
  };
  await h.commands.get(COMMANDS.open)(item);
  assert.equal(dialogs, 1);
  assert.equal(associations['*.zzcase'], 'java');
  assert.equal(h.opened.at(-1).document.languageId, 'java');
  await h.commands.get(COMMANDS.open)(item);
  assert.equal(dialogs, 1, 'saved extension pattern must skip the unknown-type modal on reopen');
  h.selection.push(actions => {
    assert.ok(actions.some(action => action.label === 'Associate with File Type…'));
    return actions.find(action => action.label === 'Associate with File Type…');
  });
  await h.commands.get(COMMANDS.context)(item);
  assert.equal(dialogs, 2);
  assert.equal(associations['*.zzcase'], 'java', 'cancelling a manual change must keep the previous association');
});

test('Project file type dialog does not save after selection moves to another file', async t => {
  const h = await host(t);
  const file = path.join(h.root, 'stale.zzcase');
  await fs.writeFile(file, 'fixture');
  const selected = await h.project.findPath(uri(file));
  const other = await h.project.findPath(uri(h.file));
  h.projectView.activeItem = selected;
  let changes = 0;
  h.vscode.workspace.getConfiguration = () => ({ get: () => ({}), inspect: () => ({ globalValue: {} }),
    async update() { changes++; } });
  h.vscode.languages = { async getLanguages() { return ['plaintext', 'java']; },
    async setTextDocumentLanguage(document) { return document; } };
  h.vscode.workspace.openTextDocument = async value => ({ uri: value, isClosed: false,
    languageId: 'plaintext', getText: () => 'fixture' });
  const execute = h.vscode.commands.executeCommand;
  h.vscode.commands.executeCommand = async (id, ...args) => {
    if (id === 'rocketbrain.desktop.promptForm') {
      h.projectView.activeItem = other;
      return { action: 'ok', values: { filePattern: '*.zzcase', openAs: 'ide', language: 'java' } };
    }
    return execute(id, ...args);
  };
  assert.deepEqual(await h.commands.get(COMMANDS.open)(selected), { kind: 'cancelled' });
  assert.equal(changes, 0);
  assert.equal(h.opened.length, 0);
});

test('Project Compare Directories context opens top list, paired lower preview and guarded native file diff', async t => {
  const h = await host(t);
  const left = path.join(h.root, 'compare-left'), right = path.join(h.root, 'compare-right');
  await Promise.all([fs.mkdir(left), fs.mkdir(right)]);
  await Promise.all([fs.writeFile(path.join(left, 'value.txt'), 'old value'),
    fs.writeFile(path.join(right, 'value.txt'), 'new value')]);
  const first = await h.project.findPath(uri(left)), second = await h.project.findPath(uri(right));
  h.projectView.activeItem = first;
  h.projectView.selection = [first, second];
  const panels = [], native = [], execute = h.vscode.commands.executeCommand;
  h.vscode.commands.executeCommand = async (id, ...args) => {
    if (id === 'vscode.diff') { native.push(args); return true; }
    return execute(id, ...args);
  };
  h.vscode.window.createWebviewPanel = (kind, title, column, options) => {
    const posted = []; let receive, disposed;
    const panel = { kind, title, column, options, posted, closed: false,
      webview: { cspSource: 'vscode-webview:', html: '', postMessage: async message => { posted.push(message); return true; },
        onDidReceiveMessage: listener => { receive = listener; return { dispose() {} }; } },
      onDidDispose: listener => { disposed = listener; return { dispose() {} }; },
      send: message => receive(message),
      dispose() { this.closed = true; disposed?.(); } };
    panels.push(panel); return panel;
  };
  h.selection.push(items => items.find(item => item.label === 'Compare Directories'));
  await h.commands.get(COMMANDS.context)(first);
  const panel = panels[0];
  assert.equal(panel.kind, 'rocketbrain.directoryCompare');
  assert.match(panel.webview.html, /id="file-list"/);
  assert.match(panel.webview.html, /id="detail"/);
  await panel.send({ kind: 'ready' });
  const snapshot = panel.posted.at(-1);
  assert.equal(snapshot.value.rows[0].status, 'different');
  assert.equal(snapshot.value.rows[0].path, 'value.txt');
  await panel.send({ kind: 'preview', path: 'value.txt' });
  assert.deepEqual([panel.posted.at(-1).left.text, panel.posted.at(-1).right.text], ['old value', 'new value']);
  await panel.send({ kind: 'openDiff', path: 'value.txt' });
  assert.deepEqual(native[0].slice(0, 2).map(value => value.fsPath),
    [path.join(left, 'value.txt'), path.join(right, 'value.txt')]);
  await fs.writeFile(path.join(left, 'value.txt'), 'changed after snapshot');
  await panel.send({ kind: 'openDiff', path: 'value.txt' });
  assert.equal(native.length, 1);
  assert.match(panel.posted.at(-1).message, /changed/);
  await panel.send({ kind: 'close' });
  assert.equal(panel.closed, true);
});

test('Compare entries are placed in Project and editor contexts with Project-only Ctrl+D', () => {
  const manifest = require('../package.json');
  const items = manifest.contributes.menus['view/item/context'];
  for (const id of [COMMANDS.compareSelected, COMMANDS.compareWith, COMMANDS.compareFileWithEditor]) {
    assert.ok(items.some(item => item.command === id && item.when.includes('view == rocketbrain.project')));
  }
  assert.ok(manifest.contributes.menus['editor/context'].some(item =>
    item.command === COMMANDS.compareWithClipboard && item.when.includes('resourceScheme == file')));
  const key = manifest.contributes.keybindings.find(item => item.command === COMMANDS.compareSelected);
  assert.equal(key.key, 'ctrl+d');
  assert.match(key.when, /focusedView == rocketbrain\.project && listFocus && listMultiSelection/);
  const defaults = require('node:fs').readFileSync(require('node:path').join(__dirname,
    '..', 'desktop', 'keyboard-defaults.cjs'), 'utf8');
  assert.match(defaults, /'ctrl\+d', 'rocketbrain\.project\.compareSelected'.*focusedView == rocketbrain\.project/);
  // One chosen row: Compare With….
  assert.match(defaults, /'ctrl\+d', 'rocketbrain\.project\.compareWith'.*focusedView == rocketbrain\.project && listFocus && !listMultiSelection/);
  assert.match(manifest.contributes.keybindings.find(item => item.command === COMMANDS.compareWith && item.key === 'ctrl+d').when, /!listMultiSelection/);
  const workbench = require('node:fs').readFileSync(require('node:path').join(__dirname,
    '..', 'src', 'database-workbench.js'), 'utf8');
  assert.match(workbench, /createTreeView\('rocketbrain\.project', \{ treeDataProvider: project, canSelectMany: true,\s+showCollapseAll: true, \.\.\.desktop && \{ dragAndDropController: require\('\.\/project-files-vscode'\)\.createProjectDrag\(vscode\) \} \}\)/);
});

test('editor Compare with Clipboard and Open Blank Diff preserve empty-clipboard outcome', async t => {
  const h = await host(t);
  const native = [], execute = h.vscode.commands.executeCommand;
  h.vscode.commands.executeCommand = async (id, ...args) => {
    if (id.startsWith('workbench.files.action.compare')) { native.push([id, ...args]); return true; }
    return execute(id, ...args);
  };
  const info = [];
  h.vscode.window.showInformationMessage = async message => info.push(message);
  h.vscode.window.activeTextEditor = { document: { uri: uri(h.file) } };
  h.vscode.env = { clipboard: { readText: async () => '' } };
  await h.commands.get(COMMANDS.compareWithClipboard)();
  assert.match(info[0], /clipboard has no text/);
  assert.equal(native.length, 0);
  h.vscode.env.clipboard.readText = async () => 'copied text';
  await h.commands.get(COMMANDS.compareWithClipboard)();
  assert.equal(native[0][0], 'workbench.files.action.compareWithClipboard');
  await h.commands.get(COMMANDS.blankDiff)();
  assert.equal(native[1][0], 'workbench.files.action.compareNewUntitledTextFiles');
});

test('Project Ctrl+D route with two selected files dispatches the Project compare command', async t => {
  const h = await host(t);
  const secondPath = path.join(h.packagePath, 'Second.java');
  await fs.writeFile(secondPath, 'class Second {}');
  const first = await h.project.findPath(uri(h.file));
  const second = await h.project.findPath(uri(secondPath));
  h.projectView.activeItem = first;
  h.projectView.selection = [first, second];
  const binding = require('../package.json').contributes.keybindings.find(item =>
    item.key === 'ctrl+d' && item.when.includes('focusedView == rocketbrain.project'));
  assert.equal(binding.command, COMMANDS.compareSelected);
  assert.match(binding.when, /listMultiSelection/);
  const native = [], execute = h.vscode.commands.executeCommand;
  h.vscode.commands.executeCommand = async (id, ...args) => {
    if (id === 'vscode.diff') { native.push(args); return true; }
    return execute(id, ...args);
  };
  await h.commands.get(binding.command)();
  assert.deepEqual(native[0].slice(0, 2).map(value => value.fsPath), [h.file, secondPath]);
  assert.equal(h.quickPicks.length, 0);
  assert.equal(h.errors.length, 0);
});

test('Project header buttons: New File or Directory…, Select Opened File and Expand Selected act as in IntelliJ IDEA', async t => {
  const h = await host(t);
  const asked = [];
  h.commands.set(COMMANDS.newItem, row => { asked.push(row); });
  // A selected file: the New list is for its directory.
  const file = await h.project.findFile(uri(h.file));
  h.projectView.selection = [file];
  await h.commands.get('rocketbrain.project.newFileOrDirectory')();
  assert.equal(asked.at(-1).resourceUri.fsPath, path.dirname(h.file));
  // Nothing selected: the project folder.
  h.projectView.selection = [];
  await h.commands.get('rocketbrain.project.newFileOrDirectory')();
  assert.equal(asked.at(-1).resourceUri.fsPath, h.root);
  // Expand Selected opens selected rows that have children, three levels deep.
  const [workspace] = await h.project.getChildren();
  h.projectView.selection = [workspace, file];
  h.projectView.reveals.length = 0;
  await h.commands.get('rocketbrain.project.expandSelected')();
  assert.deepEqual(h.projectView.reveals.map(({ item, options }) => [item, options]),
    [[workspace, { select: false, focus: false, expand: 3 }]]);
  assert.deepEqual(h.errors, []);
});

test('Select Opened File selects the editor file in the Project tree without the Select In list', async () => {
  const { selectOpenedFileInProject } = require('../src/project-tree');
  const reveals = [], picks = [];
  const document = { uri: { scheme: 'file', fsPath: 'C:\\work\\App.java', toString: () => 'file:///c%3A/work/App.java' }, isClosed: false };
  const item = { id: 'app' };
  const vscode = { window: { activeTextEditor: { document }, showQuickPick: async (...args) => { picks.push(args); } },
    workspace: { getWorkspaceFolder: () => ({ uri: { fsPath: 'C:\\work' } }) } };
  const project = { findFile: async uri => uri === document.uri ? item : undefined };
  const projectView = { visible: true, reveal: async (...args) => { reveals.push(args); } };
  await selectOpenedFileInProject(vscode, project, projectView)();
  assert.deepEqual(reveals, [[item, { select: true, focus: true }]]);
  assert.deepEqual(picks, []);
  vscode.window.activeTextEditor = undefined;
  await selectOpenedFileInProject(vscode, project, projectView)();
  assert.equal(reveals.length, 1, 'no editor file, nothing to select');
});

test('a tab that is only chosen, pinned or changed leaves Open Files as it is, and the menus hear only what is new', async t => {
  const h = await host(t), other = path.join(h.packagePath, 'Other.java'), group = h.vscode.window.tabGroups.all[0], published = [];
  await fs.writeFile(other, 'package com.example; class Other {}');
  const execute = h.vscode.commands.executeCommand;
  h.vscode.commands.executeCommand = async (id, ...args) => { if (id === 'setContext') published.push(args); return execute(id, ...args); };
  let fired = 0;
  h.project.onDidChangeTreeData(() => { fired++; });
  const files = async parent => (await Promise.all((await h.project.getChildren(parent)).map(async row => row.contextValue === 'rocketbrain.project.file' ? [row.label] : files(row)))).flat();
  // Another view does not go by the tabs.
  h.tabs.fire();
  assert.equal(fired, 0);
  h.project.setViewMode('openFiles');
  assert.deepEqual(await files(), ['Service.java']);
  fired = 0; published.length = 0;
  for (const change of [{ isDirty: true }, { isDirty: false }, { isPinned: true }, { isActive: false }]) { Object.assign(group.tabs[0], change); h.tabs.fire(); }
  group.tabs.push({ input: { uri: { ...uri(h.file) } } }, { input: undefined });
  h.tabs.fire();
  assert.equal(fired, 0, 'the same file in a second tab, and a tab without a file');
  group.tabs.push({ input: { uri: uri(other) } });
  h.tabs.fire();
  assert.equal(fired, 1);
  assert.deepEqual(await files(), ['Other.java', 'Service.java']);
  group.tabs.reverse(); h.tabs.fire();
  assert.equal(fired, 1, 'the order of the tabs');
  group.tabs = [{ input: { uri: uri(other) } }];
  h.tabs.fire();
  assert.equal(fired, 2);
  assert.deepEqual(await files(), ['Other.java']);
  // A row that is drawn again leaves the selection as it was.
  h.project.refresh(); h.project.refresh();
  assert.deepEqual(published.filter(([key]) => key !== 'rocketbrain.project.emptyView'), []);
  h.projectView.activeItem = await h.project.findFile(uri(other)); h.activeItems.fire();
  assert.deepEqual(published.filter(([key]) => /Selected$/u.test(key)), [['rocketbrain.project.fileSelected', true]]);
  assert.equal(h.contextKeys.get('rocketbrain.project.fileSelected'), true);
  h.projectView.visible = false; h.visibility.fire();
  assert.equal(h.contextKeys.get('rocketbrain.project.fileSelected'), false);
  assert.deepEqual(h.errors, []);
});

test('Enable Preview Tab is the setting of the Editor Tabs page: one click opens a file in the preview tab', async t => {
  const settings = { enablePreview: true }, updates = [], heard = new Set(), h = await host(t, {}, { vscode: vscode => {
    vscode.workspace.getConfiguration = section => section === 'workbench.editor' ? { get: key => settings[key], update: async (key, value, target) => { updates.push([key, value, target]); settings[key] = value; } } : { get: () => undefined };
    vscode.workspace.onDidChangeConfiguration = listener => { heard.add(listener); return { dispose: () => heard.delete(listener) }; };
  } });
  const changed = () => { for (const listener of heard) listener({ affectsConfiguration: key => key === 'workbench.editor.enablePreview' }); }, clicks = () => h.contextKeys.get('rocketbrain.project.openSingleClick');
  const tabs = []; h.commands.set('rocketbrain.desktop.openPreviewTab', request => { tabs.push(request); return true; });
  assert.deepEqual([h.project.options.previewTab, h.project.options.openSingleClick, clicks()], [true, false, true]);
  h.projectView.activeItem = await h.project.findFile(uri(h.file)); await h.commands.get(COMMANDS.followRow)();
  assert.deepEqual([tabs, h.opened.length], [[{ uri: uri(h.file).toString(), preserveFocus: true }], 0]);
  // A double-click and Enter open an ordinary tab, as Go to File does.
  await h.commands.get(COMMANDS.activate)(uri(h.file)); assert.deepEqual([tabs.length, h.opened.at(-1).options], [1, { preview: false, preserveFocus: false }]);
  // Without the command of the desktop app the editor itself is asked for a preview.
  h.commands.set('rocketbrain.desktop.openPreviewTab', () => { throw Error('gone'); }); await h.commands.get(COMMANDS.followRow)();
  assert.deepEqual(h.opened.at(-1).options, { preview: true, preserveFocus: true });
  settings.enablePreview = false; changed(); assert.deepEqual([h.project.options.previewTab, clicks()], [false, false]);
  const state = await h.commands.get(COMMANDS.applyOption)({ group: 'behavior', id: 'previewTab', expectedViewMode: 'project', expectedChecked: false });
  assert.deepEqual([updates, state.groups.behavior.map(row => [row.id, row.checked, row.enabled]).slice(0, 2)], [[['enablePreview', true, true]], [['previewTab', true, true], ['openSingleClick', true, false]]]);
});

test('Advanced Settings: Enter keeps the focus in Project when it is told to, and Scratches and Consoles leave with their option', async t => {
  const settings = { enterFocusesEditor: true, showScratchesAndConsoles: true }, heard = new Set(), h = await host(t, {}, { vscode: vscode => {
    vscode.workspace.getConfiguration = section => ({ get: key => section === 'rocketbrain.project' ? settings[key] : undefined });
    vscode.workspace.onDidChangeConfiguration = listener => { heard.add(listener); return { dispose: () => heard.delete(listener) }; };
  } });
  const row = await h.project.findFile(uri(h.file)), focus = async asked => { h.projectView.activeItem = row; h.projectView.selection = [row]; await h.commands.get(COMMANDS.open)(asked); return h.opened.at(-1).options.preserveFocus; };
  assert.equal(await focus({ key: 'enter' }), false); settings.enterFocusesEditor = false; assert.equal(await focus({ key: 'enter' }), true); assert.equal(await focus(), false, 'other ways to open go to the editor');
  const has = async () => (await h.commands.get(COMMANDS.optionState)()).groups.appearance.some(item => item.id === 'scratchesAndConsoles');
  assert.equal(await has(), true); settings.showScratchesAndConsoles = false; for (const listener of heard) listener({ affectsConfiguration: key => key === 'rocketbrain.project.showScratchesAndConsoles' });
  assert.equal(await has(), false); assert.equal(h.project.scratchesOff, true); assert.equal(h.project.options.scratchesAndConsoles, true, 'the choice of the menu stays'); assert.equal(h.project.specialFilesShown(), false);
  settings.showScratchesAndConsoles = true; for (const listener of heard) listener({ affectsConfiguration: key => key === 'rocketbrain.project.showScratchesAndConsoles' }); assert.equal(await has(), true); assert.deepEqual(h.errors, []);
});
