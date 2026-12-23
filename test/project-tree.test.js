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
    [root.fsPath, [['source', 2], ['alternate', 2], ['target', 2], ['.idea', 2], ['.rocketbrain', 2]]],
    [path.join(root.fsPath, '.idea'), [['workspace.xml', 1]]],
    [path.join(root.fsPath, '.rocketbrain'), [['artifacts.json', 1]]],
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
    EventEmitter: class { fire() {} dispose() {} },
    Uri: { file: uri, joinPath: (owner, name) => uri(path.join(owner.fsPath, name)) },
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

test('Project resolves workspace and directory paths for Navigation Bar selection', async () => {
  const { tree } = fixture();
  assert.equal((await tree.findPath(root)).label, 'Fixture');
  assert.equal((await tree.findPath(uri(path.dirname(file.fsPath)))).label, 'source');
  assert.equal((await tree.findPath(file)).label, 'Same.java');
  assert.equal(await tree.findPath(hidden), undefined);
  assert.equal(await tree.findPath({ ...file, scheme: 'jdt' }), undefined);
});

test('Project view keeps remote workspace roots visible while local-only actions stay guarded', async () => {
  const { vscode, tree } = fixture();
  const remote = { scheme: 'vscode-remote', fsPath: '/remote/source',
    toString: () => 'vscode-remote://host/remote/source' };
  vscode.workspace.workspaceFolders.push({ uri: remote, name: 'Remote' });
  assert.deepEqual((await tree.getChildren()).map(item => item.label), ['Fixture', 'Remote']);
  assert.equal(await tree.findFile(remote), undefined);
});

test('Project view exposes observed project settings and imported external libraries', async () => {
  const { tree } = fixture();
  const settings = (await tree.getChildren((await tree.getChildren())[0]))
    .find(item => item.label === '.idea');
  assert.ok(settings, 'the Project view includes the .idea directory shown in the IDEA project capture');
  assert.deepEqual((await tree.getChildren(settings)).map(item => item.label), ['workspace.xml']);
  assert.equal((await tree.getChildren((await tree.getChildren())[0])).some(item => item.label === '.rocketbrain'), false,
    'project artifact metadata stays out of the default Project tree');

  const first = path.join(root.fsPath, 'lib', 'example.jar');
  const second = path.join(root.fsPath, 'lib', 'module.jar');
  let imported = [{ libraries: [
    { path: first, kind: 'classpath' }, { path: second, kind: 'modulepath' },
    { path: first, kind: 'classpath' }, { path: 'unresolved', unavailable: true }
  ] }];
  tree.setImportedProjects(() => imported);
  const roots = await tree.getChildren();
  assert.deepEqual(roots.map(item => item.label), ['Fixture', 'External Libraries']);
  const libraries = await tree.getChildren(roots[1]);
  assert.deepEqual(libraries.map(item => item.label), ['example.jar', 'module.jar']);
  assert.deepEqual(libraries.map(item => item.description), ['Class path', 'Module path']);
  assert.equal(tree.getParent(libraries[0]), roots[1]);
  assert.equal(libraries[0].resourceUri.fsPath, first);
  assert.equal(libraries[0].command, undefined, 'selection must not try to open a binary JAR in the text editor');
  tree.setViewMode('projectFiles');
  assert.deepEqual((await tree.getChildren()).map(item => item.label), ['Fixture']);
  tree.setViewMode('project');
  imported = [];
  tree.refresh();
  assert.deepEqual((await tree.getChildren()).map(item => item.label), ['Fixture'],
    'the External Libraries node disappears after the Java project model is cleared');
});

test('Project hides only verified JDT-generated Maven files and keeps user metadata visible', async () => {
  const { vscode } = fixture();
  const originalRead = vscode.workspace.fs.readDirectory;
  vscode.workspace.fs.readDirectory = async item => item.fsPath === root.fsPath
    ? [...await originalRead(item), ['.project', 1], ['.classpath', 1], ['.settings', 2]]
    : originalRead(item);
  let verified = false;
  const tree = new ProjectTree(vscode, { generatedMetadataForDirectory: directory =>
    verified && directory === root.fsPath ? ['.project', '.classpath'] : [] });
  const [workspace] = await tree.getChildren();
  const labels = async () => (await tree.getChildren(workspace)).map(item => item.label);
  assert.ok((await labels()).includes('.project'), 'unknown Eclipse metadata remains visible');
  verified = true;
  assert.equal((await labels()).includes('.project'), false);
  assert.equal((await labels()).includes('.classpath'), false);
  assert.ok((await labels()).includes('.settings'), 'unfingerprinted .settings files remain visible');
  tree.setViewMode('projectFiles');
  assert.ok((await labels()).includes('.project'), 'Project Files exposes generated metadata');
  tree.setViewMode('project');
  tree.setOption('excludedFiles', true);
  assert.ok((await labels()).includes('.classpath'), 'Show Excluded Files exposes generated metadata');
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

test('The neighbours of a file are the rows beside it, without hidden ones, and those of the project itself are none', async () => {
  const { tree, vscode } = fixture(), names = rows => rows.map(row => [row.label, row.directory, row.current]);
  const folders = names(await tree.neighbours(uri(path.dirname(file.fsPath))));
  assert.deepEqual(folders.map(([label]) => label), (await tree.getChildren((await tree.getChildren())[0])).map(row => row.label), 'the same rows in the same order as in the tree');
  assert.deepEqual(folders.filter(([, , isCurrent]) => isCurrent), [['source', true, true]]); assert.equal(folders.some(([label]) => label === 'target'), false);
  assert.deepEqual(names(await tree.neighbours(file)), [['Same.java', false, true]], 'a file outside the source folders keeps its name');
  assert.deepEqual(await tree.neighbours(root), []);
  assert.deepEqual(await tree.neighbours({ scheme: 'untitled', fsPath: 'Untitled-1', toString: () => 'untitled:Untitled-1' }), []);
  // A file outside the project has neighbours only where Scratches and Consoles shows it.
  vscode.workspace.getWorkspaceFolder = () => undefined; assert.deepEqual(await tree.neighbours(uri(path.resolve('elsewhere', 'note.txt'))), []);
  tree.dispose(); assert.deepEqual(await tree.neighbours(file), []);
});
