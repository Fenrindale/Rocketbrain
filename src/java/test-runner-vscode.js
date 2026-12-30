'use strict';

const { randomBytes } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { runName } = require('./test-results-model');
const { writeTestRun, readTestRun, testsOf, fileTitle } = require('./test-result-file');
const { createTestHistoryFiles } = require('./test-history-files');
const { sourceTestMarks } = require('./test-marks');
const { written } = require('./source-scope');
const { isOutput } = require('./usage-target');
const { createAutoTests } = require('./auto-tests');

// The test runner of the Run tool window, as IntelliJ IDEA 2026.3 has it (orig-idea/pages-0302): every Java test run gets a Run
// window tab, and the workbench draws its tree, status line and console from what this module tells. The results stay in the
// result store of the test engine; the Run window session only stands for the run, so Stop, the tab and its end work as for a program.
// A run that is debugged has its tab in the Debug window, which belongs to the session of the debugger (testing-debug.js).

const DIFF_SCHEME = 'rocketbrain-java-test-result-diff';
const CHANGED = 'rocketbrain.desktop.debug.testRunner';
const HISTORY = 'rocketbrain.desktop.debug.testHistory';
const EXPORT = 'rocketbrain.desktop.debug.exportTests';
const RECENT = 'rocketbrain.desktop.debug.recentTests';
const MAX_OPEN_DIFFS = 16;
const MAX_RECENT_FAILED = 20;

