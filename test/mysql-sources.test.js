'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises'), os = require('node:os'), path = require('node:path');
const test = require('node:test');
const { identifyConnection } = require('../src/db/connection-security');
const { MysqlService } = require('../src/db/mysql');
const { createMysqlSources } = require('../src/db/mysql-sources');
const { createSourceContents, targetOf } = require('../src/db/source-contents');
const { catalogOf, fakeService, fakeServer, fakeSources, idOf, lost, readTooLong, refused, serviceError, settle, wrongPassword } = require('./helpers/mysql-sources-fake');

const namesOf = catalog => catalog?.tables.map(({ name }) => name);
const failureOfWork = work => work.then(() => assert.fail('it did not fail'), error => error);
const two = { a: { schemas: { shop: ['orders'], app: ['users'] } }, b: { schemas: { shop: ['parcels'] } } };
/** A folder for the store, which is empty and is removed with the test. */
async function folder(context) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-sources-')); context.after(() => fs.rm(root, { recursive: true, force: true, maxRetries: 5 })); return root;
}
/** What a window before this one read of the first of two sources. */
async function keptOnDisk(root) {
  const contents = createSourceContents({ root }), { sources, ids } = fakeSources({ servers: two, contents }); await sources.setShown(ids.a, ['shop', 'app']); await sources.refresh(ids.a);
  await sources.dispose(); await contents.dispose(); return ids;
}

test('the fields of state are those of the source in front, and only the connection changes them', async () => {
  const placeholder = { schema: async () => [], dispose: async () => { placeholder.isClosed = true; } }, { sources, state, ids: { a } } = fakeSources({ servers: two, state: { db: placeholder, label: 'Offline demo', schema: ['sample'] } });
  assert.deepEqual([state.db, state.label, state.schema, state.metadata, state.profile, state.mysql, sources.front()], [placeholder, 'Offline demo', ['sample'], null, null, false, undefined]);
  await sources.connect(a);
  const record = sources.record(a);
  assert.equal(sources.front(), record); assert.equal(placeholder.isClosed, true, 'what stood there before is closed');
  assert.deepEqual([state.db, state.metadata, state.label, state.mysql, state.profile.name, namesOf(state.metadata), state.schema], [record.db, record.metadata, 'A · shop', true, 'A', ['orders'], state.metadata.tables]);
  assert.equal(state.tableLayoutConnection, record.key, 'the key of the rows is the same with and without a connection');
  for (const field of ['db', 'profile', 'mysql', 'tableLayoutConnection']) assert.throws(() => { state[field] = undefined; }, TypeError, field);
  const other = catalogOf('shop', ['orders', 'parts']); state.metadata = other; state.schema = other.tables;
  assert.equal(record.metadata, other); assert.equal(sources.peek(a), other); assert.deepEqual(Object.keys(state).filter(field => field === 'db'), ['db'], 'they can still be copied and listed');
});

test('a view shows another source in the shape of state, whatever is in front', async () => {
  const { sources, state, ids: { a, b } } = fakeSources({ servers: two, maxConnected: 2 });
  await sources.connect(a); await sources.connect(b); const view = sources.view(a);
  assert.deepEqual([namesOf(view.metadata), namesOf(state.metadata)], [['orders'], ['parcels']]); assert.equal(view.db, sources.record(a).db); assert.equal(sources.view(a), view);
  assert.equal(view.running, state.running); assert.deepEqual([view.sourceId, view.work], [a, sources.record(a).work]);
  view.metadata = catalogOf('shop', ['changed']); assert.deepEqual([namesOf(sources.peek(a)), namesOf(state.metadata)], [['changed'], ['parcels']]);
  await sources.disconnect(a); assert.deepEqual([view.db, view.metadata, view.mysql], [undefined, null, false]);
});

test('no number of a connection is used twice, also not by a console or by a workbench that closes', async () => {
  const { sources, state, ids: { a, b } } = fakeSources({ servers: two, state: { epoch: 4 } }), seen = [state.epoch], next = () => { assert.ok(!seen.includes(state.epoch), String(state.epoch)); seen.push(state.epoch); };
  await sources.connect(a); next(); seen.push(sources.nextEpoch()); await sources.connect(b); next(); state.epoch++; next(); await sources.detach(b); next(); seen.push(sources.nextEpoch()); await sources.connect(a); next();
  assert.equal(new Set(seen).size, seen.length); assert.deepEqual([...seen].sort((one, other) => one - other), seen, 'and they only grow');
});

test('an unknown source is an error everywhere, and never the one in front', async () => {
  const { sources, ids: { a }, servers } = fakeSources({ servers: two }); await sources.connect(a); const reads = servers.a.reads.length;
  for (const id of [idOf('z'), undefined, null, '', 'console-1', 7]) {
    for (const name of ['record', 'view', 'bringForward', 'peek', 'peekHead', 'shown', 'phaseOf', 'errorOf', 'stateOf', 'staleReason', 'identity', 'openWorkOf']) assert.throws(() => sources[name](id), /This data source was removed/, `${name} ${id}`);
    for (const name of ['connect', 'detach', 'refresh', 'disconnect', 'load', 'head', 'setShown']) assert.match((await failureOfWork(sources[name](id, {}))).message, /This data source was removed/, `${name} ${id}`);
    assert.equal((await failureOfWork(sources.lend(id, () => assert.fail('it got a connection')))).code, 'ROCKETBRAIN_SOURCE_UNKNOWN');
    assert.deepEqual([sources.has(id), sources.isConnected(id), sources.isCurrent({ sourceId: id })], [false, false, false]);
  }
  assert.equal(servers.a.reads.length, reads); assert.equal(sources.record(a.toUpperCase()), sources.record(a), 'the case of an id does not matter: the address of a document has small letters');
});

test('a removed source is unknown, but while it is connected it can still be disconnected', async () => {
  const { sources, rows, ids: { a, b } } = fakeSources({ servers: two }); await sources.connect(b); rows.length = 0;
  assert.throws(() => sources.record(a), /removed/); assert.deepEqual(sources.records().map(({ id }) => id), [b]);
  assert.equal((await sources.disconnect(b)).state, 'disconnected'); assert.deepEqual(sources.records(), []); assert.throws(() => sources.record(b), /removed/);
});

test('five who want the same source at once share one login', async () => {
  const { sources, servers, ids: { a } } = fakeSources({ servers: two }), open = servers.a.shut('login');
  const callers = [sources.connect(a), sources.connect(a, { quiet: true }), sources.connect(a), sources.lend(a, ({ record }) => record), sources.connect(a, { quiet: true })];
  await settle(); assert.deepEqual([sources.phaseOf(a), servers.a.logins], ['connecting', 1]); open();
  assert.deepEqual(new Set(await Promise.all(callers)), new Set([sources.record(a)])); assert.deepEqual([servers.a.logins, sources.phaseOf(a)], [1, 'connected']);
  await sources.connect(a); assert.equal(servers.a.logins, 1, 'and who comes later finds it connected');
});

