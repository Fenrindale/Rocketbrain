'use strict';

// The commands of the editor that ask the registered providers of a document, over an editor of engine-wire.js. As in Code OSS an error of a
// provider is dropped: who asked gets the answer of the next provider, or nothing.

const path = require('node:path');

const TOKEN = { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) };

/**
 * `run`: what other commands do, by their names. It answers what was said at the caret ([message], [places]) and gives documents what the
 * project commands use: they are edited by applyEdit, and saved says which of them were saved.
 */
function askingCommands({ vscode, providers }, { run = {} } = {}) {
  const said = [], saved = [], documents = [], documentOf = uri => documents.find(item => String(item.uri) === String(uri));
  Object.assign(vscode, { EndOfLine: { LF: 1, CRLF: 2 }, FileType: { File: 1, Directory: 2, SymbolicLink: 64 }, TextEdit: class { constructor(range, newText) { Object.assign(this, { range, newText }); } },
    Location: class { constructor(uri, range) { Object.assign(this, { uri, range }); } }, WorkspaceEdit: class { changes = []; set(uri, edits) { this.changes.push([uri, edits]); } } });
  Object.assign(vscode.workspace, { isTrusted: true, fs: { stat: async uri => ({ size: documentOf(uri).text.length }), readDirectory: async uri => documents.filter(item => path.dirname(item.uri.fsPath) === uri.fsPath).map(item => [path.basename(item.uri.fsPath), 1]) },
    openTextDocument: async uri => documentOf(uri), applyEdit: async ({ changes }) => { for (const [uri, edits] of changes) { const document = documentOf(uri); for (const { newText } of edits) document.text = newText; document.isDirty = true; } return true; } });
  vscode.window.withProgress = (_, work) => work(); vscode.Uri.joinPath = (uri, name) => documentOf(vscode.Uri.file(path.join(uri.fsPath, name))).uri;
  /** Every provider of the document's language in turn, the newest first, until one has something. */
  const first = async (kind, uri, ask) => { for (const [selector, provider] of (providers[kind] ?? []).toReversed()) { if (!vscode.languages.match(selector, documentOf(uri))) continue; const found = await Promise.resolve().then(() => ask(provider)).catch(() => undefined); if (found?.length) return found; } return undefined; };
  const commands = {
    setContext() {},
    'vscode.executeFormatDocumentProvider': (uri, options) => first('registerDocumentFormattingEditProvider', uri, provider => provider.provideDocumentFormattingEdits(documentOf(uri), options, TOKEN)),
    'vscode.executeDefinitionProvider': async (uri, position) => await first('registerDefinitionProvider', uri, provider => provider.provideDefinition(documentOf(uri), position, TOKEN)) ?? [],
    'vscode.executeReferenceProvider': async (uri, position) => await first('registerReferenceProvider', uri, provider => provider.provideReferences(documentOf(uri), position, { includeDeclaration: true }, TOKEN)) ?? [],
    'vscode.executeCodeActionProvider': async (uri, range, kind, count) => {
      const list = [], asked = providers.registerCodeActionsProvider ?? []; for (const [, provider] of asked) for (const action of await Promise.resolve(provider.provideCodeActions(documentOf(uri), range, { diagnostics: [], only: new vscode.CodeActionKind(kind), triggerKind: 1 }, TOKEN)).catch(() => []) ?? []) list.push([provider, action]);
      for (const [provider, action] of list.slice(0, count)) if (!action.edit) await Promise.resolve(provider.resolveCodeAction?.(action, TOKEN)).then(found => { if (found?.edit) action.edit = found.edit; }, () => {}); return list.map(([, action]) => action);
    },
    'editor.action.goToLocations': (uri, position, locations, how, message) => { said.push(locations.length ? locations : message); }, 'editor.action.peekLocations': (uri, position, locations) => { said.push(locations); }, ...run
  };
  vscode.commands.executeCommand = async (id, ...args) => { if (!Object.hasOwn(commands, id)) throw Error(`There is no command ${id}.`); return commands[id](...args); };
  /** The rows of the project commands and the documents want an address of the whole kind, with an empty host. */
  return { said, saved, add(document) { document.uri.authority = ''; document.eol = 1; document.lineCount = document.text.split('\n').length; document.lineAt = line => ({ text: document.text.split('\n')[line] }); document.save = async () => { document.isDirty = false; saved.push(path.basename(document.uri.fsPath)); return true; }; documents.push(document); return document; } };
}

module.exports = { TOKEN, askingCommands };
