'use strict';

// Rerun Automatically (src/java/auto-tests.js) and what the test runner does for it, as IntelliJ IDEA 2026.3 behaves
// (docs/desktop-05460-on-save-and-auto-test.md).

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { createAutoTests, SHOWN, KEPT } = require('../src/java/auto-tests');
const { registerTestRunner } = require('../src/java/test-runner-vscode');
const { createTestResultsStore } = require('../src/java/test-results-model');
const { registerBuilds, buildBefore } = require('../src/java/build-window');
const { createRunConfigurationRunner } = require('../src/java/run-configuration-runner');

const pause = ms => new Promise(resolve => setTimeout(resolve, ms)), folder = path.resolve('work'), SYNTAX = 1610612976, TYPE = 16777218;
/** Until the condition holds: a loaded machine is late, but not wrong. */
async function until(what, condition) { const end = Date.now() + 10000; while (!condition()) { if (Date.now() > end) assert.fail(`Not seen: ${what}`); await pause(5); } }

/** A window with a project folder. A second lasts 20 ms here. */
function open({ busy = false } = {}) {
  const documents = [], told = [], saves = [], runs = new Map(), started = [], failed = [], listeners = [], problems = new Map(), state = { busy }, values = new Map();
  const uriOf = name => { const file = path.join(folder, name); return { scheme: 'file', fsPath: file, path: file, toString: () => `file:${file}` }; };
  const vscode = {
    workspace: { isTrusted: true, workspaceFolders: [{ uri: { scheme: 'file', fsPath: folder } }], textDocuments: documents, getWorkspaceFolder: uri => uri.fsPath.startsWith(folder) ? {} : undefined,
      onDidChangeTextDocument(listener) { listeners.push(listener); return { dispose() { listeners.splice(listeners.indexOf(listener), 1); } }; },
      async saveAll() { saves.push(documents.filter(item => item.isDirty).map(item => path.basename(item.uri.fsPath))); for (const item of documents) item.isDirty = false; await whileSaving?.(); } },
    languages: { getDiagnostics: uri => problems.get(uri.toString()) ?? [] },
    commands: { async executeCommand(name, value) { if (name === SHOWN) told.push(value); } }
  };
  let whileSaving;
  const memory = { get: key => values.get(key), async update(key, value) { values.set(key, value); } };
  const auto = createAutoTests(vscode, { store: { detail: id => runs.get(id) }, isBusy: () => state.busy, start: async run => { started.push(run.id); await state.start?.(run); }, memory, fail: error => failed.push(error.message), second: 20, again: 10 });
  return { vscode, auto, told, saves, started, failed, state, values, listeners, problems, uriOf, during(run) { whileSaving = run; },
    /** A run whose tab opens. */
    run(id, more = {}) { const run = { id, title: 'CalcTest', state: 'completed', ...more }; runs.set(id, run); return auto.began(run); },
    type(name, { language = 'java', scheme = 'file', problem } = {}) {
      const uri = { ...uriOf(name), scheme }; let document = documents.find(item => item.uri.fsPath === uri.fsPath); if (!document) documents.push(document = { uri, languageId: language }); document.isDirty = true;
      problems.set(uri.toString(), problem === undefined ? [] : [{ source: 'Java', code: { value: String(problem) } }]); for (const listener of listeners) listener({ document, contentChanges: [{}] });
    } };
}

test('nothing runs when it is turned on; a change saves and runs the tests again once the typing has stopped', async () => {
  const { auto, told, saves, started, run, type } = open();
  const usual = { runs: [], delay: 3, status: true }; assert.deepEqual(told, [usual]); assert.equal(run('one'), false); assert.deepEqual(told, [usual, usual]);
  type('A.java'); await pause(120); assert.deepEqual([saves, started], [[], []]);
  await auto.set({ id: 'one', on: true }); assert.deepEqual(told.at(-1), { runs: ['one'], delay: 3, status: true }); await pause(120); assert.deepEqual(started, []);
  // Any file of the project counts, and each change starts the seconds anew.
  for (let count = 0; count < 5; count++) { type('notes.txt', { language: 'plaintext' }); await pause(15); } assert.deepEqual(started, []);
  await until('the run', () => started.length === 1); assert.deepEqual([saves, started], [[['A.java', 'notes.txt']], ['one']]); await pause(120); assert.equal(started.length, 1);
  auto.dispose();
});