test('a refused password is not sent again by what happens by itself', async () => {
  let time = 1000; const { sources, servers, passwords, rows, ids: { a } } = fakeSources({ servers: two, now: () => time }); passwords.set('a', 'marker-wrong');
  const error = await failureOfWork(sources.connect(a, { quiet: true }));
  assert.deepEqual([error.message, error.code, error.failure.kind], ['MySQL rejected the user name or password.', 'ER_ACCESS_DENIED_ERROR', 'login']);
  assert.doesNotMatch(JSON.stringify([error, sources.errorOf(a)]) + error.stack, /marker-wrong/); assert.equal(error.cause, undefined);
  time += 3_600_000;
  for (const work of [() => sources.connect(a, { quiet: true }), () => sources.refresh(a, { quiet: true }), () => sources.lend(a, () => {}, { quiet: true })]) assert.equal((await failureOfWork(work())).failure.kind, 'login');
  assert.equal(servers.a.logins, 1, 'an hour later as well: the server may lock the account');
  assert.equal((await failureOfWork(sources.connect(a))).failure.kind, 'login'); assert.equal(servers.a.logins, 2, 'the user himself may try');
  rows[0].revision = 'a-2'; assert.equal(sources.errorOf(a), undefined, 'a changed profile says nothing about its password yet');
  await failureOfWork(sources.connect(a, { quiet: true })); assert.equal(servers.a.logins, 3);
  passwords.set('a', 'right'); await sources.connect(a); await sources.disconnect(a); await sources.connect(a, { quiet: true }); assert.equal(servers.a.logins, 5, 'after the user got in it is free again');
});

test('nothing that happens by itself asks for a password or sends an empty one', async () => {
  const { sources, servers, asked, ids: { a } } = fakeSources({ servers: two, saved: () => false });
  assert.match((await failureOfWork(sources.connect(a, { quiet: true }))).message, /asks for a password/); assert.deepEqual([servers.a.logins, asked, sources.errorOf(a)], [0, [], undefined]);
  assert.match((await failureOfWork(sources.connect(a))).message, /was not connected/); assert.deepEqual([servers.a.logins, asked, sources.errorOf(a), sources.phaseOf(a)], [0, ['a'], undefined, 'never'], 'Cancel is no failure of the source');
});

test('for a minute what happens by itself gets the failure there was, and the user a new attempt', async () => {
  let time = 1000; const { sources, servers, events, ids: { a } } = fakeSources({ servers: two, now: () => time }); servers.a.failure = refused();
  await failureOfWork(sources.connect(a)); assert.deepEqual(events, ['state a', 'state a']);
  const { at, ...error } = sources.errorOf(a); assert.deepEqual([at, error], [1000, { kind: 'refused', code: 'ECONNREFUSED', text: 'The MySQL server refused the connection. Check its address and port.', detail: 'Connection refused: connect.' }]);
  time += 59_000; assert.equal((await failureOfWork(sources.connect(a, { quiet: true }))).message, error.text); assert.equal(servers.a.logins, 1);
  time += 2000; await failureOfWork(sources.connect(a, { quiet: true })); assert.equal(servers.a.logins, 2);
  servers.a.failure = undefined; await sources.connect(a); assert.deepEqual([servers.a.logins, sources.errorOf(a)], [3, undefined]);
});

test('the user who connects while something tries by itself is asked for the password', async () => {
  const { promise: given, resolve } = Promise.withResolvers(), { sources, asked, ids: { a } } = fakeSources({ servers: two, saved: () => false, answer: () => given });
  const quiet = sources.connect(a, { quiet: true }), user = sources.connect(a); quiet.catch(() => {});
  await settle(); assert.deepEqual(asked, ['a']); resolve('right'); assert.equal(await user, sources.record(a)); assert.match((await failureOfWork(quiet)).message, /asks for a password/);
});

test('with one connection the next source takes the place of the one before, once it has answered', async () => {
  const { sources, state, servers, events, ids: { a, b } } = fakeSources({ servers: two }); await sources.connect(a); await sources.refresh(a); const old = state.db, open = servers.b.shut('shop');
  events.length = 0; const connecting = sources.connect(b); await settle();
  assert.deepEqual([state.db, sources.front().id, sources.phaseOf(a), sources.phaseOf(b)], [old, a, 'connected', 'connecting'], 'the first one stays until the other one is there');
  const seen = []; sources.onDidChange(({ kind }) => { if (kind.endsWith('connected')) seen.push([kind, state.label, state.switching, sources.isConnected(a), sources.isConnected(b)]); });
  open(); await connecting;
  assert.deepEqual(seen, [['disconnected', 'B · shop', true, false, true], ['connected', 'B · shop', true, false, true]], 'nobody sees a state between them');
  assert.deepEqual([old.isDisposed, state.switching, sources.front().id, servers.a.open.size, servers.b.open.size, state.candidates.size], [true, false, b, 0, 1, 0]);
  assert.deepEqual([sources.phaseOf(a), namesOf(sources.peek(a)), namesOf(await sources.load(a)), namesOf(sources.peek(b))], ['kept', ['orders'], ['orders'], ['parcels']], 'what was read of the first one stays, and is not mixed up');
  assert.deepEqual(events.filter(event => event.includes('connected')), ['disconnected a replaced', 'connected b']);
});

test('the source in front stays when the next one fails, when something runs, or when the user keeps it', async () => {
  let keep = false; const reasons = [], { sources, state, servers, events, ids: { a, b } } = fakeSources({ servers: two, workbench: { async mayClose(record, { reason, next }) { reasons.push([record.id, reason, next?.id]); if (keep) throw serviceError('ROCKETBRAIN_CONNECTION_CONTEXT', 'The database switch was cancelled.'); } } });
  await sources.connect(a); const { db, epoch } = state, stays = message => { assert.deepEqual([state.db, state.epoch, sources.front().id, db.isDisposed, servers.b.open.size, state.switching], [db, epoch, a, false, 0, false], message); };
  servers.b.failure = refused(); await failureOfWork(sources.connect(b)); stays('a failure'); servers.b.failure = undefined;
  state.running.add('console-1'); events.length = 0; const { logins } = servers.b;
  assert.match((await failureOfWork(sources.connect(b))).message, /Wait for the current database operation/); assert.deepEqual([servers.b.logins, events, sources.errorOf(b)?.kind], [logins, [], 'refused'], 'nobody is asked for a password before'); state.running.clear(); stays('a running query');
  keep = true; assert.match((await failureOfWork(sources.connect(b))).message, /switch was cancelled/); stays('an answer of the user'); assert.equal(sources.errorOf(b)?.kind, 'refused', 'which says nothing about the server');
  keep = false; const open = servers.b.shut('shop'), late = sources.connect(b); await settle(); state.running.add('console-1'); open(); assert.match((await failureOfWork(late)).message, /Wait for/); stays('a query that began meanwhile'); state.running.clear();
  assert.deepEqual(reasons, [[undefined, 'replaced', a], [a, 'replaced', b]]); await sources.connect(b); assert.equal(sources.front().id, b);
});

