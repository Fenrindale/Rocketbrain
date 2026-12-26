'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { readBuildMark, writeBuildMark } = require('../src/java/runtime');
const { FAILED } = require('../src/java/processor-start');
const { failure, startEngine } = require('./helpers/engine-wire');
const { saved, temporary } = require('./helpers/lombok-fixture');

// The entry of the Java features with an engine in memory: which engine it starts, what it tells it and when it starts it again.

const LOMBOK = { path: 'C:\\engine\\lombok.jar', version: '1.18.90', sha256: 'f'.repeat(64) }, KEY = 'rocketbrain.java.lombok.v1';
const until = async (what, limit = 5000) => { const end = Date.now() + limit; for (;;) { const value = await what(); if (value) return value; if (Date.now() > end) throw Error('It did not come: ' + what); await new Promise(resolve => setTimeout(resolve, 5)); } };

/**
 * A window with a project. made: what resolveLaunch says of the data in its folder; gradle: whether the engine starts with the processors on;
 * projects: the modules after an import; build: the answer to a build of everything, or what it waits for.
 */
async function open(t, { lombok = true, made = {}, gradle = true, hasGradle = false, settings = {}, build = () => 1, initialize, ...options } = {}) {
  const launches = [], calls = [], listeners = new Set(), data = temporary(t, 'rb-lombok-engine-'), memory = new Map([[KEY, { lombok, seen: 1 }]]);
  saved(data, 60000);
  const model = { projects: [], buildReadings: 0, active: false, disposable: { onDidChange(listener) { listeners.add(listener); return { dispose: () => listeners.delete(listener) }; } } };
  const run = await startEngine({ start: false,
    prepare: editor => editor.configure(settings), context: { workspaceState: { get: key => memory.get(key), update: async (key, value) => { memory.set(key, value); } } },
    initialize: () => { const answer = initialize?.(launches.length); if (answer instanceof Error) throw answer; return { capabilities: { textDocumentSync: { openClose: true, change: 2 }, renameProvider: true, executeCommandProvider: { commands: ['engine.command'] } } }; },
    answer: (method, params) => {
      if (method !== 'test/settle') calls.push(method === 'workspace/executeCommand' ? [params.command, ...params.arguments ?? []] : [method, params]);
      return method === 'java/buildWorkspace' ? build(params[0]) : method === 'workspace/executeCommand' && params.command === 'java.project.getAll' ? [] : null;
    },
    stands: { 'bundled-engine': { bundledEngine: () => ({ lombok: LOMBOK }) }, 'eclipse-isolated-model': { hasEclipseMetadata: () => false, inspectEclipseMetadata: () => ({ present: false, incomplete: false, gradleProject: hasGradle, buildFiles: [], sources: [] }) },
      runtime: { writeBuildMark, serverSettings: (_jdks, { gradleAnnotationProcessing }) => ({ java: { compile: { nullAnalysis: { mode: 'disabled' } }, import: { maven: {}, gradle: { enabled: true, annotationProcessing: { enabled: gradleAnnotationProcessing } } } } }),
        resolveLaunch(asked) {
          launches.push(asked); const agent = asked.lombok ? LOMBOK.sha256 : 'none', known = typeof made === 'function' ? made(asked) : made;
          return { command: 'java', args: [], options: {}, bundles: [], serverPath: 'C:\\jdtls', javaHome: 'C:\\jdk', identity: 'test', data,
            annotationProcessing: { gradle, maven: 'project', lombok: asked.lombok ? { version: LOMBOK.version, sha256: LOMBOK.sha256 } : null }, made: { agent, gradle: asked.gradleAnnotationProcessing, isStale: false, isProven: false, ...known } };
        } },
      workbench: { registerJavaWorkbench: () => ({ ...model.disposable, dispose() {}, stop() {}, async stopAll() {}, async refresh() { return { projects: model.projects }; }, getSnapshot: () => ({ projects: model.projects, buildReadings: model.buildReadings }), hasActiveRunsOrTasks: () => model.active }) } }, ...options });
  t.after(() => run.stop());
  const world = Object.assign(run, { launches, calls, data, memory, model, ready: () => run.engine.sendNotification('language/status', { type: 'ServiceReady', message: 'ready' }),
    /** The projects were read, and these are the modules. */
    modules(projects) { model.projects = projects; model.buildReadings++; for (const listener of [...listeners]) listener(); },
    told: () => run.wire.filter(item => item.method === 'workspace/didChangeConfiguration').map(item => item.params.settings.java.import.gradle.annotationProcessing.enabled),
    builds: () => calls.filter(([name]) => name === 'java/buildWorkspace').map(([, [full]]) => full) });
  return world;
}
const start = async world => { await world.java.start(); await world.ready(); await world.settle(); };

