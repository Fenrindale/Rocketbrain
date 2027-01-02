'use strict';

// Consoles and SQL files with everything that is behind their marks: the profile (inspections-vscode.js), the dialects of the files, the analysis (src/db/sql-vscode.js), the live
// inspections and the part of the workbench that gives a problem its severity. Only VS Code, the files and the servers are stand-ins.

const fs = require('node:fs');
const path = require('node:path');
const { buildSync } = require('esbuild');
const { EventEmitter, inspectionsHost } = require('./inspections-host');
const { registerSQLAnalysis } = require('../../src/db/sql-vscode');
const { registerSqlDialects } = require('../../src/db/sql-dialects-vscode');
const { ACT, registerLiveInspections } = require('../../src/inspections/java-live');

let loaded;
/** createInspectionProblems of the workbench. */
function workbenchProblems() {
  if (loaded) return loaded; const own = { exports: {} };
  const code = buildSync({ entryPoints: [path.join(__dirname, '../../desktop/workbench/rocketbrainInspectionProblems.ts')], bundle: true, write: false, format: 'cjs', platform: 'node', external: ['../../base/*', '../../editor/*', '../../platform/*', '../contrib/*'] }).outputFiles[0].text;
  new Function('module', 'exports', 'require', code)(own, own.exports, name => /commands\.js$/u.test(name) ? { CommandsRegistry: { registerCommand() {} }, ICommandService: 'commands' } : /uri\.js$/u.test(name) ? { URI: { parse: text => ({ toString: () => text }) } } : /model\.js$/u.test(name) ? { IModelService: 'models' } : { IMarkerService: 'markers' });
  return loaded = own.exports.createInspectionProblems;
}
const wait = time => new Promise(resolve => { setTimeout(resolve, time); });
async function until(check, what = 'It did not happen.', time = 15_000) { const end = Date.now() + time; for (;;) { const value = await check(); if (value) return value; if (Date.now() > end) throw Error(what); await wait(10); } }

class Position { constructor(line, character) { this.line = line; this.character = character; } }
class Range { constructor(start, end) { this.start = start; this.end = end; } }
class Kind { constructor(value) { this.value = value; } contains(other) { return other.value === this.value || other.value.startsWith(`${this.value}.`); } }

/**
 * consoles: { name: { dialect, catalog } }, dialect undefined for the consoles of MySQL; files: what stands in the project; dialects: the text of .idea/sqldialects.xml; metadata: the
 * catalog of the connection of the Java mode; inScopes: { file: [names of scopes] }; root: a folder on the disk that is the project instead; settings: { 'section.name': value }.
 */
