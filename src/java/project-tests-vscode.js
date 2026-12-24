'use strict';

// The tests of a Project view row. IntelliJ IDEA offers Run 'CalcTest' on a test class file, Run 'Tests in 'demo''
// on a package and Run 'All Tests' on a source root or a module, each also under Ctrl+Shift+F10, and no run rows on
// a row without tests (docs/desktop-03040-project-tests.md). The workbench names those rows from the table this
// module sends. The table comes from the test sources as soon as the project opens, as in IntelliJ IDEA, and from each
// discovery; the commands run the discovered test classes under the row.
const path = require('node:path');
const {fileURLToPath} = require('node:url');
const {annotatedTests, fileClass} = require('./context-launch-vscode');
const {testRootFiles, projectTestRoots} = require('./testing-projects');

const PROJECT_TESTS = 'rocketbrain.desktop.projectTests';
const PROJECT_FOCUS = 'rocketbrain.desktop.projectFocus';
const RUN = 'rocketbrain.java.runProjectTests';
const DEBUG = 'rocketbrain.java.debugProjectTests';
const COVERAGE = 'rocketbrain.java.coverageProjectTests';
// More Run/Debug > Modify Run Configuration… of a test class (docs/desktop-04090-modify-test-configuration.md).
const MODIFY = 'rocketbrain.java.modifyProjectTests';
const DIALOG = 'rocketbrain.desktop.runConfigurationsDialog';
const MAX_ROWS = 20000;
// The sources discovery reads (src/java/testing-vscode.js), and the test roots a module file names
// (docs/desktop-04220-tests-outside-src-test.md).
const TEST_SOURCES = '**/src/test/**/*.java';
const JAVA_SOURCES = '**/*.java';
const NOT_SOURCES = '**/{node_modules,target,build,out,bin,.git,.gradle}/**';
const MAX_SOURCES = 5000;

const filePath = uri => { try { return typeof uri === 'string' && uri.startsWith('file:') ? fileURLToPath(uri) : null; } catch { return null; } };
const within = (root, file) => { const relative = path.relative(root, file); return relative === '' || !!relative && !relative.startsWith('..') && !path.isAbsolute(relative); };
const same = (a, b) => process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;

// The folder the packages of a file start from; null when the folders are not those packages.
function sourceRoot(file, packages) {
  let root = path.dirname(file);
  for (const part of [...packages].reverse()) {
    if (!same(path.basename(root), part)) return null;
    root = path.dirname(root);
  }
  return root;
}

// The test class a source file holds, read from its text.
function sourceTestClass(file, source, project) {
  if (!annotatedTests(source)) return null;
  const { name, mainClass } = fileClass(source, file), packages = mainClass.split('.').slice(0, -1);
  const root = sourceRoot(file, packages);
  return root && { file, root, packages, project, name };
}

