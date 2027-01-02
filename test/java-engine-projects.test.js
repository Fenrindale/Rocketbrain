'use strict';

// The way from a word of the engine to the projects of the window: the real src/java/index.js and src/java/workbench.js with the real client
// library (helpers/engine-wire.js). The tests beside this one look at each half alone.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { setTimeout: wait } = require('node:timers/promises');
const { pathToFileURL } = require('node:url');
const { startEngine } = require('./helpers/engine-wire');
const { registerBuildToolWindows, command } = require('../src/java/build-tool-windows-vscode');

async function until(check, time = 10_000) { for (const end = Date.now() + time; !check();) { if (Date.now() > end) throw Error('It did not happen.'); await wait(10); } }

/**
 * A Maven project of one file with an engine that knows it. `on(command, given)` runs before the engine answers a command, `build(method, params)` is
 * its answer to a build. `isLinked`: the folder is opened through a link.
 */
async function shop(t, { isLinked = false } = {}) {
  const base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-engine-projects-'))), root = path.join(base, 'shop'), sources = path.join(root, 'src', 'main', 'java'), uri = pathToFileURL(root).href;
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  fs.mkdirSync(path.join(sources, 'demo'), { recursive: true }); fs.writeFileSync(path.join(root, 'pom.xml'), '<project><modelVersion>4.0.0</modelVersion></project>'); fs.writeFileSync(path.join(sources, 'demo', 'Main.java'), 'package demo; class Main {}');
  const asked = [], values = new Map(), memory = { get: (key, fallback) => values.get(key) ?? fallback, async update(key, value) { values.set(key, value); } }, engineOf = { libraries: [], sources: [sources], projects: [uri], others: [], on: () => {}, build: () => 1 }, builds = [];
  const opened = isLinked ? path.join(base, 'link') : root; if (isLinked) fs.symlinkSync(root, opened, process.platform === 'win32' ? 'junction' : 'dir');
  // Only who asks for them is told of projects without Java, as a Maven root that holds modules.
  const answers = { 'java.project.getAll': given => [...given?.length ? engineOf.others : [], ...engineOf.projects], 'java.project.getClasspaths': () => ({ projectRoot: uri, classpaths: engineOf.libraries, modulepaths: [] }),
    'java.project.getSettings': () => ({ 'org.eclipse.jdt.ls.core.sourcePaths': engineOf.sources, 'org.eclipse.jdt.ls.core.outputPath': path.join(root, 'target', 'classes'), 'org.eclipse.jdt.ls.core.natureIds': ['org.eclipse.jdt.core.javanature', 'org.eclipse.m2e.core.maven2Nature'] }) };
  const run = await startEngine({ parts: ['workbench', 'workbench-model'], context: { workspaceState: memory, globalState: memory, storageUri: { fsPath: path.join(base, 'storage') }, globalStorageUri: { fsPath: path.join(base, 'global') }, secrets: { async get() {}, async store() {}, async delete() {} } },
    prepare: ({ vscode }) => { const folder = { uri: vscode.Uri.file(opened), name: 'shop', index: 0 }; Object.assign(vscode.workspace, { workspaceFolders: [folder], getWorkspaceFolder: () => folder, findFiles: async () => [] }); },
    async answer(method, params) {
      if (/^java\/build/u.test(method)) { const [given] = [params].flat(); builds.push([method, given]); return engineOf.build(method, given); }
      const [{ command, arguments: given } = {}] = [params].flat(); if (method !== 'workspace/executeCommand') return engineOf.other?.(method, params) ?? null; asked.push(command); await engineOf.on(command, given); return answers[command]?.(given) ?? null;
    } });
  t.after(() => run.stop());
  const { engine, java } = run, told = []; java.workbench.onDidChange(() => told.push(java.workbench.getSnapshot().projects));
  return { ...run, root, opened, uri, told, asked, builds, engineOf, reads: () => asked.filter(name => name === 'java.project.getSettings').length,
    status: type => engine.sendNotification('language/status', { type, message: 'OK' }), event: eventType => engine.sendNotification('language/eventNotification', { eventType, data: uri }) };
}

