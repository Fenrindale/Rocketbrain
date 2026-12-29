'use strict';

// The state of a data source: the marks and the tooltip of its row in Database Explorer, when Deactivate is on, what the status bar names while it is
// connected or read, and the balloon of a failure (DataGrip 2026.3, watched 2026-12-25; docs/desktop-04980-data-sources.md).

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { fakeSources, refused, serviceError, settle, wrongPassword } = require('./helpers/mysql-sources-fake.js');
const { browserRuntime } = require('./helpers/browser-runtime');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');
const { withEngineSentence } = require('../src/db/jdbc-safe-error');
const { createSourceStates } = require('../src/db/source-states');

const runtime = browserRuntime(), delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const session = (sourceId, connectionId, more) => ({ sourceId, id: `console-${connectionId}`, db: undefined, kind: 'console', connected: true, connectionId, editors: 1, ...more });

/** The states of the fake sources, and the balloons they would show as [title, text]. */
function watched(options) {
  const fake = fakeSources(options), balloons = [], withdrawn = [];
  const states = createSourceStates({ mysql: () => fake.sources, sessionsOf: id => fake.sessions.filter(item => item.sourceId === id), withdraw: id => withdrawn.push(fake.letterOf(id)), announce: ({ name, text }) => balloons.push([name, text]) });
  states.watch(fake.sources);
  return { ...fake, states, balloons, withdrawn, word: letter => states.wordOf(states.snapshot()(fake.ids[letter])), tooltip: letter => states.tooltipOf(states.snapshot()(fake.ids[letter])),
    of: letter => states.snapshot()(fake.ids[letter]), running: () => states.activity().map(({ name, text }) => `${name}: ${text}`) };
}

test('focus checks exclude a pending login and sessions that survived a tree disconnect', async () => {
  const { states, sessions, ids } = watched({});
  const hold = Promise.withResolvers();
  const ready = states.opening({ id: ids.a, name: 'a' }, () => hold.promise);
  assert.equal(states.inUse(ids.a), true);
  assert.equal(states.inUse(ids.b), false);
  hold.resolve(); await ready;
  assert.equal(states.inUse(ids.a), false);
  sessions.push(session(ids.a, 8));
  assert.equal(states.inUse(ids.a), true);
  sessions[0].connected = false;
  assert.equal(states.inUse(ids.a), false);
});

test('a source is busy while it is connected and read, and only a console or a data tab gives it the dot', async () => {
  const { sources, states, servers, sessions, ids, word, tooltip, of, running, balloons } = watched({ servers: { a: { schemas: { shop: ['orders'], stock: ['items'] } }, b: {} } });
  await sources.setShown(ids.a, ['shop', 'stock']);
  assert.deepEqual([word('a'), tooltip('a'), of('a').isKnown, running()], [undefined, undefined, false, []], 'nothing was ever connected');
  const login = servers.a.shut('login'), shop = servers.a.shut('shop'), stock = servers.a.shut('stock'), read = sources.refresh(ids.a); await settle();
  assert.deepEqual([word('a'), states.isConnected(of('a')), tooltip('a'), running()], ['busy', true, undefined, ['A: Perform database connection']], 'Deactivate is on before there is a connection');
  assert.equal(word('b'), undefined);
  login(); await settle();
  assert.deepEqual([word('a'), running()], ['busy', ['A: Introspecting schema shop']], 'the server has answered, and the default schema is read');
  shop(); await settle();
  assert.deepEqual([word('a'), tooltip('a'), running()], ['busy', '1 connection', ['A: Introspecting schema stock']]);
  stock(); await read;
  assert.deepEqual([word('a'), states.isConnected(of('a')), tooltip('a'), of('a').isKnown, running()], ['open', true, '1 connection', true, []], 'a source that was only read has no dot');
  sessions.push(session(ids.a, 7), session(ids.a, 7, { id: 'console-shares-it' }), session(ids.a, 8, { kind: 'table' }), session(ids.a, 9, { connected: false }));
  assert.deepEqual([word('a'), tooltip('a')], ['connected', '3 connections'], 'two consoles on one connection count once, and one that is not connected not at all');
  await sources.detach(ids.a);
  assert.deepEqual([word('a'), tooltip('a')], ['connected', '2 connections']);
  sessions.length = 0;
  assert.deepEqual([word('a'), tooltip('a'), of('a').isKnown, balloons], [undefined, undefined, true, []], 'its contents stay');
});

test('what the profile manager connects names the schema too, and so does the read of a single table', async () => {
  const { sources, states, servers, ids, running } = watched({}), shop = servers.a.shut('shop'), source = { id: ids.a, name: 'A' };
  const connecting = states.connecting(source, () => sources.connect(ids.a)); await settle(); assert.deepEqual(running(), ['A: Introspecting schema shop']); shop(); await connecting; assert.deepEqual(running(), []);
  const again = servers.a.shut('shop'), read = sources.refresh(ids.a, { names: ['orders'] }); await settle(); assert.deepEqual([servers.a.refreshed, running()], [[['orders']], ['A: Introspecting schema shop']]); again(); await read;
  const last = servers.a.shut('shop'), changed = sources.refresh(ids.a, { incremental: true }); await settle(); assert.deepEqual(running(), ['A: Introspecting schema shop']); last(); await changed;
});

