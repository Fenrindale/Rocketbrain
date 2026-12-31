'use strict';

// The real src/java/index.js, or another module that has a language client, with the real vscode-languageclient, between a stand-in editor
// and a peer in memory that takes the place of the engine: it keeps what reaches it and answers what a test tells it. No engine runs.

const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const { PassThrough } = require('node:stream');
const { pathToFileURL, fileURLToPath } = require('node:url');
const vm = require('node:vm');

/** Taken from the protocol, which needs no editor. */
const protocol = Module.createRequire(require.resolve('vscode-languageclient/node'))('vscode-languageserver-protocol/node');
/** What the engine answers with when it fails. */
const failure = (code, message, data) => new protocol.ResponseError(code, message, data);
const pause = time => new Promise(resolve => setTimeout(resolve, time));

/** Just enough of the editor for the library to start, keep documents in step and register its features. */
function createEditor() {
  class Disposable { constructor(run) { this.run = run; } dispose() { this.run?.(); this.run = undefined; } }
  class EventEmitter {
    listeners = new Set();
    event = (listener, self) => { const entry = self ? listener.bind(self) : listener; this.listeners.add(entry); return new Disposable(() => this.listeners.delete(entry)); };
    fire(value) { for (const listener of [...this.listeners]) listener(value); }
    dispose() { this.listeners.clear(); }
  }
  class Uri {
    constructor(text) { const url = new URL(text); Object.assign(this, { text: url.href, scheme: url.protocol.slice(0, -1), authority: url.host, path: decodeURIComponent(url.pathname), query: '', fragment: '' }); }
    get fsPath() { return this.scheme === 'file' ? fileURLToPath(this.text) : this.path; }
    toString() { return this.text; }
    static parse(text) { return new Uri(text); }
    static file(file) { return new Uri(pathToFileURL(file).href); }
  }
  class Position { constructor(line, character) { Object.assign(this, { line, character }); } }
  class Range { constructor(...at) { [this.start, this.end] = at.length === 4 ? [new Position(at[0], at[1]), new Position(at[2], at[3])] : at; } }
  class Diagnostic { constructor(range, message, severity = 0) { Object.assign(this, { range, message, severity }); } }
  class CancellationError extends Error {}
  class CancellationTokenSource {
    constructor() { const heard = new EventEmitter(); this.token = { isCancellationRequested: false, onCancellationRequested: heard.event }; this.cancel = () => { this.token.isCancellationRequested = true; heard.fire(); }; }
    dispose() {}
  }
  class CodeActionKind { constructor(value) { this.value = value; } append(part) { return new CodeActionKind(`${this.value}.${part}`); } }
  for (const name of ['Empty', 'QuickFix', 'Refactor', 'RefactorExtract', 'RefactorInline', 'RefactorMove', 'RefactorRewrite', 'Source', 'SourceOrganizeImports', 'SourceFixAll', 'Notebook']) CodeActionKind[name] = new CodeActionKind(name);

  const shown = [], status = [], lines = [], providers = {}, events = {}, documents = [], watchers = [], commands = {};
  const event = name => (events[name] ??= new EventEmitter()), nothing = () => new Disposable();
  const message = level => (text, ...buttons) => { shown.push({ level, text: String(text), buttons: buttons.map(item => item?.title ?? item) }); return new Promise(() => {}); };
  const output = { name: 'Rocketbrain Java', logLevel: 3, onDidChangeLogLevel: event('level').event, show() {}, dispose() {}, ...Object.fromEntries(['trace', 'debug', 'info', 'warn', 'error', 'appendLine'].map(level => [level, text => lines.push(String(text))])) };
  // What nothing here spells out: an event that never comes, a registration that is remembered, a class or a list of numbers.
  const part = own => new Proxy(own, { get: (target, key) => key in target || typeof key === 'symbol' ? target[key] : (target[key] = /^(?:register|create)/u.test(key) ? (...values) => { (providers[key] ??= []).push(values); return nothing(); } : /^on[A-Z]/u.test(key) ? event(key).event : undefined) });
  const some = name => new Proxy(class { constructor(...values) { this.values = values; } }, { get: (target, key) => key in target || typeof key === 'symbol' ? target[key] : `${name}.${key}` });
  const settings = { enabled: true, javaHome: 'C:\\jdk', serverPath: 'C:\\jdtls' };
  const vscode = new Proxy({
    version: '1.143.1', env: { appName: 'Editor', language: 'en' }, Disposable, EventEmitter, Uri, Position, Range, Diagnostic, DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2, Hint: 3 }, CancellationError, CancellationTokenSource, CodeActionKind,
    StatusBarAlignment: { Left: 1, Right: 2 }, LogLevel: { Off: 0, Trace: 1, Debug: 2, Info: 3, Warning: 4, Error: 5 },
    workspace: part({ isTrusted: true, workspaceFolders: undefined, notebookDocuments: [], getWorkspaceFolder: () => ({}),
      get textDocuments() { return documents.filter(item => !item.isClosed); },
      getConfiguration: () => ({ get: (key, fallback) => settings[key] ?? fallback, has: () => false, inspect: () => undefined }),
      createFileSystemWatcher(pattern) { const watcher = { pattern, dispose() {} }; for (const kind of ['Create', 'Change', 'Delete']) { const heard = new EventEmitter(); watcher[kind] = heard; watcher[`onDid${kind}`] = heard.event; } watchers.push(watcher); return watcher; } }),
    window: part({ tabGroups: { all: [], onDidChangeTabs: event('tabs').event }, visibleTextEditors: [], activeTextEditor: undefined, createOutputChannel: () => output,
      createStatusBarItem: () => ({ show() {}, hide() {}, dispose() {} }), setStatusBarMessage(text) { status.push(text); return nothing(); },
      showErrorMessage: message('error'), showWarningMessage: message('warning'), showInformationMessage: message('information') }),
    languages: part({ createDiagnosticCollection: () => ({ set() {}, delete() {}, clear() {}, dispose() {}, forEach() {}, get() {}, has: () => false }),
      match: (selector, document) => [selector].flat().some(item => (!item.language || item.language === document.languageId) && (!item.scheme || item.scheme === document.uri.scheme)) ? 10 : 0 }),
    commands: { registerCommand(id, run) { commands[id] = run; return nothing(); }, executeCommand: async () => undefined }, debug: part({ activeDebugSession: undefined })
  }, { get: (target, key) => key in target || typeof key === 'symbol' ? target[key] : (target[key] = some(key)) });

  const offsetAt = (text, { line, character }) => text.split('\n').slice(0, line).reduce((sum, item) => sum + item.length + 1, 0) + character;
  return {
    vscode, shown, status, lines, providers, commands,
    /** Other values in the settings of the Java part. */
    configure(values) { Object.assign(settings, values); event('onDidChangeConfiguration').fire({ affectsConfiguration: name => Object.keys(values).some(key => `rocketbrain.java.${key}` === name) }); },
    /** The editor makes a document known, with or without a tab for it. */
    open(file, text, languageId = 'java') {
      const document = { uri: Uri.file(file), languageId, version: 1, isClosed: false, isDirty: false, text, getText() { return this.text; } };
      documents.push(document); event('onDidOpenTextDocument').fire(document); return document;
    },
    /** The last one that held the document let go of it. */
    close(document) { document.isClosed = true; event('onDidCloseTextDocument').fire(document); },
    /** The document gets another type: it closes and opens for everyone who listens, and stays the same object. */
    setLanguage(document, languageId) { event('onDidCloseTextDocument').fire(document); document.languageId = languageId; event('onDidOpenTextDocument').fire(document); },
    /** One edit; without a found text everything is replaced, as after a file changed on disk. */
    edit(document, found, text) {
      const start = found === undefined ? 0 : document.text.indexOf(found), old = found ?? document.text, before = document.text.slice(0, start).split('\n'), inside = old.split('\n');
      const from = new Position(before.length - 1, before.at(-1).length), to = new Position(from.line + inside.length - 1, (inside.length > 1 ? 0 : from.character) + inside.at(-1).length);
      document.text = document.text.slice(0, start) + text + document.text.slice(start + old.length); document.version++;
      event('onDidChangeTextDocument').fire({ document, contentChanges: [{ range: new Range(from, to), rangeOffset: start, rangeLength: old.length, text }] });
    },
    /** All places of a text in one step, the last one first, as the editor tells them. */
    editAll(document, found, text) {
      const old = document.text, changes = []; for (let at = old.indexOf(found); at >= 0; at = old.indexOf(found, at + found.length)) changes.unshift(at);
      const placeOf = offset => { const lines = old.slice(0, offset).split('\n'); return new Position(lines.length - 1, lines.at(-1).length); }; document.text = old.replaceAll(found, () => text); document.version++;
      event('onDidChangeTextDocument').fire({ document, contentChanges: changes.map(at => ({ range: new Range(placeOf(at), placeOf(at + found.length)), rangeOffset: at, rangeLength: found.length, text })) });
    },
    /** The editor has written the document to the disk itself. */
    save(document) { event('onDidSaveTextDocument').fire(document); },
    /** Every watcher hears of a file. */
    seen(kind, file) { for (const watcher of watchers) watcher[kind].fire(Uri.file(file)); },
    offsetAt, watchers
  };
}

