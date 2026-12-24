'use strict';

// Java typed in an editor of Code OSS with its suggestion list open (suggest-list-page.js), the real providers of the commands and of the
// postfix templates behind it. The extension side stays the same for the whole text, as in the app: it hears of the letters, the caret and
// the requests one after the other, a moment later when `lag` says so. Each provider is asked for itself, because the list asks only some
// of them again. The Java engine and the compiler are stand-ins that take as long as the test says.

const { Selection, commandEditor } = require('./java-command-editor.js');
const { Position } = require('./fake-document.js');
const { openEditor } = require('./suggest-list-page.js');

const SNIPPET = 28, EVENT = 10, METHOD = 0, HOW = ['asked', 'sign', 'again'];

/** Has the stand-in of the host tell of the text and the caret, as the host does. count: how many are listening. */
function withEvents(java) {
  const all = new Set(), event = kind => run => { const one = { kind, run }; all.add(one); return { dispose: () => all.delete(one) }; }, tell = (kind, what) => { for (const one of [...all]) if (one.kind === kind && all.has(one)) one.run(what); };
  java.vscode.workspace.onDidChangeTextDocument = event('text'); java.vscode.window.onDidChangeTextEditorSelection = event('caret');
  return {
    count: () => all.size, changed: (document = java.document) => tell('text', { document, contentChanges: [] }),
    /** The caret of the editor at a place, or another selection. */
    moved(active, anchor = active) { java.editor.selection = new Selection(anchor, active); tell('caret', { textEditor: java.editor, selections: java.editor.selections }); }
  };
}

/**
 * list, frame, tick: as openEditor takes them. marked: the text with a "|" at the caret. settings: of the extension, by their whole names.
 * types(before, at): the expressions that end at a place; members(before): the rows of the engine behind a dot; words(word): those at a
 * word, where the engine names packages as well. wait: how long the
 * compiler, the engine and Alt+Enter take, in milliseconds of the clock of the test. isQuick: whether the editor asks by itself at a
 * letter; the app holds that back, so nothing may rely on it.
 */
function openJava(list, frame, marked, tick, { settings = {}, types = () => [], members = () => [], words = () => [], offers = [], wait = {}, lag = 0, isQuick = false } = {}) {
  const pause = time => time ? new Promise(done => { setTimeout(done, time); }) : undefined, asked = [];
  const java = commandEditor(marked, { settings, types: async (...call) => { await pause(wait.types); return types(...call); }, offers: async () => { await pause(wait.offers); return offers; },
    // As in Code OSS, only a list that is open is hidden, and none is asked for while one is.
    run: { hideSuggestWidget: () => { if (isVisible()) page.controller.cancelSuggestWidget(); }, 'editor.action.triggerSuggest': ({ auto } = {}) => { if (!isVisible()) page.controller.triggerSuggest(undefined, auto, undefined); } } }), events = withEvents(java);
  const later = run => { if (lag) setTimeout(run, lag); else run(); }, point = ({ lineNumber, column }) => new Position(lineNumber - 1, column - 1), range = ({ start, end }) => ({ startLineNumber: start.line + 1, startColumn: start.character + 1, endLineNumber: end.line + 1, endColumn: end.character + 1 });
  /** One provider of the extension as the editor sees it. */
  const ours = ({ provider, signs }, who) => ({ _debugDisplayName: who, triggerCharacters: signs, async provideCompletionItems(model, position, context, token) {
    const one = { who, how: HOW[context.triggerKind], at: model.getLineContent(position.lineNumber).slice(0, position.column - 1).trim() }; asked.push(one); await pause(lag);
    const found = await provider.provideCompletionItems(java.document, point(position), token, context); await pause(lag); one.isDone = true; if (!found || token.isCancellationRequested) return undefined;
    return { incomplete: found.isIncomplete === true, suggestions: (found.items ?? found).map(item => ({ label: item.label, kind: item.kind === java.vscode.CompletionItemKind.Snippet ? SNIPPET : EVENT, sortText: item.sortText, filterText: item.filterText, range: range(item.range), insertText: item.insertText.value ?? item.insertText, insertTextRules: item.insertText.value === undefined ? 0 : 4,
      additionalTextEdits: item.additionalTextEdits?.map(edit => ({ range: range(edit.range), text: edit.newText })), command: item.command && { id: item.command.command, title: item.command.title, arguments: item.command.arguments } })) };
  } });
  const engine = { _debugDisplayName: 'engine', triggerCharacters: ['.'], async provideCompletionItems(model, { lineNumber, column }, context) {
    const before = model.getLineContent(lineNumber).slice(0, column - 1), word = /[\p{L}\p{N}_$]*$/u.exec(before)[0], names = before.endsWith(`.${word}`) ? members(before.slice(0, before.length - word.length - 1)) : words(word), one = { who: 'engine', how: HOW[context.triggerKind], at: before.trim() }; asked.push(one); await pause(wait.members); one.isDone = true;
    return { suggestions: names.map(label => ({ label, kind: METHOD, insertText: label, range: { startLineNumber: lineNumber, endLineNumber: lineNumber, startColumn: column - word.length, endColumn: column } })) };
  } };
  const [commands, templates] = java.providers, page = openEditor(list, frame, marked, [engine, ours(commands, 'commands'), ours(templates, 'templates')], tick), { model, controller } = page, { editor } = controller;
  model.onDidChangeContent(() => { const text = model.getValue(); later(() => { java.document.set(text); events.changed(); }); });
  editor.onDidChangeCursorPosition(() => { const at = point(editor.getPosition()); later(() => events.moved(at)); });
  // A template with fields marks them in the text, which an editor hands on to its text model.
  editor.changeDecorations ??= run => model.changeDecorations(run, 1); editor.removeDecorations ??= ids => { model.changeDecorations(access => access.deltaDecorations(ids, []), 1); };
  if (!isQuick) { const { getOption } = editor; editor.getOption = id => id === list.EditorOption.quickSuggestions ? { other: 'off', comments: 'off', strings: 'off' } : getOption(id); }
  // The states of the widget: 0 hidden, 1 loading, 2 "No suggestions", from 3 on the rows are there.
  const state = () => controller.widget.value._state, isVisible = () => state() >= 2;
  return Object.assign(page, {
    java, asked, listeners: events.count,
    /** Keys with a time between them. */
    async keys(signs, gap) { for (const sign of signs) { page.type(sign); await page.pass(gap); } },
    /** The sign before the caret goes away. */
    erase() { const { lineNumber, column } = editor.getPosition(); editor.executeEdits('deleteLeft', [{ range: { startLineNumber: lineNumber, startColumn: column - 1, endLineNumber: lineNumber, endColumn: column }, text: '' }]); },
    /** The rows of the list, or nothing while none is open. */
    listed: () => state() >= 3 ? controller.model._completionModel.items.map(item => item.textLabel) : undefined, isEmpty: () => state() === 2,
    /** Enter on the chosen row, with what its command does in the extension. Answers the text with the caret or the selection in it. */
    async take() {
      const before = page.ran.length; page.accept(); await page.pass(20 + lag); for (const [id, ...rest] of page.ran.slice(before)) await java.vscode.commands.executeCommand(id, ...rest); await page.pass(20 + lag);
      const selection = editor.getSelection(), from = model.getOffsetAt(selection.getStartPosition()), to = model.getOffsetAt(selection.getEndPosition()), text = model.getValue(); return from === to ? `${text.slice(0, from)}|${text.slice(from)}` : `${text.slice(0, from)}[${text.slice(from, to)}]${text.slice(to)}`;
    } });
}

module.exports = { openJava, withEvents };
