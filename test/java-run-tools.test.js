'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { setImmediate: tick } = require('node:timers/promises');
const { registerJavaRunTools, runViewId, servicesViewId } = require('../src/java/run-tools');

function event() {
  const handlers = new Set();
  return { subscribe(handler) { handlers.add(handler); return { dispose: () => handlers.delete(handler) }; },
    emit(value) { for (const handler of handlers) handler(value); } };
}

function fixture(t) {
  const started = event(), terminated = event(), changed = event();
  const calls = [], stopped = [], providers = new Map();
  let type, factory, mode = 'intellij';
  const config = { id: 'saved', name: 'Owned fixture', mainClass: 'fixture.App', env: { PASSWORD: 'hidden' } };
  const sessions = { known: 'rocketbrain-java', debug: 'rocketbrain-java', foreign: 'other' };
  const vscode = {
    workspace: { isTrusted: true, onDidChangeWorkspaceFolders: changed.subscribe },
    commands: { async executeCommand(...args) { calls.push(args); } },
    debug: { onDidStartDebugSession: started.subscribe, onDidTerminateDebugSession: terminated.subscribe,
      registerDebugAdapterTrackerFactory(kind, value) { type = kind; factory = value; return { dispose() {} }; },
      async stopDebugging(session) { stopped.push(session); } },
    window: { registerWebviewViewProvider(id, provider) { providers.set(id, provider); return { dispose() {} }; },
      showErrorMessage(error) { assert.fail(error); } }
  };
  const tool = registerJavaRunTools(vscode, {
    workbench: { listRunConfigurations: () => [config], runConfigurationForSession: session => session.id === 'known' ? config.id : undefined },
    getMode: () => mode,
    backgroundTasks: { listActive: () => [{ label: 'Maven · compile', state: 'Running' }] }
  });
  t.after(() => tool.dispose());
  assert.equal(type, 'rocketbrain-java');
  function view(id) {
    const messages = event(), visible = event(), disposed = event();
    const states = [];
    const view = { webview: { onDidReceiveMessage: messages.subscribe, async postMessage(state) { states.push(state); } },
      onDidChangeVisibility: visible.subscribe, onDidDispose: disposed.subscribe };
    providers.get(id).resolveWebviewView(view);
    return { view, states, send: messages.emit, snapshot() { messages.emit({ action: 'ready' }); return states.at(-1); } };
  }
  function launch(id, configuration = {}) {
    const session = { id, type: sessions[id] || 'rocketbrain-java', name: id, configuration };
    const tracker = factory.createDebugAdapterTracker(session);
    started.emit(session);
    return { session, tracker };
  }
  return { view, launch, calls, stopped, changed, terminated, vscode, setMode: value => { mode = value; } };
}

function output(tracker, text, category = 'stdout') {
  tracker.onDidSendMessage({ type: 'event', event: 'output', body: { category, output: text } });
}

test('Run shows output and status of its Java launch while Services groups owned sessions, configurations and tasks', t => {
  const host = fixture(t);
  const run = host.view(runViewId), services = host.view(servicesViewId);
  const app = host.launch('known');
  app.tracker.onWillReceiveMessage({ type: 'request', command: 'launch', arguments: { noDebug: true } });
  app.tracker.onDidSendMessage({ type: 'response', command: 'launch', success: true });
  output(app.tracker, 'hello from the run\n');
  output(app.tracker, 'stderr from the run\n', 'stderr');
  output(app.tracker, 'skip debug protocol logging', 'telemetry');
  const debug = host.launch('debug');
  output(debug.tracker, 'only in Services');
  assert.equal(host.launch('foreign').tracker, undefined);
  assert.equal(host.launch('external', { debugServer: 5000 }).tracker, undefined);
  assert.deepEqual(run.snapshot().sessions.map(item => item.label), ['known']);
  assert.deepEqual(run.snapshot().sessions[0], { id: 'known', label: 'known', state: 'Running',
    output: 'hello from the run\nstderr from the run\n', canStop: true, canRerun: false });
  assert.deepEqual(host.calls, [[runViewId + '.focus', { preserveFocus: true }]]);
  assert.deepEqual(services.snapshot().configurations, [{ id: 'saved', label: 'Owned fixture', mainClass: 'fixture.App' }]);
  assert.deepEqual(services.snapshot().tasks, [{ label: 'Maven · compile', state: 'Running' }]);
  assert.deepEqual(services.snapshot().sessions.map(item => item.label), ['debug', 'known']);
  assert.match(run.view.webview.html, /default-src 'none'/);
  assert.doesNotMatch(run.view.webview.html, /hello from the run|hidden/);
});

test('Stop acts on one compatible active session and completed launches can rerun only their current saved configuration', async t => {
  const host = fixture(t);
  const run = host.view(runViewId), services = host.view(servicesViewId);
  const owner = host.launch('known', { noDebug: true });
  const debug = host.launch('debug');
  run.send({ action: 'stop', id: debug.session.id });
  run.send({ action: 'stop', id: owner.session.id });
  run.send({ action: 'stop', id: owner.session.id });
  await tick();
  assert.deepEqual(host.stopped, [owner.session]);
  assert.equal(run.snapshot().sessions[0].state, 'Stopping');
  host.terminated.emit(owner.session);
  assert.equal(run.snapshot().sessions[0].canRerun, true);
  run.send({ action: 'rerun', id: owner.session.id });
  services.send({ action: 'debug', id: 'saved' });
  services.send({ action: 'run', id: 'fabricated' });
  services.send({ action: 'stop-background' });
  await tick();
  assert.deepEqual(host.calls, [['rocketbrain.java.workbench.run', { id: 'saved' }],
    ['rocketbrain.java.workbench.debug', { id: 'saved' }], ['rocketbrain.desktop.stopBackgroundProcesses']]);
  host.setMode('datagrip');
  services.send({ action: 'stop', id: debug.session.id });
  host.setMode('intellij');
  host.changed.emit();
  services.send({ action: 'stop', id: debug.session.id });
  assert.deepEqual(host.stopped, [owner.session]);
  assert.deepEqual(run.snapshot().sessions, []);
});

test('retention bounds app output and completed sessions without changing the active stop target', t => {
  const host = fixture(t);
  const run = host.view(runViewId);
  const active = host.launch('known', { noDebug: true });
  output(active.tracker, 'head' + 'x'.repeat(70 * 1024) + 'tail');
  for (let index = 0; index < 15; index++) {
    const ended = host.launch('past-' + index, { noDebug: true });
    ended.tracker.onDidSendMessage({ type: 'event', event: 'exited', body: { exitCode: 1 } });
  }
  const sessions = run.snapshot().sessions;
  assert.equal(sessions.length, 13);
  assert.equal(sessions[0].state, 'Failed');
  assert.match(sessions.at(-1).output, /^\[Earlier output omitted\]\nx+tail$/);
  assert.equal(sessions.at(-1).canStop, true);
});
