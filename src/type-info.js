'use strict';

/**
 * Type Info (Ctrl+Shift+P) of IntelliJ IDEA and DataGrip 2026.3 (docs/desktop-04850-editor-keys.md). `list` holds the expressions at the
 * caret, the smallest first: [{ start, end, label?, type }]. Of several one is chosen in the Expressions popup, unless one of them is
 * selected already. The expression is selected and its type stands above the caret; `none` is said in red where there is none.
 */
const LONGEST = 100;
/** The first line of an expression as the popup writes it. */
function expressionLabel(text) { const [line] = text.split(/\r?\n/u), cut = line.slice(0, LONGEST); return cut.length < text.length ? `${cut} ...` : text; }
/** Where the expressions are looked for: at the start of a selection, or at the caret. */
const typeInfoOffset = ({ document, selection }) => document.offsetAt(selection.isEmpty ? selection.active : selection.start);

async function showTypeInfo(vscode, editor, list, none) {
  const { document, selection } = editor, { version } = document, run = (command, value) => vscode.commands.executeCommand(command, value);
  if (!list.length) { await run('rocketbrain.desktop.editorHint', { lines: [none] }); return undefined; }
  const start = document.offsetAt(selection.start), end = document.offsetAt(selection.end), caret = document.offsetAt(selection.active);
  let index = selection.isEmpty ? -1 : list.findIndex(item => item.start === start && item.end === end);
  if (index < 0) index = list.length === 1 ? 0 : await run('rocketbrain.desktop.chooseUnwrap', { name: 'Expressions', choices: list.map(item => ({ label: item.label ?? expressionLabel(document.getText().slice(item.start, item.end)), keep: [[item.start, item.end]] })) });
  const chosen = Number.isInteger(index) ? list[index] : undefined;
  if (!chosen || document.isClosed || document.version !== version || vscode.window.activeTextEditor !== editor) return undefined;
  // The caret stays at the end of the expression that is nearer to it.
  const ends = [document.positionAt(chosen.end), document.positionAt(chosen.start)]; if (caret - chosen.start > chosen.end - caret) ends.reverse();
  editor.selection = new vscode.Selection(...ends);
  const at = document.positionAt(Math.min(Math.max(caret, chosen.start), chosen.end));
  await run('rocketbrain.desktop.typeHint', { text: chosen.type, line: at.line + 1, column: at.character + 1 });
  return chosen;
}

module.exports = { expressionLabel, showTypeInfo, typeInfoOffset };
