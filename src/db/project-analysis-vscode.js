'use strict';

const fs = require('node:fs/promises');
const fsSync = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { createProjectAnalysisMonitor } = require('./project-analysis-core');
const { statementRanges } = require('./sql-analysis');
const { isSkipped } = require('../disk-events');
const { contained } = require('../project-files');
const { folderLook, keepReads, takingTurns } = require('./kept-reads');

const stateKey = 'rocketbrain.datagripProjectAnalysis.exclusions.v1';
const skippedDirectories = new Set(['.git', '.gradle', '.vscode-test', 'node_modules',
  'build', 'target', 'dist', 'out', 'bin']);
const sourceExtensions = new Set(['.sql', '.ddl']);
const maximumFiles = 5000;
const maximumDirectories = 30000;
const maximumFileBytes = 128 * 1024;
const maximumTotalBytes = 16 * 1024 * 1024;
const isSource = file => sourceExtensions.has(path.extname(file).toLowerCase());

function keyOf(value) {
  let absolute = path.resolve(value);
  if (process.platform === 'win32' && /(?:^|[\\/])[^\\/]*~[0-9]+(?:\.[^\\/]+)?(?:[\\/]|$)/u.test(absolute)) {
    try { absolute = fsSync.realpathSync.native(absolute); }
    catch { /* A deleted file can still need an exclusion lookup. */ }
  }
  return process.platform === 'win32' ? absolute.toLowerCase() : absolute;
}
function within(root, candidate) {
  const relative = path.relative(root, candidate);
  return relative === '' || relative !== '..' && !relative.startsWith('..' + path.sep) &&
    !path.isAbsolute(relative);
}
function readExclusions(raw) {
  const list = key => Array.isArray(raw?.[key]) ? [...new Set(raw[key].filter(value =>
    typeof value === 'string' && path.isAbsolute(value) && !value.includes('\0')).map(keyOf))] : [];
  return { folders: list('folders'), files: list('files') };
}