test('a source that waits for another one names it, so that a silent server there is no riddle here', async () => {
  const { sources, states, servers, ids, running } = watched({ servers: { a: { schemas: { shop: ['orders'], stock: ['items'] } }, b: {} } }); await sources.setShown(ids.a, ['shop', 'stock']);
  const stock = servers.a.shut('stock'), first = sources.refresh(ids.a); await settle(); assert.equal(running().length, 1); const second = states.connecting({ id: ids.b, name: 'B' }, () => sources.connect(ids.b)); await settle();
  assert.deepEqual(running(), ['A: Introspecting schema stock', 'B: Waiting until A has been read']); assert.equal(sources.stateOf(ids.b).waitsFor, 'A');
  stock(); await first; await second; assert.deepEqual([running(), sources.stateOf(ids.b).waitsFor], [[], undefined]);
});

test('a source whose server closed all connections has none, and can still be deactivated', async () => {
  const { sources, states, servers, sessions, ids, word, tooltip, of } = watched({}); await sources.connect(ids.a); sessions.push(session(ids.a, 7)); assert.equal(tooltip('a'), '2 connections');
  servers.a.open.clear(); sessions[0].connected = false; assert.deepEqual([word('a'), tooltip('a'), states.isConnected(of('a'))], ['open', '0 connections', true]);
  await sources.refresh(ids.a); await sources.disconnect(ids.a); assert.deepEqual([word('a'), tooltip('a')], [undefined, undefined]);
});

test('a read before the first schema is named after the engine, and a read-only source cannot be written', async () => {
  const { sources, servers, ids, of, running } = watched({ servers: { a: { version: '8.4.3', profile: { writeProtection: { connectionReadOnly: true } } }, b: {} } });
  await sources.refresh(ids.a);
  const { sources: { lend } } = { sources };
  const free = Promise.withResolvers(), service = await lend(ids.a, async ({ db }) => db), ask = service._metadataQuery;
  service._metadataQuery = async (...values) => { await free.promise; return ask(...values); };
  const read = sources.refresh(ids.a); await settle();
  assert.deepEqual(running(), ['A: Performing complete introspection (MySQL)']);
  free.resolve(); await read;
  assert.deepEqual([of('a').isWritable, of('b').isWritable, servers.a.logins], [false, true, 1]);
});

test('a failure is told once, with the name of the source and the sentence of the driver', async () => {
  const { sources, states, servers, ids, balloons, word, of } = watched({ servers: { a: { failure: refused() }, b: { failure: wrongPassword() } } });
  let before = states.mark();
  const first = await sources.connect(ids.a).catch(error => error);
  assert.deepEqual(balloons, [['A', 'Connection refused: connect.']]);
  assert.deepEqual([states.isTold(first, before), states.isTold(first, states.mark()), states.isTold(Error('something else'), before)], [true, false, false]);
  assert.deepEqual([word('a'), states.isConnected(of('a'))], [undefined, false], 'the row looks as before, and there is nothing to end');
  await sources.connect(ids.a, { quiet: true }).catch(() => {}); await sources.setShown(ids.a, ['shop']);
  assert.equal(balloons.length, 1, 'whoever asks later gets the same failure, which was told');
  before = states.mark(); const again = await sources.connect(ids.a).catch(error => error);
  assert.deepEqual([balloons.length, states.isTold(again, before)], [2, true], 'the user tried once more');
  // What happens by itself says nothing.
  await sources.connect(ids.b, { quiet: true }).catch(() => {});
  assert.equal(balloons.length, 2);
  await sources.connect(ids.b).catch(() => {});
  assert.deepEqual(balloons.at(-1), ['B', '[28000] The database server rejected the user name or password.']);
  assert.doesNotMatch(JSON.stringify(balloons), /dev|\.test|right/u, 'neither the account nor the address nor the password');
  servers.a.failure = undefined; await states.unannounced(ids.b, () => sources.connect(ids.b).catch(() => {}));
  assert.equal(balloons.length, 3, 'a window that shows the failure itself');
  await sources.connect(ids.b).catch(() => {}); assert.equal(balloons.length, 4);
});

test('a schema that cannot be read is told although the source is connected', async () => {
  const { sources, servers, ids, balloons, word } = watched();
  await sources.refresh(ids.a);
  servers.a.failures.shop = serviceError('ER_DBACCESS_DENIED_ERROR', 'This MySQL user cannot access the selected database.', { errno: 1044, sqlState: '42000' });
  await assert.rejects(sources.refresh(ids.a));
  assert.equal(balloons.length, 1); assert.equal(balloons[0][0], 'A'); assert.match(balloons[0][1], /^\[42000\] /u);
  assert.equal(word('a'), 'open');
});

