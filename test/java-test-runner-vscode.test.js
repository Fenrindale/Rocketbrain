'use strict';

// The extension side of the test runner of the Run window (src/java/test-runner-vscode.js): each run gets a Run window tab,
// and the workbench asks for the run and acts on it through two commands.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createTestResultsStore, nodeId } = require('../src/java/test-results-model');
const { registerTestRunner, DIFF_SCHEME, CHANGED, HISTORY, EXPORT, RECENT } = require('../src/java/test-runner-vscode');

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
    workspace: { isTrusted: true, workspaceFolders: [{ uri: uri('file:///work') }], getWorkspaceFolder: item => item.path.startsWith('/work/') ? {} : undefined, asRelativePath: item => item.path.replace(/^\/work\//u, ''),
      openTextDocument: async item => ({ uri: item }), registerTextDocumentContentProvider(scheme, provider) { providers.set(scheme, provider); return { dispose() {} }; } },
    commands: { registerCommand(name, run) { commands.set(name, run); return { dispose() { commands.delete(name); } }; }, async executeCommand(...args) { executed.push(args); } },
    window: { async showTextDocument(document, options) { shown.push([document.uri.path, options.selection.start.line]); }, async showErrorMessage(text) { errors.push(text); } },
    Uri: { parse: uri, from: ({ scheme, path }) => ({ scheme, path, toString: () => `${scheme}:${path}` }) },
    Position: class { constructor(line, character) { Object.assign(this, { line, character }); } },
    Range: class { constructor(start, end) { Object.assign(this, { start, end }); } },
  };
  const store = createTestResultsStore();
  const testing = { testResults: store, cancelled: 0, cancel() { this.cancelled += 1; }, async run(options) { ran.push(options); }, stopped: [], async stopRun(id) { this.stopped.push(id); store.finish(id, 'cancelled'); },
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
// Wait for the disk-backed list. Separate runs by a second only where
// the order of timestamps in the filenames matters.
async function historyReady(runner, count) {
  const until = Date.now() + 10000;
  while (runner.state('none').history.length < count && Date.now() < until) await wait(20);
  assert.equal(runner.state('none').history.length, count);
}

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

test('tests that are over before their tab is there still end it, and stay in Test History', async () => {
  const { vscode, store, testing, executed } = fakes(), tabs = [];
  // The Run window takes a moment for its first tab.
  const processes = { run(options) { let show; const code = new Promise(resolve => { show = () => resolve(options.task({ signal: new AbortController().signal })); }); tabs.push({ show, code }); return code; } };
  const runner = registerTestRunner(vscode, { testing, processes }), codeOf = tab => Promise.race([tab.code, wait(1000).then(() => 'still running')]);
  try {
    const failed = begin(store); finishCalc(store, failed); tabs[0].show(); assert.equal(await codeOf(tabs[0]), 1);
    const passed = begin(store); store.record(passed, 'one', { type: 'finished', state: 'passed', test: adds }, 'native-adds'); store.finish(passed, 'completed'); tabs[1].show(); assert.equal(await codeOf(tabs[1]), 0);
    assert.deepEqual(runner.state('none').history.map(item => item.id), [passed, failed]); await wait(150);
    assert.deepEqual([failed, passed].map(id => executed.some(([name, value]) => name === CHANGED && value === id)), [true, true]);
    // One that ends after its tab was there, as before.
    const later = begin(store); tabs[2].show(); await wait(20); finishCalc(store, later); assert.equal(await codeOf(tabs[2]), 1);
  } finally { runner.dispose(); store.dispose(); }
});

test('Test History keeps runs in files; one opens in a tab that has ended, jumps by class and method, and runs again what discovery knows', async t => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-test-runner-')); t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const first = fakes(), runner = registerTestRunner(first.vscode, { testing: first.testing, processes: first.processes, folder: path.join(folder, 'kept') }), told = list => list.executed.filter(([name]) => name === HISTORY).at(-1)?.[1];
  const id = begin(first.store, { chosen: { kind: 'class', className: 'demo.CalcTest' } }); finishCalc(first.store, id); await historyReady(runner, 1);
  assert.deepEqual(told(first).map(({ id: own, title }) => [own, title]), [[id, 'CalcTest']]); assert.deepEqual(first.commands.get('rocketbrain.java.testRunner.state')(id).history, told(first));
  // A run without a test is not kept.
  const none = first.store.begin({ title: 'Nothing', projects: [project] }); first.store.finish(none, 'completed'); await wait(250); assert.equal(told(first).length, 1); runner.dispose(); first.store.dispose();

  // After a restart the same run comes from its file.
  const next = fakes(); next.testing.snapshot = () => ({ state: 'ready', projects: [project], tests: next.known }); next.known = []; next.testing.discover = async () => { next.known = discovered.map(([data, nativeId]) => ({ ...data, projectId: 'one', nativeId })); };
  next.vscode.workspace.findFiles = async pattern => pattern === '**/demo/CalcTest.java' ? [next.vscode.Uri.parse('file:///work/src/demo/CalcTest.java')] : [];
  next.vscode.workspace.openTextDocument = async uri => ({ uri, getText: () => 'package demo;\nimport org.junit.Test;\npublic class CalcTest {\n  @Test\n  public void laterCase() {}\n}\n' });
  const again = registerTestRunner(next.vscode, { testing: next.testing, processes: next.processes, folder: path.join(folder, 'kept') }), act = next.commands.get('rocketbrain.java.testRunner.act'); await historyReady(again, 1);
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

test('a debugged run has no tab of its own: its changes are told, Test History keeps it, and its window says whether it is debugged again', async t => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-test-runner-')); t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const { vscode, store, testing, processes, commands, executed, opened, ran } = fakes(), told = name => executed.filter(([own]) => own === name).map(([, value]) => value);
  const runner = registerTestRunner(vscode, { testing, processes, folder });
  try {
    const id = begin(store, { debug: true, owner: 'config-7' }); store.record(id, 'one', { type: 'started', test: adds }, 'native-adds'); await wait(150);
    assert.deepEqual([opened.length, told(CHANGED).at(-1)], [0, id]);
    const { run } = commands.get('rocketbrain.java.testRunner.state')(id); assert.deepEqual([run.state, run.debug, run.runningNodeId], ['running', true, nodeId('one', adds.id)]);
    // Another run began meanwhile, as from the editor: the end of this one is told too.
    executed.length = 0; finishCalc(store, id); const other = begin(store); store.finish(other, 'cancelled');
    await Promise.all([wait(150), historyReady(runner, 2)]);
    assert.ok(told(CHANGED).includes(id)); assert.deepEqual(told(HISTORY).at(-1).map(item => item.id).sort(), [id, other].sort());
    const act = commands.get('rocketbrain.java.testRunner.act');
    await act({ id, action: 'rerun', settings: { debug: true } }); await act({ id, action: 'rerunFailed', settings: { nonStarted: true, debug: true } });
    // From Test History it opens in the Run window, and there it runs.
    await act({ id, action: 'show' }); assert.deepEqual([opened.length, opened.at(-1).options.window.testRun, opened.at(-1).options.owner], [2, id, 'config-7']); await act({ id, action: 'rerun' });
    assert.deepEqual(ran.map(({ includeIds, name, debug }) => [includeIds, name, debug ?? false]), [[['native-calc'], 'CalcTest', true], [['native-doubles'], 'CalcTest', true], [['native-calc'], 'CalcTest', false]]);
  } finally { runner.dispose(); store.dispose(); }
});

test('Test History without files has the runs of this window, and opens one in a tab that has ended', async () => {
  const { vscode, store, testing, processes, commands, opened } = fakes();
  const runner = registerTestRunner(vscode, { testing, processes });
  try {
    const plain = begin(store); finishCalc(store, plain);
    const debugged = begin(store, { debug: true }); store.finish(debugged, 'completed');
    assert.equal(opened.length, 1);
    const state = commands.get('rocketbrain.java.testRunner.state')(plain);
    assert.equal(state.run.id, plain);
    assert.deepEqual(state.history.map(item => item.id), [debugged, plain]);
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
    await assert.rejects(act({ id: live, action: 'rerunFailed' }), /Wait for the tests to end/); assert.deepEqual(testing.stopped, []);
    store.record(live, 'one', { type: 'finished', state: 'failed', test: doubles }, 'native-doubles');
    // Rerun ends the tests that still run, as it does with a program.
    await act({ id: live, action: 'rerun' }); assert.deepEqual([testing.stopped, store.detail(live).state], [[live], 'cancelled']);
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
    await assert.rejects(act({ id: live, action: 'rerun' }), /^Error: Wait for the tests to end, or stop them\.$/u, 'other tests run');
  } finally { runner.dispose(); store.dispose(); }
});

test('a failed case of a test with parameters runs again, or the whole test when its cases are not known now', async () => {
  const { vscode, store, testing, processes, commands, ran } = fakes(), runner = registerTestRunner(vscode, { testing, processes });
  const within = { id: 'calc/sums', kind: 'container', parentId: 'calc', label: 'sums(int, int)', className: 'demo.CalcTest', methodName: 'sums' };
  const [one, two] = [1, 2].map(number => ({ id: `calc/sums/${number}`, kind: 'test', parentId: 'calc/sums', label: `[${number}] 3, ${number}`, className: 'demo.CalcTest', methodName: 'sums' }));
  const known = [[suite, 'native-calc'], [within, 'native-sums']]; let cases = [[one, 'native-1'], [two, 'native-2']];
  testing.snapshot = () => ({ state: 'ready', projects: [project], tests: [...known, ...cases].map(([data, nativeId]) => ({ ...data, projectId: 'one', nativeId })) });
  try {
    const id = store.begin({ title: 'CalcTest', projects: [project], selectionNativeIds: ['native-calc'], tests: known.map(([data, nativeId]) => ({ projectId: 'one', data, nativeId })) });
    for (const [data, nativeId] of cases) { store.record(id, 'one', { type: 'dynamic', test: data }, nativeId); store.record(id, 'one', { type: 'finished', state: 'failed', test: data }, nativeId); }
    store.finish(id, 'completed'); const act = commands.get('rocketbrain.java.testRunner.act'), asked = () => ran.splice(0).map(item => item.includeIds);
    await act({ id, action: 'rerunFailed' }); await act({ id, action: 'run', nodeId: nodeId('one', two.id) }); assert.deepEqual(asked(), [['native-1', 'native-2'], ['native-2']]);
    cases = []; await act({ id, action: 'rerunFailed' }); await act({ id, action: 'debug', nodeId: nodeId('one', two.id) }); assert.deepEqual(asked(), [['native-sums'], ['native-sums']]);
    // Stopped before its first case, the test is one that did not start.
    const cut = store.begin({ title: 'CalcTest', projects: [project], selectionNativeIds: ['native-calc'], tests: [...known, [adds, 'native-adds']].map(([data, nativeId]) => ({ projectId: 'one', data, nativeId })) }); store.record(cut, 'one', { type: 'finished', state: 'passed', test: adds }, 'native-adds'); store.finish(cut, 'cancelled');
    await act({ id: cut, action: 'rerunFailed', settings: { nonStarted: true } }); assert.deepEqual(asked(), [['native-sums']]); await assert.rejects(act({ id: cut, action: 'rerunFailed', settings: { nonStarted: false } }), /no failed tests/u);
    known.pop(); await assert.rejects(act({ id, action: 'rerunFailed' }), /The tests changed/);
  } finally { runner.dispose(); store.dispose(); }
});

test('Run Recent Tests has the failed tests first, then the runs, and starts, debugs or opens the chosen one', async t => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-test-runner-')); t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const first = fakes(), started = [], configurations = { store: { get: id => id === 'config-7' ? { id } : undefined }, runner: { run: async (id, how) => { started.push([id, how]); } } };
  // What the window shows, and what is pressed in it.
  const using = made => { const asked = []; let answer; made.vscode.commands.executeCommand = async (name, value) => { if (name !== RECENT) return undefined; asked.push(value); return answer; };
    return async next => { answer = next; await made.commands.get('rocketbrain.java.testRunner.recent')(); return asked.at(-1).map(({ title, state }) => `${title} ${state}`); }; };
  const runner = registerTestRunner(first.vscode, { testing: first.testing, processes: first.processes, configurations, folder }), press = using(first), runs = first.store;
  assert.deepEqual(await press(), []);
  const ran = (title, results, extra = {}, end = 'completed') => { const id = begin(runs, { title, ...extra }); for (const [data, state] of results) runs.record(id, 'one', { type: 'finished', state, test: data, ...state === 'failed' && { error: { message: 'no', stack: 'java.lang.AssertionError: no\n\tat demo.CalcTest.x(CalcTest.java:17)', frames: [{ uri: 'file:///work/src/demo/CalcTest.java', line: 16 }] } } }, `native-${data.id.split('/')[1]}`); runs.finish(id, end); return id; };
  const two = async () => { await wait(1100); };
  ran('CalcTest', [[adds, 'failed'], [doubles, 'failed']], { chosen: { kind: 'class', className: 'demo.CalcTest' } }); await two();
  // One of them passed since then, and another run was stopped before its first test.
  ran('CalcTest.addsTwoNumbers', [[adds, 'passed']], { chosen: { kind: 'method', className: 'demo.CalcTest', methodName: 'addsTwoNumbers' } }); await two(); ran('All in demo', [], { owner: 'config-7' }, 'cancelled'); await historyReady(runner, 3);
  const rows = ['CalcTest.doublesANumber failed', 'CalcTest failed', 'All in demo stopped', 'CalcTest.addsTwoNumbers passed'];
  assert.deepEqual(await press({ at: 0, how: 'run' }), rows); await press({ at: 0, how: 'debug' }); await press({ at: 1, how: 'debug' }); await press({ at: 3, how: 'run' }); await press({ at: 2, how: 'debug' });
  const asked = made => made.ran.splice(0).map(({ includeIds, name, debug }) => [includeIds, name, debug ?? false]);
  assert.deepEqual(asked(first), [[['native-doubles'], 'CalcTest.doublesANumber', false], [['native-doubles'], 'CalcTest.doublesANumber', true], [['native-calc'], 'CalcTest', true], [['native-calc'], 'CalcTest.addsTwoNumbers', false]]);
  assert.deepEqual(started, [['config-7', { debug: true }]], 'a run of a configuration runs the configuration');
  // F4: the line that failed, the class of a run, the method of a run of one test.
  for (const at of [0, 1, 3]) await press({ at, how: 'jump' }); assert.deepEqual(first.shown, [['/work/src/demo/CalcTest.java', 16], ['/work/src/demo/CalcTest.java', 3], ['/work/src/demo/CalcTest.java', 7]]);
  first.vscode.workspace.isTrusted = false; await assert.rejects(first.commands.get('rocketbrain.java.testRunner.recent')(), /Trust the workspace/); runner.dispose(); runs.dispose();

  // After a restart the list comes from the files, and a file that can't be read is left out.
  for (const name of fs.readdirSync(folder)) if (name.startsWith('All_in')) fs.writeFileSync(path.join(folder, name), '<testrun name="All in demo"><oops');
  const next = fakes(), again = registerTestRunner(next.vscode, { testing: next.testing, processes: next.processes, folder }), pressed = using(next); await historyReady(again, 3);
  assert.deepEqual(await pressed({ at: 1, how: 'run' }), rows.filter(row => !row.startsWith('All in'))); await pressed({ at: 0, how: 'debug' });
  assert.deepEqual([asked(next), next.opened.length], [[[['native-calc'], 'CalcTest', false], [['native-doubles'], 'CalcTest.doublesANumber', true]], 0]); again.dispose(); next.store.dispose();
});

