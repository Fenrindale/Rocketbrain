'use strict';

// The extension side of the test runner of the Run window (src/java/test-runner-vscode.js): each run gets a Run window tab,
// and the workbench asks for the run and acts on it through two commands.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createTestResultsStore, nodeId } = require('../src/java/test-results-model');
const { registerTestRunner, DIFF_SCHEME, CHANGED, HISTORY, EXPORT } = require('../src/java/test-runner-vscode');

const project = { id: 'one', label: 'demo', framework: 'junit' };
const suite = { id: 'calc', kind: 'container', label: 'CalcTest', className: 'demo.CalcTest', uri: 'file:///work/src/demo/CalcTest.java', line: 3 };
const adds = { id: 'calc/adds', kind: 'test', parentId: 'calc', label: 'addsTwoNumbers', className: 'demo.CalcTest', methodName: 'addsTwoNumbers', uri: 'file:///work/src/demo/CalcTest.java', line: 7 };
const doubles = { id: 'calc/doubles', kind: 'test', parentId: 'calc', label: 'doublesANumber', className: 'demo.CalcTest', methodName: 'doublesANumber', uri: 'file:///work/src/demo/CalcTest.java', line: 12 };
const later = { id: 'calc/later', kind: 'test', parentId: 'calc', label: 'laterCase', className: 'demo.CalcTest', methodName: 'laterCase', uri: 'file:///work/src/demo/CalcTest.java', line: 18 };
const discovered = [[suite, 'native-calc'], [adds, 'native-adds'], [doubles, 'native-doubles'], [later, 'native-later']];

function fakes() {
  const commands = new Map(), executed = [], providers = new Map(), shown = [], errors = [], opened = [], ran = [];
  const uri = text => { const url = new URL(text); return { scheme: url.protocol.slice(0, -1), path: url.pathname, fsPath: url.pathname, toString: () => text }; };
  const vscode = {
    workspace: { isTrusted: true, workspaceFolders: [{ uri: uri('file:///work') }], getWorkspaceFolder: item => item.path.startsWith('/work/') ? {} : undefined,
      openTextDocument: async item => ({ uri: item }), registerTextDocumentContentProvider(scheme, provider) { providers.set(scheme, provider); return { dispose() {} }; } },
    commands: { registerCommand(name, run) { commands.set(name, run); return { dispose() { commands.delete(name); } }; }, async executeCommand(...args) { executed.push(args); } },
    window: { async showTextDocument(document, options) { shown.push([document.uri.path, options.selection.start.line]); }, async showErrorMessage(text) { errors.push(text); } },
    Uri: { parse: uri, from: ({ scheme, path }) => ({ scheme, path, toString: () => `${scheme}:${path}` }) },
    Position: class { constructor(line, character) { Object.assign(this, { line, character }); } },
    Range: class { constructor(start, end) { Object.assign(this, { start, end }); } },
  };
  const store = createTestResultsStore();
  const testing = { testResults: store, cancelled: 0, cancel() { this.cancelled += 1; }, async run(options) { ran.push(options); },
    snapshot: () => ({ state: 'ready', projects: [project], tests: discovered.map(([data, nativeId]) => ({ ...data, projectId: 'one', nativeId })) }) };
  const processes = { run(options) { const controller = new AbortController(); const item = { options, controller, code: options.task({ signal: controller.signal }) }; opened.push(item); return item.code; } };
  return { vscode, store, testing, processes, commands, executed, providers, shown, errors, opened, ran };
}
const begin = (store, extra = {}) => store.begin({ title: 'CalcTest', projects: [project], selectionNativeIds: ['native-calc'],
  tests: discovered.map(([data, nativeId]) => ({ projectId: 'one', data, nativeId })), ...extra });
const finishCalc = (store, id, state = 'completed') => {
  store.record(id, 'one', { type: 'finished', state: 'passed', test: adds, durationMs: 3 }, 'native-adds');
  store.record(id, 'one', { type: 'finished', state: 'failed', test: doubles, durationMs: 5, error: { message: 'expected:<8> but was:<12>', expected: '8', actual: '12',
    stack: 'java.lang.AssertionError: expected:<8> but was:<12>\n\tat org.junit.Assert.fail(Assert.java:89)\n\tat demo.CalcTest.doublesANumber(CalcTest.java:17)', frames: [{ uri: 'file:///jdk/Assert.java', line: 88 }, { uri: 'file:///work/src/demo/CalcTest.java', line: 16 }] } }, 'native-doubles');
  store.finish(id, state);
};
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

