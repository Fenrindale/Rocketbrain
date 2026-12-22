'use strict';

const editorLanguages = new Set(['java', 'sql']);
const databaseDdlScheme = 'rocketbrain-object-source';
const samePoint = (a, b) => a.line === b.line && a.character === b.character;
const sameDocument = (a, b) => a.toString() === b.toString();

function createDeclarationOrUsages(vscode, isAvailable = () => true) {
  let request = 0;

  return async function goToDeclarationOrUsages() {
    const editor = vscode.window.activeTextEditor;
    if (!editor || !editorLanguages.has(editor.document.languageId) || !vscode.workspace.isTrusted || !isAvailable()) return;

    const { document } = editor;
    const { uri, version } = document;
    const position = editor.selection.active;
    const currentRequest = ++request;
    const isCurrent = () => currentRequest === request && isAvailable() && vscode.workspace.isTrusted &&
      vscode.window.activeTextEditor === editor && !document.isClosed && document.version === version &&
      samePoint(position, editor.selection.active);
    const run = (command, ...args) => vscode.commands.executeCommand(command, uri, position, ...args);

    const provided = await run('vscode.executeDefinitionProvider');
    if (!isCurrent()) return;

    const definitions = (provided || []).map(location => location.targetUri
      ? new vscode.Location(location.targetUri, location.targetSelectionRange || location.targetRange)
      : location);
    const atOrigin = location => sameDocument(location.uri, uri) && location.range.contains(position);
    if (definitions.length && !definitions.some(atOrigin)) {
      await run('editor.action.goToLocations', definitions, 'peek');
      return;
    }

    // SQL definitions can be unavailable while the live metadata route is busy or withheld.
    // Only a self-definition or the retained DDL provider establishes the reverse route.
    if (!definitions.length && document.languageId === 'sql' && uri.scheme !== databaseDdlScheme) {
      await run('editor.action.goToLocations', [], 'peek', 'No SQL declaration is available at the cursor.');
      return;
    }

    const providedReferences = await run('vscode.executeReferenceProvider');
    if (!isCurrent()) return;

    // The API command includes declarations. Suppress the current occurrence so the peek lists usable destinations.
    const usages = (providedReferences || []).filter(location => !atOrigin(location));
    if (usages.length) await run('editor.action.peekLocations', usages, 'peek');
    else await run('editor.action.goToLocations', [], 'peek', 'No declarations or usages found.');
  };
}

/** Jump to Source (F4) in an editor: the declaration of the name at the caret; at the declaration itself nothing happens. */
function createJumpToSource(vscode) {
  return async function jumpToSource() {
    const editor = vscode.window.activeTextEditor;
    if (!editor || !vscode.workspace.isTrusted) return;
    const { document } = editor, { uri, version } = document, position = editor.selection.active;
    const provided = await vscode.commands.executeCommand('vscode.executeDefinitionProvider', uri, position);
    if (vscode.window.activeTextEditor !== editor || document.isClosed || document.version !== version || !samePoint(position, editor.selection.active)) return;
    const definitions = (provided || []).map(location => location.targetUri ? new vscode.Location(location.targetUri, location.targetSelectionRange || location.targetRange) : location);
    if (!definitions.length || definitions.some(location => sameDocument(location.uri, uri) && location.range.contains(position))) return;
    await vscode.commands.executeCommand('editor.action.goToLocations', uri, position, definitions, 'peek');
  };
}

module.exports = { createDeclarationOrUsages, createJumpToSource };
