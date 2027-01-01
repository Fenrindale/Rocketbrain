'use strict';

// SSH/SSL and the Save box of Data Sources and Drivers, in the window, over the real session.

const assert = require('node:assert/strict');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { setImmediate: flush } = require('node:timers/promises');
const { test } = require('node:test');
const { createDataSourceDialogSession } = require('../src/db/data-source-dialog-session');
const { postgresqlRoute } = require('../src/db/postgresql-jdbc');
const { createSourceNetwork } = require('../src/db/source-network');
const { createSourceOptions } = require('../src/db/source-options');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const jar = path.resolve('approved.jar'), ca = path.resolve('company-ca.pem');
const manager = { list: () => [], async test() { assert.fail('MySQL was used'); }, async save() { assert.fail('MySQL was used'); }, async remove() {} };

function adapter(engine, { normalize = profile => profile, storesPasswords } = {}) {
  const saved = new Map(), calls = [];
  return { calls, saved, normalize, storesPasswords, list: () => [...saved.values()].map(row => structuredClone(row)), async open() { return { close() {} }; },
    async test(request) { calls.push(['test', request]); return { database: 'app', serverVersion: '1' }; },
    async save({ profile, expectedRevision: _revision, ...request }) {
      calls.push(['save', { profile, ...request }]);
      const row = { id: profile.id, profile: structuredClone(profile), revision: randomUUID(), engine, driverStatus: 'ready', hasSavedPassword: Boolean(request.password && request.rememberPassword) };
      saved.set(row.id, row); return structuredClone(row);
    }, async remove({ id }) { saved.delete(id); return { removed: true }; } };
}

const memento = () => { const kept = new Map(); return { get: key => structuredClone(kept.get(key)), async update(key, value) { kept.set(key, value); } }; };
async function openWindow(options, { file, add = true } = {}) {
  let session; options = { sourceNetwork: createSourceNetwork({ state: memento(), secrets: new Map() }), ...options };
  const asked = [], inside = element => element.children.flatMap(child => [child, ...inside(child)]);
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.connections.dialogOpen': () => { session = createDataSourceDialogSession(manager, options); return { sessionId: 'fields', ...session.snapshot() }; },
    'rocketbrain.connections.dialogAction': request => session.dispatch(request) },
  fileDialogService: { async showOpenDialog(request) { asked.push(request); return file ? [{ fsPath: file }] : undefined; } } });
  const window = () => workbench.auxiliaryWindows.flatMap(item => item.container.children).find(child => child.className?.includes('rb-datasources-backdrop'))?.children[0];
  const settle = async () => { for (let turn = 0; turn < 8; turn++) await flush(); };
  const all = () => inside(window()), field = label => all().find(child => child.attributes.get('aria-label') === label), button = label => all().find(child => child.tag === 'button' && child.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.' + (add ? 'newDataSourceDialog' : 'dataSourcesDialog')); await settle();
  return { asked, field, button, settle, all, state: () => session.snapshot(), text: () => all().filter(child => child.className?.includes('rb-datasources-note')).map(child => child.textContent).join('\n'),
    // The rows of General, from the driver on.
    fields: () => { const names = all().map(child => child.attributes.get('aria-label')).filter(Boolean); return names.slice(names.indexOf('Driver')); },
    labels: label => field(label).children.map(child => child.textContent),
    async press(label) { button(label).click(); await settle(); },
    async type(label, value) { field(label).value = value; field(label).listeners.get('input')(); await settle(); },
    async choose(label, value) { field(label).value = value; field(label).listeners.get('change')(); await settle(); },
    async tick(label, on) { field(label).checked = on; field(label).listeners.get('change')(); await settle(); } };
}
test('Options has the settings of the original in their order, and what is chosen waits for Apply', async () => {
  const sourceOptions = createSourceOptions({ state: memento() }), item = await openWindow({ engine: 'PostgreSQL', jdbcAdapter: postgres(), database: { sourceOptions } }); await item.press('Options');
  const names = item.all().map(child => child.attributes.get('aria-label')).filter(Boolean); assert.deepEqual(names.slice(names.indexOf('Read-only'), names.indexOf('Track databases/schemas creation and deletion') + 1), ['Read-only', 'Transaction control', 'Switch schema', 'Time zone', 'Run keep-alive query each', 'Run keep-alive query each seconds', 'Auto-disconnect after', 'Auto-disconnect after seconds', 'Single database mode', 'Session control', 'Startup script',
    'Auto sync', 'Use session template', 'Warn when editing outdated DDL', 'Track databases/schemas creation and deletion']);
  const value = label => item.field(label).value, options = () => item.state().selected.options;
  assert.deepEqual([value('Run keep-alive query each seconds'), value('Auto-disconnect after seconds'), item.field('Run keep-alive query each seconds').disabled, item.field('Auto sync').checked, item.field('Session control').disabled, item.field('Switch schema').disabled], ['60', '300', true, true, true, true]);
  await item.tick('Read-only', true); await item.tick('Run keep-alive query each', true); assert.equal(item.field('Run keep-alive query each seconds').disabled, false);
  // What is typed goes with the next choice, and nothing of it is lost.
  await item.type('Run keep-alive query each seconds', '15'); await item.type('Time zone', ' Asia/Seoul '); await item.type('Startup script', 'set x = 1;'); await item.tick('Auto sync', false);
  assert.deepEqual([options().keepAliveSeconds, options().timeZone, options().startupScript, options().autoSync, options().readOnly], [15, 'Asia/Seoul', 'set x = 1;', false, true]);
  assert.deepEqual([value('Time zone'), value('Startup script'), value('Run keep-alive query each seconds')], ['Asia/Seoul', 'set x = 1;', '15']);
  // Transaction control holds the mode and the level, as the list of the console does.
  item.field('Transaction control').click(); const menu = () => item.all().find(child => child.attributes.get('role') === 'menu' && child.attributes.get('aria-label') === 'Transaction control');
  assert.deepEqual(menu().children.filter(child => !child.className.endsWith('note')).map(child => child.textContent), ['Transaction Mode', 'Auto', 'Manual', 'Transaction Isolation', 'Database Default', 'Read Committed', 'Repeatable Read', 'Serializable']);
  menu().children.find(child => child.textContent === 'Manual').click(); await item.settle(); assert.deepEqual([options().transaction, item.field('Transaction control').textContent, menu()], ['manual', 'Manual', undefined]);
  item.field('Transaction control').click(); menu().children.find(child => child.textContent === 'Serializable').click(); await item.settle(); assert.equal(item.field('Transaction control').textContent, 'Manual, Serializable');
  assert.equal(sourceOptions.has(item.state().selectedId), false, 'nothing is kept before Apply');
  await item.type('Run keep-alive query each seconds', '0'); await item.tick('Auto sync', true); assert.match(item.state().selected.options.keepAliveSeconds + '', /15/u, 'a wrong number is not taken');
});

