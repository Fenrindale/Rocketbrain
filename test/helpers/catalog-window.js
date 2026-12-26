'use strict';

// A window as far as the schema catalog and the texts of objects need one, over the data sources of mysql-sources-fake.js. Both modules are the real
// ones; the servers answer the questions they ask from the same schemas as the reads.

const { registerObjectSources } = require('../../src/db/object-source-vscode');
const { registerSchemaCatalog } = require('../../src/db/schema-catalog-vscode');
const { createShownSchemas } = require('../../src/db/shown-schemas');
const { createSourceContents } = require('../../src/db/source-contents');
const { fakeSources } = require('./mysql-sources-fake');

/** What the editor remembers for a workspace: `kept`, a Map that a test looks into, and `writes`, the keys as they were written. */
function newMemento(values = {}) {
  const kept = new Map(Object.entries(values)), writes = [];
  return { kept, writes, get: key => structuredClone(kept.get(key)), async update(key, value) { writes.push(key); if (value === undefined) kept.delete(key); else kept.set(key, structuredClone(value)); } };
}

const KINDS = { "TABLE_TYPE IN ('BASE TABLE'": 'table', "TABLE_TYPE = 'VIEW'": 'view', "TABLE_TYPE = 'SEQUENCE'": 'sequence', "ROUTINE_TYPE = 'PROCEDURE'": 'procedure', "ROUTINE_TYPE = 'FUNCTION'": 'function', 'information_schema.TRIGGERS': 'trigger' };
const kindOf = sql => Object.entries(KINDS).find(([mark]) => sql.includes(mark))?.[1];

/** Lets a connection answer what the two modules ask. `asked` of its server gets 'schemas', 'list shop table', 'show shop.orders'. shut('question') of the server holds all of them back. */
function answerQuestions(db) {
  const { server, config } = db, plain = db._metadataQuery, objects = (schema, kind) => (server.schemas[schema] ?? []).map(item => typeof item === 'string' ? { name: item } : item).filter(item => (item.kind ?? 'table') === kind);
  server.asked ??= [];
  db._metadataSession = { connection: {} };
  db._metadataQuery = async (sql, values) => {
    if (sql === 'SELECT VERSION(), DATABASE()') return { rows: [[server.version, config.database]] };
    const list = /^SELECT \w+,\w+ FROM information_schema\.(\w+) /u.exec(sql), show = /^SHOW CREATE (?:TABLE|VIEW) `(.+)`\.`(.+)`$/u.exec(sql), isView = sql.startsWith('SHOW CREATE VIEW'), one = /^SELECT \w+ FROM information_schema\.\w+ .* LIMIT 2$/u.test(sql);
    if (!list && !show && !one) return plain(sql, values);
    if (list) server.asked.push(list[1] === 'SCHEMATA' ? 'schemas' : `list ${values[0]} ${kindOf(sql) ?? list[1].toLowerCase()}`);
    if (show) server.asked.push(`show ${show[1]}.${show[2]}`);
    await server.pass('question');
    if (isView) return { columns: ['View', 'Create View'], rows: [[show[2], `CREATE ALGORITHM=UNDEFINED DEFINER=\`root\`@\`localhost\` SQL SECURITY DEFINER VIEW \`${show[1]}\`.\`${show[2]}\` AS select 1 AS \`${config.host.split('.')[0]}_id\``]] };
    if (show) return { columns: ['Table', 'Create Table'], rows: [[show[2], `CREATE TABLE \`${show[2]}\` (\`${config.host.split('.')[0]}_id\` int NOT NULL)`]] };
    if (one) return { rows: objects(values[0], kindOf(sql)).filter(({ name }) => name === values[1]).map(({ name }) => [name]) };
    const after = values.at(-1), names = list[1] === 'SCHEMATA' ? Object.keys(server.schemas).map(name => [name, name]) : objects(values[0], kindOf(sql)).map(({ name }) => [values[0], name]);
    return { rows: names.filter(([, name]) => name > after).sort(([, one], [, other]) => one < other ? -1 : 1).slice(0, 101) };
  };
}

