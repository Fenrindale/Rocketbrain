'use strict';

// A stand-in for the editor over real files, for the completion, Generate, problems and quick fixes of build files
// (docs/desktop-05770-build-files.md). Documents have undo steps, and what is saved is on the disk.
const fs = require('node:fs');
const path = require('node:path');
const { fileURLToPath, pathToFileURL } = require('node:url');
const { Position } = require('./fake-document');

class Range { constructor(a, b, c, d) { [this.start, this.end] = typeof a === 'number' ? [new Position(a, b), new Position(c, d)] : [a, b]; } }
class Selection extends Range { constructor(anchor, active) { super(anchor, active); this.active = active; this.anchor = anchor; } }
const none = { dispose() {} };
const uriOf = file => ({ scheme: 'file', fsPath: file, path: pathToFileURL(file).pathname, toString: () => pathToFileURL(file).href });

function buildEditor(root, { isTrusted = true, settings = {}, answers = {}, diagnostics = [] } = {}) {
  const documents = [], events = {}, commands = new Map(), calls = [], told = [], completions = [], actions = [], problems = new Map(), saved = [];
  const on = name => run => { (events[name] ??= new Set()).add(run); return { dispose: () => events[name].delete(run) }; }, fire = (name, value) => { for (const run of [...events[name] ?? []]) run(value); };
  function open(file, languageId = path.extname(file).slice(1)) {
    const old = documents.find(item => path.relative(item.uri.fsPath, file) === ''); if (old) return old;
    let text = fs.readFileSync(file, 'utf8'), version = 1, disk = text; const steps = [], uri = uriOf(file);
    const lineStarts = () => { const all = [0]; for (let at = text.indexOf('\n'); at >= 0; at = text.indexOf('\n', at + 1)) all.push(at + 1); return all; };
    const document = { uri, languageId, isClosed: false, get version() { return version; }, get isDirty() { return text !== disk; }, get eol() { return text.includes('\r\n') ? 2 : 1; }, get lineCount() { return lineStarts().length; },
      getText: range => range ? text.slice(document.offsetAt(range.start), document.offsetAt(range.end)) : text, offsetAt: ({ line, character }) => lineStarts()[line] + character,
      positionAt: offset => { const starts = lineStarts(), line = starts.findLastIndex(at => at <= offset); return new Position(line, offset - starts[line]); },
      lineAt: line => { const value = text.split('\n')[line].replace(/\r$/u, ''); return { text: value }; }, async save() { fs.writeFileSync(file, text); disk = text; saved.push(path.basename(file)); return true; },
      /** One step of undo, as an edit of the editor is. */
      change(edits) { steps.push(text); const eol = document.eol === 2 ? '\r\n' : '\n'; for (const { start, end, text: words } of [...edits].sort((a, b) => b.start - a.start || b.end - a.end)) text = text.slice(0, start) + words.replace(/\r\n|\n/gu, eol) + text.slice(end); version++; fire('change', { document, contentChanges: edits }); }, undo() { text = steps.pop(); version++; }, get steps() { return steps.length; } };
    documents.push(document); fire('open', document); return document;
  }
  const vscode = { Position, Range, Selection, env: {}, Uri: { file: uriOf, parse: value => uriOf(fileURLToPath(value)) }, SnippetString: class { constructor(value) { this.value = value; } }, CompletionItem: class { constructor(label, kind) { this.label = label; this.kind = kind; } }, CompletionItemKind: { Property: 9, Module: 8, Value: 11, Variable: 5, Folder: 18, Function: 2, Struct: 21 },
    TextEdit: { replace: (range, newText) => ({ range, newText }) }, Diagnostic: class { constructor(range, message, severity) { Object.assign(this, { range, message, severity }); } }, DiagnosticSeverity: { Error: 0, Warning: 1 }, CodeActionKind: { QuickFix: { value: 'quickfix' } }, CodeActionTriggerKind: { Invoke: 1, Automatic: 2 }, CodeAction: class { constructor(title, kind) { this.title = title; this.kind = kind; } }, ProgressLocation: { Notification: 15 },
    WorkspaceEdit: class { constructor() { this.list = []; } replace(uri, range, text) { this.list.push({ uri, range, text }); } },
    workspace: { isTrusted, workspaceFolders: [{ uri: uriOf(root), name: 'p', index: 0 }], textDocuments: documents, getWorkspaceFolder: uri => path.relative(root, uri.fsPath).startsWith('..') ? undefined : vscode.workspace.workspaceFolders[0], getConfiguration: section => ({ get: (key, usual) => settings[`${section}.${key}`] ?? usual }),
      async openTextDocument(uri) { return open(uri.fsPath); }, onDidOpenTextDocument: on('open'), onDidChangeTextDocument: on('change'), onDidCloseTextDocument: on('close'), onDidGrantWorkspaceTrust: on('trust'), onDidCreateFiles: on('create'),
      async applyEdit(edit) { for (const document of documents) { const own = edit.list.filter(item => String(item.uri) === String(document.uri)); if (own.length) document.change(own.map(({ range, text }) => ({ start: document.offsetAt(range.start), end: document.offsetAt(range.end), text }))); } return true; },
      /** `**` + a name, as the search of the editor answers it. */
      async findFiles(glob, _, most) { const name = glob.replace('**/', ''), found = [], walk = folder => { for (const entry of fs.readdirSync(folder, { withFileTypes: true })) if (entry.isDirectory()) { if (!['target', 'build', '.idea', 'm2', 'g'].includes(entry.name)) walk(path.join(folder, entry.name)); } else if (entry.name === name) found.push(uriOf(path.join(folder, entry.name))); }; walk(root); return found.slice(0, most); } },
    window: { activeTextEditor: undefined, showErrorMessage: message => { told.push(['error', message]); }, showWarningMessage: message => { told.push(['warning', message]); }, showInformationMessage: message => { told.push(['info', message]); }, withProgress: (_, run) => run({}, {}) },
    languages: { registerCompletionItemProvider: (selector, provider, ...triggers) => { completions.push({ selector, provider, triggers }); return none; }, registerCodeActionsProvider: (selector, provider) => { actions.push({ selector, provider }); return none; }, getDiagnostics: () => diagnostics, onDidChangeDiagnostics: on('diagnostics'), createDiagnosticCollection: () => ({ set: (uri, list) => { problems.set(uri.toString(), list); }, delete: uri => { problems.delete(uri.toString()); }, dispose() {} }) },
    commands: { registerCommand: (id, run) => { commands.set(id, run); return { dispose: () => commands.delete(id) }; }, executeCommand: async (id, ...args) => { if (commands.has(id)) return commands.get(id)(...args); calls.push([id, ...args]); return answers[id]?.(...args); } } };
  function show(document, offset = 0) {
    const at = document.positionAt(offset); let selection = new Selection(at, at);
    return vscode.window.activeTextEditor = { document, options: { tabSize: 4, insertSpaces: true }, get selection() { return selection; }, set selection(value) { selection = value; }, async edit(run) { const list = []; run({ replace: (range, text) => list.push({ start: document.offsetAt(range.start), end: document.offsetAt(range.end), text }) }); document.change(list); return true; } };
  }
  return { vscode, open, show, fire, commands, calls, told, completions, actions, problems, saved, documents };
}

module.exports = { buildEditor, uriOf };
