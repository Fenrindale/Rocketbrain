'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {projectTestRows,registerProjectTests,rowTests,sourceTestClass,testClasses} = require('../src/java/project-tests-vscode');

const app = path.resolve('/work/app'), root = path.join(app, 'src', 'test', 'java');
const file = (...parts) => path.join(root, ...parts);
const uri = target => pathToFileURL(target).href;
const snapshot = (state = 'ready') => ({ state, projects: [{ id: 'one', label: 'app', workspace: app }], tests: [
  { kind: 'container', label: 'JUnit Vintage', id: '[engine:junit-vintage]', projectId: 'one', nativeId: 'engine' },
  { kind: 'container', label: 'CalcTest', className: 'demo.CalcTest', uri: uri(file('demo', 'CalcTest.java')), projectId: 'one', nativeId: 'calc' },
  { kind: 'test', label: 'adds', className: 'demo.CalcTest', methodName: 'adds', uri: uri(file('demo', 'CalcTest.java')), projectId: 'one', nativeId: 'calc-adds' },
  { kind: 'container', label: 'Inner', className: 'demo.CalcTest$Inner', uri: uri(file('demo', 'CalcTest.java')), projectId: 'one', nativeId: 'calc-inner' },
  { kind: 'container', label: 'DeepTest', className: 'demo.deep.DeepTest', uri: uri(file('demo', 'deep', 'DeepTest.java')), projectId: 'one', nativeId: 'deep' }] });

test('each folder and file with tests gets the name IntelliJ IDEA gives its run row', () => {
  const classes = testClasses(snapshot());
  assert.deepEqual(classes.map(item => [item.nativeId, item.root]), [['calc', root], ['deep', root]]);
  assert.deepEqual(rowTests(classes, file('demo', 'CalcTest.java')).row, 'CalcTest');
  assert.deepEqual([rowTests(classes, file('demo')).row, rowTests(classes, file('demo')).run], ["Tests in 'demo'", 'demo in app']);
  assert.deepEqual([rowTests(classes, file('demo', 'deep')).row, rowTests(classes, file('demo', 'deep')).run], ["Tests in 'demo.deep'", 'demo.deep in app']);
  assert.deepEqual([rowTests(classes, root).row, rowTests(classes, root).run], ['All Tests', 'All in app']);
  assert.deepEqual(rowTests(classes, app).classes.map(item => item.nativeId), ['calc', 'deep']);
  assert.equal(rowTests(classes, path.join(app, 'lib')), null);
  const rows = new Map(projectTestRows(snapshot(), target => target));
  assert.deepEqual([...rows.keys()], [file('demo', 'CalcTest.java'), file('demo'), root, path.dirname(root), path.join(app, 'src'), app, file('demo', 'deep', 'DeepTest.java'), file('demo', 'deep')]);
  assert.equal(rows.get(path.join(app, 'src')), 'All Tests');
});

test('the rows come from the test sources before the first discovery, and follow them as they change', async () => {
  const junit = (name, pack) => `package ${pack};\nimport org.junit.Test;\npublic class ${name} { @Test public void runs() {} }\n`;
  const text = new Map([[file('demo', 'CalcTest.java'), junit('CalcTest', 'demo')],
    [file('demo', 'Helper.java'), 'package demo;\npublic class Helper {}\n'],
    [file('demo', 'Misplaced.java'), junit('Misplaced', 'other.place')]]);
  assert.deepEqual(sourceTestClass(file('demo', 'CalcTest.java'), text.get(file('demo', 'CalcTest.java')), { id: 'x' }),
    { file: file('demo', 'CalcTest.java'), root, packages: ['demo'], project: { id: 'x' }, name: 'CalcTest' });
  const at = target => ({ scheme: 'file', fsPath: target, toString: () => uri(target) });
  const sent = [], watch = {};
  const vscode = { Uri: { file: at, parse: value => at(require('node:url').fileURLToPath(value)) }, window: {},
    commands: { registerCommand: () => ({ dispose() {} }), executeCommand: async (_id, value) => { sent.push(value.rows); } },
    workspace: { isTrusted: true, getWorkspaceFolder: () => ({ name: 'app', uri: at(app) }), findFiles: async () => [...text.keys()].map(at),
      createFileSystemWatcher: () => ({ dispose() {}, onDidCreate: next => { watch.create = next; return { dispose() {} }; },
        onDidChange: next => { watch.change = next; return { dispose() {} }; }, onDidDelete: next => { watch.remove = next; return { dispose() {} }; } }),
      fs: { readFile: async target => { if (!text.has(target.fsPath)) throw Error('gone'); return Buffer.from(text.get(target.fsPath)); } } } };
  const tools = registerProjectTests(vscode, { testing: { snapshot: () => ({ state: 'stale', projects: [], tests: [] }) } });
  await tools.ready;
  const rows = new Map(sent.at(-1));
  assert.deepEqual([rows.get(uri(file('demo', 'CalcTest.java'))), rows.get(uri(file('demo'))), rows.get(uri(root)), rows.get(uri(app))],
    ['CalcTest', "Tests in 'demo'", 'All Tests', 'All Tests']);
  assert.deepEqual([rows.has(uri(file('demo', 'Helper.java'))), rows.has(uri(file('demo', 'Misplaced.java')))], [false, false]);
  text.delete(file('demo', 'CalcTest.java')); watch.remove(at(file('demo', 'CalcTest.java')));
  await new Promise(resolve => setTimeout(resolve, 400));
  assert.deepEqual(sent.at(-1), []);
  tools.dispose();
});

