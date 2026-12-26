'use strict';

// The data tabs of the window before (src/db/restored-tables.js): the one that was in front reads its rows, each other one waits for Load Data, and a tab whose table cannot be
// found again goes. First by itself, then in a whole window (test/several-sources-host.js) with a stand-in driver, at last the page in a browser.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const { createPlace } = require('./several-sources-host');
const { schemaServer } = require('./helpers/schema-server');
const { browserRuntime } = require('./helpers/browser-runtime');
const { ResultsView } = require('../src/results');
const { registerRestoredTables, tableOf, VIEW } = require('../src/db/restored-tables');

const TABLE = { sourceId: 'one', schema: 'app', name: 'trees', kind: 'table' }, TITLE = 'trees [A]';
/** A tab as Code OSS hands it over. */
function tabOf(title = TITLE, { active = true } = {}) {
  const gone = new Set(), received = new Set();
  return { title, active, visible: true, isGone: false, webview: { cspSource: 'https://rocketbrain.test', options: {}, html: '', asWebviewUri: address => address, onDidReceiveMessage: listener => { received.add(listener); return { dispose() {} }; }, postMessage: async () => true },
    send(message) { for (const listener of [...received]) listener(message); }, reveal() { this.active = true; }, onDidChangeViewState: () => ({ dispose() {} }), onDidDispose(listener) { gone.add(listener); return { dispose: () => gone.delete(listener) }; }, dispose() { this.isGone = true; for (const listener of [...gone]) listener(); } };
}
/** The window after a start, with `front` as the name of the tab in front. `opened` is what the workbench was asked for. */
function windowOf({ front = TITLE, isTrusted = true, viewType = `mainThreadWebview-${VIEW}` } = {}) {
  let serializer; const opened = [], said = [], grants = new Set(), database = { sources: { has: id => id === 'one' }, openMysqlObjectData: async (object, where, { tab, ...options }) => { opened.push({ object, where, waits: tab.waits, ...options }); if (database.failure) throw database.failure; } };
  const vscode = { workspace: { isTrusted, onDidGrantWorkspaceTrust: listener => { grants.add(listener); return { dispose: () => grants.delete(listener) }; } }, window: { tabGroups: { activeTabGroup: { activeTab: front && { label: front, input: { viewType } } } }, showErrorMessage: async text => { said.push(text); },
    registerWebviewPanelSerializer: (type, given) => { assert.equal(type, VIEW); serializer = given; return { dispose() { serializer = undefined; } }; } } };
  const registered = registerRestoredTables(vscode, { database });
  return { registered, opened, said, database, trust: () => { vscode.workspace.isTrusted = true; for (const grant of [...grants]) grant(); return delay(0); }, bring: async (panel, ...given) => { await serializer.deserializeWebviewPanel(panel, given.length ? given[0] : { table: TABLE }); await delay(0); return panel; } };
}

test('the tab in front at the start reads its rows without a question, and the others wait, also when they are chosen later', async () => {
  const window = windowOf(); await window.bring(tabOf()); await window.bring(tabOf('birds [A]', { active: false }), { table: { ...TABLE, name: 'birds' } }); await window.bring(tabOf(), { table: { ...TABLE, schema: 'other' } });
  assert.deepEqual(window.opened.map(({ object, waits, ...options }) => [object.schema, object.name, waits, options]), [['app', 'trees', false], ['app', 'birds', true], ['other', 'trees', true]].map(line => [...line, { where: undefined, sourceId: 'one', quiet: true }]));
  // A console was in front, so no table asks for anything.
  for (const start of [{ front: null }, { front: 'console [A]' }, { viewType: 'mainThreadWebview-another' }]) { const other = windowOf(start); await other.bring(tabOf()); assert.deepEqual(other.opened.map(({ waits }) => waits), [true]); }
  // The tab that was in front was closed before, or another one came first.
  const later = windowOf({ front: 'birds [A]' }); await later.bring(tabOf()); await later.bring(tabOf('birds [A]')); assert.deepEqual(later.opened.map(({ waits }) => waits), [true, true]);
});

test('a tab whose table or data source is not known goes, and one that cannot be opened says why', async () => {
  const window = windowOf();
  for (const state of [undefined, null, {}, { table: 'trees' }, { table: { ...TABLE, sourceId: 'gone' } }, { table: { ...TABLE, schema: '' } }, { table: { ...TABLE, name: { toString: () => 'x' } } }, { table: { ...TABLE, kind: 5 } }, { table: { ...TABLE, name: 'x'.repeat(300) } }]) assert.equal((await window.bring(tabOf(), state)).isGone, true);
  assert.deepEqual([window.opened, window.said], [[], []]); assert.deepEqual(tableOf({ table: { ...TABLE, password: 'word' } }), TABLE, 'nothing else is taken');
  window.database.failure = Error('No.'); assert.equal((await window.bring(tabOf())).isGone, true); assert.deepEqual(window.said, ['Rocketbrain: No.']);
});

