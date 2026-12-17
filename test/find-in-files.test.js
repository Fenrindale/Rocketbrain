'use strict';

// What the extension answers to Find in Files (src/find-in-files-vscode.js).
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { fileURLToPath, pathToFileURL } = require('node:url');
const { findGroup, findModules, findScopeList, isTestRoot, registerFindInFiles } = require('../src/find-in-files-vscode');

const root = path.resolve('/work/shop'), at = (...names) => path.join(root, ...names), uri = file => ({ scheme: 'file', authority: '', fsPath: file });

test('modules are the project folders and the folders with a build file, named by their .iml file', () => {
  assert.deepEqual(findModules([{ name: 'shop', folder: root }], [at('pom.xml'), at('api', 'pom.xml'), at('web', 'web-app.iml'), at('web', 'build.gradle')]),
    [{ name: 'shop', folder: root }, { name: 'api', folder: at('api') }, { name: 'web-app', folder: at('web') }]);
  assert.deepEqual(findModules([{ name: 'shop', folder: root }], [at('main.iml'), at('other.iml')]).map(item => item.name), ['main'], 'the first .iml file names the folder');
});

test('a source root of tests is known by its folder names inside the project', () => {
  assert.deepEqual(['src/test/java', 'test', 'src/integrationTest/kotlin', 'it-tests', 'src/main/java', 'latest', 'src/contest'].map(name => isTestRoot(at(...name.split('/')), root)), [true, true, true, true, false, false, false]);
  assert.equal(isTestRoot(path.resolve('/work/test/src'), path.resolve('/work/test')), false, 'the name of the project itself does not count');
});

test('a file is grouped by its module, its package and its kind of sources', () => {
  const places = { modules: [{ name: 'shop', folder: root }, { name: 'api', folder: at('api') }], roots: [at('api', 'src', 'main', 'java'), at('api', 'src', 'test', 'java')], folders: [root] };
  assert.deepEqual(findGroup(at('api', 'src', 'main', 'java', 'a', 'b', 'C.java'), places), { module: 'api', test: false, package: 'a.b' });
  assert.deepEqual(findGroup(at('api', 'src', 'test', 'java', 'T.java'), places), { module: 'api', test: true, package: '' });
  assert.deepEqual(findGroup(at('api', 'src', 'main', 'java', 'a', 'x.txt'), places), { module: 'api', test: false });
  assert.deepEqual(findGroup(at('readme.md'), places), { module: 'shop' });
});

test('the lists of scopes follow IntelliJ IDEA and DataGrip, with the rows that cannot be searched turned off', () => {
  const java = findScopeList({ modules: [{ name: 'shop' }], named: [{ id: 'n1', name: 'Mine' }], current: 'src/A.java' }), database = findScopeList({ database: true });
  assert.deepEqual(java.map(row => row.label), ['All Places', 'Project Files', 'Project and Libraries', 'Project Production Files', 'Project Test Files', 'Scratches and Consoles', "Module 'shop'", 'Current File', 'Files in previous search result', 'Class Hierarchy', 'Mine', 'Only changes uncommitted to VCS in all files', 'Only changes uncommitted to VCS in file …\\src/A.java']);
  assert.deepEqual(java.filter(row => row.off).map(row => row.id), ['all', 'libraries', 'hierarchy', 'changesHere']);
  assert.deepEqual(database.map(row => row.id).slice(0, 8), ['all', 'project', 'notIgnored', 'tracked', 'attached', 'scratches', 'viewed', 'recent']);
  assert.equal(database.find(row => row.id === 'current').off, true, 'no file is open');
});