/** The editor these modules stand in: { vscode, commands, picks, asks, errors, shown, opened, text(uri) }. See catalogWindow for the lists; `commands` has what was registered, by its id. */
function newEditor() {
  const commands = new Map(), picks = [], asks = [], errors = [], shown = [], opened = [], providers = new Map(), nothing = () => ({ dispose() {} });
  const uriOf = parts => ({ ...parts, toString: () => [parts.scheme, ':', parts.path, parts.query && `?${parts.query}`, parts.fragment && `#${parts.fragment}`].filter(Boolean).join('') });
  const placeAt = (text, offset) => { const lines = text.slice(0, offset).split('\n'); return { line: lines.length - 1, character: lines.at(-1).length }; };
  const textOf = uri => providers.get(uri.scheme).provideTextDocumentContent(uri);
  const documentOf = uri => { const text = textOf(uri); return { uri, version: 1, isClosed: false, languageId: 'sql', getText: () => text, positionAt: offset => placeAt(text, offset) }; };
  const vscode = {
    EventEmitter: class { listeners = new Set(); event = listener => { this.listeners.add(listener); return { dispose: () => this.listeners.delete(listener) }; }; fire(value) { for (const listener of [...this.listeners]) listener(value); } dispose() { this.listeners.clear(); } },
    TreeItem: class { constructor(label, collapsibleState) { Object.assign(this, { label, collapsibleState }); } }, TreeItemCollapsibleState: { None: 0, Collapsed: 1 }, ThemeIcon: class {}, CancellationError: class extends Error {},
    Range: class { constructor(start, end) { Object.assign(this, { start, end }); } }, Location: class { constructor(uri, range) { Object.assign(this, { uri, range }); } }, Uri: { from: uriOf }, ProgressLocation: { Notification: 15 },
    workspace: { isTrusted: true, onDidCloseTextDocument: nothing, registerTextDocumentContentProvider(scheme, provider) { providers.set(scheme, provider); return nothing(); }, openTextDocument: async uri => documentOf(uri) },
    window: { registerTreeDataProvider: nothing, showErrorMessage: async text => { errors.push(text); }, showInputBox: async () => '', withProgress: (_, work) => work({ report() {} }, { isCancellationRequested: false }),
      async showQuickPick(items, { title, placeHolder } = {}) {
        asks.push({ title, placeHolder, labels: items.map(item => item.label), picked: items.filter(item => item.picked).map(item => item.label) }); const wanted = picks.shift();
        return typeof wanted === 'function' ? wanted(items) : Array.isArray(wanted) ? items.filter(item => wanted.includes(item.label)) : items.find(item => item.label === wanted);
      },
      async showTextDocument(document, options) { shown.push([document.uri.path, options?.selection?.start]); vscode.window.activeTextEditor = { document }; return { document }; } },
    commands: { registerCommand(id, action) { commands.set(id, action); return nothing(); }, executeCommand: async (id, ...values) => { opened.push([id, ...values]); } }, languages: { registerReferenceProvider: nothing }, env: {}
  };
  return { vscode, commands, picks, asks, errors, shown, opened, text: textOf };
}

/**
 * Data sources as in fakeSources, and the window: { catalog, objects, vscode, memento, contents, picks, asks, errors, told, shown, opened, run(command, argument), text(uri) }.
 *   picks   what the user takes from the next lists: labels, or a function of the choices. Without one the list is closed
 *   asks    the lists that were opened: { title, placeHolder, labels, picked }
 *   told    the texts of the failures that a balloon showed already
 */
function catalogWindow({ memento = newMemento(), isPlain = false, ...given } = {}) {
  let shownStore; const contents = createSourceContents(), told = [];
  const fake = fakeSources({ ...given, contents, shownStore: { get: id => shownStore.get(id), set: (id, names) => shownStore.set(id, names) } }), { sources, state } = fake;
  shownStore = createShownSchemas({ memento, recordOf: id => sources.record(id) });
  sources.onDidChange(({ sourceId, kind }) => { if (kind === 'connected') answerQuestions(sources.record(sourceId).db); });
  const { vscode, commands, picks, asks, errors, shown, opened, text } = newEditor();
  const front = () => sources.front(), database = { sources, catalogSnapshot: () => front()?.metadata ?? undefined, activeConnectionProfile: () => front()?.connectedProfile ?? null,
    toldFailures: () => ({ mark: () => told.length, isTold: (error, since) => told.slice(since).includes(error.message) }),
    async openMysqlObjectData(object, _where, { sourceId = front()?.id } = {}) { opened.push(['data', sourceId, object]); return 'rows'; } };
  const objects = registerObjectSources(vscode, { database, desktop: !isPlain, savedSourceCount: () => fake.rows.length });
  const catalog = registerSchemaCatalog({ workspaceState: memento }, vscode, { database, objectSources: objects });
  return { ...fake, state, contents, memento, vscode, objects, catalog, picks, asks, errors, told, shown, opened, run: (id, argument) => commands.get(id)(argument), text,
    /** What the server of a letter was asked since the last look. */
    questions: letter => fake.servers[letter].asked?.splice(0) ?? [], dispose() { catalog.dispose(); objects.dispose(); return sources.dispose(); } };
}

module.exports = { answerQuestions, catalogWindow, newEditor, newMemento };