test('an engine that ends while it starts with Lombok is started again without it, and Java works', async t => {
  const world = await open(t, { initialize: count => count === 1 ? failure(-32603, 'The agent could not be loaded.') : undefined });
  const states = []; const watch = setInterval(() => states.push(world.java.getState().state), 1); t.after(() => clearInterval(watch));
  assert.equal((await world.java.start()).state, 'running'); clearInterval(watch);
  assert.deepEqual(world.launches.map(asked => Boolean(asked.lombok)), [true, false]); assert.ok(!states.includes('error'), 'nobody sees an engine that failed');
  assert.deepEqual(world.editor.shown, []); await world.ready(); await world.settle();
  assert.deepEqual(world.editor.shown.map(item => [item.level, item.text, item.buttons]), [['warning', FAILED, ['Open Log']]]);
  assert.ok(world.editor.lines.includes('The Java engine did not start with Lombok 1.18.90. It starts again without it.'));
  await assert.rejects((await open(t, { lombok: false, initialize: () => failure(-32603, 'No.') })).java.start(), /did not start|could not/iu);
});

test('an engine that starts says what it was started with', async t => {
  const world = await open(t, { settings: { 'annotationProcessing.gradleEnabled': false }, gradle: false }); await start(world);
  const [asked] = world.launches; assert.deepEqual(asked.lombok, { override: undefined, bundled: LOMBOK, places: [] }); assert.deepEqual([asked.gradleAnnotationProcessing, asked.hasGradle, asked.trustedWorkspace], [false, false, true]);
  assert.deepEqual(world.java.getState().annotationProcessing.lombok, { version: '1.18.90', sha256: LOMBOK.sha256 });
  assert.ok(world.editor.lines.some(line => line.endsWith('Gradle processor sync disabled, Lombok editor agent 1.18.90.')));
  await until(() => fs.existsSync(path.join(world.data, '.rocketbrain-build'))); assert.deepEqual(readBuildMark(world.data), { agent: LOMBOK.sha256, gradle: false }); assert.deepEqual(world.builds(), []);
});

test('Lombok on a class path starts the engine again, and everything is compiled with it', async t => {
  const world = await open(t, { lombok: false, made: asked => ({ isStale: Boolean(asked.lombok) }) }); await start(world);
  world.model.active = true; world.modules([{ uri: 'file:///c:/work/web', name: 'web', tool: 'maven', usesLombok: true }]); await world.settle(); assert.equal(world.launches.length, 1, 'a program runs');
  world.model.active = false; await until(() => world.launches.length === 2); assert.ok(world.launches[1].lombok); assert.equal(world.memory.get(KEY).lombok, true);
  await until(() => world.java.getState().state === 'running'); const document = world.editor.open('C:\\work\\web\\A.java', 'class A {}'); await world.ready();
  await until(() => world.calls.some(([name]) => name === 'java.project.refreshDiagnostics')); assert.deepEqual(world.builds(), [true]);
  assert.deepEqual(world.calls.filter(([name]) => name === 'java.project.refreshDiagnostics'), [['java.project.refreshDiagnostics', document.uri.toString(), 'thisFile', false]]);
  assert.deepEqual(readBuildMark(world.data), { agent: LOMBOK.sha256, gradle: true });
  world.modules([{ uri: 'file:///c:/work/web', name: 'web', tool: 'maven', usesLombok: true }]); await world.settle(); assert.equal(world.launches.length, 2);
});

test('an engine that ends in its first build with Lombok starts again without it', async t => {
  const world = await open(t, { made: asked => ({ isStale: Boolean(asked.lombok) }), build: () => new Promise(() => {}) });
  await start(world); await until(() => world.builds().length); const { clientOptions } = world.client();
  clientOptions.errorHandler.closed(); await until(() => world.launches.length === 2 && world.java.getState().state === 'running');
  assert.equal(world.launches[1].lombok, undefined); await world.ready(); await world.settle(); assert.equal(world.editor.shown.length, 1);
  world.client().clientOptions.errorHandler.closed(); assert.equal(world.java.getState().state, 'error', 'without Lombok it is told as ever');
});

