'use strict';

// What stands between the Java engine and the list of Code OSS: our own two steps (completion-list.js, jdt-completion-acceptance.js), and
// what Code OSS and the language client do around them. A row goes to the window as a copy; a question about it is answered with a copy of
// what the extension gives back, text and command with it. The engine answers in the shapes that the real one has for an import: a package
// by its whole name with the star to fill in, a class with its semicolon. Its answers take as long as the test says. A question for a list lets
// it forget the rows of the list before: asked about one of those afterwards it tells nothing that belongs to it, no import either.

const { shapeCompletions } = require('../../src/java/completion-list');
const { jdtCommand, markJdtCompletions, resolveJdtCompletion } = require('../../src/java/jdt-completion-acceptance');
const { openEditor } = require('./suggest-list-page');

class Position { constructor(line, character) { this.line = line; this.character = character; } }
class Range { constructor(start, end) { this.start = start; this.end = end; } }
class SnippetString { constructor(value) { this.value = value; } }
class CompletionItem { constructor(label, kind) { this.label = label; this.kind = kind; } }
class CompletionList { constructor(items, isIncomplete) { this.items = items; this.isIncomplete = isIncomplete; } }
class TextEdit { constructor(range, newText) { this.range = range; this.newText = newText; } static insert(position, text) { return new TextEdit(new Range(position, position), text); } }
const CompletionItemKind = {}; ['Text', 'Method', 'Function', 'Constructor', 'Field', 'Variable', 'Class', 'Interface', 'Module', 'Property', 'Unit', 'Value', 'Enum', 'Keyword', 'Snippet'].forEach((name, index) => { CompletionItemKind[name] = index; CompletionItemKind[index] = name; });
const vscode = { Position, Range, SnippetString, CompletionItem, CompletionList, CompletionItemKind, TextEdit };
/** The numbers of the same kinds in the window. */
const shownKinds = { Method: 0, Class: 5, Interface: 7, Module: 8, Keyword: 17 };

const documentOf = text => ({
  version: 1, languageId: 'java', isClosed: false, uri: { fsPath: 'Lamp.java' }, getText: () => text, positionAt: at => { const lines = text.slice(0, at).split('\n'); return new Position(lines.length - 1, lines.at(-1).length); }, offsetAt: ({ line, character }) => text.split('\n').slice(0, line).reduce((sum, row) => sum + row.length + 1, 0) + character,
  getWordRangeAtPosition({ line, character }) { const row = text.split('\n')[line]; let start = character, end = character; while (/[\w$]/u.test(row[start - 1] ?? '')) start--; while (/[\w$]/u.test(row[end] ?? '')) end++; return start === end ? undefined : new Range(new Position(line, start), new Position(line, end)); }
});

/** The packages and the classes of the engine: { 'java.util': ['List'] }. A class can bring an edit that only the answer to the question about it has. */
const PACKAGES = { java: [], 'java.util': ['ArrayList', 'Formatter', 'LinkedHashMap', 'LinkedList', 'List', 'ListIterator', 'Locale', 'Map', 'Set'], 'java.util.concurrent': ['AbstractExecutorService', 'Future', 'ThreadLocalRandom'], 'java.util.concurrent.atomic': ['AtomicInteger', 'AtomicLong'], 'java.util.concurrent.locks': ['Lock'], 'java.util.logging': ['Level', 'Logger'], 'java.util.regex': ['MatchResult', 'Matcher', 'Pattern', 'PatternSyntaxException'] };
const isPart = (name, typed) => name.toLowerCase().includes(typed.toLowerCase());

/** What the engine proposes at a place of an import, each time as new rows. */
function rowsAt(text, position) {
  const document = documentOf(text), at = document.offsetAt(position), written = /[\w.]*$/u.exec(text.slice(0, at))[0], outer = written.replace(/\w*$/u, ''), typed = written.slice(outer.length), back = count => document.positionAt(at - count);
  const range = start => ({ inserting: new Range(start, position), replacing: new Range(start, position) }), command = () => ({ title: '', command: 'java.completion.onDidSelect', arguments: ['2', '0'] });
  const packages = Object.keys(PACKAGES).filter(name => name.startsWith(outer) && name.includes('.') && isPart(name.slice(outer.length), typed)).map(name => Object.assign(new CompletionItem({ label: name, description: '(package)' }, CompletionItemKind.Module), { detail: `(package) ${name}`, sortText: '999999215', filterText: `${name}.\${0:*};`, insertText: new SnippetString(`${name}.\${0:*};`), range: range(back(written.length)), command: command() }));
  const holder = outer.slice(0, -1), classes = (PACKAGES[holder] ?? []).filter(name => isPart(name, typed)).map(name => Object.assign(new CompletionItem({ label: name, description: holder }, CompletionItemKind.Class), { detail: `${holder}.${name}`, sortText: '999999212', filterText: `${name};`, insertText: new SnippetString(`${name};`), range: range(back(typed.length)), command: command() }));
  return [...packages, ...classes];
}

/**
 * Who is asked for the rows of the list. listing, telling: how long the engine takes for a list and for a question about a row, in ms, as a
 * number or as what gives one for each question. asked: what stood before the caret at each question for a list. edits: what comes with a row
 * by its name and the text, as the engine tells it with the row alone. signs: at which signs the list asks. commands: what stands behind a row, by the name the window has for it.
 */