async function host(t, { mode = 'java' } = {}) {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-find-')); t.after(() => fs.rm(folder, { recursive: true, force: true }));
  const inside = (...names) => path.join(folder, ...names); for (const name of ['src/main/java/a', 'src/test/java/a']) await fs.mkdir(inside(...name.split('/')), { recursive: true });
  await fs.writeFile(inside('src', 'main', 'java', 'a', 'A.java'), 'package a;\n');
  const commands = new Map(), sent = [], projectView = { selection: [] };
  const vscode = { Uri: { parse: address => ({ scheme: 'file', fsPath: fileURLToPath(address), toString: () => address }) }, window: { activeTextEditor: { document: { uri: uri(inside('src', 'main', 'java', 'a', 'A.java')) } }, tabGroups: { all: [{ tabs: [{ input: { uri: uri(inside('pom.xml')) } }, { input: {} }, { input: { uri: uri(inside('pom.xml')) } }] }] } },
    workspace: { workspaceFolders: [{ name: 'shop', uri: uri(folder) }], findFiles: async () => [uri(inside('pom.xml'))] },
    commands: { registerCommand(id, run) { commands.set(id, run); return { dispose: () => commands.delete(id) }; }, executeCommand: async (...args) => { sent.push(args); } } };
  const git = { inspectRepository: async () => ({ root: folder }), observeChanges: async () => ({ changes: [{ path: 'src/main/java/a/A.java' }] }) };
  const part = registerFindInFiles({ subscriptions: [] }, vscode, { git, projectView, getMode: () => mode, filesSelection: () => ({ resourceUri: uri(inside('pom.xml')) }), specialRoots: () => [{ uri: uri(inside('scratches')) }, undefined],
    project: { availableSourceRoots: async () => [uri(inside('src', 'main', 'java')), uri(inside('src', 'test', 'java'))] }, fileScopes: { snapshot: () => ({ scopes: [{ id: 'n1', name: 'Mine', pattern: 'file:src/main//*' }] }) } });
  return { inside, sent, projectView, part, commands, run: (name, ...args) => commands.get('rocketbrain.project.' + name)(...args) };
}

test('a scope gives the folders or the files to search', async t => {
  const view = await host(t), { inside } = view, scope = id => view.run('findScope', { id });
  assert.deepEqual(await scope('production'), { folders: [inside('src', 'main', 'java')] }); assert.deepEqual(await scope('test'), { folders: [inside('src', 'test', 'java')] });
  assert.deepEqual(await scope('current'), { files: [inside('src', 'main', 'java', 'a', 'A.java')] }); assert.deepEqual(await scope('open'), { files: [inside('pom.xml')] });
  assert.deepEqual(await scope('changes'), { files: [inside('src', 'main', 'java', 'a', 'A.java')] }); assert.deepEqual(await scope('scratches'), { folders: [inside('scratches')] });
  assert.deepEqual(await scope('module:shop'), { folders: [inside()] }); assert.deepEqual(await scope('named:n1'), { filter: true }); assert.deepEqual(await scope('project'), {});
  await assert.rejects(async () => view.run('findScope', { id: 'named:gone', files: [inside('pom.xml')] }), /not there any more/u);
  assert.deepEqual(await view.run('findModules'), [{ name: 'shop', folder: inside() }]);
  assert.deepEqual(await view.run('findGroups', [inside('src', 'main', 'java', 'a', 'A.java'), 'relative.txt']), { [inside('src', 'main', 'java', 'a', 'A.java')]: { module: 'shop', test: false, package: 'a' } });
  // The class and the method of a place, read from the text in the editor or from the file.
  const file = inside('src', 'main', 'java', 'a', 'A.java'), address = pathToFileURL(file).href; await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, 'package a;\n\npublic class A {\n    int size;\n    void fill(int by) { size += by; }\n}\n');
  const type = { name: 'A', kind: 'class', access: 'public' };
  assert.deepEqual(await view.run('findOwners', { [address]: [[1, 1], [4, 9], [5, 25]], [pathToFileURL(inside('nowhere', 'B.java')).href]: [[1, 1]] }), { [address]: [[type], [type], [type, { name: 'fill(int)', kind: 'method', access: 'package' }]] });
});

test('from the tree the search starts in the selected folder, or in the folder of the selected file', async t => {
  const view = await host(t), { inside, sent } = view, folder = { resourceUri: uri(inside('src', 'main')) };
  await view.run('findInFiles', folder); await view.run('replaceInFiles', { resourceUri: uri(inside('src', 'main', 'java', 'a', 'A.java')) }); view.projectView.selection = [folder]; await view.run('findInFiles'); view.projectView.selection = []; await view.run('findInFiles');
  assert.deepEqual(sent, [['rocketbrain.desktop.findInFilesDialog', { directory: inside('src', 'main') }], ['rocketbrain.desktop.replaceInFilesDialog', { directory: inside('src', 'main', 'java', 'a') }], ['rocketbrain.desktop.findInFilesDialog', { directory: inside('src', 'main') }], ['rocketbrain.desktop.findInFilesDialog', {}]]);
  const database = await host(t, { mode: 'database' }); await fs.writeFile(database.inside('pom.xml'), ''); await database.run('findInFiles');
  assert.deepEqual(database.sent, [['rocketbrain.desktop.findInFilesDialog', { directory: database.inside() }]]); assert.deepEqual(await database.run('findGroups', [database.inside('pom.xml')]), {});
  database.part.dispose(); assert.equal(database.commands.size, 0);
});
