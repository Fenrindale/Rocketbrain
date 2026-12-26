'use strict';

// The number behind a connected data source, "1 of 4": how many of the schemas of its server are shown. It is asked for while the tree is
// drawn, so nothing may wait for it, and it stays when the server does not answer a Refresh, as the rows of the shown schemas do. The window is the one of the test with real
// servers (test/several-sources-host.js); here the driver is a stand-in, and no database is started.

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const { createPlace } = require('./several-sources-host');
const { schemaServer } = require('./helpers/schema-server');

const PORTS = { A: 3401, B: 3402 }, COUNTED = /information_schema\.SCHEMATA/u;
/** Two servers behind the driver, a window with a data source for each, and `answers`: what a server says to a statement before anything else. */
async function start(t) {
  const answers = {}, servers = Object.fromEntries(Object.keys(PORTS).map(name => [name, schemaServer({ app: [{ name: 'trees', columns: 2 }], information_schema: [], mysql: [], stock: [] },
    { answer: (sql, values) => answers[name]?.(sql, values) })]));
  t.mock.method(require('mysql2'), 'createConnection', options => Object.values(servers)[Object.values(PORTS).indexOf(options.port)].createConnection(options));
  const window = await (await createPlace(t)).open();
  for (const [name, port] of Object.entries(PORTS)) await window.addSource({ password: 'word', profile: (id = randomUUID()) => ({ id, name, host: 'db.example.test', port, user: 'tester', database: 'app', tls: { mode: 'disabled' } }) });
  const counted = name => servers[name].asked.filter(sql => COUNTED.test(sql)).length;
  return { window, answers, servers, counted };
}

test('a console and another data source connect while the schemas are still counted', async t => {
  const { window, answers, counted } = await start(t); answers.A = sql => COUNTED.test(sql) ? 'nothing' : undefined;
  const connect = async name => { const row = await window.row(name); return (await window.watch(() => window.run('rocketbrain.db.explorer.refresh', row))).said; };
  assert.deepEqual(await connect('A'), []); assert.deepEqual(await window.source('A'), { count: '1 of ?', active: true, icon: 'database' });
  while (!counted('A')) await delay(5);
  // The server was asked and says nothing yet.
  const document = await window.console('A', 'select 1;\n'); assert.deepEqual([await window.execute(document), window.editor.messages], [{ rows: [[1]] }, []]);
  assert.deepEqual(await connect('B'), []); await window.settled();
  assert.deepEqual([await window.source('A'), await window.source('B')], [{ count: undefined, active: false, icon: 'database' }, { count: '1 of 4', active: true, icon: 'database' }]);
});

test('a Refresh the server does not answer leaves the number of schemas, and asks for it no more', async t => {
  const { window, answers, counted } = await start(t); await window.refresh('A'); const { count } = await window.source('A'); assert.equal(count, '1 of 4');
  const asked = counted('A'); answers.A = () => Object.assign(Error('gone'), { code: 'ER_MARKER' });
  const [said, ...more] = await window.refresh('A'); assert.match(said, /^error: /u); assert.deepEqual(more, []);
  assert.deepEqual([(await window.source('A')).count, counted('A')], ['1 of 4', asked]);
  assert.deepEqual(await window.drawn('A', 3), ['app', 'app / tables (1)', 'app / tables / trees (last known)']);
  // Read again, it is counted again: there may be another schema now.
  // Once for the list that is kept, and once for the number behind the row.
  answers.A = undefined; assert.deepEqual(await window.refresh('A'), []); assert.equal(counted('A'), asked + 2); assert.equal((await window.source('A')).count, '1 of 4');
});

test('the routines and the other shown schemas stay as the last known ones when they cannot be read again', async t => {
  const { window, answers, servers } = await start(t); servers.A.schemas.stock.push({ name: 'boxes', columns: 2 });
  const usual = (sql, [schema] = []) => /^SELECT ROUTINE_NAME, ROUTINE_TYPE/u.test(sql) ? schema === 'app' ? [['make_tree', 'PROCEDURE']] : [] : /ROUTINE/u.test(sql) ? /'PROCEDURE'/u.test(sql) && schema === 'app' ? [['app', 'make_tree']] : [] : /^SELECT TABLE_SCHEMA,TABLE_NAME/u.test(sql) ? /BASE TABLE/u.test(sql) ? servers.A.schemas[schema].map(({ name }) => [schema, name]) : [] : undefined;
  answers.A = usual; await window.refresh('A'); await window.schemaCatalog.select(['app', 'stock']); await window.settled();
  const before = await window.drawn('A', 3); for (const row of ['app / routines / make_tree', 'stock / tables / boxes']) assert.ok(before.includes(row), row);
  answers.A = () => Object.assign(Error('gone'), { code: 'ER_MARKER' }); const [said] = await window.refresh('A'); assert.match(said, /^error: /u);
  assert.deepEqual(await window.drawn('A', 3), before.map(row => /trees|make_tree|boxes/u.test(row) ? row + ' (last known)' : row));
  // The server answers again, and there are other rows now.
  answers.A = usual; servers.A.schemas.stock[0].name = 'crates'; assert.deepEqual(await window.refresh('A'), []);
  assert.deepEqual(await window.drawn('A', 3), before.map(row => row.replace('boxes', 'crates')));
});

test('the schemas are counted also when the tree was drawn before the connection of the other source had closed', async t => {
  const { window } = await start(t); assert.deepEqual(await window.refresh('A'), []);
  const { MysqlService } = require('../src/db/mysql'), { dispose } = MysqlService.prototype;
  t.mock.method(MysqlService.prototype, 'dispose', async function () { await delay(40); return dispose.call(this); });
  // A visible tree is drawn as soon as it is told that something changed.
  let drawn = -1; const drawing = setInterval(() => { if (drawn === window.view.changes) return; drawn = window.view.changes; window.view.children().then(rows => Promise.all(rows.map(row => window.view.item(row)))).catch(() => {}); }, 1);
  try { assert.deepEqual(await window.refresh('B'), []); } finally { clearInterval(drawing); }
  assert.equal((await window.source('B')).count, '1 of 4');
});
