'use strict';

// Rearrange Code in the editor of the desktop build (docs/desktop-03220-more-refactorings.md): the row of the Code menu, the box in the
// Reformat File window, and the action that Tools > Actions on Save runs.

const { rearrangeEdits } = require('./rearrange');

const COMMAND = 'rocketbrain.java.rearrangeCode', KIND = 'source.rearrangeCode';

function registerRearrange(vscode) {
  const isOurs = document => document?.languageId === 'java' && document.uri.scheme === 'file';
  const editsOf = (document, range) => rearrangeEdits(document.getText(), range).map(({ start, end, text }) => new vscode.TextEdit(new vscode.Range(document.positionAt(start), document.positionAt(end)), text));
  const rangeOf = editor => editor.selection.isEmpty ? undefined : [editor.document.offsetAt(editor.selection.start), editor.document.offsetAt(editor.selection.end)];
  async function run() {
    const editor = vscode.window.activeTextEditor; if (!isOurs(editor?.document)) return false;
    const { document } = editor, edits = editsOf(document, rangeOf(editor)); if (!edits.length) return false;
    const change = new vscode.WorkspaceEdit(); change.set(document.uri, edits); return vscode.workspace.applyEdit(change);
  }
  const provider = { provideCodeActions(document, _range, context) {
    // Only when it is asked for by name, so that the list of quick fixes stays as it is.
    if (!context.only?.value.startsWith(KIND) || !isOurs(document)) return [];
    const edits = editsOf(document); if (!edits.length) return [];
    const action = new vscode.CodeAction('Rearrange Code', vscode.CodeActionKind.Empty.append(KIND)); action.edit = new vscode.WorkspaceEdit(); action.edit.set(document.uri, edits); return [action];
  } };
  return [vscode.commands.registerCommand(COMMAND, run), vscode.languages.registerCodeActionsProvider({ scheme: 'file', language: 'java' }, provider, { providedCodeActionKinds: [vscode.CodeActionKind.Empty.append(KIND)] })];
}

module.exports = { COMMAND, KIND, registerRearrange };
