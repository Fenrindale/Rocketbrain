'use strict';

// Rows of the editor's context menu, and of the menu of an editor tab, that Code OSS has no command for
// (docs/desktop-04970-trust-menus-execute.md): Copy as Plain Text, Open In > Open in Associated Application and Search with Google.

const { openInAssociatedApplication } = require('./associated-application');

/** What the selections of an editor hold, in the order of the text, one selection to a line, as the Copy of the editor joins them. */
function selectedText({ document, selections }, windows = process.platform === 'win32') {
  const texts = selections.filter(selection => !selection.isEmpty)
    .sort((a, b) => a.start.line - b.start.line || a.start.character - b.start.character).map(selection => document.getText(selection));
  if (!windows) return texts.join(document.eol === 2 ? '\r\n' : '\n');
  return texts.join('\n').replace(/\r?\n/gu, '\r\n');
}

function registerEditorMenuRows(context, vscode, { open = openInAssociatedApplication } = {}) {
  const command = (id, action) => context.subscriptions.push(vscode.commands.registerCommand(id, action));
  // Copy also puts the colors of the text on the clipboard; this puts the text there and nothing else.
  command('rocketbrain.editor.copyAsPlainText', async () => {
    const editor = vscode.window.activeTextEditor, text = editor && selectedText(editor);
    if (text) await vscode.env.clipboard.writeText(text);
  });
  // The chosen text goes to the browser only when its user picks the row. An address may not be endless.
  command('rocketbrain.editor.searchWithGoogle', async () => {
    const editor = vscode.window.activeTextEditor, text = editor && selectedText(editor, false).replace(/\s+/gu, ' ').trim().slice(0, 1500).toWellFormed(); if (!text) return undefined;
    return vscode.env.openExternal(vscode.Uri.parse('https://www.google.com/search?q=' + encodeURIComponent(text)));
  });
  // The rows of the Project and Files windows work on what is chosen in a tree and only inside the project; this one has the file of the
  // editor or of the tab, which may lie outside.
  command('rocketbrain.editor.openInApplication', async given => {
    const uri = given?.scheme ? given : vscode.window.activeTextEditor?.document.uri ?? vscode.window.tabGroups?.activeTabGroup?.activeTab?.input?.uri;
    if (uri?.scheme !== 'file') return undefined;
    // The associated application of a script runs it.
    if (!vscode.workspace.isTrusted) { await vscode.window.showWarningMessage('Trust the project before opening its files in other applications.'); return undefined; }
    try { return await open(vscode, uri.fsPath); }
    catch (error) { await vscode.window.showErrorMessage(error.message); return undefined; }
  });
}

module.exports = { registerEditorMenuRows, selectedText };
