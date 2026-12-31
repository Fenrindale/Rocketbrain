'use strict';

// The tab Options of a data source (docs/desktop-05720-data-source-options.md): how its options are kept, what the connections do with them, and what a
// read-only source refuses. The service is the real one over the stand-in of a driver; the time is that of the test.

const assert = require('node:assert/strict'), path = require('node:path');
const { randomUUID } = require('node:crypto');
const { test } = require('node:test');
const { DEFAULTS, KEY, changedOptions, createSourceOptions, hasTimeZone, optionsOf, refusedWrite, startupStatements } = require('../src/db/source-options');
const { createIdleClock } = require('../src/db/idle-clock');
const { LiveConsoleService } = require('../src/db/live/console-service');
const { createEngineSessions, isOnlyNamed } = require('../src/db/engine-sessions');
const { createConnectionAttempts } = require('../src/db/connection-attempts');
const { createConnectionProfiles } = require('../src/db/connection-profiles');
const { createDataSourceDialogSession } = require('../src/db/data-source-dialog-session');
const { createScriptRuns } = require('../src/db/script-runs-vscode');
const { createSourceStates } = require('../src/db/source-states');
const { postgresqlRoute } = require('../src/db/postgresql-jdbc');
const { driverEngine } = require('./helpers/driver-engine');

const memento = (values = {}) => { const kept = new Map(Object.entries(values)); return { kept, get: (key, fallback) => kept.has(key) ? structuredClone(kept.get(key)) : fallback, async update(key, value) { kept.set(key, structuredClone(value)); } }; };
/** Time that goes by when the test says so. */
function time() {
  let at = 0, count = 0; const due = new Map();
  return { clock: { now: () => at, later(work, ms) { due.set(++count, { at: at + ms, work }); return count; }, cancel: id => due.delete(id) }, waiting: () => due.size,
    async pass(seconds) {
      const end = at + seconds * 1000;
      for (;;) {
        const next = [...due].filter(([, item]) => item.at <= end).sort(([, one], [, other]) => one.at - other.at)[0]; if (!next) break;
        due.delete(next[0]); at = next[1].at; await next[1].work();
      }
      at = end;
    } };
}

test('the options of a source are kept with the project, or for all projects, and what is not valid has its default', async () => {
  const state = memento(), global = memento(), options = createSourceOptions({ state, global }), changed = []; options.locate(id => id === 'all'); options.onDidChange(id => changed.push(id));
  assert.deepEqual([options.has('one'), options.get('one')], [false, { ...DEFAULTS }]);
  await options.set('one', { ...DEFAULTS, readOnly: true, timeZone: 'Asia/Seoul' }); await options.set('all', { ...DEFAULTS, autoSync: false });
  assert.deepEqual([Object.keys(state.kept.get(KEY)), Object.keys(global.kept.get(KEY)), changed], [['one'], ['all'], ['one', 'all']]);
  assert.deepEqual([options.get('one').readOnly, options.get('one').timeZone, options.get('all').autoSync], [true, 'Asia/Seoul', false]);
  // A source that went to all projects keeps its options, and the next change moves them there.
  options.locate(() => true); assert.equal(options.get('one').readOnly, true); await options.set('one', options.get('one'));
  assert.deepEqual([Object.keys(state.kept.get(KEY)), Object.keys(global.kept.get(KEY)).sort()], [[], ['all', 'one']]);
  await options.forget('one'); await options.forget('one'); assert.equal(options.has('one'), false); assert.deepEqual(changed, ['one', 'all', 'one', 'one']);
  const odd = createSourceOptions({ state: memento({ [KEY]: { a: { readOnly: 'yes', keepAlive: true, keepAliveSeconds: 0, timeZone: "x'; drop", more: 1 }, b: 7 } }) });
  assert.deepEqual(odd.get('a'), { ...DEFAULTS, keepAlive: true }); assert.deepEqual(odd.get('b'), { ...DEFAULTS });
  for (const [change, words] of [[{ keepAliveSeconds: 0 }, /from 1 to 86400/u], [{ autoDisconnectSeconds: 1.5 }, /from 1 to 86400/u], [{ timeZone: "UTC'" }, /time zone such as/u], [{ isolation: 'BEST' }, /isolation level/u],
    [{ startupScript: 'x'.repeat(8001) }, /at most 8000/u], [{ transaction: 'some' }, /not valid/u], [{ other: 1 }, /not valid/u], [null, /not valid/u]]) assert.throws(() => changedOptions({}, change), words);
  // What a MySQL source had in its own record is shown until the options are saved.
  assert.deepEqual(optionsOf({ sessionLifecycle: { initialSql: 'set @a = 1', keepAliveSeconds: 20, idleSeconds: 90 } }), { ...DEFAULTS, startupScript: 'set @a = 1', keepAlive: true, keepAliveSeconds: 20, autoDisconnect: true, autoDisconnectSeconds: 90 });
  assert.deepEqual([optionsOf(undefined), hasTimeZone('postgresql'), hasTimeZone('sqlite')], [{ ...DEFAULTS }, true, false]);
});

