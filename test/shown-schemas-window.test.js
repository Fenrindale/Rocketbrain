'use strict';

// The shown schemas of two data sources in a real window, whose servers are stand-ins of the driver: the list of a source without a connection, and the
// line above a console in a schema nobody read.

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
// The window of SQL Generator is drawn by the workbench. The test asks for its text in its place.
const generated = []; require('../src/db/sql-generator-window-vscode').registerSqlGeneratorWindow = () => ({ async show(target) { generated.push(target); } });
const { createPlace } = require('./several-sources-host');
const { schemaServer } = require('./helpers/schema-server');
const { runScripts } = require('../src/db/script-run');
const { createTreeObjects } = require('../src/db/tree-objects-vscode');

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

test('the list of a source nobody read connects it once, with the schema of its settings, and only then changes what it shows', async t => {
  const { window, servers } = await start(t), lists = [], id = window.idOf('A'), before = window.dbConnections.list().find(row => row.id === id);
  window.editor.answers.set('quickPick', items => { lists.push(items.map(item => [item.label, item.picked])); return items; });
  const choose = async () => { const logins = servers.A.connections.length; await window.run(SELECT, await window.row('A')); await window.settled(); return servers.A.connections.length - logins; };
  assert.ok(await choose() > 0);
  assert.deepEqual([lists, window.schemaCatalog.selection(id).schemas, window.editor.messages], [[[['app', true], ['stock_a', false]]], ['app', 'stock_a'], []]);
  assert.equal(window.database.sources.identity(id).database, 'app', 'the connection did not move to another schema');
  assert.deepEqual(window.dbConnections.list().find(row => row.id === id).profile, before.profile);
  assert.ok((await window.drawn('A', 3)).includes('stock_a / tables / boxes'));
  assert.equal(await choose(), 0, 'the list of a connected source needs no other connection');
});