test('a run gets its Run window tab when it starts, ends it with the result and tells the workbench of changes', async () => {
  const { vscode, store, testing, processes, executed, opened } = fakes();
  const runner = registerTestRunner(vscode, { testing, processes });
  try {
    const id = begin(store, { owner: 'config-7' });
    assert.equal(opened.length, 1);
    assert.deepEqual([opened[0].options.name, opened[0].options.owner, opened[0].options.window, opened[0].options.folder.uri.path], ['CalcTest', 'config-7', { icon: 'test', testRun: id }, '/work']);
    // Stop in the Run window stops the tests.
    opened[0].controller.abort(); assert.equal(testing.cancelled, 1);
    finishCalc(store, id);
    assert.equal(await opened[0].code, 1);
    await wait(150);
    assert.ok(executed.some(([name, value]) => name === CHANGED && value === id));
    // One with coverage stands in the Cover window.
    const covered = begin(store, { coverage: true, measures: {} }); assert.deepEqual(opened.pop().options.window, { icon: 'test', testRun: covered, coverage: true }); store.finish(covered, 'cancelled');
    // A run in which every test passed ends with 0.
    const second = begin(store); store.record(second, 'one', { type: 'finished', state: 'passed', test: adds }, 'native-adds'); store.finish(second, 'completed');
    assert.equal(opened.length, 2);
    store.record(second, 'one', { type: 'finished', state: 'passed', test: doubles }, 'native-doubles');
    assert.equal(await opened[1].code, 0);
  } finally { runner.dispose(); store.dispose(); }
});

test('Test History keeps runs in files; one opens in a tab that has ended, jumps by class and method, and runs again what discovery knows', async t => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-test-runner-')); t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const first = fakes(), runner = registerTestRunner(first.vscode, { testing: first.testing, processes: first.processes, folder: path.join(folder, 'kept') }), told = list => list.executed.filter(([name]) => name === HISTORY).at(-1)?.[1];
  const id = begin(first.store, { chosen: { kind: 'class', className: 'demo.CalcTest' } }); finishCalc(first.store, id); await wait(250);
  assert.deepEqual(told(first).map(({ id: own, title }) => [own, title]), [[id, 'CalcTest']]); assert.deepEqual(first.commands.get('rocketbrain.java.testRunner.state')(id).history, told(first));
  // A run without a test, and one that is debugged, are not kept.
  const none = first.store.begin({ title: 'Nothing', projects: [project] }); first.store.finish(none, 'completed'); first.store.finish(begin(first.store, { debug: true }), 'completed'); await wait(250); assert.equal(told(first).length, 1); runner.dispose(); first.store.dispose();

  // After a restart the same run comes from its file.
  const next = fakes(); next.testing.snapshot = () => ({ state: 'ready', projects: [project], tests: next.known }); next.known = []; next.testing.discover = async () => { next.known = discovered.map(([data, nativeId]) => ({ ...data, projectId: 'one', nativeId })); };
  next.vscode.workspace.findFiles = async pattern => pattern === '**/demo/CalcTest.java' ? [next.vscode.Uri.parse('file:///work/src/demo/CalcTest.java')] : [];
  next.vscode.workspace.openTextDocument = async uri => ({ uri, getText: () => 'package demo;\nimport org.junit.Test;\npublic class CalcTest {\n  @Test\n  public void laterCase() {}\n}\n' });
  const again = registerTestRunner(next.vscode, { testing: next.testing, processes: next.processes, folder: path.join(folder, 'kept') }), act = next.commands.get('rocketbrain.java.testRunner.act'); await wait(150);
  const [kept] = told(next); assert.match(kept.id, /^CalcTest - .*\.xml$/u); await next.commands.get('rocketbrain.java.testRunner.show')(kept.id);
  assert.equal(next.opened.length, 1); const shown = next.opened[0].options.window.testRun, { run } = next.commands.get('rocketbrain.java.testRunner.state')(shown); assert.equal(await next.opened[0].code, 1);
  assert.deepEqual([run.title, run.restored, run.state, run.nodes.map(node => `${node.label} ${node.status}`)], ['CalcTest', true, 'completed', ['CalcTest failed', 'addsTwoNumbers passed', 'doublesANumber failed', 'laterCase skipped']]);
  const node = label => run.nodes.find(item => item.label === label).id, at = (action, label) => act({ id: shown, action, ...label ? { nodeId: node(label) } : {} });
  await act({ id: shown, action: 'jump', nodeId: node('doublesANumber'), settings: { sourceAtException: true } }); await at('jump', 'laterCase'); await at('jump', 'CalcTest'); assert.deepEqual(next.shown, [['/work/src/demo/CalcTest.java', 16], ['/work/src/demo/CalcTest.java', 4], ['/work/src/demo/CalcTest.java', 2]]);
  await at('rerun'); await at('rerunFailed'); await at('run', 'laterCase'); await at('debug', 'CalcTest');
  assert.deepEqual(next.ran.map(({ includeIds, name, debug }) => [includeIds, name, debug]), [[['native-calc'], 'CalcTest', undefined], [['native-doubles'], 'CalcTest', undefined], [['native-later'], 'CalcTest.laterCase', undefined], [['native-calc'], 'CalcTest', true]]);
  next.known = [{ ...suite, className: 'demo.Other', projectId: 'one', nativeId: 'x' }]; await assert.rejects(at('rerun'), /not in the project/u); await assert.rejects(act({ id: 'gone.xml', action: 'show' }), /no longer kept/u);
  // Opened once more it is the same run in a new tab.
  await act({ id: kept.id, action: 'show' }); assert.equal(next.opened[1].options.window.testRun, shown); again.dispose(); next.store.dispose();
});

