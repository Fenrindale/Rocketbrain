'use strict';

const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { registerDatabaseWorkbench } = require('../../src/database-workbench');
const { LiveConsoleService } = require('../../src/db/live/console-service');
const { MysqlService } = require('../../src/db/mysql');
const { createSqliteSource } = require('../../src/db/live/sqlite-source');
const { workstation } = require('../sql-file-profiles-host');
const { pageOn } = require('./results-page');

class Tree { refresh() {} dispose() {} }

/** A console of the real workbench on a data source, with the page of the Services window. `run(sql)` answers the record of its result. */
async function consoleOn(t, { dialect, service, preferences = {} }) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-result-pages-')), file = path.join(folder, 'console.sql');
  fs.writeFileSync(file, 'select 1;\n');
  const shell = workstation(folder, new Map()), id = randomUUID();
  let results, live;
  Object.assign(shell.vscode.Uri, { joinPath: (base, ...parts) => path.posix.join(String(base), ...parts) });
  Object.assign(shell.vscode.window, { createStatusBarItem: () => ({ show() {}, hide() {}, dispose() {} }), registerWebviewViewProvider: (_view, provider) => { results = provider; return { dispose() {} }; } });
  shell.vscode.workspace.getConfiguration = () => ({ get: (key, fallback) => preferences[key] ?? fallback, update: async (key, value) => { preferences[key] = value; } });
  shell.context.extensionUri = '/virtual/rocketbrain';
  const api = await registerDatabaseWorkbench(shell.context, shell.vscode, Tree, Tree, undefined, undefined, { sampleData: false });
  t.after(async () => { await api.dispose(); fs.rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });
  const uri = shell.vscode.Uri.file(file), name = 'one';
  api.attachConsoleConnector({ available: value => value === id, dialect: () => dialect, catalogKey: () => undefined, catalog: async () => ({}), connect: async () => undefined });
  await api.attachSqlFile(uri, { id, name });
  const { sessionId } = await api.openLiveConsole({ profile: { id, name }, label: name, endpoint: 'here', routeKey: `one:${id}`, dialect, createService: options => live = service(options, folder) }, { fileUri: uri.toString(), shown: true });
  const page = pageOn(results), document = await shell.vscode.workspace.openTextDocument(uri);
  await shell.vscode.window.showTextDocument(document);
  return { shell, api, results, page, get service() { return live; }, sessionId, async run(sql) {
    document.text = sql; document.version++;
    const made = await shell.run('rocketbrain.runQuery');
    assert.deepEqual(shell.errors, []);
    await page.settled();
    return results.history.find(record => record.id === made);
  } };
}
/** The same on a SQLite file that `schema` fills. `limits` is what one reading takes there. */
const sqliteConsole = (t, schema, preferences, limits) => consoleOn(t, { dialect: 'sqlite', preferences, service: (options, folder) => {
  const file = path.join(folder, 'one.sqlite'), db = new DatabaseSync(file);
  db.exec(schema); db.close();
  return new LiveConsoleService(createSqliteSource({ file }), { ...options, ...limits });
} });

/** A driver whose server has so many rows for every query that names `log`, each with a text of that `width`. `sent` takes those statements. */
function mariaDriver(sent, { rows = 1200, width = 0 } = {}) {
  const names = width ? ['id', 'body'] : ['id'], body = 'x'.repeat(width);
  return { createConnection(options) {
    const connection = new EventEmitter(), control = (sql, answer) => queueMicrotask(() => answer(null, { affectedRows: 0, serverStatus: 2 }));
    return Object.assign(connection, { options, threadId: 7, connect: done => queueMicrotask(() => done()), destroy() {}, end(done) { done?.(); }, pause() {}, resume() {}, execute: request => connection.query(request),
      query(request, answer) {
        if (typeof request === 'string') return control(request, answer);
        const query = new EventEmitter(), one = /count\(\*\)/iu.test(request.sql), own = /log/u.test(request.sql);
        if (own) sent.push(request.sql);
        queueMicrotask(() => {
          query.emit('fields', (own && !one ? names : ['id']).map(name => ({ name })));
          for (let at = 1; at <= (one || !own ? 1 : rows); at++) query.emit('result', one ? [rows] : own && width ? [at, body] : [at]);
          query.emit('end');
        });
        return query;
      } });
  } };
}
const mariaService = (sent, size) => new MysqlService({ host: '127.0.0.1', port: 3306, user: 'tester', password: 'test-only', database: 'app' }, mariaDriver(sent, size));

module.exports = { consoleOn, sqliteConsole, mariaService };
