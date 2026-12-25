'use strict';

// Submit, Commit and Roll back on the engines of the JDBC route: what the user wrote is stored, or taken back, or its loss is told. The service
// and the grid are the real ones; the driver is a stand-in that treats a transaction the way each engine does (helpers/driver-engine.js).

const assert = require('node:assert/strict'), path = require('node:path');
const { test } = require('node:test');
const { LiveConsoleService } = require('../src/db/live/console-service');
const { LiveGrid } = require('../src/live-grid');
const { LiveTables } = require('../src/live-table');
const { ResultsView } = require('../src/results');
const { driverEngine, ENGINES } = require('./helpers/driver-engine');

const NOT_ALONE = 'This Submit cannot be taken back alone: roll back the open transaction, which takes back its earlier changes too.';
const all = 'SELECT id, label FROM box ORDER BY id';
const change = (sql, more) => ({ sql, line: sql, ...more });
const set = (id, label) => change(`UPDATE box SET label = '${label}' WHERE id = ${id}`, { kind: 'update', rowId: id - 1 });
const add = (id, label) => change(`INSERT INTO box VALUES (${id}, '${label}')`, { kind: 'insert', insert: 0 });

async function consoleOf(t, dialect, options, session = {}) {
  const engine = driverEngine(t, dialect, options), service = new LiveConsoleService(engine.source), at = { sessionId: 'a' };
  t.after(() => service.dispose());
  await service.openSession('a', { readOnly: false, ...session });
  const submit = (...statements) => service.submitRows(statements, at).then(() => 'stored', error => error.message);
  return { engine, service, submit, state: () => service.getSessionState('a'), run: sql => service.query(sql, at), commit: () => service.commit(at), rollback: () => service.rollback(at),
    manual: () => service.setAutocommit(false, at), rows: async () => (await service.query(all, at)).rows.map(row => row.join('|')) };
}

for (const dialect of Object.keys(ENGINES)) {
  const { savepoints, failsWhole } = ENGINES[dialect];

  test(`${dialect}: one Submit after another waits in the same transaction`, async t => {
    const at = await consoleOf(t, dialect);
    await at.manual();
    for (const id of [1, 2, 3]) assert.equal(await at.submit(set(id, 'new ' + id)), 'stored');
    assert.deepEqual(at.engine.stored(all), ['1|one', '2|two', '3|three']);
    assert.equal(at.state().inTransaction, true);
    await at.commit();
    assert.deepEqual(at.engine.stored(all), ['1|new 1', '2|new 2', '3|new 3']);
    assert.equal(at.state().inTransaction, false);
  });

  test(`${dialect}: a refused Submit that is alone in its transaction leaves nothing behind`, async t => {
    const at = await consoleOf(t, dialect);
    await at.manual();
    assert.match(await at.submit(set(1, 'gone'), add(2, 'twice')), /^UNIQUE constraint failed: box\.id$/u);
    assert.equal(at.state().inTransaction, false);
    assert.equal(await at.submit(set(3, 'kept')), 'stored');
    await at.commit();
    assert.deepEqual(at.engine.stored(all), ['1|one', '2|two', '3|kept']);
  });

  test(`${dialect}: a refused Submit behind a waiting one`, async t => {
    const at = await consoleOf(t, dialect);
    await at.manual();
    await at.submit(set(1, 'waits'));
    const said = await at.submit(set(3, 'gone'), add(2, 'twice'));
    assert.equal(at.state().inTransaction, true);
    if (savepoints) {
      assert.equal(said, 'UNIQUE constraint failed: box.id');
      assert.deepEqual(await at.rows(), ['1|waits', '2|two', '3|three']);
      assert.equal(await at.submit(set(2, 'waits too')), 'stored');
      await at.commit();
      assert.deepEqual(at.engine.stored(all), ['1|waits', '2|waits too', '3|three']);
    } else {
      // The engine takes back all or nothing, and the user decides which.
      assert.equal(said, 'UNIQUE constraint failed: box.id. ' + NOT_ALONE);
      await assert.rejects(at.commit(), /^Error: Nothing was committed: a statement of this transaction failed, and DuckDB takes back all of its changes then\. Roll back and make them again\.$/u);
      assert.equal(at.state().inTransaction, true);
      await at.rollback();
      assert.deepEqual(await at.rows(), ['1|one', '2|two', '3|three']);
    }
  });

  test(`${dialect}: a statement that meets another number of rows takes the Submit back`, async t => {
    const at = await consoleOf(t, dialect);
    assert.equal(await at.submit(set(1, 'gone'), set(9, 'nobody')), 'Unexpected update count received (Actual: 0, Expected: 1). All changes will be rolled back.');
    assert.deepEqual(at.engine.stored(all), ['1|one', '2|two', '3|three']);
    assert.deepEqual([at.state().autocommit, at.state().inTransaction], [true, false]);
  });

  if (failsWhole) test(`${dialect}: Commit after a failed statement does not say that the changes are stored`, async t => {
    const at = await consoleOf(t, dialect);
    await at.manual();
    await at.run("UPDATE box SET label = 'first' WHERE id = 1");
    await assert.rejects(at.run('INSERT INTO box VALUES (1, NULL)'), /UNIQUE/u);
    await assert.rejects(at.commit(), error => error.code === 'ROCKETBRAIN_TRANSACTION_FAILED' && error.message.startsWith('Nothing was committed') && error.state.inTransaction);
    await at.rollback();
    await at.run("UPDATE box SET label = 'again' WHERE id = 1");
    await at.commit();
    assert.deepEqual(at.engine.stored(all), ['1|again', '2|two', '3|three']);
  });
}