test('the word of the engine that an import is done leads to one more reading of the projects', async t => {
  const { java, uri, told, reads, status, event, engineOf, root } = await shop(t);
  await status('ProjectStatus'); await wait(1300); assert.equal(reads(), 0, 'not before the engine is ready');
  await status('ServiceReady'); await until(() => told.length === 1); await wait(1500); assert.deepEqual([reads(), told.length], [1, 1]);
  await java.workbench.resyncProject({ projectUri: uri, allowProjectExecution: true }); assert.deepEqual([reads(), told.length], [2, 2]);
  await event(100); await wait(1300); assert.deepEqual([reads(), told.length], [2, 2], 'the import goes on');
  // Told also when the projects are the same: what the tests can use isn't in them.
  await status('ProjectStatus'); await until(() => told.length === 3, 3000); await wait(2500); assert.deepEqual([reads(), told.length], [3, 3]);
  engineOf.libraries = [path.join(root, 'lib', 'more.jar')]; await event(100); await until(() => told.length === 4); assert.deepEqual(told[3][0].libraries.map(item => item.name), ['more.jar']);
});

test('an engine that is stopped or breaks down while the projects are read is not started again by who waits for them', async t => {
  for (const [state, end] of [['stopped', ({ java }) => java.stop()], ['error', ({ client }) => client().handleConnectionClosed()]]) for (const held of ['java.project.getAll', 'java.project.getSettings']) {
    const run = await shop(t), { java, client, status, engineOf } = run, first = client(); let reached; const isReached = new Promise(resolve => { reached = resolve; });
    // Who asks while the list of projects is on its way shares the reading, and who asks later waits for the next one.
    engineOf.on = command => command === held ? new Promise(() => { reached(); }) : undefined;
    await status('ServiceReady'); await isReached; const waits = assert.rejects(java.workbench.refresh()); await end(run); await waits;
    await wait(100); assert.equal(java.getState().state, state, held); assert.equal(client(), first);
  }
});

/** The Maven and Gradle tool windows beside a shop. `asks` answers the questions, `errors` are the messages that nobody has closed. */
function buildWindows(t, { java, editor }, asks = (_text, _options, button) => button) {
  const { vscode, commands } = editor, errors = [], questions = [];
  vscode.window.showWarningMessage = async (...values) => { questions.push(values[0]); return asks(...values); };
  vscode.window.showErrorMessage = text => { errors.push(text); return new Promise(() => {}); };
  const windows = registerBuildToolWindows(vscode, java.workbench, { appendLine() {} }); t.after(() => windows.dispose());
  return { errors, questions, press: name => commands[command('maven', name)](), rows: group => { const { roots } = windows.getModel('maven'); return group ? roots.flatMap(row => row.children.find(child => child.label === group).children.map(child => child.label)) : roots.map(row => [row.label, ...row.children.map(child => child.label)]); } };
}

test('the Maven tool window follows the projects, whoever read them', async t => {
  const run = await shop(t), { status, told, editor, root, engineOf } = run, { rows } = buildWindows(t, run), groups = ['Lifecycle', 'Plugins', 'Dependencies'];
  assert.deepEqual(rows(), [], 'open before the engine has read anything');
  await status('ServiceReady'); await until(() => told.length === 1); assert.deepEqual(rows(), [['shop', ...groups]]);
  fs.writeFileSync(path.join(root, 'pom.xml'), '<project><modelVersion>4.0.0</modelVersion><profiles><profile><id>local</id></profile></profiles></project>'); editor.seen('Change', path.join(root, 'pom.xml'));
  await until(() => told.length === 2); assert.deepEqual(rows(), [['shop', 'Lifecycle', 'Plugins', 'Profiles', 'Dependencies']]);
  // The engine no longer has it: nothing of the old tree is left.
  engineOf.projects = []; editor.seen('Change', path.join(root, 'pom.xml')); await until(() => told.length === 3); assert.deepEqual(rows(), []);
});