test('files that are no source of the project start nothing', async () => {
  const { auto, saves, run, type, listeners, vscode } = open(); run('one'); await auto.set({ id: 'one', on: true });
  type('target/classes/a.properties'); type('A.java', { scheme: 'git' }); vscode.workspace.getWorkspaceFolder = () => undefined; type('B.java'); await pause(150); assert.deepEqual(saves, []);
  auto.dispose(); assert.equal(listeners.length, 0);
});

test('half a line of Java is neither saved nor run; code that does not compile is saved, and the build has its say', async () => {
  const { auto, saves, started, run, type, problems, uriOf } = open(); run('one'); await auto.set({ id: 'one', on: true });
  type('A.java', { problem: SYNTAX }); await pause(200); assert.deepEqual([saves, started], [[], []]);
  type('A.java', { problem: TYPE }); await until('the run', () => started.length === 1); assert.deepEqual(saves, [['A.java']]);
  // A compiler that finds the correction late, with no other change after it.
  type('A.java', { problem: SYNTAX }); await pause(120); problems.set(uriOf('A.java').toString(), []); await until('the second run', () => started.length === 2);
  auto.dispose();
});

test('the tests that run are not cut off; what was changed meanwhile runs after them', async () => {
  const { auto, saves, started, state, run, type } = open(); run('one'); await auto.set({ id: 'one', on: true });
  state.busy = true; type('A.java'); await pause(200); assert.deepEqual([saves, started], [[], []]); state.busy = false; await until('the run', () => started.length === 1); auto.dispose();
});

test('the button belongs to what was run: the tab of the next run has it, a closed tab rests, and a later one goes on', async () => {
  const { auto, told, started, state, run, type } = open(), quiet = []; run('one', { owner: 'calc' }); await auto.set({ id: 'one', on: true });
  state.start = async () => { quiet.push(run('two', { owner: 'calc' })); }; type('A.java'); await until('the run', () => started.length === 1);
  // It began by itself. The tab of the first run goes when that of the second one comes.
  assert.deepEqual(quiet, [true]); auto.closed('one'); assert.deepEqual(told.at(-1).runs, ['two']);
  // Rerun by hand keeps it.
  assert.equal(run('three', { owner: 'calc' }), false); assert.deepEqual(told.at(-1).runs, ['three']); run('other', { owner: 'else' }); assert.deepEqual(told.at(-1).runs, ['three']);
  type('A.java'); auto.closed('three'); assert.deepEqual(told.at(-1).runs, []); type('A.java'); await pause(200); assert.equal(started.length, 1);
  run('four', { owner: 'calc' }); assert.deepEqual(told.at(-1).runs, ['four']); state.start = undefined; type('A.java'); await until('the run', () => started.at(-1) === 'four');
  await auto.set({ on: false }); assert.deepEqual(told.at(-1).runs, []); type('A.java'); await pause(150); assert.equal(started.length, 2); auto.dispose();
});

test('a run by hand takes the changes with it that were saved before it', async () => {
  const { auto, saves, started, run, type, vscode } = open(); run('one'); await auto.set({ id: 'one', on: true });
  type('A.java'); await vscode.workspace.saveAll(); run('two'); await pause(200); assert.deepEqual([saves.length, started], [1, []]);
  // One that is not saved yet waits for its own run.
  type('A.java'); run('three'); await until('the run', () => started.length === 1); assert.deepEqual(started, ['three']); auto.dispose();
});

test('what the save writes into a file starts nothing, what is typed during it does', async () => {
  const { auto, saves, started, run, type, during, vscode } = open(); run('one'); await auto.set({ id: 'one', on: true });
  during(async () => { type('A.java'); vscode.workspace.textDocuments[0].isDirty = false; }); type('A.java'); await until('the run', () => started.length === 1); await pause(150); assert.equal(started.length, 1);
  during(async () => { during(undefined); type('A.java'); }); type('A.java'); await until('the third run', () => started.length === 3); assert.deepEqual(saves.slice(-2), [['A.java'], ['A.java']]); auto.dispose();
});