test('an engine without savepoints takes back what is only read before, and says so of a wrong count behind a waiting change', async t => {
  const at = await consoleOf(t, 'duckdb');
  await at.manual();
  await at.rows();
  assert.equal(at.state().inTransaction, true);
  assert.match(await at.submit(set(1, 'gone'), add(2, 'twice')), /^UNIQUE constraint failed: box\.id$/u);
  assert.equal(at.state().inTransaction, false);
  await at.submit(set(1, 'waits'));
  assert.equal(await at.submit(set(9, 'nobody')), `Unexpected update count received (Actual: 0, Expected: 1). ${NOT_ALONE}`);
  await at.rollback();
  assert.deepEqual(at.engine.stored(all), ['1|one', '2|two', '3|three']);
});

test('a Submit whose savepoint is gone says that it cannot be taken back alone', async t => {
  const at = await consoleOf(t, 'postgresql', { before: name => { if (name.startsWith('ROLLBACK TO')) throw Error('no such savepoint'); } });
  await at.manual();
  await at.submit(set(1, 'waits'));
  assert.equal(await at.submit(set(3, 'gone'), add(2, 'twice')), 'UNIQUE constraint failed: box.id. ' + NOT_ALONE);
  assert.equal(at.state().inTransaction, true);
});

test('changes that cannot be taken back are not committed by going back to autocommit', async t => {
  const at = await consoleOf(t, 'h2', { before: name => { if (name === 'rollback') throw Error('The rollback was refused.'); } });
  assert.match(await at.submit(set(1, 'half'), add(2, 'twice')), /UNIQUE/u);
  assert.deepEqual(at.engine.stored(all), ['1|one', '2|two', '3|three']);
  assert.equal(at.engine.connections[0].closed(), true);
  assert.equal(at.state().autocommit, true);
  assert.deepEqual(await at.rows(), ['1|one', '2|two', '3|three']);
  assert.equal(at.engine.connections.length, 2);
});

test('a connection that is lost during the commit leaves open what became of the changes, and says so', async t => {
  let lost = false;
  const at = await consoleOf(t, 'postgresql', { before: (name, lose) => { if (name === 'commit' && !lost) { lost = true; lose(); } } });
  assert.equal(await at.submit(set(1, 'sent')), 'The connection was closed. Read the data again to see whether the changes were committed.');
  assert.equal((await at.rows()).length, 3);
});

