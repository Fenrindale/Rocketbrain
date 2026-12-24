'use strict';

const { askEditor, hearEngines, missingEngine } = require('./java/engine-client');

const editorLanguages = new Set(['java', 'sql']);
const databaseDdlScheme = 'rocketbrain-object-source';
const samePoint = (a, b) => a.line === b.line && a.character === b.character;
const sameDocument = (a, b) => a.toString() === b.toString();

/** Whether a usage has the name at the caret. That of a package can stand there with the packages above it. */
async function isOfName(vscode, document, position, { uri, range }) {
  const place = document.getWordRangeAtPosition(position); if (!place) return false;
  const text = await vscode.workspace.openTextDocument(uri).then(used => used.getText(range), () => '');
  return text.split('.').at(-1).trim() === document.getText(place);
}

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

    const { answer: provided, failure } = await askEditor(uri, ['textDocument/definition'], () => run('vscode.executeDefinitionProvider'));
    if (!isCurrent()) return;

    const definitions = (provided || []).map(location => location.targetUri
      ? new vscode.Location(location.targetUri, location.targetSelectionRange || location.targetRange)
      : location);
    const atOrigin = location => sameDocument(location.uri, uri) && location.range.contains(position);
    if (definitions.length && !definitions.some(atOrigin)) {
      await run('editor.action.goToLocations', definitions, 'peek');
      return;
    }

    // Without a declaration this may be a call as well as the declaration itself, and the engine could not say which.
    if (!definitions.length && failure) {
      await run('editor.action.goToLocations', [], 'peek', failure);
      return;
    }

    // SQL definitions can be unavailable while the live metadata route is busy or withheld.
    // Only a self-definition or the retained DDL provider establishes the reverse route.
    if (!definitions.length && document.languageId === 'sql' && uri.scheme !== databaseDdlScheme) {
      await run('editor.action.goToLocations', [], 'peek', 'No SQL declaration is available at the cursor.');
      return;
    }

    const { answer: providedReferences, failure: unread, isAsked } = await hearEngines(uri, ['textDocument/references'], () => run('vscode.executeReferenceProvider'));
    if (!isCurrent()) return;

    // The API command includes declarations. Suppress the current occurrence so the peek lists usable destinations.
    const found = providedReferences || [];
    let usages = found.filter(location => !atOrigin(location));
    // For a name that it cannot resolve the Java engine answers with the usages of the method or the field around it. All of them have the
    // same name, so one of them tells. Where the name is resolved, its own place is among them.
    if (usages.length && !definitions.length && isAsked && document.languageId === 'java' && !found.some(atOrigin)) {
      if (!await isOfName(vscode, document, position, usages[0])) usages = [];
      if (!isCurrent()) return;
    }
    if (usages.length) {
      await run('editor.action.peekLocations', usages, 'peek');
      return;
    }

    // Without an engine nothing was searched, so it is not known that there are none.
    const reason = unread ?? (document.languageId === 'java' ? await missingEngine(vscode) : undefined);
    if (isCurrent()) await run('editor.action.goToLocations', [], 'peek', reason ?? 'No declarations or usages found.');
  };
}

/** Jump to Source (F4) in an editor: the declaration of the name at the caret; at the declaration itself nothing happens. An engine that failed or is not there says so. */
function createJumpToSource(vscode) {
  return async function jumpToSource() {
    const editor = vscode.window.activeTextEditor;
    if (!editor || !vscode.workspace.isTrusted) return;
    const { document } = editor, { uri, version } = document, position = editor.selection.active;
    const { answer: provided, failure } = await askEditor(uri, ['textDocument/definition'], () => vscode.commands.executeCommand('vscode.executeDefinitionProvider', uri, position));
    const reason = provided?.length ? undefined : failure ?? (document.languageId === 'java' ? await missingEngine(vscode) : undefined);
    if (vscode.window.activeTextEditor !== editor || document.isClosed || document.version !== version || !samePoint(position, editor.selection.active)) return;
    const definitions = (provided || []).map(location => location.targetUri ? new vscode.Location(location.targetUri, location.targetSelectionRange || location.targetRange) : location);
    if (reason) { await vscode.commands.executeCommand('editor.action.goToLocations', uri, position, [], 'peek', reason); return; }
    if (!definitions.length || definitions.some(location => sameDocument(location.uri, uri) && location.range.contains(position))) return;
    await vscode.commands.executeCommand('editor.action.goToLocations', uri, position, definitions, 'peek');
  };
}

module.exports = { createDeclarationOrUsages, createJumpToSource };