test('nothing is asked for in a folder nobody trusts, and a tab that is closed meanwhile stays closed', async () => {
  const window = windowOf({ isTrusted: false }), kept = await window.bring(tabOf()), closed = await window.bring(tabOf('birds [A]')); assert.deepEqual(window.opened, []); closed.dispose();
  await window.trust(); assert.deepEqual([window.opened.map(({ object, waits }) => [object.name, waits]), kept.isGone], [[['trees', false]], false]);
  const ended = windowOf({ isTrusted: false }); await ended.bring(tabOf()); ended.registered.dispose(); await ended.trust(); assert.deepEqual(ended.opened, []);
});

const PORTS = { A: 3401, B: 3402 };

test('after a restart the data tab in front connects and reads, and another one waits for Load Data', { timeout: 90000 }, async t => {
  const logins = [], refusals = {}, asked = [], servers = Object.fromEntries(Object.keys(PORTS).map(name => [name, schemaServer({ app: [{ name: 'trees', columns: 2 }, { name: 'birds', columns: 2 }], other: [{ name: 'trees', columns: 2 }], information_schema: [], mysql: [] }, { answer: sql => {
    if (!/^SELECT t\.\*\s+FROM/u.test(sql)) return undefined; asked.push(`${name}: ${sql.replace(/\s+/gu, ' ').replace(/ LIMIT.*/u, '')}`); return [[1, name]]; } })]));
  t.mock.method(require('mysql2'), 'createConnection', options => { const name = Object.keys(PORTS).find(name => PORTS[name] === options.port), connection = servers[name].createConnection(options), { connect } = connection;
    connection.connect = done => { logins.push(name); if (refusals[name]) done(refusals[name]); else connect(done); }; return connection; });
  const place = await createPlace(t), before = await place.open(), tabs = window => window.database.results().filter(item => item.surface === 'table' && !item.closing), PATHS = [['A', 'app', 'trees'], ['A', 'other', 'trees'], ['B', 'app', 'birds']];
  for (const name of Object.keys(PORTS)) await before.addSource({ password: 'word', profile: () => ({ id: randomUUID(), name, host: 'db.example.test', port: PORTS[name], user: 'tester', database: 'app', tls: { mode: 'disabled' } }) });
  const idOf = Object.fromEntries(Object.keys(PORTS).map(name => [name, before.idOf(name)])), open = window => ([source, schema, name]) => window.table(() => window.run('rocketbrain.openTable', { sourceId: idOf[source], schema, name, kind: 'table' }));
  for (const way of PATHS) assert.equal((await open(before)(way)).error, undefined);
  const kept = tabs(before).map(({ address }) => ({ table: address })); assert.deepEqual(kept.map(({ table }) => table), PATHS.map(([source, schema, name]) => ({ sourceId: idOf[source], schema, name, kind: 'table' })));
  await before.close(); asked.length = 0;

  const start = async (front, more) => { const window = await place.open(); logins.length = 0; let serializer; Object.defineProperty(window.vscode.window.tabGroups, 'activeTabGroup', { value: { activeTab: { label: front, input: { viewType: `mainThreadWebview-${VIEW}` } } }, configurable: true });
    window.vscode.window.registerWebviewPanelSerializer = (_type, given) => { serializer = given; return { dispose() {} }; }; const registered = registerRestoredTables(window.vscode, { database: window.database }); t.after(() => registered.dispose());
    return { window, async bring(title, state, active = true) { const panel = tabOf(title, { active }); await serializer.deserializeWebviewPanel(panel, state); await delay(300); await window.settled(); return panel; }, ...more }; };
  const first = await start(TITLE), panel = await first.bring(TITLE, kept[0]), waiting = await first.bring(TITLE, kept[1], false), shown = () => tabs(first.window).map(({ state, waits, error, result }) => [state, waits, error, result?.rows[0][1]]);
  assert.deepEqual([shown(), asked, new Set(logins)], [[['done', undefined, undefined, 'A'], ['error', true, undefined, undefined]], ['A: SELECT t.* FROM trees t'], new Set(['A'])]);
  // Chosen, it still waits. Load Data in its page reads the table of its own schema.
  waiting.send({ type: 'ready' }); await delay(50); assert.equal(asked.length, 1); waiting.send({ type: 'reloadTable', id: tabs(first.window)[1].id }); await delay(300); assert.deepEqual([shown()[1], asked.at(-1)], [['done', undefined, undefined, 'A'], 'A: SELECT t.* FROM other.trees t']);
  // A table that was opened anew before its old tab was shown keeps the new tab. One that waits is read by a double click on it.
  assert.equal((await open(first.window)(PATHS[2])).error, undefined); assert.deepEqual([(await first.bring('birds [B]', kept[2])).isGone, tabs(first.window).length, panel.isGone], [true, 3, false]); await first.window.close();
  const second = await start('console'); await second.bring('birds [B]', kept[2]); assert.deepEqual([logins, tabs(second.window).map(({ waits }) => waits)], [[], [true]]); await open(second.window)(PATHS[2]); await delay(300); assert.deepEqual(tabs(second.window).map(({ result }) => result?.rows), [[[1, 'B']]]); await second.window.close();

  // A stopped server is told in the tab, and nobody is asked for anything until Load Data.
  refusals.A = Object.assign(Error('connect ECONNREFUSED 10.0.0.1:3401'), { code: 'ECONNREFUSED' }); const third = await start(TITLE), failed = await third.bring(TITLE, kept[0]);
  assert.deepEqual([tabs(third.window).map(({ state, error }) => [state, error]), third.window.editor.messages, third.window.editor.asked.filter(({ id }) => id === 'inputBox')], [[['error', 'Connection refused: connect.']], [], []]);
  refusals.A = undefined; failed.send({ type: 'ready' }); failed.send({ type: 'reloadTable', id: tabs(third.window)[0].id }); await delay(300); assert.equal(tabs(third.window)[0].result.rows[0][1], 'A');
});