test('Deactivate ends a connection attempt and a read at once, without a balloon', async () => {
  const { sources, states, servers, ids, balloons, word, running } = watched();
  let open = servers.a.shut('login'), work = sources.connect(ids.a).catch(error => error.code); await settle();
  await sources.disconnect(ids.a);
  assert.deepEqual([await work, word('a'), running()], ['ROCKETBRAIN_CANCELLED', undefined, []]); open(); await settle();
  await sources.refresh(ids.a);
  open = servers.a.shut('shop'); work = sources.refresh(ids.a).catch(error => error.code); await settle(); assert.equal(word('a'), 'busy');
  const before = states.mark(), ended = serviceError('ROCKETBRAIN_CANCELLED', 'The data source was disconnected while it was read.'); assert.equal(states.isTold(ended, before), false, 'nobody ended it');
  states.stopOpening(ids.a); await sources.disconnect(ids.a);
  assert.deepEqual([await work, word('a'), sources.peek(ids.a).tables[0].name, balloons], ['ROCKETBRAIN_CANCELLED', undefined, 'orders', []], 'what was read before stays'); open(); await settle();
  assert.deepEqual([states.isTold(ended, before), states.isTold(ended, states.mark())], [true, false], 'the command that read it says nothing');
});

test('the stop button of the status bar ends what is under way and leaves the consoles', async () => {
  const { sources, states, servers, sessions, ids, word, withdrawn, balloons } = watched();
  assert.equal(await states.stop(ids.a), false); assert.equal(await states.stop('gone'), false);
  sessions.push(session(ids.a, 7));
  let open = servers.a.shut('login'), work = sources.connect(ids.a).catch(error => error.code); await settle(); assert.equal(word('a'), 'busy', 'a source that is connected and works shows that it works');
  assert.equal(await states.stop(ids.a), true);
  assert.deepEqual([await work, word('a'), withdrawn, sessions.length], ['ROCKETBRAIN_CANCELLED', 'connected', ['a'], 1]); open(); await settle();
  await sources.refresh(ids.a); open = servers.a.shut('shop'); work = sources.refresh(ids.a).catch(error => error.code); await settle();
  assert.equal(await states.stop(ids.a), true);
  assert.deepEqual([await work, word('a'), sessions.length, balloons], ['ROCKETBRAIN_CANCELLED', 'connected', 1, []]); open(); await settle();
});

test('the stop button ends a read whose connection a console shares, and leaves that connection open', async () => {
  const { sources, states, servers, services, sessions, ids, word, balloons } = watched(); await sources.connect(ids.a); const { db } = sources.record(ids.a); sessions.push(session(ids.a, 7, { db }));
  const open = servers.a.shut('shop'), work = sources.refresh(ids.a).catch(error => error.code), next = sources.refresh(ids.a, { force: true }).catch(error => error.code); await settle(); assert.equal(word('a'), 'busy');
  assert.equal(await states.stop(ids.a), true); assert.equal(word('a'), 'connected', 'at once'); assert.deepEqual([await work, await next, sources.record(ids.a).db === db, db.isDisposed, services.length, balloons], ['ROCKETBRAIN_CANCELLED', 'ROCKETBRAIN_CANCELLED', true, false, 1, []]);
  await settle(); assert.deepEqual([word('a'), sources.record(ids.a).work.size, sources.peek(ids.a).tables[0].name], ['connected', 0, 'orders'], 'the server ended its question');
  open(); assert.deepEqual((await sources.refresh(ids.a)).read, ['shop']);
});

test('who closes the question for the password is not told that nothing was connected', async () => {
  const { sources, states, ids, passwords, balloons } = watched(); passwords.delete('a'); const before = states.mark();
  const error = await sources.refresh(ids.a).catch(error => error); assert.equal(error.code, 'ROCKETBRAIN_CANCELLED'); assert.deepEqual([states.isTold(error, before), balloons], [true, []]);
  // In the background nobody was asked, so nobody knows.
  assert.equal(states.isTold(await sources.connect(ids.a, { quiet: true }).catch(error => error), before), false);
});

test('a source is busy from its tunnel on, and what fails before the server is asked is told as well', async () => {
  const { sources, states, ids, configOf, rows, withdrawn, balloons, word, running, servers } = watched(), source = { id: ids.a, name: 'A' };
  let door = Promise.withResolvers(), work = states.connecting(source, () => door.promise);
  assert.deepEqual([word('a'), running()], ['busy', ['A: Perform database connection']]);
  const tunnel = serviceError('ROCKETBRAIN_SSH', 'The SSH server rejected the key.'); door.reject(tunnel); await assert.rejects(work, tunnel);
  assert.deepEqual([word('a'), balloons, states.isTold(tunnel)], [undefined, [['A', 'The SSH server rejected the key.']], true]);
  await assert.rejects(states.connecting(source, async () => { throw serviceError('ROCKETBRAIN_PROFILE', 'Choose a saved connection.'); }));
  assert.equal(balloons.length, 1, 'what is wrong with the settings is for the command to say');
  // Once the server is asked the source tells its failure itself, and once is enough. The managers pass it on with a general sentence.
  servers.a.failure = refused();
  await assert.rejects(states.connecting(source, () => sources.attach(configOf(rows[0], 'right')).catch(error => { throw serviceError('ROCKETBRAIN_PROFILE', 'The connection failed.', { connectionDiagnostic: { code: error.code } }); })));
  assert.deepEqual(balloons.slice(1), [['A', 'Connection refused: connect.']]);
  servers.a.failure = undefined; door = Promise.withResolvers(); work = states.connecting(source, () => door.promise);
  assert.equal(await states.stop(ids.a), true); await assert.rejects(work, { code: 'ROCKETBRAIN_CANCELLED' });
  assert.deepEqual([withdrawn, word('a'), balloons.length], [['a'], undefined, 2]); door.reject(tunnel); await settle(); assert.equal(balloons.length, 2);
});

