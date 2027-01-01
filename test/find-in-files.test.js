'use strict';

// What the extension answers to Find in Files (src/find-in-files-vscode.js).
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { fileURLToPath, pathToFileURL } = require('node:url');
const { countedDisk } = require('./helpers/counted-disk');
const { OLD } = require('../src/disk-events');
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
  const java = findScopeList({ modules: [{ name: 'shop' }], named: [{ id: 'n1', name: 'Mine' }], current: 'src/A.java' }), database = findScopeList({ database: true }), left = rows => rows.filter(row => row.off).map(row => row.id);
  const git = ['Project Files Excluding Git-ignored', 'Project Files Tracked by Git'], kinds = ['Project Production Files', 'Project Test Files'], changes = ['All Changed Files', 'Only changes uncommitted to VCS in all files', 'Only changes uncommitted to VCS in file …\\src/A.java'];
  assert.deepEqual(java.map(row => row.label), ['All Places', 'Project Files', 'Project and Libraries', ...git, ...kinds, 'Scratches and Consoles', 'Recently Viewed Files', 'Recently Changed Files', "Module 'shop'", 'Current File', 'Files in previous search result', 'Class Hierarchy', 'Mine', ...changes]);
  assert.deepEqual(left(java), []); assert.deepEqual(java.filter(row => row.group).map(row => row.label), changes);
  // Without Git and without tests their rows are missing, as in the originals.
  const plain = findScopeList({ git: false, tests: false, current: 'src/A.java', has: { viewed: true, recent: false } }).map(row => row.label); for (const label of [...git, ...kinds, ...changes]) assert.ok(!plain.includes(label), label);
  assert.deepEqual(left(findScopeList({ has: { recent: false } })), ['recent', 'current']);
  // Find Usages asks the engine for the project only, and has no class to start a hierarchy from.
  assert.deepEqual(left(findScopeList({ usages: true, current: 'src/A.java' })), ['all', 'libraries', 'hierarchy']);
  assert.deepEqual(database.map(row => row.id).slice(0, 8), ['all', 'project', 'notIgnored', 'tracked', 'attached', 'scratches', 'viewed', 'recent']);
  assert.deepEqual(left(database), ['attached', 'current', 'selected'], 'no file is open, nothing is attached or chosen'); assert.deepEqual(left(findScopeList({ database: true, current: 'a.sql', has: { attached: true, selected: true } })), []);
});

async function host(t, { mode = 'java', more = {}, answers = {}, isTrusted = true } = {}) {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-find-')); t.after(() => fs.rm(folder, { recursive: true, force: true }));
  const inside = (...names) => path.join(folder, ...names); for (const name of ['src/main/java/a', 'src/test/java/a']) await fs.mkdir(inside(...name.split('/')), { recursive: true });
  await fs.writeFile(inside('src', 'main', 'java', 'a', 'A.java'), 'package a;\n');
  const commands = new Map(), sent = [], projectView = { selection: [] };
  const vscode = { Uri: { parse: address => ({ scheme: 'file', fsPath: fileURLToPath(address), toString: () => address }) }, window: { activeTextEditor: { document: { uri: uri(inside('src', 'main', 'java', 'a', 'A.java')) } }, tabGroups: { all: [{ tabs: [{ input: { uri: uri(inside('pom.xml')) } }, { input: {} }, { input: { uri: uri(inside('pom.xml')) } }] }] } },
    workspace: { isTrusted, workspaceFolders: [{ name: 'shop', uri: uri(folder) }], findFiles: async () => [uri(inside('pom.xml'))] },
    commands: { registerCommand(id, run) { commands.set(id, run); return { dispose: () => commands.delete(id) }; }, executeCommand: async (...args) => { sent.push(args); return answers[args[0]]?.(args[1]); } } };
  const git = { inspectRepository: async () => ({ root: folder }), observeChanges: async () => ({ changes: [{ path: 'src/main/java/a/A.java', statuses: [' M'] }] }),
    gitRead: async (_, [what, ...rest]) => what === 'rev-parse' ? 'abc\n' : what === 'ls-files' ? rest.slice(2).map(name => `${name}\0`).join('') : 'diff --git a/x b/x\n--- a/src/main/java/a/A.java\n+++ b/src/main/java/a/A.java\n@@ -1 +1 @@\n-a\n+b\n' };
  const part = registerFindInFiles({ subscriptions: [] }, vscode, { git, projectView, getMode: () => mode, filesSelection: () => ({ resourceUri: uri(inside('pom.xml')) }), specialRoots: () => [{ uri: uri(inside('scratches')) }, undefined],
    ...more, project: { ...more.project, availableSourceRoots: async () => [uri(inside('src', 'main', 'java')), uri(inside('src', 'test', 'java'))] }, fileScopes: { snapshot: () => ({ scopes: [{ id: 'n1', name: 'Mine', pattern: 'file:src/main//*' }] }) } });
  return { inside, sent, projectView, part, commands, vscode, run: (name, ...args) => commands.get('rocketbrain.project.' + name)(...args) };
}