test('Options of a file and of a source without them', async () => {
  const sourceOptions = createSourceOptions({ state: memento() }), file = await openWindow({ engine: 'SQLite', sqliteAdapter: adapter('sqlite'), database: { sourceOptions } }); await file.press('Options');
  assert.deepEqual([file.field('Time zone').disabled, file.field('Read-only').disabled], [true, false]); file.field('Transaction control').click();
  assert.ok(!file.all().some(child => child.textContent === 'Transaction Isolation'), 'SQLite has one level only');
});

const postgres = () => adapter('postgresql', { normalize: profile => postgresqlRoute({ ...profile, tls: profile.postgresqlTls, jdbcUrl: profile.connectionType === 'url-only' ? profile.jdbcUrl : undefined }) });

test('SSH/SSL of PostgreSQL has Use SSL, the CA file and the mode, and says what others can see', async () => {
  const jdbcAdapter = postgres(), item = await openWindow({ engine: 'PostgreSQL', jdbcAdapter }, { file: ca }), ssl = () => item.field('Use SSL');
  assert.equal(item.field('Host').value, 'localhost');
  await item.press('SSH/SSL');
  assert.deepEqual([ssl().checked, item.field('CA file').disabled, item.field('Mode').disabled, item.field('Select CA File').disabled], [false, true, true, true]);
  assert.deepEqual(item.labels('Mode'), ['Require', 'Verify CA', 'Full Verification']);
  assert.match(item.text(), /on this computer/);
  assert.equal(item.button('Connect Without SSL'), undefined, 'there is nothing to choose for this computer');
  await item.press('General'); await item.type('Host', 'db.example.org'); await item.press('SSH/SSL');
  assert.equal(ssl().checked, false);
  await item.press('General');
  assert.match(item.text(), /db\.example\.org is another computer/, 'General says it too');
  await item.press('SSH/SSL'); await item.press('Connect Without SSL');
  assert.equal(item.state().selected.profile.postgresqlTls, 'disable');
  assert.match(item.text(), /not encrypted.*db\.example\.org/);
  await item.press('General'); assert.match(item.text(), /not encrypted.*db\.example\.org/);
  await item.press('SSH/SSL'); await item.tick('Use SSL', true);
  // SSL starts with the mode that checks the most. The page says so when another one is chosen.
  assert.deepEqual([item.field('Mode').value, item.field('Mode').disabled, item.field('CA file').disabled], ['verify-full', false, false]);
  await item.choose('Mode', 'require');
  assert.match(item.text(), /not checked\. Another computer can answer/);
  item.field('Select CA File').click(); await item.settle();
  assert.deepEqual(item.asked.map(({ title, canSelectFiles, canSelectFolders, canSelectMany }) => [title, canSelectFiles, canSelectFolders, canSelectMany]), [['Select CA File', true, false, false]]);
  assert.equal(item.field('CA file').value, ca);
  assert.match(item.text(), /also not with the CA file/);
  await item.choose('Mode', 'verify-full');
  await item.press('General'); assert.doesNotMatch(item.text(), /db\.example\.org/, 'a checked server needs no warning');
  await item.press('SSH/SSL');
  await item.tick('Use SSL', false);
  assert.deepEqual([item.state().selected.profile.postgresqlTls, item.field('CA file').disabled, item.field('CA file').value, item.field('Mode').value], ['disable', true, ca, 'verify-full']);
  // What was chosen for one computer is no permission for the next one.
  await item.press('General'); await item.type('Host', 'localhost'); await item.press('SSH/SSL'); await item.tick('Use SSL', true); await item.tick('Use SSL', false);
  assert.equal(item.state().selected.profile.postgresqlTls, 'loopback');
});

