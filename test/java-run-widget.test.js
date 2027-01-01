'use strict';

// The extension's part of the run widget: which configuration is chosen, recent and pinned, and what starts a program.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { createRunSelection, STORAGE_KEY } = require('../src/java/run-selection');
const { createTemporaryRunConfigurations } = require('../src/java/temporary-run-configurations');
const { registerRunWidget, COMMANDS, UPDATE } = require('../src/java/run-widget-vscode');
const { createRunConfigurationStore } = require('../src/java/run-configuration-store');
const { registerJavaContextLaunch, RUN_CONTEXT, DEBUG_CONTEXT } = require('../src/java/context-launch-vscode');

const root = path.resolve('run-widget-fixture'), uriOf = file => ({ scheme: 'file', fsPath: file, toString: () => pathToFileURL(file).href });
const memory = (values = new Map()) => ({ values, get: (key, usual) => structuredClone(values.get(key) ?? usual),
  update: async (key, value) => { values.set(key, structuredClone(value)); } });
const javaFile = (name, text) => ({ languageId: 'java', version: 1, isDirty: false, uri: uriOf(path.join(root, 'src', 'demo', name)), getText: () => text,
  positionAt: offset => { const lines = text.slice(0, offset).split('\n'); return { line: lines.length - 1, character: lines.at(-1).length }; } });
const withMain = name => javaFile(`${name}.java`, `package demo;\nclass ${name} {\n  public static void main(String[] args) {}\n}\n`);

function fixture({ state = memory(), front = withMain('Main') } = {}) {
  const commands = new Map(), sent = [], executed = [], launches = [], saved = [], removed = [], runs = [], events = {};
  const on = name => listener => { events[name] = listener; return { dispose() { delete events[name]; } }; };
  const vscode = {
    Uri: { parse: text => ({ toString: () => text }) }, SymbolKind: { Class: 4, Method: 5, Enum: 9, Interface: 10, Struct: 22 },
    ProgressLocation: { Notification: 1 }, CancellationTokenSource: class { token = {}; cancel() {} dispose() {} },
    workspace: { isTrusted: true, getWorkspaceFolder: () => ({ uri: uriOf(root) }), onDidChangeTextDocument: on('text'), saveAll: async () => true },
    window: { activeTextEditor: front && { document: front, selections: [{}], selection: { active: { line: 0, character: 0 } } },
      onDidChangeActiveTextEditor: on('editor'), showErrorMessage: message => assert.fail(message), withProgress: async (_o, work) => work(null, {}) },
    commands: { registerCommand(id, run) { commands.set(id, run); return { dispose: () => commands.delete(id) }; },
      async executeCommand(id, argument) { if (id === UPDATE) sent.push(argument); else if (id === 'vscode.executeDocumentSymbolProvider') return []; else if (commands.has(id)) return commands.get(id)(argument); else executed.push([id, argument]); } },
    debug: { async startDebugging(_folder, configuration, options) { launches.push([configuration.name, configuration.mainClass, options.noDebug]); return true; } }
  };
  const workbench = { listRunConfigurations: () => saved, getSnapshot: () => ({ projects: [] }), onDidChange: on('workbench'),
    async storeRunConfiguration(value) { saved.push(value); return value; },
    async deleteRunConfiguration(id) { removed.push(id); saved.splice(saved.findIndex(row => row.id === id), 1); },
    async start(options) { runs.push(options); } };
  const selection = createRunSelection(state), temporary = createTemporaryRunConfigurations(state);
  const store = createRunConfigurationStore({ workspaceState: state, secrets: { async get() {}, async store() {}, async delete() {} }, workbench, temporary, root: () => root });
  let launch;
  const runner = { async run(id, options) { if (store.get(id)?.temporary) return launch.start(temporary.get(id), options.debug); runs.push([id, options]); } };
  const java = { async start() {}, workbench, async requestWorkspaceCommand() { const text = vscode.window.activeTextEditor.document; const name = path.basename(text.uri.fsPath, '.java');
    return [{ mainClass: `demo.${name}`, projectName: 'app', range: { start: { line: 2, character: 0 }, end: { line: 2, character: 60 } } }]; } };
  launch = registerJavaContextLaunch(vscode, { java, testing: { snapshot: () => ({ state: 'ready', tests: [] }) }, temporaryConfigurations: temporary, selection, runs: { store, runner } });
  const widget = registerRunWidget(vscode, { store, runner, workbench, selection, launch: () => launch, delay: 0 });
  const call = (name, argument) => commands.get(COMMANDS[name])(argument);
  return { vscode, java, commands, sent, executed, launches, saved, removed, runs, events, store, selection, temporary, state, call,
    open(document) { vscode.window.activeTextEditor = document && { document, selections: [{}], selection: { active: { line: 2, character: 4 } } }; },
    dispose() { widget.dispose(); launch.dispose(); } };
}
const add = (f, ...names) => { for (const name of names) f.saved.push({ id: name.toLowerCase(), name, mainClass: `demo.${name}`, projectName: 'app', projectUri: pathToFileURL(root).href }); };

