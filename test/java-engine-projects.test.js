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

async function until(check, time = 10_000) { for (const end = Date.now() + time; !check();) { if (Date.now() > end) throw Error('It did not happen.'); await wait(10); } }

/** A Maven project of one file with an engine that knows it. `on(command)` runs before the engine answers a command. */
async function shop(t) {
  const base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-engine-projects-'))), root = path.join(base, 'shop'), sources = path.join(root, 'src', 'main', 'java'), uri = pathToFileURL(root).href;
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  fs.mkdirSync(path.join(sources, 'demo'), { recursive: true }); fs.writeFileSync(path.join(root, 'pom.xml'), '<project><modelVersion>4.0.0</modelVersion></project>'); fs.writeFileSync(path.join(sources, 'demo', 'Main.java'), 'package demo; class Main {}');
  const asked = [], values = new Map(), memory = { get: (key, fallback) => values.get(key) ?? fallback, async update(key, value) { values.set(key, value); } }, engineOf = { libraries: [], on: () => {} };
  const answers = { 'java.project.getAll': () => [uri], 'java.project.getClasspaths': () => ({ projectRoot: uri, classpaths: engineOf.libraries, modulepaths: [] }),
    'java.project.getSettings': () => ({ 'org.eclipse.jdt.ls.core.sourcePaths': [sources], 'org.eclipse.jdt.ls.core.outputPath': path.join(root, 'target', 'classes'), 'org.eclipse.jdt.ls.core.natureIds': ['org.eclipse.jdt.core.javanature', 'org.eclipse.m2e.core.maven2Nature'] }) };
  const run = await startEngine({ parts: ['workbench', 'workbench-model'], context: { workspaceState: memory, globalState: memory, storageUri: { fsPath: path.join(base, 'storage') }, globalStorageUri: { fsPath: path.join(base, 'global') }, secrets: { async get() {}, async store() {}, async delete() {} } },
    prepare: ({ vscode }) => { const folder = { uri: vscode.Uri.file(root), name: 'shop', index: 0 }; Object.assign(vscode.workspace, { workspaceFolders: [folder], getWorkspaceFolder: () => folder, findFiles: async () => [] }); },
    async answer(method, params) { const [{ command } = {}] = [params].flat(); if (method !== 'workspace/executeCommand') return null; asked.push(command); await engineOf.on(command); return answers[command]?.() ?? null; } });
  t.after(() => run.stop());
  const { engine, java } = run, told = []; java.workbench.onDidChange(() => told.push(java.workbench.getSnapshot().projects));
  return { ...run, root, uri, told, engineOf, reads: () => asked.filter(name => name === 'java.project.getSettings').length,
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
