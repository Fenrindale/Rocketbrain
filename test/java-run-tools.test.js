'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { setImmediate: tick } = require('node:timers/promises');
const { registerJavaRunTools, runViewId, servicesViewId } = require('../src/java/run-tools');
const { applyDesktopExtensionProfile } = require('../desktop/extension-profile.cjs');

test('Java Run and Services providers have actual panel views in the packaged extension', () => {
  const manifest = require('../package.json');
  for (const candidate of [manifest, applyDesktopExtensionProfile(structuredClone(manifest))]) {
    const panels = new Set(candidate.contributes.viewsContainers.panel.map(container => container.id));
    for (const [id, containerId] of [[runViewId, 'rocketbrain-java-run'],
      [servicesViewId, 'rocketbrain-java-services']]) {
      assert.ok(panels.has(containerId), `${id} needs a panel container`);
      const declared = Object.entries(candidate.contributes.views)
        .flatMap(([container, views]) => views.filter(view => view.id === id)
          .map(view => ({ ...view, container })));
      assert.equal(declared.length, 1, `${id} must have one contributed view`);
      assert.equal(declared[0].container, containerId);
      assert.equal(declared[0].type, 'webview');
      assert.match(declared[0].when, /rocketbrain\.workspaceMode/);
      assert.ok(candidate.activationEvents.includes(`onView:${id}`));
    }
  }
});

function event() {
  const handlers = new Set();
  return { subscribe(handler) { handlers.add(handler); return { dispose: () => handlers.delete(handler) }; },
    emit(value) { for (const handler of handlers) handler(value); } };
}

