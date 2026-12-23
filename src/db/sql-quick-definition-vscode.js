'use strict';

const COMMAND = 'rocketbrain.sql.quickDefinition', SHOW = 'rocketbrain.desktop.definitions.show';

/**
 * Quick Definition in SQL (docs/desktop-04920-explorer-row-keys.md). A table, a view or a column of the data source shows the statement that
 * makes it, in the popup Database Explorer uses. A name the statement itself makes, such as an alias, shows its place in the text.
 * `lookUp` gives { source, target } of the word at the caret, `treeObjects` the statements, `definitions` the popup.
 */
function registerSqlQuickDefinition(vscode, { lookUp, treeObjects, definitions } = {}) {
  let disposed = false, pending = false;
  const command = vscode.commands.registerCommand(COMMAND, async () => {
    const editor = vscode.window.activeTextEditor, document = editor?.document, position = editor?.selection?.active;
    if (disposed || pending || !vscode.workspace.isTrusted || !document || document.isClosed || document.languageId !== 'sql' || !position) return { status: 'unavailable' };
    const { version } = document, isStale = () => disposed || !vscode.workspace.isTrusted || vscode.window.activeTextEditor !== editor || document.isClosed || document.version !== version || !editor.selection.active.isEqual(position);
    pending = true;
    try {
      const { source, target } = await lookUp?.() ?? {};
      if (isStale()) return { status: 'stale' };
      if (source?.id && ['table', 'view', 'column'].includes(target?.kind)) {
        const text = await treeObjects.definitionOf(source.id, target);
        if (isStale()) return { status: 'stale' };
        await definitions.show({ source: source.name, name: target.name, kind: target.kind, text, open: () => vscode.commands.executeCommand('editor.action.revealDefinition') });
        return { status: 'shown' };
      }
      const found = await vscode.commands.executeCommand('vscode.executeDefinitionProvider', document.uri, position);
      if (isStale()) return { status: 'stale' };
      const rows = (Array.isArray(found) ? found : []).map(item => ({ uri: item.targetUri ?? item.uri, range: item.targetRange ?? item.range, at: item.targetSelectionRange ?? item.range })).filter(item => item.uri && item.range);
      if (!rows.length) { void vscode.window.showInformationMessage('No SQL definition is available at the cursor.'); return { status: 'no-definition' }; }
      const word = document.getText(document.getWordRangeAtPosition(position)), where = uri => uri.path.split('/').pop();
      await vscode.commands.executeCommand(SHOW, rows.map(({ uri, range, at }) => ({ uri: uri.toString(), line: range.start.line + 1, endLine: range.end.line + 1, at: { line: at.start.line + 1, column: at.start.character + 1 }, name: word, kind: 'column', icon: 'symbol-field', where: where(uri) })));
      return { status: 'shown', definitionCount: rows.length };
    } catch (error) {
      if (!disposed) void vscode.window.showErrorMessage('Quick Definition: ' + (error instanceof Error ? error.message : String(error)));
      return { status: 'error' };
    } finally { pending = false; }
  });
  return { dispose() { disposed = true; command.dispose(); } };
}

module.exports = { COMMAND, registerSqlQuickDefinition };