test('Export Test Results writes the chosen form, asks before it replaces a file, and Import Tests from File opens one', async t => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-test-runner-')); t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const { vscode, store, testing, processes, commands, executed, opened } = fakes(), runner = registerTestRunner(vscode, { testing, processes }), asked = [], replies = [], looked = [], act = commands.get('rocketbrain.java.testRunner.act');
  vscode.commands.executeCommand = async (name, value) => { if (name === 'rocketbrain.editor.openInApplication') { looked.push(['browser', path.basename(value.fsPath)]); return undefined; } if (name !== EXPORT) { executed.push([name, value]); return undefined; } asked.push(value); return replies.shift(); };
  vscode.Uri.file = file => ({ fsPath: file, path: file }); vscode.window.showTextDocument = async document => { looked.push(['editor', path.basename(document.uri.fsPath)]); };
  const questions = []; vscode.window.showWarningMessage = async (text, options, ...choices) => { questions.push([text, choices]); return questions.length > 1 ? 'Replace' : undefined; };
  const id = begin(store), answer = (file, format, open = false) => ({ format, template: '', file, folder: path.join(folder, 'out'), open }); await assert.rejects(act({ id, action: 'export' }), /Wait for the tests/u); finishCalc(store, id);
  assert.equal(await act({ id, action: 'export' }), undefined); assert.deepEqual(asked, [{ name: 'Test Results - CalcTest', folder: '/work' }]);
  replies.push(answer('a.xml', 'xml', true)); await act({ id, action: 'export' }); replies.push(answer('a.html', 'html', true)); await act({ id, action: 'export' });
  // The first answer to the question is no: the window comes back with what was chosen.
  asked.length = 0; replies.push(answer('a.html', 'html'), answer('a.html', 'html')); await act({ id, action: 'export' }); assert.equal(asked.length, 2); assert.equal(asked[1].file, 'a.html'); assert.deepEqual(questions, Array(2).fill(['a.html exists already.', ['Replace']]));
  assert.deepEqual(looked, [['editor', 'a.xml'], ['browser', 'a.html']]); assert.match(fs.readFileSync(path.join(folder, 'out', 'a.html'), 'utf8'), /doublesANumber/u);
  const before = opened.length; vscode.window.showOpenDialog = async options => { assert.deepEqual(options.filters, { XML: ['xml'] }); return [{ fsPath: path.join(folder, 'out', 'a.xml') }]; };
  const own = await act({ action: 'import' }); assert.equal(opened.length, before + 1); assert.equal(store.detail(own).restored, true); assert.equal(store.detail(own).nodes.find(node => node.label === 'doublesANumber').failure.expected, '8');
  vscode.window.showOpenDialog = async () => undefined; assert.equal(await commands.get('rocketbrain.java.testRunner.import')(), undefined); await assert.rejects(commands.get('rocketbrain.java.testRunner.import')(path.join(folder, 'out', 'a.html')), /no test results|can't be read/u);
  runner.dispose(); store.dispose();
});

test('a debugged run keeps the Debug window; Test History opens an earlier run in a tab that has ended', async () => {
  const { vscode, store, testing, processes, commands, opened } = fakes();
  const runner = registerTestRunner(vscode, { testing, processes });
  try {
    const plain = begin(store); finishCalc(store, plain);
    const debugged = begin(store, { debug: true }); store.finish(debugged, 'completed');
    assert.equal(opened.length, 1);
    const state = commands.get('rocketbrain.java.testRunner.state')(plain);
    assert.equal(state.run.id, plain);
    assert.deepEqual(state.history.map(item => item.id), [plain]);
    assert.equal(await commands.get('rocketbrain.java.testRunner.act')({ id: plain, action: 'show' }), true);
    assert.equal(opened.length, 2); assert.equal(await opened[1].code, 1);
    vscode.workspace.isTrusted = false;
    assert.throws(() => commands.get('rocketbrain.java.testRunner.state')(plain), /Trust the workspace/);
  } finally { runner.dispose(); store.dispose(); }
});

