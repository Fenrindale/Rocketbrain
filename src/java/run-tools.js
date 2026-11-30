'use strict';

const { randomBytes } = require('node:crypto');
const { runToolsHtml } = require('./run-tools-view');

const runViewId = 'rocketbrain.java.runTool';
const servicesViewId = 'rocketbrain.java.servicesTool';
const javaType = 'rocketbrain-java';
const outputLimit = 64 * 1024;
const historyLimit = 12;

function registerJavaRunTools(vscode, { workbench, getMode, backgroundTasks }) {
  const records = new Map();
  const views = new Map();
  const viewSubscriptions = new Set();
  let disposed = false;
  let refreshTimer;
  let preferred;

  const isJava = () => !disposed && getMode() === 'intellij' && vscode.workspace.isTrusted;
  function activeConfigurations() {
    try { return workbench.listRunConfigurations().map(config => ({
      id: config.id, label: config.name, mainClass: config.mainClass
    })); }
    catch { return []; }
  }

  function state(kind) {
    const services = kind === 'services';
    const configurations = isJava() ? activeConfigurations() : [];
    const sessions = isJava() ? [...records.values()].filter(record => services || record.noDebug).reverse().map(record => ({
      id: record.session.id, label: record.label, state: record.state,
      output: (record.truncated ? '[Earlier output omitted]\n' : '') + record.output,
      canStop: !record.finished && record.state !== 'Stopping',
      canRerun: record.finished && configurations.some(config => config.id === record.configurationId)
    })) : [];
    return { type: 'java-run-tools-state', sessions, preferred,
      configurations: services ? configurations : [], tasks: services && isJava() ? backgroundTasks?.listActive?.('java') ?? [] : [] };
  }

  function publish(kind, view) {
    if (!disposed && views.get(kind) === view) void Promise.resolve(view.webview.postMessage(state(kind))).catch(() => {});
  }

  function refresh() {
    if (disposed || refreshTimer || !views.size) return;
    refreshTimer = setTimeout(() => {
      refreshTimer = undefined;
      for (const [kind, view] of views) publish(kind, view);
    }, 40);
  }

  function recordFor(session) {
    if (disposed || !session?.id || session.type !== javaType || typeof session.configuration?.debugServer === 'number') return;
    const folder = session.workspaceFolder?.uri.toString();
    if (folder && !vscode.workspace.workspaceFolders?.some(item => item.uri.toString() === folder)) return;
    let record = records.get(session.id);
    if (record) return record.session === session ? record : undefined;
    record = { session, label: String(session.name || 'Java application').slice(0, 200),
      noDebug: session.configuration?.noDebug === true, state: 'Starting', output: '', finished: false };
    records.set(session.id, record);
    refresh();
    return record;
  }

  function finish(record, failure = false) {
    if (records.get(record.session.id) !== record) return;
    record.finished = true;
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
        if (record.noDebug && isJava()) {
          preferred = session.id;
          void Promise.resolve(vscode.commands.executeCommand(runViewId + '.focus', { preserveFocus: true })).catch(() => {});
        }
        refresh();
      },
      onDidSendMessage(message) {
        if (records.get(session.id) !== record) return;
        if (message.type === 'response' && ['launch', 'attach'].includes(message.command)) {
          if (!message.success) finish(record, true);
          else if (!record.finished && record.state === 'Starting') record.state = 'Running';
        }
        if (message.type === 'event') {
          if (message.event === 'output' && ['stdout', 'stderr'].includes(message.body?.category) &&
              typeof message.body.output === 'string') {
            record.truncated ||= record.output.length + message.body.output.length > outputLimit;
            record.output = (record.output + message.body.output.slice(-outputLimit)).slice(-outputLimit);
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

  async function handle(kind, view, message) {
    if (!isJava() || views.get(kind) !== view || !message || typeof message.action !== 'string') return;
    if (message.action === 'ready') return publish(kind, view);
    if (kind === 'services' && message.action === 'configure') {
      await vscode.commands.executeCommand('rocketbrain.java.workbench.configureRun');
      return;
    }
    if (kind === 'services' && message.action === 'stop-background') {
      await vscode.commands.executeCommand('rocketbrain.desktop.stopBackgroundProcesses');
      return;
    }
    if (typeof message.id !== 'string') return;
    const record = records.get(message.id);
    if (message.action === 'stop' && record && !record.finished && record.state !== 'Stopping' && (kind === 'services' || record.noDebug)) {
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
    if (kind === 'services' && (message.action === 'run' || debug)) configurationId = message.id;
    if (message.action === 'rerun' && record?.finished && (kind === 'services' || record.noDebug)) {
      configurationId = record.configurationId;
      debug = !record.noDebug;
    }
    if (!activeConfigurations().some(config => config.id === configurationId)) return;
    await vscode.commands.executeCommand(`rocketbrain.java.workbench.${debug ? 'debug' : 'run'}`, { id: configurationId });
  }

  function provider(kind) {
    return { resolveWebviewView(view) {
      views.set(kind, view);
      view.webview.options = { enableScripts: true, localResourceRoots: [] };
      view.webview.html = runToolsHtml(kind, randomBytes(18).toString('base64'));
      const message = view.webview.onDidReceiveMessage(value => {
        void handle(kind, view, value).catch(() => vscode.window.showErrorMessage('The selected Java action could not complete.'));
      });
      const visible = view.onDidChangeVisibility(() => { if (view.visible) publish(kind, view); });
      const disposal = view.onDidDispose(() => {
        teardown.dispose();
        viewSubscriptions.delete(teardown);
      });
      const teardown = { dispose() {
        if (views.get(kind) === view) views.delete(kind);
        message.dispose(); visible.dispose(); disposal.dispose();
      } };
      viewSubscriptions.add(teardown);
    } };
  }

  const subscriptions = [vscode.window.registerWebviewViewProvider(runViewId, provider('run')),
    vscode.window.registerWebviewViewProvider(servicesViewId, provider('services')),
    vscode.debug.registerDebugAdapterTrackerFactory(javaType, { createDebugAdapterTracker: track }),
    vscode.debug.onDidStartDebugSession(session => {
      const record = recordFor(session);
      if (record) record.configurationId = workbench.runConfigurationForSession(session);
      refresh();
    }),
    vscode.debug.onDidTerminateDebugSession(session => {
      const record = records.get(session.id);
      if (record?.session === session) finish(record);
    }),
    vscode.workspace.onDidChangeWorkspaceFolders(() => { records.clear(); preferred = undefined; refresh(); })];
  if (backgroundTasks?.onDidChange) subscriptions.push(backgroundTasks.onDidChange(refresh));
  if (workbench.onDidChange) subscriptions.push(workbench.onDidChange(refresh));
  return { refresh, dispose() {
    if (disposed) return;
    disposed = true;
    clearTimeout(refreshTimer);
    for (const item of [...viewSubscriptions, ...subscriptions]) item.dispose();
    viewSubscriptions.clear();
    records.clear();
  } };
}

module.exports = { registerJavaRunTools, runViewId, servicesViewId };