/** The library keeps the editor that it was loaded with: every test loads it again, with its own. */
function loadLibrary(vscode) {
  const main = require.resolve('vscode-languageclient/node'), load = Module._load;
  for (const file of Object.keys(require.cache)) if (/vscode-languageclient[\\/]lib[\\/]/u.test(file)) delete require.cache[file];
  Module._load = function (request, ...rest) { return request === 'vscode' ? vscode : load.call(this, request, ...rest); };
  try { return require(main); } finally { Module._load = load; }
}

/** The library with a client that talks to a peer in memory, whatever program it is told to start. Each client after the first gets a new one. */
function connectEngine(vscode, { answer = () => null, initialize } = {}) {
  const library = loadLibrary(vscode), wire = [];
  let peer = createPeer(), client;
  function createPeer() {
    const toEngine = new PassThrough(), toClient = new PassThrough();
    const engine = protocol.createProtocolConnection(new protocol.StreamMessageReader(toEngine), new protocol.StreamMessageWriter(toClient));
    engine.onRequest('initialize', initialize ?? (() => ({ capabilities: { textDocumentSync: { openClose: true, change: 2 }, codeActionProvider: { resolveProvider: true }, renameProvider: { prepareProvider: true }, executeCommandProvider: { commands: ['engine.command'] } } })));
    engine.onRequest('shutdown', () => null);
    engine.onRequest((method, params) => answer(method, params));
    engine.onNotification((method, params) => {
      wire.push({ method, params });
      // The Java engine asks for watchers of its own beside the one that the app hands over: Java files and whole source folders.
      if (method === 'initialized') engine.sendRequest('client/registerCapability', { registrations: [{ id: 'watch', method: 'workspace/didChangeWatchedFiles', registerOptions: { watchers: [{ globPattern: '**' }] } }] }).catch(() => {}); // The client may be gone before it answers.
    });
    engine.listen();
    return { engine, toClient, toEngine, end() { engine.dispose(); toEngine.destroy(); toClient.destroy(); } };
  }
  const engine = new Proxy({}, { get: (_target, name) => typeof peer.engine[name] === 'function' ? peer.engine[name].bind(peer.engine) : peer.engine[name] });
  class InMemory extends library.LanguageClient {
    constructor(id, name, _program, options) {
      if (client) { peer.end(); peer = createPeer(); }
      const { toClient, toEngine } = peer; super(id, name, () => Promise.resolve({ reader: toClient, writer: toEngine }), options); client = this;
    }
  }
  // Messages keep their order, so an answer means that all before it arrived; what those set off is there with the second.
  const settle = async () => { for (let count = 0; count < 2; count++) await client.sendRequest('test/settle'); };
  return { library: { ...library, LanguageClient: InMemory }, engine, wire, settle, client: () => client, end() { peer.end(); } };
}

