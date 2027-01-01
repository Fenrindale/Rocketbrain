'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { LiveConsoleService } = require('../../src/db/live/console-service');
const { createSqliteSource } = require('../../src/db/live/sqlite-source');
const { LiveGrid } = require('../../src/live-grid');
const { LiveTables } = require('../../src/live-table');
const { ResultsView } = require('../../src/results');
const { browserRuntime } = require('./browser-runtime');

const runtime = browserRuntime();

const SCHEMA = `CREATE TABLE big(n INTEGER PRIMARY KEY, label TEXT); WITH RECURSIVE c(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM c WHERE i < 25) INSERT INTO big SELECT i, 'row ' || i FROM c;
  CREATE VIEW small AS SELECT * FROM big WHERE n < 4`;

/** Tables of a real SQLite file with the panels the workbench would give them. */
async function tablesOf(t, { answers = [], size = 10, more = '', memory = {}, service: made, limits } = {}) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-live-table-')), file = path.join(folder, 'grid.sqlite');
  const db = new DatabaseSync(file);
  db.exec(SCHEMA + more);
  db.close();
  const panels = [], contexts = {}, asked = [], opened = [], clipped = [], remembered = new Map(Object.entries(memory));
  let grid, tables, width = size;
  const vscode = { Uri: { joinPath: (base, ...parts) => path.posix.join(base, ...parts), file: value => value }, env: { clipboard: { writeText: async text => { clipped.push(text); } } }, ViewColumn: { Active: -1 },
    commands: { executeCommand: async (id, key, value) => { if (id === 'setContext') contexts[key] = value; } }, workspace: { isTrusted: true },
    window: { showErrorMessage: message => { throw Error(message); }, createWebviewPanel(_type, title) {
      const closing = [], viewing = [], panel = { title, active: true, visible: true, reveal() { panel.revealed = (panel.revealed ?? 0) + 1; }, onDidDispose: listener => { closing.push(listener); return { dispose() {} }; },
        onDidChangeViewState: listener => { viewing.push(listener); return { dispose() {} }; }, dispose() { if (!panel.closed) { panel.closed = true; for (const listener of closing) listener(); } },
        webview: { html: '', cspSource: 'https://rocketbrain.test', asWebviewUri: uri => `https://rocketbrain.test/assets/${path.posix.basename(uri)}`,
          onDidReceiveMessage: handler => { panel.receive = handler; return { dispose() {} }; }, postMessage: async data => panel.post?.(data) } };
      panels.push(panel);
      return panel;
    } } };
  const host = new ResultsView(vscode, { extensionUri: '/virtual/rocketbrain', subscriptions: [], workspaceState: { get: () => undefined, update: async () => {} } }, {
    editAction: (id, message) => tables.has(id) ? tables.handle(id, message) : grid.handle(id, message), resultPaged: id => tables.paged(id), leaveGridChanges: id => grid.leaveChanges(id),
    canOpenDefinition: record => tables.canOpenDefinition(record.id), openDefinition: record => tables.openDefinition(record.id),
    tableTransaction: (clientId, action) => tables.transaction(clientId, action), clientSessions: () => tables.sessions().map(({ clientId, state }) => ({ clientId, ...state })),
    resultClosed: id => { grid.forget(id); tables.closed(id); }, tablePanelClosed: record => host.dropTableResult(record.id) });
  grid = new LiveGrid({ results: host, withSession: () => { throw Error('A table has its own session.'); }, ask: async () => { asked.push(1); return answers.shift() ?? false; } });
  tables = new LiveTables({ results: host, grid, pageSize: () => width, memory: { read: key => remembered.get(key), write: (key, value) => remembered.set(key, value) } });
  t.after(async () => { await tables.dispose(); fs.rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });
  const services = [], changed = [];
  const open = async (table = 'big', kind = 'table') => {
    const id = await tables.open({ key: table, source: { id: 's1', name: 'grid.sqlite' }, table, schema: 'main', kind, dialect: 'sqlite', openDefinition: () => opened.push(table), changed: change => changed.push(change),
      createService: () => { const service = made?.(file) ?? new LiveConsoleService(createSqliteSource({ file }), limits); services.push(service); return service; } });
    return host.history.find(record => record.id === id);
  };
  const read = sql => { const other = new DatabaseSync(file); try { return other.prepare(sql).all().map(row => Object.values(row).join('|')); } finally { other.close(); } };
  const send = (record, type, more) => tables.handle(record.id, { type, requestId: 'r' + Math.random(), draftRevision: 1, ...more });
  const change = more => ({ changes: { updates: [], inserts: [], deletes: [], ...more } });
  const output = () => host.databaseOutput.snapshot().map(entry => [entry.connected && '(connected)', entry.sql?.replaceAll('\n', ' ') ?? entry.message].filter(Boolean).join(' '));
  return { host, tables, panels, contexts, open, read, send, change, asked, output, opened, clipped, services, changed, resize: value => { width = value; } };
}

/** The page of a table in a browser. `hold` keeps its next rows back, and `holdMessages` what the page says to the host; each answers what lets them go. */
async function tablePage(t, options) {
  const all = await tablesOf(t, { answers: [false], ...options }), { panels, host, open, services } = all, record = await open(options?.table), panel = panels[0], service = services[0], query = service.query.bind(service);
  let rows, messages; service.query = async (...values) => { await rows; return query(...values); };
  const hold = () => { let release; rows = new Promise(resolve => { release = resolve; }); return release; }, holdMessages = () => { let release; messages = new Promise(resolve => { release = resolve; }); return release; };
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  // What the app still says to the page while the browser closes has nobody to hear it.
  let isClosed = false; t.after(() => { isClosed = true; return browser.close(); });
  const page = await browser.newPage({ viewport: { width: 1200, height: 520 } }), errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => { const name = path.posix.basename(route.request().url());
    return /^results\.(?:js|css)$/u.test(name) ? route.fulfill({ status: 200, contentType: name.endsWith('.js') ? 'application/javascript' : 'text/css', body: fs.readFileSync(path.join(__dirname, '../../src/ui', name)) }) : route.abort(); });
  let posted = Promise.resolve(); panel.post = data => (posted = posted.then(() => page.evaluate(payload => { window.dispatchEvent(new MessageEvent('message', { data: payload })); }, data)).catch(error => { if (!isClosed) throw error; }));
  await page.exposeFunction('__post', async message => { await messages; return panel.receive(message); });
  await page.evaluate(() => { window.acquireVsCodeApi = () => ({ postMessage: message => { void window.__post(message); }, getState() {}, setState() {} }); });
  await page.setContent(panel.webview.html, { waitUntil: 'networkidle' });
  const settled = async () => { for (let turn = 0; turn < 6; turn++) { await page.waitForTimeout(25); await posted; } };
  host.send(); await settled();
  return { ...all, record, page, errors, hold, holdMessages, settled, enter: async (text = '') => { await page.keyboard.type(text); await page.keyboard.press('Enter'); },
    texts: async () => [await page.inputValue('#table-where'), await page.inputValue('#table-order')], sort: name => page.locator('#grid thead th').nth(name).getByRole('button', { name: /sort/iu }).first().click() };
}

module.exports = { tablesOf, tablePage, runtime };
