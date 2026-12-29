'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { changedObjects, createMysqlConsoleChanges } = require('../src/db/mysql-console-changes');
const { fakeSources, settle } = require('./helpers/mysql-sources-fake');

test('MySQL console DDL resolves the names that changed, ignoring comments, strings and temporary tables', () => {
  const parse = (sql, mode) => changedObjects(sql, 'shop', mode);
  const one = [{ schema: 'shop', name: 'x' }];
  assert.deepEqual(parse('/* ddl */ CREATE TABLE IF NOT EXISTS `x` (id int)'), one);
  assert.deepEqual(parse('ALTER TABLE x RENAME COLUMN y TO z'), one);
  assert.deepEqual(parse('CREATE OR REPLACE VIEW "x" AS SELECT 1', ['ANSI_QUOTES']), one);
  assert.deepEqual(parse("ALTER TABLE x ADD COLUMN y text COMMENT 'rename to y'"), one);
  assert.deepEqual(parse('DROP VIEW IF EXISTS shop.x, `a.b`.`two``words`'), [...one, { schema: 'a.b', name: 'two`words' }]);
  assert.deepEqual(parse('RENAME TABLE x TO b.y, b.z TO `w`'), [...one, { schema: 'b', name: 'y' }, { schema: 'b', name: 'z' }, { schema: 'shop', name: 'w' }]);
  assert.deepEqual(parse('ALTER TABLE x RENAME TO `주문 내역`'), [...one, { schema: 'shop', name: '주문 내역' }]);
  assert.deepEqual(parse('CREATE TEMPORARY TABLE x(a int)'), []);
  assert.deepEqual(parse('DROP TEMPORARY TABLE x'), []);
  assert.deepEqual(parse("select 'create table x'"), []);
  assert.deepEqual(parse('create index k on x(id)'), [{ schema: 'shop' }]);
  assert.deepEqual(parse('drop table x; create table y(a int)'), [{ schema: 'shop' }]);
});

async function setup(t) {
  const { sources, servers, ids: { a, b } } = fakeSources({ maxConnected: 2, servers: { a: { schemas: { shop: ['old'], app: ['x'] } }, b: {} } });
  t.after(() => sources.dispose());
  await sources.setShown(a, ['shop', 'app']);
  const source = await sources.connect(a);
  await sources.connect(b);
  const failed = [];
  const capture = createMysqlConsoleChanges({ sources, delay: 5, failed: item => failed.push(item.id),
    refresh: (item, expectedEpoch, schema, names) => sources.refresh(item.id, { schemas: [schema], names, expectedEpoch, force: true, quiet: true }) });
  const change = sql => capture(source, source.tableLayoutConnection, 'shop', sql)();
  return { servers, sources, a, b, source, capture, failed, change };
}

test('several MySQL consoles refresh their own source once per schema, without changing the front source', async t => {
  const { servers, sources, a, b, failed, change } = await setup(t);
  servers.a.schemas.shop = ['a', 'new'];
  await Promise.all([change('rename table old to new'), change('create table a(id int)'), change('alter table a add x int'),
    change('alter table app.x add id int'), change('drop table hidden.unknown')]);
  assert.deepEqual(servers.a.refreshed, [['old', 'new', 'a']]);
  assert.deepEqual(servers.a.reads, ['shop', 'app']);
  assert.deepEqual(sources.peek(a).tables.map(item => item.name).sort(), ['a', 'new']);
  assert.deepEqual([sources.front().id, servers.b.refreshed, servers.b.reads, failed], [b, [], ['shop'], []]);
  await Promise.all(Array.from({ length: 13 }, (_, i) => change(`drop table t${i}`)));
  assert.deepEqual(servers.a.reads, ['shop', 'app', 'shop']);
});

test('MySQL background refresh ignores another route and stops at disconnect, even when queued', async t => {
  const { servers, sources, source, a, failed, change, capture } = await setup(t);
  assert.equal(capture(source, 'different', 'shop', 'drop table old'), undefined);
  const epoch = source.epoch, late = change('drop table old');
  await sources.disconnect(a);
  await late;
  assert.deepEqual([servers.a.logins, servers.a.refreshed, failed], [1, [], []]);
  await assert.rejects(sources.refresh(a, { expectedEpoch: epoch, names: ['old'] }), { code: 'ROCKETBRAIN_CANCELLED' });
  assert.equal(servers.a.logins, 1);
  await sources.connect(a);
  const resume = servers.a.shut('shop');
  const reading = sources.refresh(a, { schemas: ['shop'] }).catch(() => {});
  await settle();
  const queued = change('drop table old');
  await new Promise(resolve => setTimeout(resolve, 25));
  assert.equal(source.jobs.length, 2);
  await sources.disconnect(a);
  resume();
  await Promise.all([queued, reading]);
  assert.deepEqual([servers.a.logins, servers.a.refreshed, failed], [2, [], []]);
});

test('other schemas only use a partial read after a full read on this connection', async t => {
  const { sources, servers, a, change, source } = await setup(t);
  const metadata = source.metadata;
  await sources.refresh(a, { schemas: ['app'], quiet: true });
  servers.a.schemas.app = ['y', 'new'];
  await change('rename table app.x to app.y');
  assert.deepEqual(servers.a.refreshed, [['x', 'y']]);
  assert.deepEqual(sources.peek(a, 'app').tables.map(item => item.name), ['y']);
  assert.strictEqual(source.metadata, metadata);
  assert.equal(source.fingerprints.size, 0);
  await sources.disconnect(a); await sources.connect(a);
  await change('alter table app.y add column remark text');
  assert.deepEqual(servers.a.reads, ['shop', 'app', 'shop', 'app']);
  assert.deepEqual(sources.peek(a, 'app').tables.map(item => item.name), ['y', 'new']);
  assert.deepEqual(servers.a.refreshed, [['x', 'y']]);
});

test('case folding uses the displayed schema and reads it whole', async t => {
  const { source, change, servers } = await setup(t);
  source.metadata.tableNameCaseSensitive = false;
  await Promise.all([change('alter table APP.X add id int'), change('drop table App.X')]);
  assert.deepEqual(servers.a.reads, ['shop', 'app']);
  assert.deepEqual(servers.a.refreshed, []);
});