function registerDataGripProjectAnalysis(context, vscode, { defaultProject,
  getMode = () => 'datagrip' } = {}) {
  const events = new vscode.EventEmitter();
  const subscriptions = [events];
  let exclusions = readExclusions(context.workspaceState.get(stateKey));
  let disposed = false, timer, totalBytes = 0, restartAfterResume = false;
  let refreshNeeded = true;
  let sourceIndex = new Map();
  const disk = keepReads(vscode, hear, [...skippedDirectories]), findFolder = folderLook(), turn = takingTurns();
  subscriptions.push(disk);
  const status = vscode.window.createStatusBarItem('rocketbrain.db.projectAnalysis',
    vscode.StatusBarAlignment.Right, 50);
  status.name = 'DataGrip Project Analysis';
  status.command = 'rocketbrain.desktop.projectAnalysisDialog';
  subscriptions.push(status);

  async function roots() {
    const folders = (vscode.workspace.workspaceFolders || []).filter(folder =>
      folder.uri?.scheme === 'file' && !folder.uri.authority && path.isAbsolute(folder.uri.fsPath))
      .map(folder => folder.uri.fsPath);
    if (!folders.length && defaultProject) {
      const project = await defaultProject.read();
      folders.push(...(project.attachedDirectories || []));
    }
    const real = [];
    for (const folder of folders) {
      try {
        const resolved = await fs.realpath(folder);
        if ((await fs.stat(resolved)).isDirectory() && !real.some(root => keyOf(root) === keyOf(resolved)))
          real.push(resolved);
      } catch { /* A removed attached directory is not an analysis root. */ }
    }
    return real;
  }
  function isExcluded(file, kind = 'file') {
    if (!file || typeof file !== 'string' || !path.isAbsolute(file)) return false;
    const candidate = keyOf(file);
    if (exclusions.folders.some(folder => within(folder, candidate))) return true;
    return kind === 'file' && exclusions.files.includes(candidate);
  }
  function exclusionState(file) {
    if (!file || typeof file !== 'string' || !path.isAbsolute(file)) return null;
    const candidate = keyOf(file);
    if (exclusions.folders.includes(candidate)) return 'folder';
    if (exclusions.files.includes(candidate)) return 'file';
    return null;
  }
  /** The folders to go into and the SQL files of a folder, by their names. */
  async function entriesOf(directory) {
    const children = await fs.readdir(directory, { withFileTypes: true });
    return children.filter(child => child.isDirectory() ? !skippedDirectories.has(child.name) : child.isFile() && isSource(child.name))
      .sort((a, b) => a.name.localeCompare(b.name)).map(child => ({ file: path.join(directory, child.name), isDirectory: child.isDirectory() }));
  }
  async function inventory(current) {
    if (!vscode.workspace.isTrusted) throw Error('Project analysis needs a trusted workspace.');
    const sourceRoots = await roots();
    const items = [], pending = [...sourceRoots].reverse(), visited = new Set();
    let directories = 0, limited = false;
    while (pending.length && current()) {
      const directory = pending.pop();
      if (isExcluded(directory, 'directory') || visited.has(keyOf(directory))) continue;
      visited.add(keyOf(directory));
      if (++directories > maximumDirectories) { limited = true; break; }
      let children;
      await turn();
      try { children = await disk.folder(directory, () => entriesOf(directory)); }
      catch { limited = true; continue; }
      for (const { file, isDirectory } of children) {
        if (isDirectory) {
          if (!isExcluded(file, 'directory')) pending.push(file);
        } else if (!isExcluded(file)) {
          if (items.length < maximumFiles) items.push(file);
          else { limited = true; break; }
        }
      }
      if (limited && items.length >= maximumFiles) break;
    }
    return { items, limited };
  }
  async function describe(file) {
    const text = await fs.readFile(file, 'utf8'), bytes = Buffer.byteLength(text);
    return bytes > maximumFileBytes ? { bytes } : { bytes, statements: statementRanges(text).statements.length,
      digest: crypto.createHash('sha256').update(text).digest('hex') };
  }
  async function analyze(file, current) {
    await turn();
    if (!current()) return { skipped: true };
    const record = await disk.file(file, () => fs.lstat(file), async stat => ({ size: stat.size,
      isRead: stat.isFile() && stat.size <= maximumFileBytes && keyOf(await fs.realpath(file)) === keyOf(file) }));
    if (!record.isRead || totalBytes + record.size > maximumTotalBytes) return { skipped: true };
    // The text is read once for each record, and not at all while the files before it use up the limit.
    record.about ??= describe(file).catch(error => { record.about = undefined; throw error; });
    const { bytes, statements, digest } = await record.about;
    if (!current() || digest === undefined) return { skipped: true };
    totalBytes += bytes;
    return { file, statements, digest };
  }
  function showStatus(snapshot) {
    if (disposed || getMode() !== 'datagrip') { status.hide(); return; }
    if (snapshot.phase === 'ready' || snapshot.phase === 'idle') { status.hide(); return; }
    const labels = { scanning: 'Scanning files', analyzing: 'Analyzing project',
      paused: 'Project analysis paused', limited: 'Project analysis incomplete',
      error: 'Project analysis needs attention' };
    const icon = snapshot.phase === 'paused' ? '$(debug-pause)' : snapshot.active ? '$(sync~spin)' : '$(warning)';
    status.text = `${icon} ${labels[snapshot.phase] || labels.error}` +
      (snapshot.percent === null ? '' : ` ${snapshot.percent}%`);
    status.tooltip = snapshot.phase === 'error' ? 'Open Processes to review project analysis. Trust this project before analysis.' :
      snapshot.phase === 'limited' ? 'Open Processes. Some SQL files could not be analyzed within the source limits.' :
      'Open Processes to inspect DataGrip project analysis.';
    status.show();
  }
  const monitor = createProjectAnalysisMonitor({ inventory, analyze,
    onChange: showStatus,
    onComplete(results) { sourceIndex = new Map(results.map(row => [keyOf(row.file),
      { digest: row.digest, statements: row.statements }])); } });
  function start() {
    if (disposed || getMode() !== 'datagrip') return Promise.resolve(monitor.snapshot());
    refreshNeeded = false;
    sourceIndex.clear();
    totalBytes = 0;
    return monitor.start();
  }
  function schedule() {
    if (disposed) return;
    if (getMode() !== 'datagrip') { refreshNeeded = true; return; }
    if (monitor.snapshot().phase === 'paused') { restartAfterResume = true; return; }
    clearTimeout(timer);
    timer = setTimeout(() => { timer = undefined; void start(); }, 450);
  }
  function hear(file, what, isFolder) {
    const folders = (vscode.workspace.workspaceFolders || []).map(folder => folder.uri.fsPath).filter(folder => contained(folder, file));
    if (disposed || folders.length && isSkipped(folders, file, [...skippedDirectories])) return;
    if (isFolder || isSource(file)) schedule();
    // A folder that came with its files is told alone. A run that is due anyway will find them.
    else if (what === 'new') findFolder(file, () => !disposed && !timer && !refreshNeeded && !restartAfterResume, schedule);
  }
  function refreshMode() {
    showStatus(monitor.snapshot());
    if (getMode() === 'datagrip' && (refreshNeeded || monitor.snapshot().phase === 'idle')) schedule();
  }
  async function selectedPath(target, expectedKind) {
    if (disposed || getMode() !== 'datagrip' || !vscode.workspace.isTrusted)
      throw Error('Open a trusted DataGrip project first.');
    const uri = target?.resourceUri || target;
    if (uri?.scheme !== 'file' || uri.authority || !path.isAbsolute(uri.fsPath))
      throw Error('Choose a local item in the Files tool window.');
    const selected = await fs.realpath(uri.fsPath);
    const stat = await fs.stat(selected);
    if (expectedKind === 'directory' ? !stat.isDirectory() : !stat.isFile())
      throw Error(`Choose a ${expectedKind} in the Files tool window.`);
    const sourceRoots = await roots();
    if (!sourceRoots.some(root => within(keyOf(root), keyOf(selected)) &&
        (expectedKind !== 'directory' || keyOf(root) !== keyOf(selected))))
      throw Error('Choose a project item below an open local root.');
    return keyOf(selected);
  }
  async function setExclusion(target, kind, include) {
    const file = await selectedPath(target, kind === 'folders' ? 'directory' : 'file');
    const next = { folders: [...exclusions.folders], files: [...exclusions.files] };
    const selected = new Set(next[kind]);
    if (include) selected.delete(file);
    else selected.add(file);
    next[kind] = [...selected].sort();
    await context.workspaceState.update(stateKey, next);
    exclusions = next;
    events.fire();
    sourceIndex.clear();
    void start();
    return { excluded: !include, kind: kind === 'folders' ? 'folder' : 'file' };
  }
  function register(id, fn) {
    subscriptions.push(vscode.commands.registerCommand(id, async (...args) => {
      try { return await fn(...args); }
      catch (error) { await vscode.window.showErrorMessage('DataGrip Project Analysis: ' + error.message); }
    }));
  }
  register('rocketbrain.db.projectAnalysis.snapshot', () => monitor.snapshot());
  register('rocketbrain.db.projectAnalysis.pause', () => getMode() === 'datagrip' && monitor.pause());
  register('rocketbrain.db.projectAnalysis.resume', () => {
    if (getMode() !== 'datagrip') return false;
    const resumed = monitor.resume();
    if (resumed && restartAfterResume) { restartAfterResume = false; schedule(); }
    return resumed;
  });
  register('rocketbrain.db.projectAnalysis.restart', () => { sourceIndex.clear(); disk.forget(); return start(); });
  register('rocketbrain.db.projectAnalysis.invalidateAndRestart', async () => {
    if (disposed || getMode() !== 'datagrip' || !vscode.workspace.isTrusted)
      throw Error('Open a trusted DataGrip project before restarting analysis.');
    sourceIndex.clear();
    await vscode.commands.executeCommand('workbench.action.reloadWindow');
    return { status: 'scheduled' };
  });
  register('rocketbrain.db.projectAnalysis.excludeFolder', target => setExclusion(target, 'folders', false));
  register('rocketbrain.db.projectAnalysis.includeFolder', target => setExclusion(target, 'folders', true));
  register('rocketbrain.db.projectAnalysis.excludeFile', target => setExclusion(target, 'files', false));
  register('rocketbrain.db.projectAnalysis.includeFile', target => setExclusion(target, 'files', true));
  const workspace = vscode.workspace;
  if (workspace.onDidChangeWorkspaceFolders) subscriptions.push(workspace.onDidChangeWorkspaceFolders(schedule));
  if (workspace.onDidSaveTextDocument) subscriptions.push(workspace.onDidSaveTextDocument(({ uri }) => {
    if (uri?.fsPath && isSource(uri.fsPath)) schedule();
  }));
  if (defaultProject?.onDidChange) subscriptions.push(defaultProject.onDidChange(schedule));
  refreshMode();
  return { snapshot: monitor.snapshot, isExcluded, exclusionState,
    onDidChangeExclusions: events.event, refreshMode,
    sourceIndex: () => new Map(sourceIndex), dispose() {
      disposed = true; clearTimeout(timer); monitor.dispose();
      for (const subscription of subscriptions) subscription.dispose();
    } };
}

module.exports = { registerDataGripProjectAnalysis, readExclusions, within, keyOf };