test('a run in Recent Tests is the whole run, also after its failed tests ran alone under the same name', async () => {
  const { vscode, commands, ran, store, testing, processes } = fakes(), runner = registerTestRunner(vscode, { testing, processes }); let shown;
  vscode.commands.executeCommand = async (name, rows) => { if (name === RECENT) { shown = rows; return { at: 0, how: 'run' }; } };
  try {
    finishCalc(store, begin(store)); const only = begin(store, { tests: [{ projectId: 'one', data: doubles, nativeId: 'native-doubles' }], selectionNativeIds: ['native-doubles'] });
    store.record(only, 'one', { type: 'finished', state: 'passed', test: doubles }, 'native-doubles'); store.finish(only, 'completed');
    await commands.get('rocketbrain.java.testRunner.recent')(); assert.deepEqual([shown, ran.map(item => item.includeIds)], [[{ title: 'CalcTest', state: 'passed' }], [['native-calc']]]);
  } finally { runner.dispose(); store.dispose(); }
});

// What the window of Run Recent Tests shows, and what is pressed in it.
const recentOf = made => { const asked = []; let answer; made.vscode.commands.executeCommand = async (name, value) => { if (name !== RECENT) return undefined; asked.push(value); return answer; };
  return async next => { answer = next; await made.commands.get('rocketbrain.java.testRunner.recent')(); return asked.at(-1).map(({ title, state }) => `${title} ${state}`); }; };