test('what changes while the next source answers, or while the user is asked, is not overwritten', async () => {
  let question; const { sources, state, servers, ids: { a, b, c } } = fakeSources({ servers: { ...two, c: {} }, workbench: { mayClose: async (record, { next }) => question?.(next) } }); await sources.connect(a);
  const open = servers.b.shut('shop'), late = sources.connect(b); await settle(); await sources.detach(a); question = ({ id }) => assert.notEqual(id, a, 'nobody is asked about a connection that is gone'); open();
  // Nobody has a connection there any more, so nothing is overwritten.
  assert.equal(await late.catch(() => {}), sources.record(b)); assert.deepEqual([state.mysql, sources.front().id, servers.a.open.size, servers.b.open.size], [true, b, 0, 1]); question = undefined; await sources.connect(a);
  question = async ({ id }) => { if (id === b) { question = undefined; await sources.connect(c); } }; assert.match((await failureOfWork(sources.connect(b))).message, /The database changed while connecting/); assert.deepEqual([sources.front().id, servers.b.open.size, servers.c.open.size], [c, 0, 1]);
  question = async () => { question = undefined; await sources.disconnect(b); }; assert.equal((await failureOfWork(sources.connect(b))).code, 'ROCKETBRAIN_CANCELLED'); await settle(); assert.deepEqual([sources.front().id, servers.b.open.size, servers.c.open.size], [c, 0, 1], 'Deactivate while the question is open');
});

test('a source waits with its connection until the one before has all its schemas, so both are read', async () => {
  const schemas = { shop: ['orders'], app: ['users'], archive: ['old'] };
  for (const asks of ['refresh', 'connect']) {
    const { sources, state, servers, ids: { a, b } } = fakeSources({ servers: { a: { schemas }, b: { schemas } } }); await sources.setShown(a, ['shop', 'app', 'archive']);
    const app = servers.a.shut('app'), archive = servers.a.shut('archive'), first = sources.refresh(a); await settle();
    const second = sources[asks](b); await settle();
    assert.deepEqual([servers.b.reads, sources.phaseOf(a), sources.phaseOf(b), sources.front().id, state.switching], [['shop'], 'reading', 'connecting', a, false], 'both are read at the same time');
    assert.deepEqual([sources.stateOf(a).reading.schema, sources.stateOf(b).reading], ['app', undefined], 'the second one has its default schema and waits');
    app(); await settle(); assert.equal(sources.front().id, a); archive();
    assert.deepEqual((await first).read, ['shop', 'app', 'archive']); await second;
    assert.deepEqual([sources.front().id, servers.a.open.size, servers.b.open.size, sources.errorOf(a), sources.errorOf(b)], [b, 0, 1, undefined, undefined]);
    for (const schema of Object.keys(schemas)) assert.deepEqual(namesOf(await sources.load(a, schema)), schemas[schema]);
  }
});

test('who waits for the place of another source goes on when that one is disconnected, and stops when nobody wants it any more', async () => {
  const schemas = { shop: ['orders'], app: ['users'] }, begin = async () => {
    const fake = fakeSources({ servers: { a: { schemas }, b: { schemas } } }), { sources, servers, ids: { a, b } } = fake; await sources.setShown(a, ['shop', 'app']); const open = servers.a.shut('app');
    const first = sources.refresh(a); first.catch(() => {}); await settle(); const second = sources.connect(b); second.catch(() => {}); await settle(); assert.deepEqual([sources.phaseOf(a), sources.phaseOf(b)], ['reading', 'connecting']); return { ...fake, ...fake.ids, open, first, second };
  };
  const ended = await begin(); await ended.sources.disconnect(ended.a); await ended.second; assert.equal((await failureOfWork(ended.first)).code, 'ROCKETBRAIN_CANCELLED');
  assert.deepEqual([ended.sources.front().id, ended.servers.a.open.size, ended.servers.b.open.size], [ended.b, 0, 1]);
  const stopped = await begin(); await stopped.sources.stopReading(stopped.a); await stopped.second; assert.equal(stopped.sources.front().id, stopped.b, 'the stop button of the first one');
  const unwanted = await begin(); await unwanted.sources.disconnect(unwanted.b); assert.equal((await failureOfWork(unwanted.second)).code, 'ROCKETBRAIN_CANCELLED'); await settle(); assert.equal(unwanted.servers.b.open.size, 0);
  unwanted.open(); assert.deepEqual((await unwanted.first).read, ['shop', 'app']); assert.equal(unwanted.sources.front().id, unwanted.a);
  const closed = await begin(); await closed.sources.dispose(); await failureOfWork(closed.second); await settle(); assert.deepEqual([closed.servers.a.open.size, closed.servers.b.open.size], [0, 0]);
});

test('a source that waits for its new connection lets nobody wait for it', async () => {
  // The manager of the profiles makes one connection after the other, so the second source holds the turn the first one needs.
  let turn = Promise.resolve(); const fake = fakeSources({ servers: two }), { sources, rows, servers, ids: { a, b } } = fake, attach = sources.attach; await sources.connect(a);
  sources.attach = config => { const own = turn.then(() => attach(config)); turn = own.catch(() => {}); return own; };
  const open = servers.b.shut('shop'), second = sources.connect(b); await settle(); Object.assign(rows[0], { revision: 'a-2', profile: { ...rows[0].profile, user: 'other' } });
  const first = sources.refresh(a); await settle(); assert.equal(sources.phaseOf(a), 'connecting'); open(); await second; assert.deepEqual((await first).read, ['shop']); assert.equal(sources.front().id, a);
});

test('what happens by itself never takes the connection of another source', async () => {
  const { sources, servers, ids: { a, b } } = fakeSources({ servers: two }); await sources.connect(a);
  for (const work of [() => sources.connect(b, { quiet: true }), () => sources.refresh(b, { quiet: true }), () => sources.lend(b, () => {}, { quiet: true })]) assert.match((await failureOfWork(work())).message, /Another data source is connected/);
  assert.deepEqual([servers.b.logins, sources.front().id, sources.errorOf(b)], [0, a, undefined]);
});

