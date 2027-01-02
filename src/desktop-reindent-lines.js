'use strict';

const { lexJava } = require('./spring/java');
const { LANGUAGES } = require('./db/sql-code-style');
const { codeOf } = require('./java/closing-keys');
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

/** The indentation of every line where nothing but blanks differs, those of comments included. The lines of a text block are left out: with one of them alone its value would change. */
function lineIndentation(source, formatted) {
  if (source.replace(/\s+/gu, '') !== formatted.replace(/\s+/gu, '')) return undefined;
  const places = []; for (let at = 0; at < formatted.length; at++) if (/\S/u.test(formatted[at])) places.push(at);
  const blocks = codeOf(source).filter(token => token.kind === 'text'), changes = []; let seen = 0, start = 0;
  for (const line of source.split('\n')) {
    const words = line.replace(/\s+/gu, '').length, own = /^[ \t]*/u.exec(line)[0], replacement = words && prefix(formatted, places[seen]), at = start + own.length;
    if (replacement && !blocks.some(block => block.start < at && at < block.end)) { const text = formatted.slice(replacement.start, replacement.end); if (text !== own) changes.push({ start, end: at, text }); }
    seen += words; start += line.length + 1;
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

/** The changes that give every line of a document the indentation of its layout: { changes, reason }. reason: why there is no layout to take it from. */
async function indentation(vscode, sqlFormatter, document, source, options) {
  // Statements that cannot be read keep the lines that they have.
  if (document.languageId !== 'java') return { changes: sqlFormatter.lay(document, source, options, { isIndent: true }).edits };
  const { tabSize, indentSize, insertSpaces } = options, step = Number.isInteger(indentSize) ? indentSize : Number(tabSize);
  const { answer: edits, failure, isAnswered } = await askEditor(document.uri, ['textDocument/formatting', 'textDocument/rangeFormatting'],
    () => vscode.commands.executeCommand('vscode.executeFormatDocumentProvider', document.uri, { tabSize: step, insertSpaces: insertSpaces !== false, isIndentOnly: true }));
  // Without an engine there is no layout to take the indentation from, which is not the same as nothing to change.
  const reason = edits?.length ? undefined : failure ?? (isAnswered ? undefined : await missingEngine(vscode, true));
  const formatted = formattedSource(document, source, edits); return { reason, changes: reason ? [] : lineIndentation(source, formatted) ?? javaIndentation(source, formatted) };
}

/**
 * What the window asks for behind a paste (desktop/workbench/rocketbrainSmartKeys.ts): the indentation of the lines from and to, the numbers of
 * the editor, or with isWhole the layout of what was pasted, from the column start to the column end. It answers { line, column, endLine, endColumn,
 * text } and changes nothing, so that the window can make one step of it with the paste.
 */
async function pasteLayout(vscode, sqlFormatter, { uri, version, from, to, start, end, isWhole } = {}) {
  const document = vscode.workspace.textDocuments.find(item => !item.isClosed && String(item.uri) === uri), isOwn = document?.languageId === 'java' || LANGUAGES.includes(document?.languageId);
  if (!document || document.version !== version || ![from, to, start, end].every(Number.isInteger) || !isWhole && !isOwn) return [];
  const source = document.getText(); if (Buffer.byteLength(source) > maxSourceBytes) return [];
  const own = vscode.window.visibleTextEditors?.find(editor => editor.document === document)?.options ?? {}, tabSize = Number(own.tabSize) || 4, options = { ...own, tabSize, insertSpaces: own.insertSpaces !== false };
  const row = (range, text) => ({ line: range.start.line + 1, column: range.start.character + 1, endLine: range.end.line + 1, endColumn: range.end.character + 1, text });
  if (isWhole) {
    const edits = await vscode.commands.executeCommand('vscode.executeFormatRangeProvider', document.uri, new vscode.Range(from - 1, start - 1, to - 1, end - 1), { tabSize, insertSpaces: options.insertSpaces });
    return document.version === version && Array.isArray(edits) ? edits.filter(edit => edit.range && typeof edit.newText === 'string' && edit.newEol === undefined).map(edit => row(edit.range, edit.newText)) : [];
  }
  const { changes } = await indentation(vscode, sqlFormatter, document, source, options); if (document.version !== version) return [];
  // The line in which the paste began with code before it is not one of the pasted lines, and neither is the one behind a last line break.
  const first = document.lineAt(from - 1).text.slice(0, start - 1).trim() ? from + 1 : from, last = end === 1 && to > from ? to - 1 : to;
  return changes.map(change => row(new vscode.Range(document.positionAt(change.start), document.positionAt(change.end)), change.text)).filter(({ line }) => line >= first && line <= last);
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
  if (!Number.isSafeInteger(tabSize) || tabSize < 1 || tabSize > 16) return;

  let changes, reason;
  try {
    ({ changes, reason } = await indentation(vscode, sqlFormatter, document, source, editor.options));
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

module.exports = { javaIndentation, lineIndentation, pasteLayout, reindentEditorLines };