test('a new connection begins with the time zone and then the statements of the startup script', () => {
  const of = (dialect, startupScript, timeZone = '') => startupStatements({ timeZone, startupScript }, dialect);
  assert.deepEqual(of('postgresql', "set search_path = 'a;b';\n-- more\nselect 1;", 'UTC'), ["SET TIME ZONE 'UTC'", "set search_path = 'a;b';", 'select 1;']);
  assert.deepEqual([of('mysql', '', '+09:00'), of('oracle', '', 'UTC'), of('sqlserver', '', 'UTC'), of('h2', '  \n')], [["SET time_zone = '+09:00'"], ["ALTER SESSION SET TIME_ZONE = 'UTC'"], [], []]);
});

test('a read-only source refuses what may change something, and runs what only reads', () => {
  for (const dialect of ['postgresql', 'mysql', 'sqlite', 'h2']) {
    for (const sql of ['select * from box', '  -- a note\n select 1', 'with x as (select 1) select * from x']) assert.equal(refusedWrite(sql, dialect), undefined, `${dialect}: ${sql}`);
    assert.match(refusedWrite("insert into box values (1, 'x')", dialect), /read-only\. This statement may change data and was not run/u);
    assert.match(refusedWrite('create table more(id int)', dialect), /read-only\. This DDL statement was not run/u);
  }
  assert.equal(refusedWrite('select next_number()', 'postgresql'), undefined, 'a function that writes is not seen, as in the original');
});

test('the clock sends the keep-alive query, ends idle sessions, and puts it off while something runs', async () => {
  const { clock, pass, waiting } = time(), done = [], one = { isOpen: true, isBusy: false };
  let options = { keepAlive: true, keepAliveSeconds: 10, autoDisconnect: true, autoDisconnectSeconds: 25 };
  const idle = createIdleClock({ read: () => options, isOpen: item => item.isOpen, isFree: item => !item.isBusy, isIdle: item => !item.isBusy, ping: async () => { done.push(`ping ${clock.now() / 1000}`); }, rest: async item => { item.isOpen = false; done.push(`rest ${clock.now() / 1000}`); }, ...clock });
  idle.touch(one); await pass(24); assert.deepEqual(done, ['ping 10', 'ping 20']);
  idle.touch(one); await pass(24); assert.deepEqual(done.splice(0), ['ping 10', 'ping 20', 'ping 34', 'ping 44'], 'the keep-alive query is no work, a statement is');
  await pass(2); assert.deepEqual([done.splice(0), waiting()], [['rest 49'], 0]);
  one.isOpen = one.isBusy = true; idle.touch(one); await pass(60); assert.deepEqual(done, []); one.isBusy = false; await pass(30); assert.match(done.splice(0).at(-1), /^rest/u);
  // An option that is changed counts for the sessions that are open.
  options = { ...options, keepAlive: false, autoDisconnect: false }; one.isOpen = true; idle.touch(one); assert.equal(waiting(), 0); await pass(100); options.autoDisconnect = true; idle.wake(); await pass(1); assert.deepEqual(done, ['rest ' + (clock.now() / 1000 - 1 + 0.001).toFixed(3)].map(text => done[0]?.startsWith('rest') ? done[0] : text));
  one.isOpen = true; idle.touch(one); assert.equal(waiting(), 1); idle.dispose(); assert.equal(waiting(), 0);
});

async function consoleWith(t, dialect, values, { schemas = ['two'], begins = true, ...more } = {}) {
  const engine = driverEngine(t, dialect, { schemas, ...more }), options = createSourceOptions({ state: memento({ [KEY]: { s: { ...DEFAULTS, ...values } } }) }), told = [], clocked = time();
  const service = new LiveConsoleService(engine.source, { options: options.of('s'), reportStartup: messages => told.push(messages), begins, clock: clocked.clock }), at = { sessionId: 'a' }; t.after(() => service.dispose());
  await service.openSession('a', { readOnly: false });
  return { engine, service, options, told, at, ...clocked, state: () => service.getSessionState('a'), run: sql => service.query(sql, at) };
}

