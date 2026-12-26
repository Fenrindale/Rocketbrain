'use strict';

// The way of a build through the real src/java/index.js to the engine when an annotation processor cannot run there or never ends, with the
// real client library (helpers/engine-wire.js). test/java-processor-failure.test.js has the cases.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { setTimeout: wait } = require('node:timers/promises');
const { pathToFileURL } = require('node:url');
const { failure, startEngine } = require('./helpers/engine-wire');
const failures = require('../src/java/processor-failure');

const PROCESSING = 'org.eclipse.jdt.core.compiler.processAnnotations', KEY = 'rocketbrain.java.processorsOff.v1';
async function until(check, time = 10_000) { for (const end = Date.now() + time; !check();) { if (Date.now() > end) throw Error('It did not happen.'); await wait(10); } }

/** A Maven project whose processor does what `kind` says. The engine's import of it switches the processors on, as the real one's does. */
async function shop(t, kind) {
  const base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-processor-wire-'))), root = path.join(base, 'shop'), uri = pathToFileURL(root).href; t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'src/main/java'), { recursive: true }); fs.writeFileSync(path.join(root, 'pom.xml'), '<project><artifactId>shop</artifactId></project>'); fs.writeFileSync(path.join(root, 'src/main/java/Main.java'), 'class Main {}');
  const values = new Map(), memory = { get: (key, fallback) => values.get(key) ?? fallback, async update(key, value) { values.set(key, value); } }, state = { isOn: true, asked: [], shown: [] };
  let run; const build = async isWhole => {
    state.asked.push(isWhole ? 'full' : 'changes'); if (!isWhole || !state.isOn) return 1;
    if (kind === 'endless') return new Promise((_resolve, reject) => { state.free = () => reject(failure(-32800, 'cancelled')); });
    await run.engine.sendNotification('window/logMessage', { type: 1, message: "2026. 12. 25. Failed to build workspace.\nContains: Errors running builder 'Java Builder' on project 'shop'." }); return 0;
  };
  // An engine that hangs is waited for much shorter here.
  const stands = { 'processor-failure': { ...failures, createEngineBuilds: (vscode, options) => failures.createEngineBuilds(vscode, { ...options, patience: 400 }) } };
  run = await startEngine({ start: false, stands, parts: ['workbench', 'workbench-model'], context: { workspaceState: memory, globalState: memory, storageUri: { fsPath: path.join(base, 'storage') }, globalStorageUri: { fsPath: path.join(base, 'global') }, secrets: { async get() {}, async store() {}, async delete() {} } },
    prepare: ({ vscode }) => { const folder = { uri: vscode.Uri.file(root), name: 'shop', index: 0 }; Object.assign(vscode.workspace, { workspaceFolders: [folder], getWorkspaceFolder: () => folder, findFiles: async () => [] }); vscode.window.showWarningMessage = async (text, ...buttons) => { state.shown.push(text); return state.answer?.(text, buttons); }; },
    async answer(method, params) {
      const [given] = [params].flat(); if (method === 'java/buildWorkspace') return build(given); if (method === 'java/buildProjects') return build(given.isFullBuild); if (method !== 'workspace/executeCommand') return null;
      const { command, arguments: args } = given; if (command === 'vscode.java.buildWorkspace') { state.asked.push(['debugger', args]); return 1; }
      if (command === 'java.project.updateSettings') { state.isOn = args[1][PROCESSING] === 'enabled'; state.asked.push(args[1][PROCESSING]); return null; }
      if (command === 'java.project.changeImportedProjects') { state.isImporting = true; await state.held; return null; }
      return { 'java.project.getAll': [uri], 'java.project.getClasspaths': { projectRoot: uri, classpaths: [], modulepaths: [] }, 'java.project.getSettings': { [PROCESSING]: state.isOn ? 'enabled' : 'disabled', 'org.eclipse.jdt.ls.core.sourcePaths': [path.join(root, 'src/main/java')], 'org.eclipse.jdt.ls.core.outputPath': path.join(root, 'target/classes'), 'org.eclipse.jdt.ls.core.natureIds': ['org.eclipse.jdt.core.javanature', 'org.eclipse.m2e.core.maven2Nature'] } }[command] ?? null;
    } });
  t.after(() => run.stop()); const isBuilding = () => run.wire.filter(item => item.method === 'workspace/didChangeConfiguration').map(item => item.params.settings.java.autobuild?.enabled);
  const ready = async () => { await run.settle(); await run.engine.sendNotification('language/status', { type: 'ServiceReady', message: 'OK' }); await run.settle(); };
  return { ...run, state, values, uri, ready, isBuilding, asked: () => state.asked.splice(0), async start() { await run.java.start(); await ready(); } };
}