/** A module of src with the editor and the library of a test, and with other parts in place of those that would start a program. */
function loadModule(file, vscode, library, parts = {}) {
  const name = require.resolve(path.join(__dirname, '../../src', file)), load = Module._load, own = require.cache[name]; delete require.cache[name];
  // The library is asked for only when the module starts its engine.
  const hook = function (request, ...rest) { return request === 'vscode' ? vscode : request === 'vscode-languageclient/node' ? library : Object.hasOwn(parts, request) ? { ...load.call(this, request, ...rest), ...parts[request] } : load.call(this, request, ...rest); };
  Module._load = hook;
  try { return { exports: require(name), restore() { if (Module._load === hook) Module._load = load; } }; } finally { if (own) require.cache[name] = own; else delete require.cache[name]; }
}

/**
 * `answer(method, params)` gives the engine's answers, `initialize` replaces that of the start. `parts` names modules of src/java that take part
 * as they are beside those that always do, and `stands` others by what takes their place. `prepare(editor)` runs before everything, and
 * `context` is that of the extension.
 */
async function startEngine({ start = true, parts = [], stands = {}, prepare, inspections, context = { workspaceState: {} }, ...options } = {}) {
  const editor = createEditor(); prepare?.(editor);
  const { library, engine, wire, settle, client, end } = connectEngine(editor.vscode, options), given = {};
  const disposable = () => ({ dispose() {}, refresh() {}, async stop() {}, async stopSessions() {}, hasActiveSessions: () => false, hasActiveRunsOrTasks: () => false });
  const own = file => require(`../../src/java/${file}`), real = ['engine-client', 'engine-actions', 'startup', 'project-analysis-core', 'definition-feedback', 'navigation-symbols', 'static-import-members', 'forgotten-usages', 'usage-target', 'extraction-actions', 'processor-start', 'rename-guard', 'open-file-problems', 'processor-failure', 'auto-import', 'compiler-settings-vscode', 'iml-classpath-vscode'];
  const imports = new Map([['node:path', path], ['node:fs', fs], ['node:fs/promises', fs.promises], ['node:crypto', require('node:crypto')], ['node:worker_threads', {}], ...real.map(name => [`./${name}`, own(name)]),
    ['../project-files-vscode', require('../../src/project-files-vscode')], ['../workspace-mode', { isRocketbrainDesktop: () => false }],
    ['../project-model-changes', require('../../src/project-model-changes')], ['./bundled-engine', { bundledEngine: () => undefined }],
    ['./project-sdks', { createSdkTable: () => ({ list: () => [], update() {} }) }], ['./source-root-start', { triggerFiles: async () => [], addTestFolders: async () => {} }],
    ['./local-storage', { resolveJavaStorage: () => ({ globalPath: 'C:\\global', workspacePath: 'C:\\workspace' }) }],
    ['./runtime', { serverSettings: () => ({ java: { compile: {}, import: { maven: {} } } }), resolveLaunch: () => ({ command: 'java', args: [], options: {}, bundles: [], serverPath: 'C:\\jdtls', javaHome: 'C:\\jdk', identity: 'test', data: 'test', annotationProcessing: { gradle: false } }) }],
    ['./maven-import-settings', own('maven-import-settings')], ['./maven-importer-runtime', { resolveMavenImporterRuntime: ({ engineJavaHome }) => ({ javaHome: engineJavaHome, vmOptions: [] }) }],
    ['./spring', { registerSpringFeatures: () => ({ runtime: {}, dispose() {} }) }], ['./debug', { registerJavaDebugger: disposable }], ['./null-checks', { resolveNullChecks: () => ({ profile: 'default' }) }],
    // What the refactorings are handed: the way to the engine, and the one to tell it about files.
    ['./move', { registerJavaMove: (_context, _vscode, options) => { Object.assign(given, options); return disposable(); } }],
    ['./eclipse-isolated-model', { hasEclipseMetadata: () => false, inspectEclipseMetadata: () => ({ present: false, incomplete: false }) }], ['./gradle-runtime-compat', { resolveGradleImportJdk: () => ({ javaHome: 'C:\\jdk', selectedAutomatically: false }) }],
    ['vscode-languageclient/node', library], ...parts.map(name => [`./${name}`, own(name)]), ...Object.entries(stands).map(([name, stand]) => [`./${name}`, stand])]);
  const other = new Proxy({}, { get: (_target, name) => String(name).startsWith('register') ? () => disposable() : undefined }), loaded = { exports: {} };
  const source = path.join(__dirname, '../../src/java/index.js');
  vm.runInThisContext(`(function(require,module,exports){${fs.readFileSync(source, 'utf8')}\n})`, { filename: source })(name => imports.get(name) || other, loaded, loaded.exports);
  const java = loaded.exports.registerJavaFeatures(context, editor.vscode, { inspections });
  if (start) { await java.start(); await settle(); }
  return { editor, engine, wire, java, given, settle,
    client,
    /** The library gathers file changes for a quarter second. */
    async gathered() { await pause(270); await settle(); },
    async stop() { await java.dispose(); end(); } };
}

module.exports = { connectEngine, createEditor, failure, loadModule, startEngine };