test('a source of another engine is busy while it is opened, and what was given up is closed again', async () => {
  const doors = [], balloons = [], rows = [{ id: 'h2-one', name: 'Books', isOpen: false, isKnown: false }]; let opened, closed = 0, changes = 0;
  const adapter = { list: () => [{ id: 'h2-one', profile: { name: 'Books' } }], session: () => opened, closeSaved() { closed++; opened = undefined; },
    openSaved: ({ password }) => { const door = Promise.withResolvers(); doors.push(door); return door.promise.then(() => { if (password === 'wrong') throw Object.assign(Error('refused'), { sqlState: '28000' }); return opened = { profileId: 'h2-one' }; }); } };
  const states = createSourceStates({ others: () => rows.map(row => ({ ...row, isOpen: Boolean(opened) })), changed: () => { changes++; }, announce: ({ name, text }) => balloons.push([name, text]) });
  const word = () => states.wordOf(states.snapshot()('H2-ONE')); states.follow(adapter);
  let work = adapter.openSaved({ id: 'h2-one', password: '' });
  assert.deepEqual([word(), states.activity()], ['busy', [{ id: 'h2-one', name: 'Books', text: 'Perform database connection' }]]); assert.ok(changes);
  doors[0].resolve(); await work;
  assert.deepEqual([word(), states.tooltipOf(states.snapshot()('h2-one'))], ['open', '0 connections'], 'it was read with a connection that has ended');
  adapter.closeSaved(); closed = 0;
  // The engine cannot be stopped. What it opens after it was given up is closed, unless its user opened the source again meanwhile.
  work = adapter.openSaved({ id: 'h2-one', password: '' }); assert.equal(await states.stop('h2-one'), true);
  await assert.rejects(work, { code: 'ROCKETBRAIN_CANCELLED' }); assert.equal(word(), undefined);
  doors[1].resolve(); await settle(); assert.deepEqual([closed, opened, word()], [1, undefined, undefined]);
  work = adapter.openSaved({ id: 'h2-one', password: '' }); states.stopOpening('h2-one'); await assert.rejects(work);
  const next = adapter.openSaved({ id: 'h2-one', password: '' }); doors[3].resolve(); await next; doors[2].resolve(); await settle();
  assert.deepEqual([closed, word()], [1, 'open']);
  // The adapter of Oracle names its open source otherwise.
  const oracle = { list: adapter.list, active: () => ({ id: 'h2-one' }), closeSaved() { closed++; }, openSaved: async () => {} }; states.follow(oracle);
  work = oracle.openSaved({ id: 'h2-one' }); states.stopOpening('h2-one'); await assert.rejects(work); await settle(); assert.equal(closed, 2);
  // The question for the password answers a refused one. A failure of the engine has a balloon with its own sentence.
  const before = states.mark(); work = adapter.openSaved({ id: 'h2-one', password: 'wrong' }); doors[4].resolve(); await assert.rejects(work); assert.deepEqual(balloons, []);
  const failure = withEngineSentence(Object.assign(Error('The JDBC operation failed.'), { code: 'ROCKETBRAIN_JDBC_SERVER' }), '[08001] Connection is broken');
  work = adapter.openSaved({ id: 'h2-one', password: '' }); doors[5].reject(failure); await assert.rejects(work);
  assert.deepEqual(balloons, [['Books', '[08001] Connection is broken']]); assert.equal(states.isTold(failure, before), true);
  work = adapter.openSaved({ id: 'h2-one', password: '' }); doors[6].reject(Error('This JAR was not approved.')); await assert.rejects(work); assert.equal(balloons.length, 1, 'that is for the command to say');
});

// --- the extension: what it sends to the window ---