test('Reload All Maven Projects takes a pom.xml that was saved before, or while it asks', async t => {
  const run = await shop(t), { status, told, editor, root, asked } = run, pom = path.join(root, 'pom.xml'); let during = () => {};
  const save = text => { fs.writeFileSync(pom, `<project><modelVersion>4.0.0</modelVersion><!-- ${text} --></project>`); editor.seen('Change', pom); };
  const { press, errors, questions } = buildWindows(t, run, async (_text, _options, button) => { await during(); return button; }), imports = () => asked.filter(name => name === 'java.project.changeImportedProjects').length;
  await status('ServiceReady'); await until(() => told.length === 1);
  save('one'); await until(() => told.length === 2); assert.equal((await press('reloadAll'))?.length, 1); assert.deepEqual([errors, imports()], [[], 1]);
  // Saved a moment ago: the projects are read again while the question stands there.
  save('two'); const read = told.length; during = () => until(() => told.length > read); assert.equal((await press('reloadAll'))?.length, 1); assert.deepEqual([errors, imports()], [[], 2]);
  save('three'); const again = told.length; during = () => until(() => told.length > again); assert.ok(await press('reload')); assert.deepEqual([errors, imports()], [[], 3]);
  assert.equal(questions[0], 'Reload the Maven project shop? Build configuration may run during import.');
  // What is saved after the question was asked has not been looked at.
  during = () => { save('four'); }; assert.equal(await press('reloadAll'), null); assert.match(errors[0], /^Maven: The reviewed build descriptor/u); assert.equal(imports(), 3);
});

test('Reload All Maven Projects goes through for a root whose modules are not proven, and names the ones that are missing', async t => {
  const own = '<modelVersion>4.0.0</modelVersion><groupId>demo</groupId><artifactId>all</artifactId><version>1</version><packaging>pom</packaging>', child = '<project><modelVersion>4.0.0</modelVersion><parent><groupId>demo</groupId><artifactId>all</artifactId><version>1</version></parent><artifactId>core</artifactId></project>';
  for (const [rest, core, expected] of [
    ['<modules><module>core</module><module>tool</module></modules>', child, ['Maven: shop names a module without a pom.xml: tool']], ['<modules><module>gone</module><module>core</module><module>tool</module><module>${more}</module></modules>', child, ['Maven: shop names modules without a pom.xml: gone, tool']],
    ['<modules><module>core</module></modules><profiles><profile><id>local</id></profile></profiles>', child, []], ['<modules><module>core/pom.xml</module></modules>', child, []], ['<modules><module>core</module></modules>', '<project><modelVersion>4.0.0</modelVersion><groupId>other</groupId><artifactId>core</artifactId><version>2</version></project>', []]]) {
    const run = await shop(t), { status, told, root, uri, engineOf, asked } = run, sources = path.join(root, 'core', 'src', 'main', 'java');
    fs.writeFileSync(path.join(root, 'pom.xml'), `<project>${own}${rest}</project>`); fs.rmSync(path.join(root, 'src'), { recursive: true }); fs.mkdirSync(sources, { recursive: true }); fs.writeFileSync(path.join(sources, 'Main.java'), 'class Main {}'); fs.writeFileSync(path.join(root, 'core', 'pom.xml'), core); fs.mkdirSync(path.join(root, 'tool'));
    Object.assign(engineOf, { others: [uri], projects: [pathToFileURL(path.join(root, 'core')).href], sources: [sources] }); const { press, errors, questions, rows } = buildWindows(t, run);
    await status('ServiceReady'); await until(() => told.length === 1); assert.deepEqual(rows().map(list => [list[0], list.at(-1)]), [['all', 'core']], 'the module stands below the project that names it, each with the name of its POM');
    assert.equal((await press('reloadAll'))?.length, 2, rest); assert.deepEqual([errors, questions.slice(1), asked.filter(name => name === 'java.project.changeImportedProjects').length], [[], expected, 2], rest);
    // An engine that no longer has the root did not reload it.
    engineOf.on = (command, given) => { if (command === 'java.project.changeImportedProjects' && given[1].includes(uri)) engineOf.others = []; }; assert.equal(await press('reloadAll'), null, rest); assert.match(errors[0], /did not confirm the selected maven project model/u);
  }
});

