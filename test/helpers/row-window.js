'use strict';

// Database Explorer of kept-explorer.js inside the editor of catalog-window.js, for the commands that take one of its rows. The texts of objects are read by
// the real module, and each column of a server is named after it, so a text of another server or schema than that of the row is seen at once.

const { registerObjectSources } = require('../../src/db/object-source-vscode');
const { answerQuestions, newEditor } = require('./catalog-window');
const { keptExplorer } = require('./kept-explorer');

/** A table that was read whole, so its definition is known without the server. */
const wholeTable = (name, ...columns) => ({ name, engine: 'InnoDB', collation: 'utf8mb4_general_ci', comment: '', columns: columns.map((column, at) => ({ name: column, type: 'int(11)', nullable: at > 0, defaultValue: at > 0 ? 'NULL' : null, extra: '', comment: '', ordinal: at + 1, primaryKey: at === 0 })),
  indexes: [{ name: 'PRIMARY', unique: true, primaryKey: true, type: 'BTREE', columns: [{ name: columns[0], ordinal: 1, prefixLength: null, collation: 'A' }] }], foreignKeys: [], checks: [] });
/** Two sources whose schemas and tables have the same names. The first column tells where a table is. */
const TWINS = Object.fromEntries(['a', 'b'].map(letter => [letter, { shown: ['shop', 'crm'], schemas: Object.fromEntries(['shop', 'crm'].map(schema => [schema, [wholeTable('orders', `${letter}_${schema}`, 'note'), { name: 'totals', kind: 'view', columns: [{ name: `${letter}_${schema}`, type: 'int', ordinal: 1 }] }]])) }]));

/**
 * All of keptExplorer, and { editor, database, objects, run(command, ...values), show() }: run() calls a registered command as the editor does, show() gives the text of the document that is
 * open now, and texts('a') what a server was asked for by the module of the texts since the last look. register(vscode, window) adds the module under test to the commands.
 */
function rowWindow({ servers = TWINS, register = () => {}, database: more, ...given } = {}) {
  const window = keptExplorer({ servers, ...given }), { vscode, sources, live, view, state } = window, editor = newEditor(), told = [];
  for (const [part, own] of Object.entries(editor.vscode)) if (typeof own === 'object') { for (const [name, value] of Object.entries(vscode[part] ?? {})) own[name] ??= value; vscode[part] = own; } else vscode[part] ??= own;
  const { onDidCloseTextDocument, registerTextDocumentContentProvider } = editor.vscode.workspace; Object.assign(vscode.workspace, { onDidCloseTextDocument, registerTextDocumentContentProvider });
  sources.onDidChange(({ sourceId, kind }) => { if (kind === 'connected') answerQuestions(sources.record(sourceId).db); });
  const front = () => sources.front(), database = { sources, liveRows: live, state, catalogSnapshot: () => front()?.metadata ?? null, liveCatalogSnapshot: () => front()?.metadata ?? null, activeConnectionProfile: () => front()?.connectedProfile ?? null,
    selectedDatabaseExplorerItem: () => view.activeItem, toldFailures: () => ({ mark: () => told.length, isTold: (error, since) => told.slice(since).includes(error.message) }),
    async openMysqlObjectData(object, where, options = {}) { editor.opened.push(['data', window.letterOf(options.sourceId ?? front()?.id), object, ...where ? [where] : []]); return 'rows'; }, ...more };
  const objects = registerObjectSources(vscode, { database, desktop: true, savedSourceCount: () => window.rows.length });
  const all = Object.assign(window, { ...editor, vscode, told, database, objects, run: (id, ...values) => editor.commands.get(id)(...values), show: () => editor.text(vscode.window.activeTextEditor.document.uri),
    texts: letter => window.servers[letter].asked?.splice(0) ?? [] });
  register(vscode, all); return all;
}

module.exports = { rowWindow, TWINS, wholeTable };