test('the state lists saved configurations by name with the temporary ones last, and what the file in front runs', async t => {
  const f = fixture(); t.after(() => f.dispose());
  add(f, 'Waiting', 'Echo'); await f.store.save({ name: 'Cases', type: 'junit', values: {} });
  f.temporary.record({ projectUri: 'file:///p', mainClass: 'demo.App', projectName: 'app', name: 'App' });
  const state = await f.call('state');
  assert.deepEqual(state.configurations.map(row => [row.name, row.type, row.temporary === true]),
    [['Echo', 'application', false], ['Waiting', 'application', false], ['Cases', 'junit', false], ['App', 'application', true]]);
  assert.deepEqual([state.selected, state.recent, state.pinned, state.expanded], [null, [], [], false]);
  assert.deepEqual(state.file, { name: 'Main.java', runnable: true });
  assert.deepEqual(state.context, { name: 'Main' }, 'no configuration belongs to it yet');
  f.open(withMain('Waiting'));
  assert.deepEqual((await f.call('state')).context, { id: 'waiting', name: 'Waiting' });
  f.open(javaFile('Dates.java', 'class Dates {}'));
  assert.deepEqual(await f.call('state').then(now => [now.file, now.context]), [{ name: 'Dates.java', runnable: false }, null]);
  f.open(javaFile('CasesTest.java', 'import org.junit.jupiter.api.Test;\nclass CasesTest {\n  @Test\n  void a() {}\n}'));
  const tests = await f.call('state'); assert.equal(tests.file.runnable, true);
  assert.deepEqual(tests.context, { name: 'CasesTest', tests: [{ name: 'CasesTest', from: 1, to: 4 }, { name: 'a()', from: 2, to: 3 }] });
  f.open(undefined);
  assert.equal((await f.call('state')).file, null);
});

test('running a configuration chooses it and puts it first among the recent ones, and all of it stays with the project', async t => {
  const f = fixture(); t.after(() => f.dispose());
  add(f, 'Echo', 'Waiting'); const cases = await f.store.save({ name: 'Cases', type: 'junit', values: {} });
  await f.call('select', 'echo');
  assert.deepEqual([f.selection.get().selected, f.selection.get().recent], ['echo', []], 'choosing alone does not make it recent');
  await f.call('run', { id: 'waiting', debug: false }); await f.call('run', { id: 'echo', debug: true }); await f.call('run', { id: cases, debug: false });
  assert.deepEqual(f.runs, [['waiting', { debug: false }], ['echo', { debug: true }], [cases, { debug: false }]]);
  await f.call('pin', { id: 'waiting', pinned: true }); await f.call('expand', true);
  const again = createRunSelection(f.state);
  assert.deepEqual(again.get(), { selected: cases, recent: [cases, 'echo', 'waiting'], pinned: ['waiting'], expanded: true });
  assert.deepEqual(f.sent.at(-1).recent, [cases, 'echo', 'waiting'], 'the workbench is told');
  await f.call('remove', cases); await f.call('remove', 'waiting');
  assert.deepEqual([f.removed, f.store.list().map(row => row.id)], [['waiting'], ['echo']]);
  assert.deepEqual(f.selection.get(), { selected: null, recent: ['echo'], pinned: [], expanded: true });
  await assert.rejects(f.call('run', { id: 'waiting' }), /no longer exists/);
  f.vscode.workspace.isTrusted = false;
  await assert.rejects(f.call('run', { id: 'echo' }), /Trust this workspace/);
});

