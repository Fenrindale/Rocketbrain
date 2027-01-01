'use strict';

// The Services window of the Database mode beside the real workbench, with a console on a PostgreSQL server of its own: what the rows say, and what
// the server has after each thing that is done there.

const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { consoleOn } = require('./helpers/result-console');
const { createJdbcSource } = require('../src/db/live/jdbc-source');
const { LiveConsoleService } = require('../src/db/live/console-service');
const { createLiveConsoles } = require('../src/db/live/live-consoles');
const { registerDatabaseServices } = require('../src/db/services-vscode');

const { ROCKETBRAIN_JDBC_JAVA_HOME: javaHome, ROCKETBRAIN_POSTGRES_TEST_BIN: bin, ROCKETBRAIN_POSTGRES_TEST_JAR: jar } = process.env, skip = (!bin || !jar || !javaHome) && 'needs PostgreSQL and its driver';
const nothing = { dispose() {} };

async function servicesOn(t) {
  const { startPostgreSqlFixture } = require('./helpers/postgresql-fixture'), fixture = await startPostgreSqlFixture(bin); t.after(() => fixture.close());
  await fixture.ownerQuery('create table pilot.shelf (id integer primary key); grant select, insert on pilot.shelf to rb_fixture;');
  const { route, auth } = fixture, sources = [], credential = { url: `jdbc:postgresql://${route.host}:${route.port}/${route.database}?currentSchema=pilot`, user: auth.user, password: auth.password };
  const service = options => { const source = createJdbcSource({ engine: 'postgresql', dialect: 'postgresql', profile: { jar, sha256: createHash('sha256').update(fs.readFileSync(jar)).digest('hex'), driverClass: 'org.postgresql.Driver', libraries: [] }, credential, getJavaHome: () => javaHome }); sources.push(source); return new LiveConsoleService(source, options); };
  t.after(async () => { for (const source of sources) await source.close(); });
  const used = await consoleOn(t, { dialect: 'postgresql', service }), { shell, api, sessionId } = used, { vscode } = shell, id = api.profileSessionList()[0].profileId, sent = [], document = vscode.workspace.textDocuments[0], uri = document.uri.toString();
  Object.assign(vscode, { TreeItem: class { constructor(label) { this.label = label; } }, ThemeIcon: class {}, ThemeColor: class {}, TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 } });
  vscode.window.createTreeView = () => ({ visible: true, onDidChangeVisibility: () => nothing, dispose() {} });
  for (const name of ['onDidOpenTextDocument', 'onDidChangeConfiguration']) vscode.workspace[name] ??= () => nothing;
  const groups = vscode.window.tabGroups, tabs = () => vscode.workspace.textDocuments.filter(item => !item.isClosed).map(item => ({ input: { uri: item.uri }, isDirty: false }));
  vscode.window.tabGroups = { onDidChangeTabs: groups.onDidChangeTabs, get all() { return [{ tabs: tabs() }]; }, async close(list) { for (const { input } of list) shell.close(vscode.workspace.textDocuments.find(item => item.uri.toString() === input.uri.toString())); } };
  const execute = vscode.commands.executeCommand;
  vscode.commands.executeCommand = async (command, ...args) => { if (command.startsWith('rocketbrain.desktop.dbServices.')) sent.push([command.split('.').at(-1), args[0]]); return execute.call(vscode.commands, command, ...args); };
  const jdbc = { dialogAdapter: { list: () => [{ id, engine: 'postgresql', revision: 1, profile: { name: 'one', schema: 'pilot' } }] }, active: () => undefined, close() {} };
  const live = createLiveConsoles({ execute: async () => undefined, database: api, sources: {}, sqliteTree: { forget() {} }, isTrusted: () => true, sqliteAdapter: { list: () => [] }, jdbc });
  // Switch Session connects the console again, as the extension does with the password of its data source.
  const connect = async file => api.openLiveConsole({ profile: { id, name: 'one' }, label: 'one', endpoint: 'here', routeKey: `one:${id}`, dialect: 'postgresql', createService: service }, { fileUri: file.toString(), shown: true });
  api.attachConsoleConnector({ available: value => value === id, dialect: () => 'postgresql', catalogKey: () => undefined, catalog: async () => ({}), connect });
  const services = registerDatabaseServices({ subscriptions: [] }, vscode, { database: api, getMode: () => 'datagrip', desktop: true, dbConnections: { list: () => [], onDidChange: () => nothing, onDidChangeSources: () => nothing, liveConsoles: live } });
  t.after(() => services.dispose());
  const last = name => sent.findLast(([kind]) => kind === name)?.[1], until = async (look, what) => { for (const end = Date.now() + 15_000; Date.now() < end;) { await services.window.send(); const found = look(); if (found) return found; await new Promise(resolve => setTimeout(resolve, 30)); } assert.fail(`${what}: ${JSON.stringify(last('update'))}`); };
  return { ...used, connect: () => connect(document.uri), id, uri, document, sessionId, services, last, until, fixture, act: request => vscode.commands.executeCommand('rocketbrain.dbServices.window', request),
    rows: () => last('update')?.sources.flatMap(source => source.sessions) ?? [], count: async () => (await fixture.query('select count(*) from pilot.shelf')).trim(),
    backends: async () => (await fixture.ownerQuery("select pid from pg_stat_activity where usename = 'rb_fixture' order by pid")).trim().split(/\r?\n/u).filter(Boolean),
    /** Runs a statement that may fail, and takes the message the editor would show. */
    async start(sql) { document.text = sql; document.version++; try { return await shell.run('rocketbrain.runQuery'); } catch (error) { return error; } finally { shell.errors.length = 0; } } };
}