test('what the options of a PostgreSQL URL decide cannot be changed on the other pages', async () => {
  const item = await openWindow({ engine: 'PostgreSQL', jdbcAdapter: postgres() });
  await item.press('URL only'); await item.type('URL', 'jdbc:postgresql://db.example.org/Shop?sslmode=prefer&currentSchema=Sales'); await item.press('SSH/SSL');
  assert.deepEqual([item.field('Use SSL').checked, item.field('Use SSL').disabled, item.field('Mode').value, item.field('Mode').disabled], [true, true, 'prefer', true]);
  assert.match(item.text(), /JDBC URL on General/);
  await item.press('Schemas');
  assert.deepEqual([item.field('Schema').value, item.field('Schema').disabled], ['Sales', true]);
});

test('SSH/SSL of SQL Server lets the user take the certificate of the server unchecked', async () => {
  const item = await openWindow({ engine: 'Microsoft SQL Server', sqlServerAdapter: adapter('sqlserver') });
  await item.type('Host', 'db.example.org'); await item.press('SSH/SSL');
  assert.deepEqual([item.field('Use SSL').checked, item.field('Mode').value, item.labels('Mode'), item.field('Client key file').disabled], [true, 'verify-full', ['Require', 'Full Verification'], true]);
  await item.choose('Mode', 'require');
  assert.equal(item.state().selected.profile.trustServerCertificate, true);
  assert.match(item.text(), /db\.example\.org/);
  await item.press('General'); assert.match(item.text(), /not checked/);
});

test('the Save box offers its four choices where the passwords of the engine are kept, and only Never elsewhere', async () => {
  for (const [engine, key] of [['H2', 'h2Adapter'], ['HSQLDB', 'hsqldbAdapter'], ['Apache Derby', 'derbyAdapter'], ['Firebird', 'firebirdAdapter'], ['ClickHouse', 'clickhouseAdapter'], ['Oracle', 'oracleAdapter'], ['Microsoft SQL Server', 'sqlServerAdapter']]) {
    const plain = await openWindow({ engine, [key]: adapter(engine) });
    assert.deepEqual([plain.field('Save').disabled, plain.labels('Save')], [true, ['Never']], engine);
    const item = await openWindow({ engine, [key]: adapter(engine, { storesPasswords: true }) });
    assert.deepEqual([item.field('Save').disabled === true, item.field('Save').value, item.labels('Save')], [false, 'forever', ['Never', 'Until restart', 'For session', 'Forever']], engine);
    assert.equal(item.field('Save').children.some(child => child.disabled), false, engine);
    await item.choose('Save', 'untilRestart'); await item.type('User', 'reader');
    assert.equal(item.field('Save').value, 'untilRestart', engine);
  }
});

