'use strict';

const { randomBytes } = require('node:crypto');
const { runName } = require('./test-results-model');

// The test runner of the Run tool window, as IntelliJ IDEA 2026.3 has it (orig-idea/pages-0302): every Java test run gets a Run
// window tab, and the workbench draws its tree, status line and console from what this module tells. The results stay in the
// result store of the test engine; the Run window session only stands for the run, so Stop, the tab and its end work as for a program.

const DIFF_SCHEME = 'rocketbrain-java-test-result-diff';
const CHANGED = 'rocketbrain.desktop.debug.testRunner';
const MAX_OPEN_DIFFS = 16;

function registerTestRunner(vscode, { testing, processes }) {
  const store = testing?.testResults;
  if (!store || !processes) throw Error('The Java test runner needs the test engine and the Run window.');
  const subscriptions = [], diffs = new Map(), followers = new Map(), due = new Set();
  let disposed = false, timer, seen = store.snapshot().selectedSessionId;
  const trusted = () => {
    if (disposed) throw Error('The Java test runner has stopped.');
    if (!vscode.workspace.isTrusted) throw Error('Trust the workspace before running its tests.');
  };
  const failedCount = run => run.nodes.filter(node => node.kind === 'test' && ['failed', 'errored'].includes(node.status)).length;

  // A run gets its tab when it starts; an earlier run from Test History gets one that has already ended.
  function open(id, earlier = false) {
    const run = store.detail(id);
    if (!run || run.debug && !earlier) return;
    const folder = (vscode.workspace.workspaceFolders ?? []).find(item => item.uri.scheme === 'file');
    void processes.run({ name: run.title, folder, ...(run.owner && { owner: run.owner }), window: { icon: 'test', testRun: id, ...(run.coverage && { coverage: true }) },
      task: ({ signal }) => new Promise(resolve => {
        const end = () => { followers.delete(id); const now = store.detail(id); resolve(!now || now.state !== 'completed' || failedCount(now) ? 1 : 0); };
        if (earlier || run.state !== 'running') { end(); return; }
        followers.set(id, end);
        // Stop in the Run window stops the tests.
        signal.addEventListener('abort', () => { if (store.detail(id)?.state === 'running') testing.cancel(); }, { once: true });
      }) }).catch(error => { if (!disposed) void vscode.window.showErrorMessage(`Java tests: ${error.message}`); });
  }
  function tell() {
    timer = undefined;
    for (const id of due) void Promise.resolve(vscode.commands.executeCommand(CHANGED, id)).catch(() => undefined);
    due.clear();
  }
  function changed() {
    if (disposed) return;
    const newest = store.snapshot().selectedSessionId;
    if (newest && newest !== seen) { seen = newest; open(newest); }
    if (newest) due.add(newest);
    for (const [id, end] of followers) if (store.detail(id)?.state !== 'running') { due.add(id); end(); }
    timer ??= setTimeout(tell, 100);
  }

  function state(id) {
    trusted();
    const run = store.detail(id);
    return { run, history: store.snapshot().sessions.filter(item => !item.debug).map(({ id: past, title, startedAt }) => ({ id: past, title, startedAt })) };
  }
  // What a finished run runs again, checked against what discovery knows now: the whole run its first choice of tests, a node
  // its class or method (or the tests under it), Rerun Failed Tests the failed ones and, as the setting says, those not started.
  function targetsOf(run, nodeId, kind, nonStarted) {
    const snapshot = testing.snapshot();
    if (snapshot.state !== 'ready') throw Error('Refresh Java test discovery after source changes before running these tests again.');
    if (kind === 'all') {
      if (run.projects.some(item => !snapshot.projects.some(now => now.id === item.id && now.framework === item.framework))) throw Error('The test project changed. Discover tests again.');
      const ids = store.targets(run.id, 'all') ?? [];
      if (!ids.length) throw Error('There is no test to run here.');
      return ids;
    }
    const below = new Map();
    for (const node of run.nodes) if (node.parentId) below.set(node.parentId, [...below.get(node.parentId) ?? [], node]);
    const tests = id => { const node = run.nodes.find(item => item.id === id); return !node ? [] : node.kind !== 'project' && node.nativeId ? [node] : (below.get(id) ?? []).flatMap(child => tests(child.id)); };
    const chosen = kind === 'failed' ? run.nodes.filter(node => node.kind === 'test' && node.nativeId && (['failed', 'errored'].includes(node.status) || nonStarted && node.status === 'terminated'))
      : tests(nodeId);
    const known = new Map(snapshot.tests.map(item => [item.nativeId, item]));
    for (const node of chosen) {
      const now = node.nativeId && known.get(node.nativeId);
      if (!now || now.projectId !== node.projectId || now.id !== node.testId || (now.className || '') !== (node.className || '') ||
          (now.methodName || '') !== (node.methodName || '')) throw Error('The tests changed since this run. Run them from the editor again.');
    }
    const ids = [...new Set(chosen.map(node => node.nativeId))];
    if (!ids.length) throw Error(kind === 'failed' ? 'This run has no failed tests.' : 'There is no test to run here.');
    return ids;
  }
  function ended(id) {
    const run = store.detail(id);
    if (!run) throw Error('This test run is no longer kept.');
    if (run.state === 'running') throw Error('Wait for the tests to end, or stop them.');
    return run;
  }
  function difference(id, nodeId) {
    const node = store.getNode(id, nodeId);
    if (!node || node.kind !== 'test' || !node.failure || node.failure.expected == null || node.failure.actual == null) {
      throw Error('The selected test has no expected and actual values to compare.');
    }
    const token = randomBytes(16).toString('hex');
    diffs.set(token, { expected: String(node.failure.expected), actual: String(node.failure.actual) });
    while (diffs.size > MAX_OPEN_DIFFS) diffs.delete(diffs.keys().next().value);
    const side = name => vscode.Uri.from({ scheme: DIFF_SCHEME, path: `/${token}/${name}.txt` });
    return vscode.commands.executeCommand('vscode.diff', side('Expected'), side('Actual'), 'Comparison Failure', { preview: true });
  }
  async function jump(id, nodeId, atException) {
    const node = store.getNode(id, nodeId);
    if (!node) throw Error('The selected test result is no longer kept.');
    const inside = item => {
      if (!item?.uri) return false;
      try { const uri = vscode.Uri.parse(item.uri); return uri.scheme === 'file' && !!vscode.workspace.getWorkspaceFolder(uri); } catch { return false; }
    };
    const own = { uri: node.uri, line: node.line }, target = [...atException ? node.failure?.frames ?? [] : [], own].find(inside);
    if (!target) throw Error('The selected test has no source in this project.');
    const uri = vscode.Uri.parse(target.uri), line = Number.isInteger(target.line) && target.line >= 0 ? target.line : 0;
    const document = await vscode.workspace.openTextDocument(uri);
    trusted();
    const at = new vscode.Position(line, 0);
    return vscode.window.showTextDocument(document, { preview: true, selection: new vscode.Range(at, at) });
  }
  // A run marks the discovered tests as possibly out of date; they are read again before tests run from the Run window.
  async function fresh() {
    if (testing.snapshot().state === 'stale' && testing.discover) await testing.discover();
    trusted();
  }
  async function act({ id, action, nodeId, settings = {} } = {}) {
    trusted();
    if (action === 'show') { if (!store.detail(id)) throw Error('This test run is no longer kept.'); open(id, true); return true; }
    if (action === 'jump') return jump(id, nodeId, settings.sourceAtException !== false);
    if (action === 'difference') return difference(id, nodeId);
    ended(id); await fresh();
    const run = ended(id), project = run.projects.length === 1 ? run.projects[0].label : undefined;
    if (action === 'rerun') return testing.run({ includeIds: targetsOf(run, undefined, 'all'), build: false, name: run.title, ...(run.coverage && { coverage: true, measures: run.measures }) });
    if (action === 'rerunFailed') return testing.run({ includeIds: targetsOf(run, undefined, 'failed', settings.nonStarted !== false), build: false, name: run.title, ...(run.coverage && { coverage: true, measures: run.measures }) });
    if (['run', 'debug', 'coverage'].includes(action)) {
      const node = run.nodes.find(item => item.id === nodeId);
      if (!node) throw Error('The selected test result is no longer kept.');
      return testing.run({ includeIds: targetsOf(run, nodeId, 'one'), build: false, name: runName([node], project) ?? run.title,
        ...(action === 'debug' && { debug: true }), ...(action === 'coverage' && { coverage: true }) });
    }
    throw Error('Unknown test runner action.');
  }

  subscriptions.push(store.subscribe(changed),
    vscode.commands.registerCommand('rocketbrain.java.testRunner.state', state),
    vscode.commands.registerCommand('rocketbrain.java.testRunner.act', act));
  if (vscode.workspace.registerTextDocumentContentProvider) subscriptions.push(vscode.workspace.registerTextDocumentContentProvider(DIFF_SCHEME, {
    provideTextDocumentContent(uri) {
      trusted();
      const match = /^\/([0-9a-f]{32})\/(Expected|Actual)\.txt$/u.exec(uri.path);
      if (!match) throw Error('Open a comparison from the test runner.');
      const comparison = diffs.get(match[1]);
      if (!comparison) throw Error('This comparison is no longer kept.');
      return match[2] === 'Expected' ? comparison.expected : comparison.actual;
    }
  }));
  return { state, act, open, dispose() {
    if (disposed) return; disposed = true; clearTimeout(timer); diffs.clear();
    for (const end of [...followers.values()]) end();
    for (const item of subscriptions) item.dispose();
  } };
}

module.exports = { registerTestRunner, DIFF_SCHEME, CHANGED };
