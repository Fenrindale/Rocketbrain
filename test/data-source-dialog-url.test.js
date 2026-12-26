'use strict';

// The URL of Data Sources and Drivers while Host, Port and Database are typed, over the real commands and the real session: the
// installed 0.494.0 kept the first URL until OK, and refused OK when the URL was then corrected by hand.

const assert = require('node:assert/strict');
const path = require('node:path');
const { setImmediate: flush } = require('node:timers/promises');
const test = require('node:test');
const { registerConnectionProfiles } = require('../src/db/connection-profiles-vscode');
const { createDataSourceDialogSession } = require('../src/db/data-source-dialog-session');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const none = () => ({ dispose() {} });
/** The commands of the extension: said keeps the notices of the main window, answers what the windows of the desktop are given. */
function extension(answers = {}) {
  const commands = new Map(), state = new Map(), said = [], database = { connectMysql: async () => {}, disconnectMysql() {}, activeConnectionProfile: () => null, onDidChangeDatabase: none, refreshDatabaseExplorer() {}, selectedDatabaseExplorerItem: () => undefined };
  const vscode = { workspace: { isTrusted: true }, EventEmitter: class { event = none; fire() {} dispose() {} }, TreeItemCollapsibleState: { Expanded: 2, Collapsed: 1, None: 0 },
    commands: { registerCommand(id, run) { commands.set(id, run); return none(); }, executeCommand: async (id, ...args) => (commands.get(id) ?? answers[id])?.(...args) },
    window: { registerTreeDataProvider: none, createTreeView: () => ({ visible: false, onDidChangeActiveItem: none, onDidChangeSelection: none, onDidChangeVisibility: none, dispose() {} }),
      showErrorMessage: async text => { said.push(text); }, showWarningMessage: async text => { said.push(text); } } };
  const context = { subscriptions: [], workspaceState: { get: (key, fallback) => state.get(key) ?? fallback, async update(key, value) { state.set(key, structuredClone(value)); } }, secrets: { async get() {}, async store() {}, async delete() {} } };
  const api = registerConnectionProfiles(context, vscode, { database, desktop: true, getMode: () => 'datagrip', createService: () => ({}) });
  return { api, said, database, run: (id, ...args) => commands.get(id)(...args) };
}
const inside = element => element.children.flatMap(child => [child, ...inside(child)]);
async function openWindow(provider) {
  const own = extension(), id = name => 'rocketbrain.connections.' + name, externalCommands = Object.fromEntries(['dialogOpen', 'dialogAction'].map(name => [id(name), request => own.run(id(name), request)]));
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands });
  const window = () => workbench.auxiliaryWindows.flatMap(item => item.container.children).find(child => child.className?.includes('rb-datasources-backdrop'))?.children[0];
  const settle = async () => { for (let turn = 0; turn < 6; turn++) await flush(); };
  const field = label => inside(window()).find(child => child.attributes.get('aria-label') === label), press = async label => { inside(window()).find(child => child.tag === 'button' && child.textContent === label).click(); await settle(); };
  const type = async (label, value) => { field(label).value = value; field(label).listeners.get('input')(); await settle(); };
  await workbench.commands.executeCommand('rocketbrain.desktop.newDataSourceDialog'); await settle();
  await press(provider); await type('User', 'dev'); field('Save').value = 'never'; field('Save').listeners.get('change')();
  return { ...own, window, field, press, type, settle, status: () => inside(window()).find(child => child.className?.includes('rb-datasources-status')).textContent };
}

test('the URL follows Host, Port and Database as they are typed', async () => {
  for (const [provider, scheme, first] of [['MariaDB', 'mariadb', 'jdbc:mariadb://localhost:3306'], ['MySQL', 'mysql', 'jdbc:mysql://localhost:3306']]) {
    const item = await openWindow(provider), url = item.field('URL');
    try {
      assert.equal(url.value, first);
      await item.type('Host', '127.0.0.1'); assert.equal(url.value, `jdbc:${scheme}://127.0.0.1:3306`);
      await item.type('Port', '1'); assert.equal(url.value, `jdbc:${scheme}://127.0.0.1:1`);
      await item.type('Database', 'shop'); assert.equal(url.value, `jdbc:${scheme}://127.0.0.1:1/shop`);
      // Another field leaves it alone, and the page was not drawn anew under the hand that types.
      await item.type('Name', 'Shop'); assert.equal(url.value, `jdbc:${scheme}://127.0.0.1:1/shop`); assert.equal(item.field('URL'), url);
      await item.press('Apply'); assert.equal(item.field('URL').value, `jdbc:${scheme}://127.0.0.1:1/shop`);
      assert.deepEqual(item.api.list().map(({ profile }) => [profile.name, profile.host, profile.port, profile.database]), [['Shop', '127.0.0.1', 1, 'shop']]);
      assert.deepEqual(item.said, []);
    } finally { await item.api.dispose(); }
  }
});

test('a URL corrected by hand after Host, Port and Database is the one that is saved', async () => {
  const item = await openWindow('MariaDB');
  try {
    await item.type('Host', 'db.invalid'); await item.type('Port', '1'); await item.type('Database', 'shop');
    await item.type('URL', 'jdbc:mariadb://localhost:2/books');
    assert.equal(item.field('URL').value, 'jdbc:mariadb://localhost:2/books');
    await item.press('Apply');
    assert.deepEqual(item.api.list().map(({ profile }) => [profile.host, profile.port, profile.database, profile.jdbcUrl]), [['localhost', 2, 'books', 'jdbc:mariadb://localhost:2/books']]);
    assert.deepEqual(item.said, []);
  } finally { await item.api.dispose(); }
});