test('tests that run again by themselves keep the settings of their configuration, and after a restart the run is still the one of its configuration', async t => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-test-runner-')); t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const settings = { name: 'With settings', owner: 'config-7', jvmArgs: ['-Dshop=open'], env: { SHOP: 'yes' }, inheritEnv: false, workingDirectory: '/work/sub' }, started = [];
  const configurations = { store: { get: id => id === 'config-7' ? { id } : undefined }, runner: { run: async (id, how) => { started.push([id, how]); }, settingsOfTests: async id => id === 'config-7' ? settings : undefined } };
  const first = fakes(), runner = registerTestRunner(first.vscode, { testing: first.testing, processes: first.processes, configurations, folder }), act = first.commands.get('rocketbrain.java.testRunner.act');
  const id = begin(first.store, { title: 'With settings', owner: 'config-7', chosen: { kind: 'class', className: 'demo.CalcTest' } }); finishCalc(first.store, id); await historyReady(runner, 1);
  await act({ id, action: 'rerunFailed', settings: { nonStarted: false, debug: true } }); await act({ id, action: 'rerun' });
  assert.deepEqual(first.ran, [{ ...settings, includeIds: ['native-doubles'], build: false, debug: true }, { ...settings, includeIds: ['native-calc'], build: false }]);
  // The configuration is gone: the tests run without it.
  const other = begin(first.store, { title: 'Other', owner: 'gone' }); finishCalc(first.store, other); first.ran.length = 0; await act({ id: other, action: 'rerunFailed', settings: { nonStarted: false } }); assert.deepEqual(first.ran, [{ includeIds: ['native-doubles'], build: false, name: 'Other' }]);
  await historyReady(runner, 2); runner.dispose(); first.store.dispose();
  // The file names the configuration and nothing of what it holds.
  const kept = fs.readdirSync(folder).filter(name => name.startsWith('With_settings')).map(name => fs.readFileSync(path.join(folder, name), 'utf8')); assert.equal(kept.length, 1); assert.match(kept[0], /config-7/u); assert.doesNotMatch(kept[0], /shop=open|SHOP|sub/u);

  const next = fakes(), again = registerTestRunner(next.vscode, { testing: next.testing, processes: next.processes, configurations, folder }), press = recentOf(next); await historyReady(again, 2);
  const rows = await press(), at = rows.findIndex(row => row.startsWith('With settings')); assert.ok(at > 0, rows.join()); await press({ at, how: 'debug' }); assert.deepEqual([started, next.ran], [[['config-7', { debug: true }]], []]);
  // From Test History it opens as a run that has ended, which is no program of the configuration.
  await next.commands.get('rocketbrain.java.testRunner.show')(next.commands.get('rocketbrain.java.testRunner.state')('none').history.find(item => item.title === 'With settings').id); assert.deepEqual([next.opened.length, next.opened[0].options.name, next.opened[0].options.owner], [1, 'With settings', undefined]);
  // A file from elsewhere names no configuration of this project.
  next.vscode.Uri.file = file => ({ fsPath: file, path: file }); const file = path.join(folder, fs.readdirSync(folder).find(name => name.startsWith('With_settings'))), own = await next.commands.get('rocketbrain.java.testRunner.import')(file); assert.equal(next.store.detail(own).owner, null);
  again.dispose(); next.store.dispose();
});