function engineProvider({ listing = 140, telling = 8, rows = rowsAt, edits = () => undefined, signs = ['.'] } = {}) {
  const taking = value => { const time = typeof value === 'function' ? value() : value; return new Promise(done => { setTimeout(done, time); }); }, shown = new Map(), asked = [], told = [], commands = new Map(); let count = 0, lists = 0;
  const place = ({ start, end }) => ({ startLineNumber: start.line + 1, startColumn: start.character + 1, endLineNumber: end.line + 1, endColumn: end.character + 1 });
  /** A row as it is sent to the window. The window knows a command by a name of its own and runs it with that alone. */
  const sent = item => (item.command && commands.set(`${item.command.command} /${++count}`, item.command), {
    label: item.label, kind: shownKinds[CompletionItemKind[item.kind]] ?? 5, detail: item.detail, documentation: item.documentation, sortText: item.sortText, filterText: item.filterText, insertText: item.insertText.value, insertTextRules: 4,
    additionalTextEdits: item.additionalTextEdits?.map(edit => ({ range: place(edit.range), text: edit.newText })), command: item.command && { id: '_vscode_delegate_cmd', title: '', $ident: `${item.command.command} /${count}`, arguments: [`${item.command.command} /${count}`] },
    range: item.range?.inserting ? { insert: place(item.range.inserting), replace: place(item.range.replacing) } : item.range && place(item.range)
  });
  return {
    asked, told, commands, _debugDisplayName: 'engine', triggerCharacters: signs,
    async provideCompletionItems(model, { lineNumber, column }, _, token) {
      const position = new Position(lineNumber - 1, column - 1), text = model.getValue(), items = rows(text, position), own = ++lists; asked.push(model.getLineContent(lineNumber).slice(0, column - 1)); await taking(listing); if (token.isCancellationRequested) return undefined;
      // The document of the extension has what was typed in the meantime.
      const document = documentOf(model.getValue()), found = shapeCompletions(vscode, document, position, markJdtCompletions(vscode, document, position, { isIncomplete: false, items }));
      const suggestions = found.items.map(item => { const row = sent(item); shown.set(row, { item, text, position, own }); return row; });
      // The extension forgets the rows, and the commands behind them, when the window says so.
      return { incomplete: Boolean(found.isIncomplete), suggestions, dispose() { for (const row of suggestions) { shown.delete(row); if (row.command) commands.delete(row.command.$ident); } } };
    },
    async resolveCompletionItem(row, token) {
      if (!shown.has(row)) return row; const { item, text, position, own: list } = shown.get(row), before = sent(item), isKnown = list === lists;
      const resolved = await resolveJdtCompletion(vscode, item, token, async given => {
        // The engine tells of the row as it has it, which is not what we made of it.
        const name = (given.label.label ?? given.label), own = rows(text, position).find(other => other.label.label === name); await taking(telling); told.push(name); if (token.isCancellationRequested) return null;
        return Object.assign(own, { documentation: `About ${name}`, additionalTextEdits: isKnown ? edits(name, text) : undefined });
      });
      if (!resolved || !shown.has(row)) return row; const { documentation, detail, additionalTextEdits, insertText, insertTextRules, command } = sent(resolved); return Object.assign(row, before, { documentation, detail, additionalTextEdits, insertText, insertTextRules, command });
    }
  };
}

/**
 * The editor of the tests (openEditor) with what a text with places to fill in needs of it, the marks at them, and with keys that only move
 * the caret or that somebody listens for. press: a key goes to who listens, then the editor does its own part of it.
 */
function javaEditor(list, frame, marked, providers, tick, options) {
  let view; const own = { ...list, ViewModel: class extends list.ViewModel { constructor(...given) { super(...given); view = this; } } }, page = openEditor(own, frame, marked, providers, tick, options), { editor, model } = page, keys = new list.Emitter(), blurs = new list.Emitter();
  Object.assign(editor, {
    onDidFocusEditorText: () => ({ dispose() {} }), onDidBlurEditorText: blurs.event, changeDecorations: run => model.changeDecorations(run), removeDecorations: ids => { model.changeDecorations(accessor => { for (const id of ids) accessor.removeDecoration(id); }); }, onKeyDown: keys.event,
    setSelection: range => { view.setSelections('api', [list.Selection.fromPositions({ lineNumber: range.startLineNumber, column: range.startColumn }, { lineNumber: range.endLineNumber, column: range.endColumn })]); }
  });
  return Object.assign(page, { blur: () => blurs.fire(), press(key, { ctrlKey = false, altKey = false, shiftKey = false, does } = {}) {
    keys.fire({ browserEvent: { key, ctrlKey, altKey, shiftKey, metaKey: false } }); if (does) return void does();
    const { lineNumber, column } = editor.getPosition(), end = model.getLineMaxColumn(lineNumber), [down, across] = { ArrowDown: [1, column], ArrowUp: [-1, column], ArrowLeft: [0, Math.max(1, column - 1)], ArrowRight: [0, Math.min(end, column + 1)], End: [0, end] }[key] ?? []; if (down === undefined) throw Error(`The test editor does not know ${key}`);
    const line = Math.min(model.getLineCount(), Math.max(1, lineNumber + down)), to = Math.min(across, model.getLineMaxColumn(line));
    // An arrow key ends the step of undo, as in Code OSS.
    model.pushStackElement(); view.setSelections('keyboard', [new list.Selection(line, to, line, to)], 3);
  } });
}

module.exports = { engineProvider, javaEditor, jdtCommand, rowsAt, vscode };