test('Services of a PostgreSQL console: statements, transactions, isolation, cancel, sessions and closing', { skip, timeout: 280_000 }, async t => {
  const h = await servicesOn(t), { act, rows, until, last, start, count, backends, shell, document, uri } = h, own = () => rows()[0];
  await until(own, 'the console'); assert.deepEqual([last('update').sources[0].name, own().connected, own().manual, own().time, own().clients.map(client => client.uri)], ['one', true, false, undefined, [uri]]);
  let { id: sessionId } = own(); assert.equal(sessionId, h.sessionId);
  const info = Object.fromEntries(last('update').sources[0].info.map(line => [line.name, line.value]));
  assert.match(info.DBMS, /^PostgreSQL \(ver\. \d+/u); assert.match(info.Driver, /^PostgreSQL JDBC Driver \(ver\. 42\./u); assert.deepEqual([info.Dialect, info['Case sensitivity'], info.Schema], ['PostgreSQL', 'plain=lower, delimited=exact', 'pilot']);

  // A statement and one that fails.
  await act({ do: 'watch', sessionId }); await h.run('select 7 as seven'); await until(() => own().time, 'the time of a statement'); assert.match(own().time, /^\d+ m?s/u);
  await start('select * from nowhere'); const failed = await until(() => last('lines')?.entries.find(entry => entry.status === 'error'), 'the line of the error'); assert.match(failed.message, /nowhere/u);
  assert.deepEqual([own().connected, last('lines').entries.map(entry => entry.sql).filter(Boolean)], [true, ['select 7 as seven', 'select * from nowhere']]);

  // Manual: what is written is there for others after Commit only, and Roll back takes it away.
  await act({ do: 'mode', sessionId, auto: false }); await until(() => own().manual, 'Tx: Manual'); assert.equal(own().off.commit, 'There is no open transaction.');
  await h.run('insert into shelf values (1)'); await until(() => own().inTransaction, 'the open transaction'); assert.equal(await count(), '0'); assert.match(own().off.mode, /Commit or roll back/u);
  await assert.rejects(act({ do: 'mode', sessionId, auto: true }), /Commit or roll back/u);
  await act({ do: 'end', sessionId, how: 'commit' }); await until(() => !own().inTransaction, 'the committed transaction'); assert.deepEqual([await count(), own().time], ['1', undefined]);
  assert.match(last('lines').entries.at(-1).message, /transaction committed/u);
  await h.run('insert into shelf values (2)'); await until(() => own().inTransaction, 'the second transaction'); await act({ do: 'end', sessionId, how: 'rollback' }); await until(() => !own().inTransaction, 'the rolled back transaction'); assert.equal(await count(), '1');

  // The isolation that is chosen is the one the server uses.
  const known = await act({ do: 'isolation', sessionId }); assert.ok(known.levels.some(({ level }) => level === 'SERIALIZABLE'));
  await act({ do: 'setIsolation', sessionId, level: 'SERIALIZABLE', observed: known.observed });
  assert.deepEqual((await h.run('show transaction_isolation')).result.rows, [['serializable']]);
  // Reading opened a transaction as well, and with one the list of Tx Mode is off.
  await until(() => own().inTransaction, 'the transaction of a query'); await assert.rejects(act({ do: 'isolation', sessionId }), /Commit or roll back/u); await act({ do: 'end', sessionId, how: 'rollback' });
  assert.equal((await act({ do: 'isolation', sessionId })).current, 'SERIALIZABLE');
  await act({ do: 'mode', sessionId, auto: true }); await until(() => !own().manual, 'Tx: Auto');

  // While a statement runs the row counts, and Cancel ends it on the server.
  const sleeping = start('select pg_sleep(60)'), began = Date.now(); await until(() => own().since, 'the running statement'); assert.match(own().off.close, /runs/u); await assert.rejects(act({ do: 'close', sessionId }), /runs/u);
  await act({ do: 'cancel', sessionId }); await sleeping; await until(() => !own().busy, 'the cancelled statement'); assert.ok(Date.now() - began < 30_000); assert.equal((await h.fixture.ownerQuery("select count(*) from pg_stat_activity where query like '%pg_sleep(60)' and state = 'active'")).trim(), '0');
  assert.deepEqual((await h.run('select 8')).result.rows, [['8']], 'the session goes on');

  // New Session: another connection, and the one that nobody uses any more ends.
  const [before] = await backends(); await act({ do: 'move', sessionId, clientId: uri }); await until(() => own() && own().id !== sessionId && own().connected, 'the new session'); sessionId = own().id;
  const after = await until(() => rows().length === 1 && own(), 'one session').then(backends); assert.ok(after.length === 1 && after[0] !== before, `${before} and then ${after}`); assert.equal(own().time, undefined);

  // The editor closes and the transaction lives on: the console is still in its session, and its editor opens again in it.
  await act({ do: 'mode', sessionId, auto: false }); await h.run('insert into shelf values (4)'); await until(() => own().inTransaction, 'a transaction'); shell.close(document); document.isClosed = true;
  await until(() => own()?.clients[0]?.isOpen === false, 'the console without an editor'); assert.deepEqual([own().id, own().inTransaction, own().clients.map(client => client.uri), (await backends()).length], [sessionId, true, [uri], 1]);
  await act({ do: 'end', sessionId, how: 'commit' }); await until(() => !own().inTransaction, 'the commit without an editor'); assert.equal(await count(), '2');
  shell.vscode.workspace.openTextDocument = async () => { if (document.isClosed) { document.isClosed = false; shell.vscode.workspace.textDocuments.push(document); } return document; };
  await act({ do: 'open', sessionId, clientId: uri }); await until(() => own()?.clients[0]?.isOpen === true, 'the editor again'); assert.deepEqual([own().id, (await h.run('select count(*) from shelf')).result.rows], [sessionId, [['2']]]);
  if ((await until(own, 'the session')).inTransaction) await act({ do: 'end', sessionId, how: 'rollback' });
  await act({ do: 'mode', sessionId, auto: true }); await until(() => !own().manual, 'Tx: Auto again');

  // Close Session with open work asks once. No keeps all of it, Yes takes the work, the connection and the editor.
  await act({ do: 'mode', sessionId, auto: false }); await h.run('insert into shelf values (3)'); await until(() => own().inTransaction, 'the last transaction');
  shell.warnings.length = 0; shell.vscode.window.approve = false; assert.equal((await act({ do: 'close', sessionId })).state, 'retained'); assert.deepEqual([shell.warnings.length, document.isClosed, own().inTransaction], [1, false, true]);
  shell.vscode.window.approve = undefined; assert.equal((await act({ do: 'close', sessionId })).state, 'closed'); await until(() => !rows().length, 'the closed session');
  assert.deepEqual([document.isClosed, await count(), await backends()], [true, '2', []]); assert.deepEqual(last('update').sources, []);
});

test('Deactivate leaves the row of an open console, without its connection, and Delete… asks only in the window', { skip, timeout: 280_000 }, async t => {
  const h = await servicesOn(t), { act, rows, until, last, backends, shell, count } = h;
  await until(() => rows()[0], 'the console'); await h.run('select 1'); await until(() => rows()[0].time, 'the time');
  await act({ do: 'deactivate', sourceId: h.id }); await until(() => rows()[0] && !rows()[0].connected, 'the row without a connection'); assert.deepEqual([rows()[0].kind, rows()[0].time, await backends()], ['waiting', undefined, []]);
  await act({ do: 'watch', sessionId: rows()[0].id }); await until(() => last('lines')?.entries.some(entry => entry.sql === 'select 1'), 'the lines it had');
  // Connected again, as the desktop does it before a statement.
  await h.connect(); await until(() => rows()[0]?.connected, 'the console with a connection again'); const { id: sessionId } = rows()[0];
  await act({ do: 'mode', sessionId, auto: false }); await h.run('insert into shelf values (9)'); await until(() => rows()[0].inTransaction, 'the transaction');
  shell.warnings.length = 0; assert.equal((await act({ do: 'close', sessionId, isAgreed: true })).state, 'closed'); await until(() => !rows().length, 'the closed session'); assert.deepEqual([shell.warnings, await count(), await backends()], [[], '0', []]);
});
