'use strict';

// The tests of a Project view row. IntelliJ IDEA offers Run 'CalcTest' on a test class file, Run 'Tests in 'demo''
// on a package and Run 'All Tests' on a source root or a module, each also under Ctrl+Shift+F10, and no run rows on
// a row without tests (docs/desktop-03040-project-tests.md). The workbench names those rows from the table this
// module sends after each discovery; the commands run the discovered test classes under the row.
const path = require('node:path');
const {fileURLToPath} = require('node:url');

const PROJECT_TESTS = 'rocketbrain.desktop.projectTests';
const PROJECT_FOCUS = 'rocketbrain.desktop.projectFocus';
const RUN = 'rocketbrain.java.runProjectTests';
const DEBUG = 'rocketbrain.java.debugProjectTests';
const COVERAGE = 'rocketbrain.java.coverageProjectTests';
const MAX_ROWS = 20000;

const filePath = uri => { try { return typeof uri === 'string' && uri.startsWith('file:') ? fileURLToPath(uri) : null; } catch { return null; } };
const within = (root, file) => { const relative = path.relative(root, file); return relative === '' || !!relative && !relative.startsWith('..') && !path.isAbsolute(relative); };
const same = (a, b) => process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;

// The top-level test classes, each with its file, the source root its package starts from, and its project.
function testClasses(snapshot) {
  const projects = new Map((snapshot?.projects || []).map(project => [project.id, project]));
  const result = [];
  for (const test of snapshot?.tests || []) {
    if (test.kind === 'test' || test.methodName || typeof test.className !== 'string' || test.className.includes('$')) continue;
    const file = filePath(test.uri), project = projects.get(test.projectId);
    if (!file || !project || !test.nativeId) continue;
    const packages = test.className.split('.').slice(0, -1);
    let root = path.dirname(file);
    for (const part of [...packages].reverse()) {
      if (!same(path.basename(root), part)) { root = null; break; }
      root = path.dirname(root);
    }
    if (!root) continue;
    result.push({ file, root, packages, project, nativeId: test.nativeId, name: path.basename(file, path.extname(file)) });
  }
  return result;
}

// What a row runs: its own name for the row menu, the classes, and the name of the run.
function rowTests(classes, target) {
  const chosen = classes.filter(item => within(target, item.file));
  if (!chosen.length) return null;
  const [first] = chosen;
  if (chosen.every(item => same(item.file, target))) return { row: first.name, run: first.name, classes: chosen };
  const projects = new Set(chosen.map(item => item.project.id));
  const inside = chosen.filter(item => within(item.root, target) && !same(item.root, target));
  if (inside.length === chosen.length && projects.size === 1) {
    const depth = path.relative(first.root, target).split(path.sep).length;
    const name = first.packages.slice(0, depth).join('.');
    return { row: `Tests in '${name}'`, run: `${name} in ${first.project.label}`, classes: chosen };
  }
  return { row: 'All Tests', run: projects.size === 1 ? `All in ${first.project.label}` : 'All Tests', classes: chosen };
}

// Every folder and file that holds tests, from the test classes up to the project folders.
function projectTestRows(snapshot, toUri) {
  const classes = testClasses(snapshot), seen = new Set(), rows = [];
  const add = target => {
    const key = process.platform === 'win32' ? target.toLowerCase() : target;
    if (seen.has(key) || rows.length >= MAX_ROWS) return;
    seen.add(key);
    const found = rowTests(classes, target);
    if (found) rows.push([toUri(target), found.row]);
  };
  for (const item of classes) {
    add(item.file);
    const top = path.parse(item.project.workspace || item.root).root;
    for (let folder = path.dirname(item.file); ; folder = path.dirname(folder)) {
      add(folder);
      if (!item.project.workspace || same(folder, item.project.workspace) || same(folder, top) || !within(item.project.workspace, folder)) break;
    }
  }
  return rows;
}

function registerProjectTests(vscode, { testing }) {
  let disposed = false, sent = '';
  const toUri = target => vscode.Uri.file(target).toString();
  const publish = snapshot => {
    if (disposed) return;
    const rows = vscode.workspace.isTrusted ? projectTestRows(snapshot, toUri) : [];
    const text = JSON.stringify(rows);
    if (text === sent) return;
    sent = text;
    void Promise.resolve(vscode.commands.executeCommand(PROJECT_TESTS, { rows })).catch(() => {});
  };
  const targetOf = async item => {
    const uri = item?.resourceUri ?? (item?.scheme ? item : typeof item === 'string' ? vscode.Uri.parse(item) : undefined)
      ?? await Promise.resolve(vscode.commands.executeCommand(PROJECT_FOCUS)).then(value => value ? vscode.Uri.parse(value) : undefined, () => undefined);
    if (uri?.scheme !== 'file') throw Error('Select a folder or a test class in the Project view.');
    return uri.fsPath;
  };
  const run = options => async item => {
    if (disposed || !vscode.workspace.isTrusted) return;
    const target = await targetOf(item);
    let snapshot = testing.snapshot();
    if (snapshot.state === 'stale') snapshot = await testing.discover();
    const found = rowTests(testClasses(snapshot), target);
    if (!found) throw Error('No discovered Java tests are under the selected Project item.');
    return testing.run({ ...options, includeIds: found.classes.map(entry => entry.nativeId), name: found.run });
  };
  const commands = [[RUN, {}], [DEBUG, { debug: true }], [COVERAGE, { coverage: true }]].map(([id, options]) =>
    vscode.commands.registerCommand(id, async item => {
      try { return await run(options)(item); }
      catch (error) { if (!disposed) void vscode.window.showErrorMessage('Rocketbrain Java: ' + error.message); }
    }));
  const listening = testing.onDidDiscover?.(publish);
  const trust = vscode.workspace.onDidGrantWorkspaceTrust?.(() => publish(testing.snapshot()));
  publish(testing.snapshot());
  return { rows: () => projectTestRows(testing.snapshot(), toUri), dispose() {
    disposed = true;
    for (const item of [...commands, listening, trust]) item?.dispose();
  } };
}

module.exports = { PROJECT_TESTS, PROJECT_FOCUS, RUN, DEBUG, COVERAGE, testClasses, rowTests, projectTestRows, registerProjectTests };
