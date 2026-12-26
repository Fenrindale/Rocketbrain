'use strict';

// Database Explorer with the actions of its rows, over the servers of kept-explorer.js. The actions, the rows, the sources and the texts of objects are the real
// ones; the windows are answered by the test. A server takes the statements an action runs, in a session that begins in the default schema of the connection as
// that of the workbench does, and changes its schemas by them: so a statement that means another schema or another server than its row is seen by what is left.

const { registerDatabaseExplorerActions } = require('../../src/db/database-explorer-actions-vscode');
const { registerTreeObjects } = require('../../src/db/tree-objects-vscode');
const { rowWindow, wholeTable } = require('./row-window');

const NAME = '(?:`((?:[^`]|``)+)`|([\\w$]+))', plain = (quoted, bare) => quoted === undefined ? bare : quoted.replaceAll('``', '`');
const STATEMENT = new RegExp(`^(create|drop|truncate|alter|rename|delete\\s+from)\\s+(?:(table|view|schema|procedure|function|trigger)\\s+)?(?:if exists\\s+)?${NAME}(?:\\.${NAME})?`, 'iu');
/** The schema and the object a statement means in a session that is in `current`. */
function objectOf(sql, current) {
  const found = STATEMENT.exec(sql.trim()); if (!found) throw Error(`The test server does not know this statement: ${sql}`);
  const first = plain(found[3], found[4]), second = plain(found[5], found[6]), what = found[2]?.toLowerCase() ?? 'table';
  return what === 'schema' ? { what, schema: first } : { what, schema: second === undefined ? current : first, name: second ?? first };
}

/** Two sources with the same tables in both of their schemas; `shop` is the default one of each. Only the number of rows, which a server knows, tells them apart. */
const tables = () => [wholeTable('orders', 'id', 'note'), wholeTable('items', 'id', 'label'), { name: 'totals', kind: 'view', columns: [{ name: 'id', type: 'int', ordinal: 1 }] }, { name: 'close_day', kind: 'procedure' }];
const EQUAL = Object.fromEntries(['a', 'b'].map(letter => [letter, { shown: ['shop', 'shop_test'], schemas: { shop: tables(), shop_test: tables() } }]));

/**
 * All of rowWindow, and
 *   act('drop', row, rows)    rocketbrain.db.tree.drop as the editor calls it, act('explorer.refresh', row) rocketbrain.db.explorer.refresh
 *   answers       { [command of a window]: request => what the user answers }. Without an entry the window is closed
 *   asked         the windows that were opened: [command without rocketbrain., request], and the other commands an action handed its row on to
 *   ran           what the servers were told: 'a shop_test.orders: drop table shop_test.orders;'
 *   chosen        the schemas the last statements chose for their session
 *   consoles      the texts of the query consoles that were opened: ['a', text]
 *   left('a')     what a server has by now: { schema: [names] }
 *   actions, live the actions themselves and the live rows; copied: what went to the clipboard
 *   models        the tables whose structure was asked for the Modify window: ['a', 'shop_test.orders']
 */