test('the commands run the classes under a Project row, discover again first when a run left discovery stale, and tell the workbench the rows', async () => {
  const commands = new Map(), sent = [], ran = [], errors = [];
  let state = 'stale';
  const vscode = {
    workspace: { isTrusted: true },
    Uri: { file: target => ({ scheme: 'file', fsPath: target, toString: () => uri(target) }), parse: text => ({ scheme: 'file', fsPath: require('node:url').fileURLToPath(text) }) },
    window: { showErrorMessage: message => errors.push(message) },
    commands: { registerCommand: (id, action) => { commands.set(id, action); return { dispose() {} }; },
      executeCommand: async (id, value) => { if (id === 'rocketbrain.desktop.projectFocus') return uri(file('demo')); sent.push([id, value]); return true; } } };
  let listener;
  const testing = { snapshot: () => snapshot(state), discover: async () => { state = 'ready'; return snapshot(state); },
    run: async options => { ran.push(options); return { state: 'completed' }; }, onDidDiscover: next => { listener = next; return { dispose() {} }; } };
  const tools = registerProjectTests(vscode, { testing });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(sent[0][0], 'rocketbrain.desktop.projectTests');
  assert.deepEqual(new Map(sent[0][1].rows).get(uri(file('demo'))), "Tests in 'demo'");
  await commands.get('rocketbrain.java.runProjectTests')({ resourceUri: { scheme: 'file', fsPath: file('demo', 'CalcTest.java') } });
  assert.deepEqual([state, ran.at(-1)], ['ready', { includeIds: ['calc'], name: 'CalcTest' }]);
  // Ctrl+Shift+F10 gives no row; the focused Project row is asked for.
  await commands.get('rocketbrain.java.debugProjectTests')();
  assert.deepEqual(ran.at(-1), { debug: true, includeIds: ['calc', 'deep'], name: 'demo in app' });
  await commands.get('rocketbrain.java.coverageProjectTests')({ resourceUri: { scheme: 'file', fsPath: path.join(app, 'lib') } });
  assert.deepEqual([ran.length, errors], [2, ['Rocketbrain Java: No discovered Java tests are under the selected Project item.']]);
  // The same rows are not sent twice.
  listener(snapshot());
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(sent.length, 1);
  tools.dispose();
});

test('Modify Run Configuration… of a test class opens Create Run Configuration for it, or the configuration it has', async () => {
  // docs/desktop-04090-modify-test-configuration.md
  const commands = new Map(), sent = [], errors = [];
  const vscode = {
    workspace: { isTrusted: true },
    Uri: { file: target => ({ scheme: 'file', fsPath: target, toString: () => uri(target) }), parse: text => ({ scheme: 'file', fsPath: require('node:url').fileURLToPath(text) }) },
    window: { showErrorMessage: message => errors.push(message) },
    commands: { registerCommand: (id, action) => { commands.set(id, action); return { dispose() {} }; },
      executeCommand: async (id, value) => { if (id === 'rocketbrain.desktop.projectFocus') return uri(file('demo', 'deep', 'DeepTest.java')); sent.push([id, value]); return true; } } };
  let saved = [];
  const testing = { snapshot: () => snapshot(), discover: async () => snapshot(), run: async () => ({}) };
  const tools = registerProjectTests(vscode, { testing, configurations: () => saved, projects: () => [{ uri: uri(path.dirname(app)), name: 'work' }, { uri: uri(app), name: 'app' }] });
  await new Promise(resolve => setImmediate(resolve));
  sent.length = 0;
  const modify = commands.get('rocketbrain.java.modifyProjectTests');
  await modify({ resourceUri: { scheme: 'file', fsPath: file('demo', 'CalcTest.java') } });
  assert.deepEqual(sent.at(-1), ['rocketbrain.desktop.runConfigurationsDialog',
    { create: { type: 'junit', name: 'CalcTest', values: { projectUri: uri(app), module: 'app', testKind: 'class', className: 'demo.CalcTest' } } }]);
  // The focused Project row stands in for a missing one.
  await modify();
  assert.equal(sent.at(-1)[1].create.values.className, 'demo.deep.DeepTest');
  saved = [{ id: 'kept', type: 'junit', name: 'CalcTest', values: { testKind: 'class', className: 'demo.CalcTest' } }];
  await modify({ resourceUri: { scheme: 'file', fsPath: file('demo', 'CalcTest.java') } });
  assert.deepEqual(sent.at(-1), ['rocketbrain.desktop.runConfigurationsDialog', { selectedId: 'kept', modify: true }]);
  // A folder is no test class.
  const before = sent.length;
  await modify({ resourceUri: { scheme: 'file', fsPath: file('demo') } });
  assert.deepEqual([sent.length - before, errors], [0, ['Rocketbrain Java: Select a test class in the Project view.']]);
  tools.dispose();
});

