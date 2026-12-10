'use strict';

// IntelliJ IDEA shows the Maven and Gradle tool windows only in projects that use them. These context keys tell
// the workbench's tool window bar whether the open folders hold a Maven or Gradle build.
const buildFiles = {
  maven: '**/pom.xml',
  gradle: '**/{build.gradle,build.gradle.kts,settings.gradle,settings.gradle.kts}',
};
const skipped = '**/{node_modules,.git,target,.gradle}/**';

function registerBuildToolPresence(vscode) {
  const disposables = [];
  let disposed = false;
  const generation = { maven: 0, gradle: 0 };
  async function update(kind) {
    const run = ++generation[kind];
    let found = false;
    try { found = (await vscode.workspace.findFiles(buildFiles[kind], skipped, 1)).length > 0; }
    catch { found = false; }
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
  return { dispose() { disposed = true; for (const item of disposables.splice(0)) item.dispose(); } };
}

module.exports = { registerBuildToolPresence, buildFiles };