test('with two connections both stay, and the third takes the place of the oldest', async () => {
  const { sources, state, servers, ids: { a, b, c } } = fakeSources({ servers: { ...two, c: {} }, maxConnected: 2 }); await sources.connect(a); await sources.connect(b);
  assert.deepEqual([servers.a.open.size, servers.b.open.size, sources.front().id], [1, 1, b]);
  assert.equal(sources.bringForward(a), sources.record(a)); assert.deepEqual([namesOf(state.metadata), servers.b.open.size], [['orders'], 1], 'coming to the front closes nothing');
  await sources.connect(b); assert.deepEqual([sources.front().id, servers.b.logins], [b, 1]); await assert.rejects(sources.connect(c, { quiet: true }), /As many data sources are connected as can be at once/); await sources.connect(c); assert.deepEqual([servers.a.open.size, servers.b.open.size, servers.c.open.size, sources.front().id], [0, 1, 1, c]);
  assert.throws(() => sources.bringForward(a), /Connect this data source first/); assert.equal(sources.front().id, c);
  await sources.detach(c); assert.deepEqual([sources.front(), state.mysql, servers.b.open.size], [undefined, false, 1], 'nobody else comes to the front by himself');
});

test('three sources that are connected in the same moment are all connected, and the one that was asked for last is in front', async () => {
  for (const order of [['a', 'b', 'c'], ['c', 'b', 'a'], ['b', 'c', 'a']]) {
    const { sources, state, servers, ids } = fakeSources({ servers: { ...two, c: { schemas: { shop: ['cups'] } } }, maxConnected: 16 }), opens = Object.fromEntries(order.map(name => [name, servers[name].shut('shop')]));
    const all = ['a', 'b', 'c'].map(name => sources.connect(ids[name])); await settle(); for (const name of order) opens[name](); await Promise.all(all);
    assert.deepEqual([['a', 'b', 'c'].map(name => [servers[name].logins, servers[name].open.size]), sources.front().id, namesOf(state.metadata), state.switching], [Array(3).fill([1, 1]), ids.c, ['cups'], false], order.join());
    // Closing one of the others touches neither the front nor who waits for it.
    const { epoch } = state; await sources.disconnect(ids.a); assert.deepEqual([state.epoch, sources.front().id, servers.a.open.size, servers.b.open.size], [epoch, ids.c, 0, 1]);
  }
});

test('one that is not saved goes when another source is connected, and the saved ones stay', async () => {
  const { sources, servers, rows, ids: { a, b } } = fakeSources({ servers: two, maxConnected: 16 }), { user, host, port } = rows[0].profile; await sources.connect(b);
  const record = await sources.attach({ host, port, user, database: 'shop', password: 'right' }); assert.deepEqual([sources.front().id, servers.b.open.size], [record.id, 1]);
  await sources.connect(a); assert.deepEqual([sources.has(record.id), sources.front().id, servers.a.open.size, servers.b.open.size], [false, a, 1, 1]);
});

test('a connection without a saved source works as before and leaves nothing behind', async context => {
  const root = await folder(context), contents = createSourceContents({ root }), { sources, state, servers, configOf, rows, ids: { a } } = fakeSources({ servers: two, contents }), { user, host, port } = rows[0].profile;
  const record = await sources.attach({ host, port, user, database: 'shop', password: 'right' });
  assert.match(record.id, /^unsaved:\d+$/); assert.deepEqual([state.label, state.profile, namesOf(sources.peek(record.id)), sources.records().length], ['shop @ a.test', null, ['orders'], 3]);
  await sources.refresh(record.id); await contents.dispose(); assert.deepEqual(await fs.readdir(root), [], 'nothing is written');
  assert.equal(namesOf(contents.peek({ id: record.id }, 'shop')).length, 1); await sources.attach(configOf(rows[0], 'right')); assert.deepEqual([sources.front().id, sources.has(record.id), sources.records().length, contents.peek({ id: record.id }, 'shop')], [a, false, 2, undefined]);
  servers.a.failures.shop = readTooLong(); assert.equal(await failureOfWork(sources.attach({ host, port, user, database: 'shop', password: 'right' })), servers.a.failures.shop, 'its error is the one of the service'); assert.equal(sources.records().length, 2);
});

test('a source whose schema cannot be read is connected when the server answers, with what was kept', async () => {
  const { sources, state, servers, ids: { a, b } } = fakeSources({ servers: two }); await sources.connect(a); await sources.detach(a); servers.a.failures.shop = readTooLong();
  await sources.connect(a);
  assert.deepEqual([sources.phaseOf(a), sources.errorOf(a).text, namesOf(state.metadata), state.metadata.refresh.staleObjects.map(({ name }) => name)], ['connected', 'The query exceeded 120000 ms.', ['orders'], ['orders']]);
  assert.match(sources.staleReason(a), /last known/); assert.notEqual(sources.identity(a), null, 'its consoles can still complete names');
  servers.b.failures.shop = readTooLong(); await sources.connect(b); assert.deepEqual([sources.phaseOf(b), sources.peek(b), state.metadata, sources.identity(b)], ['connected', undefined, null, null], 'a source that was never read has nothing to show');
  servers.b.failures = {}; await sources.refresh(b); assert.deepEqual([sources.errorOf(b), sources.staleReason(b), namesOf(state.metadata)], [undefined, undefined, ['parcels']]);
  servers.a.failures.shop = lost(); await sources.connect(a); assert.equal(servers.a.open.size, 1); servers.a.failures.shop = wrongPassword(); await sources.detach(a); await failureOfWork(sources.connect(a)); assert.equal(servers.a.open.size, 0, 'a refused login is no connection');
});

test('what is read over a connection from before the profile was changed is not kept for the new server', async () => {
  const contents = createSourceContents(), { sources, servers, rows, configOf, ids: { a } } = fakeSources({ servers: two, contents }), config = configOf(rows[0], 'right');
  Object.assign(rows[0], { revision: 'a-2', profile: { ...rows[0].profile, host: 'b.test' } }); await sources.attach(config);
  assert.deepEqual([namesOf(sources.peek(a)), contents.peek({ id: a, target: targetOf(rows[0].profile) }, 'shop')], [['orders'], undefined]);
  await sources.detach(a); assert.deepEqual([sources.peek(a), sources.phaseOf(a)], [undefined, 'never']); await sources.connect(a); assert.deepEqual([namesOf(sources.peek(a)), servers.b.logins], [['parcels'], 1]);
});

