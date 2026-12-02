'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('node:test');
const { ProjectTree, selectInProject, copyProjectReference } = require('../src/project-tree');

const uri = fsPath => ({ scheme: 'file', fsPath, toString: () => pathToFileURL(fsPath).href });
const root = uri(path.resolve('project-fixture'));
const file = uri(path.join(root.fsPath, 'source', 'Same.java'));
const another = uri(path.join(root.fsPath, 'alternate', 'Same.java'));
const hidden = uri(path.join(root.fsPath, 'target', 'Same.java'));

function fixture() {
  const rows = new Map([
    [root.fsPath, [['source', 2], ['alternate', 2], ['target', 2]]],
    [path.dirname(file.fsPath), [['Same.java', 1]]],
    [path.dirname(another.fsPath), [['Same.java', 1]]],
    [path.dirname(hidden.fsPath), [['Same.java', 1]]]
  ]);
  const folder = { uri: root, name: 'Fixture' };
  const messages = [];
  const vscode = {
    FileType: { File: 1, Directory: 2 },
    TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
    TreeItem: class { constructor(label, collapsibleState) { this.label = label; this.collapsibleState = collapsibleState; } },
    EventEmitter: class { dispose() {} },
    Uri: { joinPath: (owner, name) => uri(path.join(owner.fsPath, name)) },
    window: { activeTextEditor: { document: { uri: file } }, showInformationMessage: message => messages.push(message) },
    workspace: {
      workspaceFolders: [folder],
      getWorkspaceFolder: item => rows.has(path.dirname(item.fsPath)) ? folder : undefined,
      fs: { readDirectory: async item => rows.get(item.fsPath) }
    },
    commands: { getCommands: async () => [] }
  };
  return { vscode, messages, tree: new ProjectTree(vscode) };
}

test('Project locates the exact duplicate-named file and retains its real parents', async () => {
  const { tree } = fixture();
  const result = await tree.findFile(file);
  assert.ok(result);
  assert.equal(result.id, file.toString());
  assert.equal(tree.getParent(result).label, 'source');
  assert.equal(tree.getParent(tree.getParent(result)).label, 'Fixture');
  assert.equal(tree.getParent(tree.getParent(tree.getParent(result))), undefined);
  assert.equal(await tree.findFile(hidden), undefined);
  assert.equal(await tree.findFile({ ...file, scheme: 'jdt' }), undefined);
});

test('Project view keeps remote workspace roots visible while local-only actions stay guarded', async () => {
  const { vscode, tree } = fixture();
  const remote = { scheme: 'vscode-remote', fsPath: '/remote/source',
    toString: () => 'vscode-remote://host/remote/source' };
  vscode.workspace.workspaceFolders.push({ uri: remote, name: 'Remote' });
  assert.deepEqual((await tree.getChildren()).map(item => item.label), ['Fixture', 'Remote']);
  assert.equal(await tree.findFile(remote), undefined);
});

test('Select In reveals and focuses the current Project file and ignores stale picker choices', async () => {
  const { vscode, tree } = fixture();
  const observed = [];
  const selectIn = selectInProject(vscode, tree, { reveal: async (...args) => observed.push(args) });
  vscode.window.showQuickPick = async choices => choices.find(choice => choice.label === 'Project');
  await selectIn();
  assert.equal(observed[0][0].id, file.toString());
  assert.deepEqual(observed[0][1], { select: true, focus: true });
  vscode.window.showQuickPick = async choices => {
    vscode.window.activeTextEditor = { document: { uri: another } };
    return choices.find(choice => choice.label === 'Project');
  };
  await selectIn();
  assert.equal(observed.length, 1);
});

test('Copy Reference uses the selected project path and checks Project view visibility',async()=>{
  const { vscode,tree }=fixture();
  const copied=[];
  vscode.env={clipboard:{writeText:async value=>copied.push(value)}};
  const view={visible:true,activeItem:await tree.findFile(another)};
  const copy=copyProjectReference(vscode,view);
  assert.equal(await copy(),'alternate/Same.java');
  view.visible=false;
  assert.equal(await copy(),undefined);
  view.visible=true;
  view.activeItem={resourceUri:uri(path.resolve('outside','Same.java'))};
  vscode.workspace.getWorkspaceFolder=()=>({uri:root});
  assert.equal(await copy(),undefined);
  assert.deepEqual(copied,['alternate/Same.java']);
});

test('Project Copy Reference uses only the matching editor line, and Copy Path keeps the absolute path', async () => {
  const { vscode, tree } = fixture();
  const copied = [];
  vscode.env = { clipboard: { writeText: async value => copied.push(value) } };
  vscode.window.activeTextEditor.selection = { active: { line: 46 } };
  vscode.window.visibleTextEditors = [{ document: { uri: another }, selection: { active: { line: 5 } } }];
  const view = { visible: true, activeItem: await tree.findFile(another) };
  assert.equal(await copyProjectReference(vscode, view)(), 'alternate/Same.java:6');
  assert.equal(await copyProjectReference(vscode, view, { absolute: true })(), another.fsPath);
  vscode.window.visibleTextEditors[0].document.isClosed = true;
  assert.equal(await copyProjectReference(vscode, view)(), 'alternate/Same.java');
  assert.deepEqual(copied, ['alternate/Same.java:6', another.fsPath, 'alternate/Same.java']);
});
