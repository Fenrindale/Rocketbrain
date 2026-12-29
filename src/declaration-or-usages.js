'use strict';

const { NOT_DONE, askEditor, hearEngines, missingEngine } = require('./java/engine-client');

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

/** Whether the caret is at a package in the import or package statement of its line. An import ends with a type, and a static one with a member of it. */
function isPackageName(document, { line, character }) {
  const text = document.lineAt(line).text, found = /^\s*(package|import(?:\s+static)?)\s+([\p{L}\p{N}_$]+(?:\s*\.\s*[\p{L}\p{N}_$]+)*)\s*(\.\s*\*)?\s*;/u.exec(text);
  if (!found) return false;
  const [whole, word, name, all] = found, start = whole.indexOf(name, whole.indexOf(word) + word.length); let end = name.length;
  for (let others = word === 'package' ? 0 : Number(!all) + Number(word !== 'import'); others && end > 0; others--) end = name.lastIndexOf('.', end - 1);
  return end > 0 && start <= character && character <= start + end;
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
    if (!definitions.length && document.languageId === 'sql' && uri.scheme !== databaseDdlScheme && uri.scheme !== 'rocketbrain-object-edit') {
      await run('editor.action.goToLocations', [], 'peek', 'No SQL declaration is available at the cursor.');
      return;
    }

    const { answer: providedReferences, failure: unread, isAsked } = await hearEngines(uri, ['textDocument/references'], () => run('vscode.executeReferenceProvider'));
    if (!isCurrent()) return;

    // The API command includes declarations. Suppress the current occurrence so the peek lists usable destinations.
    const found = providedReferences || [];
    let usages = found.filter(location => !atOrigin(location));
    // For a name that it cannot resolve the Java engine answers with the usages of what stands around it: of the method or the field, and in
    // java.util.function.Supplier at util with those of the type. All of them have the same name, so one of them tells: that at the caret, if
    // there is one. The place of a type goes from the first package to the type, so it can hold the caret without being of the name there.
    if (usages.length && !definitions.length && isAsked && document.languageId === 'java') {
      if (!await isOfName(vscode, document, position, found.find(atOrigin) ?? usages[0])) usages = [];
      if (!isCurrent()) return;
    }
    if (usages.length) {
      await run('editor.action.peekLocations', usages, 'peek');
      return;
    }

    // Without an engine nothing was searched, so it is not known that there are none. For a package of a library without its sources the
    // engine fails each time, as it reads the classes there: such a name has no declaration, and there is nothing to look up in an output.
    const reason = (unread === NOT_DONE && !definitions.length && document.languageId === 'java' && isPackageName(document, position) ? undefined : unread) ?? (document.languageId === 'java' ? await missingEngine(vscode) : undefined);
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