test('Run Recent Tests keeps classes of one name apart, and a run that was stopped is no passed one', async t => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-test-runner-')); t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const other = { ...suite, id: 'calc2', className: 'other.CalcTest' }, sums = { ...adds, id: 'calc2/sums', parentId: 'calc2', label: 'sums', methodName: 'sums', className: 'other.CalcTest' }, rounds = { ...sums, id: 'calc2/rounds', label: 'rounds', methodName: 'rounds' };
  const known = [...discovered, [other, 'native-calc2'], [sums, 'native-sums'], [rounds, 'native-rounds']], snapshot = () => ({ state: 'ready', projects: [project], tests: known.map(([data, nativeId]) => ({ ...data, projectId: 'one', nativeId })) });
  const made = fakes(), press = recentOf(made), runner = registerTestRunner(made.vscode, { testing: Object.assign(made.testing, { snapshot }), processes: made.processes, folder }), { store } = made;
  const ran = (className, results, end = 'completed') => { const tests = known.filter(([data]) => data.className === className), id = begin(store, { chosen: { kind: 'class', className }, tests: tests.map(([data, nativeId]) => ({ projectId: 'one', data, nativeId })), selectionNativeIds: [tests[0][1]] }); for (const [data, state] of results) store.record(id, 'one', { type: 'finished', state, test: data, ...state === 'failed' && { error: { message: 'no', stack: 'java.lang.AssertionError: no\n\tat demo.CalcTest.doublesANumber(CalcTest.java:17)', frames: [{ uri: 'file:///work/src/demo/CalcTest.java', line: 16 }] } } }, tests.find(([one]) => one === data)[1]); store.finish(id, end); };
  ran('demo.CalcTest', [[adds, 'passed'], [doubles, 'failed'], [later, 'passed']]); await wait(1100); ran('other.CalcTest', [[sums, 'passed']], 'cancelled'); await historyReady(runner, 2);
  const rows = ['CalcTest.doublesANumber failed', 'CalcTest (demo) failed', 'CalcTest (other) stopped'];
  assert.deepEqual(await press({ at: 1, how: 'run' }), rows); await press({ at: 2, how: 'run' }); assert.deepEqual(made.ran.splice(0).map(item => item.includeIds), [['native-calc'], ['native-calc2']]);
  runner.dispose(); store.dispose();

  // After a restart it is the same list, and F4 on a class goes to the class and not to what failed in it. A package may be called build.
  const next = fakes(), pressed = recentOf(next), again = registerTestRunner(next.vscode, { testing: Object.assign(next.testing, { snapshot }), processes: next.processes, folder }), text = 'import org.junit.Test;\n\npublic class CalcTest {\n  @Test void doublesANumber() {}\n}\n';
  next.vscode.workspace.findFiles = async pattern => pattern === '**/demo/CalcTest.java' ? ['file:///work/build/copy/demo/CalcTest.java', 'file:///work/src/demo/CalcTest.java'].map(next.vscode.Uri.parse) : []; next.vscode.workspace.openTextDocument = async uri => ({ uri, getText: () => text }); await historyReady(again, 2);
  assert.deepEqual(await pressed({ at: 1, how: 'jump' }), rows); await pressed({ at: 0, how: 'jump' }); assert.deepEqual(next.shown, [['/work/src/demo/CalcTest.java', 2], ['/work/src/demo/CalcTest.java', 16]]);
  again.dispose(); next.store.dispose();
});