test('a source that was changed while it was connected is connected again before anything goes over its connection', async () => {
  const { sources, servers, rows, passwords, ids: { a } } = fakeSources({ servers: two }); await sources.connect(a); const name = () => sources.lend(a, ({ db }) => db.server === servers.a ? 'a' : 'b'), leadTo = letter => Object.assign(rows[0], { revision: `a-${letter}`, profile: { ...rows[0].profile, host: `${letter}.test` } });
  Object.assign(rows[0], { revision: 'a-name', profile: { ...rows[0].profile, name: 'Another name' } }); assert.deepEqual([await name(), servers.a.logins], ['a', 1], 'a name leads nowhere else'); leadTo('b');
  assert.match((await failureOfWork(sources.lend(a, () => assert.fail('it is the old server'), { quiet: true }))).message, /was changed after it was connected/); passwords.delete('a'); assert.match((await failureOfWork(sources.lend(a, () => assert.fail('it is the old server')))).message, /was not connected/, 'also when the user cancels');
  passwords.set('a', 'right'); assert.deepEqual([await name(), servers.a.open.size, servers.b.open.size], ['b', 0, 1]); leadTo('a'); await sources.refresh(a); assert.deepEqual([namesOf(sources.peek(a)), servers.b.open.size], [['orders'], 0]);
});

test('Refresh reads the names and every shown schema, the default one first, and each is there as soon as it was read', async () => {
  const stored = new Map(), { sources, servers, events, ids: { a } } = fakeSources({ servers: { a: { schemas: { app: ['users'], log: ['lines'], shop: ['orders'], tmp: [] } } }, shownStore: { get: id => stored.get(id), set: async (id, names) => { stored.set(id, names); } } });
  await sources.setShown(a, ['app', 'shop', 'log']); assert.deepEqual([stored.get(a), sources.shown(a)], [['app', 'shop', 'log'], ['app', 'shop', 'log']]);
  await sources.connect(a); assert.deepEqual([servers.a.reads, sources.peekHead(a)], [['shop'], undefined], 'connecting reads the default schema only');
  events.length = 0; servers.a.schemas.shop.push('parts'); const open = servers.a.shut('app'), reading = sources.refresh(a); await settle();
  assert.deepEqual([sources.stateOf(a).phase, sources.stateOf(a).reading, namesOf(sources.peek(a)), sources.peek(a, 'app')], ['reading', { schema: 'app', index: 2, count: 3 }, ['orders', 'parts'], undefined]);
  open(); assert.deepEqual(await reading, { read: ['shop', 'app', 'log'], failed: [], gone: [], report: undefined }); assert.deepEqual(servers.a.reads, ['shop', 'shop', 'app', 'log']);
  assert.deepEqual(events.filter(event => event.startsWith('contents')), ['contents a read', 'contents a shop read', 'contents a app read', 'contents a log read']);
  const { names, truncated, dialect, serverVersion, server, readAt } = await sources.head(a); assert.deepEqual([names, truncated, dialect, serverVersion, sources.stateOf(a).readAt], [['app', 'log', 'shop', 'tmp'], false, 'mariadb', '11.4.4-MariaDB', readAt]);
  assert.match(server, /^[0-9a-f]{64}$/, 'the id of the server is kept as a hash only'); assert.equal(sources.record(a).work.size, 0);
});

test('Refresh of a source without a connection connects it, and does not read its default schema twice', async () => {
  const { sources, servers, ids: { a } } = fakeSources({ servers: two }); await sources.setShown(a, ['shop', 'app']);
  assert.deepEqual((await sources.refresh(a)).read, ['shop', 'app']); assert.deepEqual([servers.a.logins, servers.a.reads, sources.front().id], [1, ['shop', 'app'], a]);
});

test('a schema that cannot be read keeps its last known objects, and the next one is read all the same', async () => {
  const { sources, state, servers, events, ids: { a } } = fakeSources({ servers: { a: { schemas: { app: ['users'], log: ['lines'], shop: ['orders'] } } } });
  await sources.setShown(a, ['shop', 'app', 'log']); await sources.refresh(a); const { tables } = state.metadata;
  Object.assign(servers.a, { schemas: { app: ['users', 'roles'], log: ['lines', 'more'], shop: ['orders', 'parts'] }, failures: { shop: readTooLong(), log: serviceError('ER_NO_SUCH_TABLE', 'The MySQL operation failed (ER_NO_SUCH_TABLE).') } });
  events.length = 0; const { read, failed } = await sources.refresh(a);
  assert.deepEqual([read, failed.map(({ schema, kind, text }) => [schema, kind, text])], [['app'], [['shop', 'no-answer', 'The query exceeded 120000 ms.'], ['log', 'other', 'The MySQL operation failed (ER_NO_SUCH_TABLE).']]]);
  assert.equal(state.metadata.tables, tables, 'the same tables, so rows and models of them stay'); assert.deepEqual(['shop', 'app', 'log'].map(schema => namesOf(sources.peek(a, schema))), [['orders'], ['users', 'roles'], ['lines']]);
  assert.deepEqual(['shop', 'app', 'log'].map(schema => Boolean(sources.staleReason(a, schema))), [true, false, true]); assert.deepEqual(events.filter(event => event.endsWith('stale')), ['contents a shop stale', 'contents a log stale']);
  servers.a.failures = {}; await sources.refresh(a, { schemas: ['log'] }); assert.deepEqual([sources.staleReason(a, 'log'), namesOf(sources.peek(a, 'log')), Boolean(sources.staleReason(a))], [undefined, ['lines', 'more'], true]);
});

test('a connection that ends stops the read, and what was not read is the last known', async () => {
  const { sources, servers, ids: { a } } = fakeSources({ servers: { a: { schemas: { app: ['users'], log: ['lines'], shop: ['orders'] } } } }); await sources.setShown(a, ['shop', 'app', 'log']); await sources.refresh(a);
  servers.a.failures.app = lost(); servers.a.reads.length = 0; const { read, failed } = await sources.refresh(a); assert.deepEqual([servers.a.reads, read, failed.map(({ schema, kind }) => [schema, kind])], [['shop', 'app'], ['shop'], [['app', 'lost'], ['log', 'lost']]]);
  servers.a.failures.shop = lost(); const error = await failureOfWork(sources.refresh(a)); assert.deepEqual([error.code, error.failure.kind, sources.errorOf(a).kind, sources.phaseOf(a)], ['PROTOCOL_CONNECTION_LOST', 'lost', 'lost', 'connected']);
  assert.deepEqual(['shop', 'app', 'log'].map(schema => namesOf(sources.peek(a, schema))), [['orders'], ['users'], ['lines']], 'a failure never empties a schema'); servers.a.failures = {}; await sources.refresh(a); assert.equal(sources.errorOf(a), undefined);
});

