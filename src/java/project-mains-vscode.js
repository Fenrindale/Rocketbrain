'use strict';

// The run rows of a Java file with a main method in the Project view. IntelliJ IDEA 2026.3 showed Run 'Kilo', Debug 'Kilo' and
// More Run/Debug (Run 'Kilo' with Coverage, Modify Run Configuration…) on a class file whose main class had the saved
// configuration Kilo (docs/desktop-04040-project-main-rows.md). The workbench names those rows from the table this module
// sends: the first saved configuration of that main class by name, else one made by running it from its source, else
// <class>.main(). The commands are in src/java/context-launch-vscode.js.
const path = require('node:path');
const { annotatedTests, fileClass, mainCodeLensOffsets } = require('./context-launch-vscode');

const PROJECT_MAINS = 'rocketbrain.desktop.projectMains';
const SOURCES = '**/*.java';
const NOT_SOURCES = '**/{node_modules,target,build,out,bin,.git,.gradle}/**';
const MAX_SOURCES = 5000;
const MAX_SOURCE = 1024 * 1024;

// The main class of a Java source, read from its text: none for a test class, which has the test rows instead.
function sourceMain(file, source) {
  if (typeof source !== 'string' || source.length > MAX_SOURCE || annotatedTests(source) || !mainCodeLensOffsets(source).length) return null;
  return { file, ...fileClass(source, file) };
}

// [uri, name] for every file with a main class.
function projectMainRows(mains, configurations, toUri) {
  const named = new Map(), rows = [...configurations].filter(row => typeof row?.mainClass === 'string' && typeof row.name === 'string' && row.name)
    .sort((a, b) => Number(a.temporary === true) - Number(b.temporary === true) || a.name.localeCompare(b.name));
  for (const row of rows) if (!named.has(row.mainClass)) named.set(row.mainClass, row.name);
  return mains.map(main => [toUri(main.file), named.get(main.mainClass) ?? `${main.name}.main()`]);
}

function registerProjectMains(vscode, { configurations = () => [], onDidChangeConfigurations } = {}) {
  let disposed = false, sent = '', timer;
  const mains = new Map(), changed = new Set();
  const toUri = target => vscode.Uri.file(target).toString();
  const rows = () => projectMainRows([...mains.values()], configurations(), toUri);
  const publish = () => {
    if (disposed) return;
    const found = vscode.workspace.isTrusted ? rows() : [];
    const text = JSON.stringify(found);
    if (text === sent) return;
    sent = text;
    void Promise.resolve(vscode.commands.executeCommand(PROJECT_MAINS, { rows: found })).catch(() => { sent = ''; });
  };
  const read = async uri => {
    const file = uri.fsPath;
    let found = null;
    try {
      if (vscode.workspace.getWorkspaceFolder(uri)) found = sourceMain(file, Buffer.from(await vscode.workspace.fs.readFile(uri)).toString('utf8'));
    } catch { /* The file went away, or is not text. */ }
    if (found) mains.set(path.normalize(file), found); else mains.delete(path.normalize(file));
  };
  const readAll = async uris => {
    for (let at = 0; at < uris.length && !disposed; at += 32) await Promise.all(uris.slice(at, at + 32).map(read));
    publish();
  };
  const scan = async () => {
    if (disposed || !vscode.workspace.isTrusted || !vscode.workspace.findFiles) return;
    mains.clear();
    await readAll(await vscode.workspace.findFiles(SOURCES, NOT_SOURCES, MAX_SOURCES));
  };
  const again = uri => {
    changed.add(uri.toString()); clearTimeout(timer);
    timer = setTimeout(() => { const uris = [...changed].map(text => vscode.Uri.parse(text)); changed.clear(); if (vscode.workspace.isTrusted) void readAll(uris); }, 300);
    timer.unref?.();
  };
  const watcher = vscode.workspace.createFileSystemWatcher?.(SOURCES);
  const listening = [watcher, watcher?.onDidCreate(again), watcher?.onDidChange(again), watcher?.onDidDelete(again),
    onDidChangeConfigurations?.(() => publish()), vscode.workspace.onDidGrantWorkspaceTrust?.(() => { void scan().catch(() => {}); }),
    vscode.workspace.onDidChangeWorkspaceFolders?.(() => { void scan().catch(() => {}); })];
  const ready = scan().catch(() => {});
  return { ready, rows, dispose() { disposed = true; clearTimeout(timer); for (const item of listening) item?.dispose?.(); } };
}

module.exports = { PROJECT_MAINS, sourceMain, projectMainRows, registerProjectMains };