// The top-level test classes, each with its file, the source root its package starts from, and its project.
function testClasses(snapshot) {
  const projects = new Map((snapshot?.projects || []).map(project => [project.id, project]));
  const result = [];
  for (const test of snapshot?.tests || []) {
    if (test.kind === 'test' || test.methodName || typeof test.className !== 'string' || test.className.includes('$')) continue;
    const file = filePath(test.uri), project = projects.get(test.projectId);
    if (!file || !project || !test.nativeId) continue;
    const packages = test.className.split('.').slice(0, -1);
    const root = sourceRoot(file, packages);
    if (!root) continue;
    result.push({ file, root, packages, project, nativeId: test.nativeId, className: test.className, name: path.basename(file, path.extname(file)) });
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
  if (chosen.every(item => same(item.root, first.root) && within(item.root, target) && !same(item.root, target))) {
    const depth = path.relative(first.root, target).split(path.sep).length;
    const name = first.packages.slice(0, depth).join('.');
    return { row: `Tests in '${name}'`, run: `${name} in ${first.project.label}`, classes: chosen };
  }
  return { row: 'All Tests', run: projects.size === 1 ? `All in ${first.project.label}` : 'All Tests', classes: chosen };
}

// Every folder and file that holds tests, from the test classes up to the project folders.
function projectTestRows(snapshot, toUri, sources = []) {
  const found = testClasses(snapshot), seen = new Set(), rows = [];
  const classes = [...found, ...sources.filter(item => !found.some(entry => same(entry.file, item.file)))];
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

function registerProjectTests(vscode, { testing, configurations = () => [], projects = () => [], onDidChangeProjects }) {
  let disposed = false, sent = '', timer, roots = [];
  const sources = new Map(), changed = new Set();
  const toUri = target => vscode.Uri.file(target).toString();
  const publish = snapshot => {
    if (disposed) return;
    const rows = vscode.workspace.isTrusted ? projectTestRows(snapshot, toUri, [...sources.values()]) : [];
    const text = JSON.stringify(rows);
    if (text === sent) return;
    sent = text;
    void Promise.resolve(vscode.commands.executeCommand(PROJECT_TESTS, { rows })).catch(() => {});
  };
  const read = async uri => {
    const file = uri.fsPath, folder = vscode.workspace.getWorkspaceFolder(uri);
    let found = null;
    try { if (folder) found = sourceTestClass(file, Buffer.from(await vscode.workspace.fs.readFile(uri)).toString('utf8'),
      { id: folder.uri.toString(), label: folder.name, workspace: folder.uri.fsPath }); } catch { /* The file went away, or is not text. */ }
    if (found) sources.set(file, found); else sources.delete(file);
  };
  const readAll = async uris => {
    for (let at = 0; at < uris.length && !disposed; at += 32) await Promise.all(uris.slice(at, at + 32).map(read));
    publish(testing.snapshot());
  };
  const openRoots = () => (vscode.workspace.workspaceFolders || []).filter(folder => folder.uri?.scheme === 'file').map(folder => folder.uri.fsPath);
  const testRoots = () => { try { return projectTestRoots(projects(), openRoots()).map(item => item.root); } catch { return []; } };
  const testSource = file => /[\\/]src[\\/]test[\\/]/iu.test(file) || roots.some(root => within(root, file));
  const scan = async () => {
    if (disposed || !vscode.workspace.isTrusted || !vscode.workspace.findFiles) return;
    roots = testRoots();
    const found = await vscode.workspace.findFiles(TEST_SOURCES, NOT_SOURCES, MAX_SOURCES), known = new Set(found.map(uri => uri.fsPath));
    const more = testRootFiles(roots, MAX_SOURCES).filter(file => !known.has(file)).map(file => vscode.Uri.file(file));
    for (const file of [...sources.keys()]) if (!testSource(file)) sources.delete(file);
    await readAll([...found, ...more].slice(0, MAX_SOURCES));
  };
  const again = uri => {
    if (!testSource(uri.fsPath)) return;
    changed.add(uri.toString()); clearTimeout(timer);
    timer = setTimeout(() => { const uris = [...changed].map(text => vscode.Uri.parse(text)); changed.clear(); if (vscode.workspace.isTrusted) void readAll(uris); }, 300);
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
    // The tests are read from what is saved.
    await vscode.workspace.saveAll?.(false); if (disposed || !vscode.workspace.isTrusted) return;
    let snapshot = testing.snapshot();
    if (snapshot.state === 'stale') snapshot = await testing.discover();
    const found = rowTests(testClasses(snapshot), target);
    if (!found) throw Error('No discovered Java tests are under the selected Project item.');
    return testing.run({ ...options, includeIds: found.classes.map(entry => entry.nativeId), name: found.run });
  };
  // IntelliJ IDEA 2026.3 opened "Create Run Configuration: 'CalcTest'" for a test class without a configuration and made nothing on
  // Cancel; one that has a configuration opens it as the main classes do.
  const modify = async item => {
    if (disposed || !vscode.workspace.isTrusted) return;
    const target = await targetOf(item);
    // A class read from its source before the first discovery is known by its package and name. Discovery runs only for a class
    // neither knows: the installed 0.409.0 failed in a folder with no build file, where discovery cannot run, before showing the window.
    const find = snapshot => [...testClasses(snapshot), ...[...sources.values()].map(item => ({ ...item, className: [...item.packages, item.name].join('.') }))]
      .find(item => same(item.file, target));
    const snapshot = testing.snapshot();
    const own = find(snapshot) ?? (snapshot.state === 'stale' ? find(await testing.discover()) : undefined);
    if (!own) throw Error('Select a test class in the Project view.');
    const type = own.project.framework === 'testng' ? 'testng' : 'junit';
    // The module is the Java project that holds the file, as for a main class (src/java/context-launch-vscode.js).
    const home = (projects() || []).filter(item => { try { return within(fileURLToPath(item.uri), target); } catch { return false; } })
      .sort((a, b) => b.uri.length - a.uri.length)[0];
    const saved = (configurations() || []).find(row => row?.type === type && row.values?.testKind === 'class' && row.values.className === own.className);
    if (saved) return vscode.commands.executeCommand(DIALOG, { selectedId: saved.id, modify: true });
    const values = { projectUri: home?.uri ?? toUri(own.project.workspace || own.root), ...(home?.name && { module: home.name }), testKind: 'class', className: own.className };
    return vscode.commands.executeCommand(DIALOG, { create: { type, name: own.name, values } });
  };
  const commands = [[RUN, {}], [DEBUG, { debug: true }], [COVERAGE, { coverage: true }]].map(([id, options]) =>
    vscode.commands.registerCommand(id, async item => {
      try { return await run(options)(item); }
      catch (error) { if (!disposed) void vscode.window.showErrorMessage('Rocketbrain Java: ' + error.message); }
    }));
  commands.push(vscode.commands.registerCommand(MODIFY, async item => {
    try { return await modify(item); }
    catch (error) { if (!disposed) void vscode.window.showErrorMessage('Rocketbrain Java: ' + error.message); }
  }));
  const listening = testing.onDidDiscover?.(publish);
  const trust = vscode.workspace.onDidGrantWorkspaceTrust?.(() => { publish(testing.snapshot()); void scan().catch(() => {}); });
  const watcher = vscode.workspace.createFileSystemWatcher?.(JAVA_SOURCES);
  // A module file that marks or unmarks a test root changes the Java projects; the rows follow.
  const reimported = onDidChangeProjects?.(() => { if (!disposed && JSON.stringify(testRoots()) !== JSON.stringify(roots)) void scan().catch(() => {}); });
  const watching = watcher ? [watcher, watcher.onDidCreate(again), watcher.onDidChange(again), watcher.onDidDelete(again)] : [];
  publish(testing.snapshot());
  const ready = scan().catch(() => {});
  return { ready, rows: () => projectTestRows(testing.snapshot(), toUri, [...sources.values()]), dispose() {
    disposed = true; clearTimeout(timer);
    for (const item of [...commands, listening, trust, reimported, ...watching]) item?.dispose();
  } };
}

module.exports = { PROJECT_TESTS, PROJECT_FOCUS, RUN, DEBUG, COVERAGE, MODIFY, sourceTestClass, testClasses, rowTests, projectTestRows, registerProjectTests };