function actionWindow({ servers = structuredClone(EQUAL), liveConsoles, database: more, ...given } = {}) {
  const asked = [], ran = [], consoles = [], copied = [], models = [], answers = {}; let window, actions, stopAt;
  const letterAt = id => window.letterOf(id);
  const sessionOf = (sourceId, assertSource) => {
    const record = window.sources.record(sourceId); if (!record.db) throw Error('Connect the data source in Database Explorer first.');
    assertSource(); return record;
  };
  const database = {
    async runCatalogStatements({ statements, assertSource, sourceId }) {
      window.chosen.length = 0;
      const record = sessionOf(sourceId, assertSource), letter = letterAt(record.id), { server } = record.db; let current = record.db.config.database, completed = 0, failure;
      try {
        for (const sql of statements) {
          assertSource(); if (stopAt?.test(sql)) throw Error('The server refused this statement.');
          const use = new RegExp(`^use ${NAME};?$`, 'iu').exec(sql.trim());
          if (use) { current = plain(use[1], use[2]); window.chosen.push(current); if (!server.schemas[current]) throw Error(`Unknown database '${current}'`); completed++; continue; }
          const { what, schema, name } = objectOf(sql, current), own = server.schemas[schema]; if (!own) throw Error(`Unknown database '${schema}'`);
          const at = own.findIndex(item => (item.name ?? item) === name), change = /^\s*(drop (?:table|view|procedure|function|schema)|rename table)\b/iu.exec(sql)?.[1].toLowerCase();
          if (what !== 'schema' && !/^\s*create\b/iu.test(sql) && at < 0) throw Error(`Table '${schema}.${name}' does not exist`);
          if (change === 'drop schema') delete server.schemas[schema]; else if (change?.startsWith('drop')) own.splice(at, 1);
          else if (change === 'rename table') { const to = objectOf(`create table ${/\bto\s+(.+?);?\s*$/iu.exec(sql)[1]}`, current); server.schemas[to.schema].push({ ...own.splice(at, 1)[0], name: to.name }); }
          ran.push(`${letter} ${schema}${name === undefined ? '' : `.${name}`}: ${sql.replace(/\s+/gu, ' ')}`); completed++;
        }
      } catch (error) { failure = error; }
      // The workbench reads the default schema again, and no other.
      await window.sources.refresh(record.id, { schemas: [record.db.config.database], force: true, quiet: true }).catch(() => {});
      return { completed, attempted: completed > 0, failure };
    },
    async lendCatalogService(work, { assertSource, sourceId }) { const { db, id } = sessionOf(sourceId, assertSource); return work({ letter: letterAt(id), query: async sql => /SCHEMATA/u.test(sql) ? { rows: Object.keys(db.server.schemas).sort().map(name => [name]) } : { rows: [] } }); },
    async applyCatalogCreate({ assertSource, sourceId, ...request }) { const { db, id } = sessionOf(sourceId, assertSource); db.server.schemas[request.name] ??= []; ran.push(`${letterAt(id)} ${request.name}: ${request.sql}`); return { state: 'applied' }; },
    selectedDatabaseExplorerItems: () => window.view.selection, databaseExplorerChildren: row => window.tree.getChildren(row), revealDatabaseTreeItem: row => window.view.reveal(row), ...more };
  window = rowWindow({ servers, database, ...given, register(vscode, all) {
    const { commands } = all, documents = new Map();
    vscode.window.showWarningMessage = async text => { all.errors.push(text); }; vscode.window.showInformationMessage = async () => undefined; vscode.window.showOpenDialog = async () => [{ fsPath: 'C:\\in\\orders.csv' }];
    vscode.env.clipboard = { writeText: async text => { copied.push(text); } }; vscode.Position = class { constructor(line, character) { Object.assign(this, { line, character }); } }; vscode.Selection = vscode.Range; vscode.TextEditorRevealType ??= {};
    vscode.window.withProgress = (_, work) => work({ report() {} }, { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) });
    const { openTextDocument } = vscode.workspace, { showTextDocument } = vscode.window;
    vscode.workspace.getConfiguration ??= () => ({ get: (_key, usual) => usual, inspect: () => undefined });
    vscode.workspace.openTextDocument = async uri => documents.get(uri?.toString()) ?? openTextDocument(uri);
    vscode.window.showTextDocument = async (document, options) => { if (!documents.has(document.uri.toString())) return showTextDocument(document, options); return { document, revealRange() {}, async edit(write) { write({ insert: (_, text) => { consoles.push([document.letter, text]); } }); return true; } }; };
    vscode.commands.executeCommand = async (id, ...values) => {
      if (commands.has(id)) return commands.get(id)(...values); if (id === 'setContext') return undefined;
      if (id === 'rocketbrain.db.files.newConsole') { const uri = vscode.Uri.from({ scheme: 'console', path: `/${consoles.length}` }), letter = letterAt(values[0].profileId); documents.set(uri.toString(), { uri, letter, languageId: 'sql', getText: () => '' }); return uri; }
      asked.push([id.replace('rocketbrain.', ''), ...values]); return answers[id.replace('rocketbrain.', '')]?.(...values);
    };
    const context = { subscriptions: [] }, dbConnections = { list: () => all.rows, liveConsoles, toldFailures: all.database.toldFailures() };
    const sourceReaders = id => ({ ...all.objects.sourceReaders(id), async tableModel({ schema, name }) {
      models.push([letterAt(id), `${schema}.${name}`]); await all.sources.connect(id, { front: false });
      return { dialect: 'mariadb', model: { table: { name, schema }, columns: [{ id: 'c1', name: 'id' }, { id: 'c2', name: 'note' }], keys: [], foreignKeys: [], indexes: [], checks: [], triggers: [] } };
    } });
    registerDatabaseExplorerActions(context, vscode, { database: all.database, dbConnections, schemaCatalog: all.catalog });
    actions = registerTreeObjects(context, vscode, { database: all.database, dbConnections, objectSources: { ...all.objects, sourceReaders }, renames: () => ({ sourceRename: async (...values) => { asked.push(['files', ...values]); } }), scripts: () => ({ runOn: place => { asked.push(['script', place]); return 'started'; } }), generator: { show: request => { asked.push(['generator', request]); } } });
  } });
  return Object.assign(window, { asked, ran, chosen: [], consoles, copied, models, answers, get actions() { return actions; },
    act: (name, ...values) => window.run(`rocketbrain.db.${name.startsWith('explorer.') ? '' : 'tree.'}${name}`, ...values),
    /** The server refuses the statements that match from now on. */
    refuse(pattern) { stopAt = pattern; },
    left: letter => Object.fromEntries(Object.entries(window.servers[letter].schemas).map(([schema, items]) => [schema, items.map(item => item.name ?? item)])) });
}

module.exports = { actionWindow, EQUAL };
