'use strict';

const { createRunConfigurationRunner } = require('./run-configuration-runner');
const { createRunConfigurationStore } = require('./run-configuration-store');
const { createProcessRuns } = require('./run-process');

const SHARED_FILES = '{.run/*.xml,.idea/runConfigurations/*.xml}';

// The run configurations of the open project: where they are kept, the files some of them share with the team, and what starts them.
function registerRunConfigurations(vscode, { context, java, temporary = null, launch = () => null, testing = () => null, output = null, coverage = () => null, delay = 300 }) {
  // The folder as Windows writes it, with a capital drive letter; the editor gives it in small letters.
  const { workbench } = java, root = () => (vscode.workspace.workspaceFolders ?? []).find(folder => folder.uri.scheme === 'file')?.uri.fsPath.replace(/^[a-z](?=:)/u, letter => letter.toUpperCase());
  const trusted = () => vscode.workspace.isTrusted === true;
  const store = createRunConfigurationStore({ workspaceState: context.workspaceState, globalState: context.globalState, secrets: context.secrets, workbench, temporary, root, trusted });
  void store.begin().catch(error => output?.appendLine?.(`Run configuration templates: ${error.message}`));
  const processes = createProcessRuns(vscode);
  const temporaryStart = { changed: id => Boolean(temporary?.get(id)?.values), start: (id, mode) => launch()?.start(temporary.get(id), mode) };
  const runner = createRunConfigurationRunner(vscode, { store, java, workbench, processes, testing, temporaryStart, output, coverage, databaseScripts: () => java.databaseScripts, requests: () => java.httpRequests, externalTools: () => java.externalTools });
  let timer, disposed = false;
  const read = () => { if (!disposed) void store.sync().catch(error => output?.appendLine?.(`Run configuration files: ${error.message}`)); };
  const later = () => { clearTimeout(timer); timer = setTimeout(read, delay); timer.unref?.(); };
  const watcher = vscode.workspace.createFileSystemWatcher?.(SHARED_FILES);
  const subscriptions = [processes, runner, watcher, ...['Create', 'Change', 'Delete'].map(name => watcher?.[`onDid${name}`]?.(later)),
    vscode.workspace.onDidChangeWorkspaceFolders?.(later), vscode.workspace.onDidGrantWorkspaceTrust?.(later),
    workbench.setConfigurationRunner?.((id, debug) => runner.run(id, { debug }))].filter(Boolean);
  later();
  return { store, runner, processes, dispose() { disposed = true; clearTimeout(timer); for (const item of subscriptions) item.dispose(); } };
}

module.exports = { SHARED_FILES, registerRunConfigurations };