test('a scope gives the folders or the files to search', async t => {
  const view = await host(t), { inside } = view, scope = id => view.run('findScope', { id });
  assert.deepEqual(await scope('production'), { folders: [inside('src', 'main', 'java')] }); assert.deepEqual(await scope('test'), { folders: [inside('src', 'test', 'java')] });
  assert.deepEqual(await scope('current'), { files: [inside('src', 'main', 'java', 'a', 'A.java')] }); assert.deepEqual(await scope('open'), { files: [inside('pom.xml')] });
  assert.deepEqual(await scope('changes'), { files: [inside('src', 'main', 'java', 'a', 'A.java')], lines: { [inside('src', 'main', 'java', 'a', 'A.java')]: [[1, 1]] } }); assert.deepEqual(await scope('changesHere'), await scope('changes')); assert.deepEqual(await scope('changed'), { files: [inside('src', 'main', 'java', 'a', 'A.java')] }); assert.deepEqual(await scope('scratches'), { folders: [inside('scratches')] });
  assert.deepEqual(await scope('module:shop'), { folders: [inside()] }); assert.deepEqual(await scope('named:n1'), { filter: true }); assert.deepEqual(await scope('project'), {});
  await assert.rejects(async () => view.run('findScope', { id: 'named:gone', files: [inside('pom.xml')] }), /not there any more/u);
  assert.deepEqual(await view.run('findModules'), [{ name: 'shop', folder: inside() }]);
  assert.deepEqual(await view.run('findGroups', [inside('src', 'main', 'java', 'a', 'A.java'), 'relative.txt']), { [inside('src', 'main', 'java', 'a', 'A.java')]: { module: 'shop', test: false, package: 'a' } });
  // The class and the method of a place, read from the text in the editor or from the file.
  const file = inside('src', 'main', 'java', 'a', 'A.java'), address = pathToFileURL(file).href; await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, 'package a;\n\npublic class A {\n    int size;\n    void fill(int by) { size += by; }\n}\n');
  const type = { name: 'A', kind: 'class', access: 'public' };
  assert.deepEqual(await view.run('findOwners', { [address]: [[1, 1], [4, 9], [5, 25]], [pathToFileURL(inside('nowhere', 'B.java')).href]: [[1, 1]] }), { [address]: [[type], [type], [type, { name: 'fill(int)', kind: 'method', access: 'package' }]] });
});