test('a console begins with the startup script, and a statement that fails holds nothing up', async t => {
  const at = await consoleWith(t, 'h2', { startupScript: 'select 1;\nselect * from nowhere;\nset schema two;', timeZone: '' });
  assert.deepEqual(at.engine.sent, ['select 1', 'select * from nowhere', 'SET SCHEMA two'].map((text, index) => index === 2 ? 'set schema two' : text));
  assert.equal(at.told.length, 1); assert.equal(at.told[0].length, 2);
});

test('Transaction control says how a console begins, and only a console', async t => {
  const manual = await consoleWith(t, 'h2', { transaction: 'manual', isolation: 'SERIALIZABLE', startupScript: 'select 1' });
  assert.deepEqual([manual.state().autocommit, manual.state().inTransaction, manual.state().transactionIsolationSelection], [false, false, 'explicit'], 'the script leaves no transaction open');
  assert.ok(manual.engine.sent.includes('isolation'));
  const table = await consoleWith(t, 'h2', { transaction: 'manual', isolation: 'SERIALIZABLE' }, { begins: false });
  assert.deepEqual([table.state().autocommit, table.state().transactionIsolationSelection], [true, 'database-default']);
});

test('Auto-disconnect ends an idle connection without a word, and the next statement goes on as before', async t => {
  const at = await consoleWith(t, 'h2', { autoDisconnect: true, autoDisconnectSeconds: 30, startupScript: 'select 7' }), before = at.state();
  await at.service.setConsoleSchema('two', { ...at.at, expectedDatabase: before.database });
  await at.pass(29); assert.equal(at.engine.connections[0].closed(), false);
  await at.pass(2); assert.equal(at.engine.connections[0].closed(), true);
  assert.deepEqual([at.state().connected, at.state().connectionId, at.state().database, at.state().inTransaction], [true, before.connectionId, 'two', false], 'its user sees no difference');
  assert.equal((await at.run('SELECT label FROM box WHERE id = 1')).rows.length, 1);
  assert.deepEqual([at.engine.connections.length, at.state().connectionId, at.state().database, at.engine.sent.filter(sql => sql === 'select 7').length], [2, before.connectionId, 'two', 2]);
  assert.equal(at.service.takeLoss('a'), undefined, 'nothing was lost');
});

test('a transaction keeps an idle connection, and the keep-alive query begins none', async t => {
  const at = await consoleWith(t, 'h2', { autoDisconnect: true, autoDisconnectSeconds: 30, keepAlive: true, keepAliveSeconds: 10, transaction: 'manual' });
  await at.pass(12); assert.deepEqual([at.engine.sent.filter(sql => /keep|select 1/iu.test(sql)).length, at.state().inTransaction], [1, false]);
  await at.run("UPDATE box SET label = 'x' WHERE id = 1"); await at.pass(200);
  assert.deepEqual([at.engine.connections[0].closed(), at.state().inTransaction, at.engine.connections.length], [false, true, 1]);
  await at.service.commit(at.at); await at.pass(31); assert.equal(at.engine.connections[0].closed(), true); assert.deepEqual(at.engine.stored('SELECT label FROM box WHERE id = 1'), ['x']);
  // The option goes, and with it the end of the next connection.
  await at.run('SELECT 1'); await at.options.set('s', { ...DEFAULTS }); await at.pass(500); assert.equal(at.engine.connections[1].closed(), false);
});

test('the connection of a source goes on under another name, and ends where it would be another one', async () => {
  const profile = { id: 'p', name: 'One', group: '', color: 'none', host: 'a', approved: { jar: 'x', sha: '1' }, revision: 'r1' };
  assert.equal(isOnlyNamed(profile, { revision: 'r2', approved: { sha: '1', jar: 'x' }, host: 'a', name: 'Two', group: 'Work', color: 'red', comment: 'c', id: 'p' }), true);
  for (const other of [{ ...profile, host: 'b' }, { ...profile, approved: { jar: 'x', sha: '2' } }, undefined]) assert.equal(isOnlyNamed(profile, other), false);
  let rows = [profile]; const closed = [], sessions = createEngineSessions({ trusted() {}, stored: () => rows, attempts: createConnectionAttempts('x'), changed() {}, read: async () => ({}), project: catalog => catalog });
  const open = () => sessions.put({ id: 'p', revision: rows[0].revision, turn: 1, jdbc: { close: async () => { closed.push(rows[0].name); } } }, { connection: {}, objects: [] });
  open(); const { connectionId } = sessions.session('p');
  let next = { ...profile, name: 'Two', revision: 'r2' }; rows = [next]; await sessions.saved(profile, next);
  assert.deepEqual([sessions.session('p').connectionId, sessions.session('p').revision, closed], [connectionId, 'r2', []]);
  const other = { ...next, host: 'b', revision: 'r3' }; rows = [other]; await sessions.saved(next, other); assert.deepEqual([sessions.session('p'), closed], [null, ['Two']]);
});

