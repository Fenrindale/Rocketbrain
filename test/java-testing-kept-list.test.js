'use strict';

// How long the list of tests is kept (src/java/testing-vscode.js). The build, the Java engine and the program that lists the tests are
// stand-ins that count; the folder, what is told of it and how the projects are read from it are real.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { countedDisk } = require('./helpers/counted-disk');
const { registerJavaTesting } = require('../src/java/testing-vscode');
const { registerProjectTests } = require('../src/java/project-tests-vscode');
const { registerTestRunner } = require('../src/java/test-runner-vscode');
const { describeSourceLayout } = require('../src/java/workbench-source-layout');

const TESTS = 'app/src/test/java/shop/PriceTest.java', MAIN = 'app/src/main/java/shop/Price.java', LIBRARY = 'library/src/main/java/shop/Tax.java';
const turn = () => new Promise(resolve => setImmediate(resolve));

// Windows does not move a folder while another program, such as a virus scanner, still looks at a file that was just written into it.
const { renameSync } = fs, nap = new Int32Array(new SharedArrayBuffer(4));
fs.renameSync = (from, to) => { for (let left = 100; ; left--) try { renameSync(from, to); return; } catch (error) { if (error.code !== 'EPERM' || !left) throw error; Atomics.wait(nap, 0, 0, 20); } };

class Items extends Map { add(item) { this.set(item.id, item); } replace(items) { this.clear(); for (const item of items) this.add(item); } forEach(run) { for (const item of this.values()) run(item); } }

function open(t) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-test-list-'))); t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const view = countedDisk(root), count = { builds: 0, lists: 0, runs: 0 }, during = {}, documents = [], problems = [], commands = new Map();
  for (const [name, text] of Object.entries({ [TESTS]: 'package shop;\nclass PriceTest {}\n', [MAIN]: 'package shop;\nclass Price {}\n', [LIBRARY]: 'package shop;\nclass Tax {}\n', 'app/pom.xml': '<project/>', 'app/target/classes/shop/Price.class': '' })) { fs.mkdirSync(path.dirname(view.at(name)), { recursive: true }); fs.writeFileSync(view.at(name), text); }
  const roots = ['app/src/main/java', 'app/src/test/java'].map(view.at);
  let projects = [{ root: view.at('app'), jdk: 'one', sourceRoots: roots.map((folder, at) => ({ path: folder, scope: at ? 'test' : 'main', packages: [] })) }];
  const java = { async buildWorkspace() { count.builds++; during.build?.(); }, workbench: { getSnapshot: () => ({ projects }), onDidChange: view.on('model') },
    requestWorkspaceCommand: async command => command === 'java.project.getClasspaths' ? { projectRoot: view.at('app'), classpaths: [view.at('app/target/classes')] } : { 'org.eclipse.jdt.ls.core.sourcePaths': projects[0].sourceRoots.map(root => root.path), 'org.eclipse.jdt.ls.core.vm.location': root } };
  const backend = { async discoverTests() { count.lists++; await during.list?.(); return { state: 'completed', tests: [{ id: 'class', label: 'PriceTest', kind: 'container', className: 'shop.PriceTest', uri: view.uri(view.at(TESTS)).toString() }, { id: 'price', label: 'price()', kind: 'test', className: 'shop.PriceTest', methodName: 'price' }] }; }, async runTests() { count.runs++; await during.run?.(); return { state: 'completed', summary: {} }; } };
  const run = { enqueued() {}, started() {}, passed() {}, failed() {}, errored() {}, skipped() {}, appendOutput() {}, addCoverage() {}, end() {} }, nothing = () => ({ dispose() {} });
  const vscode = { Uri: { file: view.uri, parse: view.uri }, TestRunProfileKind: {}, TestRunRequest: class { constructor(include) { this.include = include; } }, TestMessage: class {}, CancellationTokenSource: class { token = { isCancellationRequested: false, onCancellationRequested: nothing }; cancel() {} dispose() {} },
    tests: { createTestController: () => ({ items: new Items(), createTestItem: (id, label, uri) => ({ id, label, uri, children: new Items() }), createRunProfile: () => ({ dispose() {} }), createTestRun: () => run, dispose() {} }) },
    commands: { registerCommand: (id, work) => { commands.set(id, work); return nothing(); }, executeCommand: async () => undefined }, window: { createOutputChannel: () => ({ appendLine: text => problems.push(text), dispose() {} }), showErrorMessage() {} },
    workspace: { ...view.workspace, isTrusted: true, textDocuments: documents, onDidChangeTextDocument: view.on('text'), onDidSaveTextDocument: view.on('saved'), getConfiguration: () => ({ get: (_key, fallback) => fallback }), saveAll: async () => { during.save?.(); }, getWorkspaceFolder: uri => path.relative(root, uri.fsPath).startsWith('..') ? undefined : view.workspace.workspaceFolders[0] } };
  const testing = registerJavaTesting({ globalStorageUri: view.uri(path.join(root, '..', 'storage')) }, vscode, { java, backend }); t.after(() => testing.dispose());
  const totals = () => ({ ...count, searches: view.searches.length });
  return { ...view, vscode, commands, problems, testing, count, during, totals, state: () => testing.snapshot().state, run: () => testing.run({ includeIds: testing.snapshot().tests.map(item => item.nativeId) }),
    model(next) { projects = next(projects); view.fire('model'); },
    /** An open Java file: type() as a key does, undo() back to the saved text, save() as the editor writes it; the disk tells of it later. */
    edit(name) {
      const document = { languageId: 'java', uri: view.uri(view.at(name)), isDirty: false }, saved = fs.readFileSync(view.at(name), 'utf8'); let text = saved; documents.push(document);
      const change = isDirty => { document.isDirty = isDirty; view.fire('text', { document, contentChanges: [{}] }); };
      return { document, type(key) { text += key; change(true); }, undo() { text = saved; change(false); }, save() { fs.writeFileSync(view.at(name), text); document.isDirty = false; view.fire('text', { document, contentChanges: [] }); view.fire('saved', document); }, told() { view.fire('disk changed', document.uri); } };
    } };
}