test('an error is told, but for the one of a run that a new change has overtaken', async () => {
  const { auto, failed, started, state, run, type } = open(); run('one'); await auto.set({ id: 'one', on: true });
  state.start = async () => { throw Error('No tests were found.'); }; type('A.java'); await until('the error', () => failed.length === 1); assert.deepEqual(failed, ['No tests were found.']);
  state.start = async () => { state.start = undefined; type('A.java'); throw Error('Java sources changed during discovery.'); }; type('A.java'); await until('the next run', () => started.length === 3); assert.equal(failed.length, 1); auto.dispose();
});

test('the delay and the bar are kept for all projects, and only a delay of the menu counts', async () => {
  const { auto, told, values, run, type, started } = open(); run('one'); await auto.set({ id: 'one', on: true });
  await auto.set({ id: 'one', delay: 1 }); assert.deepEqual([told.at(-1), values.get(KEPT)], [{ runs: ['one'], delay: 1, status: true }, { delay: 1, status: true }]);
  await auto.set({ status: false }); assert.deepEqual([told.at(-1), values.get(KEPT)], [{ runs: ['one'], delay: 1, status: false }, { delay: 1, status: false }]);
  values.set(KEPT, { delay: 99, status: 'no' }); await auto.set(); assert.deepEqual(told.at(-1), { runs: ['one'], delay: 3, status: true });
  await assert.rejects(auto.set({ id: 'gone', on: true }), /no longer kept/u); run('old', { restored: true }); await assert.rejects(auto.set({ id: 'old', on: true }), /no longer kept/u);
  auto.dispose(); type('A.java'); await pause(150); assert.deepEqual(started, []);
});

// ---- The test runner and the build ------------------------------------------------------------------------------------------
function runner({ configurations } = {}) {
  const commands = new Map(), shown = [], opened = [], ran = [], discovered = [], listeners = [], store = createTestResultsStore(), values = new Map([[KEPT, { delay: 1 }]]);
  const document = { uri: { scheme: 'file', fsPath: path.join(folder, 'A.java'), toString: () => 'file:A' }, languageId: 'java', isDirty: false };
  const vscode = { workspace: { isTrusted: true, textDocuments: [document], workspaceFolders: [{ uri: { scheme: 'file', fsPath: folder } }], getWorkspaceFolder: () => ({}), async saveAll() { document.isDirty = false; }, onDidChangeTextDocument(listener) { listeners.push(listener); return { dispose() {} }; } },
    languages: { getDiagnostics: () => [] }, commands: { registerCommand(name, run) { commands.set(name, run); return { dispose() {} }; }, async executeCommand(name, value) { if (name === SHOWN) shown.push(value); } }, window: { async showErrorMessage(text) { throw Error(text); } } };
  const project = { id: 'one', label: 'demo', framework: 'junit' }, calc = { id: 'calc', kind: 'container', label: 'CalcTest', className: 'demo.CalcTest' };
  const begin = (more = {}) => { const id = store.begin({ title: 'CalcTest', projects: [project], selectionNativeIds: ['native'], tests: [{ projectId: 'one', data: calc, nativeId: 'native' }], ...more }); store.finish(id, 'completed'); return id; };
  const state = { list: 'stale' }, testing = { testResults: store, snapshot: () => ({ state: state.list, projects: [project], tests: [{ ...calc, projectId: 'one', nativeId: 'native' }] }), async discover(...args) { discovered.push(args); state.list = 'ready'; }, async run(options) { ran.push(options); begin({ owner: options.owner, coverage: options.coverage }); } };
  const made = registerTestRunner(vscode, { testing, processes: { async run(options) { opened.push(options.window); await options.task({ signal: new AbortController().signal }); } }, configurations, memory: { get: key => values.get(key), async update() {} } });
  return { act: commands.get('rocketbrain.java.testRunner.act'), begin, shown, opened, ran, discovered, state, dispose() { made.dispose(); store.dispose(); }, change() { document.isDirty = true; for (const listener of listeners) listener({ document, contentChanges: [{}] }); } };
}

