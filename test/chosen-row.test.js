'use strict';

// The commands of the workbench that take the chosen row of Database Explorer: each goes to the data source and the schema of that row, and those that need no
// server connect nothing. A whole window (test/several-sources-host.js) with a stand-in driver; both servers have the same schemas and tables.

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { createPlace } = require('./several-sources-host');
const { schemaServer } = require('./helpers/schema-server');

const PORTS = { A: 3401, B: 3402 }, SCHEMAS = { app: [{ name: 'trees', columns: 2 }, { name: 'odd name', columns: 1 }], other: [{ name: 'trees', columns: 3 }], information_schema: [], mysql: [] };
/** A window with the sources A and B, whose schemas app and other were read and which are not connected any more. `logins`: the servers somebody connected to since. */
async function start(t) {
  const logins = [], servers = Object.fromEntries(Object.keys(PORTS).map(name => [name, schemaServer(SCHEMAS)]));
  t.mock.method(require('mysql2'), 'createConnection', options => { const name = Object.keys(PORTS).find(name => PORTS[name] === options.port); logins.push(name); return servers[name].createConnection(options); });
  const window = await (await createPlace(t)).open();
  for (const name of Object.keys(PORTS)) {
    await window.addSource({ password: 'word', profile: () => ({ id: randomUUID(), name, host: 'db.example.test', port: PORTS[name], user: 'tester', database: 'app', tls: { mode: 'disabled' } }) });
    await window.refresh(name); await window.schemaCatalog.select(['app', 'other'], window.idOf(name)); await window.settled(); await window.refresh(name); await window.deactivate(name);
  }
  window.select(); logins.length = 0; return { window, servers, logins, database: window.database };
}

test('Refresh groups tables and their columns by source and schema and reads a selected folder whole', { timeout: 60000 }, async t => {
  const { window, servers, logins } = await start(t);
  for (const name of ['A', 'B']) await window.refresh(name);
  const clear = () => { logins.length = 0; for (const server of Object.values(servers)) server.asked.length = 0; };
  const show = key => servers[key].asked.filter(sql => sql.startsWith('SHOW CREATE'));
  const refresh = async (...rows) => {
    window.select(...rows);
    const { said } = await window.watch(() => window.run('rocketbrain.db.explorer.refresh', rows[0], rows));
    await window.settled();
    assert.deepEqual(said, []);
  };
  const first = await window.row('A', 'app', 'tables', 'trees'), second = await window.row('B', 'app', 'tables', 'trees');
  const column = await window.row('A', 'app', 'tables', 'trees', 'columns', 'c0'), other = await window.row('A', 'other', 'tables', 'trees');
  clear();
  await refresh(first, column, second, other);
  assert.deepEqual(show('A'), [...Array(2).fill('SHOW CREATE TABLE `app`.`trees`'), ...Array(2).fill('SHOW CREATE TABLE `other`.`trees`')]);
  assert.deepEqual(show('B'), Array(2).fill('SHOW CREATE TABLE `app`.`trees`'));
  assert.deepEqual(logins, []);
  clear();
  await refresh(await window.row('A', 'other', 'tables', 'trees'), await window.row('A', 'other', 'tables'));
  assert.deepEqual(show('A'), []);
  assert.equal(servers.A.asked.filter(sql => sql.includes('information_schema.COLUMNS')).length, 1);
  assert.deepEqual(servers.B.asked, []);
  clear();
  window.select(await window.row('A', 'other', 'tables', 'trees'), await window.row('B', 'app', 'tables', 'trees'));
  await window.run('rocketbrain.refresh'); await window.settled();
  assert.deepEqual(show('A'), Array(2).fill('SHOW CREATE TABLE `other`.`trees`'));
  assert.deepEqual(show('B'), Array(2).fill('SHOW CREATE TABLE `app`.`trees`'));
});