/** The registered connections with the sources of the fake window; `rows` are the rows of Database Explorer. */
async function extension(options, { more } = {}) {
  const { registerConnectionProfiles } = require('../src/db/connection-profiles-vscode');
  const fake = fakeSources(options), disposed = { dispose() {} }, commands = new Map(), sent = [], keys = {}, balloons = [], errors = [], items = [], redraws = [], turned = []; let focused, tooltips;
  const saved = Object.entries(fake.ids).map(([letter, id]) => ({ profile: { ...fake.rows.find(row => row.id === id).profile, name: letter.toUpperCase(), ssh: null }, revision: 1, rememberPassword: false }));
  const state = new Map([['rocketbrain.database.profiles.v1', saved]]);
  class EventEmitter { listeners = new Set(); event = listener => { this.listeners.add(listener); return { dispose: () => this.listeners.delete(listener) }; }; fire(value) { for (const listener of [...this.listeners]) listener(value); } dispose() {} }
  const vscode = { workspace: { isTrusted: true }, ViewColumn: { Active: 1 }, StatusBarAlignment: { Left: 1, Right: 2 }, EventEmitter, TreeItem: class {}, ThemeIcon: class {}, TreeItemCollapsibleState: { None: 0, Collapsed: 1 },
    commands: { registerCommand(command, action) { commands.set(command, action); return disposed; },
      executeCommand(command, ...args) {
        if (command === 'setContext') { keys[args[0]] = args[1]; return undefined; }
        if (command === 'rocketbrain.desktop.dataSourceStates') { sent.push(args[0]); return true; }
        if (command === 'rocketbrain.desktop.sourceBalloon') { balloons.push([args[0].title, args[0].text]); return true; }
        return commands.get(command)?.(...args);
      } },
    window: { createTreeView: () => ({ onDidChangeActiveItem: () => disposed, onDidChangeVisibility: () => disposed, dispose() {} }), showErrorMessage: async message => { errors.push(message); },
      createStatusBarItem(id, side, priority) { const item = { id, side, priority, isShown: false, show() { item.isShown = true; }, hide() { item.isShown = false; }, dispose() {} }; items.push(item); return item; } } };
  const rows = Object.values(fake.ids).map(id => ({ kind: 'profile', id: `profile:${id}`, profileId: id }));
  const context = { subscriptions: [], workspaceState: { get: (key, fallback) => state.get(key) ?? fallback, async update(key, value) { state.set(key, structuredClone(value)); } }, secrets: { async get() {}, async store() {}, async delete() {} } };
  const database = { sources: fake.sources, connectMysql() {}, disconnectMysql() {}, activeConnectionProfile: () => fake.sources.front()?.profile, onDidChangeDatabase: () => disposed, selectedDatabaseExplorerItem: () => focused,
    selectedDatabaseProfileId: () => focused?.kind === 'profile' ? focused.profileId : undefined, databaseExplorerChildren: async row => row ? [] : rows, sourceSessions: id => fake.sessions.filter(item => item.sourceId === id),
    disconnectProfileSource: (id, confirm) => fake.sources.disconnect(id, { confirm }), attachSourceTooltips(read) { tooltips = read; }, onDidChangeDatabaseTreeSelection(listener) { turned.push(listener); return disposed; }, refreshDatabaseExplorer() { redraws.push(true); }, ...more };
  const api = registerConnectionProfiles(context, vscode, { database, desktop: true, getMode: () => 'datagrip' });
  await delay(120);
  const now = async () => { await settle(); await delay(5); return Object.fromEntries(Object.entries(sent.at(-1) ?? {}).map(([handle, word]) => [fake.letterOf(handle.replace('1/profile:', '')), word])); };
  return { ...fake, api, vscode, now, keys, balloons, errors, items, redraws, sent, run: (id, ...args) => commands.get(id)(...args), choose(row) { focused = typeof row === 'string' ? rows.find(({ profileId }) => profileId === fake.ids[row]) : row; for (const listener of turned) listener(); }, tooltip: letter => tooltips(fake.ids[letter]) };
}
const keysOf = ({ keys }) => ['Connected', 'Known', 'Writable'].map(name => keys[`rocketbrain.databaseSource${name}`]);

test('the extension sends the state of each row, sets the keys of the chosen one and names in the status bar what is under way', async t => {
  const host = await extension({ servers: { a: { schemas: { 'my $(shop)': ['orders'] }, database: 'my $(shop)' }, b: { profile: { writeProtection: { connectionReadOnly: true } } } } }); t.after(() => host.api.dispose());
  const { sources, servers, sessions, ids, now, items, tooltip } = host;
  assert.deepEqual([host.sent, items, keysOf(host)], [[{}], [], [false, false, false]], 'the marks of an earlier extension host go');
  host.choose('a'); const login = servers.a.shut('login'), first = sources.connect(ids.a);
  assert.deepEqual(await now(), { a: 'busy' }); assert.deepEqual(keysOf(host), [true, false, true]);
  const [text, stop] = items;
  assert.deepEqual([text.id, text.side, text.isShown, text.text, text.tooltip], ['databaseActivity', 2, true, 'Perform database connection', 'A: Perform database connection']);
  assert.deepEqual([stop.id, stop.isShown, stop.text, stop.accessibilityInformation.label], ['databaseActivityStop', true, '$(error)', 'Stop: A']);
  login(); await first;
  assert.deepEqual(await now(), { a: 'open' }); assert.deepEqual([text.isShown, stop.isShown, tooltip('a'), tooltip('b'), host.redraws.length], [false, false, '1 connection', undefined, 1]);
  assert.deepEqual(keysOf(host), [true, true, true]);
  const open = servers.a.shut('my $(shop)'), read = sources.refresh(ids.a).catch(error => error.code); await now();
  assert.equal(text.text, 'Introspecting schema my $\u200b(shop)', 'the name of a schema is no icon');
  // Its button ends the read of the source it stood for.
  assert.equal(await host.run(stop.command.command, ...stop.command.arguments), true); assert.equal(await read, 'ROCKETBRAIN_CANCELLED');
  assert.deepEqual([await now(), keysOf(host), items.length, text.isShown], [{}, [false, true, true], 2, false]); open();
  sessions.push(session(ids.b, 4)); host.choose('b'); await sources.setShown(ids.b, ['shop']);
  assert.deepEqual([await now(), keysOf(host), tooltip('b'), host.balloons, host.errors], [{ b: 'connected' }, [true, true, false], '1 connection', [], []]);
});