test('changes that go with a lost connection are told once, before anything runs on a new one', async t => {
  let end;
  const at = await consoleOf(t, 'postgresql', { before: (name, lose) => { if (end) { end = false; lose(); } } });
  await at.manual();
  await at.submit(set(1, 'waits'));
  // The server ends the connection while nothing runs.
  at.engine.connections[0].end();
  await assert.rejects(at.commit(), error => error.code === 'ROCKETBRAIN_TRANSACTION_LOST' && error.message === 'The connection was closed. The changes that were not committed are gone.');
  assert.deepEqual(await at.rows(), ['1|one', '2|two', '3|three']);
  assert.equal(at.engine.connections[0].closed(), true, 'the old connection is given back');
  assert.equal(at.engine.connections.length, 2);

  // It ends while a statement runs.
  await at.submit(set(2, 'waits'));
  end = true;
  await assert.rejects(at.run('SELECT 1'), { message: 'The connection was closed. The changes that were not committed are gone.' });
  assert.deepEqual(await at.rows(), ['1|one', '2|two', '3|three']);

  // Roll back wants nothing else, and a new connection is what was asked for.
  await at.submit(set(3, 'waits'));
  at.engine.connections.at(-1).end();
  await at.rollback();
  await at.submit(set(3, 'waits'));
  at.engine.connections.at(-1).end();
  assert.equal((await at.service.reconnect('a')).inTransaction, false);
  assert.deepEqual(await at.rows(), ['1|one', '2|two', '3|three']);
});

test('a connection that is lost without waiting changes comes back without a word', async t => {
  const at = await consoleOf(t, 'postgresql');
  await at.manual();
  await at.rows();
  at.engine.connections[0].end();
  assert.deepEqual(await at.rows(), ['1|one', '2|two', '3|three']);
});

/** A grid on a statement of the console, with its record as the panel shows it. */
async function gridOf(at, dialect) {
  const vscode = { Uri: { joinPath: (base, ...parts) => path.posix.join(base, ...parts), file: value => value }, commands: { executeCommand: async () => {} }, window: {}, env: {}, workspace: { isTrusted: true, getConfiguration: () => ({ get: (_name, otherwise) => otherwise }) } };
  let grid;
  const memory = { get: () => undefined, update: async () => {} };
  const host = new ResultsView(vscode, { extensionUri: '/virtual/rocketbrain', subscriptions: [], workspaceState: memory, globalState: memory }, { editAction: (id, message) => grid.handle(id, message) });
  grid = new LiveGrid({ results: host, withSession: (_id, action) => action('a', at.service), ask: async () => true });
  const console = { service: at.service, sessionId: 'a', dialect, sql: all, current() {} };
  const fetchPage = async (skipRows, maxRows) => { const page = await at.service.query(all, { sessionId: 'a', skipRows, maxRows }); await grid.describe(console, page); return page; };
  const id = host.begin(all, 'box', { readOnly: false, queryEditor: { uri: 'file:///console.sql', profileSessionId: 'a' }, fetchPage });
  host.finish(id, await fetchPage(0, 500)); grid.bind(id, console);
  const record = host.history.find(item => item.id === id);
  return { record, submit: changes => grid.handle(id, { type: 'submitChanges', requestId: 'r' + Math.random(), draftRevision: 1, changes: { updates: [], inserts: [], deletes: [], ...changes } }) };
}

for (const dialect of ['h2', 'duckdb', 'derby']) test(`${dialect}: after a refused Submit the grid shows the transaction that is open`, async t => {
  const at = await consoleOf(t, dialect);
  await at.manual();
  const { record, submit } = await gridOf(at, dialect);
  const refuse = async () => { await submit({ updates: [{ rowId: record.result.edit.rowIds[0], values: { id: '2' } }] }); return record.gridError.message; };
  const shown = () => { const { autocommit, inTransaction } = record.sessionState; assert.deepEqual({ autocommit, inTransaction }, { autocommit: at.state().autocommit, inTransaction: at.state().inTransaction }); return inTransaction; };
  await at.commit();
  assert.equal(await refuse(), 'UNIQUE constraint failed: box.id');
  assert.equal(shown(), false);
  await at.run("UPDATE box SET label = 'waits' WHERE id = 3");
  assert.equal(await refuse(), 'UNIQUE constraint failed: box.id' + (dialect === 'duckdb' ? '. ' + NOT_ALONE : ''));
  assert.equal(shown(), true);
});