test('the drivers of HSQLDB and Derby are those for files and those for servers, with their fields in the order of the original', async () => {
  for (const [engine, key, drivers, types, exists] of [['HSQLDB', 'hsqldbAdapter', ['HSQLDB (Local)', 'HSQLDB (Remote)'], ['Embedded', 'In-memory', 'URL only'], ['If Exists', true]],
    ['Apache Derby', 'derbyAdapter', ['Apache Derby (Embedded)', 'Apache Derby (Remote)'], ['default', 'In-Memory', 'URL only'], ['Create Database', false]]]) {
    const item = await openWindow({ engine, [key]: adapter(engine) });
    assert.deepEqual([item.labels('Driver'), item.field('Driver').value], [drivers, drivers[0]], engine);
    assert.deepEqual(types.map(label => item.button(label).disabled), [false, true, true], engine);
    assert.deepEqual([item.field(exists[0]).checked, item.field(exists[0]).disabled], [exists[1], true], engine);
    assert.deepEqual(item.fields().slice(0, 7), ['Driver', 'Path', 'Authentication', 'User', 'Password', 'Save', ...engine === 'HSQLDB' ? ['Database'] : ['Create Database']], engine);
    await item.choose('Driver', drivers[1]);
    assert.deepEqual(item.fields().slice(0, 8), ['Driver', 'Host', 'Port', 'Authentication', 'User', 'Password', 'Save', 'Database'], engine);
    assert.deepEqual([item.field('Host').value, item.field(exists[0])], ['localhost', undefined], engine);
  }
});

test('Apply is there for a password that was typed for a saved source, also after its test', async () => {
  const id = randomUUID(), h2Adapter = adapter('h2', { storesPasswords: true });
  h2Adapter.saved.set(id, { id, revision: randomUUID(), engine: 'h2', driverStatus: 'ready', passwordPolicy: 'forever', hasSavedPassword: true,
    profile: { id, name: 'Books', user: 'sa', jar, connectionType: 'remote', host: 'db.example.org', port: 9092, database: 'books' } });
  const item = await openWindow({ h2Adapter, selectedId: id }, { add: false }), isGray = () => item.button('Apply').disabled;
  assert.equal(isGray(), true);
  await item.type('Password', 'new'); await item.press('Test Connection');
  assert.deepEqual([h2Adapter.calls.map(([name, request]) => [name, request.password]), isGray(), Boolean(item.button('Cancel'))], [[['test', 'new']], false, true]);
  await item.press('Apply');
  assert.deepEqual([h2Adapter.calls.at(-1)[0], h2Adapter.calls.at(-1)[1].password, isGray()], ['save', 'new', true]);
});

test('the password of a source of an own driver goes with Apply only where it can be kept', async () => {
  const id = '55555555-5555-4555-8555-555555555555', driverId = '33333333-3333-4333-8333-333333333333';
  const driver = { id: driverId, revision: 'd1', profile: { id: driverId, name: 'Fixture JDBC', driverClass: 'fixture.sql.Driver', jar, libraries: [], urlTemplate: '', user: '' } };
  for (const storesPasswords of [false, true]) {
    const customJdbcAdapter = adapter('custom-jdbc', { storesPasswords });
    customJdbcAdapter.saved.set(id, { id, revision: 's1', engine: 'custom-jdbc', driverStatus: 'ready', hasSavedPassword: false, profile: { id, name: 'Reports', driverId, jdbcUrl: 'jdbc:fixture:reports', user: '' } });
    const item = await openWindow({ selectedId: id, customJdbcAdapter, driverAdapter: { list: () => [structuredClone(driver)], async test() {}, async save() {}, async remove() {} } }, { add: false });
    await item.type('Password', 'typed'); await item.type('User', 'reader');
    assert.equal(item.state().dataSources[0].keepsPassword, storesPasswords || undefined);
    await item.press('Apply');
    assert.equal(item.state().problem, null);
    assert.deepEqual(customJdbcAdapter.calls.map(([name, request]) => [name, request.password]), [['save', storesPasswords ? 'typed' : undefined]]);
  }
});
