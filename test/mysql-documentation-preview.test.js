'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createMysqlPreviews } = require('../src/db/mysql-documentation-preview');
const { rememberOrigin } = require('../src/db/catalog-origin');
const { MysqlService } = require('../src/db/mysql');

function setup() {
  const state = { trusted: true, connected: true, selected: true, asked: [] };
  const service = createMysqlPreviews(() => state.trusted);
  const reader = { current: () => state.connected, async preview(request, guard, signal) {
    assert.ok(guard() && !signal.aborted);
    state.asked.push(request);
    if (state.wait) await state.wait;
    return request.count ? { count: 2 } : { columns: ['title'], rows: [[state.value ?? 'notebook']] };
  } };
  const catalog = { database: 'books', semanticContextObserved: true };
  const target = { schema: 'books', kind: 'table', name: 'a`b' };
  const offer = () => service.offer(reader, target, catalog, 'create table ...', () => state.selected);
  return { state, service, reader, offer, target, catalog };
}

test('only an explicit preview button can ask for the table whose definition the popup displayed', async () => {
  const { state, service, offer, target } = setup();
  const link = offer();
  assert.deepEqual(Object.keys(link), ['ticket']);
  assert.match(link.ticket, /^mysql:[\da-f-]{36}$/u);
  assert.equal(await service.preview({ ticket: 'mysql:missing' }), undefined);
  assert.equal(state.asked.length, 0);
  target.name = 'other';
  assert.deepEqual(await service.preview({ ...link, name: 'other', schema: 'other', count: 'true' }),
    { columns: ['title'], rows: [['notebook']] });
  assert.deepEqual(state.asked[0].target, { schema: 'books', name: 'a`b', kind: 'table' });
  assert.deepEqual(await service.preview({ ...link, count: true }), { count: 2 });
  state.value = '한'.repeat(90000);
  assert.equal(await service.preview(link), undefined);
  service.dispose();
  assert.equal(await service.preview(link), undefined);
});

test('a retained, stale or mismatched catalog and a name without a live definition have no preview link', () => {
  const { target, state, reader, offer, catalog, service } = setup();
  assert.equal(service.offer(reader, target, catalog, undefined, () => true), undefined);
  for (const field of ['selected', 'trusted', 'connected']) {
    state[field] = false;
    assert.equal(offer(), undefined);
    state[field] = true;
  }
  target.kind = 'function'; assert.equal(offer(), undefined);
  target.kind = 'view'; target.schema = 'other'; assert.equal(offer(), undefined);
  target.schema = 'books'; assert.ok(offer());
  catalog.refresh = { staleObjects: ['a`b'] }; assert.equal(offer(), undefined);
  delete catalog.refresh;
  rememberOrigin(catalog, undefined, ['other']);
  assert.equal(offer(), undefined);
});

test('numbers and other values of the driver come as the words the popup draws', async () => {
  const reader = { current: () => true, preview: async ({ count }) => count ? { count: 1 } : { columns: ['id', 'price', 'open', 'more', 'none'], rows: [[524, '120.5200', true, { a: 1 }, null]] } };
  const previews = createMysqlPreviews(() => true), catalog = { database: 'inventory', semanticContextObserved: true };
  const { ticket } = previews.offer(reader, { kind: 'view', schema: 'inventory', name: 'available' }, catalog, 'create view', () => true);
  assert.deepEqual(await previews.preview({ ticket }), { columns: ['id', 'price', 'open', 'more', 'none'], rows: [['524', '120.5200', 'true', '{"a":1}', null]] });
  assert.deepEqual(await previews.preview({ ticket, count: true }), { count: 1 });
  previews.dispose();
});

test('a closed connection, a new selection and a loss of trust each discard pending rows', async () => {
  for (const field of ['connected', 'selected', 'trusted']) {
    const { state, service, offer } = setup(), link = offer();
    const gate = Promise.withResolvers();
    state.wait = gate.promise;
    const reading = service.preview(link);
    assert.equal(await service.preview(link), undefined);
    state[field] = false;
    gate.resolve();
    assert.equal(await reading, undefined);
    assert.equal(await service.preview(link), undefined);
    assert.equal(state.asked.length, 1);
  }
});

test('preview links and concurrent requests are bounded, including requests evicted before completion', async () => {
  const { state, service, offer } = setup(), gate = Promise.withResolvers();
  state.wait = gate.promise;
  const links = Array.from({ length: 32 }, offer);
  const running = links.slice(0, 8).map(link => service.preview(link));
  assert.equal(await service.preview(links[8]), undefined);
  offer();
  gate.resolve();
  assert.equal((await Promise.all(running)).filter(Boolean).length, 7);
  assert.equal(await service.preview(links[0]), undefined);
  assert.equal(state.asked.length, 8);
});

test('a documentation question queued behind a lost metadata login cannot silently reconnect', async t => {
  let opens = 0;
  const db = new MysqlService({ host: '127.0.0.1', user: 'test', database: 'books' },
    { createConnection() { opens++; throw Error('No server'); } });
  t.after(() => db.dispose());
  assert.equal(db.documentationSession(), undefined);
  const session = db._metadataSession;
  Object.assign(session, { connected: true, connection: {}, connectionId: 11 });
  const reader = db.documentationSession();
  assert.equal(reader, db.documentationSession());
  const pending = reader.query('SELECT VERSION(), DATABASE()');
  Object.assign(session, { connected: false, connection: null, needsReconnect: true });
  assert.equal(reader.current(), false);
  await assert.rejects(pending, /connection changed/u);
  assert.equal(opens, 0);
  Object.assign(session, { connected: true, connection: {}, needsReconnect: false });
  assert.notEqual(reader.login, db.documentationSession().login);
  await assert.rejects(reader.query('SELECT VERSION(), DATABASE()'), /connection changed/u);
  Object.assign(session, { connected: false, connection: null });
});
