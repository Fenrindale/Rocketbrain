'use strict';

// Lists that Ctrl+Space opens in the editor and the list of Code OSS (suggest-list-page.js), with the keys of rocketbrainCompletionKeys.ts over
// them: the real completion of SQL, and the rows of a Java engine as src/java/completion-list.js answers them. Every answer comes as late as
// the test wants it.

const { registerSqlSuggestions } = require('../../src/db/sql-suggest-vscode');
const { completionOptions, shapeCompletions } = require('../../src/java/completion-list');
const { completionPlace } = require('../../src/java/completion-order');
const { Position, Range, fakeDocument } = require('./fake-document');

Position.prototype.translate ??= function (lines, characters) { return new Position(this.line + lines, this.character + characters); };
const none = { dispose() {} }, CompletionItemKind = {}; ['Method', 'Function', 'Constructor', 'Field', 'Variable', 'Class', 'Struct', 'Interface', 'Module', 'Property', 'Event', 'Operator', 'Unit', 'Value', 'Constant', 'Enum', 'EnumMember', 'Keyword', 'Text', 'Color', 'File', 'Reference'].forEach((name, index) => { CompletionItemKind[name] = index; CompletionItemKind[index] = name; });
const host = settings => ({ Position, Range, CompletionItemKind, SnippetString: class { constructor(value) { this.value = value; } }, CompletionItem: class { constructor(label, kind) { this.label = label; this.kind = kind; } }, CompletionList: class { constructor(items, isIncomplete) { this.items = items; this.isIncomplete = isIncomplete; } },
  workspace: { getConfiguration: section => ({ get: (key, fallback) => settings[`${section}.${key}`] ?? fallback }) }, languages: { registerCompletionItemProvider: () => none }, commands: { registerCommand: () => none } });

/** What a provider of the extension answers, as the editor gets it. asked has the line before the caret of every question. */
function provider(name, answer, { late = 0, asked = [] }) {
  const range = ({ start, end }) => ({ startLineNumber: start.line + 1, startColumn: start.character + 1, endLineNumber: end.line + 1, endColumn: end.character + 1 });
  return { _debugDisplayName: name, triggerCharacters: ['.'], async provideCompletionItems(model, { lineNumber, column }) {
    asked.push(model.getLineContent(lineNumber).slice(0, column - 1).trim()); const found = await answer(fakeDocument(model.getValue()), new Position(lineNumber - 1, column - 1)); if (late) await new Promise(done => { setTimeout(done, late); });
    return { incomplete: found.isIncomplete, suggestions: found.items.map(({ label, kind, sortText, filterText, insertText, range: { inserting, replacing } }) => ({ label, kind, sortText, filterText, insertText: insertText.value ?? insertText, insertTextRules: insertText.value === undefined ? 0 : 4, range: { insert: range(inserting), replace: range(replacing) } })) };
  } };
}

/** The completion of SQL over some tables: { name: [columns] }. */
function sqlRows(tables, options = {}) {
  const catalog = { dialect: 'sqlite', database: 'main', views: [], tables: Object.entries(tables).map(([name, columns]) => ({ name, columns: columns.map(column => ({ name: column, type: 'integer' })) })) };
  return provider('sql', registerSqlSuggestions(host({}), { dialectOf: () => 'sqlite', catalogOf: () => catalog }).provideCompletionItems, options);
}

/** An engine that knows these variables, and names these classes from the first letter on. It answers whatever has the letters in it in any case, and isIncomplete says how. */
function javaRows({ variables = [], classes = [], settings = {}, isIncomplete = false, ...options }) {
  const vscode = host(settings); return provider('engine', (document, position) => {
    const text = document.getText(), offset = document.offsetAt(position), { start, prefix } = completionPlace(text, offset), place = new Range(document.positionAt(start), position), fits = name => { let at = 0; for (const letter of name.toLowerCase()) if (letter === prefix[at]?.toLowerCase()) at++; return at >= prefix.length; };
    const item = (name, kind, number) => Object.assign(new vscode.CompletionItem({ label: name, description: kind === 'Class' ? 'demo' : 'int' }, CompletionItemKind[kind]), { detail: kind === 'Class' ? `demo.${name}` : `${name} : int`, sortText: number, insertText: new vscode.SnippetString(name), range: { inserting: place, replacing: place } });
    return shapeCompletions(vscode, document, position, { isIncomplete, items: [...variables.filter(fits).map(name => item(name, 'Variable', '999999161')), ...prefix ? classes.filter(fits).map(name => item(name, 'Class', '999999164')) : []] }, completionOptions(vscode));
  }, options);
}

/** The keys of the completion popup over a page of openEditor. */
function withKeys(list, page, settings = {}) {
  page.editor.removeDecorations = () => {}; page.editor.changeDecorations = run => page.model.changeDecorations(run);
  list.connectCompletionKeys({ editors: { listCodeEditors: () => [page.editor], onCodeEditorAdd: () => none }, setting: key => settings[key], keep() {}, active: () => page.editor }); return page;
}

module.exports = { javaRows, sqlRows, withKeys };