test('Copy Reference takes the names of the row, in every schema and without a connection', { timeout: 60000 }, async t => {
  const { window, logins } = await start(t), copied = async (...way) => { window.vscode.env.clipboard.text = undefined; const row = await window.row('B', ...way); await window.onRow('rocketbrain.db.copyObjectReference', row); return window.vscode.env.clipboard.text; };
  assert.deepEqual([await copied('other'), await copied('other', 'tables', 'trees'), await copied('other', 'tables', 'trees', 'columns', 'c2'), await copied('app', 'tables', 'odd name')], ['`other`', '`other`.`trees`', '`other`.`trees`.`c2`', '`app`.`odd name`']);
  await window.refresh('A'); logins.length = 0; assert.equal(await copied('other', 'tables', 'trees'), '`other`.`trees`'); assert.deepEqual(logins, []);
  const row = await window.row('B', 'other', 'tables', 'trees', 'keys'), { said } = await window.watch(() => window.run('rocketbrain.db.copyObjectReference', row)); assert.match(said.join('\n'), /Choose a schema, a table, a view or a column/u);
  window.vscode.workspace.isTrusted = false; window.vscode.env.clipboard.text = 'before'; await window.watch(() => window.run('rocketbrain.db.copyObjectReference', row)); assert.equal(window.vscode.env.clipboard.text, 'before'); window.vscode.workspace.isTrusted = true;
});

test('Refresh reads the source of the chosen row and connects it, also while another one is in front', { timeout: 60000 }, async t => {
  const { window, logins, database } = await start(t), run = async () => { const { said } = await window.watch(() => window.run('rocketbrain.refresh')); await window.settled(); return said; };
  assert.deepEqual([await run(), logins], [[], []], 'without a row and without a connection there is nothing to read');
  window.select(await window.row('B', 'other', 'tables', 'trees')); assert.deepEqual(await run(), []); assert.deepEqual([new Set(logins), database.activeConnectionProfile().name], [new Set(['B']), 'B']);
  logins.length = 0; window.select(await window.row('A')); assert.deepEqual(await run(), []); assert.deepEqual([new Set(logins), database.activeConnectionProfile().name], [new Set(['A']), 'A']);
  logins.length = 0; window.select(); assert.deepEqual(await run(), []); assert.deepEqual([logins.includes('B'), database.activeConnectionProfile().name], [false, 'A'], 'without a row it is the source in front');
});

test('Reveal chooses the row in the schema it was asked for, with its column', { timeout: 60000 }, async t => {
  const { window, database, logins } = await start(t), wayOf = row => { const way = []; for (let at = row; at?.kind && at.kind !== 'group'; at = at.parent) way.unshift(at.label); return way.join(' / '); }; await window.refresh('A'); logins.length = 0;
  const reveal = async (object, column) => { window.select(); await database.revealDatabaseObject(object, column, undefined, () => {}); return wayOf(window.view.activeItem); };
  assert.equal(await reveal({ schema: 'app', name: 'trees' }), 'A / app / tables / trees'); assert.equal(await reveal({ schema: 'other', name: 'trees', kind: 'table' }), 'A / other / tables / trees');
  assert.equal(await reveal({ schema: 'other', name: 'trees' }, 'c2'), 'A / other / tables / trees / columns / c2');
  await assert.rejects(reveal({ schema: 'app', name: 'trees' }, 'c2'), /absent from the current database tree/u, 'the other schema has that column'); await assert.rejects(reveal({ schema: 'app', name: 'gone' }), /absent/u); assert.deepEqual(logins, []);
});

test('Generate knows the schema of the chosen row, and takes no row of a source that is not in front', { timeout: 60000 }, async t => {
  const { window, database } = await start(t), target = async (...way) => { window.select(await window.row(...way)); const found = database.captureDatabaseTreeTarget(); found?.assertCurrent(); return found && [found.schema, found.table]; };
  assert.equal(await target('A', 'app', 'tables', 'trees'), undefined); await window.refresh('A');
  assert.deepEqual([await target('A', 'app', 'tables', 'trees'), await target('A', 'other', 'tables', 'trees'), await target('A', 'other'), await target('B', 'app', 'tables', 'trees')], [['app', 'trees'], ['other', 'trees'], ['other', undefined], undefined]);
  window.select(await window.row('A', 'app', 'tables', 'trees')); const kept = database.captureDatabaseTreeTarget(); window.select(await window.row('A', 'other', 'tables', 'trees')); assert.throws(() => kept.assertCurrent(), /changed/u);
});

test('a command that knows only the name of a table takes no row of another schema', { timeout: 60000 }, async t => {
  const { window, servers } = await start(t); await window.refresh('A'); const { length } = servers.A.asked;
  for (const command of ['rocketbrain.openTableSnapshot', 'rocketbrain.db.refreshObjectMetadata']) { const row = await window.row('A', 'other', 'tables', 'trees'), { said } = await window.watch(() => window.onRow(command, row)); assert.match(said.join('\n'), /default schema of the data source only\. That is "app" of A/u, command); }
  await window.settled(); assert.deepEqual(servers.A.asked.slice(length).filter(sql => /trees/u.test(sql)), []);
});