test('a test of a package called build is found again after a restart', async t => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-test-runner-')); t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const place = { className: 'demo.build.CrateTest', uri: 'file:///work/src/demo/build/CrateTest.java', line: 2 }, crate = { id: 'c', kind: 'container', label: 'CrateTest', ...place }, holds = { id: 'c/h', kind: 'test', parentId: 'c', label: 'holds', methodName: 'holds', ...place };
  const first = fakes(), runner = registerTestRunner(first.vscode, { testing: first.testing, processes: first.processes, folder }), id = begin(first.store, { title: 'CrateTest', tests: [[crate, 'n1'], [holds, 'n2']].map(([data, nativeId]) => ({ projectId: 'one', data, nativeId })) });
  first.store.record(id, 'one', { type: 'finished', state: 'passed', test: holds }, 'n2'); first.store.finish(id, 'completed'); await historyReady(runner, 1); runner.dispose(); first.store.dispose();
  const next = fakes(), press = recentOf(next), again = registerTestRunner(next.vscode, { testing: next.testing, processes: next.processes, folder }); next.vscode.workspace.openTextDocument = async uri => ({ uri, getText: () => 'import org.junit.Test;\n\npublic class CrateTest {\n  @Test void holds() {}\n}\n' });
  next.vscode.workspace.findFiles = async pattern => pattern === '**/demo/build/CrateTest.java' ? [next.vscode.Uri.parse(place.uri)] : []; await historyReady(again, 1);
  assert.deepEqual(await press({ at: 0, how: 'jump' }), ['CrateTest passed']); assert.deepEqual(next.shown, [['/work/src/demo/build/CrateTest.java', 2]]); again.dispose(); next.store.dispose();
});