test('scopes that only Git, the workbench or the engine know', async t => {
  let recent = []; const asked = [], paths = request => { asked.push(request); return recent; }, family = async (own, name) => name === 'A' ? [{ file: own.fsPath, first: 1, last: 5 }, { file: 'B.java', first: 2, last: 3 }, { file: 'B.java', first: 8, last: 9 }] : undefined;
  const view = await host(t, { answers: { 'rocketbrain.desktop.recentPaths': paths }, more: { hierarchy: family } }), { inside } = view, scope = (id, more) => view.run('findScope', { id, ...more }), file = inside('src', 'main', 'java', 'a', 'A.java');
  recent = [file, inside('gone.txt'), 7]; assert.deepEqual(await scope('viewed'), { files: [file] }, 'a file that is gone is no place to search'); assert.deepEqual(await scope('recent'), { files: [file] }); assert.deepEqual(asked, [{ changed: false }, { changed: true }]);
  assert.deepEqual(await scope('tracked'), { filter: true }); await fs.mkdir(inside('.git')); assert.deepEqual(await scope('tracked', { files: [file] }), [file]);
  assert.deepEqual(await scope('all'), { beside: [inside('scratches')], libraries: true }); assert.deepEqual(await scope('libraries'), { beside: [], libraries: true });
  view.vscode.Uri.file = uri; assert.deepEqual(await scope('hierarchy', { base: 'a.A' }), { files: [file, 'B.java'], lines: { [file]: [[1, 5]], 'B.java': [[2, 3], [8, 9]] } });
  await assert.rejects(scope('hierarchy', { base: 'a.Gone' }), /not in this project any more/u); await assert.rejects(scope('hierarchy'), /Choose a class first/u);
  assert.ok((await view.run('findScopes')).some(row => row.id === 'tracked')); recent = []; assert.deepEqual((await view.run('findScopes')).filter(row => row.off).map(row => row.id), ['viewed', 'recent']);
  const other = await host(t, { mode: 'database', more: { otherPlaces: () => ({ attached: ['/work/sql'] }), excluded: () => ['/work/out'], filesSelection: () => ({ folder: uri(view.inside('src')) }) } });
  assert.deepEqual(await other.run('findScope', { id: 'attached' }), { folders: ['/work/sql'] }); assert.deepEqual(await other.run('findScope', { id: 'all' }), { beside: ['/work/sql', other.inside('scratches')] }); assert.deepEqual(await other.run('findScope', { id: 'selected' }), { folders: [view.inside('src')] });
  assert.deepEqual(await other.run('excludedFolders'), ['/work/out']); assert.deepEqual(await other.run('findInLibraries', { text: 'x' }), { places: [], more: false }, 'a project of data sources has no libraries');
  const closed = await host(t, { isTrusted: false }); for (const id of ['changes', 'changesHere', 'changed']) await assert.rejects(closed.run('findScope', { id }), /Trust this project/u);
});

test('what a build writes is left out, also before the engine has told the folders of the project', async t => {
  let known = [{ root: '', outputRoots: [] }]; const view = await host(t, { more: { project: { importedNow: () => known } } }), { inside } = view;
  assert.deepEqual(await view.run('excludedFolders'), [inside('target')]);
  known = [{ root: inside(), tool: 'maven', outputRoots: [{ path: inside('build', 'classes') }], moduleExcluded: [inside('notes')] }];
  assert.deepEqual((await view.run('excludedFolders')).sort(), [inside('build'), inside('notes'), inside('target')]);
});

test('from the tree the search starts in the selected folder, or in the folder of the selected file', async t => {
  const view = await host(t), { inside, sent } = view, folder = { resourceUri: uri(inside('src', 'main')) };
  await view.run('findInFiles', folder); await view.run('replaceInFiles', { resourceUri: uri(inside('src', 'main', 'java', 'a', 'A.java')) }); view.projectView.selection = [folder]; await view.run('findInFiles'); view.projectView.selection = []; await view.run('findInFiles');
  assert.deepEqual(sent, [['rocketbrain.desktop.findInFilesDialog', { directory: inside('src', 'main') }], ['rocketbrain.desktop.replaceInFilesDialog', { directory: inside('src', 'main', 'java', 'a') }], ['rocketbrain.desktop.findInFilesDialog', { directory: inside('src', 'main') }], ['rocketbrain.desktop.findInFilesDialog', {}]]);
  const database = await host(t, { mode: 'database' }); await fs.writeFile(database.inside('pom.xml'), ''); await database.run('findInFiles');
  assert.deepEqual(database.sent, [['rocketbrain.desktop.findInFilesDialog', { directory: database.inside() }]]); assert.deepEqual(await database.run('findGroups', [database.inside('pom.xml')]), {});
  database.part.dispose(); assert.equal(database.commands.size, 0);
});

/** The part over a folder that is really searched, with every search counted. */
async function counted(t, how) {
  const folder = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'rb-find-'))); t.after(() => fs.rm(folder, { recursive: true, force: true })); const view = countedDisk(folder, how), commands = new Map(); view.disk.write('pom.xml'); view.disk.write('src/main/java/a/A.java'); view.disk.write('api/pom.xml');
  const vscode = { Uri: { parse: address => uri(fileURLToPath(address)) }, window: { tabGroups: { all: [] } }, workspace: view.workspace, commands: { registerCommand(id, run) { commands.set(id, run); return { dispose: () => commands.delete(id) }; }, executeCommand: async () => {} } };
  const part = registerFindInFiles({ subscriptions: [] }, vscode, { project: { availableSourceRoots: async () => [uri(view.at('src/main/java'))] }, fileScopes: { snapshot: () => ({ scopes: [] }) }, projectView: { selection: [] }, getMode: () => 'java' }), run = (name, ...args) => commands.get('rocketbrain.project.' + name)(...args);
  return { ...view, part, run, names: async () => (await run('findModules')).map(item => item.name) };
}