// `configurations` has the run configurations of the project: their store, and the runner that starts one. `memory` keeps what holds for all projects.
function registerTestRunner(vscode, { testing, processes, configurations, folder: kept, report, memory }) {
  const store = testing?.testResults;
  if (!store || !processes) throw Error('The Java test runner needs the test engine and the Run window.');
  const subscriptions = [], diffs = new Map(), followers = new Map(), due = new Set(), fromFile = new Map(), files = kept ? createTestHistoryFiles(kept, { report }) : undefined;
  let disposed = false, timer, seen = store.snapshot().selectedSessionId;
  const trusted = () => {
    if (disposed) throw Error('The Java test runner has stopped.');
    if (!vscode.workspace.isTrusted) throw Error('Trust the workspace before running its tests.');
  };
  const hasFailed = node => node.kind === 'test' && ['failed', 'errored'].includes(node.status), failedCount = run => run.nodes.filter(hasFailed).length;

  const auto = createAutoTests(vscode, { store, memory, start: startAgain, isBusy: () => testing.snapshot().state === 'running', fail: error => void vscode.window.showErrorMessage(`Java tests: ${error.message}`) });
  // Rerun Automatically: the configuration as it is now, or the tests that the run had chosen. Code with errors is not tested, and no window opens for them.
  async function startAgain({ id, owner, debug, coverage }) {
    if (owner && configurations?.store?.get(owner)) { const started = await configurations.runner.run(owner, { debug, coverage: Boolean(coverage), asked: true, quiet: true }); await started?.finished; return; }
    if (configurations?.runner.compile && !await configurations.runner.compile({ quiet: true })) return;
    await act({ id, action: 'rerun', settings: { debug }, isCompiled: Boolean(configurations?.runner.compile) });
  }

  // A run gets its tab when it starts; an earlier run from Test History gets one that has already ended. One that began by itself leaves a hidden window hidden.
  function open(id, earlier = false, quiet = false) {
    const run = store.detail(id);
    if (!run) return;
    if (run.debug && !earlier) { if (run.state === 'running') followers.set(id, () => followers.delete(id)); return; }
    const folder = (vscode.workspace.workspaceFolders ?? []).find(item => item.uri.scheme === 'file');
    const code = () => { const now = store.detail(id); return !now || now.state !== 'completed' || failedCount(now) ? 1 : 0; };
    // From now on, not from when the tab is there: short tests can be over before that.
    let isOver = earlier || run.state !== 'running', ended;
    if (!isOver) followers.set(id, () => { isOver = true; followers.delete(id); ended?.(code()); });
    void processes.run({ name: run.title, folder, ...(run.owner && !run.restored && { owner: run.owner }), window: { icon: 'test', testRun: id, ...(run.coverage && { coverage: true }), ...(quiet && { activate: false }) },
      task: ({ signal }) => new Promise(resolve => {
        if (isOver) { resolve(code()); return; }
        ended = resolve;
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
    if (newest && newest !== seen) { seen = newest; open(newest, false, auto.began(store.detail(newest))); }
    if (newest) due.add(newest);
    for (const [id, end] of followers) if (store.detail(id)?.state !== 'running') { due.add(id); end(); keep(id); }
    timer ??= setTimeout(tell, 100);
  }

  // The earlier runs, the newest first: those with a file, or without a folder for files those of this window. A run whose window is
  // still there goes by its own id, any other by the name of its file.
  const earlier = () => files ? files.list().map(({ name, title, startedAt, run }) => ({ id: run && store.detail(run) ? run : name, title, startedAt }))
    : store.snapshot().sessions.filter(item => item.state !== 'running').map(({ id, title, startedAt }) => ({ id, title, startedAt }));
  const tellHistory = () => { if (!disposed) void Promise.resolve(vscode.commands.executeCommand(HISTORY, earlier())).catch(() => undefined); };
  // A run that has ended is kept, with at least one test in it.
  function keep(id) {
    const run = store.detail(id); if (!run?.nodes.some(node => node.kind === 'test')) return;
    if (files) void files.save(run).then(tellHistory, () => undefined); else tellHistory();
  }
  function state(id) {
    trusted();
    return { run: store.detail(id), history: earlier() };
  }
  // The id of a run in the store; one that is only in its file is read from there.
  async function stored(id) {
    if (store.detail(id)) return id;
    const known = fromFile.get(id); if (known && store.detail(known)) return known;
    if (!files) throw Error('This test run is no longer kept.');
    const own = store.restore(await files.read(id)); trusted(); fromFile.set(id, own); return own;
  }
  async function show(id) { open(await stored(id), true); return true; }
  // What was tested last: the tests that failed when they ran last, then the runs by their names, those with a failure first and
  // the newest before the older ones. `node` is the test, or the place that a run stands for.
  // Rerun Failed Tests keeps the name of its run: a row tells how the last of them ended, and starts the one with the most tests.
  async function lastTested() {
    const failed = [], runs = [], tested = new Set(), outer = name => name.split('$')[0];
    for (const { id, title } of earlier()) {
      const run = store.detail(id) ?? await files?.read(id).catch(() => undefined); if (!run) continue;
      // Of the cases of one test the first that failed counts.
      const here = new Map();
      for (const node of run.nodes) if (node.className && node.methodName && (hasFailed(node) || node.kind === 'test' && node.status === 'passed')) { const key = `${node.className}#${node.methodName}`; if (!here.get(key)) here.set(key, hasFailed(node) ? node : undefined); }
      for (const [key, node] of here) { if (!tested.has(key) && node) failed.push({ title: runName([node]), state: 'failed', id, node: node.id, className: node.className, alone: true }); tested.add(key); }
      const methods = new Set(run.nodes.filter(node => node.className && node.methodName).map(node => `${node.className}#${node.methodName}`)).size, places = run.nodes.filter(node => node.className), classes = new Set(places.map(node => outer(node.className)));
      // Two classes of one name in two packages are no runs of the same.
      const same = runs.find(row => row.title === title && (!classes.size || !row.classes.size || [...classes].some(name => row.classes.has(name)))); if (same) for (const name of classes) same.classes.add(name);
      if (same && same.methods >= methods) continue;
      const { className, methodName = '' } = run.chosen ?? {}, own = places.filter(node => node.className === className), isCut = run.state === 'cancelled' || run.nodes.some(node => node.kind === 'test' && node.status === 'terminated');
      const row = same ?? { title, classes, state: failedCount(run) ? 'failed' : isCut || !here.size ? 'stopped' : 'passed' }; if (!same) runs.push(row);
      const place = own.find(node => (node.methodName || '') === methodName) ?? own[0] ?? places[0]; Object.assign(row, { id, methods, node: place?.id, className: place?.className });
    }
    const first = failed.slice(0, MAX_RECENT_FAILED), rest = runs.filter(run => !first.some(test => test.title === run.title && run.classes.has(outer(test.className)))), rows = [...first, ...rest.filter(run => run.state === 'failed'), ...rest.filter(run => run.state !== 'failed')];
    // The package tells apart what has one name.
    const packageOf = row => row.className?.split('.').slice(0, -1).join('.'), isTwice = row => rows.some(other => other !== row && other.title === row.title);
    return rows.map(row => ({ ...row, ...isTwice(row) && packageOf(row) && { title: `${row.title} (${packageOf(row)})` } }));
  }
  // Run Recent Tests: the window shows the list and tells what was pressed.
  async function recent() {
    trusted();
    const rows = await lastTested(), answer = await vscode.commands.executeCommand(RECENT, rows.map(({ title, state: result }) => ({ title, state: result }))), row = rows[answer?.at];
    if (!row || disposed) return undefined; trusted();
    const id = await stored(row.id), debug = answer.how === 'debug', { owner, coverage } = store.detail(id);
    if (answer.how === 'jump') return jump(id, row.node, !!row.alone);
    if (row.alone) return act({ id, action: debug ? 'debug' : 'run', nodeId: row.node });
    // A run that a configuration started is the run of that configuration, as with Rerun.
    if (owner && configurations?.store?.get(owner)) return configurations.runner.run(owner, { debug, ...(coverage && !debug && { coverage: true }) });
    return act({ id, action: 'rerun', settings: { debug } });
  }
  // Import Tests from File…: a file written by Export Test Results, here or in IntelliJ IDEA.
  async function importing(file) {
    trusted();
    const first = (vscode.workspace.workspaceFolders ?? []).find(item => item.uri.scheme === 'file')?.uri.fsPath ?? os.homedir();
    const chosen = typeof file === 'string' ? file : (await vscode.window.showOpenDialog({ title: 'Import Tests from File', canSelectMany: false, defaultUri: vscode.Uri.file(first), filters: { XML: ['xml'] } }))?.[0]?.fsPath;
    if (!chosen) return undefined; trusted();
    const { mtimeMs } = await fs.promises.stat(chosen), id = store.restore({ ...readTestRun(await fs.promises.readFile(chosen, 'utf8'), { when: mtimeMs }), owner: undefined });
    open(id, true); return id;
  }
  async function exporting(id) {
    const run = ended(id), folder = written((vscode.workspace.workspaceFolders ?? []).find(item => item.uri.scheme === 'file')?.uri.fsPath ?? os.homedir());
    for (let asked = { name: `Test Results - ${fileTitle(run.title)}`, folder }; ;) {
      const answer = await vscode.commands.executeCommand(EXPORT, asked); if (!answer || disposed) return undefined;
      const { format, template, file, open: look } = answer, target = path.join(answer.folder, file); asked = { ...asked, ...answer };
      if (fs.existsSync(target) && await vscode.window.showWarningMessage(`${file} exists already.`, { modal: true, detail: 'Writing it anew replaces what it holds.' }, 'Replace') !== 'Replace') continue;
      try {
        await fs.promises.mkdir(answer.folder, { recursive: true });
        if (format === 'custom') {
          const { transformMarkup, javaHome } = require('../markup/check'), work = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'rb-tests-'));
          try { const source = path.join(work, 'tests.xml'); await fs.promises.writeFile(source, writeTestRun(run)); await transformMarkup(source, template, target, { home: javaHome(vscode) }); } finally { await fs.promises.rm(work, { recursive: true, force: true }).catch(() => undefined); }
        } else await fs.promises.writeFile(target, format === 'xml' ? writeTestRun(run) : require('./test-result-page').testRunPage(run));
      } catch (error) { await vscode.window.showErrorMessage(`The test results were not written. ${error.message}`, { modal: true }); continue; }
      const uri = vscode.Uri.file(target); if (look && format === 'xml') await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(uri)); else if (look) await vscode.commands.executeCommand('rocketbrain.editor.openInApplication', uri);
      return target;
    }
  }

  // A run from a file knows its tests by class and method only: it takes what discovery knows about them now.
  function found(run) {
    if (!run.restored) return run;
    const { tests } = testing.snapshot(), byName = new Map(); for (const item of tests) if (item.className && !byName.has(`${item.className}#${item.methodName || ''}`)) byName.set(`${item.className}#${item.methodName || ''}`, item);
    return { ...run, projects: [], nodes: run.nodes.map(node => { const item = node.className && node.kind !== 'project' ? byName.get(`${node.className}#${node.methodName}`) : undefined; return item ? { ...node, projectId: item.projectId, testId: item.id, nativeId: item.nativeId } : node; }) };
  }
  // The place of a test in the files of the project, by its class and method; with a stack the line that failed.
  async function placeOf(node, stack = '') {
    if (!node.className) return undefined; const outer = node.className.split('$')[0];
    const inside = outer.split('.').slice(0, -1).join('.'), found = await vscode.workspace.findFiles(`**/${outer.replace(/\./gu, '/')}.java`, '**/{node_modules,.git,.gradle}/**', 20), uri = found.find(item => !isOutput(vscode.workspace.asRelativePath(item, false), inside)); if (!uri) return undefined;
    const name = outer.split('.').at(-1), inStack = stack.split('\n').find(row => row.includes(`at ${node.className}.`) && row.includes(`(${name}.java:`)), line = inStack && Number(/:(\d+)\)/u.exec(inStack)?.[1]);
    if (line) return { uri: uri.toString(), line: line - 1 };
    const text = (await vscode.workspace.openTextDocument(uri)).getText(), marks = sourceTestMarks(text) ?? [], binary = node.className.split('.').at(-1), mark = marks.find(item => node.methodName ? item.kind === 'method' && item.name === node.methodName && item.binary === binary : item.kind === 'class' && item.binary === binary);
    return { uri: uri.toString(), line: mark ? text.slice(0, mark.at).split('\n').length - 1 : 0 };
  }
  // What a finished run runs again, checked against what discovery knows now: the whole run its first choice of tests, a node
  // its class or method (or the tests under it), Rerun Failed Tests the failed ones and, as the setting says, those not started.
  function targetsOf(run, nodeId, kind, nonStarted) {
    const snapshot = testing.snapshot();
    if (snapshot.state === 'running') throw Error('Wait for the tests to end, or stop them.');
    if (snapshot.state !== 'ready') throw Error('Refresh Java test discovery after source changes before running these tests again.');
    if (kind === 'all' && run.restored) {
      const ids = testsOf(run.chosen ?? { kind: 'pattern', classes: run.nodes.filter(node => node.kind === 'test') }, snapshot.tests).map(item => item.nativeId);
      if (!ids.length) throw Error('The tests of this run are not in the project.');
      return ids;
    }
    if (kind === 'all') {
      if (run.projects.some(item => !snapshot.projects.some(now => now.id === item.id && now.framework === item.framework))) throw Error('The test project changed. Discover tests again.');
      const ids = store.targets(run.id, 'all') ?? [];
      if (!ids.length) throw Error('There is no test to run here.');
      return ids;
    }
    const below = new Map();
    for (const node of run.nodes) if (node.parentId) below.set(node.parentId, [...below.get(node.parentId) ?? [], node]);
    const tests = id => { const node = run.nodes.find(item => item.id === id); return !node ? [] : node.kind !== 'project' && node.nativeId ? [node] : (below.get(id) ?? []).flatMap(child => tests(child.id)); };
    if (run.restored && kind === 'one' && run.nodes.find(item => item.id === nodeId)?.kind === 'project') return targetsOf(run, undefined, 'all');
    // A test with parameters or repetitions has no case yet when a stop comes before it.
    const isBare = node => run.state === 'cancelled' && node.kind === 'suite' && node.methodName && !below.has(node.id) && ['pending', 'running'].includes(node.status);
    const chosen = kind === 'failed' ? run.nodes.filter(node => node.nativeId && (hasFailed(node) || nonStarted && (node.kind === 'test' && node.status === 'terminated' || isBare(node))))
      : tests(nodeId);
    const known = new Map(snapshot.tests.map(item => [item.nativeId, item])), byId = new Map(run.nodes.map(node => [node.id, node]));
    const same = (one, other) => (one.className || '') === (other.className || '') && (one.methodName || '') === (other.methodName || '');
    const fits = node => { const now = node.nativeId && known.get(node.nativeId); return now && now.projectId === node.projectId && now.id === node.testId && same(now, node); };
    const ids = [...new Set(chosen.map(node => {
      // One case of a test with parameters or repetitions is known only while it runs. Later the test stands for it, with all its cases.
      let now = node; while (now && !fits(now)) { const above = byId.get(now.parentId); now = above?.methodName && same(above, node) ? above : undefined; }
      if (!now) throw Error('The tests changed since this run. Run them from the editor again.');
      return now.nativeId;
    }))];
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
    const run = store.detail(id), own = run?.restored ? await placeOf(node, atException ? node.failure?.stack : '') : { uri: node.uri, line: node.line }, target = [...atException ? node.failure?.frames ?? [] : [], own].find(inside);
    if (!target) throw Error('The selected test has no source in this project.');
    const uri = vscode.Uri.parse(target.uri), line = Number.isInteger(target.line) && target.line >= 0 ? target.line : 0;
    const document = await vscode.workspace.openTextDocument(uri);
    trusted();
    const at = new vscode.Position(line, 0);
    return vscode.window.showTextDocument(document, { preview: true, selection: new vscode.Range(at, at) });
  }
  // A run marks the discovered tests as possibly out of date; they are read again before tests run from the Run window.
  async function fresh(restored, isCompiled) {
    const { state: now, tests } = testing.snapshot(); if ((now === 'stale' || restored && !tests.length) && testing.discover) await (isCompiled ? testing.discover({ build: false }) : testing.discover());
    trusted();
  }
  async function act({ id, action, nodeId, settings = {}, isCompiled = false } = {}) {
    trusted();
    if (action === 'auto') return auto.set({ ...settings, id });
    if (action === 'closed') return auto.closed(id);
    if (action === 'show') return show(id);
    if (action === 'import') return importing();
    if (action === 'export') return exporting(id);
    if (action === 'jump') return jump(id, nodeId, settings.sourceAtException !== false);
    if (action === 'difference') return difference(id, nodeId);
    // As with a program, Rerun ends what still runs.
    if (action === 'rerun' && store.detail(id)?.state === 'running') { await testing.stopRun(id); trusted(); }
    const { restored, projects } = ended(id); await vscode.workspace.saveAll?.(false); await fresh(restored, isCompiled);
    const run = found(ended(id)), project = projects.length === 1 ? projects[0].label : undefined;
    if (action === 'rerun' || action === 'rerunFailed') {
      // The window that shows the run says whether its tests are debugged again.
      const own = run.owner ? await configurations?.runner.settingsOfTests?.(run.owner) : undefined; trusted();
      return testing.run({ ...own, includeIds: action === 'rerun' ? targetsOf(run, undefined, 'all') : targetsOf(run, undefined, 'failed', settings.nonStarted !== false), build: false, name: run.title,
        ...(settings.debug ? { debug: true } : run.coverage && { coverage: true, measures: run.measures }) });
    }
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
    vscode.commands.registerCommand('rocketbrain.java.testRunner.act', act),
    vscode.commands.registerCommand('rocketbrain.java.testRunner.import', importing),
    vscode.commands.registerCommand('rocketbrain.java.testRunner.recent', recent),
    vscode.commands.registerCommand('rocketbrain.java.testRunner.show', show));
  if (files) void files.ready.then(tellHistory, () => undefined);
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
    if (disposed) return; disposed = true; auto.dispose(); clearTimeout(timer); diffs.clear();
    for (const end of [...followers.values()]) end();
    for (const item of subscriptions) item.dispose();
  } };
}

module.exports = { registerTestRunner, DIFF_SCHEME, CHANGED, HISTORY, EXPORT, RECENT };