test('a start saves what was typed: from the list of tests, the Run window and a row of the Project view', async t => {
  const project = open(t), { commands, during, testing, vscode } = project; await testing.discover(); let last;
  const runner = registerTestRunner(vscode, { testing, processes: { run: async ({ window }) => { last = window.testRun; return 0; } } }), rows = registerProjectTests(vscode, { testing }); t.after(() => { runner.dispose(); rows.dispose(); }); await rows.ready;
  const file = project.edit(MAIN); during.save = () => { if (file.document.isDirty) file.save(); };
  const starts = async (name, work) => { file.type(' '); const before = project.totals(); assert.equal(project.state(), 'stale'); await work(); const now = project.totals(); assert.equal(file.document.isDirty, false, name); assert.deepEqual(['builds', 'lists', 'runs'].map(key => now[key] - before[key]), [1, 1, 1], name); };
  await starts('the list', project.run); const act = commands.get('rocketbrain.java.testRunner.act'); assert.ok(last);
  await starts('Rerun', () => act({ id: last, action: 'rerun' })); await starts('coverage of a row', async () => { const { run: { nodes } } = commands.get('rocketbrain.java.testRunner.state')(last); await act({ id: last, action: 'coverage', nodeId: nodes.find(node => node.kind === 'test').id }); });
  await starts('Run of a Project row', () => commands.get('rocketbrain.java.runProjectTests')(project.uri(project.at(TESTS)))); assert.deepEqual(project.problems, []);
});

test('typing makes no list old: taken back, the tests run without a search, a build or a new list', async t => {
  const project = open(t); await project.testing.discover(); assert.equal(project.state(), 'ready'); await project.run(); const before = project.totals();
  for (const name of [TESTS, MAIN, LIBRARY]) {
    const file = project.edit(name); for (const key of '..surround with') file.type(key);
    // The lines of the list are of the saved text, and a test runs on that. Here nothing can be saved.
    assert.equal(project.state(), 'stale'); await assert.rejects(project.run(), /^Error: Save Java sources before discovering compiled tests: /, name); assert.deepEqual(project.totals(), before);
    file.undo(); assert.equal(project.state(), 'ready', name);
  }
  await project.run(); assert.deepEqual(project.totals(), { ...before, runs: before.runs + 1 });
});

test('a Java file outside the project makes no list old', async t => {
  const project = open(t); await project.testing.discover(); const file = project.edit(TESTS); file.document.uri = project.uri(path.resolve(project.at('.'), '..', 'Elsewhere.java')); file.type('x'); assert.equal(project.state(), 'ready'); project.fire('saved', file.document); assert.equal(project.state(), 'ready');
});