async function sqlDesk(t, { mode = 'intellij', consoles = {}, files = {}, dialects, metadata, inScopes = {}, root = '/project', settings = {}, ...options } = {}) {
  const host = await inspectionsHost(t, { mode, files }), { vscode, disk, commands, told, at } = host, events = {}, made = [], ran = [], said = [], answers = new Map(), documents = new Map(), state = { catalogs: new Map() };
  const event = name => (events[name] ??= new EventEmitter()).event, raw = new Map(), owners = [], markers = { read: () => [], changeOne: (owner, resource, data) => { raw.set(`${owner}\n${resource}`, data); }, changeAll() {} };
  const problems = workbenchProblems()(markers, { line: () => undefined, scopes: async uris => commands.get('rocketbrain.inspections.scopes')(uris) }), severity = value => ({ 0: 8, 1: 4, 2: 2, 3: 1 })[value];
  if (Object.keys(inScopes).length) host.api.useScopes({ named: () => [...new Set(Object.values(inScopes).flat())].map(name => ({ name, id: name, pattern: name })), members: async (ids, uris) => uris.map(uri => (inScopes[uri.split(/[\\/]/u).at(-1)] ?? []).filter(id => ids.includes(id))) });
  const uriOf = file => vscode.Uri.file(file), open = (file, given) => {
    const key = uriOf(file).toString(); if (documents.has(key)) return documents.get(key); let text = given ?? disk.get(file) ?? (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '');
    const document = { uri: uriOf(file), languageId: 'sql', version: 1, isClosed: false, getText: () => text, get lineCount() { return text.split('\n').length; }, lineAt: line => ({ text: text.split('\n')[line] }),
      offsetAt: ({ line, character }) => text.split('\n').slice(0, line).reduce((sum, own) => sum + own.length + 1, 0) + character, positionAt: offset => { const before = text.slice(0, offset); return new Position(before.split('\n').length - 1, offset - before.lastIndexOf('\n') - 1); },
      set(value, contentChanges = [{ rangeOffset: 0, rangeLength: text.length, text: value }]) { text = value; document.version++; events.change?.fire({ document, contentChanges }); } };
    documents.set(key, document); vscode.workspace.textDocuments.push(document); events.open?.fire(document); return document;
  };
  Object.assign(vscode, { Position, Range, Selection: Range, DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2, Hint: 3 }, DiagnosticTag: { Unnecessary: 1, Deprecated: 2 }, CodeActionKind: { QuickFix: new Kind('quickfix'), Refactor: new Kind('refactor') }, CodeActionTriggerKind: { Invoke: 1, Automatic: 2 },
    CodeAction: class { constructor(title, kind) { this.title = title; this.kind = kind; } }, WorkspaceEdit: class { constructor() { this.parts = []; } replace(uri, range, text) { this.parts.push({ uri, range, text }); } },
    Location: class { constructor(uri, range) { this.uri = uri; this.range = range; } } });
  vscode.Uri.parse = text => uriOf(text.replace(/^file:/u, ''));
  vscode.languages = new Proxy({ registerDefinitionProvider(selector, provider) {
    if (selector.language === 'sql') state.definition = provider;
    return { dispose() {} };
  }, registerCodeActionsProvider: (selector, provider) => { made.push(provider); return { dispose() {} }; }, createDiagnosticCollection: name => {
    const owner = `${name}#${owners.length}`, forget = uri => { problems && markers.changeOne(owner, uri, []); }; owners.push(owner);
    return { set: (uri, list) => markers.changeOne(owner, uri, list.map(item => ({ code: item.code, source: item.source, message: item.message, tags: item.tags, severity: severity(item.severity), startLineNumber: item.range.start.line + 1, startColumn: item.range.start.character + 1, endLineNumber: item.range.end.line + 1, endColumn: item.range.end.character + 1 }))), delete: forget,
      clear() { for (const document of documents.values()) forget(document.uri); }, dispose() {} };
  } }, { get: (target, name) => target[name] ?? (() => ({ dispose() {} })) });
  Object.assign(vscode.window, { visibleTextEditors: [], onDidChangeVisibleTextEditors: event('visible'), onDidChangeActiveTextEditor: event('active'), showErrorMessage: async text => { said.push(text); }, showTextDocument: async document => { state.editor = { document }; return state.editor; } });
  Object.assign(vscode.workspace, { onDidChangeTextDocument: event('change'), onDidCloseTextDocument: event('close'), onDidOpenTextDocument: event('open'), onDidSaveTextDocument: event('save'), onDidChangeConfiguration: event('configuration'), onDidGrantWorkspaceTrust: event('trust'),
    getConfiguration: section => ({ get: (name, usual) => settings[`${section}.${name}`] ?? usual }), openTextDocument: async uri => open(uri.path), findFiles: async () => [], applyEdit: async edit => {
      const document = open(edit.parts[0].uri.path), text = document.getText(), parts = edit.parts.map(item => [document.offsetAt(item.range.start), document.offsetAt(item.range.end), item.text]).sort((a, b) => b[0] - a[0] || b[1] - a[1]);
      document.set(parts.reduce((now, [from, to, words]) => now.slice(0, from) + words + now.slice(to), text), parts.map(([from, to, words]) => ({ rangeOffset: from, rangeLength: to - from, text: words }))); return true;
    }, getWorkspaceFolder: uri => /^[\\/]/u.test(uri.path.slice(root.length)) && uri.path.startsWith(root) ? { uri: uriOf(root) } : undefined, saveAll: async () => {} });
  vscode.workspace.workspaceFolders = [{ name: 'shop', uri: uriOf(root) }];
  const execute = vscode.commands.executeCommand; vscode.commands.executeCommand = async (id, ...args) => { ran.push([id, ...args]); if (id === 'rocketbrain.desktop.inspections.use') problems.use(args[0]); await execute(id, ...args); return answers.get(id)?.(...args) ?? commands.get(id)?.(...args); };
  problems.use(host.table());
  const context = { subscriptions: [], globalStorageUri: uriOf('/ide'), globalState: { get: () => undefined, update: async () => {} } }, nameOf = document => path.basename(document.uri.path), consoleOf = document => consoles[nameOf(document)];
  const own = registerSqlDialects(vscode, { getMode: () => at.mode, readFile: async file => { if (!dialects || !/sqldialects\.xml$/u.test(file)) throw Object.assign(Error('none'), { code: 'ENOENT' }); return dialects; }, writeFile: async () => {}, makeFolder: async () => {} }); await own.reload();
  const changed = new EventEmitter(), sessions = new EventEmitter(), sql = registerSQLAnalysis(context, vscode, { catalog: async () => metadata, catalogSnapshot: () => metadata, onDidChangeDatabase: changed.event, desktop: true, isProfileConsole: document => Boolean(consoleOf(document)), liveDialect: document => consoleOf(document)?.dialect,
    profileCatalog: { key: document => consoleOf(document) && `source of ${nameOf(document)}`, read: async document => { state.catalogs.set(nameOf(document), consoleOf(document).catalog); return consoleOf(document).catalog; } }, onDidChangeProfileSessions: sessions.event, inspectionOn: code => host.api.reportsCode('sql', code), onInspectionsChanged: host.api.onDidChange, ...options });
  const java = { start: async () => {}, projectSdks: { list: () => [] }, requestWorkspaceCommand: async () => ({}), workbench: { onDidChange: event('build'), refresh: async () => ({ projects: [] }) } }, live = registerLiveInspections(context, vscode, { java, inspections: host.api, engine: () => undefined, output: { appendLine: text => said.push(text) } });
  t.after(() => { sql.dispose(); live.dispose(); own.dispose(); for (const item of context.subscriptions) item.dispose?.(); });
  const provider = made.find(item => String(item.provideCodeActions).includes('stateNow')), key = document => document.uri.toString();
  /** What the editor shows: "line:column code severity", severity 8 an error, 4 a warning, 2 a weak one, with "grey" for what is not used. */
  const shown = document => [...raw].filter(([name]) => name.split('\n')[1] === key(document)).flatMap(([, list]) => list).sort((a, b) => a.startLineNumber - b.startLineNumber || a.startColumn - b.startColumn || (a.code < b.code ? -1 : 1));
  const marks = document => shown(document).map(item => `${item.startLineNumber}:${item.startColumn} ${item.code} ${item.severity}${item.tags?.includes(1) ? ' grey' : ''}`);
  /** The marks once they are those of the text as it is now and the catalog of its data source arrived. */
  const settled = async document => { await until(() => !consoleOf(document)?.catalog || state.catalogs.get(nameOf(document)) === consoleOf(document).catalog, 'The catalog did not come.'); await wait(30); await api.stateNow(document, 10_000); await wait(320); return marks(document); };
  const api = { stateNow: (document, most) => host.api.liveOf(key(document)).stateNow(document, most) };
  const actions = async (document, words, by = 0, triggerKind = 1) => { const point = document.positionAt(document.getText().indexOf(words) + by); return provider.provideCodeActions(document, new Range(point, point), { triggerKind }); };
  const take = async (document, action) => { if (action.edit) await vscode.workspace.applyEdit(action.edit); if (action.command) await commands.get(action.command.command)(...action.command.arguments); };
  return { ...host, context, java, vscode, events, ran, said, answers, state, open, sql, dialects: own, marks, shown, settled, actions, take, provider, changed, sessions, stateNow: api.stateNow, act: request => commands.get(ACT)(request), show: (...list) => { vscode.window.visibleTextEditors = list.map(document => ({ document })); events.visible?.fire(); }, told };
}