test('the buttons of the Maven tool window work while an error message stands there', async t => {
  const run = await shop(t), { status, told, reads, engineOf } = run, { press, errors } = buildWindows(t, run);
  await status('ServiceReady'); await until(() => told.length === 1);
  engineOf.on = command => { if (command === 'java.project.changeImportedProjects') throw Error('The import failed.'); };
  assert.equal(await press('reloadAll'), null); assert.equal(errors.length, 1); const before = reads(); await press('refresh'); assert.equal(reads(), before + 1);
  engineOf.on = () => {}; assert.equal((await press('reloadAll'))?.length, 1); assert.equal(errors.length, 1);
  // The folder went a moment ago, and the projects were not read since.
  fs.renameSync(run.root, run.root + '-away'); assert.equal(await press('reloadAll'), null); assert.equal(errors[1], 'Maven: shop: The folder of the project is gone.');
  fs.renameSync(run.root + '-away', run.root); assert.equal((await press('reloadAll'))?.length, 1);
});

/** A shop whose engine compiles: Main and Other of the package demo. */
async function compiling(t, options) {
  const run = await shop(t, options), { root, status, told, editor, engineOf, builds } = run, source = path.join(root, 'src', 'main', 'java', 'demo'), classes = path.join(root, 'target', 'classes', 'demo');
  fs.writeFileSync(path.join(source, 'Other.java'), 'package demo; class Other {}'); const compile = (...names) => { fs.mkdirSync(classes, { recursive: true }); for (const name of names) fs.writeFileSync(path.join(classes, name + '.class'), ''); };
  // As the real one: only a build of everything writes classes of sources that have not changed.
  engineOf.build = (method, params) => { if (method === 'java/buildWorkspace' ? params : params.isFullBuild) compile('Main', 'Other'); return 1; };
  editor.vscode.languages.getDiagnostics = () => []; compile('Main', 'Other'); await status('ServiceReady'); await until(() => told.length === 1);
  const full = () => builds.splice(0).map(([, params]) => typeof params === 'boolean' ? params : params.isFullBuild);
  return { ...run, compile, classes, full, press: name => editor.commands['rocketbrain.java.workbench.' + name](), clean: () => { fs.rmSync(path.join(run.opened, 'target'), { recursive: true, force: true }); editor.seen('Delete', path.join(run.opened, 'target')); } };
}

test('a build writes the classes again that were deleted outside, whoever asks for it', async t => {
  for (const options of [{}, { isLinked: true }]) {
    const { java, uri, press, clean, compile, classes, full, builds, asked, editor } = await compiling(t, options), sent = [], names = () => fs.readdirSync(classes); editor.vscode.commands.executeCommand = async (name, message) => { if (/buildWindow|build/iu.test(name)) sent.push(message); };
    assert.equal((await press('build')).state, 'succeeded'); assert.deepEqual(full(), [false]);
    clean(); assert.equal((await press('build')).state, 'succeeded'); assert.deepEqual([full(), names()], [[true], ['Main.class', 'Other.class']]); await press('build'); assert.deepEqual(full(), [false]);
    assert.deepEqual(sent.filter(item => item?.type === 'end').map(item => item.upToDate), [false, false, true]);
    // The engine compiles a file that is saved, and then the folder is there again with only that.
    clean(); compile('Main'); await press('build'); assert.deepEqual([full(), names()], [[true], ['Main.class', 'Other.class']]); await press('build'); assert.deepEqual(full(), [false]);
    // Another tool wrote them anew.
    clean(); compile('Main', 'Other'); await press('build'); assert.deepEqual(full(), [false]);
    // The build before a run and before a debug session is a command of the debugger, which compiles changes only.
    clean(); asked.length = 0; await java.executeWorkspaceCommand('vscode.java.buildWorkspace', '{}'); assert.deepEqual([full(), names(), asked], [[true], ['Main.class', 'Other.class'], ['vscode.java.buildWorkspace']]);
    await java.executeWorkspaceCommand('vscode.java.buildWorkspace', '{}'); assert.deepEqual(full(), []);
    // One module; whatever way its address is written.
    clean(); assert.equal(await java.buildProjects([uri]), 1); assert.deepEqual(builds.at(-1), ['java/buildProjects', { identifiers: [{ uri }], isFullBuild: true }]); full(); await java.buildProjects([uri]); assert.deepEqual(full(), [false]);
  }
});

