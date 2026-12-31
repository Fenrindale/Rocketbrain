'use strict';

// Server Objects of the MySQL and MariaDB data sources in Database Explorer (docs/desktop-05490-server-objects.md).

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { accountName, accountOf, createUser, readServerObjects, userDefinition } = require('../src/db/server-objects');
const { registerServerObjects } = require('../src/db/server-objects-vscode');
const { createRowDocumentation } = require('../src/db/row-documentation');
const { serverPlace, treePlace } = require('../src/db/tree-place');
const { addressOf } = require('../src/db/live-row');
const { keptExplorer } = require('./helpers/kept-explorer');
const { rowWindow } = require('./helpers/row-window');

const LISTS = { collations: ['cp1250_bin', 'cp850_bin', 'utf8mb4_bin'], account: 'rb_fixture@127.0.0.1' };
const explorer = (t, server = LISTS, more) => { const window = keptExplorer({ servers: { a: { ...LISTS, ...server }, b: {} }, ...more }); t.after(() => window.close()); return window; };
const denied = Object.assign(Error('denied'), { code: 'ER_TABLEACCESS_DENIED_ERROR' });

test('an account is named as a statement needs it', () => {
  assert.deepEqual(accountOf('rb_fixture@127.0.0.1'), { name: 'rb_fixture', host: '127.0.0.1' });
  assert.deepEqual(accountOf('me@work@%'), { name: 'me@work', host: '%' }); assert.deepEqual(accountOf('@localhost'), { name: '', host: 'localhost' });
  assert.equal(accountOf('none'), undefined); assert.equal(accountOf(null), undefined);
  assert.equal(createUser({ name: 'rb_fixture', host: '127.0.0.1' }), "create user rb_fixture@'127.0.0.1';\n");
  assert.equal(accountName({ name: 'web-app', host: '%' }), "`web-app`@'%'"); assert.equal(accountName({ name: 'a`b', host: '%' }), "`a``b`@'%'");
  assert.equal(accountName({ name: 'select', host: 'localhost' }), "`select`@'localhost'"); assert.equal(accountName({ name: '', host: 'localhost' }), "''@'localhost'");
  assert.equal(accountName({ name: 'x', host: "o'neil\\" }), "x@`o'neil\\`");
  const { text, at } = userDefinition({ name: 'dev', host: '%' }); assert.equal(text, "-- auto-generated definition\ncreate user dev@'%';\n"); assert.equal(text.slice(at, at + 3), 'dev');
});

test('who may not read the accounts gets his own, and a lost connection ends the questions', async () => {
  const asked = [], rows = { COLLATIONS: [['b'], ['a']], 'mysql.user': [['root', '%'], ['dev', '10.%']], 'CURRENT_USER()': [['dev@10.%']] }, answers = refused => async sql => {
    const key = Object.keys(rows).find(name => sql.includes(name)); asked.push(key); if (refused.includes(key)) throw denied; return rows[key]; };
  assert.deepEqual(await readServerObjects(answers([]), () => {}), { collations: ['b', 'a'], users: [{ name: 'root', host: '%' }, { name: 'dev', host: '10.%' }], isOwnOnly: false }); assert.deepEqual(asked.splice(0), ['COLLATIONS', 'mysql.user']);
  assert.deepEqual(await readServerObjects(answers(['mysql.user']), () => {}), { collations: ['b', 'a'], users: [{ name: 'dev', host: '10.%' }], isOwnOnly: true });
  assert.deepEqual(await readServerObjects(answers(Object.keys(rows)), () => {}), { collations: undefined, users: undefined, isOwnOnly: true }); asked.length = 0;
  await assert.rejects(readServerObjects(answers(['COLLATIONS']), error => { throw error; }), /denied/u); assert.deepEqual(asked, ['COLLATIONS']);
});

test('Server Objects stands after the schemas, with the collations in natural order and the user with his host', async t => {
  const w = explorer(t); await w.sources.connect(w.ids.a); await w.row('A', 'shop'); await w.settle();
  assert.deepEqual((await w.labels('A')).map(text => text.replace(/ refreshed.*/iu, '')), ['shop', 'Server Objects']);
  assert.deepEqual(await w.labels('A', 'Server Objects'), ['collations 3', 'users 1']);
  assert.deepEqual(await w.labels('A', 'Server Objects', 'collations'), ['cp850_bin', 'cp1250_bin', 'utf8mb4_bin']); assert.deepEqual(await w.labels('A', 'Server Objects', 'users'), ['rb_fixture @127.0.0.1']);
  const user = await w.row('A', 'Server Objects', 'users', 'rb_fixture'), users = await w.row('A', 'Server Objects', 'users');
  assert.match(users.tooltip, /may not read the other users/u); assert.equal(user.collapsibleState, 0); assert.equal(user.command, undefined);
  // What works on the objects of a schema has nothing for these rows.
  for (const way of [['Server Objects'], ['Server Objects', 'users'], ['Server Objects', 'users', 'rb_fixture'], ['Server Objects', 'collations', 'utf8mb4_bin']]) assert.equal(treePlace(await w.row('A', ...way)), undefined);
  assert.deepEqual([serverPlace(user), serverPlace(users), serverPlace(await w.row('A', 'Server Objects')), serverPlace(await w.row('A', 'shop'))], ['server-user', 'server-users', 'server-objects', undefined]);
  assert.equal(w.tree.getTreeItem(user).contextValue, 'rocketbrain.server.user#0.0.0');
});

