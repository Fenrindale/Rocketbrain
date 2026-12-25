'use strict';

// A change of a text and the caret behind it as one step of the window. An extension writes with one message and sets the caret with the
// next: a key that is pressed between the two still finds the caret where it was, so its letter goes to another place than the letters
// behind it, a caret that has moved on is taken back, and after an Undo the selection lies on other code. In the app one command does
// both (desktop/workbench/rocketbrainCompletionKeys.ts), and no key comes in between.

const { isRocketbrainDesktop } = require('./workspace-mode');

const WRITE = 'rocketbrain.desktop.writeStep';

/** The changes of a text without those that touch nothing, from the top to the bottom, and the text that they make. */
function appliedTo(text, changes) {
  const list = changes.filter(({ start, end, text: words }) => end > start || words).sort((a, b) => a.start - b.start || a.end - b.end); let after = '', at = 0;
  for (const change of list) { after += text.slice(at, change.start) + change.text; at = change.end; } return { list, after: after + text.slice(at) };
}
/** The line and the column of a place of a text, both counted from 1. */
function lineAndColumn(text, offset) { let line = 1, from = 0; for (let at; (at = text.indexOf('\n', from)) >= 0 && at < offset; from = at + 1) line++; return [line, offset - from + 1]; }
const isSameText = (a, b) => a === b || a.replaceAll('\r', '') === b.replaceAll('\r', '');
/** The same place in a text that differs in its line ends alone: the editor writes those of the file. */
function sameOffset(text, other, offset) { if (text === other) return offset; const [line, column] = lineAndColumn(text, offset); let from = 0; for (let row = 1; row < line; row++) from = other.indexOf('\n', from) + 1; return from + column - 1; }

/**
 * Writes changes into the text of an editor and sets the caret with them. changes: [{ start, end, text }] with the places in `text`, which
 * the editor had at `version`; when it has another one by now nothing is written. select: what is selected afterwards, [anchor, caret] in
 * the changed text. within: [from, to] in the text before; when the caret has left it meanwhile it stays with the code where it stands, and
 * the change is a step of undo of its own. Without `select` the caret stays with its code as well. isJoined: the change goes into the step of undo
 * before it, also when that has ended. isAfterList: a change closes the list of completion, and the Enter that was meant for the list would break
 * the line, so nothing is written while it is open; the answer comes when it has gone or something was typed. Answers whether it was written.
 */
async function writeStep(vscode, editor, changes, select, { text = editor.document.getText(), version = editor.document.version, within, stopBefore = true, stopAfter = true, isJoined = false, isAfterList = false } = {}) {
  const { document } = editor; if (version === document.version && text !== document.getText()) return false; const { list, after } = appliedTo(text, changes), placed = (source, [start, end]) => [...lineAndColumn(source, start), ...lineAndColumn(source, end)];
  if (isRocketbrainDesktop(vscode)) {
    const isWritten = await vscode.commands.executeCommand(WRITE, String(document.uri), version, { changes: list.map(change => ({ range: placed(text, [change.start, change.end]), text: change.text })), stopBefore, stopAfter, ...isJoined ? { isJoined } : {}, ...isAfterList ? { isAfterList } : {}, ...select ? { select: placed(after, select) } : {}, ...within ? { within: placed(text, within) } : {} });
    // Nothing is said where no editor of the window shows the text.
    if (typeof isWritten === 'boolean') return isWritten;
  }
  if (document.version !== version) return false; const was = editor.selection?.active, range = ({ start, end }) => new vscode.Range(document.positionAt(start), document.positionAt(end));
  if (list.length && !await editor.edit(builder => { for (const change of list) builder.replace(range(change), change.text); }, { undoStopBefore: stopBefore, undoStopAfter: stopAfter })) return false;
  if (!select || !isSameText(document.getText(), after)) return true;
  if (within) {
    // The caret may have gone in between. It still has its old line and column where the editor has not told yet that the code moved.
    const now = editor.selection.active, at = document.offsetAt(now), first = list.find(change => change.end >= within[0]), last = list.findLast(change => change.start <= within[1]), grown = isIn => list.reduce((sum, change) => sum + (isIn(change) ? change.text.length - (change.end - change.start) : 0), 0);
    if ((now.line !== was.line || now.character !== was.character) && (at < Math.min(within[0], first?.start ?? Infinity) + grown(change => change.end < within[0]) || at > Math.max(within[1], last?.end ?? 0) + grown(change => change.start <= within[1]))) return true;
  }
  const point = offset => document.positionAt(sameOffset(after, document.getText(), offset)); editor.selection = new vscode.Selection(point(select[0]), point(select[1])); return true;
}
/**
 * Chooses something in a text that was written in another way, as a change of several files is: only while the text is still `after`, which
 * the places belong to, and the caret where it was found. What was typed since then goes on where it stands.
 */
async function selectIn(vscode, editor, after, select) {
  const text = editor.document.getText(), caret = editor.document.offsetAt(editor.selection.active); return isSameText(text, after) && writeStep(vscode, editor, [], select.map(offset => sameOffset(after, text, offset)), { text, within: [caret, caret] });
}
/**
 * Follows the sign at a place of a document while something is typed before it or behind it. at: where it stands now, undefined once it was
 * taken away. text: the text it belongs to, when the document gets that only now. The sign is there again whenever the document has that text.
 */
function followSign(vscode, document, offset, text) {
  let at = text === undefined || document.getText() === text ? offset : undefined;
  const heard = vscode.workspace.onDidChangeTextDocument(({ document: changed, contentChanges }) => {
    if (changed !== document) return; if (document.getText() === text) { at = offset; return; } const was = at;
    for (const { rangeOffset: from, rangeLength, text: words } of contentChanges) if (at !== undefined && from <= was) at = from + rangeLength <= was ? at + words.length - rangeLength : undefined;
  });
  return { get at() { return at; }, dispose: () => heard.dispose() };
}

module.exports = { WRITE, followSign, selectIn, writeStep };