test('a schema that is gone from the server is gone here, the default one never', async () => {
  const { sources, servers, ids: { a } } = fakeSources({ servers: { a: { schemas: { App: ['users'], shop: ['orders'] } } } }); await sources.setShown(a, ['shop', 'App']); await sources.refresh(a);
  delete servers.a.schemas.App; servers.a.reads.length = 0; assert.deepEqual(await sources.refresh(a), { read: ['shop'], failed: [], gone: ['App'], report: undefined }); assert.deepEqual([servers.a.reads, sources.peek(a, 'App'), await sources.load(a, 'App')], [['shop'], undefined, undefined]);
  const { db } = sources.record(a), { _metadataQuery } = db; db._metadataQuery = async sql => /SCHEMATA/u.test(sql) ? { rows: [['other']] } : _metadataQuery(sql); assert.deepEqual((await sources.refresh(a)).read, ['shop'], 'also where the account may not list it'); assert.deepEqual(namesOf(sources.peek(a)), ['orders']);
});

test('those who want the same read share it, and one that is forced waits for the next', async () => {
  const { sources, servers, ids: { a } } = fakeSources({ servers: two }); await sources.setShown(a, ['shop', 'app']); await sources.connect(a); servers.a.reads.length = 0;
  const open = servers.a.shut('shop'), callers = [sources.refresh(a), sources.refresh(a), sources.refresh(a, { schemas: ['app'], quiet: true }), sources.refresh(a, { names: ['orders'] })]; await settle(); assert.deepEqual(servers.a.reads, ['shop']);
  servers.a.schemas.shop.push('made just now'); const after = [sources.refresh(a, { schemas: ['shop'], force: true }), sources.refresh(a, { schemas: ['shop'], force: true })], elsewhere = sources.refresh(a, { schemas: ['log'] }); servers.a.schemas.log = ['lines'];
  open(); const [first, ...others] = await Promise.all(callers); for (const other of others) assert.equal(other, first); assert.equal((await after[0]), await after[1]); assert.deepEqual((await elsewhere).read, ['log']);
  assert.deepEqual([servers.a.reads, servers.a.refreshed, namesOf(sources.peek(a))], [['shop', 'app', 'shop', 'log'], [], ['orders', 'made just now']]);
});

test('Refresh of a table reads that table only, where its schema is as it was read', async () => {
  const { sources, state, servers, ids: { a } } = fakeSources({ servers: two }); await sources.connect(a); servers.a.reads.length = 0; servers.a.schemas.shop = ['orders', 'parts'];
  const { report, read } = await sources.refresh(a, { names: ['parts'] }); assert.deepEqual([servers.a.refreshed, servers.a.reads, report.mode, read, namesOf(state.metadata), state.schema.length], [[['parts']], [], 'selected', ['shop'], ['orders', 'parts'], 2]);
  assert.equal(sources.record(a).fingerprints.size, 1, 'what the comparison needs next time'); assert.equal((await sources.refresh(a, { incremental: true })).report.mode, 'incremental');
  const whole = async (message, more) => { servers.a.reads.length = 0; const { report: none } = await sources.refresh(a, { names: ['parts'], ...more }); assert.deepEqual([servers.a.reads, none], [['shop'], undefined], message); };
  await whole('more objects than are compared one by one', { names: Array.from({ length: 13 }, (_, at) => `t${at}`) });
  servers.a.failures.shop = readTooLong(); await failureOfWork(sources.refresh(a)); servers.a.failures = {}; await whole('the schema is only the last known one');
  const { db } = state, { refreshCatalog } = db; db.refreshCatalog = async () => { throw Error('Refresh the full live catalog first.'); }; await whole('its base is from another session');
  db.refreshCatalog = async () => ({ full: true }); await whole('the schema is too large'); db.refreshCatalog = async () => { throw lost(); }; assert.equal((await failureOfWork(sources.refresh(a, { names: ['parts'] }))).code, 'PROTOCOL_CONNECTION_LOST'); db.refreshCatalog = refreshCatalog;
  await assert.rejects(sources.refresh(a, { names: ['parts'], schemas: ['shop', 'app'] }), /objects of one schema/);
});

test('who leaves a read does not end it for the others; when nobody waits it ends after the schema it is at', async () => {
  const { sources, servers, ids: { a } } = fakeSources({ servers: two }); await sources.setShown(a, ['shop', 'app']); await sources.connect(a); servers.a.reads.length = 0; const [one, other] = [new AbortController(), new AbortController()];
  let open = servers.a.shut('shop'); const left = sources.refresh(a, { signal: one.signal }), stays = sources.refresh(a); await settle(); one.abort(); assert.equal((await failureOfWork(left)).code, 'ROCKETBRAIN_CANCELLED'); open(); assert.deepEqual((await stays).read, ['shop', 'app']);
  servers.a.reads.length = 0; open = servers.a.shut('shop'); servers.a.schemas.shop.push('parts'); const alone = sources.refresh(a, { signal: other.signal }); await settle(); other.abort(); await failureOfWork(alone); assert.equal(sources.phaseOf(a), 'reading'); open(); await settle();
  assert.deepEqual([servers.a.reads, namesOf(sources.peek(a)), sources.phaseOf(a), sources.errorOf(a)], [['shop'], ['orders', 'parts'], 'connected', undefined]);
});

test('Deactivate ends what is connecting at once, for all who wait and also for what comes too late', async () => {
  const { sources, state, servers, events, ids: { a } } = fakeSources({ servers: two }), open = servers.a.shut('login'), waiting = [sources.connect(a), sources.refresh(a), sources.refresh(a, { schemas: ['app'] }), sources.lend(a, () => assert.fail('it got a connection'))].map(failureOfWork); await settle();
  assert.equal((await sources.disconnect(a)).state, 'disconnected'); for (const error of await Promise.all(waiting)) assert.equal(error.code, 'ROCKETBRAIN_CANCELLED');
  assert.deepEqual([sources.phaseOf(a), sources.errorOf(a), state.mysql], ['never', undefined, false]); open(); await settle(); assert.deepEqual([servers.a.open.size, state.candidates.size, state.mysql, servers.a.logins], [0, 0, false, 1]);
  assert.ok(!events.includes('connected a')); await sources.connect(a); assert.equal(sources.phaseOf(a), 'connected');
});

test('a connection that the managers finish after Deactivate is not taken', async () => {
  const { promise: tunnel, resolve } = Promise.withResolvers(), servers = { a: fakeServer() }, profile = { id: idOf('a'), name: 'A', host: 'a.test', port: 3306, user: 'dev', database: 'shop', tls: { mode: 'disabled' } }, signals = [], withdrawn = [];
  const state = { db: { dispose: async () => {} }, epoch: 0, running: new Set(), connecting: new Set(), candidates: new Set() };
  const sources = createMysqlSources({ state, openService: config => fakeService(servers.a, config), profiles: { list: () => [{ id: profile.id, revision: 1, profile }], withdraw: id => withdrawn.push(id),
    async connect(id, { signal }) { signals.push(signal); await tunnel; await sources.attach(identifyConnection({ ...profile, tls: undefined, password: 'right' }, profile)); } } });
  const connecting = sources.connect(profile.id); await settle(); await sources.disconnect(profile.id); await failureOfWork(connecting); assert.deepEqual([withdrawn, signals.map(({ aborted }) => aborted)], [[profile.id], [true]]);
  resolve(); await settle(); assert.deepEqual([servers.a.logins, sources.isConnected(profile.id), sources.errorOf(profile.id)], [0, false, undefined]);
});

