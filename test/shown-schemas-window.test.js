'use strict';

// The shown schemas of two data sources in a real window, whose servers are stand-ins of the driver: the list of a source without a connection, and the
// line above a console in a schema nobody read.

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { createPlace } = require('./several-sources-host');
const { schemaServer } = require('./helpers/schema-server');

const PORTS = { A: 3401, B: 3402 }, SELECT = 'rocketbrain.db.explorer.selectSchema', READ = 'rocketbrain.sqlToolbarIntrospectedSchema';
async function start(t, more = {}) {
  const answers = {}, waits = {}, servers = Object.fromEntries(Object.keys(PORTS).map(name => [name, schemaServer({ app: [{ name: 'trees', columns: 2 }], [`stock_${name.toLowerCase()}`]: [{ name: 'boxes', columns: 2 }], ...more }, { answer: sql => answers[name]?.(sql), wait: (sql, values) => waits[name]?.(sql, values) })]));
  t.mock.method(require('mysql2'), 'createConnection', options => Object.values(servers)[Object.values(PORTS).indexOf(options.port)].createConnection(options));
  const window = await (await createPlace(t)).open();
  for (const [name, port] of Object.entries(PORTS)) await window.addSource({ password: 'word', profile: (id = randomUUID()) => ({ id, name, host: 'db.example.test', port, user: 'tester', database: 'app', tls: { mode: 'disabled' } }) });
  return { window, servers, answers, waits };
}
const INTROSPECT = 'rocketbrain.schemaCatalog.introspectSchema', isReadOf = (schema, sql, values) => /^SELECT TABLE_NAME, TABLE_TYPE/u.test(sql) && values.includes(schema);

test('the list of a source without a connection has the schemas that were read, and the next Refresh reads what was chosen', async t => {
  const { window, servers } = await start(t); await window.refresh('A'); await window.refresh('B'); const lists = [], logins = servers.A.connections.length;
  window.editor.answers.set('quickPick', items => { lists.push(items.map(item => [item.label, item.picked])); return items; });
  await window.run(SELECT, await window.row('A')); await window.settled();
  assert.deepEqual([lists, servers.A.connections.length, (await window.source('B')).active, window.editor.messages], [[[['app', true], ['stock_a', false]]], logins, true, []]);
  assert.deepEqual(await window.refresh('A'), []); const rows = await window.drawn('A', 3); assert.ok(rows.includes('stock_a / tables / boxes'), rows.join('\n'));
  assert.deepEqual([(await window.source('A')).count, servers.A.asked.filter(sql => /^SELECT TABLE_SCHEMA,TABLE_NAME/u.test(sql) && /BASE TABLE/u.test(sql))], ['2 of 2', []], 'the names are those that were read');
});

test('Introspect schema of a console shows its schema, and the line over the console goes', async t => {
  const { window, servers, answers } = await start(t); await window.refresh('A'); const document = await window.console('A', 'use stock_a;\n'), read = () => window.editor.contexts.get(READ);
  // The session of the console is in the schema it moved to.
  let at = 'app'; answers.A = sql => {
    at = /^use (\w+)/u.exec(sql)?.[1] ?? at;
    return /^SELECT @@SESSION\.sql_mode, VERSION\(\), DATABASE\(\), CONNECTION_ID/u.test(sql) ? [['STRICT_TRANS_TABLES', '11.4.8-MariaDB', at, servers.A.connections.at(-1).threadId]] : undefined;
  };
  await window.execute(document); assert.deepEqual([window.editor.contexts.get('rocketbrain.sqlToolbarSchema'), read()], ['stock_a', 'app']);
  const { profileId, database } = await window.run('rocketbrain.consoleToolbar.schemaState', document.uri); assert.equal(database, 'stock_a');
  await window.run('rocketbrain.schemaCatalog.introspectSchema', { profileId, schema: database }); await window.settled();
  assert.deepEqual([read(), window.schemaCatalog.selection(profileId).schemas, window.editor.messages], ['stock_a', ['app', 'stock_a'], []]);
  // Hidden again, it is one nobody reads.
  await window.schemaCatalog.select(['app'], profileId); await window.settled(); assert.equal(read(), 'app');
});

test('two consoles that ask for their schemas at the same time get both, also while the user chooses others in the list', async t => {
  const { window, waits, servers } = await start(t, { garden: [{ name: 'beds', columns: 1 }], archive: [{ name: 'old', columns: 1 }] }), { schemaCatalog, database } = window; await window.refresh('A'); const profileId = window.idOf('A');
  const shown = () => schemaCatalog.selection(profileId).schemas, reads = () => servers.A.asked.filter(sql => /^SELECT TABLE_NAME, TABLE_TYPE/u.test(sql)).length;
  const hold = schema => { const { promise, resolve } = Promise.withResolvers(), begun = Promise.withResolvers(); waits.A = (sql, values) => { if (isReadOf(schema, sql, values)) { begun.resolve(); return promise; } return undefined; }; return { begun: begun.promise, open: resolve }; };
  const { said } = await window.watch(async () => {
    const first = hold('stock_a'), one = window.run(INTROSPECT, { profileId, schema: 'stock_a' }); await first.begun;
    const two = window.run(INTROSPECT, { profileId, schema: 'garden' }); first.open(); await Promise.all([one, two]);
  });
  await window.settled(); assert.deepEqual([said, shown()], [[], ['app', 'stock_a', 'garden']]); assert.ok(database.sources.peek(profileId, 'garden')); assert.ok(reads() > 2);
  // The list without the schema that is being read: both wishes are kept.
  const third = hold('archive'), told = await window.watch(async () => { const last = window.run(INTROSPECT, { profileId, schema: 'archive' }); await third.begun; const chosen = schemaCatalog.select(['app', 'garden'], profileId); third.open(); await Promise.all([last, chosen]); });
  await window.settled(); assert.deepEqual([told.said, shown()], [[], ['app', 'garden', 'archive']]);
  // Another connection is another matter: what was read before says nothing of it.
  await schemaCatalog.select(['app'], profileId); await window.settled(); const late = hold('stock_a'), ended = await window.watch(async () => { const last = window.run(INTROSPECT, { profileId, schema: 'stock_a' }); await late.begun; await window.deactivate('A'); late.open(); await last; });
  assert.deepEqual([ended.said, shown()], [[], ['app']], 'who presses Deactivate knows it');
});

test('Refresh on a schema reads that one alone', async t => {
  const { window, servers } = await start(t); await window.refresh('A'); await window.schemaCatalog.select(['app', 'stock_a'], window.idOf('A')); await window.settled();
  const READS = /^SELECT TABLE_NAME, TABLE_TYPE/u, refresh = async (...labels) => { const before = servers.A.asked.length, { said } = await window.watch(async () => window.onRow('rocketbrain.db.explorer.refresh', await window.row('A', ...labels))); await window.settled(); return { said, reads: servers.A.asked.slice(before).filter(sql => READS.test(sql)).length }; };
  const boxes = async () => (await window.drawn('A', 3)).filter(path => /stock_a \/ tables \//u.test(path)).map(path => path.split(' / ').at(-1));
  servers.A.schemas.stock_a.push({ name: 'crates', columns: 1 }); servers.A.schemas.app.push({ name: 'leaves', columns: 1 });
  assert.deepEqual([await refresh('stock_a'), await boxes()], [{ said: [], reads: 1 }, ['boxes', 'crates']]);
  assert.ok(!(await window.drawn('A', 3)).includes('app / tables / leaves')); assert.deepEqual(await refresh('app'), { said: [], reads: 1 }); assert.ok((await window.drawn('A', 3)).includes('app / tables / leaves'));
});