test('the run widget lists nothing of the Database mode, and an older choice of it is Current File', async t => {
  const f = fixture(); t.after(() => f.dispose());
  add(f, 'Waiting'); const nightly = await f.store.save({ name: 'Nightly', type: 'database-script', values: {} });
  await f.selection.select(nightly);
  const state = await f.call('state'); assert.deepEqual([state.configurations.map(row => row.name), state.selected], [['Waiting'], null]);
});

test('the file in the editor runs without a configuration, a run from its source makes a temporary one', async t => {
  const f = fixture(); t.after(() => f.dispose());
  f.open(withMain('Main'));
  await f.call('run', { id: null, debug: false });
  assert.deepEqual(f.launches, [['Main', 'demo.Main', true]]);
  assert.deepEqual([f.temporary.list(), f.selection.get().selected], [[], null], 'Current File changes neither the list nor the choice');
  add(f, 'Main');
  await f.call('run', { id: null, debug: true });
  assert.deepEqual(f.launches.at(-1), ['Main', 'demo.Main', false], 'it does not borrow a saved configuration');
  f.saved.pop();
  await f.call('run', { id: null, debug: false, context: true });
  const [made] = f.temporary.list();
  assert.deepEqual([made.name, made.mainClass, f.selection.get().selected], ['Main', 'demo.Main', made.id]);
  await f.commands.get(DEBUG_CONTEXT)();
  assert.equal(f.temporary.list().length, 1);
  await f.call('run', { id: made.id, debug: true });
  assert.deepEqual(f.launches.at(-1), ['Main', 'demo.Main', false]);
  // Saved, it keeps its place and is no longer temporary.
  await f.call('pin', { id: made.id, pinned: true });
  const { id: stored } = await f.call('save', made.id);
  assert.deepEqual([f.saved.map(row => [row.id, row.mainClass]), f.temporary.list()], [[[stored, 'demo.Main']], []]);
  const state = await f.call('state');
  assert.deepEqual([state.selected, state.recent, state.pinned, state.configurations], [stored, [stored], [stored], [{ id: stored, name: 'Main', type: 'application' }]]);
});

test('a file of requests runs its request at the caret or all of them, and its configuration opens it there', async t => {
  const runs = [{ name: 'list', from: 0, to: 3 }, { name: '#2', from: 4, to: 9 }], file = { languageId: 'rocketbrain-http', version: 1, isDirty: false, uri: uriOf(path.join(root, 'a.http')), getText: () => 'GET x.example' }, f = fixture({ front: file }); t.after(() => f.dispose()); f.java.httpRequests = { runs: document => document.languageId === 'rocketbrain-http' ? runs : undefined };
  const state = await f.call('state'); assert.deepEqual(state.context, { name: 'list', tests: runs });
  f.open(file); await f.commands.get(RUN_CONTEXT)(); await f.call('run'); assert.deepEqual(f.executed.filter(([id]) => id.startsWith('rocketbrain.http.')), [['rocketbrain.http.run', { uri: String(file.uri) }], ['rocketbrain.http.runAll', { uri: String(file.uri) }]]);
});

test('of several configurations for a class the first one runs and is chosen', async t => {
  const f = fixture(); t.after(() => f.dispose());
  for (const name of ['Papa', 'Echo', 'Kilo']) f.saved.push({ id: name, name, mainClass: 'demo.Main', projectName: 'app', projectUri: pathToFileURL(root).href });
  f.open(withMain('Main'));
  await f.commands.get(RUN_CONTEXT)();
  assert.deepEqual([f.runs, f.selection.get().selected, f.launches], [[['Echo', { debug: false, coverage: false }]], 'Echo', []]);
});

