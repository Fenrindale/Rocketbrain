'use strict';

const fs = require('node:fs');

// The status bar's Read-Only Attribute widget, as in IntelliJ IDEA and DataGrip 2026.3: an open lock for a writable
// file in the editor and a closed one for a read-only file. Clicking it changes the file's read-only attribute on disk.
const commandId = 'rocketbrain.desktop.toggleReadOnlyAttribute';
const writableBit = 0o200;

function registerReadOnlyAttribute(vscode, files = fs.promises) {
  const item = vscode.window.createStatusBarItem('readOnlyAttribute', vscode.StatusBarAlignment.Right, 100.05);
  item.name = 'Read-Only Attribute';
  item.command = commandId;
  let disposed = false, shown;
  const target = () => {
    const uri = vscode.window.activeTextEditor?.document?.uri;
    return uri?.scheme === 'file' ? uri : undefined;
  };
  const writable = async uri => ((await files.stat(uri.fsPath)).mode & writableBit) !== 0;

  async function refresh() {
    const uri = target();
    shown = uri;
    if (!uri) { item.hide(); return; }
    let canWrite;
    try { canWrite = await writable(uri); }
    catch { if (shown === uri) item.hide(); return; }
    if (disposed || shown !== uri) return;
    item.text = canWrite ? '$(unlock)' : '$(lock)';
    item.tooltip = canWrite ? 'Make file read-only' : 'Make file writable';
    item.show();
  }

  async function toggle() {
    const uri = target();
    if (!uri) return false;
    const { mode } = await files.stat(uri.fsPath);
    const canWrite = (mode & writableBit) !== 0;
    await files.chmod(uri.fsPath, canWrite ? mode & 0o7555 : mode | writableBit);
    // The open editor follows the new attribute at once.
    await vscode.commands.executeCommand(canWrite ? 'workbench.action.files.setActiveEditorReadonlyInSession'
      : 'workbench.action.files.resetActiveEditorReadonlyInSession');
    await refresh();
    return true;
  }

  const subscriptions = [item, vscode.commands.registerCommand(commandId, toggle),
    vscode.window.onDidChangeActiveTextEditor(() => { void refresh(); })];
  void refresh();
  return {
    refresh, toggle,
    dispose() { disposed = true; for (const subscription of subscriptions) subscription.dispose(); },
  };
}

module.exports = { commandId, registerReadOnlyAttribute };
