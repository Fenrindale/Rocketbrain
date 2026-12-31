'use strict';

// A window of the desktop app with several data sources, for test/several-sources.integration.test.js: the real modules of the extension on
// real servers, and a small editor around them. It answers what a stand-in would only repeat: which statements reached which server, what the
// tree draws for each data source, and what is on the disk. test/schema-count.test.js opens the same window without servers.
//
// The servers are equal but for their rows. Each has the schemas `shop` and `shop_test`, both with the same tables, and the label of the only
// order names its server and its schema: 'A shop', 'B shop_test'. So a value tells where it was read.
const fs = require('node:fs/promises'), os = require('node:os'), path = require('node:path'), zlib = require('node:zlib');
const { randomUUID } = require('node:crypto'), { fileURLToPath, pathToFileURL } = require('node:url'), { setTimeout: delay } = require('node:timers/promises');

const SCHEMAS = Object.freeze(['shop', 'shop_test']), PATH = 'rocketbrain.navigationPath', GONE = 'This row is no longer drawn.';

/**
 * Another copy of the repository may have the server that scripts/integration-db-runtime.js gets: ROCKETBRAIN_DATABASE_RUNTIMES names its folder
 * research/implementation/runtimes. It is only read there, and nothing is downloaded.
 */
function useOtherRuntimes(folder = process.env.ROCKETBRAIN_DATABASE_RUNTIMES) {
  const runtime = require('../scripts/integration-db-runtime');
  if (folder) runtime.ensureMariaDbRuntime = async (version = runtime.VERSION) => {
    const release = `mariadb-${version}`, home = path.join(folder, release, 'extracted', `${release}-winx64`), [server, initializer] = ['mariadbd.exe', 'mariadb-install-db.exe'].map(name => path.join(home, 'bin', name));
    for (const file of [server, initializer]) await fs.access(file);
    return { home, server, initializer };
  };
}

/** One temporary server with what its general log says of the connections of the app. */
async function startServer(name) {
  useOtherRuntimes();
  const fixture = await require('../scripts/integration-db').startFixture(), { host, port, user, password } = fixture.config;
  const ask = (sql, values) => fixture.withAdmin(async admin => (await admin.query(sql, values))[0]);
  try {
    await fixture.withAdmin(async admin => {
      for (const schema of SCHEMAS) {
        for (const sql of [`CREATE DATABASE ${schema} CHARACTER SET utf8mb4`, `CREATE TABLE ${schema}.customers (id INT PRIMARY KEY, name VARCHAR(40) NOT NULL)`,
          `CREATE TABLE ${schema}.orders (id INT PRIMARY KEY, label VARCHAR(40), customer_id INT, KEY ix_orders_label (label), CONSTRAINT fk_orders_customer FOREIGN KEY (customer_id) REFERENCES ${schema}.customers(id))`,
          `CREATE TABLE ${schema}.notes (id INT PRIMARY KEY, text VARCHAR(40))`, `INSERT INTO ${schema}.customers VALUES (1, 'first')`, `INSERT INTO ${schema}.orders VALUES (1, '${name} ${schema}', 1)`, `CREATE VIEW ${schema}.order_labels AS SELECT label FROM ${schema}.orders`]) await admin.query(sql);
        await admin.query(`GRANT ALL PRIVILEGES ON ${schema}.* TO ?@?`, [user, host]);
      }
      await admin.query("SET GLOBAL log_output = 'TABLE'"); await admin.query('SET GLOBAL general_log = ON');
    });
  } catch (error) { await fixture.stop(); throw error; }
  // The log names an account by its user in brackets, also while it only logs in.
  const log = types => ask('SELECT thread_id AS connection, CONVERT(argument USING utf8mb4) AS text FROM mysql.general_log WHERE user_host LIKE ? AND command_type IN (?)', [`%[${user}]%`, types]);
  return {
    name, password, ask, stop: () => fixture.stop(),
    /** The settings of a data source of this server, without its password. */
    profile: (id = randomUUID(), more) => ({ id, name, host, port, user, database: SCHEMAS[0], tls: { mode: 'disabled' }, ...more }),
    /** Forgets what was sent until now. */
    mark: () => ask('TRUNCATE TABLE mysql.general_log'),
    /** The statements the app sent since the last mark, only those that `wanted` matches. */
    sent: async (wanted = /./su) => (await log(['Query', 'Execute'])).map(row => row.text).filter(text => wanted.test(text)),
    /** How often the app logged in since the last mark. */
    logins: async () => (await log(['Connect'])).length,
    /** The connections the app has now. */
    connections: async () => (await ask('SELECT COUNT(*) AS n FROM information_schema.PROCESSLIST WHERE USER = ?', [user]))[0].n,
    /** The tables and views as schema.name, in the order of their names. */
    objects: async () => (await ask('SELECT CONCAT(TABLE_SCHEMA, ?, TABLE_NAME) AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA IN (?) ORDER BY 1', ['.', SCHEMAS])).map(row => row.name),
    /** What identifies the server and must not get into what the app keeps of it. */
    identity: { password, user, host }
  };
}