test('no script runs on a read-only source, and its row says that nothing can be changed', async () => {
  let isReadOnly = true; const lent = [], vscode = { workspace: { isTrusted: true, async saveAll() {} } };
  const runs = createScriptRuns(vscode, { isReadOnly: id => id === 'a' && isReadOnly, places: { runnable: () => [{ id: 'a', name: 'shop', schema: 'main' }], ofId: () => ({ names: { dialect: 'sqlite' }, async lend() { lent.push(1); return 0; } }) } });
  await assert.rejects(runs.run({ targets: [{ id: 'a' }], scriptText: 'select 1' }), { message: 'shop is read-only. Clear Read-only on the Options tab of the data source to run a script on it.' });
  isReadOnly = false; assert.equal(await runs.run({ targets: [{ id: 'a' }], scriptText: 'select 1' }), 0); assert.equal(lent.length, 1);
  const states = createSourceStates({ isReadOnly: id => id === 'a', others: () => [{ id: 'a', name: 'a', isOpen: true }, { id: 'b', name: 'b', isOpen: true }] }), of = states.snapshot(); assert.deepEqual([of('a').isWritable, of('b').isWritable], [false, true]);
});

const mysqlProfile = more => ({ id: '11111111-1111-4111-8111-111111111111', name: 'Shop', group: '', color: 'none', host: 'a.test', port: 3306, user: 'dev', database: 'app', tls: { mode: 'disabled' }, ssh: null, ...more });
test('another server is saved for a MySQL source with open consoles, and its saved options stand for the old session settings', async t => {
  const store = memento(), secrets = new Map(); let hasConsole = true, hasOptions = false; const configs = [];
  const api = createConnectionProfiles({ state: store, secrets: { get: async key => secrets.get(key), store: async (key, value) => { secrets.set(key, value); }, delete: async key => { secrets.delete(key); } }, isTrusted: () => true, connect: async config => { configs.push(config); }, disconnect: async () => {},
    hasProfileConsole: () => hasConsole, hasSourceOptions: () => hasOptions, createService: () => assert.fail('nothing is tested') });
  t.after(() => api.dispose());
  const made = await api.save({ profile: mysqlProfile({ sessionLifecycle: { initialSql: 'SET SESSION sql_safe_updates = 1', keepAliveSeconds: 30, idleSeconds: 0 } }), verify: false });
  const next = await api.save({ profile: { ...made.profile, host: 'b.test' }, expectedRevision: made.revision, verify: false }); assert.equal(next.profile.host, 'b.test');
  await assert.rejects(api.remove({ id: next.id, expectedRevision: next.revision }), /dedicated SQL sessions/u, 'a source is not removed from under its consoles');
  hasConsole = false; await api.connect({ id: next.id }); hasOptions = true; await api.connect({ id: next.id });
  assert.deepEqual(configs.map(config => config.sessionLifecycle?.keepAliveSeconds), [30, undefined]);
});

