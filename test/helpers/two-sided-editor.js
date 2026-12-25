'use strict';

// An editor as it is in the app: the window has the text and the keys, the extension has a copy of the text and the caret, and every message
// between the two takes its time. A key that is pressed while a message is on its way is done with what the window has at that moment. The
// text, its steps of undo, the list and the commands of the window (desktop/workbench/rocketbrainCompletionKeys.ts) are the real ones.

const { javaEditor, vscode: shapes } = require('./java-engine-list');

const { Position, Range } = shapes, compared = (a, b) => a.line - b.line || a.character - b.character;
class Selection extends Range {
  constructor(anchor, active) { const [start, end] = compared(anchor, active) <= 0 ? [anchor, active] : [active, anchor]; super(start, end); Object.assign(this, { anchor, active }); }
  get isEmpty() { return compared(this.start, this.end) === 0; } isEqual(other) { return compared(this.anchor, other.anchor) === 0 && compared(this.active, other.active) === 0; }
}
/** The places of a text as the extension counts them. */
const placesOf = text => ({
  positionAt(offset) { const before = text.slice(0, Math.max(0, offset)), line = before.split('\n').length - 1; return new Position(line, before.length - before.lastIndexOf('\n') - 1); },
  offsetAt({ line, character }) { const rows = text.split('\n'); return line >= rows.length ? text.length : rows.slice(0, line).reduce((sum, row) => sum + row.length + 1, 0) + Math.min(character, rows[line].length); }
});

/**
 * marked: the text with the caret at |. lag: how long a message takes in one direction, in ms. appName: the name of the app; under another
 * name the commands of the window are not there. languageId: the language of the text. more: what else the extension has of the editor's
 * interface, by its parts. pass lets time go by; on registers a command of the window that a test plays.
 */
function twoSides({ list, frame, clock }, marked, { providers = [], lag = 8, appName = 'Rocketbrain', languageId = 'java', editorOptions = { tabSize: 4 }, more = {} } = {}) {
  // The view keeps which end of a selection has the caret.
  let view; const seen = { ...list, ViewModel: class extends list.ViewModel { constructor(...given) { super(...given); view = this; } } };
  const page = javaEditor(seen, frame, marked, providers, clock.tick, { editorOptions, language: languageId }), { editor: window, model } = page, own = new Map(), extension = new Map(), heard = new Set(), isApp = appName === 'Rocketbrain';
  const sent = run => new Promise((done, failed) => { setTimeout(() => { Promise.resolve().then(run).then(value => { setTimeout(() => done(value), lag); }, error => { setTimeout(() => failed(error), lag); }); }, lag); });
  const at = ({ line, character }) => model.validatePosition({ lineNumber: line + 1, column: character + 1 }), placed = ({ start, end }) => new list.Selection(at(start).lineNumber, at(start).column, at(end).lineNumber, at(end).column), told = ({ lineNumber, column }) => new Position(lineNumber - 1, column - 1);
  const chosen = () => { const now = window.getSelection(); return new Selection(told(now.getSelectionStart()), told(now.getPosition())); }, select = ({ anchor, active }) => { window.setSelections([list.Selection.fromPositions(at(anchor), at(active))]); };
  window.popUndoStop = () => { model.popStackElement(); return true; }; window.setSelections = selections => { view.setSelections('api', selections); }; window.setSelection = value => { view.setSelections('api', [value]); }; window.setPosition = ({ lineNumber, column }) => { window.setSelection(new list.Selection(lineNumber, column, lineNumber, column)); };
  const document = { languageId, uri: { scheme: 'file', fsPath: 'C:\\work\\Lamp.java', path: '/c:/work/Lamp.java', toString: () => model.uri.toString() }, isClosed: false, eol: 1, version: model.getVersionId(), text: model.getValue(), get lineCount() { return document.text.split('\n').length; },
    getText: range => range ? document.text.slice(document.offsetAt(range.start), document.offsetAt(range.end)) : document.text, positionAt: offset => placesOf(document.text).positionAt(offset), offsetAt: position => placesOf(document.text).offsetAt(position), lineAt: line => ({ text: document.text.split('\n')[line.line ?? line] }) };
  let selection = chosen();
  model.onDidChangeContent(({ changes: contentChanges }) => { const text = model.getValue(), version = model.getVersionId(); setTimeout(() => { Object.assign(document, { text, version }); for (const run of heard) run({ document, contentChanges }); }, lag); }); window.onDidChangeCursorSelection(() => { const now = chosen(); setTimeout(() => { selection = now; }, lag); });
  const editor = { document, options: { tabSize: editorOptions.tabSize, indentSize: editorOptions.tabSize, insertSpaces: true }, get selection() { return selection; }, set selection(value) { selection = value; void sent(() => select(value)); }, get selections() { return [selection]; }, set selections([value]) { editor.selection = value; }, revealRange() {},
    edit(change, { undoStopBefore = true, undoStopAfter = true } = {}) {
      const { version } = document, edits = []; change({ replace: (range, text) => { edits.push({ range: range.start ? range : new Range(range, range), text }); }, insert: (position, text) => { edits.push({ range: new Range(position, position), text }); }, delete: range => { edits.push({ range, text: '' }); } });
      return sent(() => { if (model.getVersionId() !== version) return false; if (undoStopBefore) window.pushUndoStop(); window.executeEdits('MainThreadTextEditor', edits.map(({ range, text }) => ({ range: placed(range), text, forceMoveMarkers: true }))); if (undoStopAfter) window.pushUndoStop(); return true; });
    } };
  const vscode = { ...shapes, Selection, EndOfLine: { LF: 1, CRLF: 2 }, Uri: { parse: value => ({ toString: () => String(value) }) }, env: { appName }, ...more, window: { activeTextEditor: editor, visibleTextEditors: [editor], showErrorMessage(message) { throw Error(message); }, ...more.window },
    workspace: { isTrusted: true, onDidChangeTextDocument: run => { heard.add(run); return { dispose() { heard.delete(run); } }; }, getConfiguration: () => ({ get: (_, other) => other }), fs: { isWritableFileSystem: () => true }, getWorkspaceFolder: () => ({}), ...more.workspace },
    commands: { registerCommand: (id, run) => { extension.set(id, run); return { dispose() { extension.delete(id); } }; }, executeCommand: async (id, ...given) => { if (extension.has(id)) return extension.get(id)(...given); return sent(() => { if (!own.has(id)) throw Error(`command '${id}' not found`); return own.get(id)(...given); }); } } };
  if (isApp) list.connectCompletionKeys({ editors: { listCodeEditors: () => [window], onCodeEditorAdd: () => ({ dispose() {} }) }, setting: () => undefined, keep() {}, active: () => window, on: (id, _title, run) => { own.set(id, run); } });
  return Object.assign(page, { vscode, document, commands: own, on: (id, run) => { own.set(id, run); },
    /** A command of the extension that a key or a chosen row of the list runs. */
    run: (id, ...given) => sent(() => vscode.commands.executeCommand(id, ...given)),
    /** The text of the window with | at the caret, or « and » around what is selected. */
    shown() { const now = window.getSelection(), text = model.getValue(), [start, end] = [now.getStartPosition(), now.getEndPosition()].map(place => model.getOffsetAt(place)); return start === end ? `${text.slice(0, start)}|${text.slice(start)}` : `${text.slice(0, start)}«${text.slice(start, end)}»${text.slice(end)}`; }
  });
}

module.exports = { Selection, twoSides };
