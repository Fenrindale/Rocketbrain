'use strict';

// A name without a schema means the table of the schema the console works in. What a console shows must stay with the table it was read from, also
// after another schema was chosen, after a lost connection and after a deadlock. The service and the grid are the real ones; the driver is a stand-in
// (helpers/driver-engine.js) that has the table `box` in two schemas.

const assert = require('node:assert/strict'), path = require('node:path');
const { test } = require('node:test');
const { LiveConsoleService } = require('../src/db/live/console-service');
const { LiveGrid } = require('../src/live-grid');
const { ResultsView } = require('../src/results');
const { createResultExtract } = require('../src/db/result-extract');
const { driverEngine } = require('./helpers/driver-engine');

const FIRST = ['1|one', '2|two', '3|three'], GONE = 'The changes that were not committed are gone.';
const PART = 'Nothing is committed yet. The database took back the changes before the statement that failed, so only those behind it would be kept. Commit again to keep them, or roll back.';
const all = (schema = '') => `SELECT id, label FROM ${schema}box ORDER BY id`;

async function consoleOf(t, dialect, options = {}) {
  const engine = driverEngine(t, dialect, { schemas: ['two'], ...options }), service = new LiveConsoleService(engine.source), at = { sessionId: 'a' };
  t.after(() => service.dispose());
  await service.openSession('a', { readOnly: false });
  const run = (sql, more) => service.query(sql, { ...at, ...more }), lose = () => engine.connections.at(-1).end();
  return { engine, service, run, lose, state: () => service.getSessionState('a'), manual: () => service.setAutocommit(false, at), commit: () => service.commit(at), rollback: () => service.rollback(at),
    rows: async () => (await run(all())).rows.map(row => row.join('|')), both: () => [engine.stored(all('main.')), engine.stored(all('two.'))],
    choose: schema => service.setConsoleSchema(schema, { ...at, expectedDatabase: service.getSessionState('a').database }) };
}
/** The result of a statement in the panel, with what its grid does. */
async function resultOf(at, dialect, sql) {
  const vscode = { Uri: { joinPath: (base, ...parts) => path.posix.join(base, ...parts), file: value => value }, commands: { executeCommand: async () => {} }, window: {}, env: {}, workspace: { isTrusted: true, getConfiguration: () => ({ get: (_name, otherwise) => otherwise }) } };
  const memory = { get: () => undefined, update: async () => {} };
  let grid;
  const host = new ResultsView(vscode, { extensionUri: '/virtual/rocketbrain', subscriptions: [], workspaceState: memory, globalState: memory }, { editAction: (id, message) => grid.handle(id, message) });
  grid = new LiveGrid({ results: host, withSession: (_id, action) => action('a', at.service), ask: async () => true });
  const console = { service: at.service, sessionId: 'a', dialect, sql, current() {} };
  const fetchPage = async (skipRows, maxRows) => { const page = await at.service.query(sql, { sessionId: 'a', skipRows, maxRows, page: true }); await grid.describe(console, page); return page; };
  const id = host.begin(sql, 'box', { readOnly: false, dialect, queryEditor: { uri: 'file:///console.sql', profileSessionId: 'a' }, fetchPage });
  host.finish(id, await fetchPage(0, 500)); grid.bind(id, console);
  const record = host.history.find(item => item.id === id);
  return { record, fetchPage, host, same: () => grid.samePlace(console), submit: label => grid.handle(id, { type: 'submitChanges', requestId: 'r' + Math.random(), draftRevision: 1, changes: { updates: [{ rowId: record.result.edit.rowIds[0], values: { label } }], inserts: [], deletes: [] } }) };
}

for (const how of ['typed', 'chosen']) test(`Submit in a result is refused after another schema was ${how}, and neither table changes`, async t => {
  const at = await consoleOf(t, 'h2'), { record, submit, fetchPage, same } = await resultOf(at, 'h2', all());
  same();
  if (how === 'typed') await at.run('SET SCHEMA two'); else await at.choose('two');
  const words = 'These rows were read in main, and the console works in two now. Go back to main or run the statement again.';
  await submit('changed');
  assert.equal(record.gridError?.message, words);
  await assert.rejects(fetchPage(0, 10), { message: words }, 'another page would come from the other table');
  assert.throws(same, { message: words }, 'the count and an export of all rows run the same words again');
  assert.deepEqual(at.both(), [FIRST, FIRST]);
  assert.equal(at.engine.sent.some(sql => sql.startsWith('UPDATE')), false);
  // Back in its schema the same result takes the change.
  await at.run('SET SCHEMA main');
  await submit('changed');
  assert.deepEqual(at.both(), [['1|changed', '2|two', '3|three'], FIRST]);
});

test('a result whose statement names the schema is changed there, wherever the console works by now', async t => {
  const at = await consoleOf(t, 'h2'), { record, submit, same } = await resultOf(at, 'h2', all('main.'));
  await at.run('SET SCHEMA two');
  same();
  await submit('changed');
  assert.equal(record.gridError, undefined);
  assert.deepEqual(at.both(), [['1|changed', '2|two', '3|three'], FIRST]);
});

