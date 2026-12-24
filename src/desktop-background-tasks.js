'use strict';

const stopBackgroundProcessesCommand = 'rocketbrain.desktop.stopBackgroundProcesses';
// The Processes window (desktop/workbench/rocketbrainMenuCommands.ts) lists each progress of the workbench. What runs without one, such as the
// query of a console, is told to it: the first command answers the list, or cancels the operation of that id, the second one takes the list.
const backgroundProcessesCommand = 'rocketbrain.desktop.backgroundProcesses', takeProcessesCommand = 'rocketbrain.desktop.processes.tracked';
const operationKinds = new Map([['intellij', 'java'], ['datagrip', 'database']]);

function registerDesktopBackgroundTasks(vscode, { getMode }) {
  const operations = new Set();
  const changed = new vscode.EventEmitter();
  let revision = 0;
  let disposed = false;
  let pending;
  // It goes on from the time, so that an extension host that was started again gives no id twice.
  let lastId = Date.now();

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
  // `hasProgress`: the workbench shows a progress for it already, so the Processes window has its row.
  function track(kind, { label, description, detail, isCurrent, cancel, hasProgress = false }) {
    if (disposed) return { dispose() {} };
    if ((kind !== 'java' && kind !== 'database') || typeof label !== 'string' || !label.trim() ||
        typeof isCurrent !== 'function' || typeof cancel !== 'function') {
      throw new TypeError('Track a named Rocketbrain operation with its own current-state and cancellation callbacks.');
    }
    const operation = { id: ++lastId, kind, label, description, detail, isCurrent, cancel, hasProgress, workspace: workspaceScope() };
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

  function withoutProgress() {
    const scope = activeScope();
    return [...operations].filter(operation => !operation.hasProgress && isAvailable(operation, scope))
      .map(({ id, label, description }) => ({ id, label, ...(description && { description }) }));
  }

  async function chooseOperation() {
    const scope = activeScope();
    if (!scope) return;
    const items = new Map();
    for (const operation of operations) {
      if (!isAvailable(operation, scope)) continue;
      const item = { label: operation.label, description: operation.description, detail: operation.detail };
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
    if (operation) await stop(operation);
  }

  async function stop(operation) {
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
  const processes = vscode.commands.registerCommand(backgroundProcessesCommand, async id => {
    if (id === undefined) return withoutProgress();
    const operation = [...operations].find(item => item.id === id);
    if (operation) await stop(operation);
  });
  let telling = false;
  const told = changed.event(() => {
    if (telling) return;
    telling = true;
    // A window that is not ready for the list asks for it when it opens.
    void Promise.resolve().then(() => { telling = false; if (!disposed) return vscode.commands.executeCommand(takeProcessesCommand, withoutProgress()); }).catch(() => {});
  });
  return {
    track, listActive, onDidChange: changed.event,
    dispose() {
      if (disposed) return;
      disposed = true;
      operations.clear();
      told?.dispose();
      changed.dispose();
      workspaceChanges.dispose();
      command.dispose();
      processes.dispose();
    }
  };
}

function trackCancellationSource(backgroundTasks, kind, item, source, isCurrent = () => true) {
  return backgroundTasks?.track(kind, {
    ...item,
    isCurrent: () => !source.token.isCancellationRequested && isCurrent(),
    cancel: () => source.cancel()
  });
}

function withBackgroundProgress(vscode, backgroundTasks, kind, item, execute) {
  const { label, description, detail } = item;
  const options = { title: label, location: vscode.ProgressLocation.Notification, cancellable: true };
  if (!backgroundTasks) return vscode.window.withProgress(options, execute);
  return vscode.window.withProgress(options, async (progress, token) => {
    const source = new vscode.CancellationTokenSource();
    const external = token.onCancellationRequested(() => source.cancel());
    if (token.isCancellationRequested) source.cancel();
    const lease = trackCancellationSource(backgroundTasks, kind, { label, description, detail, hasProgress: true }, source);
    try {
      return await execute(progress, source.token);
    } finally {
      lease.dispose();
      external.dispose();
      source.dispose();
    }
  });
}

module.exports = { registerDesktopBackgroundTasks, stopBackgroundProcessesCommand, backgroundProcessesCommand, takeProcessesCommand, trackCancellationSource, withBackgroundProgress };