/** Starts the servers one after the other. They stop when the test ends, also when one of them does not start. */
async function startServers(t, names = ['A', 'B']) {
  const servers = {};
  t.after(async () => { const ends = await Promise.allSettled(Object.values(servers).map(server => server.stop())), failed = ends.find(end => end.status === 'rejected'); if (failed) throw failed.reason; });
  for (const name of names) servers[name] = await startServer(name);
  return servers;
}

class Emitter {
  constructor() { this.listeners = new Set(); this.event = listener => { this.listeners.add(listener); return { dispose: () => this.listeners.delete(listener) }; }; }
  fire(value) { for (const listener of [...this.listeners]) listener(value); }
  dispose() { this.listeners.clear(); }
}
class Uri {
  constructor({ scheme, authority = '', path: name = '', query = '', fragment = '' }) { Object.assign(this, { scheme, authority, path: name, query, fragment }); }
  get fsPath() { return this.scheme === 'file' ? fileURLToPath(this.toString()) : this.path; }
  with(change) { return new Uri({ ...this, ...change }); }
  toString() {
    const name = this.path.split('/').map(part => encodeURIComponent(part).replaceAll('%3A', ':')).join('/');
    return `${this.scheme}:${this.scheme === 'file' || this.authority ? `//${this.authority}` : ''}${name}${this.query && `?${this.query}`}${this.fragment && `#${this.fragment}`}`;
  }
  static file(name) { return Uri.parse(pathToFileURL(name).href); }
  static parse(text) {
    const [, scheme, authority = '', name, query = '', fragment = ''] = /^([\w.+-]+):(?:\/\/([^/?#]*))?([^?#]*)(?:\?([^#]*))?(?:#(.*))?$/su.exec(text);
    return new Uri({ scheme, authority, path: decodeURIComponent(name), query, fragment });
  }
  static from(parts) { return new Uri(parts); }
  static joinPath(root, ...parts) { return root.with({ path: path.posix.join(root.path, ...parts) }); }
}
class Position {
  constructor(line, character) { Object.assign(this, { line, character }); }
  compareTo(other) { return this.line - other.line || this.character - other.character; }
  isEqual(other) { return this.compareTo(other) === 0; }
  isBefore(other) { return this.compareTo(other) < 0; }
  isAfter(other) { return this.compareTo(other) > 0; }
}
class Range {
  constructor(start, end, ...rest) { [this.start, this.end] = rest.length ? [new Position(start, end), new Position(...rest)] : [start, end]; if (this.end.isBefore(this.start)) [this.start, this.end] = [this.end, this.start]; }
  get isEmpty() { return this.start.isEqual(this.end); }
}
class Selection extends Range { constructor(anchor, active, ...rest) { super(anchor, active, ...rest); [this.anchor, this.active] = rest.length ? [new Position(anchor, active), new Position(...rest)] : [anchor, active]; } }

function createDocument(uri, text) {
  return { uri, text, fileName: uri.fsPath, languageId: /\.sql$/iu.test(uri.path) ? 'sql' : 'plaintext', version: 1, isClosed: false, isDirty: false, isUntitled: uri.scheme === 'untitled', eol: 1,
    get lineCount() { return this.text.split('\n').length; },
    getText(range) { return range ? this.text.slice(this.offsetAt(range.start), this.offsetAt(range.end)) : this.text; },
    lineAt(at) { const line = typeof at === 'number' ? at : at.line, own = this.text.split('\n')[line].replace(/\r$/u, ''); return { text: own, lineNumber: line, range: new Range(line, 0, line, own.length) }; },
    offsetAt({ line, character }) { const lines = this.text.split('\n'); return line >= lines.length ? this.text.length : lines.slice(0, line).reduce((sum, own) => sum + own.length + 1, 0) + Math.min(character, lines[line].length); },
    positionAt(offset) { const lines = this.text.slice(0, Math.max(0, offset)).split('\n'); return new Position(lines.length - 1, lines.at(-1).length); },
    async save() { if (uri.scheme === 'file') await fs.writeFile(uri.fsPath, this.text); this.isDirty = false; return true; } };
}

/**
 * A tree view that draws as Code OSS 1.143.1 does: rows are asked for once, and asked for again only when the provider names the very row it
 * handed out, or no row at all. What was fired for another object draws nothing and stands in `lost`.
 */
function createView({ treeDataProvider: provider }) {
  const active = new Emitter(), selected = new Emitter(), visibility = new Emitter(), quiet = new Emitter(), drawn = new Map();
  let roots, changes = 0;
  const forget = row => { const old = drawn.get(row); if (!old) return; for (const child of old.children ?? []) { forget(child); drawn.delete(child); } old.children = undefined; };
  const drop = provider.onDidChangeTreeData?.(told => {
    changes++;
    if (told === undefined || told === null) { roots = undefined; drawn.clear(); return; }
    for (const row of [told].flat()) if (drawn.has(row)) { forget(row); drawn.get(row).item = undefined; } else view.lost.push(row);
  });
  const view = {
    visible: true, activeItem: undefined, selection: [], lost: [], description: undefined,
    onDidChangeActiveItem: active.event, onDidChangeSelection: selected.event, onDidChangeVisibility: visibility.event, onDidExpandElement: quiet.event, onDidCollapseElement: quiet.event, onDidChangeCheckboxState: quiet.event,
    get changes() { return changes; },
    async children(row) {
      const own = row ? drawn.get(row) : undefined, before = changes;
      if (row && !own) throw Error(GONE);
      if (row ? own.children : roots) return row ? own.children : roots;
      const children = await provider.getChildren(row) ?? [];
      // The tree changed while the rows were read: they are read again, as the view does.
      if (changes !== before && (!row || drawn.get(row) !== own)) { if (row) throw Error(GONE); return view.children(); }
      for (const child of children) drawn.set(child, {});
      if (row) own.children = children; else roots = children;
      return children;
    },
    /** What the view shows of a row: label, description, context value, arrow and icon. */
    async item(row) { const own = drawn.get(row); if (!own) throw Error(GONE); return own.item ??= await provider.getTreeItem(row); },
    choose(...rows) { view.activeItem = rows[0]; view.selection = rows; active.fire(view.activeItem); selected.fire({ selection: rows }); },
    async reveal(row) { view.choose(row); },
    dispose() { drop?.dispose(); drawn.clear(); }
  };
  return view;
}

/** The part of the editor the database modules use. What only draws does nothing. */
function createEditor(folder) {
  const commands = new Map(), views = new Map(), providers = new Map(), contexts = new Map(), editors = [], asked = [], answers = new Map(), messages = [], pages = [];
  const events = { active: new Emitter(), closed: new Emitter(), opened: new Emitter(), changed: new Emitter(), tabs: new Emitter() };
  const nothing = () => new Proxy({}, { get: (_, key) => key === 'then' || typeof key === 'symbol' ? undefined : () => ({ dispose() {} }) });
  const quiet = part => new Proxy(part, { get: (target, key) => key in target ? target[key] : typeof key === 'string' && /^(?:on|register|create)[A-Z]/u.test(key) ? () => nothing() : undefined });
  const change = (document, text) => { document.text = text; document.version++; document.isDirty = true; events.changed.fire({ document, contentChanges: [{ range: new Range(0, 0, 0, 0), text }] }); };
  // The tab of a page in front tells so, and the one before it that it is not any more.
  let front;
  const bring = panel => { const before = front; front = panel; for (const one of new Set([before, panel])) if (one) { one.active = one === front; one.turned?.fire({ webviewPanel: one }); } };
  const say = kind => async (message, ...rest) => {
    const options = rest[0] && typeof rest[0] === 'object' && !('title' in rest[0]) ? rest.shift() : {}, choices = rest.flat(), said = { kind, message, ...options, choices };
    messages.push(said); return editor.choose?.(said);
  };
  const vscode = {
    EventEmitter: Emitter, CancellationError: class extends Error {}, CancellationTokenSource: class { #asked = new Emitter(); token = { isCancellationRequested: false, onCancellationRequested: this.#asked.event }; cancel() { if (this.token.isCancellationRequested) return; this.token.isCancellationRequested = true; this.#asked.fire(); } dispose() {} }, Uri, Position, Range, Selection, version: '1.143.1',
    TreeItem: class { constructor(label, collapsibleState) { Object.assign(this, { label, collapsibleState }); } }, TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
    ThemeIcon: class { constructor(id, color) { Object.assign(this, { id, color }); } }, ThemeColor: class { constructor(id) { this.id = id; } },
    MarkdownString: class { constructor(value = '') { this.value = value; } appendMarkdown(text) { this.value += text; return this; } appendText(text) { this.value += text; return this; } appendCodeblock(text) { this.value += text; return this; } },
    RelativePattern: class { constructor(base, pattern) { Object.assign(this, { base, pattern }); } }, Location: class { constructor(uri, range) { Object.assign(this, { uri, range }); } },
    CompletionItem: class { constructor(label, kind) { Object.assign(this, { label, kind }); } }, CompletionItemKind: {}, Disposable: class { constructor(dispose) { this.dispose = dispose; } },
    FileType: { Unknown: 0, File: 1, Directory: 2 }, FileChangeType: { Changed: 1, Created: 2, Deleted: 3 }, ViewColumn: { Active: -1, Beside: -2, One: 1 }, EndOfLine: { LF: 1, CRLF: 2 },
    StatusBarAlignment: { Left: 1, Right: 2 }, ProgressLocation: { SourceControl: 1, Window: 10, Notification: 15 }, ConfigurationTarget: { Global: 1, Workspace: 2, WorkspaceFolder: 3 },
    TextEditorRevealType: { Default: 0 }, OverviewRulerLane: { Left: 1, Center: 2, Right: 4, Full: 7 }, DecorationRangeBehavior: { OpenOpen: 0, ClosedClosed: 1 }, UIKind: { Desktop: 1 },
    env: { sessionId: randomUUID(), clipboard: { text: '', async writeText(text) { this.text = text; }, async readText() { return this.text; } } },
    commands: {
      registerCommand(id, run) { commands.set(id, run); return { dispose: () => { if (commands.get(id) === run) commands.delete(id); } }; },
      getCommands: async () => [...commands.keys()],
      async executeCommand(id, ...args) {
        if (id === 'setContext') { contexts.set(args[0], args[1]); return undefined; }
        if (commands.has(id)) return commands.get(id)(...args);
        // The balloon of a data source that could not be connected or read.
        if (id === 'rocketbrain.desktop.sourceBalloon') { messages.push({ kind: 'error', message: `${args[0].title}: ${args[0].text}`, choices: [] }); return true; }
        // The windows of the app are drawn by the workbench, and some parts of the app do not run here. The test answers for them.
        if (!id.startsWith('rocketbrain.')) return undefined;
        asked.push({ id, args }); return answers.get(id)?.(...args);
      }
    },
    workspace: quiet({
      isTrusted: true, name: 'several-sources', textDocuments: [], workspaceFolders: [{ uri: Uri.file(folder), name: path.basename(folder), index: 0 }],
      getWorkspaceFolder: uri => uri?.scheme === 'file' && !path.relative(folder, uri.fsPath).startsWith('..') ? vscode.workspace.workspaceFolders[0] : undefined,
      asRelativePath: value => path.relative(folder, value.fsPath ?? value), getConfiguration: () => ({ get: (_key, fallback) => fallback, has: () => false, inspect: () => undefined, update: async () => {} }),
      onDidCloseTextDocument: events.closed.event, onDidOpenTextDocument: events.opened.event, onDidChangeTextDocument: events.changed.event,
      registerFileSystemProvider(scheme, provider) { providers.set(scheme, provider); return { dispose: () => providers.delete(scheme) }; },
      registerTextDocumentContentProvider(scheme, provider) { providers.set(scheme, provider); return { dispose: () => providers.delete(scheme) }; },
      async findFiles() { return (await fs.readdir(folder)).filter(name => name.endsWith('.sql')).map(name => Uri.file(path.join(folder, name))); },
      async openTextDocument(wanted) {
        const uri = typeof wanted === 'string' ? Uri.file(wanted) : wanted instanceof Uri ? wanted : Uri.parse(`untitled:Untitled-${vscode.workspace.textDocuments.length + 1}.sql`);
        const present = vscode.workspace.textDocuments.find(document => document.uri.toString() === uri.toString()); if (present) return present;
        const provider = providers.get(uri.scheme);
        const text = uri.scheme === 'file' ? await fs.readFile(uri.fsPath, 'utf8') : provider?.provideTextDocumentContent ? await provider.provideTextDocumentContent(uri) : provider ? Buffer.from(await provider.readFile(uri)).toString('utf8') : wanted.content ?? '';
        const document = createDocument(uri, text); if (wanted.language) document.languageId = wanted.language;
        vscode.workspace.textDocuments.push(document); events.opened.fire(document); return document;
      },
      fs: {
        readFile: async uri => fs.readFile(uri.fsPath), writeFile: async (uri, bytes) => { await fs.mkdir(path.dirname(uri.fsPath), { recursive: true }); await fs.writeFile(uri.fsPath, bytes); },
        createDirectory: async uri => { await fs.mkdir(uri.fsPath, { recursive: true }); }, delete: async (uri, options) => fs.rm(uri.fsPath, { recursive: options?.recursive === true }),
        rename: async (from, to) => fs.rename(from.fsPath, to.fsPath), readDirectory: async uri => (await fs.readdir(uri.fsPath, { withFileTypes: true })).map(entry => [entry.name, entry.isDirectory() ? 2 : 1]),
        stat: async uri => { const own = await fs.stat(uri.fsPath); return { type: own.isDirectory() ? 2 : 1, size: own.size, mtime: own.mtimeMs, ctime: own.ctimeMs }; }
      }
    }),
    languages: quiet({ getLanguages: async () => ['sql'], setTextDocumentLanguage: async (document, id) => { document.languageId = id; return document; } }),
    window: quiet({
      visibleTextEditors: editors, activeTextEditor: undefined, state: { focused: true },
      onDidChangeActiveTextEditor: events.active.event, createTreeView(id, options) { const view = createView(options); views.set(id, view); return view; },
      createStatusBarItem: nothing, createOutputChannel: nothing, createTextEditorDecorationType: nothing, withProgress: (_options, run) => run({ report() {} }, { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) }),
      createWebviewPanel(type, title) {
        const turned = new Emitter(), gone = new Emitter(), received = new Emitter(), webview = { cspSource: 'https://window.test', options: {}, asWebviewUri: address => address, onDidReceiveMessage: received.event, postMessage: async () => true };
        const panel = { type, title, turned, viewColumn: 1, active: false, visible: true, webview, onDidDispose: gone.event, onDidChangeViewState: turned.event, reveal: () => bring(panel), dispose() { if (front === panel) front = undefined; gone.fire(); } };
        pages.push({ panel, received }); bring(panel); return panel;
      },
      showErrorMessage: say('error'), showWarningMessage: say('warning'), showInformationMessage: say('information'),
      showQuickPick: async (items, options) => { const list = await items; asked.push({ id: 'quickPick', args: [list, options] }); return answers.get('quickPick')?.(list, options); },
      showInputBox: async (options, token) => { asked.push({ id: 'inputBox', args: [options] }); return Promise.race([answers.get('inputBox')?.(options), ...token ? [new Promise(resolve => { token.onCancellationRequested(() => resolve(undefined)); })] : []]); },
      tabGroups: { onDidChangeTabs: events.tabs.event, close: async () => true, get all() { return editors.map(({ document, viewColumn }) => ({ viewColumn, isActive: vscode.window.activeTextEditor?.document === document, tabs: [{ input: { uri: document.uri }, isActive: true }] })); },
        get activeTabGroup() { return this.all.find(group => group.isActive) ?? { tabs: [] }; } },
      async showTextDocument(wanted, options = {}) {
        const document = wanted instanceof Uri ? await vscode.workspace.openTextDocument(wanted) : wanted;
        let own = editors.find(item => item.document === document);
        if (!own) {
          own = { document, viewColumn: 1, selection: new Selection(0, 0, 0, 0), options: {}, setDecorations() {}, revealRange() {}, async edit(work) {
            const edits = [], put = (range, text) => edits.push([document.offsetAt(range.start ?? range), document.offsetAt(range.end ?? range), text]);
            work({ insert: put, replace: put, delete: range => put(range, '') });
            change(document, edits.sort((one, other) => other[0] - one[0]).reduce((text, [from, to, added]) => text.slice(0, from) + added + text.slice(to), document.text));
            return true;
          } };
          editors.push(own);
        }
        if (options.selection) own.selection = new Selection(options.selection.start, options.selection.end);
        vscode.window.activeTextEditor = own; events.active.fire(own); return own;
      }
    })
  };
  const editor = { vscode, views, contexts, asked, answers, messages, change,
    /** What a message box answers: a function of { kind, message, modal, detail, choices }. Without one each box is closed. */
    choose: undefined,
    /** Sends what a control on the page in front sends when it is pressed. */
    press(message) { const { received } = pages.find(({ panel }) => panel === front); received.fire({ type: 'ready' }); received.fire(message); },
    close(document) { document.isClosed = true; vscode.workspace.textDocuments = vscode.workspace.textDocuments.filter(item => item !== document); const at = editors.findIndex(item => item.document === document); if (at >= 0) editors.splice(at, 1);
      if (vscode.window.activeTextEditor?.document === document) { vscode.window.activeTextEditor = undefined; events.active.fire(undefined); } events.closed.fire(document); } };
  return editor;
}

const memento = values => ({ keys: () => [...values.keys()], get: (key, fallback) => values.has(key) ? JSON.parse(values.get(key)) : fallback, async update(key, value) { if (value === undefined) values.delete(key); else values.set(key, JSON.stringify(value)); } });
const labelOf = row => typeof row.label === 'string' ? row.label : row.label?.label;

/**
 * The place an app works in: a project folder, its own storage, and what it remembers. `open()` starts the app there, so closing a window and
 * opening another one is a restart.
 */
async function createPlace(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-several-sources-')), project = path.join(root, 'project'), storage = path.join(root, 'storage');
  await fs.mkdir(project); await fs.mkdir(storage);
  const kept = { workspace: new Map(), global: new Map(), secrets: new Map() }, windows = new Set();
  t.after(async () => { for (const window of [...windows]) await window.close(); await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); });
  const place = {
    root, project, storage,
    async open() { const window = await openWindow({ project, storage, kept, closed: () => windows.delete(window) }); windows.add(window); return window; },
    /** What the app has written: its files, unpacked, and what it remembers, as { name, text }. The secrets are not among it. */
    async disk() {
      const files = [];
      for (const entry of await fs.readdir(root, { recursive: true, withFileTypes: true })) {
        if (!entry.isFile()) continue;
        const file = path.join(entry.parentPath, entry.name), bytes = await fs.readFile(file);
        files.push({ name: path.relative(root, file).replaceAll('\\', '/'), text: (file.endsWith('.gz') ? zlib.gunzipSync(bytes) : bytes).toString('utf8') });
      }
      for (const scope of ['workspace', 'global']) for (const [key, text] of kept[scope]) files.push({ name: `${scope} state: ${key}`, text });
      return files.sort((one, other) => one.name.localeCompare(other.name));
    },
    /** Where what identifies a server is found on the disk: { password: [names], user: [names], host: [names] }. */
    async traces({ identity }) { const files = await place.disk(); return Object.fromEntries(Object.entries(identity).map(([part, text]) => [part, files.filter(file => file.text.includes(text)).map(file => file.name)])); }
  };
  return place;
}

/** Walks through the rows of the tree, once more from the top when they were drawn anew meanwhile: counts come after their rows. */
async function steady(walk) { for (let turn = 0; ; turn++) { try { return await walk(); } catch (error) { if (error.message !== GONE || turn > 20) throw error; await delay(50); } } }

/** Starts the database part of the app the way src/extension.js does. */
async function openWindow({ project, storage, kept, closed }) {
  const editor = createEditor(project), { vscode } = editor;
  const context = { subscriptions: [], extensionPath: path.resolve(__dirname, '..'), extensionUri: Uri.file(path.resolve(__dirname, '..')), globalStorageUri: Uri.file(storage), storageUri: Uri.file(path.join(storage, 'workspace')), workspaceState: memento(kept.workspace), globalState: memento(kept.global),
    secrets: { get: async key => kept.secrets.get(key), store: async (key, value) => { kept.secrets.set(key, value); }, delete: async key => { kept.secrets.delete(key); }, onDidChange: () => ({ dispose() {} }) } };
  const { SchemaTree } = require('../src/db/database-explorer-tree'), { ProjectTree } = require('../src/project-tree');
  let dbConnections;
  const trouble = [], contents = require('../src/db/source-contents').createSourceContents({ root: storage, log: line => trouble.push(line) });
  const profileOf = id => dbConnections?.list().find(row => row.id.toLowerCase() === String(id).toLowerCase())?.profile;
  const database = await require('../src/database-workbench').registerDatabaseWorkbench(context, vscode, ProjectTree, SchemaTree, undefined, undefined, { desktop: true, sampleData: false, datasetWorkflows: false, contents, profileOf,
    sourceList: () => dbConnections?.list() ?? [], connectSource: async (id, options) => await dbConnections?.connectSource?.(id, options) ?? false, withdrawSource: id => dbConnections?.withdraw?.(id) });
  dbConnections = require('../src/db/connection-profiles-vscode').registerConnectionProfiles(context, vscode, { database, desktop: true, getMode: () => 'datagrip' });
  database.attachSavedConnectionTree(dbConnections.tree);
  const files = require('../src/db/datagrip-files-vscode').registerDataGripFiles(context, vscode, { database, dbConnections, defaultProject: require('../src/db/datagrip-default-project').createDefaultProject(storage) });
  const objectSources = require('../src/db/object-source-vscode').registerObjectSources(vscode, { database, desktop: true, savedSourceCount: () => dbConnections.savedSourceCount() });
  database.setResultObjectDefinition(objectSources.definition, objectSources.openTableDefinition); dbConnections.attachDefinitions(objectSources.openSourceDefinition);
  const schemaCatalog = require('../src/db/schema-catalog-vscode').registerSchemaCatalog(context, vscode, { database, objectSources, dbConnections, desktop: true });
  dbConnections.attachSchemaCatalog(schemaCatalog); database.setCatalogReveal(schemaCatalog.reveal); database.attachSchemaCatalog(schemaCatalog);
  require('../src/db/database-explorer-actions-vscode').registerDatabaseExplorerActions(context, vscode, { database, dbConnections, schemaCatalog, getMode: () => 'datagrip' });
  const treeObjects = require('../src/db/tree-objects-vscode').registerTreeObjects(context, vscode, { database, dbConnections, objectSources, renames: () => ({ sourceRename: async () => {} }), memory: context.globalState });
  const definitions = { shown: [], async show(shown) { definitions.shown.push(shown); } };
  context.subscriptions.push(files, objectSources, schemaCatalog, require('../src/db/full-text-search-vscode').registerFullTextSearch(vscode, { context, database, live: () => dbConnections.liveConsoles }),
    require('../src/db/sql-usages-vscode').registerSqlUsages(vscode, { context, database, live: () => dbConnections.liveConsoles, sources: database.sources }), require('../src/db/tree-keys-vscode').registerTreeKeys(vscode, { database, dbConnections, treeObjects, definitions }));

  const view = editor.views.get('rocketbrain.databases'), ids = new Map(dbConnections.list().map(row => [row.profile.name, row.id]));
  const idOf = name => { const id = ids.get(name); if (!id) throw Error(`There is no data source ${name}.`); return id; };
  let isClosed = false;
  const window = {
    editor, vscode, database, dbConnections, schemaCatalog, treeObjects, view, definitions, contents, trouble, ids, idOf,
    run: (command, ...args) => vscode.commands.executeCommand(command, ...args),
    /** Keeps a data source of the server with its password. That tries the password once with a connection of its own, which is closed again. */
    async addSource(server, more) {
      const profile = server.profile(undefined, more);
      await dbConnections.save({ profile, password: server.password, rememberPassword: true }); ids.set(profile.name, profile.id); return profile.id;
    },
    /** Refresh on the row of a data source, which also connects it. Answers what was said. */
    refresh: async name => { const row = await window.row(name), { said } = await window.watch(() => window.run('rocketbrain.db.explorer.refresh', row)); await window.settled(); return said; },
    /** Deactivate on the row of a data source. */
    deactivate: async name => { const row = await window.row(name), { said } = await window.watch(() => window.run('rocketbrain.db.explorer.disconnectSource', row)); await window.settled(); return said; },
    /**
     * Draws the rows of the data sources, as a visible tree does, and waits until nothing runs and the tree has had no news for a while. A source
     * that was just connected counts its schemas then: its row says "1 of ?" until the answer comes, for ten seconds at most.
     */
    async settled() {
      const begun = Date.now(), isRunning = () => editor.contexts.get('rocketbrain.sqlRunning') === true;
      for (let before = -1, isCounting = false; before !== view.changes || isRunning() || isCounting;) {
        if (Date.now() - begun > 60000) throw Error('The app does not come to rest.');
        before = view.changes; const notes = await steady(async () => { const found = []; for (const row of await view.children()) found.push((await view.item(row)).description); return found; });
        isCounting = notes.some(note => /of \?$/u.test(note)) && Date.now() - begun < 10000; await delay(250);
      }
    },
    /** The row at the end of labels, from the row of the data source on. */
    row: (name, ...labels) => steady(async () => {
      let row = (await view.children()).find(item => item.profileId === idOf(name)); if (!row) throw Error(`${name} is not in the tree.`);
      for (const label of labels) {
        const rows = await view.children(row); row = rows.find(item => labelOf(item) === label);
        if (!row) throw Error(`${label} is not among the rows of ${name}: ${rows.map(labelOf).join(', ') || 'none'}.`);
      }
      return row;
    }),
    /** What the tree draws below a data source, as paths of labels, `depth` levels deep. A count or another note stands in brackets.
     * The collations and users of the server are left out: server-objects.integration.test.js is about them. */
    drawn: (name, depth = 3) => steady(async () => {
      const paths = [], walk = async (row, before, left) => {
        for (const child of left ? await view.children(row) : []) {
          if (child.kind === 'serverFolder') continue;
          const { description } = await view.item(child), own = [...before, labelOf(child)];
          paths.push(own.join(' / ') + (description ? ` (${description})` : '')); await walk(child, own, left - 1);
        }
      };
      await walk(await window.row(name), [], depth); return paths;
    }),
    /** What the row of a data source itself shows. */
    source: name => steady(async () => { const { description, contextValue, iconPath } = await view.item(await window.row(name)); return { count: description, active: /Active(?:#|$)/u.test(contextValue), icon: iconPath.id }; }),
    select: (...rows) => view.choose(...rows),
    /** Runs a command on a row the way the menu of the tree does: the row is chosen, then the command gets it. */
    onRow: async (command, row) => { view.choose(row); return window.run(command, row, [row]); },
    /** Opens the console of a data source as Jump to Query Console does, with this text when one is given. It connects by itself. */
    async console(name, text) {
      await window.run('rocketbrain.db.files.openDefaultConsole', { profileId: idOf(name) }); const { document } = vscode.window.activeTextEditor;
      if (text !== undefined && document.getText() !== text) { editor.change(document, text); await document.save(); }
      return document;
    },
    /** Shows the file of that console the way a restored tab does, which connects nothing. */
    async consoleFile(name) {
      const { profileDirectory } = require('../src/db/managed-console-files').createManagedConsoleFiles(Uri.file(storage));
      return (await vscode.window.showTextDocument(Uri.file(path.join(profileDirectory(idOf(name)), 'console.sql')))).document;
    },
    /** The names a console without a connection is completed with, as { names }, or { error }. They come from the disk after they were asked for. */
    async namesOf(document) {
      for (let turn = 0; turn < 20 && !database.profileCatalog.key(document); turn++) await delay(100);
      try { const { tables, views } = await database.profileCatalog.read(document); return { names: [...tables, ...views].map(item => item.name) }; } catch (error) { return { error: error.message }; }
    },
    /** Execute with the caret at the start: { rows } or { error }. */
    async execute(document) {
      const own = await vscode.window.showTextDocument(document); own.selection = new Selection(0, 0, 0, 0);
      let id; const { said } = await window.watch(async () => { id = await window.run('rocketbrain.runQuery'); }), record = database.results().find(item => item.id === id);
      return record?.result ? { rows: record.result.rows } : { error: record?.error ?? said.join('\n') };
    },
    /** The rows in the data tab a command brings to the front, as { at: 'A / shop / orders', rows }, or { error }. */
    async table(open) {
      editor.contexts.delete(PATH); const { said } = await window.watch(open), front = editor.contexts.get(PATH);
      if (!front) return { error: said.join('\n') };
      const [, source, schema, , name] = JSON.parse(front), at = [source, schema, name].join(' / ');
      for (let turn = 0; turn < 100; turn++, await delay(100)) {
        const tab = database.results().find(item => item.surface === 'table' && !item.closing && [item.sourceLabel, item.tableSchema, item.tableName].join(' / ') === at);
        if (tab?.result?.rows) return { at, rows: tab.result.rows.map(row => row.map(value => value === null ? null : String(value))) };
        if (tab?.error) return { at, error: tab.error };
      }
      return { at };
    },
    /** What the user was told and which windows of the app opened while `work` ran: { said, asked: [{ id, args }] }. The workbench tells the error of a command that fails. */
    async watch(work) {
      const said = editor.messages.length, asked = editor.asked.length, failed = [];
      try { await work(); } catch (error) { failed.push(`error: ${error.message}`); }
      return { said: [...editor.messages.slice(said).map(({ kind, message }) => `${kind}: ${message}`), ...failed], asked: editor.asked.slice(asked) };
    },
    async close() {
      if (isClosed) return; isClosed = true;
      await dbConnections.dispose?.(); await database.dispose(); await contents.dispose();
      for (const item of context.subscriptions.reverse()) await item?.dispose?.();
      closed();
    }
  };
  return window;
}

module.exports = { SCHEMAS, createPlace, startServer, startServers };