test('Build Project and the build before a run compile a module again without the processor that cannot run', async t => {
  const { java, state, values, uri, asked, start, editor } = await shop(t, 'javac'); await start();
  assert.equal(await java.buildWorkspace(undefined, { full: true }), 1); assert.deepEqual(asked(), ['full', 'disabled', 'full']); assert.deepEqual([state.shown.length, Object.keys(values.get(KEY)).length], [1, 1]); assert.match(state.shown[0], /^The annotation processors of shop cannot run/u);
  // The token stands behind the arguments of the command, and the engine doesn't get it.
  const { token } = new editor.vscode.CancellationTokenSource(); assert.equal(await java.executeWorkspaceCommand('vscode.java.buildWorkspace', '{}', token), 1); assert.deepEqual(asked(), [['debugger', ['{}']]]);
  state.isOn = true; assert.equal(await java.buildProjects([uri], { full: true }), 1); assert.deepEqual([asked(), state.shown.length], [['full', 'disabled', 'full'], 1]);
});

test('a module that was switched off is so before the engine builds by itself, after a start and after an import', async t => {
  const run = await shop(t, 'javac'), { java, state, asked, isBuilding } = run; await run.start(); await java.buildWorkspace(undefined, { full: true }); asked(); const before = isBuilding().length;
  const reload = java.workbench.resyncProject({ projectUri: run.uri, allowProjectExecution: true }); await until(() => isBuilding().length > before); assert.equal(isBuilding().at(-1), false); state.isOn = true; await run.engine.sendNotification('language/status', { type: 'ProjectStatus', message: 'OK' }); await reload;
  await until(() => isBuilding().at(-1) === true); assert.deepEqual(asked(), ['disabled', 'full']);
  state.isOn = true; await java.restart(); await run.ready(); await java.workbench.refresh(); await until(() => state.asked.length === 2); assert.deepEqual(asked(), ['disabled', 'full']);
});

test('projects that are read while the engine takes in an import do not let it build by itself before that is over', async t => {
  const run = await shop(t, 'javac'), { java, state, asked, isBuilding } = run; await run.start(); await java.buildWorkspace(undefined, { full: true }); asked(); let free; state.held = new Promise(resolve => { free = resolve; });
  const change = java.requestWorkspaceCommand('java.project.changeImportedProjects', [[], [run.uri], []]); await until(() => state.isImporting); assert.equal(isBuilding().at(-1), false); await java.workbench.refresh(); await wait(100); assert.deepEqual([isBuilding().at(-1), asked()], [false, []]);
  state.isOn = true; free(); await change; await until(() => isBuilding().at(-1) === true); assert.deepEqual(asked(), ['disabled', 'full']);
});

test('a build that never ends can be stopped, and the next one offers to start the engine again', async t => {
  const run = await shop(t, 'endless'), { java, state, asked, client, editor } = run; await run.start(); const first = client(), stop = new editor.vscode.CancellationTokenSource(), waits = java.buildWorkspace(stop.token, { full: true });
  await until(() => state.asked.length); await run.engine.sendNotification('language/progressReport', { id: 'build', task: 'Building', subTask: "Invoking 'Java Builder' on '/shop'.", totalWork: 100, workDone: 1, complete: false }); await run.settle(); stop.cancel(); state.free(); await assert.rejects(waits, { code: -32800 });
  state.answer = (_text, [button]) => button; const next = java.buildWorkspace(undefined, { full: true }); next.catch(() => {}); await until(() => state.asked.length === 2); assert.equal(state.shown.length, 0); await until(() => state.shown.length); assert.equal(state.shown[0], 'The Java engine stopped responding. A build in it does not end.');
  await assert.rejects(next); await until(() => client() !== first); asked(); await run.ready(); await java.workbench.refresh(); await until(() => state.asked.length === 2); assert.deepEqual(asked(), ['disabled', 'full']); assert.match(state.shown[1], /^A build in the Java engine did not end, so the annotation processors of shop were switched off/u);
  assert.equal(await java.buildWorkspace(undefined, {}), 1);
});