test('a saved source counts once, also when the disk tells of it while the tests are read', async t => {
  const project = open(t); await project.testing.discover();
  for (const name of [TESTS, MAIN, LIBRARY]) {
    const file = project.edit(name), { lists, builds } = project.count; file.type(' '); file.save(); assert.equal(project.state(), 'stale', name);
    project.during.list = file.told; await project.run(); assert.deepEqual([project.count.lists, project.count.builds, project.state()], [lists + 1, builds + 1, 'ready']);
    file.told(); assert.equal(project.state(), 'ready', 'told once more'); project.during.list = undefined; await project.run(); assert.equal(project.count.lists, lists + 1);
  }
});

test('a source that is written by another program while the tests are read is not passed over', async t => {
  const project = open(t); project.during.list = () => project.disk.write(MAIN, 'package shop;\nclass Price { int more; }\n');
  await assert.rejects(project.testing.discover(), /changed during discovery/); assert.equal(project.state(), 'stale'); project.during.list = undefined; await project.testing.discover(); assert.equal(project.state(), 'ready');
});

test('what is typed while the tests are read leaves their list as it was read', async t => {
  const project = open(t), file = project.edit(MAIN); project.during.list = () => file.type('x'); await project.testing.discover(); assert.equal(project.state(), 'stale'); file.undo(); assert.equal(project.state(), 'ready');
});

test('a source, a folder or a build file that came, went, moved or changed is seen at the next request, in the app or outside', async t => {
  const project = open(t), at = { new: 'app/src/test/java/shop/NewTest.java', moved: 'app/src/test/java/store/NewTest.java' };
  await project.testing.discover();
  const seen = async (what, act) => { const { lists } = project.count; act(); assert.equal(project.state(), 'stale', what); await project.testing.discover(); assert.deepEqual([project.count.lists, project.state()], [lists + 1, 'ready'], what); };
  for (const [who, by] of [['app', project.app], ['disk', project.disk]]) {
    await seen(`${who}: new`, () => by.write(at.new, 'package shop;')); await seen(`${who}: moved`, () => by.move(at.new, at.moved)); await seen(`${who}: folder moved`, () => by.move('app/src/test/java/store', 'app/src/test/java/again')); await seen(`${who}: folder gone`, () => by.remove('app/src/test/java/again'));
    await seen(`${who}: other module`, () => by.write(`library/src/main/java/shop/${who}.java`, 'package shop;'));
    const { lists } = project.count; by.move('app/src', 'app/kept'); assert.equal(project.state(), 'stale'); assert.deepEqual((await project.testing.discover()).tests, [], 'without its sources the project has no tests'); assert.equal(project.count.lists, lists);
    await seen(`${who}: and back`, () => by.move('app/kept', 'app/src'));
  }
  for (const name of ['app/pom.xml', 'settings.gradle', 'app/build.gradle.kts', 'gradle/libs.versions.toml', 'app/app.iml', '.idea/libraries/junit.xml']) await seen(name, () => project.disk.write(name, '<project> </project>'));
  await seen('folders', () => project.fire('folders', {}));
});

test('a source or a folder that came back while the list was old is seen when it goes once more', async t => {
  const project = open(t), name = 'app/src/test/java/shop/NewTest.java', folder = 'app/src/test/java/shop', kept = 'kept/shop';
  for (const by of [project.disk, project.app]) {
    project.disk.write(name, 'package shop;'); await project.testing.discover();
    by.remove(name); assert.equal(project.state(), 'stale'); project.disk.write(name, 'package shop;'); await project.testing.discover(); assert.equal(project.state(), 'ready');
    project.disk.remove(name); assert.equal(project.state(), 'stale', 'the file'); await project.testing.discover();
    by.move(folder, kept); assert.equal(project.state(), 'stale'); project.disk.move(kept, folder); await project.testing.discover(); assert.equal(project.state(), 'ready');
    project.disk.move(folder, kept); assert.equal(project.state(), 'stale', 'the folder'); project.disk.move(kept, folder);
  }
  // Of a folder that comes back with its files only the folder is told.
  project.disk.write(name, 'package shop;'); await project.testing.discover(); project.disk.remove(name); project.disk.move(folder, kept); fs.writeFileSync(project.at(`${kept}/NewTest.java`), 'package shop;'); project.disk.move(kept, folder);
  await project.testing.discover(); assert.equal(project.state(), 'ready'); project.disk.remove(name); assert.equal(project.state(), 'stale', 'a file that came with its folder');
});