test('Deactivate ends a read at once, and what was read until then stays', async () => {
  const { sources, state, servers, events, ids: { a } } = fakeSources({ servers: two }); await sources.setShown(a, ['shop', 'app']); await sources.connect(a); servers.a.schemas.shop.push('parts'); servers.a.shut('app');
  const reading = failureOfWork(sources.refresh(a)); await settle(); const waits = failureOfWork(sources.refresh(a, { force: true })); await settle(); assert.equal(sources.stateOf(a).reading.schema, 'app'); events.length = 0;
  assert.deepEqual(await sources.disconnect(a), { state: 'disconnected', activeCatalog: true, sessionsClosed: 0 }); for (const error of [await reading, await waits]) assert.equal(error.code, 'ROCKETBRAIN_CANCELLED'); await settle();
  assert.deepEqual([namesOf(sources.peek(a)), sources.peek(a, 'app'), sources.phaseOf(a), sources.errorOf(a), servers.a.logins, servers.a.open.size, state.mysql, state.label], [['orders', 'parts'], undefined, 'kept', undefined, 1, 0, false, 'No data source']);
  assert.deepEqual(events.filter(event => event.includes('connected')), ['disconnected a deactivated']); assert.deepEqual(await sources.disconnect(a), { state: 'already-disconnected', activeCatalog: false, sessionsClosed: 0 });
});

test('Deactivate asks where work would be lost, and closes consoles and data tabs too', async () => {
  const { sources, state, sessions, servers, ids: { a, b } } = fakeSources({ servers: two }); await sources.connect(a); const risks = [], own = { db: {}, connected: true };
  sessions.push({ sourceId: a, id: 'console-1', kind: 'console', inTransaction: true, editors: 2, ...own }, { sourceId: a, id: 'table-1', kind: 'table', ...own }, { sourceId: b, id: 'console-2', kind: 'console', inTransaction: true, ...own });
  assert.deepEqual(await sources.disconnect(a, { confirm: async risk => { risks.push(risk); return false; } }), { state: 'retained' }); assert.deepEqual([risks, state.mysql, sessions.length, servers.a.open.size], [[{ inTransaction: true, outcomeUnknown: false, editorCount: 2, hasDraft: false }], true, 3, 1]);
  assert.deepEqual(await sources.disconnect(a), { state: 'retained' }, 'without somebody to ask nothing is lost');
  await assert.rejects(sources.disconnect(a, { confirm: async () => { sessions[1].inTransaction = true; return true; } }), /sessions changed. Review the disconnect again/); assert.equal(servers.a.open.size, 1);
  sessions[0].busy = true; await assert.rejects(sources.disconnect(a), /Finish the database operation/); sessions[0].busy = false; sources.record(a).work.add('schema-ddl'); await assert.rejects(sources.disconnect(a), /Finish the database operation/); sources.record(a).work.clear();
  assert.deepEqual(await sources.disconnect(a, { confirm: async () => true }), { state: 'disconnected', activeCatalog: true, sessionsClosed: 2 }); assert.deepEqual([sessions.map(({ id }) => id), servers.a.open.size], [['console-2'], 0]);
  // Changes in a data tab that nobody submitted are work as well.
  Object.assign(sessions[0], { inTransaction: false, hasDraft: true }); assert.deepEqual(await sources.disconnect(b, { confirm: async risk => { risks.push(risk); return false; } }), { state: 'retained' }); assert.deepEqual(risks.at(-1), { inTransaction: false, outcomeUnknown: false, editorCount: 0, hasDraft: true });
  assert.deepEqual([sources.phaseOf(b), sources.stateOf(b).tree, sources.stateOf(b).session], ['connected', false, true], 'a console alone is a connection of the source'); assert.deepEqual(await sources.disconnect(b, { confirm: async () => true }), { state: 'disconnected', activeCatalog: false, sessionsClosed: 1 }); assert.equal(sources.phaseOf(b), 'never');
});

test('closing the tree connection alone leaves the consoles of the source', async () => {
  const { sources, sessions, servers, ids: { a } } = fakeSources({ servers: two }); await sources.connect(a); sessions.push({ sourceId: a, id: 'console-1', kind: 'console', connected: true, db: {} });
  assert.equal(await sources.detach(a), true); assert.deepEqual([servers.a.open.size, sessions.length, sources.phaseOf(a), sources.front(), await sources.detach(a)], [0, 1, 'connected', undefined, false]);
});

test('lent work gets the connection of its source, and knows when that is gone', async () => {
  const { sources, servers, ids: { a, b } } = fakeSources({ servers: two, maxConnected: 2 }); await sources.connect(a);
  await sources.lend(b, async ({ db, record, guard }) => { assert.deepEqual([db.server, record.id, guard(), sources.front().id], [servers.b, b, true, a], 'and the source in front stays there'); }); assert.equal(await sources.lend(a, async ({ db }) => db.server), servers.a);
  sources.bringForward(b); await sources.lend(a, async ({ db, guard }) => { assert.equal(db.server, servers.a, 'whatever is in front'); await sources.connect(b); assert.equal(guard(), true); await sources.detach(a); assert.equal(guard(), false); await sources.connect(a); assert.equal(guard(), false, 'a new connection is another one'); });
});

test('work with a key has the source for itself, and a read-only source lends nothing for writing', async () => {
  const { sources, servers, ids: { a, b } } = fakeSources({ servers: { ...two, b: { profile: { writeProtection: { connectionReadOnly: true } } } }, maxConnected: 2 }); const { promise, resolve } = Promise.withResolvers();
  const drop = sources.lend(a, () => promise, { key: 'schema-ddl', writes: true }); await settle();
  for (const work of [() => sources.lend(a, () => {}, { writes: true }), () => sources.lend(a, () => {}, { key: 'metadata-capture' }), () => sources.refresh(a), () => sources.detach(a)]) assert.match((await failureOfWork(work())).message, /current database operation/);
  assert.equal(await sources.lend(a, async () => 'read'), 'read', 'what only reads goes on beside it'); assert.equal((await sources.refresh(b)).read.length, 1, 'and so does another source'); resolve(); await drop; assert.equal(sources.record(a).work.size, 0);
  await assert.rejects(sources.lend(a, async () => { throw Error('It failed.'); }, { writes: true }), /It failed/); assert.equal(sources.record(a).work.size, 0); await sources.detach(b); const { logins } = servers.b;
  await assert.rejects(sources.lend(b, () => assert.fail('it may write'), { writes: true }), /read only/); assert.equal(servers.b.logins, logins, 'and is not connected for it');
});