test('Deactivate of the chosen row ends its read, and nobody says that it was cancelled', async t => {
  const host = await extension(); t.after(() => host.api.dispose()); const { sources, servers, ids, now } = host;
  host.choose('a'); await sources.refresh(ids.a); const open = servers.a.shut('shop');
  const reading = sources.refresh(ids.a), told = reading.catch(() => {}); assert.deepEqual(await now(), { a: 'busy' });
  assert.equal((await host.run('rocketbrain.connections.disconnectSelectedSource')).state, 'disconnected');
  await told; assert.deepEqual([await now(), keysOf(host), sources.peek(ids.a).tables[0].name, host.balloons, host.errors], [{}, [false, true, true], 'orders', [], []]); open();
  // A table stands for the source above it.
  const table = { kind: 'table', id: 'orders', label: 'orders', parent: { kind: 'schema', label: 'shop', parent: { kind: 'profile', profileId: ids.a, label: 'A' } } };
  await sources.connect(ids.a); host.choose(table); await now(); assert.deepEqual(keysOf(host), [true, true, true]);
  assert.equal((await host.run('rocketbrain.connections.disconnectSelectedSource', table)).state, 'disconnected'); assert.deepEqual([await now(), keysOf(host)], [{}, [false, true, true]]);
  await sources.connect(ids.a);
  for (const other of [{ kind: 'source-folder', label: 'Work' }, { kind: 'session', profileId: ids.a, sessionId: 'console-1' }]) {
    host.choose(other);
    assert.deepEqual([await host.run('rocketbrain.connections.disconnectSelectedSource', other), keysOf(host)], [undefined, [false, false, false]], other.kind);
  }
  assert.equal(sources.isConnected(ids.a), true);
});

test('Jump to Query Console of a row lists the consoles of its source, whichever row is chosen', async t => {
  const host = await extension(); t.after(() => host.api.dispose()); const { ids } = host, asked = [], jump = row => host.run('rocketbrain.connections.selectSourceConsole', row);
  t.mock.method(host.vscode.commands, 'executeCommand', (command, target) => { if (command === 'rocketbrain.db.files.pickSourceConsole') asked.push(target.profileId); });
  host.choose('a'); await jump({ kind: 'table', label: 'orders', parent: { kind: 'profile', profileId: ids.b, label: 'B' } }); await jump({ kind: 'profile', profileId: ids.b, label: 'B' }); await jump();
  assert.deepEqual(asked, [ids.b, ids.b, ids.a]);
});

test('a command that failed with a balloon shows no error message beside it', async t => {
  const host = await extension({ servers: { a: { failure: refused() }, b: {} } }, { more: { disconnectProfileSource: () => host.sources.connect(host.ids.a) } }); t.after(() => host.api.dispose());
  host.choose('a'); await host.run('rocketbrain.connections.disconnectSelectedSource');
  assert.deepEqual([host.balloons, host.errors], [[['A', 'Connection refused: connect.']], []]);
  assert.deepEqual(await host.now(), {}, 'the row shows no mark of it');
});

test('the profiles connect a source for mysql-sources.js, and ask for its password only when they may', async t => {
  const host = await extension(undefined, { more: { connectMysql: config => host.sources.attach(config) } }); t.after(() => host.api.dispose());
  const answers = [undefined, 'wrong', 'right', 'right'], asked = []; host.vscode.window.showInputBox = async ({ title }) => { asked.push(title); return answers.shift(); };
  assert.equal(await host.api.connectSource(host.ids.a, { quiet: true }), false); assert.deepEqual(asked, []);
  assert.equal(await host.api.connectSource(host.ids.a), false, 'the question was closed'); assert.equal(host.servers.a.logins, 0);
  await assert.rejects(host.api.connectSource('gone'), /no longer exists/u);
  // Connect with a wrong password: one balloon, although the profiles and the command both had the error in their hands.
  await host.run('rocketbrain.connections.connect', host.ids.a);
  assert.deepEqual([host.balloons, host.errors], [[['A', '[28000] The database server rejected the user name or password.']], []]);
  assert.equal(await host.api.connectSource(host.ids.a.toUpperCase()), true);
  assert.deepEqual([host.sources.front().id, asked, await host.now()], [host.ids.a, ['A', 'A', 'A'], { a: 'open' }]);
  const stopped = new AbortController(); stopped.abort();
  assert.equal(await host.api.connectSource(host.ids.b, { signal: stopped.signal }), false, 'it was given up while the question was open'); assert.equal(host.servers.b.logins, 0);
});

test('nothing of the state is told in a workspace that is not trusted', async t => {
  const host = await extension(); t.after(() => host.api.dispose());
  host.choose('a'); await host.sources.connect(host.ids.a); assert.deepEqual(await host.now(), { a: 'open' });
  host.vscode.workspace.isTrusted = false; host.sessions.push(session(host.ids.a, 3)); await host.sources.setShown(host.ids.a, ['shop']).catch(() => {});
  assert.deepEqual([await host.now(), keysOf(host), host.tooltip('a')], [{}, [false, false, false], undefined]);
});

// --- the window ---