/** A module of the Java model that has no tests; its generated sources are made by the build. */
const withLibrary = project => project.model(projects => [...projects, { root: project.at('library'), sourceRoots: ['src/main/java', 'target/generated-sources/annotations'].map(name => ({ path: project.at(`library/${name}`), packages: [] })) }]);

test('a folder that comes, goes or moves in a module without tests makes the list old like a single source of it', async t => {
  const project = open(t), sources = 'library/src/main/java/shop'; await project.testing.discover(); project.disk.write('notes.txt', ''); assert.equal(project.state(), 'ready');
  // The engine reads this module only now.
  withLibrary(project); project.disk.write(`${sources}/out/Flow.java`, 'package shop.out;'); await project.testing.discover();
  const seen = async (what, act) => { const { builds } = project.count; act(); assert.equal(project.state(), 'stale', what); await project.run(); assert.deepEqual([project.count.builds, project.state()], [builds + 1, 'ready'], what); };
  for (const [who, by] of [['disk', project.disk], ['app', project.app]]) {
    await seen(`${who}: package moved out`, () => by.move(sources, 'library/aside')); await seen(`${who}: and back`, () => by.move('library/aside', sources));
    await seen(`${who}: all sources`, () => by.move('library/src', 'library/aside')); await seen(`${who}: and back`, () => by.move('library/aside', 'library/src'));
  }
  await seen('a package that is called as a folder of the build', () => project.disk.write(`${sources}/out/Flow.java`, 'package shop.out; class Flow {}'));
  // A source folder that is gone is still one of the project, as the model says it.
  project.model(projects => projects.map(item => ({ ...item, sourceRoots: item.sourceRoots.map(root => root.path === project.at('library/src/main/java') ? { ...root, unavailable: true } : root) })));
  project.disk.move('library/src', 'library/aside'); await project.testing.discover(); await seen('a source folder that comes back', () => project.disk.move('library/aside', 'library/src'));
  await seen('deleted', () => project.disk.remove(sources));
  const { builds } = project.count;
  for (const name of ['library/target/generated-sources/annotations/shop', 'library/target', 'library/logs', 'logs']) { project.disk.write(`${name}/x`, ''); project.fire('disk new', project.uri(project.at(name))); assert.equal(project.state(), 'ready', name); project.disk.remove(name); assert.equal(project.state(), 'ready', name); }
  await project.run(); assert.equal(project.count.builds, builds);
});

test('a package folder that moves while the tests are read for the first time is not passed over', async t => {
  for (const name of ['app/src/main/java/shop', 'library/src/main/java/shop']) {
    const project = open(t); withLibrary(project); project.during.list = () => project.disk.move(name, 'aside');
    await assert.rejects(project.testing.discover(), /changed during discovery/, name);
  }
});

test('a folder that another one replaced within a moment makes the list old, a file in its place does not', async t => {
  const project = open(t); withLibrary(project); await project.testing.discover();
  // The editor joins the end of a folder and the new one with its name to one change of it, and says nothing of the files.
  const exchange = name => { const made = project.at('made'); fs.mkdirSync(made); fs.writeFileSync(path.join(made, 'Other.java'), 'package shop;'); fs.rmSync(project.at(name), { recursive: true }); fs.renameSync(made, project.at(name)); project.fire('disk changed', project.uri(project.at(name))); };
  for (const name of ['app/src/test/java/shop', 'library/src/main/java/shop', 'app/src/main', 'library']) {
    const { builds, lists } = project.count; exchange(name); assert.equal(project.state(), 'stale', name);
    await project.run(); assert.deepEqual([project.count.builds, project.count.lists, project.state()], [builds + 1, lists + 1, 'ready'], name);
    if (name === 'app/src/main') project.disk.write(MAIN, 'package shop;'); await project.testing.discover();
  }
  const license = 'app/src/main/java/LICENSE'; project.disk.write(license, 'x'); await project.testing.discover(); project.disk.write(license, 'xy'); assert.equal(project.state(), 'ready');
});

/** A module as the model describes it from what the engine says: its folder, its source folders and the folder of its classes. */
function moduleOf(project, name, sources, output) {
  const folders = sources.map(project.at), module = { root: project.at(name), name, sourceRoots: folders.map(folder => ({ path: folder, packages: [] })) };
  describeSourceLayout(module, folders.map(folder => ({ kind: 3, path: folder })), project.at(output)); return module;
}