test('a source without a schema in its settings gets its schemas by the list, and its rows and tables work', async t => {
  const server = schemaServer({ app: [{ name: 'trees', columns: 2 }], stock: [{ name: 'boxes', columns: 2 }] }, { database: null }); t.mock.method(require('mysql2'), 'createConnection', options => server.createConnection(options));
  const window = await (await createPlace(t)).open(), lists = [], schemas = async () => (await window.drawn('A', 3)).filter(path => !/\(/u.test(path)); window.editor.answers.set('quickPick', items => { lists.push(items.map(item => [item.label, item.picked])); return items.filter(({ label }) => label === 'stock'); });
  await window.addSource({ password: 'word', profile: () => ({ id: randomUUID(), name: 'A', host: 'db.example.test', port: PORTS.A, user: 'tester', database: '', tls: { mode: 'disabled' } }) });
  assert.deepEqual([await window.refresh('A'), (await window.source('A')).count, await schemas()], [[], '0 of 2', []]);
  await window.run(SELECT, await window.row('A')); await window.settled();
  assert.deepEqual([lists, window.editor.messages, (await window.source('A')).count, await schemas()], [[[['app', false], ['stock', false]]], [], '1 of 2', ['stock', 'stock / tables / boxes']]);
  // No name is without its schema, as none would be meant.
  server.asked.length = 0; await window.table(async () => window.onRow('rocketbrain.db.tree.editData', await window.row('A', 'stock', 'tables', 'boxes'))); assert.match(server.asked.find(sql => /^SELECT t\.\*/u.test(sql)), /FROM stock\.boxes t/u);
  await window.onRow('rocketbrain.db.tree.sqlGenerator', await window.row('A', 'stock', 'tables', 'boxes')); assert.equal(await generated.at(-1).generate({ mode: 'drop' }), 'drop table stock.boxes;\n\n');
  assert.deepEqual([await window.refresh('A'), await window.deactivate('A'), await schemas(), window.trouble], [[], [], ['stock', 'stock / tables / boxes'], []]);
});

test('a schema whose name the app cannot work with is not in the list, and the others can be chosen all the same', async t => {
  const { window } = await start(t, { 'with.dot': [] }), lists = []; window.editor.answers.set('quickPick', items => { lists.push(items.map(({ label }) => label)); return items; });
  for (const prepare of [async () => {}, () => window.refresh('A'), () => window.deactivate('A')]) {
    await prepare(); await window.run(SELECT, await window.row('A')); await window.settled(); assert.deepEqual([window.editor.messages.splice(0), window.schemaCatalog.selection(window.idOf('A')).schemas], [[], ['app', 'stock_a']]);
  }
  assert.deepEqual([lists, (await window.source('A')).count], [Array(3).fill(['app', 'stock_a']), '2 of 3'], 'the server has three');
});

test('who closes the question for the password gets no list and no message, and the source shows what it did', async t => {
  const { window, servers } = await start(t), profile = { id: randomUUID(), name: 'C', host: 'db.example.test', port: PORTS.A, user: 'tester', database: 'app', tls: { mode: 'disabled' } };
  await window.dbConnections.save({ profile, rememberPassword: false }); window.ids.set('C', profile.id); const logins = servers.A.connections.length, asked = window.editor.asked.length;
  await window.run(SELECT, await window.row('C')); await window.settled();
  assert.deepEqual([window.editor.asked.slice(asked).map(item => item.id).filter(one => /^(?:inputBox|quickPick)$/u.test(one)), servers.A.connections.length - logins, window.editor.messages, window.schemaCatalog.selection(profile.id).schemas], [['inputBox'], 0, [], ['app']]);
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

test('SQL Generator, Run SQL Script and Full-Text Search of a menu work in the schema of their row, also where the connection works in another one', async t => {
  const { window, servers } = await start(t, { stock_a: [{ name: 'trees', columns: 1 }] }), { editor, database, dbConnections, vscode } = window, runs = [];
  const { runScript } = createTreeObjects(vscode, { database, dbConnections, objectSources: { sourceReaders: () => ({}) }, renames: () => undefined, scripts: () => ({ runOn: target => runs.push(target) }) });
  await window.refresh('A'); await window.schemaCatalog.select(['app', 'stock_a'], window.idOf('A')); await window.settled();
  for (const schema of ['app', 'stock_a']) {
    const row = await window.row('A', schema, 'tables', 'trees'), asked = servers.A.asked.length;
    await window.onRow('rocketbrain.db.tree.sqlGenerator', row); assert.match(await generated.at(-1).generate({ mode: 'create' }), /trees/u);
    assert.deepEqual(servers.A.asked.slice(asked).filter(sql => sql.startsWith('SHOW CREATE')), [`SHOW CREATE TABLE \`${schema}\`.\`trees\``]);
    await window.onRow('rocketbrain.db.searchRows', row); const { args: [{ sources }] } = editor.asked.findLast(item => item.id === 'rocketbrain.desktop.fullTextSearchWindow');
    assert.deepEqual(sources.map(({ id, schemas }) => [id, schemas]), [[window.idOf('A'), [{ name: schema, tables: [{ name: 'trees', kind: 'table' }] }]]]);
    await runScript(await window.row('A', schema)); assert.deepEqual(runs.pop(), { id: window.idOf('A'), namespace: schema });
  }
  // A script has a session of its own, which goes to that schema before the first statement.
  const sent = [], service = { openSession: async id => { sent.push('open ' + id.slice(0, 7)); return {}; }, async query(sql, { sessionId }) { sent.push(`${sessionId.slice(0, 7)}: ${sql}`); return { rows: [['']], columns: [] }; }, async closeSession() { sent.push('close'); } };
  assert.equal(await runScripts(service, [{ name: 'x.sql', text: () => 'insert into trees values (1);' }], { dialect: 'mariadb', schema: 'stock_a', write() {} }), 0);
  assert.deepEqual(sent.filter(line => !line.includes('@@')), ['open script-', 'script-: use `stock_a`', 'script-: insert into trees values (1);', 'close']);
});

test('the line above a console in a schema nobody read goes by its inspection, at once when that is turned off or on', async t => {
  let isOn = true; const heard = []; t.mock.method(require('../src/inspections/inspections-vscode'), 'inspectionsOf', () => ({ isOn: id => { assert.equal(id, 'SqlCurrentSchemaInspection'); return isOn; }, onDidChange: tell => { heard.push(tell); return { dispose() {} }; } }));
  const { window, servers, answers } = await start(t); await window.refresh('A'); const document = await window.console('A', 'use stock_a;\n'), read = () => window.editor.contexts.get(READ), inSchema = () => window.editor.contexts.get('rocketbrain.sqlToolbarSchema');
  let at = 'app'; answers.A = sql => { at = /^use (\w+)/u.exec(sql)?.[1] ?? at; return /^SELECT @@SESSION\.sql_mode, VERSION\(\), DATABASE\(\), CONNECTION_ID/u.test(sql) ? [['STRICT_TRANS_TABLES', '11.4.8-MariaDB', at, servers.A.connections.at(-1).threadId]] : undefined; }; await window.execute(document);
  // The bar shows where the two differ (desktop/workbench/rocketbrainSqlConsoleToolbar.ts).
  assert.deepEqual([inSchema(), read(), heard.length], ['stock_a', 'app', 1]); isOn = false; heard[0](); assert.deepEqual([inSchema(), read()], ['stock_a', 'stock_a']); isOn = true; heard[0](); assert.equal(read(), 'app');
});