test('open work of a source is found in its consoles, its data tabs and the session they share', async () => {
  const { sources, state, sessions, ids: { a, b } } = fakeSources({ servers: two, maxConnected: 2, sessionControl: 'single-shared' }); await sources.connect(a); await sources.connect(b);
  const [first, second] = [a, b].map(id => sources.record(id).db); assert.notEqual(first.clientSessionId('console', 'console-1'), second.clientSessionId('console', 'console-1'), 'two sources never share the name of a session'); assert.equal(first.clientSessionId('table', 'x'), first.sharedSessionId);
  assert.deepEqual(sources.openWorkOf(a), []); first.sessions.get(first.sharedSessionId).inTransaction = true; sessions.push({ sourceId: a, id: first.sharedSessionId, db: first, kind: 'console', name: 'console', inTransaction: true }, { sourceId: a, id: 'table-1', db: {}, kind: 'table', outcomeUnknown: true }, { sourceId: a, id: 'console-2', db: {}, kind: 'console' });
  assert.deepEqual(sources.openWorkOf(a).map(({ id, name, kind }) => [id, name, kind]), [[first.sharedSessionId, 'console', 'console'], ['table-1', undefined, 'table']], 'each once, and with the name of its console'); assert.deepEqual(sources.openWorkOf(b), []); sessions.length = 0;
  assert.deepEqual(sources.openWorkOf(a).map(({ kind }) => kind), ['tree']); assert.equal(state.db, second);
});

test('the identity of a connection is good for that connection only', async () => {
  const { sources, ids: { a, b } } = fakeSources({ servers: two }); assert.equal(sources.identity(a), null); await sources.connect(a); const identity = sources.identity(a), { epoch } = sources.record(a);
  assert.deepEqual(identity, { sourceId: a, connection: sources.record(a).key, epoch, database: 'shop' }); assert.equal(sources.isCurrent(identity), true); await sources.refresh(a); assert.equal(sources.isCurrent(identity), true);
  await sources.connect(b); assert.equal(sources.isCurrent(identity), false); await sources.connect(a); assert.equal(sources.isCurrent(identity), false); assert.deepEqual([sources.isCurrent(undefined), sources.isCurrent({ ...sources.identity(a), sourceId: b })], [false, false]);
});

test('a row tells after a restart what was kept on the disk, and nothing connects for it', async context => {
  const root = await folder(context), { a, b } = await keptOnDisk(root), contents = createSourceContents({ root }); context.after(() => contents.dispose());
  const { sources, servers, events } = fakeSources({ servers: two, contents }), { promise: found, resolve } = Promise.withResolvers(); sources.onDidChange(({ sourceId, kind }) => { if (kind === 'state' && sourceId === a) resolve(); });
  assert.deepEqual([sources.phaseOf(a), sources.phaseOf(b)], ['never', 'never'], 'the disk was not asked yet'); await found; assert.ok(!events.some(event => event.startsWith('connected')));
  assert.deepEqual([sources.phaseOf(a), sources.phaseOf(b), servers.a.logins], ['kept', 'never', 0]); assert.deepEqual([namesOf(await sources.load(a)), namesOf(await sources.load(a, 'app')), namesOf(sources.peek(a, 'app')), await sources.load(b)], [['orders'], ['users'], ['users'], undefined]);
  assert.deepEqual((await sources.head(a)).names, ['shop', 'app']); servers.a.failure = refused(); await failureOfWork(sources.refresh(a)); assert.deepEqual([sources.phaseOf(a), sources.errorOf(a).kind, namesOf(sources.peek(a))], ['kept', 'refused', ['orders']], 'a failure takes nothing away');
});

test('before the workspace is trusted nothing is read from the disk and nothing connects', async context => {
  const root = await folder(context), { a, b } = await keptOnDisk(root), contents = createSourceContents({ root }); context.after(() => contents.dispose()); let isTrusted = false; const { sources, servers } = fakeSources({ servers: two, contents, workbench: { isTrusted: () => isTrusted } }); const methods = ['head', 'schema', 'has', 'peek', 'peekHead'], real = methods.map(name => contents[name]); for (const name of methods) contents[name] = () => assert.fail('it was read');
  assert.deepEqual([sources.phaseOf(a), sources.peek(a), await sources.load(a), await sources.head(a), sources.peekHead(a)], ['never', undefined, undefined, undefined, undefined]);
  for (const work of [sources.connect(a), sources.refresh(a), sources.lend(a, () => {})]) assert.match((await failureOfWork(work)).message, /Trust this workspace/); assert.equal(servers.a.logins, 0);
  isTrusted = true; Object.assign(contents, Object.fromEntries(methods.map((name, at) => [name, real[at]]))); assert.deepEqual(namesOf(await sources.load(a)), ['orders']); await sources.connect(b); assert.equal(servers.b.logins, 1);
});

test('a workbench that closes ends attempts and reads and closes every connection', async () => {
  const { sources, state, servers, ids: { a, b } } = fakeSources({ servers: two, maxConnected: 2 }); await sources.connect(a); servers.a.shut('shop'); servers.b.shut('login'); const waiting = [sources.refresh(a), sources.connect(b)].map(failureOfWork); await settle(); const { db } = state;
  await sources.dispose(); for (const error of await Promise.all(waiting)) assert.match(error.message, /has closed/); assert.deepEqual([db.isDisposed, servers.a.open.size, servers.b.open.size], [true, 0, 0]); assert.match((await failureOfWork(sources.connect(a))).message, /has closed/);
});

test('the service of the tests has what the real one has', async () => {
  const config = { host: '127.0.0.1', port: 1, user: 'dev', database: 'shop', password: '' }, real = new MysqlService({ ...config, sessionControl: 'single-shared' }, { sharedSessionId: 'source-1' }), fake = fakeService(fakeServer(), { ...config, sessionControl: 'single-shared' }, { sharedSessionId: 'source-1' });
  for (const name of ['metadata', 'refreshCatalog', '_metadataQuery', 'schema', 'getSessionState', 'getSessionControl', 'clientSessionId', 'dispose']) assert.equal(typeof real[name], typeof fake[name], name);
  assert.deepEqual([real.sharedSessionId, real.clientSessionId('console', 'x'), real.getSessionState('source-1').inTransaction], [fake.sharedSessionId, fake.clientSessionId('console', 'x'), false]); assert.throws(() => real.getSessionState('console-9')); assert.throws(() => fake.getSessionState('console-9')); await real.dispose();
});