const runtime = browserRuntime();

test('the page of a tab without rows has Load Data with its keys in the middle, and keeps which table it is of', { timeout: 60000, skip: runtime.skip }, async t => {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1000, height: 600 } }), errors = [], sent = []; page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => { const asset = route.request().url().split('/').at(-1); if (!['results.js', 'results.css'].includes(asset)) return route.abort(); return route.fulfill({ contentType: asset.endsWith('.js') ? 'application/javascript' : 'text/css', body: fs.readFileSync(path.join(__dirname, '../src/ui', asset), 'utf8') }); });
  let panel; const none = () => ({ dispose() {} }), vscode = { Uri: { joinPath: (root, ...parts) => path.posix.join(root, ...parts) }, ViewColumn: { Active: 1 }, workspace: { isTrusted: true, getConfiguration: () => ({ get: (_key, fallback) => fallback }), onDidChangeConfiguration: none, onDidGrantWorkspaceTrust: none },
    window: { showErrorMessage: message => errors.push(message), createWebviewPanel(type) { panel = tabOf(); panel.type = type; panel.webview.asWebviewUri = uri => `https://rocketbrain.test/${path.posix.basename(uri)}`; panel.webview.postMessage = async message => page.evaluate(data => { window.dispatchEvent(new MessageEvent('message', { data })); }, message); return panel; } } };
  const host = new ResultsView(vscode, { extensionUri: '/virtual/rocketbrain', subscriptions: [] }, { editAction: async () => {} }), begin = more => host.beginLiveTable({ key: randomUUID(), table: 'trees', schema: 'app', kind: 'table', sql: 'SELECT t.*\nFROM trees t', source: 'A', dialect: 'mysql', pager: {}, ...more });
  begin(); assert.equal(panel.type, 'rocketbrain.tableData', 'a table that is not found again has a tab of the kind that ends with its window'); const id = begin({ address: TABLE }); assert.equal(panel.type, VIEW); const own = panel;
  await page.exposeFunction('toHost', message => { sent.push(message); own.send(message); }); await page.addInitScript(() => { window.state = undefined; window.acquireVsCodeApi = () => ({ postMessage: message => window.toHost(message), getState: () => window.state, setState: state => { window.state = state; } }); });
  await page.route('https://rocketbrain.test/', route => route.fulfill({ contentType: 'text/html', body: own.webview.html })); await page.goto('https://rocketbrain.test/'); host.editState(id, { state: 'error', waits: true });
  const button = page.locator('#retry-table-load'), look = async () => ({ button: await button.isVisible() && await button.textContent(), keys: await page.locator('#table-load-error-actions').textContent(), message: await page.locator('#message').textContent(), status: await page.locator('#status').textContent() });
  await button.waitFor(); assert.deepEqual(await look(), { button: 'Load Data', keys: 'Load DataCtrl+F5', message: '', status: '' }); assert.deepEqual(await page.evaluate(() => window.state.table), TABLE);
  const { x, y, width, height } = await page.locator('#table-load-error-actions').boundingBox(); assert.ok(Math.abs(x + width / 2 - 500) < 5 && y > 200 && y + height < 400, `in the middle: ${y}`);
  const asks = () => sent.filter(({ type }) => type === 'reloadTable').map(({ id }) => id); await page.keyboard.press('Control+F5'); await delay(100); assert.deepEqual(asks(), [id]);
  // The answer to the first one, as LiveTables gives it when the attempt is over.
  host.editState(id, { editResponseId: sent.find(({ type }) => type === 'reloadTable').requestId }); await delay(100); await button.click(); await delay(100); assert.deepEqual(asks(), [id, id]);
  host.editState(id, { state: 'running', waits: undefined }); await button.waitFor({ state: 'hidden' }); await page.keyboard.press('Control+F5'); await delay(100); assert.equal(asks().length, 2);
  host.finish(id, undefined, 'Connection refused: connect.'); await button.waitFor(); assert.deepEqual(await look(), { button: 'Load Data', keys: 'Load DataCtrl+F5', message: 'Connection refused: connect.', status: 'Query failed' });
  assert.deepEqual(errors, []);
});