test('Host typed after the URL wins again', async () => {
  const item = await openWindow('MariaDB');
  try {
    await item.type('URL', 'jdbc:mariadb://localhost:2/books'); await item.type('Host', '127.0.0.1');
    assert.equal(item.field('URL').value, 'jdbc:mariadb://127.0.0.1:3306');
    await item.press('Apply');
    assert.deepEqual(item.api.list().map(({ profile }) => [profile.host, profile.port]), [['127.0.0.1', 3306]]);
  } finally { await item.api.dispose(); }
});

test('what is wrong with an edit stands in the window, not in a notice behind it', async () => {
  const item = await openWindow('MariaDB');
  try {
    await item.type('URL', 'jdbc:mariadb://'); await item.press('Apply');
    assert.ok(item.window(), 'the window stays');
    assert.match(item.status(), /\S/u); assert.doesNotMatch(item.status(), /^The data source action/u);
    assert.deepEqual([item.said, item.api.list().length], [[], 0]);
    assert.equal(item.field('URL').value, 'jdbc:mariadb://', 'what was typed is still there');
    // The next correction goes through.
    await item.type('URL', 'jdbc:mariadb://localhost:2/books'); await item.press('Apply');
    assert.deepEqual(item.api.list().map(({ profile }) => profile.port), [2]);
  } finally { await item.api.dispose(); }
});

test('Rename still says in the main window why a name was refused', async () => {
  let name = 'Books';
  const own = extension({ 'rocketbrain.desktop.projectItemDialog': async () => ({ action: 'ok', name }) });
  try {
    const opened = await own.run('rocketbrain.connections.dialogOpen', { engine: 'mariadb' }), act = request => own.run('rocketbrain.connections.dialogAction', { sessionId: opened.sessionId, ...request });
    await act({ action: 'edit', values: { name: 'Shop', user: 'dev', database: 'shop' } }); await act({ action: 'passwordPolicy', value: 'never' }); await act({ action: 'ok', connect: false });
    const row = { kind: 'profile', profileId: own.api.list()[0].id }, names = () => own.api.list().map(({ profile }) => profile.name);
    await own.run('rocketbrain.connections.renameSelectedSource', row); assert.deepEqual([names(), own.said], [['Books'], []]);
    name = 'x'.repeat(20000); await own.run('rocketbrain.connections.renameSelectedSource', row);
    assert.deepEqual(names(), ['Books']); assert.equal(own.said.length, 1); assert.match(own.said[0], /oversized/u);
  } finally { await own.api.dispose(); }
});

test('each engine makes its own URL of the typed fields, and the draft waits for the edit', async () => {
  const adapter = { list: () => [], normalize: value => value, async test() {}, async save() {}, async remove() {} }, manager = { ...adapter };
  const jars = ['h2', 'hsqldb', 'cockroach', 'clickhouse', 'firebird'], url = async (engine, values, edited) => {
    // Some engines ask for the driver before they make a URL.
    const session = createDataSourceDialogSession(manager, { engine, jdbcAdapter: adapter, sqliteAdapter: adapter, sqlServerAdapter: adapter, oracleAdapter: adapter, h2Adapter: adapter, hsqldbAdapter: adapter, derbyAdapter: adapter, cockroachAdapter: adapter, firebirdAdapter: adapter, clickhouseAdapter: adapter });
    if (jars.includes(engine)) await session.dispatch({ action: 'edit', values: { jar: 'C:/drivers/own.jar', ...edited } });
    const before = structuredClone(session.snapshot().selected.profile), answer = await session.dispatch({ action: 'calculateUrl', values });
    assert.deepEqual(session.snapshot().selected.profile, before, engine);
    return answer.jdbcUrl;
  };
  const typed = { host: '127.0.0.1', port: 7777, database: 'shop' };
  for (const engine of ['postgresql', ...jars]) { const made = await url(engine, typed, engine === 'hsqldb' ? { connectionType: 'remote' } : {}); assert.match(made, /^jdbc:[^\s]+127\.0\.0\.1:7777[^\s]*shop/u, engine); }
  assert.match(await url('sqlserver', typed), /^jdbc:sqlserver:.*7777/u); assert.match(await url('oracle', { host: '127.0.0.1', port: 7777, sid: 'SHOP' }), /7777.*SHOP/u);
  // A new source of HSQLDB is a folder of this computer.
  assert.equal(await url('hsqldb', { path: path.resolve('data'), database: 'shop' }), `jdbc:hsqldb:file:${path.resolve('data', 'shop').replaceAll('\\', '/')};ifexists=true;readonly=true`);
  assert.equal(await url('derby', { path: 'C:\\data\\shop' }), 'jdbc:derby:C:/data/shop');
  // SQLite shows the same as after File was chosen in the window of files.
  assert.equal(await url('sqlite', { file: 'C:\\data\\shop.sqlite' }), 'jdbc:sqlite:C:\\data\\shop.sqlite'); assert.equal(await url('sqlite', { file: '' }), 'jdbc:sqlite:');
  // Fields that make no URL give none, and a field of another kind is not looked at.
  assert.equal(await url('mariadb', { host: '', port: 0 }), ''); assert.equal(await url('mariadb', { host: { name: 'x' }, name: 'Other' }), 'jdbc:mariadb://localhost:3306');
});