function fixture(t, options = {}) {
  const started = event(), terminated = event(), changed = event(), configured = event();
  let softWraps = false;
  const calls = [], stopped = [], providers = new Map(), commands = new Map();
  let type, factory, mode = 'intellij';
  const config = { id: 'saved', name: 'Owned fixture', mainClass: 'fixture.App', env: { PASSWORD: 'RUN_TOOL_SECRET_SENTINEL' } };
  const sessions = { known: 'rocketbrain-java', debug: 'rocketbrain-java', foreign: 'other' };
  const vscode = {
    workspace: { isTrusted: true, onDidChangeWorkspaceFolders: changed.subscribe, onDidChangeConfiguration: configured.subscribe,
      getConfiguration: section => ({ get: (key, fallback) => section === 'rocketbrain.editor' && key === 'consoleSoftWraps' ? softWraps : fallback }) },
    commands: { async executeCommand(...args) {
      calls.push(args);
      if (args[0] === 'rocketbrain.desktop.focusRunToolWindow') return options.detachedFocusHandled === true;
    },
      registerCommand(id, handler) { commands.set(id, handler); return { dispose: () => commands.delete(id) }; } },
    debug: { onDidStartDebugSession: started.subscribe, onDidTerminateDebugSession: terminated.subscribe,
      registerDebugAdapterTrackerFactory(kind, value) { type = kind; factory = value; return { dispose() {} }; },
      async stopDebugging(session) { stopped.push(session); } },
    window: { registerWebviewViewProvider(id, provider) { providers.set(id, provider); return { dispose() {} }; },
      showErrorMessage(error) { assert.fail(error); } }
  };
  const tool = registerJavaRunTools(vscode, {
    workbench: { listRunConfigurations: () => options.configurations || [config], runConfigurationForSession: session => session.id === 'known' ? config.id : undefined },
    getMode: () => mode,
    backgroundTasks: { listActive: () => [{ label: 'Maven · compile', state: 'Running' }] },
    springRuntime: options.springRuntime, resolveActuatorPid: options.resolveActuatorPid,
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
  return { view, launch, calls, stopped, changed, terminated, vscode,
    bridge: (id, value) => commands.get(id)(value), setMode: value => { mode = value; },
    setSoftWraps: value => { softWraps = value; configured.emit({ affectsConfiguration: key => key === 'rocketbrain.editor.consoleSoftWraps' }); } };
}

function output(tracker, text, category = 'stdout') {
  tracker.onDidSendMessage({ type: 'event', event: 'output', body: { category, output: text } });
}

test('Run shows output and status of its Java launch while Services groups owned sessions, configurations and tasks', async t => {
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
  await tick();
  assert.deepEqual(host.calls, [['rocketbrain.desktop.focusRunToolWindow'],
    [runViewId + '.focus', { preserveFocus: true }]]);
  assert.deepEqual(services.snapshot().configurations, [{ id: 'saved', label: 'Owned fixture', mainClass: 'fixture.App', springBoot: false }]);
  assert.deepEqual(services.snapshot().tasks, [{ label: 'Maven · compile', state: 'Running' }]);
  assert.deepEqual(services.snapshot().sessions.map(item => item.label), ['debug', 'known']);
  assert.match(run.view.webview.html, /default-src 'none'/);
  assert.doesNotMatch(run.view.webview.html, /hello from the run|RUN_TOOL_SECRET_SENTINEL/);
});

test('Java launch focuses an existing detached Run host without revealing the docked webview', async t => {
  const host = fixture(t, { detachedFocusHandled: true });
  const app = host.launch('known');
  app.tracker.onWillReceiveMessage({ type: 'request', command: 'launch', arguments: { noDebug: true } });
  await tick();
  assert.deepEqual(host.calls, [['rocketbrain.desktop.focusRunToolWindow']]);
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

test('a detached Run host reads live revisioned state and controls the same Java session without a webview', async t => {
  const host = fixture(t);
  const snapshot = request => host.bridge('rocketbrain.java.runTool.snapshot', request);
  const action = message => host.bridge('rocketbrain.java.runTool.action', message);
  const app = host.launch('known', { noDebug: true });
  app.tracker.onDidSendMessage({ type: 'response', command: 'launch', success: true });
  output(app.tracker, 'first line\n');
  const first = snapshot();
  assert.equal(first.sessions[0].output, 'first line\n');
  assert.equal(first.sessions[0].state, 'Running');
  assert.equal(snapshot({ afterRevision: first.revision }).unchanged, true);
  output(app.tracker, 'second line\n');
  const second = snapshot({ afterRevision: first.revision });
  assert.equal(second.sessions[0].output, 'first line\nsecond line\n');
  await action({ action: 'stop', id: 'debug' });
  assert.deepEqual(host.stopped, [], 'the detached bridge cannot stop another session');
  await action({ action: 'stop', id: 'known' });
  assert.deepEqual(host.stopped, [app.session]);
  host.terminated.emit(app.session);
  assert.equal(snapshot().sessions[0].canRerun, true);
  await action({ action: 'rerun', id: 'known' });
  assert.deepEqual(host.calls.at(-1), ['rocketbrain.java.workbench.run', { id: 'saved' }]);
  host.setMode('datagrip');
  assert.deepEqual(snapshot().sessions, []);
});

test('Services links Actuator observations only to the owned live Spring process and exposes backed actions', async t => {
  const change = event();
  let snapshot = { state: 'disconnected', baseUrl: null };
  let socketPid = 4312;
  const host = fixture(t, {
    configurations: [{ id: 'saved', name: 'Boot app', mainClass: 'fixture.App', springBoot: {} }],
    springRuntime: { onDidChange: change.subscribe, snapshot: () => snapshot },
    resolveActuatorPid: async () => socketPid,
  });
  const services = host.view(servicesViewId);
  const known = () => services.snapshot().sessions.find(row => row.id === 'known');
  const app = host.launch('known', { noDebug: true,
    __rocketbrainWorkbenchRunId: 'run-1', __rocketbrainSpringBootLaunch: true });
  app.tracker.onDidSendMessage({ type: 'event', event: 'process', body: { systemProcessId: 4312 } });
  snapshot = { state: 'connected', baseUrl: 'http://127.0.0.1:9090/actuator', fetchedAt: new Date(Date.now() + 1000).toISOString(),
    counts: { beans: 1, mappings: 1, propertyKeys: 1 },
    contexts: [{ id: 'app', beans: [{ name: 'service', type: 'demo.Service' }] }],
    mappings: [{ methods: ['GET'], paths: ['/ready'], handlerMethod: 'ready' }],
    environment: { sources: [{ name: 'system', keys: ['APP_MODE'] }] },
    endpoints: { beans: { state: 'available' }, mappings: { state: 'available' }, env: { state: 'available' } } };
  snapshot = { ...snapshot, fetchedAt: new Date(Date.now() - 1000).toISOString() };
  change.emit(snapshot);
  await tick();
  assert.equal(known().spring.linked, false, 'an older Actuator snapshot must not follow a new process');
  snapshot = { ...snapshot, fetchedAt: new Date(Date.now() + 1000).toISOString() };
  change.emit(snapshot);
  await tick();
  assert.deepEqual(services.snapshot().configurations.map(row => row.springBoot), [true]);
  const linked = known().spring;
  assert.equal(linked.linked, true);
  assert.equal(linked.pid, 4312);
  assert.deepEqual(linked.beans, ['service · demo.Service']);
  const unowned = host.launch('unowned', { __rocketbrainWorkbenchRunId: 'spoofed',
    __rocketbrainSpringBootLaunch: true });
  unowned.tracker.onDidSendMessage({ type: 'event', event: 'process', body: { systemProcessId: 4312 } });
  assert.equal(services.snapshot().sessions[0].spring, undefined);
  services.send({ action: 'spring-health', id: 'known' });
  services.send({ action: 'spring-beans', id: 'known' });
  services.send({ action: 'spring-refresh', id: 'known' });
  await tick();
  assert.deepEqual(host.calls.slice(-3).map(call => call[0]), [
    'rocketbrain.spring.runtimeHealth', 'rocketbrain.spring.runtimeBeans', 'rocketbrain.spring.refreshRuntime']);
  socketPid = 9000;
  snapshot = { ...snapshot, fetchedAt: new Date(Date.now() + 2000).toISOString() };
  change.emit(snapshot);
  await tick();
  assert.equal(known().spring.linked, false);
  services.send({ action: 'spring-beans', id: 'known' });
  await tick();
  assert.equal(host.calls.filter(call => call[0] === 'rocketbrain.spring.runtimeBeans').length, 1);
  host.terminated.emit(app.session);
  assert.equal(known().spring.linked, false);
});

test('the Run output wraps long lines only while Use soft wraps in console is on', async t => {
  const { view, setSoftWraps } = fixture(t);
  const run = view(runViewId);
  assert.equal(run.snapshot().softWrap, false, 'off as in the originals');
  setSoftWraps(true);
  await new Promise(resolve => setTimeout(resolve, 80));
  assert.equal(run.states.at(-1).softWrap, true, 'Apply reaches the open Run view');
  const { runToolsHtml } = require('../src/java/run-tools-view');
  const html = runToolsHtml('run', 'n');
  assert.match(html, /pre\{[^}]*white-space:pre;/);
  assert.match(html, /pre\.soft-wrap\{white-space:pre-wrap;overflow-wrap:anywhere\}/);
  assert.match(html, /output\.classList\.toggle\('soft-wrap', state\.softWrap === true\)/);
});
