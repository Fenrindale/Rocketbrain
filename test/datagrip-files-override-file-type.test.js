'use strict';

// Override File Type and Revert File Type Override in the file menu of DataGrip's Files window
// (docs/desktop-04030-files-override-file-type.md).
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { registerDataGripFiles } = require('../src/db/datagrip-files-vscode');
const manifest = require('../package.json');

const uri = fsPath => ({ scheme: 'file', fsPath, path: fsPath, query: '', fragment: '', toString: () => 'file:' + fsPath });
class EventEmitter {
  constructor() { this.handlers = new Set(); this.event = handler => { this.handlers.add(handler); return { dispose: () => this.handlers.delete(handler) }; }; }
  fire() { for (const handler of this.handlers) handler(); }
  dispose() { this.handlers.clear(); }
}

test('a file whose file type is overridden says ".typed" in the Files window, and only a file does', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-files-typed-')), project = path.join(root, 'project');
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.mkdir(path.join(project, 'notes'), { recursive: true });
  for (const name of ['plain.txt', 'typed.txt']) await fs.writeFile(path.join(project, name), 'text\n');
  const overridden = new Set([path.join(project, 'typed.txt'), path.join(project, 'notes')]);
  const vscode = {
    EventEmitter, TreeItem: class { constructor(label, collapsibleState) { this.label = label; this.collapsibleState = collapsibleState; } },
    ThemeIcon: class { constructor(id) { this.id = id; } }, TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 }, FileType: { File: 1, Directory: 2 },
    Uri: { file: uri, joinPath(base, ...parts) { return uri(path.join(base.fsPath, ...parts)); } },
    workspace: { isTrusted: true, workspaceFolders: [{ uri: uri(project), name: 'project' }], textDocuments: [],
      fs: { async readDirectory(folder) { return (await fs.readdir(folder.fsPath, { withFileTypes: true })).map(row => [row.name, row.isDirectory() ? 2 : 1]); },
        createDirectory: folder => fs.mkdir(folder.fsPath, { recursive: true }) } },
    window: { activeTextEditor: null, tabGroups: { all: [] }, onDidChangeActiveTextEditor: () => ({ dispose() {} }),
      createTreeView: (id, { treeDataProvider }) => ({ visible: true, treeDataProvider, onDidChangeActiveItem: () => ({ dispose() {} }),
        onDidChangeVisibility: () => ({ dispose() {} }), dispose() {} }) },
    commands: { registerCommand: () => ({ dispose() {} }), async executeCommand() {} }
  };
  const api = registerDataGripFiles({ globalStorageUri: uri(path.join(root, 'storage')) }, vscode,
    { database: {}, dbConnections: { list: () => [] }, isDataGripMode: () => true, fileTypeOverride: file => overridden.has(file) });
  t.after(() => api.dispose());
  const [top] = await api.provider.getChildren();
  const rows = Object.fromEntries((await api.provider.getChildren(top)).map(item => [item.label, item.contextValue]));
  assert.equal(rows['plain.txt'], 'rocketbrain.dbFiles.file');
  assert.equal(rows['typed.txt'], 'rocketbrain.dbFiles.file.typed');
  assert.equal(rows.notes, 'rocketbrain.dbFiles.directory');
});

test('the file menu of the Files window has Override File Type, or Revert File Type Override for an overridden file', () => {
  const { createWorkbench } = require('./support/desktop-workbench-harness.js');
  const workbench = createWorkbench('datagrip'), registry = workbench.menuRegistry;
  const title = item => item.command?.title ?? (typeof item.title === 'string' ? item.title : item.title?.value);
  const context = viewItem => ({ getValue: key => ({ view: 'rocketbrain.dbFiles', viewItem })[key] ?? workbench.contextValue(key) });
  const rows = viewItem => registry.getMenuItems('view-item-context').filter(item => !item.when || item.when.evaluate(context(viewItem))).map(title);
  const plain = rows('rocketbrain.dbFiles.file'), typed = rows('rocketbrain.dbFiles.file.typed');
  assert.ok(plain.includes('Override File Type') && !plain.includes('Revert File Type Override'));
  assert.ok(typed.includes('Revert File Type Override') && !typed.includes('Override File Type'));
  // The rest of the menu stays as it is for the overridden file.
  assert.deepEqual(typed.filter(row => row !== 'Revert File Type Override'), plain.filter(row => row !== 'Override File Type'));
  assert.ok(plain.includes('Rename…') && plain.includes('Exclude from Project'));
});

test('the rows of the manifest for a file of the Files window take an overridden file too', () => {
  const conditions = manifest.contributes.menus['view/item/context'].map(row => row.when ?? '').filter(when => /rocketbrain\\?\.dbFiles\\?\.file\b/u.test(when));
  assert.ok(conditions.length >= 6);
  for (const when of conditions) {
    assert.doesNotMatch(when, /viewItem == rocketbrain\.dbFiles\.file(?![A-Za-z])/u, when);
    const pattern = new RegExp(when.match(/viewItem =~ \/(\^rocketbrain\\\.dbFiles\\\.file[^/]*)\//u)[1], 'u');
    assert.ok(pattern.test('rocketbrain.dbFiles.file') && pattern.test('rocketbrain.dbFiles.file.typed') && !pattern.test('rocketbrain.dbFiles.fileX'), when);
  }
});