test('the build files are looked for once, however often the modules are asked for', async t => {
  const view = await counted(t), file = view.at('src/main/java/a/A.java'); assert.deepEqual((await Promise.all([view.names(), view.names()]))[1], ['shop', 'api']); assert.equal(view.searches.length, 1, 'two that ask at once wait for the same search');
  // Every key of a search asks for the groups of what it found, and typing in a file saves it now and then.
  for (let key = 0; key < 20; key++) { assert.deepEqual(await view.run('findGroups', [file]), { [file]: { module: 'shop', test: false, package: 'a' } }); assert.deepEqual(await view.run('findScope', { id: 'module:api' }), { folders: [view.at('api')] }); assert.ok((await view.run('findScopes')).some(row => row.id === 'module:api')); view.disk.write('src/main/java/a/A.java', `package a; // ${key}`); }
  assert.equal(view.searches.length, 1);
  // What a build writes is nowhere a build file of the project may stand.
  view.disk.write('target/classes/a/A.class'); view.disk.write('api/target/pom.xml'); view.disk.remove('target'); assert.deepEqual(await view.names(), ['shop', 'api']); assert.equal(view.searches.length, 1);
});

test('a build file or a folder that comes, goes or moves is seen at the next request', async t => {
  const view = await counted(t); assert.deepEqual(await view.names(), ['shop', 'api']);
  for (const by of [view.disk, view.app]) {
    by.write('web/build.gradle'); assert.deepEqual(await view.names(), ['shop', 'api', 'web']);
    // A folder moves with the build file in it, and only the folder is told of.
    by.move('web', 'site'); assert.deepEqual(await view.names(), ['shop', 'api', 'site']); by.write('site/pages.iml'); assert.deepEqual(await view.names(), ['shop', 'api', 'pages']); by.remove('site'); assert.deepEqual(await view.names(), ['shop', 'api']);
  }
  const before = view.searches.length; view.workspace.workspaceFolders = []; view.fire('folders', {}); assert.deepEqual(await view.names(), []); view.fire('configuration', { affectsConfiguration: name => name === 'files.exclude' }); await view.names(); assert.equal(view.searches.length, before + 2);
  view.fire('configuration', { affectsConfiguration: name => name === 'editor.fontSize' }); await view.names(); assert.equal(view.searches.length, before + 2); view.part.dispose(); view.disk.write('late/pom.xml');
});

test('a file that comes while the build files are looked for is not missed, and a search that failed is not kept', async t => {
  const view = await counted(t), first = view.names(); view.disk.write('web/pom.xml'); await first; assert.deepEqual(await view.names(), ['shop', 'api', 'web']);
  const { findFiles } = view.workspace; view.disk.write('new/pom.xml'); view.workspace.findFiles = async () => { throw Error('It broke.'); }; await assert.rejects(view.names(), /It broke/u); view.workspace.findFiles = findFiles; assert.equal((await view.names()).length, 4);
});

test('a build file that nobody told of is found once the list is some seconds old, and nobody waits for that search', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() }); const view = await counted(t); await view.names(); await fs.mkdir(view.at('far')); await fs.writeFile(view.at('far/pom.xml'), ''); t.mock.timers.tick(OLD - 1); assert.deepEqual(await view.names(), ['shop', 'api']); assert.equal(view.searches.length, 1);
  t.mock.timers.tick(1); assert.deepEqual(await view.names(), ['shop', 'api']); await new Promise(setImmediate); assert.deepEqual(await view.names(), ['shop', 'api', 'far']); assert.equal(view.searches.length, 2);
});

test('without a watcher the build files are looked for each time', async t => {
  const view = await counted(t, { isWatched: false }); assert.deepEqual(await view.names(), ['shop', 'api']); await fs.rm(view.at('api'), { recursive: true }); assert.deepEqual(await view.names(), ['shop']); assert.equal(view.searches.length, 2);
});
