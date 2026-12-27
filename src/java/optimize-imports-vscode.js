'use strict';

// Optimize Imports (Ctrl+Alt+O, the Reformat window, on save) and the place of the imports that the Java engine adds, both by the tab Imports of Editor > Code Style > Java
// (docs/desktop-05020-java-layout.md). The inspector says what a file uses, import-layout.js makes the lines of it.

const { codeStyleOf } = require('./code-style-vscode');
const { applied, inTable, joinedEdits, mayJoin, optimizeEdits, replaced, sortedEdits, useCodeStyle } = require('./import-layout');

/** Asked with the address of an open file and a text of it: the lines of runtime/java-inspections/ImportFacts.java, undefined when nobody can tell (src/inspections/java-live.js). */
const FACTS = 'rocketbrain.java.importFacts', TITLE = 'Optimize imports';

/** What a text of a file uses. The process that knows it may have been ended for another file: it is asked once more. */
async function factsOf(vscode, uri, text) {
  for (let left = 2; left; left--) { const lines = await Promise.resolve(vscode.commands.executeCommand(FACTS, uri, text)).catch(() => undefined); if (Array.isArray(lines)) return lines; }
  return undefined;
}
const rangeOf = (vscode, document, { start, end }) => new vscode.Range(document.positionAt(start), document.positionAt(end));

/**
 * The text edits of the engine for a document with its new imports where the table wants them. So many of one package become one line in the same step, for which the engine that knows
 * the names is asked.
 */
async function ownImports(vscode, document, edits) {
  if (!edits?.length || document?.languageId !== 'java') return edits;
  const text = document.getText(), style = codeStyleOf(vscode, document), given = edits.map(edit => ({ start: document.offsetAt(edit.range.start), end: document.offsetAt(edit.range.end), text: edit.newText, edit }));
  const { edits: made, added } = inTable(text, given, style); if (!added.length) return edits;
  const rest = made.filter(item => item.edit), heads = made.filter(item => !item.edit), now = applied(text, heads); let own = heads;
  if (mayJoin(now, added, style)) { const lines = await factsOf(vscode, document.uri, now), joined = lines ? joinedEdits(now, added, lines, style) : []; if (joined.length) own = replaced(text, 0, text.length, applied(now, joined)); }
  if (document.getText() !== text) return edits;
  return [...own.map(item => new vscode.TextEdit(rangeOf(vscode, document, item), item.text)), ...rest.map(item => item.edit)];
}
/** An action of the engine whose edits import something, as the table wants it. The files must be open: the engine answers for no others. */
async function ownImportsOf(vscode, action) {
  if (!action?.edit?.entries) return action;
  for (const [uri, edits] of action.edit.entries()) {
    const document = vscode.workspace.textDocuments.find(item => item.uri.toString() === uri.toString()); if (!document || !edits.some(edit => /\S/u.test(edit.newText ?? ''))) continue;
    const made = await ownImports(vscode, document, edits); if (made === edits) continue;
    // Setting edits adds them to those that are there.
    action.edit.set(uri, undefined); action.edit.set(uri, made);
  }
  return action;
}

function registerOptimizeImports(vscode) {
  // Who puts an import into a text does so for the file one works in.
  useCodeStyle(() => codeStyleOf(vscode, vscode.window?.activeTextEditor?.document)); const kind = vscode.CodeActionKind.SourceOrganizeImports;
  const provider = { async provideCodeActions(document, range, asked, token) {
    // Only who wants to optimize gets it worked out, not each bulb.
    if (!asked?.only?.contains(kind) || vscode.workspace.isTrusted === false) return [];
    const { version } = document, text = document.getText(), style = codeStyleOf(vscode, document), lines = await factsOf(vscode, document.uri, text); if (token?.isCancellationRequested || document.isClosed || document.version !== version) return [];
    const action = new vscode.CodeAction(TITLE, kind); action.edit = new vscode.WorkspaceEdit(); for (const item of lines ? optimizeEdits(text, lines, style) : sortedEdits(text, style)) action.edit.replace(document.uri, rangeOf(vscode, document, item), item.text); return [action];
  } };
  return vscode.languages.registerCodeActionsProvider({ language: 'java', scheme: 'file' }, provider, { providedCodeActionKinds: [kind] });
}

module.exports = { FACTS, ownImports, ownImportsOf, registerOptimizeImports };