test('a file that never becomes a class of its name asks for one build of everything after its folder was deleted, not for each', async t => {
  const { java, uri, press, clean, compile, engineOf, full } = await compiling(t); engineOf.build = () => { compile('Main'); return 1; };
  await press('build'); assert.deepEqual(full(), [false], 'nothing was deleted'); clean(); compile('Main'); await press('build'); await press('build'); assert.deepEqual(full(), [true, false]);
  clean(); compile('Main'); await java.buildProjects([uri]); await java.buildProjects([uri]); assert.deepEqual(full(), [true, false]);
  // Nor does a project that the engine cannot compile at all.
  engineOf.build = () => 2; clean(); await press('build'); await press('build'); assert.deepEqual(full(), [true, false]); compile('Main', 'Other'); await press('build'); clean(); await press('build'); assert.deepEqual(full(), [false, true]);
  // A build that did not go through has compiled nothing.
  engineOf.build = () => 0; clean(); compile('Main'); await press('build'); await press('build'); assert.deepEqual(full(), [true, true]);
});

test('a build begins when the engine has heard of the files that came a moment ago', async t => {
  const { root, press, editor, wire, engineOf } = await compiling(t), seen = [], file = path.join(root, 'src', 'main', 'java', 'demo', 'Late.java');
  engineOf.build = () => { seen.push(wire.filter(item => item.method === 'workspace/didChangeWatchedFiles').flatMap(item => item.params.changes).some(item => item.uri.endsWith('Late.java'))); return 1; };
  fs.writeFileSync(file, 'package demo; class Late {}'); editor.seen('Create', file); await press('build'); assert.deepEqual(seen, [true]);
  // The editor sees it on the disk only a moment after it was written, and then the build has been asked for.
  await wait(400); const later = path.join(path.dirname(file), 'Later.java'); engineOf.build = () => { seen.push(wire.filter(item => item.method === 'workspace/didChangeWatchedFiles').flatMap(item => item.params.changes).some(item => item.uri.endsWith('Later.java'))); return 1; };
  fs.writeFileSync(later, 'package demo; class Later {}'); setTimeout(() => editor.seen('Create', later), 70); await press('build'); assert.deepEqual(seen.splice(1), [true]);
  // Also when its package is called like a folder that builds fill.
  const inside = path.join(root, 'src', 'main', 'java', 'demo', 'build', 'Late.java'); fs.mkdirSync(path.dirname(inside)); fs.writeFileSync(inside, 'package demo.build; class Late {}'); await wait(400);
  engineOf.build = () => { seen.push(wire.filter(item => item.method === 'workspace/didChangeWatchedFiles').flatMap(item => item.params.changes).some(item => item.uri.endsWith('build/Late.java'))); return 1; };
  editor.seen('Create', inside); await press('build'); assert.deepEqual(seen, [true, true]);
  // What a build writes itself is nothing to wait for, and nothing holds a build up without end.
  await wait(400); const startOf = async () => { const start = Date.now(); let began; engineOf.build = () => { began = Date.now() - start; return 1; }; await press('build'); return began; };
  editor.seen('Create', path.join(root, 'target', 'classes', 'demo', 'Late.class')); editor.seen('Create', path.join(root, 'target', 'classes', 'more')); assert.ok(await startOf() < 300);
  // The engine is told at once of what the editor saves itself. A build file is no part of that, nor is what comes later.
  const saved = async (name, what = 'Change', pause = 30) => { await wait(400); const document = editor.open(name, 'package demo;'); editor.save(document); if (pause > 1000) await wait(pause); setTimeout(() => editor.seen(what, name), 30); return startOf(); };
  assert.ok(await saved(file) < 300); for (const more of [[path.join(root, 'pom.xml')], [file, 'Create'], [file, 'Change', 1100]]) { const began = await saved(...more); assert.ok(began >= 370, `${more}: ${began}`); }
  editor.seen('Change', file); const busy = setInterval(() => editor.seen('Change', file), 50), began = await startOf(); clearInterval(busy); assert.ok(began >= 2900 && began < 6000, String(began));
});