test('a connected source is asked once, Refresh asks again, and what is new is drawn', async t => {
  const w = explorer(t), { a } = w.servers; await w.sources.connect(w.ids.a); assert.equal(a.lists, 0);
  await w.labels('A'); await w.settle(); await w.labels('A'); await w.labels('A', 'Server Objects', 'users'); await w.settle(); assert.equal(a.lists, 1);
  a.collations = [...a.collations, 'utf8mb4_new']; a.users = [['root', '%'], ['rb_fixture', '127.0.0.1'], ['rb_fixture', '%']];
  assert.deepEqual(await w.labels('A', 'Server Objects'), ['collations 3', 'users 1']); w.drawn.length = 0;
  await w.sources.refresh(w.ids.a); await w.settle(); assert.equal(a.lists, 2); assert.ok(w.drawn.includes('A'));
  assert.deepEqual(await w.labels('A', 'Server Objects'), ['collations 4', 'users 3']); assert.deepEqual(await w.labels('A', 'Server Objects', 'users'), ['rb_fixture @127.0.0.1', 'rb_fixture @%', 'root @%']);
  assert.equal((await w.row('A', 'Server Objects', 'users')).tooltip, undefined);
  const ids = (await w.tree.getChildren(await w.row('A', 'Server Objects', 'users'))).map(row => row.id); assert.equal(new Set(ids).size, 3);
});

test('without a connection the rows stay, nobody is connected for them, and the users are in no file', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-server-objects-')); t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const first = keptExplorer({ servers: { a: { ...LISTS, account: 'rb_secret_account@127.0.0.1' }, b: {} }, root }); await first.keep('a'); first.questions('a');
  assert.deepEqual(await first.labels('A', 'Server Objects'), ['collations 3', 'users 1']); assert.deepEqual(first.questions('a'), []); assert.equal(first.sources.isConnected(first.ids.a), false);
  const w = await first.restart(); t.after(() => w.close());
  await w.labels('A'); await w.settle(); assert.deepEqual(await w.labels('A', 'Server Objects'), ['collations 3']); assert.deepEqual(w.questions('a'), []);
  const texts = fs.readdirSync(root, { recursive: true, withFileTypes: true }).filter(entry => entry.isFile()).map(entry => { const bytes = fs.readFileSync(path.join(entry.parentPath, entry.name)); return entry.name.endsWith('.gz') ? zlib.gunzipSync(bytes).toString() : bytes.toString(); });
  assert.ok(texts.some(text => text.includes('utf8mb4_bin'))); assert.ok(texts.every(text => !text.includes('rb_secret_account')));
});

test('another server under the same source has none of the users of the one before', async t => {
  const w = explorer(t); await w.keep('a'); assert.deepEqual(await w.labels('A', 'Server Objects'), ['collations 3', 'users 1']);
  const row = await w.row('A', 'Server Objects', 'users'), top = await w.row('A', 'Server Objects'); w.rows[0].profile.user = 'other'; w.rows[0].revision = 'a-2'; w.changes.fire();
  assert.deepEqual(w.sources.peekServer(w.ids.a), { collations: [], users: [], isOwnOnly: false, isCurrent: false }); assert.deepEqual([row.children(), top.children()], [[], []]);
});

test('the server is not asked beside a read, after a disconnect, or for a folder nobody trusts', async t => {
  const w = explorer(t), { a } = w.servers; await w.sources.connect(w.ids.a); await w.labels('A'); await w.sources.detach(w.ids.a); await w.settle(); assert.ok(a.lists <= 1);
  const lists = a.lists; assert.equal(await w.sources.askServer(w.ids.a), false); assert.equal(a.lists, lists); assert.equal(w.sources.isConnected(w.ids.a), false);
  w.vscode.workspace.isTrusted = false; assert.deepEqual(w.sources.peekServer(w.ids.a).collations, []);
});

test('View Options hide the row, the collations, and the row above them', async t => {
  const w = explorer(t, { users: [['dev', '%']] }); await w.keep('a');
  w.options.serverObjects = false; assert.deepEqual((await w.labels('A')).slice(-2), ['collations 3', 'users 1']); assert.deepEqual(await w.labels('A', 'users'), ['dev @%']);
  w.options.hiddenKinds = ['collation']; assert.deepEqual((await w.labels('A')).slice(-1), ['users 1']); w.options.serverObjects = true; assert.deepEqual(await w.labels('A', 'Server Objects'), ['users 1']);
  assert.ok(!(await w.labels('B')).includes('Server Objects'));
});