test('a build that writes classes and sources below the source folders does not stop the reading of the tests', async t => {
  const generated = 'app/target/generated-sources/annotations', made = `${generated}/shop/Made.java`;
  // Where the folder of a module is its source folder, too, the classes lie below the sources, or each beside its source.
  for (const [sources, output, outputOfLibrary] of [[['app/src/main/java', 'app/src/test/java', generated], 'app/target/classes', 'library/bin'], [['app'], 'app/bin', 'library']]) {
    const project = open(t), { disk } = project, isGenerating = sources.includes(generated), outputs = [output, outputOfLibrary].filter(name => name !== 'library');
    const tell = (what, name) => project.fire(`disk ${what}`, project.uri(project.at(name))), isThere = name => fs.existsSync(project.at(name));
    // It begins with empty folders, and of a folder that is there again the disk may tell one change.
    const renew = name => { const had = isThere(name), made = name.split('/').map((_, at, parts) => parts.slice(0, at + 1).join('/')); if (had) disk.remove(name); const missing = made.filter(folder => !isThere(folder));
      fs.mkdirSync(project.at(name), { recursive: true }); for (const folder of missing) tell('new', folder); if (had) tell('changed', name); };
    project.during.build = () => { for (const name of [...outputs, ...isGenerating ? [generated] : []]) { renew(name); renew(`${name}/shop`); } if (isGenerating) disk.write(made, `// ${project.count.builds}`); };
    project.model(() => [moduleOf(project, 'app', sources, output), moduleOf(project, 'library', ['library'], outputOfLibrary)]);
    for (let time = 0; time < 3; time++) { await project.testing.discover(); assert.equal(project.state(), 'ready'); }
    disk.write('library/.git/refs/main', 'x'); disk.remove('library/.git/refs'); outputs.forEach(disk.remove); assert.equal(project.state(), 'ready', 'no sources');
    disk.move('library/src/main/java/shop', 'library/src/main/java/store'); assert.equal(project.state(), 'stale', 'a package'); await project.testing.discover();
    if (!isGenerating) continue;
    disk.write(made, 'of another program'); assert.equal(project.state(), 'stale', 'generated by another program');
    // Of a folder that is not there when the projects are read, the model knows no more than its name.
    disk.remove('app/target');
    project.model(projects => projects.map(item => ({ ...item, sourceRoots: item.sourceRoots.map(({ generated: isMade, ...root }) => isMade ? { path: root.path, unavailable: true, packages: [] } : root) })));
    await project.testing.discover(); assert.equal(project.state(), 'ready');
  }
});

test('what a build or a run writes makes no list old', async t => {
  const project = open(t); await project.testing.discover();
  for (const name of ['app/target/classes/shop/Price.class', 'app/target/generated-sources/shop/Made.java', 'build/tool/Made.java', 'app/logs/run.log', 'notes.txt', 'app/src/test/resources/seen.json', '.idea/workspace.xml', 'node_modules/x/A.java']) { project.disk.write(name, 'x'); project.disk.write(name, 'xy'); assert.equal(project.state(), 'ready', name); }
  project.fire('disk new', project.uri(project.at('app/logs'))); project.fire('disk gone', project.uri(project.at('app/logs'))); assert.equal(project.state(), 'ready', 'a folder without sources');
});

test('the lines of a coverage are not shown in a text that was typed in meanwhile, and the list stays', async t => {
  const project = open(t), file = project.edit(MAIN); await project.testing.discover(); project.during.run = () => { file.type('x'); file.undo(); }; const report = await project.run(); assert.equal(report.sourceChanged, true); assert.equal(project.state(), 'ready');
  project.during.run = undefined; assert.equal((await project.run()).sourceChanged, false); assert.equal(project.count.lists, 1);
});

test('the list is an old one when the engine has read other projects, not when it says the same again', async t => {
  const project = open(t), other = jdk => project.model(projects => projects.map(item => ({ ...item, jdk }))); await project.testing.discover();
  project.model(projects => structuredClone(projects)); assert.equal(project.state(), 'ready'); other('two'); assert.equal(project.state(), 'stale'); await project.run(); assert.equal(project.state(), 'ready');
  // Who waits for the tests that are being read gets them; the next request reads new ones.
  project.during.list = () => other('three'); await project.testing.discover(); assert.equal(project.state(), 'ready'); await turn(); assert.equal(project.state(), 'stale');
  project.during.list = undefined; project.during.run = () => other('four'); await project.run(); await turn(); assert.equal(project.state(), 'stale');
});