/** The window over one saved source of an engine. */
function windowOver(engine, { profile = {}, saved = {}, connectSaved } = {}) {
  const id = randomUUID(), rows = new Map(), calls = [], options = createSourceOptions({ state: memento({ [KEY]: { ...Object.keys(saved).length && { [id]: { ...DEFAULTS, ...saved } } } }) }), names = [];
  const own = engine === 'postgresql' ? { id, name: 'pg', provider: 'postgresql', host: 'localhost', port: 5432, user: 'dev', database: 'app', schema: 'public', postgresqlTls: 'loopback', connectionType: 'default', driverClass: 'org.postgresql.Driver', jar: path.resolve('approved.jar'), rememberPassword: false, ...profile } : { ...mysqlProfile(profile), id };
  const manager = { list: () => engine === 'mysql' ? [...rows.values()].map(row => structuredClone(row)) : [], async test() { return { database: 'app', serverVersion: '8.4' }; }, async remove(request) { calls.push(['remove', request.id]); rows.delete(request.id); }, async save(request) { return keep(request); } };
  const keep = ({ profile: next }) => { calls.push(['save', next.name]); const row = { id: next.id, profile: structuredClone(next), revision: (rows.get(next.id)?.revision ?? 0) + 1, engine, driverStatus: 'ready', hasSavedPassword: false, passwordPolicy: 'never' }; rows.set(row.id, row); return structuredClone(row); };
  const jdbcAdapter = { list: () => engine === 'postgresql' ? [...rows.values()].map(row => structuredClone(row)) : [], normalize: next => postgresqlRoute({ ...next, tls: next.postgresqlTls }) && next, async save(request) { return keep(request); }, async remove(request) { calls.push(['remove', request.id]); rows.delete(request.id); }, async test() { return {}; }, async open() { return { close() {} }; } };
  keep({ profile: own }); calls.length = 0;
  const database = { sourceOptions: options, nameProfileConsoles: (...call) => names.push(call), activeConnectionProfile: () => null, hasProfileConsole: () => false };
  return { id, rows, calls, options, names, open: more => createDataSourceDialogSession(manager, { selectedId: id, database, jdbcAdapter, connectSaved, ...more }) };
}

test('the options of the window wait for Apply, and saving them saves and connects nothing', async () => {
  for (const engine of ['mysql', 'postgresql']) {
    const at = windowOver(engine, { connectSaved: async () => assert.fail('nothing is connected') }); let dialog = at.open(), state = dialog.snapshot();
    assert.deepEqual([state.selected.options, state.selected.optionTraits, state.actions.apply], [{ ...DEFAULTS }, { timeZone: true, isolation: true }, false], engine);
    state = await dialog.dispatch({ action: 'edit', values: { options: { readOnly: true, keepAlive: true } } });
    assert.deepEqual([state.selected.options.readOnly, state.actions.apply, at.options.has(at.id), state.dataSources.find(row => row.id === at.id)?.dirty], [true, true, false, true]);
    state = await dialog.dispatch({ action: 'edit', values: { options: { readOnly: false, keepAlive: false } } }); assert.equal(state.actions.apply, false, 'back at what was saved');
    await assert.rejects(dialog.dispatch({ action: 'edit', values: { options: { keepAliveSeconds: 0 } } }), /from 1 to 86400/u);
    await dialog.dispatch({ action: 'edit', values: { options: { readOnly: true } } }); await dialog.dispatch({ action: 'cancel' }); assert.equal(at.options.has(at.id), false);
    dialog = at.open(); await dialog.dispatch({ action: 'edit', values: { options: { readOnly: true, timeZone: 'Asia/Seoul' } } }); state = await dialog.dispatch({ action: 'apply' });
    assert.deepEqual([at.options.get(at.id).readOnly, at.options.get(at.id).timeZone, state.actions.apply, state.lastApply, at.calls], [true, 'Asia/Seoul', false, { attempted: 1, applied: 1, partial: false, failed: false }, []]);
    // A copy has the same options, and what is typed for the copy stays with it.
    await dialog.dispatch({ action: 'duplicate' }); state = await dialog.dispatch({ action: 'edit', values: { options: { autoSync: false } } }); const copy = state.selectedId; assert.notEqual(copy, at.id);
    assert.deepEqual([state.selected.options.readOnly, state.selected.options.autoSync], [true, false]);
    await dialog.dispatch({ action: 'cancel' });
  }
});

test('another name goes to the open consoles and connects nothing, and a removed source takes its options with it', async () => {
  const connected = [], at = windowOver('postgresql', { saved: { readOnly: true }, connectSaved: async ({ id }) => { connected.push(id); } }); let dialog = at.open();
  await dialog.dispatch({ action: 'edit', values: { name: 'books' } }); assert.equal((await dialog.dispatch({ action: 'apply' })).problem?.message, undefined);
  assert.deepEqual([at.calls.splice(0), at.names, connected], [[['save', 'books']], [[at.id, 'books']], []]);
  await dialog.dispatch({ action: 'edit', values: { host: 'other.test', postgresqlTls: 'disable' } }); await dialog.dispatch({ action: 'apply' }); assert.deepEqual(connected, [at.id], 'another server is connected');
  await dialog.dispatch({ action: 'remove' }); assert.equal(at.options.has(at.id), true); await dialog.dispatch({ action: 'apply' }); assert.deepEqual([at.options.has(at.id), at.rows.size], [false, 0]);
});
