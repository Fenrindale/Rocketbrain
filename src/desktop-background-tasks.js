'use strict';

const stopBackgroundProcessesCommand = 'rocketbrain.desktop.stopBackgroundProcesses';
const operationKinds = new Map([['intellij', 'java'], ['datagrip', 'database']]);

function registerDesktopBackgroundTasks(vscode, { getMode }) {
  const operations = new Set();
  const changed = new vscode.EventEmitter();
  let revision = 0;
  let disposed = false;
  let pending;

  function workspaceScope() {
    const { workspaceFile, workspaceFolders } = vscode.workspace;
    return JSON.stringify([revision, workspaceFile?.toString(), workspaceFolders?.map(folder => folder.uri.toString())]);
  }

  function activeScope() {
    if (disposed || !vscode.workspace.isTrusted) return;
    const kind = operationKinds.get(getMode());
    if (kind) return { workspace: workspaceScope(), kind };
  }

  function isAvailable(operation, scope) {
    if (!scope || operation.workspace !== scope.workspace || operation.kind !== scope.kind ||
        operation.cancellationRequested || !operations.has(operation)) return false;
    try { return operation.isCurrent() === true; }
    catch { return false; }
  }

  // Producers must track once per execution and dispose the lease when that execution settles.
  // The cancellation callback must retain the exact task or session that the producer owns.
  function track(kind, { label, description, isCurrent, cancel }) {
    if (disposed) return { dispose() {} };
    if ((kind !== 'java' && kind !== 'database') || typeof label !== 'string' || !label.trim() ||
        typeof isCurrent !== 'function' || typeof cancel !== 'function') {
      throw new TypeError('Track a named Rocketbrain operation with its own current-state and cancellation callbacks.');
    }
    const operation = { kind, label, description, isCurrent, cancel, workspace: workspaceScope() };
    operations.add(operation);
    changed.fire();
    return { dispose: () => { if (operations.delete(operation)) changed.fire(); } };
  }

  function listActive(kind) {
    const scope = activeScope();
    if (!scope || scope.kind !== kind) return [];
    return [...operations].filter(operation => isAvailable(operation, scope))
      .map(({ label, description }) => ({ label, description, state: 'Running' }));
  }

  async function chooseOperation() {
    const scope = activeScope();
    if (!scope) return;
    const items = new Map();
    for (const operation of operations) {
      if (!isAvailable(operation, scope)) continue;
      const item = { label: operation.label, description: operation.description };
      if (operation.kind === 'database') {
        item.detail = 'Closes the console connection. Check the server outcome if the statement could have changed data.';
      }
      items.set(item, operation);
    }
    if (items.size === 0) {
      await vscode.window.showInformationMessage('There are no cancellable background processes in this mode.');
      return;
    }

    const selected = await vscode.window.showQuickPick([...items.keys()], {
      title: 'Stop Background Processes',
      placeHolder: 'Select the background process to stop',
      matchOnDescription: true
    });
    const operation = items.get(selected);
    if (!operation) return;
    if (!isAvailable(operation, activeScope())) {
      await vscode.window.showInformationMessage('The selected background process is no longer available.');
      return;
    }

    operation.cancellationRequested = true;
    changed.fire();
    try {
      if (await operation.cancel() === false) {
        operation.cancellationRequested = false;
        changed.fire();
        await vscode.window.showInformationMessage('The selected background process is no longer available.');
      }
    } catch {
      operation.cancellationRequested = false;
      changed.fire();
      await vscode.window.showErrorMessage('Could not stop the selected background process.');
    }
  }

  const workspaceChanges = vscode.workspace.onDidChangeWorkspaceFolders(() => { revision++; changed.fire(); });
  const command = vscode.commands.registerCommand(stopBackgroundProcessesCommand, () => {
    pending ??= chooseOperation().finally(() => { pending = undefined; });
    return pending;
  });
  return {
    track, listActive, onDidChange: changed.event,
    dispose() {
      if (disposed) return;
      disposed = true;
      operations.clear();
      changed.dispose();
      workspaceChanges.dispose();
      command.dispose();
    }
  };
}

module.exports = { registerDesktopBackgroundTasks, stopBackgroundProcessesCommand };
