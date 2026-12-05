'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { ProjectTree } = require('../src/project-tree');
const { COMMANDS, registerProjectWindow, newActions } = require('../src/project-window-vscode');

const uri = fsPath => ({ scheme: 'file', fsPath, path: fsPath.replaceAll('\\', '/'),
  toString: () => pathToFileURL(fsPath).href });

async function host(t) {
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
  const project = new ProjectTree(vscode);
  const activeItems = new EventEmitter(), visibility = new EventEmitter();
  const projectView = { visible: true, activeItem: undefined, reveals: [],
    onDidChangeActiveItem: activeItems.event, onDidChangeVisibility: visibility.event,
    async reveal(item, options) { this.reveals.push({ item, options }); } };
  const context = { subscriptions: [], workspaceState: {
    get: key => stored.get(key), update: async (key, value) => stored.set(key, value) } };
  const controller = registerProjectWindow(context, vscode, { project, projectView });
  return { root, source, packagePath, file, project, projectView, controller, context, vscode, selection, previews, quickPicks,
    opened, commands, errors, stored, contextKeys, viewUpdates, scopeUpdates, activeItems, visibility, activeEditors, tabs,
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

test('saved Project scopes filter the tree, restore after restart, and fall back when removed', async t => {
  const h = await host(t);
  await fs.writeFile(path.join(h.root, 'README.md'), 'Project notes');
  const other = path.join(h.packagePath, 'Other.java');
  await fs.writeFile(other, 'class Other {}');
  const original = await h.commands.get(COMMANDS.scopeState)();
  assert.deepEqual(original.scopes, []);
  const definition = { id: 'scope:service', name: 'Service files',
    include: ['file:src/main/java/com/example/Service.java'], exclude: [] };
  const saved = await h.commands.get(COMMANDS.saveScopes)([definition]);
  assert.deepEqual(saved.scopes, [definition]);
  assert.deepEqual(h.scopeUpdates.at(-1), [{ id: definition.id, label: definition.name }]);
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
  assert.deepEqual(restarted.views().at(-1), { id: definition.id, label: definition.name });
  assert.equal((await restarted.findFile(uri(h.file))).resourceUri.fsPath, h.file);
  const before = h.stored.get('rocketbrain.project.window.v1');
  assert.equal(await h.commands.get(COMMANDS.saveScopes)([{ ...definition, include: ['file:../outside//*'] }]), null);
  assert.equal(h.stored.get('rocketbrain.project.window.v1'), before);
  assert.equal(h.project.viewMode, definition.id);
  assert.match(h.errors.at(-1), /path|pattern/i);
  const removed = await h.commands.get(COMMANDS.saveScopes)([]);
  assert.equal(removed.viewMode, 'projectFiles');
  assert.equal(h.project.viewMode, 'projectFiles');
  assert.deepEqual(h.scopeUpdates.at(-1), []);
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
    assert.deepEqual(items.map(item => item.name), ['excludedFiles', 'fileDetails', 'foldersOnTop']);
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
    ['excludedFiles', 'fileDetails']);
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
  assert.equal(h.project.options.openSingleClick, true);
  assert.match(h.errors.at(-1), /Project option changed/);
  h.project.setViewMode('packages');
  assert.equal(await apply({ group: 'appearance', id: 'excludedFiles', expectedViewMode: 'project',
    expectedChecked: false }), null);
  assert.match(h.errors.at(-1), /Project view changed/);
  const packages = await state();
  assert.deepEqual(packages.groups.appearance.map(row => row.id),
    ['modules', 'compactMiddlePackages', 'flattenPackages', 'fileDetails']);
  const flattened = await apply({ group: 'appearance', id: 'flattenPackages', expectedViewMode: 'packages',
    expectedChecked: false });
  assert.equal(flattened.groups.appearance.find(row => row.id === 'flattenPackages').checked, true);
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

test('Open Files scope tracks editor tabs and Space requests a transient popup without opening a tab', async t => {
  const h = await host(t);
  h.project.setViewMode('openFiles');
  const [workspace] = await h.project.getChildren();
  const [file] = await h.project.getChildren(workspace);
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
  assert.throws(() => h.project.setOption('openSingleClick', false), /Disable Preview Tab/);
  await h.commands.get(COMMANDS.activate)(uri(h.file));
  assert.deepEqual(h.opened.at(-1).options, { preview: true, preserveFocus: false });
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

test('Always Select Opened File reveals only the current editor and preview requires single click', async t => {
  const h = await host(t);
  h.project.setOption('alwaysSelectOpenedFile', true);
  const document = { uri: uri(h.file), isClosed: false };
  const editor = { document };
  h.vscode.window.activeTextEditor = editor;
  await h.activeEditors.fire(editor);
  assert.equal(h.projectView.reveals.at(-1).item.resourceUri.fsPath, h.file);
  assert.deepEqual(h.projectView.reveals.at(-1).options, { select: true, focus: false });
  h.project.restoreState({ viewMode: 'project', options: { previewTab: true, openSingleClick: false } });
  assert.equal(h.project.options.openSingleClick, true);
});

test('New offers package only under a source root and creates only the selected package path', async t => {
  const h = await host(t);
  h.project.setViewMode('packages');
  const [sourceRoot] = await h.project.getChildren();
  h.projectView.activeItem = sourceRoot;
  h.activeItems.fire();
  assert.equal(h.contextKeys.get('rocketbrain.project.directorySelected'), true);
  assert.equal(h.contextKeys.get('rocketbrain.project.fileSelected'), false);
  assert.deepEqual((await newActions(h.project, sourceRoot)).map(item => item.kind),
    ['package', 'file', 'directory', 'template']);
  h.selection.push(items => items.find(item => item.kind === 'package'));
  h.selection.push(() => 'org.sample');
  const created = await h.commands.get(COMMANDS.newItem)(sourceRoot);
  assert.equal(created.fsPath, path.join(h.source, 'org', 'sample'));
  assert.equal((await fs.stat(created.fsPath)).isDirectory(), true);
  h.selection.push(items => items.find(item => item.kind === 'package'));
  h.selection.push(() => 'org.sample');
  assert.equal(await h.commands.get(COMMANDS.newItem)(sourceRoot), null);
  assert.match(h.errors.at(-1), /already exists/);
  h.selection.push(items => items.find(item => item.kind === 'package'));
  h.selection.push(() => 'class');
  assert.equal(await h.commands.get(COMMANDS.newItem)(sourceRoot), null);
  assert.match(h.errors.at(-1), /valid Java package/);
  const root = (await h.project.getChildren())[0];
  h.project.setViewMode('project');
  const [workspace] = await h.project.getChildren();
  assert.deepEqual((await newActions(h.project, workspace)).map(item => item.kind), ['file', 'directory']);
  assert.equal(root.nodeKind, 'sourceRoot');
});

test('New cancellation and a stale active file do not mutate the workspace', async t => {
  const h = await host(t);
  const [workspace] = await h.project.getChildren();
  h.projectView.activeItem = workspace;
  h.selection.push(() => undefined);
  assert.equal(await h.commands.get(COMMANDS.newItem)(workspace), undefined);
  const stale = uri(path.join(h.root, 'missing.java'));
  await h.commands.get(COMMANDS.activate)(stale);
  assert.match(h.errors.at(-1), /no longer in this view/);
  assert.equal((await fs.readdir(h.root)).includes('missing.java'), false);
  h.project.setViewMode('packages');
  await h.commands.get(COMMANDS.newItem)(workspace);
  assert.match(h.errors.at(-1), /current local Project item/);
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
  assert.equal(await h.commands.get(COMMANDS.nextView)(), 'openFiles');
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
  const registered = new Set(manifest.contributes.commands.map(item => item.command));
  for (const id of Object.values(COMMANDS).filter(id => ![COMMANDS.previewOpen, COMMANDS.previewDismissed,
    COMMANDS.selectView, COMMANDS.getView, COMMANDS.scopeState, COMMANDS.saveScopes,
    COMMANDS.optionState, COMMANDS.applyOption,
    COMMANDS.revealUri].includes(id))) {
    assert.ok(registered.has(id), `${id} is missing from commands`);
  }
  const menus = manifest.contributes.menus;
  const title = menus['view/title'].filter(item => item.command?.startsWith('rocketbrain.project.'));
  assert.deepEqual(title.map(item => item.command), [COMMANDS.chooseView, COMMANDS.options, COMMANDS.newItem]);
  assert.ok(title.every(item => item.when.includes('view == rocketbrain.project') &&
    item.when.includes('rocketbrain.workspaceMode == intellij')));
  const items = menus['view/item/context'].filter(item => item.command?.startsWith('rocketbrain.project.'));
  assert.ok(items.some(item => item.command === COMMANDS.newItem && item.when.includes('viewItem == rocketbrain.project.directory')));
  assert.ok(items.some(item => item.command === COMMANDS.preview && item.when.includes('viewItem == rocketbrain.project.file')));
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
    assert.match(keys.get(id).when, /rocketbrain\.project\.groupTabs == false/);
  }
  const viewList = manifest.contributes.keybindings.find(item =>
    item.command === 'rocketbrain.desktop.showProjectViewList');
  assert.equal(viewList.key, 'alt+down');
  assert.match(viewList.when, /rocketbrain\.project\.groupTabs == false/);
});
