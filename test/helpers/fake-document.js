'use strict';

// A text document and the parts of the extension API that work on it.

class Position {
  constructor(line, character) { this.line = line; this.character = character; }
  isBefore(other) { return this.line < other.line || this.line === other.line && this.character < other.character; }
  isEqual(other) { return this.line === other.line && this.character === other.character; }
  isBeforeOrEqual(other) { return !other.isBefore(this); }
  isAfterOrEqual(other) { return !this.isBefore(other); }
}
class Range { constructor(start, end) { this.start = start; this.end = end; } }

/** Its text can be set. */
function fakeDocument(text, { languageId = 'java', path = '/p/A.java' } = {}) {
  let version = 1; const uri = { scheme: 'file', path, fsPath: path, toString: () => `file://${path}` };
  return { uri, languageId, isClosed: false, get version() { return version; }, set(value) { if (value !== text) { text = value; version++; } }, get eol() { return text.includes('\r\n') ? 2 : 1; }, getText: () => text,
    offsetAt: ({ line, character }) => text.split('\n').slice(0, line).reduce((sum, item) => sum + item.length + 1, 0) + character, positionAt: offset => { const before = text.slice(0, offset).split('\n'); return new Position(before.length - 1, before.at(-1).length); },
    lineAt: line => { const value = text.split('\n')[line].replace(/\r$/u, ''); return { text: value, isEmptyOrWhitespace: !value.trim() }; } };
}

/** settings: what getConfiguration answers, by its whole name. run: the commands that aren't registered here. */
function fakeVscode(document, { settings = {}, run = () => undefined, options = { tabSize: 4, insertSpaces: true } } = {}) {
  const commands = new Map(), providers = [], listeners = [], none = { dispose() {} }, editor = { document, options };
  const vscode = { Position, Range, SnippetString: class { constructor(value) { this.value = value; } }, CompletionItem: class { constructor(label, kind) { this.label = label; this.kind = kind; } }, CompletionItemKind: { Snippet: 26 }, TextEdit: { replace: (range, newText) => ({ range, newText }) },
    workspace: { textDocuments: [document], getWorkspaceFolder: () => undefined, onDidChangeConfiguration: listener => { listeners.push(listener); return none; }, getConfiguration: section => ({ get: (key, fallback) => settings[`${section}.${key}`] ?? fallback }) },
    window: { activeTextEditor: editor, visibleTextEditors: [editor], showErrorMessage: message => { throw Error(message); } }, env: {},
    languages: { registerCompletionItemProvider: (selector, provider) => { providers.push([selector, provider]); return none; } },
    commands: { registerCommand: (id, command) => { commands.set(id, command); return none; }, executeCommand: async (id, ...args) => commands.has(id) ? commands.get(id)(...args) : run(id, ...args) } };
  return { vscode, commands, providers, set: next => { Object.assign(settings, next); for (const listener of listeners) listener({ affectsConfiguration: key => key in next }); } };
}

module.exports = { Position, Range, fakeDocument, fakeVscode };