test('a project that is opened through a link has the paths of the editor in the window and its real ones in the engine', async t => {
  const run = await shop(t, { isLinked: true }), { root, opened, status, told, java, editor, wire, engineOf, gathered } = run, real = path.join(root, 'src', 'main', 'java', 'demo', 'Main.java'), file = path.join(opened, 'src', 'main', 'java', 'demo', 'Main.java');
  const address = place => pathToFileURL(place).href, provider = editor.providers.createTreeView.find(([id]) => id === 'rocketbrain.javaProjects')[1].treeDataProvider;
  await status('ServiceReady'); await until(() => told.length === 1);
  const [project] = java.workbench.getSnapshot().projects; assert.deepEqual([project.root, project.sourceRoots.map(item => [item.path, item.packages.map(one => one.files.map(each => each.path))])], [opened, [[path.join(opened, 'src', 'main', 'java'), [[file]]]]]);
  const rows = await provider.getChildren(); assert.deepEqual(rows.map(row => provider.getTreeItem(row).values[0]), ['shop']);
  // What the editor says about a file reaches the engine with the address that it knows, and an answer comes back with the one of the editor.
  editor.open(file, 'package demo; class Main {}'); editor.seen('Change', file); await gathered();
  assert.deepEqual([wire.find(item => item.method === 'textDocument/didOpen').params.textDocument.uri, wire.filter(item => item.method === 'workspace/didChangeWatchedFiles').at(-1).params.changes.every(item => item.uri === address(real))], [address(real), true]);
  const range = { start: { line: 0, character: 0 }, end: { line: 0, character: 1 } }; let asked; engineOf.other = (method, params) => { if (method !== 'textDocument/definition') return null; asked = params.textDocument.uri; return [{ uri: address(real), range }]; };
  const [found] = await java.engineLocations('declaration', { textDocument: { uri: address(file) }, position: range.start }); assert.deepEqual([asked, String(found.uri)], [address(real), address(file)]);
  // A saved file that says another package moves in the list.
  fs.writeFileSync(real, 'package other; class Main {}'); editor.seen('Change', file); await until(() => told.length === 2);
  assert.deepEqual(told[1][0].sourceRoots[0].packages.map(item => item.name), ['other']);
});

test('a source folder that is not there has its short name, and what a project compiles is none of its dependencies', async t => {
  const run = await shop(t), { root, status, told, editor, engineOf } = run, { rows } = buildWindows(t, run), provider = editor.providers.createTreeView.find(([id]) => id === 'rocketbrain.javaProjects')[1].treeDataProvider;
  const under = async (row, path = []) => { for (const child of await provider.getChildren(row)) { const label = provider.getTreeItem(child).values[0]; path.push(label); await under(child, path); } return path; };
  engineOf.sources = [...engineOf.sources, path.join(root, 'target', 'generated-sources', 'annotations')]; engineOf.libraries = [path.join(root, 'target', 'classes'), path.join(root, 'lib', 'more.jar')];
  await status('ServiceReady'); await until(() => told.length === 1);
  assert.deepEqual((await under()).filter(label => !['Source roots', 'demo'].includes(label)).slice(0, 7), ['shop', path.join('src', 'main', 'java'), 'Main.java', path.join('target', 'generated-sources', 'annotations'), 'Build outputs', path.join('target', 'classes'), 'Dependencies · 1']);
  assert.deepEqual([(await under()).includes('more.jar'), rows()[0].length, rows('Dependencies')], [true, 4, ['more.jar']]);
});
