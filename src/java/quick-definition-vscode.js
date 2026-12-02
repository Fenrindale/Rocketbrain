'use strict';

const COMMAND = 'rocketbrain.editor.quickDefinition';

// A source preview belongs beside the call site. Code OSS's Peek Definition
// widget keeps the caller editor open and owns its Escape/focus handling.
function registerQuickDefinition(vscode) {
  let disposed = false;
  let pending = false;
  const command = vscode.commands.registerCommand(COMMAND, async () => {
    const editor = vscode.window.activeTextEditor;
    const document = editor?.document;
    const position = editor?.selection?.active;
    if (disposed || pending || !vscode.workspace.isTrusted || !document || document.isClosed ||
        document.languageId !== 'java' || document.uri?.scheme !== 'file' ||
        document.uri.authority || document.uri.query || document.uri.fragment ||
        !vscode.workspace.getWorkspaceFolder(document.uri) || !position) {
      return { status: 'unavailable' };
    }
    const version = document.version;
    pending = true;
    try {
      const definitions = await vscode.commands.executeCommand(
        'vscode.executeDefinitionProvider', document.uri, position);
      if (disposed || !vscode.workspace.isTrusted || vscode.window.activeTextEditor !== editor ||
          document.isClosed || document.version !== version ||
          !editor.selection.active.isEqual(position)) return { status: 'stale' };
      if (!Array.isArray(definitions) || !definitions.length) {
        void vscode.window.showInformationMessage('No definition is available at the cursor.');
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

module.exports = { COMMAND, registerQuickDefinition };
