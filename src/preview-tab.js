'use strict';

// Shows a text in an ordinary tab, or in the preview tab, which the next one shown there takes over. The desktop app has a command for the
// latter, since it keeps every tab that is asked for in the usual way.
async function showInTab(vscode, document, { preview = false, preserveFocus = false, right = false } = {}) {
  if (preview && !right && await Promise.resolve(vscode.commands.executeCommand('rocketbrain.desktop.openPreviewTab', { uri: document.uri.toString(), preserveFocus })).catch(() => false) === true) return document;
  return vscode.window.showTextDocument(document, { preview, preserveFocus, ...(right && vscode.ViewColumn?.Beside ? { viewColumn: vscode.ViewColumn.Beside } : {}) });
}

module.exports = { showInTab };