test('temporary configurations stay after a restart, five at most', () => {
  const state = memory(), made = createTemporaryRunConfigurations(state);
  for (let n = 0; n < 7; n++) made.record({ projectUri: 'file:///p', mainClass: `demo.Main${n}`, projectName: 'app', name: `Main${n}` });
  assert.deepEqual(createTemporaryRunConfigurations(state).list().map(row => row.name), ['Main6', 'Main5', 'Main4', 'Main3', 'Main2']);
  state.values.set('rocketbrain.java.temporaryRunConfigurations.v1', [{ id: 'x' }, null, 'text']);
  assert.deepEqual(createTemporaryRunConfigurations(state).list(), [], 'damaged rows are left out');
  assert.deepEqual(createRunSelection(memory(new Map([[STORAGE_KEY, { selected: 4, recent: 'no', pinned: [1, 'a', 'a'] }]]))).get(),
    { selected: null, recent: [], pinned: ['a'], expanded: false });
});

test('the workbench hears of another file and of an edit, but not of the same state twice', async t => {
  const f = fixture(); t.after(() => f.dispose());
  const settled = () => new Promise(resolve => setTimeout(resolve, 20));
  await settled();
  const first = f.sent.length;
  assert.equal(f.sent.at(-1).file.name, 'Main.java');
  f.events.editor(); await settled();
  assert.equal(f.sent.length, first);
  const dates = javaFile('Dates.java', 'class Dates {}');
  f.open(dates); f.events.editor(); await settled();
  assert.deepEqual(f.sent.at(-1).file, { name: 'Dates.java', runnable: false });
  dates.getText = () => 'class Dates { public static void main(String[] args) {} }';
  f.events.text({ document: dates }); await settled();
  assert.deepEqual(f.sent.at(-1).file, { name: 'Dates.java', runnable: true });
});

test('Jump to Source opens the class or the file that a configuration starts', async t => {
  const f = fixture(), opened = [], folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-source-')); t.after(() => { f.dispose(); fs.rmSync(folder, { recursive: true, force: true }); });
  f.vscode.Uri.file = file => uriOf(file); f.vscode.workspace.openTextDocument = async uri => uri; f.vscode.window.showTextDocument = async uri => { opened.push(path.basename(uri.fsPath)); };
  f.commands.set('rocketbrain.java.debugWindow.openType', async type => { opened.push(type); return true; });
  add(f, 'Echo'); const script = path.join(folder, 'go.sh'); fs.writeFileSync(script, 'echo'); fs.writeFileSync(path.join(folder, 'pom.xml'), '<project/>');
  const made = async (type, values) => f.store.save({ name: type, type, values });
  const ids = ['echo', await made('shell', { scriptKind: 'file', script }), await made('maven', { command: 'verify', workingDirectory: folder }), await made('junit', { testKind: 'class', className: 'demo.CasesTest' }),
    await made('testng', { testKind: 'package', packageName: 'demo' }), await made('remote', {})], told = [];
  for (const id of ids) told.push(await f.call('source', id));
  assert.deepEqual([opened, told], [['demo.Echo', 'go.sh', 'pom.xml', 'demo.CasesTest'], [true, true, true, true, false, false]]);
});

test('configurations that are grouped get a folder, and one made by a run is kept from then on', async t => {
  const f = fixture(); t.after(() => f.dispose());
  const cases = await f.store.save({ name: 'Cases', type: 'junit', values: {} }), app = f.temporary.record({ projectUri: 'file:///p', mainClass: 'demo.App', projectName: 'app', name: 'App' });
  await f.selection.used(app.id); await f.call('group', { ids: [cases, app.id], folder: 'Own' });
  const { configurations, recent } = await f.call('state');
  assert.deepEqual(configurations.map(row => [row.name, row.folder, row.temporary === true]).sort(), [['App', 'Own', false], ['Cases', 'Own', false]]);
  assert.equal(configurations.find(row => row.id === recent[0])?.name, 'App', 'it stays the recent one under its new id');
});