test('the count and an export of all rows look at the schema first', () => {
  const source = require('node:fs').readFileSync(path.join(__dirname, '../src/database-workbench.js'), 'utf8');
  for (const name of ['readRows: (signal, each) => {', 'countRows: { sql: countSql, run: () => {']) assert.ok(source.includes(name + ' sameConsole(); liveGrid.samePlace(gridConsole); return'), name);
});

test('what is copied or exported from a result names its table and columns as the connection keeps names', async t => {
  const at = await consoleOf(t, 'h2'), { record, host, fetchPage } = await resultOf(at, 'h2', all());
  Object.defineProperty(at.service, 'naming', { get: () => ({ fold: 'lower', mark: '"' }) });
  record.result = await fetchPage(0, 500);
  record.result.columns = ['id', 'LABEL']; record.result.fields = ['id', 'LABEL'].map(name => ({ name, originalName: name, originalTable: 'Box', schema: 'main' }));
  assert.deepEqual(host.statementTarget(record), { dialect: 'h2', naming: { fold: 'lower', mark: '"' }, table: 'main."Box"' });
  const text = createResultExtract(record.result, 'insert', host.statementTarget(record));
  assert.match(text, /^INSERT INTO main\."Box" \(id, "LABEL"\)/u);
});

for (const how of ['typed', 'chosen']) test(`a new connection works in the schema that was ${how} on the lost one`, async t => {
  const at = await consoleOf(t, 'postgresql');
  if (how === 'typed') await at.run('SET SCHEMA two'); else await at.choose('two');
  at.lose();
  await at.run('DELETE FROM box WHERE id = 1');
  assert.equal(at.engine.connections.length, 2);
  assert.equal(at.state().database, 'two');
  assert.deepEqual(at.both(), [FIRST, ['2|two', '3|three']]);
});

test('a new connection that cannot go back to the schema says so once, before anything runs in another one', async t => {
  const at = await consoleOf(t, 'postgresql');
  await at.run('SET SCHEMA two');
  at.engine.schemas.pop();
  at.lose();
  await assert.rejects(at.run('DELETE FROM box WHERE id = 1'), { message: 'The console was connected again and could not go back to two. It works in main now. Choose the schema, then run this again.' });
  assert.deepEqual(at.both(), [FIRST, FIRST]);
  assert.equal(at.state().database, 'main');
  await at.run('DELETE FROM box WHERE id = 1');
  assert.deepEqual(at.both(), [['2|two', '3|three'], FIRST]);
});

for (const dialect of ['h2', 'hsqldb', 'derby']) test(`${dialect}: the victim of a deadlock is told that its changes are gone, and Commit does not take the later ones for all`, async t => {
  const at = await consoleOf(t, dialect, { before: (sql, _lose, takeBack) => { if (sql.includes('victim')) takeBack(); } });
  await at.manual();
  await at.run("UPDATE box SET label = 'first' WHERE id = 1");
  await assert.rejects(at.run("UPDATE box SET label = 'victim' WHERE id = 2"), { message: `[40001] Deadlock detected. The current transaction was rolled back. ${GONE}` });
  assert.equal(at.state().inTransaction, false);
  await at.run("UPDATE box SET label = 'later' WHERE id = 3");
  await assert.rejects(at.commit(), { code: 'ROCKETBRAIN_TRANSACTION_LOST', message: PART });
  assert.deepEqual(at.both()[0], FIRST, 'the refused Commit stored nothing');
  assert.equal(at.state().inTransaction, true);
  await at.commit();
  assert.deepEqual(at.both()[0], ['1|one', '2|two', '3|later']);
  // The next transaction is whole again.
  await at.run("UPDATE box SET label = 'whole' WHERE id = 1");
  await at.commit();
  assert.deepEqual(at.both()[0], ['1|whole', '2|two', '3|later']);
});

test('a COMMIT that is typed is held back in the same way, and Roll back needs no second word', async t => {
  const at = await consoleOf(t, 'h2', { before: (sql, _lose, takeBack) => { if (sql.includes('victim')) takeBack(); } });
  await at.manual();
  const part = async () => { await at.run("UPDATE box SET label = 'first' WHERE id = 1"); await assert.rejects(at.run("UPDATE box SET label = 'victim' WHERE id = 2")); await at.run("UPDATE box SET label = 'later' WHERE id = 3"); };
  await part();
  await assert.rejects(at.run('/* all of it */ commit'), { message: PART });
  assert.equal(at.engine.sent.some(sql => /\bcommit$/iu.test(sql)), false);
  await at.rollback();
  await part();
  await at.rollback();
  await at.run("UPDATE box SET label = 'next' WHERE id = 1");
  await at.commit();
  assert.deepEqual(at.both()[0], ['1|next', '2|two', '3|three']);
});

test('a deadlock with nothing before it is only an error', async t => {
  const at = await consoleOf(t, 'h2', { before: (sql, _lose, takeBack) => { if (sql.includes('victim')) takeBack(); } });
  await at.manual();
  await assert.rejects(at.run("UPDATE box SET label = 'victim' WHERE id = 2"), { message: '[40001] Deadlock detected. The current transaction was rolled back' });
  await at.run("UPDATE box SET label = 'kept' WHERE id = 3");
  await at.commit();
  assert.deepEqual(at.both()[0], ['1|one', '2|two', '3|kept']);
});
