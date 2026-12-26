'use strict';

const { lexJava } = require('./spring/java');
const { LANGUAGES } = require('./db/sql-code-style');
const { askEditor, missingEngine } = require('./java/engine-client');

const maxSourceBytes = 1024 * 1024;
const lineStart = (source, offset) => offset === 0 ? 0 : source.lastIndexOf('\n', offset - 1) + 1;
const prefix = (source, offset) => {
  const start = lineStart(source, offset);
  return /^[ \t]*$/.test(source.slice(start, offset)) ? { start, end: offset } : undefined;
};

function javaIndentation(source, formatted) {
  const before = lexJava(source, { collectLineComments: true });
  const after = lexJava(formatted, { collectLineComments: true });
  if (before.issues.length || after.issues.length || before.tokens.length !== after.tokens.length) return [];
  for (const [index, token] of before.tokens.entries()) {
    const other = after.tokens[index];
    // The formatter can indent a text block without changing its runtime value.
    // Only its opening token can be a line anchor. Keep the original block bytes.
    if (token.kind !== other.kind || (token.kind !== 'text-block' && token.text !== other.text)) return [];
  }
  const changes = [];
  function collect(token, formattedToken) {
    const original = prefix(source, token.start);
    const replacement = prefix(formatted, formattedToken.start);
    if (!original || !replacement) return;
    const text = formatted.slice(replacement.start, replacement.end);
    if (text !== source.slice(original.start, original.end)) changes.push({ ...original, text });
  }
  before.tokens.forEach((token, index) => collect(token, after.tokens[index]));
  // Standalone line comments are safe anchors if their spelling and order survived formatting.
  if (before.lineComments.length === after.lineComments.length &&
      before.lineComments.every((token, index) => token.text === after.lineComments[index].text)) {
    before.lineComments.forEach((token, index) => collect(token, after.lineComments[index]));
  }
  return changes;
}

function formattedSource(document, source, edits) {
  if (!Array.isArray(edits) || edits.length > 20000) return source;
  const offsets = edits.filter(edit => edit.range && typeof edit.newText === 'string' && edit.newEol === undefined)
    .map(edit => ({
      start: document.offsetAt(edit.range.start), end: document.offsetAt(edit.range.end), text: edit.newText
    })).sort((left, right) => left.start - right.start || left.end - right.end);
  let at = 0;
  const pieces = [];
  for (const edit of offsets) {
    if (edit.start < at || edit.end < edit.start) return source;
    pieces.push(source.slice(at, edit.start), edit.text);
    at = edit.end;
  }
  pieces.push(source.slice(at));
  const formatted = pieces.join('');
  return Buffer.byteLength(formatted) <= maxSourceBytes ? formatted : source;
}

/** Auto-Indent Lines. sqlFormatter: the one of the window (src/db/sql-code-style.js). */
async function reindentEditorLines(vscode, sqlFormatter) {
  const editor = vscode.window.activeTextEditor;
  if (!editor?.selections.length) return;
  const { document } = editor;
  if (document.languageId !== 'java' && !LANGUAGES.includes(document.languageId)) {
    return vscode.commands.executeCommand('editor.action.reindentselectedlines');
  }
  const source = document.getText();
  if (Buffer.byteLength(source) > maxSourceBytes) return;
  const version = document.version;
  const selections = [...editor.selections];
  const tabSize = Number(editor.options.tabSize);
  const insertSpaces = editor.options.insertSpaces !== false;
  if (!Number.isSafeInteger(tabSize) || tabSize < 1 || tabSize > 16) return;

  let changes, reason;
  try {
    if (document.languageId === 'java') {
      const { answer: edits, failure } = await askEditor(document.uri, ['textDocument/formatting', 'textDocument/rangeFormatting'],
        () => vscode.commands.executeCommand('vscode.executeFormatDocumentProvider', document.uri, { tabSize, insertSpaces }));
      // Without an engine there is no layout to take the indentation from, which is not the same as nothing to change.
      reason = edits?.length ? undefined : failure ?? await missingEngine(vscode, true);
      changes = reason ? [] : javaIndentation(source, formattedSource(document, source, edits));
    } else {
      // Statements that cannot be read keep the lines that they have.
      changes = sqlFormatter.lay(document, source, editor.options, { isIndent: true }).edits;
    }
  } catch {
    // Ambiguous quoting, unfinished programs, and changed formatter inputs have no reliable indentation plan.
    return;
  }

  if (vscode.window.activeTextEditor !== editor || document.isClosed || document.version !== version ||
      selections.length !== editor.selections.length ||
      !selections.every((selection, index) => selection.isEqual(editor.selections[index]))) return;
  if (reason) return vscode.commands.executeCommand('rocketbrain.desktop.refactoring.hint', { message: reason });
  const selected = changes.filter(change => {
    const { line } = document.positionAt(change.start);
    return selections.some(selection => line >= selection.start.line &&
      (line < selection.end.line || line === selection.end.line && (selection.end.character > 0 || selection.isEmpty)));
  });
  if (selected.length) {
    return editor.edit(builder => {
      for (const { start, end, text } of selected) {
        builder.replace(new vscode.Range(document.positionAt(start), document.positionAt(end)), text);
      }
    }, { undoStopBefore: true, undoStopAfter: true });
  }
}

module.exports = { javaIndentation, reindentEditorLines };
