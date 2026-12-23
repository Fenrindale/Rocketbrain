'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { fileURLToPath } = require('node:url');
const { countedDisk } = require('./counted-disk');
const { springProject } = require('./spring-project');
const { contained } = require('../../src/project-files');

const NEVER = { isCancellationRequested: false };

/**
 * An editor over a real folder with `files` (name -> text), for the tests that count what is asked of the disk. asked() answers the searches, the
 * questions about files and the read files since the last call. open(name) answers a document whose text can be changed, saved and closed. What disk
 * and app do is done by another program and by the editor itself. gate: what each search waits for; watching: how many watchers there are.
 */
function countedEditor(t, files, { isWatched = true, settings = {} } = {}) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-counted-'))); t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const [name, text] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true }); fs.writeFileSync(path.join(root, name), text); }
  const view = countedDisk(root, { isWatched }), { workspace: folders, at, uri, on, fire } = view, documents = [], commands = new Map(), counted = { searches: [], stats: [], reads: [] };
  // The Spring support has its own stand-in for the rest of the editor.
  const spring = springProject({}); spring.dispose();
  const { providers } = spring, nameOf = item => path.relative(root, item.fsPath).replaceAll('\\', '/'), folderOf = item => folders.workspaceFolders.find(folder => item.scheme === 'file' && contained(folder.uri.fsPath, item.fsPath));
  const editor = { root, at, uri, fire, disk: view.disk, app: view.app, providers, commands, settings, folders, watching: 0, gate: undefined };
  const isLeftOut = (name, exclude) => { const names = String(exclude ?? '').split(/[{},/]+/u).filter(part => part && part !== '**'); return name.split('/').some(part => names.includes(part)); };
  editor.vscode = { ...spring.vscode, CompletionItemKind: { Property: 9 }, CompletionItem: class { constructor(label, kind) { Object.assign(this, { label, kind }); } }, SymbolKind: { Class: 4, Method: 5, Object: 18 },
    SymbolInformation: class { constructor(name, kind, containerName, location) { Object.assign(this, { name, kind, containerName, location }); } }, RelativePattern: class { constructor(base, pattern) { Object.assign(this, { base: base.fsPath, pattern }); } }, CancellationTokenSource: class { token = { isCancellationRequested: false }; cancel() { this.token.isCancellationRequested = true; } dispose() {} },
    Disposable: { from: (...items) => ({ dispose() { for (const item of items) item.dispose(); } }) }, extensions: { all: [] },
    Uri: { ...spring.vscode.Uri, parse: value => uri(fileURLToPath(value)), file: uri },
    commands: { getCommands: async () => [], registerCommand(id, run) { commands.set(id, run); return { dispose: () => commands.delete(id) }; },
      async executeCommand(id, ...args) { if (id === 'vscode.executeWorkspaceSymbolProvider') return providers.symbols?.provideWorkspaceSymbols(args[0], NEVER) ?? []; if (!commands.has(id)) throw Error(`Unknown command ${id}`); return commands.get(id)(...args); } },
    window: { ...spring.vscode.window, onDidChangeActiveTextEditor: on('active'), showQuickPick: async items => { editor.picks = items; }, showTextDocument: async (item, options) => { editor.shown = { name: nameOf(item), options }; } },
    languages: { ...spring.vscode.languages, registerCompletionItemProvider(_selector, provider) { providers.completion = provider; return { dispose() {} }; } },
    workspace: { ...folders, isTrusted: true, textDocuments: documents, getWorkspaceFolder: folderOf, asRelativePath: nameOf, registerTextDocumentContentProvider: () => ({ dispose() {} }),
      get workspaceFolders() { return folders.workspaceFolders; },
      openTextDocument: async item => documents.find(document => document.uri.toString() === item.toString()) ?? editor.open(nameOf(item)),
      getConfiguration: section => ({ get: (key, fallback) => settings[`${section}.${key}`] ?? fallback }),
      async findFiles(include, exclude, most) {
        counted.searches.push(include.pattern ?? include); const hidden = Object.keys(settings['files.exclude'] ?? {}).join(','), found = await folders.findFiles(include, null);
        const kept = found.filter(item => !isLeftOut(nameOf(item), exclude) && !isLeftOut(nameOf(item), hidden)).slice(0, most); await editor.gate; return kept;
      },
      fs: {
        async stat(item) { counted.stats.push(nameOf(item)); const about = await fs.promises.stat(item.fsPath); return { type: about.isDirectory() ? 2 : 1, size: about.size, mtime: about.mtimeMs }; },
        async readFile(item) { counted.reads.push(nameOf(item)); return fs.promises.readFile(item.fsPath); }
      },
      ...folders.createFileSystemWatcher && { createFileSystemWatcher(...args) { const watcher = folders.createFileSystemWatcher(...args); editor.watching++; return { ...watcher, dispose() { editor.watching--; } }; } },
      onDidChangeTextDocument: on('edited'), onDidOpenTextDocument: on('opened'), onDidSaveTextDocument: on('saved'), onDidCloseTextDocument: on('closed') } };
  editor.asked = () => ({ searches: counted.searches.splice(0), stats: counted.stats.splice(0).sort(), reads: counted.reads.splice(0).sort() });
  editor.open = name => {
    let text = fs.readFileSync(at(name), 'utf8'), version = 1;
    const document = { uri: { ...uri(at(name)), with: ({ path: other }) => uri(path.normalize(other)) }, languageId: /\.java$/u.test(name) ? 'java' : 'properties', get version() { return version; }, getText: () => text, lineAt: line => ({ text: text.split('\n')[line] }),
      edit(next) { text = next; version++; fire('edited', { document, contentChanges: [{ text }] }); },
      save() { fs.writeFileSync(at(name), text); fire('saved', document); },
      close() { documents.splice(documents.indexOf(document), 1); fire('closed', document); } };
    documents.push(document); fire('opened', document); return document;
  };
  return editor;
}

module.exports = { countedEditor, NEVER };