test('a chosen user is found again by his address, also beside one of the same name', async t => {
  const w = explorer(t, { users: [['dev', '%'], ['dev', 'localhost']] }); await w.keep('a'); const users = await w.row('A', 'Server Objects', 'users'), rows = await w.tree.getChildren(users);
  for (const row of [await w.row('A', 'Server Objects'), users, ...rows, await w.row('A', 'Server Objects', 'collations', 'utf8mb4_bin')]) assert.equal((await w.tree.rowOf(addressOf(row)))?.id, row.id, row.label);
  assert.equal(await w.tree.rowOf({ ...addressOf(rows[0]), name: 'gone' }), undefined);
  w.options.serverObjects = false; assert.equal((await w.tree.rowOf(addressOf(rows[1]))).label, 'dev');
});

test('the commands of a user write his statement and open it in a tab, and none of them connects the source', async t => {
  const calls = [], consoles = []; let own;
  const w = rowWindow({ servers: { a: { ...LISTS, users: [['web-app', '%'], ['dev', 'localhost']], version: '8.4.0' }, b: { ...LISTS } }, register(vscode, window) {
    vscode.env = { clipboard: { text: '', async writeText(text) { this.text = text; } } };
    own = registerServerObjects(vscode, { database: window.database, objectSources: window.objects, openConsole: async (id, text) => { consoles.push([window.letterOf(id), text]); } });
  } }); t.after(() => { own.dispose(); return w.close(); });
  await w.keep('a', 'b'); w.questions('a'); w.vscode.commands.executeCommand = async (id, ...values) => { calls.push([id, values[0]?.label ?? values[0]]); };
  const users = await w.tree.getChildren(await w.row('A', 'Server Objects', 'users')), [dev, web] = users, copied = () => w.vscode.env.clipboard.text, run = (name, ...values) => w.run(`rocketbrain.db.server.${name}`, ...values);
  await run('goToDdl', dev); assert.equal(w.show(), "-- auto-generated definition\ncreate user dev@'localhost';\n"); const { uri } = w.vscode.window.activeTextEditor.document;
  assert.equal(uri.path, '/Database/A/Server Objects/users/dev'); assert.match(uri.query, /^rbDdlProfile=A$/u);
  await run('copyDdl', dev, users); assert.equal(copied(), "create user dev@'localhost';\n\ncreate user `web-app`@'%';\n");
  await run('copyReference', web); assert.equal(copied(), "`web-app`@'%'"); await run('copyReference', await w.row('A', 'Server Objects', 'collations', 'utf8mb4_bin')); assert.equal(copied(), 'utf8mb4_bin');
  await run('ddlToConsole', web); assert.deepEqual(consoles, [['a', "create user `web-app`@'%';\n"]]);
  for (const [name, id] of [['newConsole', 'db.explorer.newConsole'], ['newSchema', 'db.explorer.newSchema'], ['selectSchema', 'db.explorer.selectSchema'], ['runScript', 'sql.runScriptOnSource']]) {
    calls.length = 0; await run(name, await w.row('A', 'Server Objects', 'users')); assert.deepEqual(calls, [[`rocketbrain.${id}`, 'A']]);
  }
  assert.deepEqual(w.errors, []); assert.deepEqual(w.questions('a'), []);
  // The rows of one source at a time, and only what the command is for.
  const other = await w.row('B', 'Server Objects', 'users', 'rb_fixture');
  for (const [name, values, words] of [['copyDdl', [dev, [dev, other]], /one data source/u], ['copyDdl', [await w.row('A', 'Server Objects', 'collations', 'utf8mb4_bin')], /Select a user/u], ['goToDdl', [await w.row('A', 'shop')], /row of Server Objects/u], ['copyReference', [await w.row('A', 'Server Objects', 'users')], /user or a collation/u]]) {
    await run(name, ...values); assert.match(w.errors.pop(), words);
  }
  w.servers.a.users = [['web-app', '%']]; await w.sources.refresh(w.ids.a); await run('goToDdl', dev); assert.match(w.errors.pop(), /the user "dev" is not there any more/u);
});

test('Quick Documentation names the source, the user and his host, or the collation', async t => {
  const w = explorer(t); await w.keep('a'); const page = createRowDocumentation({ sources: w.sources });
  assert.deepEqual(await page(await w.row('A', 'Server Objects', 'users', 'rb_fixture')), { title: 'rb_fixture', rows: [['Data Source', 'A'], ['User', 'rb_fixture'], ['Host', '127.0.0.1']], contents: [] });
  assert.deepEqual((await page(await w.row('A', 'Server Objects', 'collations', 'utf8mb4_bin'))).rows, [['Data Source', 'A'], ['Collation', 'utf8mb4_bin']]);
  assert.equal(await page(await w.row('A', 'Server Objects', 'users')), undefined);
});