test('the processors of Gradle projects go on in the engine that runs, and the next build waits for the one of everything', async t => {
  let finish; const world = await open(t, { lombok: false, gradle: false, hasGradle: true, made: { isStale: true }, build: full => full ? new Promise(resolve => { finish = () => resolve(1); }) : 1 }); await start(world);
  await until(() => finish); assert.deepEqual(world.told(), [false, true]); const names = world.calls.map(([name]) => name); assert.ok(names.indexOf('java.project.getAll') < names.indexOf('java/buildWorkspace'), 'the engine reads the projects first');
  let isDone = false; const own = world.java.buildWorkspace(false).then(() => { isDone = true; }); await world.settle(); assert.equal(isDone, false); assert.deepEqual(world.builds(), [true]);
  finish(); await own; assert.deepEqual(world.builds(), [true, false]); assert.equal(world.java.getState().annotationProcessing.gradle, true); assert.deepEqual(readBuildMark(world.data), { agent: 'none', gradle: true });
});

test('a build that is asked for becomes one of everything when the one in the background was cancelled', async t => {
  const answers = [3, 1, 1], world = await open(t, { lombok: false, gradle: false, hasGradle: true, made: { isStale: true }, build: () => answers.shift() }); await start(world); await until(() => world.builds().length === 1);
  let isTold = false; assert.equal(await world.java.buildWorkspace(false, undefined, () => { isTold = true; }), 1); assert.deepEqual(world.builds(), [true, true]);
  await world.java.buildWorkspace(false); assert.deepEqual(world.builds(), [true, true, false]);
});

test('the switch in the settings does not start the engine again, the choice of a jar does', async t => {
  const world = await open(t, { hasGradle: true }); await start(world); await until(() => fs.existsSync(path.join(world.data, '.rocketbrain-build')));
  world.editor.configure({ 'annotationProcessing.gradleEnabled': false }); await until(() => world.builds().length === 1);
  assert.deepEqual(world.told(), [true, false]); assert.equal(world.launches.length, 1); await until(() => !readBuildMark(world.data).gradle);
  world.editor.configure({ 'annotationProcessing.lombok': 'off' }); await until(() => world.launches.length === 2); assert.equal(world.launches[1].lombok, undefined);
});

test('an engine that ends right after its start is taken for one that did not start', async t => {
  const world = await open(t, { initialize: count => {
    const client = world.client(), { sendNotification } = client; if (count > 1) return;
    client.sendNotification = async (method, ...rest) => {
      if (method !== 'workspace/didChangeConfiguration') return sendNotification.call(client, method, ...rest);
      client.clientOptions.errorHandler.closed(); throw Error('The client is not running.');
    };
  } });
  assert.equal((await world.java.start()).state, 'running'); assert.deepEqual(world.launches.map(asked => Boolean(asked.lombok)), [true, false]);
});

test('an engine that is late with its good-bye does not keep the next one from starting once its process is gone', async t => {
  const { ChildProcess } = require('node:child_process'), child = Object.assign(new ChildProcess(), { exitCode: null, signalCode: null, kill() { this.signalCode = 'SIGTERM'; this.emit('exit', null, 'SIGTERM'); return true; } });
  for (const [own, launches] of [[child, 2], [undefined, 1]]) {
    const world = await open(t, { lombok: false }); await start(world); const client = world.client(); client._serverProcess = own; client.stop = async () => { throw Error('Stopping the server timed out'); };
    world.modules([{ uri: 'file:///c:/work/web', name: 'web', tool: 'maven', usesLombok: true }]);
    await until(() => own ? world.launches.length === launches && world.java.getState().state === 'running' : world.java.getState().state === 'error'); assert.equal(world.launches.length, launches);
  }
});

test('two parts of the settings that change at once are both told', async t => {
  const world = await open(t, { hasGradle: true, parts: ['null-checks'] }); await start(world); await until(() => fs.existsSync(path.join(world.data, '.rocketbrain-build')));
  const last = () => world.wire.filter(item => item.method === 'workspace/didChangeConfiguration').at(-1).params.settings.java;
  world.editor.configure({ 'annotationProcessing.gradleEnabled': false, nullChecks: { profile: 'jspecify' } }); await until(() => world.builds().length === 1); await world.settle();
  assert.equal(last().import.gradle.annotationProcessing.enabled, false); assert.equal(last().compile.nullAnalysis?.mode, 'automatic');
});