test('tests without a configuration are compiled first, and run in their tab without opening the window', async () => {
  const compiled = []; let good = true;
  const { act, begin, shown, opened, ran, discovered, state, change, dispose } = runner({ configurations: { store: { get: () => undefined }, runner: { async compile(options) { compiled.push(options); return good; } } } });
  const id = begin(); assert.deepEqual(opened, [{ icon: 'test', testRun: id }]); await act({ id, action: 'auto', settings: { on: true } }); assert.deepEqual(shown.at(-1), { runs: [id], delay: 1, status: true });
  change(); await until('the run', () => ran.length === 1); await until('its tab', () => opened.length === 2); assert.deepEqual([compiled, discovered], [[{ quiet: true }], [[{ build: false }]]]); assert.deepEqual([ran[0].includeIds, ran[0].name], [['native'], 'CalcTest']); assert.equal(opened[1].activate, false);
  // The build found errors: the tests stay as they were.
  good = false; state.list = 'stale'; change(); await until('the build', () => compiled.length === 2); await pause(50); assert.equal(ran.length, 1);
  await act({ id: opened[1].testRun, action: 'closed' }); assert.deepEqual(shown.at(-1).runs, []); dispose();
});

test('tests of a configuration start with it, and with what it says now', async () => {
  const asked = []; let rig;
  rig = runner({ configurations: { store: { get: id => id === 'calc' ? {} : undefined }, runner: { async run(id, options) { asked.push([id, options]); rig.begin({ owner: 'calc', coverage: true, measures: {} }); return { finished: Promise.resolve(0) }; }, async compile() { throw Error('The configuration says what comes before it.'); } } } });
  const id = rig.begin({ owner: 'calc', coverage: true, measures: {} }); await rig.act({ id, action: 'auto', settings: { on: true } }); rig.change(); await until('the run', () => asked.length === 1);
  assert.deepEqual(asked, [['calc', { debug: false, coverage: true, asked: true, quiet: true }]]); await until('its tab', () => rig.opened.length === 2); assert.deepEqual([rig.opened[1].activate, rig.opened[1].coverage], [false, true]); rig.dispose();
});

test('a build for such a run tells the window not to open for its errors', async () => {
  const sent = [], none = () => ({ dispose() {} }), vscode = { commands: { registerCommand: none, async executeCommand(_name, event) { sent.push(event); } }, window: {}, workspace: { workspaceFolders: [{ uri: { fsPath: folder } }], async saveAll() {}, getConfiguration: () => ({ get: (_key, value) => value }) },
    languages: { getDiagnostics: () => [], onDidChangeDiagnostics: none }, CancellationTokenSource: class { token = { isCancellationRequested: false, onCancellationRequested: none }; cancel() {} dispose() {} } };
  const builds = registerBuilds(vscode, { quiet: 1, longest: 5 });
  assert.equal(await buildBefore(builds, async () => 2, { isQuiet: true }), false); assert.equal(await buildBefore(builds, async () => 2), false);
  assert.deepEqual(sent.filter(event => event.type === 'end').map(event => [event.state, event.quiet]), [['errors', true], ['errors', undefined]]);
  // Without a configuration the runner compiles what has changed.
  const requests = [], runner = createRunConfigurationRunner({ workspace: { isTrusted: true }, debug: {} }, { store: {}, workbench: {}, processes: {}, java: { builds, engineBuilds: true, async start() {}, async executeWorkspaceCommand(...args) { requests.push(args); return 1; } } });
  assert.equal(await runner.compile({ quiet: true }), true); assert.deepEqual([requests[0][0], JSON.parse(requests[0][1])], ['vscode.java.buildWorkspace', { mainClass: '', projectName: '', isFullBuild: false }]); assert.equal(sent.at(-1).quiet, true); builds.dispose();
});
