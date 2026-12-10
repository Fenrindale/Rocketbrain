'use strict';

// IntelliJ IDEA shows the Maven and Gradle tool windows only in projects that use them. These context keys tell
// the workbench's tool window bar whether the open folders hold a Maven or Gradle build.
const buildFiles = {
  maven: '**/pom.xml',
  gradle: '**/{build.gradle,build.gradle.kts,settings.gradle,settings.gradle.kts}',
};
const rootFiles = {
  maven: ['pom.xml'],
  gradle: ['build.gradle', 'build.gradle.kts', 'settings.gradle', 'settings.gradle.kts'],
};
const skipped = '**/{node_modules,.git,target,.gradle}/**';
// File search can come back empty while the window is still starting, so a project without a build file at a
// folder root is searched once more after startup.
const startupRecheckMs = 15000;

function registerBuildToolPresence(vscode, { recheckMs = startupRecheckMs } = {}) {
  const disposables = [];
  let disposed = false;
  const generation = { maven: 0, gradle: 0 };
  async function present(kind) {
    for (const folder of vscode.workspace.workspaceFolders || []) {
      if (folder?.uri?.scheme !== 'file') continue;
      for (const name of rootFiles[kind]) {
        try { await vscode.workspace.fs.stat(vscode.Uri.joinPath(folder.uri, name)); return true; }
        catch { /* not at this folder's root */ }
      }
    }
    try { return (await vscode.workspace.findFiles(buildFiles[kind], skipped, 1)).length > 0; }
    catch { return false; }
  }
  async function update(kind) {
    const run = ++generation[kind];
    const found = await present(kind);
    if (disposed || run !== generation[kind]) return;
    await vscode.commands.executeCommand('setContext', `rocketbrain.${kind}Project`, found);
  }
  const updateAll = () => { for (const kind of Object.keys(buildFiles)) void update(kind); };
  for (const kind of Object.keys(buildFiles)) {
    const watcher = vscode.workspace.createFileSystemWatcher(buildFiles[kind], false, true, false);
    disposables.push(watcher, watcher.onDidCreate(() => void update(kind)), watcher.onDidDelete(() => void update(kind)));
  }
  disposables.push(vscode.workspace.onDidChangeWorkspaceFolders(updateAll));
  updateAll();
  const recheck = setTimeout(updateAll, recheckMs);
  recheck.unref?.();
  return { dispose() { disposed = true; clearTimeout(recheck); for (const item of disposables.splice(0)) item.dispose(); } };
}

module.exports = { registerBuildToolPresence, buildFiles, rootFiles };
