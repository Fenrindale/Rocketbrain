'use strict';

const { randomBytes } = require('node:crypto');
const { plainConsoleText } = require('./debug-process');
const { OWNER, PROCESS_TYPE } = require('./run-process');
const { servicesToolHtml } = require('./run-tools-view');
const { marker, springMarker } = require('./spring-launch');
const { localActuatorPid, springServiceSummary, validPid } = require('./spring-services');

const servicesViewId = 'rocketbrain.java.servicesTool';
const javaType = 'rocketbrain-java';
const outputLimit = 64 * 1024;
const historyLimit = 12;

// The Java part of the Services tool window: the saved configurations, the runs of this window and the background tasks.
function registerJavaRunTools(vscode, { workbench, getMode, backgroundTasks, springRuntime, runs = null,
  resolveActuatorPid = localActuatorPid }) {
  const records = new Map();
  let shown;
  const viewSubscriptions = new Set();
  let disposed = false;
  let refreshTimer;
  let runtimeEpoch = 0, runtimeLink;

  const isJava = () => !disposed && getMode() === 'intellij' && vscode.workspace.isTrusted;
  function activeConfigurations() {
    try { return runs ? runs.store.list().map(row => ({ id: row.id, label: row.name, mainClass: row.values.mainClass ?? '', springBoot: row.type === 'spring-boot' }))
      : workbench.listRunConfigurations().map(config => ({ id: config.id, label: config.name, mainClass: config.mainClass, springBoot: Boolean(config.springBoot) })); }
    catch { return []; }
  }

  function state() {
    const configurations = isJava() ? activeConfigurations() : [];
    const sessions = isJava() ? [...records.values()].reverse().map(record => ({
      id: record.session.id, label: record.label, state: record.state,
      output: (record.truncated ? '[Earlier output omitted]\n' : '') + record.output,
      canStop: !record.finished && record.state !== 'Stopping',
      canRerun: record.finished && configurations.some(config => config.id === record.configurationId),
      ...(record.springBoot ? { spring: runtimeLink?.sessionId === record.session.id
        ? { linked: true, ...runtimeLink.summary }
        : { linked: false, pid: record.pid || null } } : {})
    })) : [];
    // Editor | General | Console: Use soft wraps in console.
    const softWrap = vscode.workspace.getConfiguration?.('rocketbrain.editor')?.get?.('consoleSoftWraps', false) === true;
    return { type: 'java-run-tools-state', sessions, softWrap, configurations, tasks: isJava() ? backgroundTasks?.listActive?.('java') ?? [] : [] };
  }

  function publish(view) {
    if (!disposed && shown === view) void Promise.resolve(view.webview.postMessage(state())).catch(() => {});
  }

  function refresh() {
    if (disposed || refreshTimer || !shown) return;
    refreshTimer = setTimeout(() => {
      refreshTimer = undefined;
      publish(shown);
    }, 40);
  }

  async function linkRuntime(snapshot = springRuntime?.snapshot?.()) {
    const epoch = ++runtimeEpoch;
    runtimeLink = undefined;
    refresh();
    if (!isJava() || !snapshot || !['connected', 'partial'].includes(snapshot.state) || !snapshot.baseUrl) return;
    const eligible = [...records.values()].filter(record => record.springBoot && !record.finished && validPid(record.pid));
    if (!eligible.length) return;
    let pid;
    try { pid = await resolveActuatorPid(snapshot.baseUrl); } catch { return; }
    if (disposed || epoch !== runtimeEpoch || !validPid(pid)) return;
    const current = springRuntime?.snapshot?.();
    if (current?.baseUrl !== snapshot.baseUrl || current?.fetchedAt !== snapshot.fetchedAt ||
        !['connected', 'partial'].includes(current.state)) return;
    const observedAt = Date.parse(current.fetchedAt);
    const matches = eligible.filter(record => records.get(record.session.id) === record &&
      !record.finished && record.pid === pid && Number.isFinite(observedAt) &&
      observedAt >= record.pidObservedAt);
    if (matches.length !== 1) return;
    runtimeLink = { sessionId: matches[0].session.id, summary: springServiceSummary(current, pid) };
    refresh();
  }

  function recordFor(session) {
    if (disposed || !session?.id || ![javaType, PROCESS_TYPE].includes(session.type) || typeof session.configuration?.debugServer === 'number') return;
    const folder = session.workspaceFolder?.uri.toString();
    if (folder && !vscode.workspace.workspaceFolders?.some(item => item.uri.toString() === folder)) return;
    let record = records.get(session.id);
    if (record) return record.session === session ? record : undefined;
    record = { session, label: String(session.name || 'Java application').slice(0, 200),
      noDebug: session.configuration?.noDebug === true, state: 'Starting', output: '', finished: false,
      springCandidate: session.configuration?.[springMarker] === true &&
        typeof session.configuration?.[marker] === 'string', springBoot: false };
    records.set(session.id, record);
    refresh();
    return record;
  }

  function finish(record, failure = false) {
    if (records.get(record.session.id) !== record) return;
    record.finished = true;
    if (runtimeLink?.sessionId === record.session.id) { runtimeEpoch++; runtimeLink = undefined; }
    if (failure || record.state !== 'Failed') record.state = failure ? 'Failed' : 'Finished';
    const history = [...records.values()].filter(item => item.finished);
    for (const old of history.slice(0, Math.max(0, history.length - historyLimit))) records.delete(old.session.id);
    refresh();
  }

  function track(session) {
    const record = recordFor(session);
    if (!record) return;
    return {
      onWillReceiveMessage(message) {
        if (message.type !== 'request' || message.command !== 'launch' || records.get(session.id) !== record) return;
        record.noDebug = message.arguments?.noDebug === true || record.noDebug;
        refresh();
      },
      onDidSendMessage(message) {
        if (records.get(session.id) !== record) return;
        if (message.type === 'response' && ['launch', 'attach'].includes(message.command)) {
          if (!message.success) finish(record, true);
          else if (!record.finished && record.state === 'Starting') record.state = 'Running';
        }
        if (message.type === 'event') {
          if (message.event === 'process' && record.springCandidate && validPid(message.body?.systemProcessId)) {
            record.pid = message.body.systemProcessId;
            record.pidObservedAt = Date.now();
            if (record.springBoot) void linkRuntime();
          } else if (message.event === 'output' && ['stdout', 'stderr'].includes(message.body?.category) &&
              typeof message.body.output === 'string') {
            const text = plainConsoleText(message.body.output);
            record.truncated ||= record.output.length + text.length > outputLimit;
            record.output = (record.output + text.slice(-outputLimit)).slice(-outputLimit);
          } else if (message.event === 'exited') finish(record, Number.isInteger(message.body?.exitCode) && message.body.exitCode !== 0);
          else if (message.event === 'terminated') finish(record);
          else if (!record.finished && record.state !== 'Stopping' && message.event === 'stopped') record.state = 'Paused';
          else if (!record.finished && record.state !== 'Stopping' && message.event === 'continued') record.state = 'Running';
        }
        refresh();
      },
      onError() { finish(record, true); },
      onExit() { finish(record); }
    };
  }

  async function dispatch(message) {
    if (message.action === 'configure') {
      await vscode.commands.executeCommand('rocketbrain.java.workbench.configureRun');
      return;
    }
    if (message.action === 'stop-background') {
      await vscode.commands.executeCommand('rocketbrain.desktop.stopBackgroundProcesses');
      return;
    }
    if (typeof message.id !== 'string') return;
    const record = records.get(message.id);
    if (record?.springBoot && !record.finished && message.action === 'spring-connect') {
      await vscode.commands.executeCommand('rocketbrain.spring.connectRuntime');
      return;
    }
    if (runtimeLink?.sessionId === record?.session.id &&
        ['spring-refresh', 'spring-health', 'spring-beans'].includes(message.action)) {
      await vscode.commands.executeCommand({ 'spring-refresh': 'rocketbrain.spring.refreshRuntime',
        'spring-health': 'rocketbrain.spring.runtimeHealth',
        'spring-beans': 'rocketbrain.spring.runtimeBeans' }[message.action]);
      return;
    }
    if (message.action === 'stop' && record && !record.finished && record.state !== 'Stopping') {
      const previous = record.state;
      record.state = 'Stopping';
      refresh();
      try { await vscode.debug.stopDebugging(record.session); }
      catch (error) {
        if (!record.finished && records.get(message.id) === record) record.state = previous;
        refresh();
        throw error;
      }
      return;
    }
    let configurationId;
    let debug = message.action === 'debug';
    if (message.action === 'run' || debug) configurationId = message.id;
    if (message.action === 'rerun' && record?.finished) {
      configurationId = record.configurationId;
      debug = !record.noDebug;
    }
    if (!activeConfigurations().some(config => config.id === configurationId)) return;
    if (runs) void runs.runner.run(configurationId, { debug }).catch(error => vscode.window.showErrorMessage(error.message));
    else await vscode.commands.executeCommand(`rocketbrain.java.workbench.${debug ? 'debug' : 'run'}`, { id: configurationId });
  }

  async function handle(view, message) {
    if (!isJava() || shown !== view || !message || typeof message.action !== 'string') return;
    if (message.action === 'ready') return publish(view);
    return dispatch(message);
  }

  const provider = {
    resolveWebviewView(view) {
      shown = view;
      view.webview.options = { enableScripts: true, localResourceRoots: [] };
      view.webview.html = servicesToolHtml(randomBytes(18).toString('base64'));
      const message = view.webview.onDidReceiveMessage(value => {
        void handle(view, value).catch(() => vscode.window.showErrorMessage('The selected Java action could not complete.'));
      });
      const visible = view.onDidChangeVisibility(() => { if (view.visible) publish(view); });
      const disposal = view.onDidDispose(() => {
        teardown.dispose();
        viewSubscriptions.delete(teardown);
      });
      const teardown = { dispose() {
        if (shown === view) shown = undefined;
        message.dispose(); visible.dispose(); disposal.dispose();
      } };
      viewSubscriptions.add(teardown);
    }
  };

  const subscriptions = [vscode.window.registerWebviewViewProvider(servicesViewId, provider),
    ...[javaType, PROCESS_TYPE].map(type => vscode.debug.registerDebugAdapterTrackerFactory(type, { createDebugAdapterTracker: track })),
    vscode.debug.onDidStartDebugSession(session => {
      const record = recordFor(session);
      if (record) {
        record.configurationId = session.configuration?.[OWNER] ?? workbench.runConfigurationForSession(session);
        record.springBoot = record.springCandidate && activeConfigurations().some(config =>
          config.id === record.configurationId && config.springBoot);
        if (record.springBoot && validPid(record.pid)) void linkRuntime();
      }
      refresh();
    }),
    vscode.debug.onDidTerminateDebugSession(session => {
      const record = records.get(session.id);
      if (record?.session === session) finish(record);
    }),
    vscode.workspace.onDidChangeWorkspaceFolders(() => {
      records.clear(); runtimeEpoch++; runtimeLink = undefined; refresh();
    })];
  if (springRuntime?.onDidChange) subscriptions.push(springRuntime.onDidChange(snapshot => {
    void linkRuntime(snapshot);
  }));
  if (backgroundTasks?.onDidChange) subscriptions.push(backgroundTasks.onDidChange(refresh));
  if (workbench.onDidChange) subscriptions.push(workbench.onDidChange(refresh));
  if (runs) subscriptions.push(runs.store.onDidChange(refresh));
  const settingChanged = vscode.workspace.onDidChangeConfiguration?.(event => {
    if (event.affectsConfiguration?.('rocketbrain.editor.consoleSoftWraps')) refresh();
  });
  if (settingChanged) subscriptions.push(settingChanged);
  return { refresh, dispose() {
    if (disposed) return;
    disposed = true;
    clearTimeout(refreshTimer);
    for (const item of [...viewSubscriptions, ...subscriptions]) item.dispose();
    viewSubscriptions.clear();
    records.clear();
  } };
}

module.exports = { registerJavaRunTools, servicesViewId };
