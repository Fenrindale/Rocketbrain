'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { LiveConsoleService } = require('../../src/db/live/console-service');
const { createSqliteSource } = require('../../src/db/live/sqlite-source');
const { LiveGrid } = require('../../src/live-grid');
const { ResultsView } = require('../../src/results');
const { browserRuntime } = require('./browser-runtime');

const runtime = browserRuntime();

const SCHEMA = `CREATE TABLE crate(id INTEGER PRIMARY KEY, label TEXT, weight REAL DEFAULT 1.5); INSERT INTO crate VALUES (1,'pears',2),(2,'plums',3),(3,'figs',4);
  CREATE TABLE loose(a INTEGER, b TEXT); INSERT INTO loose VALUES (1,'x'),(1,'x'),(2,NULL);
  CREATE TABLE strict_one(id INTEGER PRIMARY KEY, name TEXT NOT NULL); INSERT INTO strict_one VALUES (1,'a')`;

/** A console on a real SQLite file with its results, as the workbench puts them together. */
async function consoleOf(t, answers = [], options) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-live-grid-')), file = path.join(folder, 'grid.sqlite');
  const db = new DatabaseSync(file);
  db.exec(SCHEMA);
  db.close();
  const service = new LiveConsoleService(createSqliteSource({ file }), options);
  t.after(async () => { await service.dispose(); fs.rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });
  await service.openSession('a', { readOnly: false });
  const vscode = { Uri: { joinPath: (base, ...parts) => path.posix.join(base, ...parts), file: value => value }, env: { clipboard: { writeText: async () => {} } },
    commands: { executeCommand: async () => {} }, window: { showErrorMessage: message => { throw Error(message); }, showWarningMessage: async () => undefined }, workspace: { isTrusted: true, getConfiguration: () => ({ get: (name, fallback) => fallback }) } };
  const asked = [], opened = [], kept = new Map();
  let grid;
  const host = new ResultsView(vscode, { extensionUri: '/virtual/rocketbrain', subscriptions: [], workspaceState: { get: () => undefined, update: async () => {} },
    globalState: { get: key => kept.get(key), update: async (key, value) => { kept.set(key, value); } } }, {
    editAction: (id, message) => grid.handle(id, message), resultPaged: id => grid.rebind(id), leaveGridChanges: id => grid.leaveChanges(id),
    canOpenDefinition: record => grid.canOpenDefinition(record.id), openDefinition: record => grid.openDefinition(record.id) });
  grid = new LiveGrid({ results: host, withSession: (id, action) => action(id, service), ask: async () => { asked.push(1); return answers.shift() ?? false; } });
  const run = async (sql, maxRows = 500) => {
    const console = { service, sessionId: 'a', dialect: 'sqlite', sql, current() {}, openDefinition: object => { opened.push(object); } };
    const id = host.begin(sql, 'grid.sqlite', { readOnly: false, pageLimit: maxRows, outputSchema: 'main', queryEditor: { uri: 'file:///console.sql', profileSessionId: 'a' },
      fetchPage: async (skipRows, maxRows) => { const page = await service.query(sql, { sessionId: 'a', skipRows, maxRows }); await grid.describe(console, page); return page; } });
    const result = await service.query(sql, { sessionId: 'a', maxRows });
    await grid.describe(console, result);
    host.finish(id, result);
    grid.bind(id, console);
    return host.history.find(record => record.id === id);
  };
  const read = async sql => (await service.query(sql, { sessionId: 'a' })).rows.map(row => row.map(value => value === null ? null : String(value)).join('|'));
  const send = (record, type, changes, more) => grid.handle(record.id, { type, requestId: 'r' + Math.random(), draftRevision: 1, ...(changes && { changes: { updates: [], inserts: [], deletes: [], ...changes } }), ...more });
  const output = () => host.databaseOutput.snapshot().map(entry => [entry.sql, entry.error ?? (entry.affectedRows ?? null)]);
  return { service, host, grid, vscode, run, read, send, asked, opened, output, kept };
}

/** The page with the results of a host, as the panel shows them. */
async function pageOf(t, host) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  // What the app still says to the page while the browser closes has nobody to hear it.
  let isClosed = false; t.after(() => { isClosed = true; return browser.close(); });
  const page = await browser.newPage({ viewport: { width: 1100, height: 520 } }), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => {
    const name = path.posix.basename(route.request().url());
    return /^results\.(?:js|css)$/u.test(name) ? route.fulfill({ status: 200, contentType: name.endsWith('.js') ? 'application/javascript' : 'text/css', body: fs.readFileSync(path.join(__dirname, '../../src/ui', name)) }) : route.abort();
  });
  let receive, posted = Promise.resolve();
  host.resolveWebviewView({ visible: true, show() {}, onDidDispose() {}, webview: { set html(value) { this.text = value; }, get html() { return this.text; }, cspSource: 'https://rocketbrain.test',
    asWebviewUri: uri => `https://rocketbrain.test/assets/${path.posix.basename(uri)}`, onDidReceiveMessage: handler => { receive = handler; return { dispose() {} }; },
    postMessage: data => (posted = posted.then(() => page.evaluate(payload => { window.dispatchEvent(new MessageEvent('message', { data: payload })); }, data)).catch(error => { if (!isClosed) throw error; })) } });
  await page.exposeFunction('__post', message => receive(message));
  await page.evaluate(() => { window.acquireVsCodeApi = () => ({ postMessage: message => { void window.__post(message); } }); });
  await page.setContent(host.panelView.webview.html, { waitUntil: 'networkidle' });
  return { page, errors, settled: async () => { for (let turn = 0; turn < 6; turn++) { await page.waitForTimeout(25); await posted; } } };
}

module.exports = { consoleOf, pageOf, runtime };