test('the window marks the rows it draws, also those that were drawn before, and Deactivate waits for a connection', () => {
  const workbench = createWorkbench('datagrip'), run = (id, value) => workbench.commandRegistry.getCommand(id).handler({ get: () => undefined }, value);
  const row = (handle, view = 'rocketbrain.databases') => Object.assign(workbench.root.ownerDocument.createElement('div'), { dataset: { rocketbrainItem: handle, rocketbrainView: view, rocketbrainParent: '' } });
  const source = row('1/profile:a'), other = row('1/profile:b'), file = row('1/profile:a', 'rocketbrain.dbFiles');
  for (const drawn of [source, file]) workbench.drawn(drawn);
  assert.equal(run('rocketbrain.desktop.dataSourceStates', { '1/profile:a': 'busy', '1/profile:b': 'connected', '1/profile:c': 'broken' }), true);
  workbench.drawn(other);
  const marks = () => [source, other, file].map(drawn => drawn.dataset.rbSourceState);
  assert.deepEqual(marks(), ['busy', 'connected', undefined]);
  // The renderer uses the element of a row again for another one.
  other.dataset.rocketbrainItem = '1/profile:c'; workbench.drawn(other); assert.deepEqual(marks(), ['busy', undefined, undefined]);
  run('rocketbrain.desktop.dataSourceColors', { colors: {}, rows: { '1/profile:a': 'a' }, resources: {} }); assert.equal(source.dataset.rbSourceState, 'busy', 'the colors come on their own');
  run('rocketbrain.desktop.dataSourceStates', { '1/profile:a': 'open' }); assert.equal(source.dataset.rbSourceState, 'open');
  run('rocketbrain.desktop.dataSourceStates', {}); assert.deepEqual(marks(), [undefined, undefined, undefined]);
  const { precondition } = workbench.menus.find(item => item.id === 'view-title' && item.item.command.title === 'Deactivate').item.command;
  const isOn = keys => precondition.evaluate({ getValue: key => keys[key] });
  assert.deepEqual([isOn({ isWorkspaceTrusted: true, 'rocketbrain.connections.sourceSelected': true }), isOn({ 'rocketbrain.databaseSourceConnected': true }), isOn({ isWorkspaceTrusted: true, 'rocketbrain.databaseSourceConnected': true })], [false, false, true]);
  workbench.dispose();
});

