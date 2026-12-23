'use strict';

const { registerSemanticSpring } = require('../../src/spring/vscode');

const ROOT = 'file:///work/shop';

class Position { constructor(line, character) { Object.assign(this, { line, character }); } }
const before = (left, right) => left.line < right.line || left.line === right.line && left.character <= right.character;
class Range {
  constructor(sl, sc, el, ec) { this.start = new Position(sl, sc); this.end = new Position(el, ec); }
  contains(position) { return before(this.start, position) && before(position, this.end); }
  isEqual(other) { return JSON.stringify([this.start, this.end]) === JSON.stringify([other.start, other.end]); }
  intersection(other) { return before(this.start, other.end) && before(other.start, this.end) ? this : undefined; }
}
class EventEmitter {
  listeners = new Set();
  event = listener => { this.listeners.add(listener); return { dispose: () => this.listeners.delete(listener) }; };
  fire(value) { for (const listener of [...this.listeners]) listener(value); }
  dispose() { this.listeners.clear(); }
}
const uri = value => ({ scheme: value.slice(0, value.indexOf(':')), path: value.replace(/^[a-z-]+:(?:\/\/)?/, ''), fsPath: value.replace(/^[a-z-]+:(?:\/\/)?/, ''), toString: () => value });

/**
 * A project whose folder is `disk` (name -> text), with the real Spring support on top. `searches` and `reads` hold what was asked of the disk.
 * As in the editor a watcher hears of a folder that comes or goes by its own name only, and an open document is told of by its own events.
 */