const column = (name, type, more) => ({ name, type, nullable: true, primaryKey: false, defaultValue: null, extra: '', ...more });
/** The catalog of a data source with two tables. Oracle and H2 keep names without quotes in capitals. */
const inCapitals = table => ({ name: table.name.toUpperCase(), columns: table.columns.map(own => ({ ...own, name: own.name.toUpperCase() })) });
const shop = (dialect, more) => ({ database: { sqlite: 'main', postgresql: 'public', h2: 'PUBLIC', oracle: 'SHOP' }[dialect] ?? 'shop', dialect, sqlMode: [], serverVersion: '8.0.36', tableNameCaseSensitive: false, visibility: 'current-account', loadedAt: 'x', coverage: { tables: 'loaded', columns: 'loaded' }, complete: true, semanticContextObserved: true, routines: [], views: [],
  tables: [{ name: 'customer', columns: [column('id', 'int', { nullable: false, primaryKey: true }), column('name', 'varchar(100)', { nullable: false }), column('city', 'varchar(40)')] },
    { name: 'invoice', columns: [column('id', 'int', { nullable: false, primaryKey: true }), column('customer_id', 'int', { nullable: false }), column('total', 'decimal(10,2)')] }].map(table => dialect === 'h2' || dialect === 'oracle' ? inCapitals(table) : table), ...more });

module.exports = { shop, sqlDesk, until, wait };