/** The tab of the table `box`, as live-consoles.js opens it, with the record the panel shows. */
async function tabOf(t, dialect) {
  const engine = driverEngine(t, dialect), panel = () => ({ reveal() {}, dispose() {}, onDidDispose: () => ({ dispose() {} }), onDidChangeViewState: () => ({ dispose() {} }), webview: { html: '', asWebviewUri: uri => uri, onDidReceiveMessage: () => ({ dispose() {} }), postMessage: async () => true } });
  const vscode = { Uri: { joinPath: (base, ...parts) => path.posix.join(base, ...parts), file: value => value }, env: {}, ViewColumn: { Active: -1 }, commands: { executeCommand: async () => {} }, workspace: { isTrusted: true }, window: { showErrorMessage: message => { throw Error(message); }, createWebviewPanel: panel } };
  let grid, tables;
  const host = new ResultsView(vscode, { extensionUri: '/virtual/rocketbrain', subscriptions: [], workspaceState: { get: () => undefined, update: async () => {} } }, { resultPaged: id => tables.paged(id), resultClosed: id => tables.closed(id), leaveGridChanges: id => grid.leaveChanges(id) });
  grid = new LiveGrid({ results: host, ask: async () => true }); tables = new LiveTables({ results: host, grid });
  t.after(() => tables.dispose());
  const id = await tables.open({ key: 'box', source: { id: 's', name: dialect }, table: 'box', schema: 'main', kind: 'table', dialect, createService: reporters => new LiveConsoleService(engine.source, reporters) }), record = host.history.find(item => item.id === id);
  const send = (type, more) => tables.handle(id, { type, requestId: 'r' + Math.random(), draftRevision: 1, ...more });
  return { engine, record, send, submit: label => send('submitChanges', { changes: { updates: [{ rowId: record.result.edit.rowIds[0], values: { label } }], inserts: [], deletes: [] } }),
    waits: () => record.sessionState.inTransaction, said: () => record.gridError?.message };
}
const GONE = 'The connection was closed. The changes that were not committed are gone.';

test('a table whose connection is lost says at once that the changes waiting for Commit are gone', async t => {
  const { engine, record, send, submit, waits, said } = await tabOf(t, 'postgresql');
  await send('setTransactionMode', { mode: 'manual' });
  await submit('waits');
  assert.deepEqual([record.error, said(), waits()], [undefined, undefined, true]);
  engine.connections.at(-1).vanish();
  assert.deepEqual([said(), waits(), record.sessionState.connected], [GONE, false, false], 'without a button that is pressed first');
  // It was told, so the table can be read again without a second word of it.
  await send('rollbackChanges');
  assert.deepEqual([record.result.rows.map(row => row.join('|')), record.sessionState.connected], [['1|one', '2|two', '3|three'], true]);
  engine.connections.at(-1).vanish();
  assert.deepEqual([record.sessionState.connected, engine.stored(all)[0]], [false, '1|one']);
});

test('Commit in the tab of a table does not pass over the changes a lost connection took with it', async t => {
  const { engine, send, submit, said } = await tabOf(t, 'h2');
  await send('setTransactionMode', { mode: 'manual' });
  await submit('waits');
  // The server ends the connection, and nobody hears of it before the next question.
  engine.connections.at(-1).end();
  await send('commitChanges');
  assert.equal(said(), GONE);
  assert.deepEqual(engine.stored(all), ['1|one', '2|two', '3|three']);
  await submit('again');
  await send('commitChanges');
  assert.deepEqual(engine.stored(all), ['1|again', '2|two', '3|three']);
});