/** What rocketbrainFileColors.ts exports, with the texts of a notification as data. */
async function fileColors() {
  const esbuild = require('esbuild'), folder = path.join(__dirname, '..', 'desktop', 'workbench');
  const text = `export class NotificationText { constructor(nodes) { this.nodes = nodes; } static link(label, href, title) { return new NotificationText([{ label, href, title }]); } static concat(...parts) { return new NotificationText(parts.flatMap(part => typeof part === 'string' ? [part] : part.nodes)); } }`;
  const plugin = { name: 'code-oss', setup(made) { made.onResolve({ filter: /^\.\.\/\.\.\// }, () => ({ path: 'text', namespace: 'code-oss' })); made.onLoad({ filter: /.*/, namespace: 'code-oss' }, () => ({ contents: text })); } };
  const built = await esbuild.build({ stdin: { contents: "export * from './rocketbrainFileColors';", resolveDir: folder, loader: 'ts' }, plugins: [plugin], bundle: true, write: false, format: 'cjs', platform: 'node', logLevel: 'silent' });
  const module = { exports: {} }; new Function('module', 'exports', built.outputFiles[0].text)(module, module.exports); return module.exports;
}

test('the row a menu is opened on says whether Deactivate can end something', async () => {
  const painter = (await fileColors()).createDataSourceColorPainter({ setting: () => true });
  painter.update({ colors: {}, resources: {}, rows: { '1/profile:a': 'a', '1/profile:b': 'b' }, moves: { '1/profile:a': 'd', '1/profile:b': 'u' } }); painter.states({ '1/profile:b': 'open' });
  assert.deepEqual(['1/profile:a', '1/profile:b', '1/profile:b/0:shop', undefined].map(handle => painter.movesOfRow(handle)?.connected), [false, true, undefined, undefined]);
});

test('the balloon has the name of the source as its title and stays until it is closed', async () => {
  const { sourceBalloon } = await fileColors();
  assert.deepEqual(sourceBalloon({ title: 'down.mysql', text: 'Connection refused: connect. [x](command:y)' }).nodes,
    [{ label: 'down.mysql', href: 'command:rocketbrain.desktop.balloonTitle', title: 'down.mysql' }, ' Connection refused: connect. [x](command:y)'], 'the text of a driver is no link');
  assert.deepEqual([undefined, {}, { title: 'a' }, { title: '', text: 'b' }, { title: 1, text: 'b' }].map(sourceBalloon), Array(5).fill(undefined));
  assert.match(fs.readFileSync(path.join(__dirname, '../desktop/workbench/rocketbrainTitlebar.ts'), 'utf8'), /registerCommand\(sourceBalloonCommand,[^]{0,160}severity: 2, message, sticky: true/u);
});

test('the marks, the balloon and the status bar look as in the original', { skip: runtime.skip }, async t => {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 900, height: 400 } }), icon = '<div class="custom-view-tree-node-item-icon codicon codicon-database"></div>';
  const balloon = (id, height) => `<div style="position:relative;width:440px;height:${height}px" class="monaco-list-row"><div class="notification-list-item" id="${id}"><div class="notification-list-item-main-row"><div class="notification-list-item-icon">!</div>
    <div class="notification-list-item-message"><span><a href="command:rocketbrain.desktop.balloonTitle" title="down.mysql">down.mysql</a> Connection refused: connect.</span></div></div></div></div>`;
  // The rules of Code OSS these parts have.
  await page.setContent(`<style>body { margin: 0; background: #191a1c; color: #ddd; font: 13px sans-serif; } @keyframes codicon-spin { 100% { transform: rotate(360deg); } } .monaco-list-row { height: 22px; white-space: nowrap; }
    .monaco-workbench .custom-view-tree-node-item-icon { width: 16px; height: 22px; padding-right: 6px; display: flex; align-items: center; justify-content: center; } .codicon-database:before { content: '\\eace'; }
    .monaco-workbench .notifications-list-container .notification-list-item { display: flex; flex-direction: column-reverse; padding: 10px 5px; height: 100%; box-sizing: border-box; } .notification-list-item-main-row { display: flex; flex-grow: 1; }
    .monaco-workbench .notifications-list-container .notification-list-item .notification-list-item-message { line-height: 22px; overflow: hidden; text-overflow: ellipsis; flex: 1; } .notification-list-item-icon { height: 22px; }
    .monaco-workbench .notifications-list-container .notification-list-item .notification-list-item-message a { color: rgb(0, 0, 255); }
    .right-items { display: flex; flex-direction: row-reverse; height: 22px; } .monaco-workbench .statusbar-item > .statusbar-item-label { display: flex; height: 100%; align-items: center; white-space: pre; padding: 0 5px; }
    .pane-header .action-label { color: rgb(200, 200, 200); }</style>
    <main class="monaco-workbench rb-workbench vs-dark">${['busy', 'connected', 'open', ''].map(state => `<div class="monaco-list-row" id="${state || 'none'}" ${state && `data-rb-source-state="${state}"`}>${icon}</div>`).join('')}
      <div class="notifications-list-container">${balloon('wide', 42)}${balloon('compact', 34)}</div>
      <div class="pane-composite-part"><div class="pane-header rb-database-explorer-header"><div class="actions">${['', ' disabled'].map((off, index) => `<li class="action-item${off}"><a id="deactivate${index}" class="action-label${off} codicon codicon-debug-disconnect" aria-label="Deactivate (Ctrl+F2)">x</a></li>`).join('')}</div></div></div>
      <div class="part statusbar"><div class="items-container right-items">${['status.editor.selection', 'rocketbrain.aggregator', 'rocketbrain-local.rocketbrain.databaseActivityStop', 'rocketbrain-local.rocketbrain.databaseActivity'].map(id => `<div class="statusbar-item right" id="${id}"><a class="statusbar-item-label">${id}</a></div>`).join('')}</div></div></main>`);
  await page.addStyleTag({ content: fs.readFileSync(path.resolve(__dirname, '../desktop/workbench/rocketbrainWorkbench.css'), 'utf8') });
  const read = await page.evaluate(() => {
    const of = (id, part) => getComputedStyle(document.querySelector(`#${id} .custom-view-tree-node-item-icon`), part), box = element => { const { left, top, bottom } = element.getBoundingClientRect(); return { left, top, bottom }; };
    const lines = id => { const item = document.getElementById(id), title = item.querySelector('a'), range = document.createRange(); range.selectNodeContents(title.nextSibling); return { item: box(item), title: box(title), text: box(range), look: [getComputedStyle(title).fontWeight, getComputedStyle(title).color === getComputedStyle(document.body).color, getComputedStyle(title).pointerEvents] }; };
    return { icons: ['busy', 'connected', 'open', 'none'].map(id => [of(id, '::before').content.codePointAt(1).toString(16), of(id, '::before').animationName, of(id, '::after').content]), dot: ['left', 'bottom', 'width', 'backgroundColor'].map(name => of('connected', '::after')[name]),
      wide: lines('wide'), compact: lines('compact'), deactivate: [0, 1].map(index => getComputedStyle(document.getElementById(`deactivate${index}`)).color),
      bar: getComputedStyle(document.getElementById('rocketbrain-local.rocketbrain.databaseActivity').firstElementChild, '::after').animationName,
      order: [...document.querySelectorAll('.statusbar-item')].sort((one, other) => box(one).left - box(other).left).map(item => item.id.split('.').at(-1)) };
  });
  assert.deepEqual(read.icons, [['eb19', 'codicon-spin', 'none'], ['eace', 'none', '""'], ['eace', 'none', 'none'], ['eace', 'none', 'none']]);
  assert.deepEqual(read.dot, ['10px', '3px', '6px', 'rgb(95, 184, 101)']);
  for (const { item, title, text, look } of [read.wide, read.compact]) {
    assert.ok(text.top >= title.bottom - 1 && title.top >= item.top && text.bottom <= item.bottom + 0.5, JSON.stringify({ item, title, text })); assert.deepEqual(look, ['600', true, 'none']);
  }
  assert.deepEqual(read.deactivate, ['rgb(219, 92, 92)', 'rgb(200, 200, 200)']);
  assert.equal(read.bar, 'rb-database-activity'); assert.deepEqual(read.order, ['databaseActivity', 'databaseActivityStop', 'aggregator', 'selection']);
});