test('the comparison of a failed test opens as a diff of Expected and Actual', async () => {
  const { vscode, store, testing, processes, commands, executed, providers } = fakes();
  const runner = registerTestRunner(vscode, { testing, processes });
  try {
    const id = begin(store); finishCalc(store, id);
    await commands.get('rocketbrain.java.testRunner.act')({ id, action: 'difference', nodeId: nodeId('one', doubles.id) });
    const [name, left, right, title] = executed.at(-1);
    assert.deepEqual([name, left.scheme, title], ['vscode.diff', DIFF_SCHEME, 'Comparison Failure']);
    assert.deepEqual([providers.get(DIFF_SCHEME).provideTextDocumentContent(left), providers.get(DIFF_SCHEME).provideTextDocumentContent(right)], ['8', '12']);
    await assert.rejects(commands.get('rocketbrain.java.testRunner.act')({ id, action: 'difference', nodeId: nodeId('one', adds.id) }), /no expected and actual/);
  } finally { runner.dispose(); store.dispose(); }
});

test('Jump to Source goes to the line of the failure in the project, or to the test when the setting is off', async () => {
  const { vscode, store, testing, processes, commands, shown } = fakes();
  const runner = registerTestRunner(vscode, { testing, processes });
  try {
    const id = begin(store); finishCalc(store, id);
    const act = commands.get('rocketbrain.java.testRunner.act');
    await act({ id, action: 'jump', nodeId: nodeId('one', doubles.id), settings: { sourceAtException: true } });
    await act({ id, action: 'jump', nodeId: nodeId('one', doubles.id), settings: { sourceAtException: false } });
    await act({ id, action: 'jump', nodeId: nodeId('one', adds.id) });
    assert.deepEqual(shown, [['/work/src/demo/CalcTest.java', 16], ['/work/src/demo/CalcTest.java', 12], ['/work/src/demo/CalcTest.java', 7]]);
  } finally { runner.dispose(); store.dispose(); }
});

test('Rerun, Rerun Failed Tests and Run on a row start the tests they name, and not tests that changed', async () => {
  const { vscode, store, testing, processes, commands, ran } = fakes();
  const runner = registerTestRunner(vscode, { testing, processes });
  try {
    const act = commands.get('rocketbrain.java.testRunner.act');
    const live = begin(store);
    await assert.rejects(act({ id: live, action: 'rerun' }), /Wait for the tests to end/);
    store.record(live, 'one', { type: 'finished', state: 'failed', test: doubles }, 'native-doubles'); store.finish(live, 'cancelled');
    await act({ id: live, action: 'rerun' });
    await act({ id: live, action: 'rerunFailed', settings: { nonStarted: true } });
    await act({ id: live, action: 'rerunFailed', settings: { nonStarted: false } });
    await act({ id: live, action: 'run', nodeId: nodeId('one', adds.id) });
    await act({ id: live, action: 'debug', nodeId: nodeId('one', suite.id) });
    assert.deepEqual(ran.map(item => [item.includeIds, item.name, item.debug ?? false]), [
      [['native-calc'], 'CalcTest', false],
      [['native-adds', 'native-doubles', 'native-later'], 'CalcTest', false],
      [['native-doubles'], 'CalcTest', false],
      [['native-adds'], 'CalcTest.addsTwoNumbers', false],
      [['native-calc'], 'CalcTest', true]]);
    // One that measured the coverage measures it again.
    const covered = begin(store, { coverage: true, measures: { include: [{ name: 'demo.*' }] } }); store.finish(covered, 'cancelled'); ran.length = 0;
    await act({ id: covered, action: 'rerun' }); await act({ id: covered, action: 'rerunFailed', settings: { nonStarted: true } }); await act({ id: covered, action: 'run', nodeId: nodeId('one', adds.id) });
    assert.deepEqual(ran.map(item => [item.coverage, item.measures?.include]), [[true, [{ name: 'demo.*' }]], [true, [{ name: 'demo.*' }]], [undefined, undefined]]);
    testing.snapshot = () => ({ state: 'ready', projects: [project], tests: [] });
    await assert.rejects(act({ id: live, action: 'rerunFailed' }), /The tests changed/);
    // Tests marked out of date by a run are discovered again first.
    let state = 'stale';
    testing.snapshot = () => ({ state, projects: [project], tests: discovered.map(([data, nativeId]) => ({ ...data, projectId: 'one', nativeId })) });
    testing.discover = async () => { state = 'ready'; };
    await act({ id: live, action: 'rerunFailed', settings: { nonStarted: false } });
    assert.deepEqual([state, ran.at(-1).includeIds], ['ready', ['native-doubles']]);
    state = 'running';
    await assert.rejects(act({ id: live, action: 'rerun' }), /Refresh Java test discovery/);
  } finally { runner.dispose(); store.dispose(); }
});