function springProject(files, { settings = {}, configured = {} } = {}) {
  const disk = new Map(Object.entries(files)), searches = [], reads = [], stats = [], providers = {}, commands = new Map(), errors = [];
  const problems = new Map(), marks = [], documents = [], events = {}, watchers = [], hiddenFolders = new Set();
  const event = name => (events[name] ??= new EventEmitter()).event, disposable = () => ({ dispose() {} });
  const at = name => uri(ROOT + '/' + name), nameOf = value => value.toString().slice(ROOT.length + 1);
  const isFolder = name => [...disk.keys()].some(file => file.startsWith(name + '/')), project = { gate: undefined };
  // A file that was written with another text has another time.
  const times = new Map(), timeOf = name => { const last = times.get(name), text = disk.get(name); if (last?.text !== text) times.set(name, { text, time: (last?.time ?? 0) + 1 }); return times.get(name).time; };
  const vscode = {
    Range, Position, EventEmitter, FileType: { File: 1, Directory: 2, SymbolicLink: 64 },
    Location: class { constructor(uri, range) { Object.assign(this, { uri, range }); } },
    Hover: class { constructor(contents, range) { Object.assign(this, { contents, range }); } },
    MarkdownString: class { value = ''; appendText(text) { this.value += text; } },
    SymbolKind: { Object: 18 }, SymbolInformation: class { constructor(name, kind, container, location) { Object.assign(this, { name, container, location }); } },
    DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2 }, Diagnostic: class { constructor(range, message, severity) { Object.assign(this, { range, message, severity }); } },
    CodeActionKind: { QuickFix: 'quickfix' }, CodeAction: class { constructor(title, kind) { Object.assign(this, { title, kind }); } },
    TreeItem: class { constructor(label, state) { Object.assign(this, { label, state }); } }, TreeItemCollapsibleState: { None: 0, Collapsed: 1 }, ThemeIcon: class {},
    Uri: { parse: uri, file: value => uri('file://' + value.replaceAll('\\', '/')), joinPath: (base, name) => uri(base.toString() + '/' + name), from: item => uri(item.scheme + ':' + item.path) },
    commands: { registerCommand(name, run) { commands.set(name, run); return disposable(); } },
    window: { registerTreeDataProvider(_id, provider) { providers.tree = provider; return disposable(); }, showInformationMessage: async () => {}, showErrorMessage: async message => { errors.push(message); } },
    languages: {
      createDiagnosticCollection: () => ({ clear() { marks.push('clear'); problems.clear(); }, set(file, items) { marks.push('set ' + nameOf(file)); problems.set(nameOf(file), items); },
        delete(file) { marks.push('delete ' + nameOf(file)); problems.delete(nameOf(file)); }, dispose() {} }),
      registerDefinitionProvider(_selector, provider) { providers.definition = provider; return disposable(); },
      registerHoverProvider(_selector, provider) { providers.hover = provider; return disposable(); },
      registerWorkspaceSymbolProvider(provider) { providers.symbols = provider; return disposable(); },
      registerCodeActionsProvider(_selector, provider) { providers.actions = provider; return disposable(); }
    },
    workspace: {
      isTrusted: true, textDocuments: documents, workspaceFolders: [{ uri: uri(ROOT), name: 'shop' }],
      getWorkspaceFolder: value => value.toString() === ROOT || value.toString().startsWith(ROOT + '/') ? vscode.workspace.workspaceFolders[0] : undefined,
      asRelativePath: nameOf, getConfiguration: () => ({ get: (key, fallback) => key in settings ? settings[key] : fallback }),
      async findFiles(pattern, exclude, maximum) {
        searches.push(pattern);
        const leftOut = /^\*\*\/\{(.+)\}\/\*\*$/.exec(exclude)[1].split(',');
        const wanted = pattern === '**/*.java' ? /\.java$/ : pattern === '**/application*.{properties,yml,yaml}' ? /(?:^|\/)application[^/]*\.(?:properties|yml|yaml)$/ : undefined;
        if (!wanted) throw Error('Unexpected search ' + pattern);
        const found = [...disk.keys()].filter(name => wanted.test(name) && !name.split('/').some(part => leftOut.includes(part) || hiddenFolders.has(part))).slice(0, maximum);
        await project.gate;
        return found.map(at);
      },
      fs: {
        async stat(value) {
          const name = nameOf(value); stats.push(name);
          if (disk.has(name)) return { type: 1, size: Buffer.byteLength(disk.get(name)), mtime: timeOf(name), ctime: 0 };
          if (isFolder(name)) return { type: 2, size: 0 };
          throw Error('No such file ' + name);
        },
        async readFile(value) { const name = nameOf(value); reads.push(name); if (!disk.has(name)) throw Error('No such file ' + name); return Buffer.from(disk.get(name)); }
      },
      createFileSystemWatcher(pattern) {
        const accepts = pattern === '**/*' ? () => true : value => /\.(?:java|properties|yml|yaml)$/.test(value.path);
        const item = { create: new EventEmitter(), change: new EventEmitter(), delete: new EventEmitter() };
        const hear = emitter => listener => emitter.event(value => { if (accepts(value)) listener(value); });
        watchers.push(item);
        return { onDidCreate: hear(item.create), onDidChange: hear(item.change), onDidDelete: hear(item.delete), dispose() {} };
      },
      registerTextDocumentContentProvider: disposable,
      ...Object.fromEntries(['onDidChangeTextDocument', 'onDidOpenTextDocument', 'onDidCloseTextDocument', 'onDidSaveTextDocument', 'onDidCreateFiles', 'onDidDeleteFiles', 'onDidRenameFiles', 'onDidChangeWorkspaceFolders', 'onDidChangeConfiguration'].map(name => [name, event(name)]))
    },
    ...configured
  };
  const output = { lines: [], appendLine(line) { this.lines.push(line); } };
  const spring = registerSemanticSpring(vscode, { subscriptions: [] }, output), fire = (name, value) => events[name].fire(value);
  const watched = (what, name) => { for (const item of watchers) item[what].fire(at(name)); };

  Object.assign(project, {
    vscode, spring, output, disk, searches, reads, stats, problems, marks, providers, commands, errors, settings, hiddenFolders, at, nameOf, fire, token: { isCancellationRequested: false },
    /** What was asked of the disk since the last call. */
    asked() { return { searches: searches.splice(0).length, reads: reads.splice(0).sort() }; },
    open(name) {
      let text = disk.get(name);
      const document = { uri: at(name), languageId: name.endsWith('.java') ? 'java' : 'properties', version: 1, isDirty: false, isClosed: false, getText: () => text, lineAt: line => ({ text: text.split('\n')[line] }),
        offsetAt: position => text.split('\n').slice(0, position.line).reduce((sum, line) => sum + line.length + 1, 0) + position.character,
        positionOf(needle, shift = 0) { const index = text.indexOf(needle); if (index < 0) throw Error('Not in the text: ' + needle); const lines = text.slice(0, index + shift).split('\n'); return new Position(lines.length - 1, lines.at(-1).length); },
        edit(next) { text = next; document.version++; document.isDirty = true; fire('onDidChangeTextDocument', { document, contentChanges: [{ text: next }] }); },
        save() { disk.set(name, text); document.isDirty = false; fire('onDidChangeTextDocument', { document, contentChanges: [] }); fire('onDidSaveTextDocument', document); watched('change', name); },
        close() { documents.splice(documents.indexOf(document), 1); document.isClosed = true; fire('onDidCloseTextDocument', document); } };
      documents.push(document); fire('onDidOpenTextDocument', document);
      return document;
    },
    /** What another program does to the disk. The names of a folder are told of by the folder alone. */
    outside: {
      write(name, text) { const isNew = !disk.has(name); disk.set(name, text); watched(isNew ? 'create' : 'change', name); },
      remove(name) { for (const file of [...disk.keys()]) if (file === name || file.startsWith(name + '/')) disk.delete(file); watched('delete', name); },
      move(from, to) { move(from, to); watched('create', to); watched('delete', from); },
      moveIn(folder, files) { for (const [name, text] of Object.entries(files)) disk.set(folder + '/' + name, text); watched('create', folder); }
    },
    /** What the app itself does: its own event first, the watcher later. */
    inside: {
      create(name, text) { disk.set(name, text); fire('onDidCreateFiles', { files: [at(name)] }); },
      remove(name) { for (const file of [...disk.keys()]) if (file === name || file.startsWith(name + '/')) disk.delete(file); fire('onDidDeleteFiles', { files: [at(name)] }); },
      rename(from, to) { move(from, to); fire('onDidRenameFiles', { files: [{ oldUri: at(from), newUri: at(to) }] }); }
    },
    dispose() { spring.dispose(); }
  });
  function move(from, to) { for (const [file, text] of [...disk]) if (file === from || file.startsWith(from + '/')) { disk.delete(file); disk.set(to + file.slice(from.length), text); } }
  return project;
}

module.exports = { springProject, Range, EventEmitter };