// The installed 0.409.0 ran discovery first and failed in a folder with no build file
// (docs/desktop-04090-modify-test-configuration.md).
test('Modify Run Configuration… opens the window for a class read from its source without discovering first', async () => {
  const at = target => ({ scheme: 'file', fsPath: target, toString: () => uri(target) });
  const source = file('demo', 'TillTest.java'), sent = [], errors = [], commands = new Map();
  const vscode = { Uri: { file: at, parse: value => at(require('node:url').fileURLToPath(value)) }, window: { showErrorMessage: message => errors.push(message) },
    commands: { registerCommand: (id, action) => { commands.set(id, action); return { dispose() {} }; }, executeCommand: async (id, value) => { sent.push([id, value]); return true; } },
    workspace: { isTrusted: true, getWorkspaceFolder: () => ({ name: 'app', uri: at(app) }), findFiles: async () => [at(source)],
      fs: { readFile: async () => Buffer.from('package demo;\nimport org.junit.Test;\npublic class TillTest { @Test public void adds() {} }\n') } } };
  let discovered = 0;
  const testing = { snapshot: () => ({ state: 'stale', projects: [], tests: [] }),
    discover: async () => { discovered += 1; throw Error('Java test projects must be inside an open local workspace.'); } };
  const tools = registerProjectTests(vscode, { testing, projects: () => [{ uri: uri(app), name: 'app' }] });
  await tools.ready;
  await commands.get('rocketbrain.java.modifyProjectTests')({ resourceUri: at(source) });
  assert.deepEqual([discovered, errors], [0, []]);
  assert.deepEqual(sent.at(-1), ['rocketbrain.desktop.runConfigurationsDialog',
    { create: { type: 'junit', name: 'TillTest', values: { projectUri: uri(app), module: 'app', testKind: 'class', className: 'demo.TillTest' } } }]);
  // A class no source names still asks discovery, and its failure is said.
  await commands.get('rocketbrain.java.modifyProjectTests')({ resourceUri: at(file('demo', 'OtherTest.java')) });
  assert.deepEqual([discovered, errors], [1, ['Rocketbrain Java: Java test projects must be inside an open local workspace.']]);
  tools.dispose();
});

// IntelliJ IDEA 2026.3 offered Run 'CalcTest' on a class of a module file's test root outside src/test; the installed 0.409.0
// had no run rows there (docs/desktop-04220-tests-outside-src-test.md).
test('the test classes of a module file test root get rows once the Java project names the root', async () => {
  const fs = require('node:fs'), os = require('node:os');
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-rows-')), checks = path.join(base, 'checks'), source = path.join(checks, 'demo', 'CalcTest.java');
  fs.mkdirSync(path.dirname(source), { recursive: true });
  fs.writeFileSync(source, 'package demo;\nimport org.junit.Test;\npublic class CalcTest { @Test public void adds() {} }\n');
  try {
    const at = target => ({ scheme: 'file', fsPath: target, toString: () => uri(target) });
    const sent = [], listeners = [];
    let snapshot = [];
    const vscode = { Uri: { file: at, parse: value => at(require('node:url').fileURLToPath(value)) }, window: {},
      commands: { registerCommand: () => ({ dispose() {} }), executeCommand: async (_id, value) => { sent.push(value.rows); } },
      workspace: { isTrusted: true, workspaceFolders: [{ uri: at(base) }], getWorkspaceFolder: () => ({ name: 'shop', uri: at(base) }), findFiles: async () => [],
        fs: { readFile: async target => fs.readFileSync(target.fsPath) } } };
    const tools = registerProjectTests(vscode, { testing: { snapshot: () => ({ state: 'stale', projects: [], tests: [] }) }, projects: () => snapshot,
      onDidChangeProjects: listener => { listeners.push(listener); return { dispose() {} }; } });
    await tools.ready;
    assert.equal(new Map(sent.at(-1) ?? []).has(uri(source)), false);
    // The Java engine imports the project and names the test root.
    snapshot = [{ root: base, uri: uri(base), sourceRoots: [{ path: checks, scope: 'test' }] }];
    for (const listener of listeners) listener();
    await new Promise(resolve => setTimeout(resolve, 100));
    const rows = new Map(sent.at(-1));
    assert.deepEqual([rows.get(uri(source)), rows.get(uri(path.join(checks, 'demo'))), rows.get(uri(checks))], ['CalcTest', "Tests in 'demo'", 'All Tests']);
    tools.dispose();
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});
