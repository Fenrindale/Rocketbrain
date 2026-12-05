'use strict';

const COMMAND = 'rocketbrain.sql.quickDefinition';

// SQL definition providers already resolve local aliases and live catalog objects.
// Peek Definition keeps the call site visible while showing the chosen target.
function registerSqlQuickDefinition(vscode) {
  let disposed = false;
  let pending = false;
  const command = vscode.commands.registerCommand(COMMAND, async () => {
    const editor = vscode.window.activeTextEditor;
    const document = editor?.document;
    const position = editor?.selection?.active;
    if (disposed || pending || !vscode.workspace.isTrusted || !document || document.isClosed ||
        document.languageId !== 'sql' || !position) return { status: 'unavailable' };
    const version = document.version;
    pending = true;
    try {
      const definitions = await vscode.commands.executeCommand(
        'vscode.executeDefinitionProvider', document.uri, position);
      if (disposed || !vscode.workspace.isTrusted || vscode.window.activeTextEditor !== editor ||
          document.isClosed || document.version !== version ||
          !editor.selection.active.isEqual(position)) return { status: 'stale' };
      if (!Array.isArray(definitions) || definitions.length === 0) {
        void vscode.window.showInformationMessage('No SQL definition is available at the cursor.');
        return { status: 'no-definition' };
      }
      await vscode.commands.executeCommand('editor.action.peekDefinition');
      return { status: 'requested', definitionCount: definitions.length };
    } catch (error) {
      if (!disposed) void vscode.window.showErrorMessage(
        'Quick Definition: ' + (error instanceof Error ? error.message : String(error)));
      return { status: 'error' };
    } finally {
      pending = false;
    }
  });
  return { dispose() { disposed = true; command.dispose(); } };
}

module.exports = { COMMAND, registerSqlQuickDefinition };
