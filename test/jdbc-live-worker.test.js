'use strict';

// The live worker of the JDBC consoles against servers that differ: how a transaction goes on after an error, what a cancel leaves of the connection,
// whether read-only is kept, and which way a driver gives its values. The stand-in is the driver alone; the worker and its process are the real ones.

const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createJdbcSource } = require('../src/db/live/jdbc-source');
const { LiveConsoleService } = require('../src/db/live/console-service');
const { runJdbc } = require('../src/db/jdbc');

// The worker needs JDK 25.
const javaHome = process.env.ROCKETBRAIN_TEST_JAVA_HOME || process.env.ROCKETBRAIN_JDBC_JAVA_HOME, needs = { skip: !javaHome, timeout: 60000 };
const HSQLDB = 'HSQL Database Engine', ENDED = 'The database closed this connection. The next statement connects again.';
const BROKEN = 'Nothing was committed: a statement of this transaction failed, so the database takes back all of its changes. Roll back and make them again.';
const REFUSES = { sqlState: '0A000', message: 'This database cannot refuse changes for one connection only.' };

let folder;
function driver() {
  if (!folder) {
    folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-live-driver-'));
    const tool = name => path.join(javaHome, 'bin', process.platform === 'win32' ? name + '.exe' : name), classes = path.join(folder, 'classes');
    execFileSync(tool('javac'), ['-encoding', 'UTF-8', '-d', classes, path.join(__dirname, 'fixtures', 'live-jdbc-driver', 'ServerDriver.java')], { windowsHide: true });
    execFileSync(tool('jar'), ['--create', '--file', path.join(folder, 'driver.jar'), '-C', classes, '.'], { windowsHide: true });
  }
  const jar = path.join(folder, 'driver.jar');
  return { jar, sha256: createHash('sha256').update(fs.readFileSync(jar)).digest('hex'), driverClass: 'fixture.ServerDriver', libraries: [] };
}
test.after(() => { if (folder) fs.rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });

const sourceOf = (t, product, dialect = 'generic') => {
  const source = createJdbcSource({ engine: dialect, dialect, profile: driver(), credential: { url: 'jdbc:fixture:' + product, user: 'reader', password: 'none' }, getJavaHome: () => javaHome });
  t.after(() => source.close());
  return source;
};
/** A connection of the worker: what a statement answers, and what the state says after it. */
async function serverOf(t, product, options = {}) {
  const source = sourceOf(t, product), connection = await source.connect({ autocommit: true, ...options });
  const run = async sql => { const { results = [] } = await connection.run(sql, { maxRows: 100 }); return results[0]?.rows ? results[0].rows[0][0] : results[0]?.updated; };
  const state = () => { const { open, autocommit, inTransaction } = connection.state(); return [open && 'open', autocommit ? 'auto' : 'manual', inTransaction ? 'transaction' : 'none'].join(' '); };
  // What another connection finds.
  const other = await source.connect({ autocommit: true }), kept = async () => Number((await other.run('ROWS', { maxRows: 1 })).results[0].rows[0][0]);
  return { source, connection, run, state, kept };
}
const refused = async (work, expected) => { const error = await work.then(() => assert.fail('It was not refused.'), error => error); for (const [name, value] of Object.entries(expected)) assert.equal(error[name], value); return error; };
const cancelled = async (work, abort) => { setTimeout(abort, 400); return work.then(() => assert.fail('It was not cancelled.'), error => error); };

for (const product of ['PostgreSQL', 'DuckDB']) {
  test(`${product}: Commit after a failed statement says that nothing was committed, and the transaction waits for its rollback`, needs, async t => {
    const { connection, run, state, kept } = await serverOf(t, product, { autocommit: false });
    assert.equal(state(), 'open manual none', 'the questions of the program begin no transaction');
    await run('INSERT a');
    assert.equal(state(), 'open manual transaction');
    await refused(run('WRONG'), { sqlState: '42601' });
    assert.equal(state(), 'open manual transaction');
    assert.equal(connection.state().schema, 'main', 'the schema is still known');
    await refused(connection.commit(), { message: BROKEN });
    await refused(run('/* now */ -- so\n COMMIT'), { message: BROKEN, sqlState: '25P02' });
    await refused(connection.setAutocommit(true), { message: BROKEN });
    assert.equal(state(), 'open manual transaction');
    await connection.rollback();
    assert.deepEqual([state(), await kept()], ['open manual none', 0]);
    await run('INSERT b');
    await connection.commit();
    assert.deepEqual([state(), await kept()], ['open manual none', 1]);
  });

  test(`${product}: a transaction that was begun by hand is shown, and Commit and Roll Back end it`, needs, async t => {
    const { connection, run, state, kept } = await serverOf(t, product);
    assert.equal(state(), 'open auto none');
    await run('BEGIN');
    assert.equal(state(), 'open auto transaction');
    await run('INSERT a');
    await connection.rollback();
    assert.deepEqual([state(), await kept()], ['open auto none', 0]);
    await run('BEGIN'); await run('INSERT b');
    await connection.commit();
    assert.deepEqual([state(), await kept()], ['open auto none', 1]);
    await run('BEGIN'); await run('INSERT c');
    // An export reads inside a transaction of its own, but not when the user has one.
    await connection.cursor('ROWS'); await connection.next({ maxRows: 10 }); await connection.leave();
    assert.equal(state(), 'open auto transaction');
    await run('COMMIT');
    assert.deepEqual([state(), await kept()], ['open auto none', 2]);
  });

  test(`${product}: after a COMMIT by hand in manual mode the next changes wait for their own`, needs, async t => {
    const { connection, run, state, kept } = await serverOf(t, product, { autocommit: false });
    await run('INSERT a'); await run('COMMIT');
    assert.deepEqual([state(), await kept()], ['open manual none', 1]);
    await run('INSERT b');
    assert.deepEqual([state(), await kept()], ['open manual transaction', 1]);
    await connection.rollback();
    assert.deepEqual([state(), await kept()], ['open manual none', 1]);
  });
}

test('an engine that keeps its transaction after an error commits it, and one that tells of none is followed by its words', needs, async t => {
  const { connection, run, state, kept } = await serverOf(t, 'H2');
  await run('BEGIN');
  assert.equal(state(), 'open manual transaction');
  await run('INSERT a'); await refused(run('WRONG'), { sqlState: '42601' });
  await connection.commit();
  assert.deepEqual([state(), await kept()], ['open auto none', 1]);
  const oracle = await serverOf(t, 'Oracle', { autocommit: false });
  await oracle.run('INSERT a');
  assert.equal(oracle.state(), 'open manual transaction');
  await oracle.run('-- done\nCOMMIT');
  assert.deepEqual([oracle.state(), await oracle.kept()], ['open manual none', 1]);
});

test('MySQL: its driver tells of the transaction', needs, async t => {
  const { connection, run, state, kept } = await serverOf(t, 'MySQL');
  await run('BEGIN'); await run('INSERT a');
  assert.equal(state(), 'open auto transaction');
  await connection.rollback();
  assert.deepEqual([state(), await kept()], ['open auto none', 0]);
});

test('read-only is what the engine says and not what the driver repeats', needs, async t => {
  for (const [product, autocommit] of [['PostgreSQL', true], ['PostgreSQL', false], ['MySQL', true], ['SQLite', true], ['Firebird', true]]) {
    const { source, connection, run } = await serverOf(t, product, { autocommit }), name = `${product} ${autocommit ? 'auto' : 'manual'}`;
    await connection.setReadOnly(true);
    assert.equal(connection.state().readOnly, true, name);
    await refused(run('INSERT a'), { sqlState: '25006' });
    if (!autocommit) await connection.rollback();
    await connection.setReadOnly(false);
    assert.equal(connection.state().readOnly, false, name);
    assert.equal(await run('INSERT b'), 1, name);
    const reader = await source.connect({ autocommit, readOnly: true });
    assert.equal(reader.state().readOnly, true, name);
    await refused(reader.run('INSERT c', { maxRows: 1 }), { sqlState: '25006' });
  }
});

test('an engine that cannot refuse changes says so, and a connection for reading is made all the same', needs, async t => {
  for (const product of ['H2', 'DuckDB', 'Oracle']) {
    const { source, connection, run } = await serverOf(t, product);
    await refused(connection.setReadOnly(true), REFUSES);
    assert.deepEqual([connection.state().open, connection.state().readOnly], [true, false], product);
    await connection.setReadOnly(false);
    assert.equal(await run('INSERT a'), 1);
    const reader = await source.connect({ autocommit: true, readOnly: true });
    assert.equal(reader.state().readOnly, false, product);
    assert.deepEqual((await reader.run('ROWS', { maxRows: 1 })).results[0].rows, [['1']]);
  }
});

test('a connection that the server ended with the cancelled statement is not taken for an open one', needs, async t => {
  const { connection, run, state } = await serverOf(t, HSQLDB), stop = new AbortController();
  const error = await cancelled(connection.run('WAIT', { maxRows: 1, signal: stop.signal }), () => stop.abort());
  assert.match(error.message, /^statement execution aborted/u);
  assert.ok(error.message.endsWith('\n' + ENDED));
  assert.equal(connection.state().open, false);
  assert.match(state(), /none$/u);
  // The statement itself may have come to its end before the server closed the session.
  const second = await (await serverOf(t, HSQLDB)).connection, late = new AbortController();
  setTimeout(() => late.abort(), 400);
  const answer = await second.run('WAIT IN VAIN', { maxRows: 1, signal: late.signal }).catch(error => error);
  assert.ok((answer.messages ?? []).some(message => message.text === ENDED));
  assert.equal(second.state().open, false);
  await run('ROWS').then(() => assert.fail('The old connection answered.'), error => assert.equal(error.sqlState, '08503'));
});

test('a connection stays when the server kept it: after a cancel, inside its transaction and after an error about another link', needs, async t => {
  for (const product of ['PostgreSQL', 'DuckDB', 'H2']) {
    const { connection, run, state } = await serverOf(t, product, { autocommit: false }), stop = new AbortController();
    await run('INSERT a');
    const error = await cancelled(connection.run('WAIT', { maxRows: 1, signal: stop.signal }), () => stop.abort());
    assert.equal(error.message, 'statement execution aborted');
    assert.equal(state(), 'open manual transaction', product);
    await connection.rollback();
    await refused(run('REFUSED'), { sqlState: '08001', message: 'The link of a database cannot be made' });
    assert.equal(connection.state().open, true, product);
    await connection.rollback();
    assert.equal(await run('ROWS'), '0', product);
  }
});

test('the victim of a deadlock has no transaction any more, but at Firebird the statement alone is taken back', needs, async t => {
  for (const product of ['H2', HSQLDB, 'Apache Derby', 'Firebird']) {
    const { connection, run, state, kept } = await serverOf(t, product, { autocommit: false }), isWhole = product !== 'Firebird';
    await run('INSERT a');
    await refused(run('DEADLOCK'), { sqlState: '40001', vendorCode: 40001 });
    assert.equal(state(), isWhole ? 'open manual none' : 'open manual transaction', product);
    await connection.rollback();
    await run('INSERT b');
    await connection.commit();
    assert.deepEqual([state(), await kept()], ['open manual none', 1], product);
  }
});

test('outside auto-commit the questions of the program leave no transaction open that nobody sees', needs, async t => {
  for (const product of ['H2', 'Firebird', 'Apache Derby']) {
    const { source, connection, run, state } = await serverOf(t, product, { autocommit: false }), other = await source.connect({ autocommit: true });
    const open = async () => (await other.run('OPEN', { maxRows: 1 })).results[0].rows[0][0];
    assert.deepEqual([state(), await open()], ['open manual none', '0'], product);
    await run('INSERT a');
    assert.deepEqual([state(), await open()], ['open manual transaction', '1'], product);
    await connection.commit();
    await connection.setSchema('two');
    assert.deepEqual([state(), connection.state().schema, await open()], ['open manual none', 'two', '0'], product);
    // A question inside the transaction of the user leaves it alone.
    await run('INSERT b'); await connection.setSchema('main');
    assert.deepEqual([state(), await open()], ['open manual transaction', '1'], product);
    await connection.rollback();
    assert.equal(await run('ROWS'), '1', product);
    await connection.rollback();
    // A cancelled statement is followed by the question whether the connection still stands.
    const stop = new AbortController();
    await cancelled(connection.run('COUNT', { maxRows: 5000, signal: stop.signal }), () => stop.abort());
    await connection.rollback();
    assert.deepEqual([state(), await open()], ['open manual none', '0'], product);
  }
});

test('a change behind a COMMIT in the same text begins the next transaction, and the console shows it', needs, async t => {
  for (const product of ['H2', 'Oracle']) {
    const { connection, run, state, kept } = await serverOf(t, product, { autocommit: false });
    await run('INSERT a');
    await run('COMMIT; INSERT b');
    assert.deepEqual([state(), await kept()], ['open manual transaction', 1], product);
    await run('INSERT c; COMMIT;');
    await run('/* last */ COMMIT ; -- and; nothing behind it');
    assert.deepEqual([state(), await kept()], ['open manual none', 3], product);
    await connection.rollback();
  }
});

test('a cancel while rows are fetched ends in an error, and no part is shown as the whole result', needs, async t => {
  for (const product of ['H2', 'DuckDB']) {
    const { connection, state } = await serverOf(t, product);
    for (const skipRows of [0, -1]) {
      const stop = new AbortController(), error = await cancelled(connection.run('COUNT', { maxRows: 5000, skipRows, signal: stop.signal }), () => stop.abort());
      assert.deepEqual([error.sqlState, error.message], ['57014', 'The statement was cancelled.'], product);
      assert.equal(state(), 'open auto none', product);
    }
    await connection.cursor('COUNT');
    const stop = new AbortController(), error = await cancelled(connection.next({ maxRows: 5000, signal: stop.signal }), () => stop.abort());
    assert.equal(error.sqlState, '57014', product);
    await connection.leave();
    // What fits on the page is still an answer.
    const [page] = (await connection.run('COUNT', { maxRows: 5 })).results;
    assert.deepEqual([page.rows.length, page.truncated], [5, true], product);
  }
  // The same for the time limit of a console, with the code its view knows.
  const service = new LiveConsoleService(sourceOf(t, 'H2', 'h2'));
  t.after(() => service.dispose());
  await service.openSession('a', { readOnly: false });
  await assert.rejects(service.query('COUNT', { sessionId: 'a', maxRows: 5000, timeoutMs: 400 }), { code: 'ROCKETBRAIN_CANCELLED', message: '[57014] The statement was cancelled.' });
});

test('a cancel that comes before the statement has begun is not lost, and the connection stays', needs, async t => {
  const { connection, state } = await serverOf(t, 'H2;slow'), stop = new AbortController(), began = Date.now();
  const running = connection.run('WAIT', { maxRows: 1, signal: stop.signal }).then(() => assert.fail('It was not cancelled.'), error => error);
  // The driver takes 400 ms to make the statement.
  setTimeout(() => stop.abort(), 100);
  assert.equal((await running).sqlState, '57014');
  assert.ok(Date.now() - began < 5000, 'nobody waited for the connection to be given up');
  assert.equal(state(), 'open auto none');
});

test('H2 writes what was committed before its connection closes, and its process comes to a normal end', needs, async t => {
  driver();
  const log = path.join(folder, 'end.txt'), source = sourceOf(t, 'H2;log=' + log), connection = await source.connect({ autocommit: true });
  await connection.run('INSERT a', { maxRows: 1 });
  await connection.close();
  await source.close();
  assert.deepEqual(fs.readFileSync(log, 'utf8').trim().split('\n'), ['CHECKPOINT SYNC', 'close', 'end']);
});

test('DuckDB: an endless day, one before our era and a moment its driver cannot read', needs, async t => {
  const { connection } = await serverOf(t, 'DuckDB'), [result] = (await connection.run('ENDLESS', { maxRows: 10 })).results;
  assert.deepEqual(result.rows, [['infinity', 'infinity', 'infinity', '-infinity', '-infinity', '-infinity', '0044-03-15 (BC)', '0044-03-15 (BC) 12:00:00.0', '<not readable>']]);
  assert.deepEqual(result.cut, [[0, 8]]);
});

test('a console connects again after its cancelled statement and after a broken line', needs, async t => {
  for (const wait of ['cancel', 'limit', 'break']) {
    const source = sourceOf(t, HSQLDB, 'hsqldb'), service = new LiveConsoleService(source);
    await service.openSession('a', { readOnly: false });
    const running = service.query(wait === 'break' ? 'BREAK' : 'WAIT', { sessionId: 'a', ...(wait === 'limit' && { timeoutMs: 400 }) });
    if (wait === 'cancel') setTimeout(() => void service.cancel('a'), 400);
    const error = await running.then(() => assert.fail('It ended well.'), error => error);
    assert.ok(error.message.includes(ENDED), `${wait}: ${error.message}`);
    assert.equal(service.getSessionState('a').connected, false, wait);
    assert.equal((await service.query('INSERT a', { sessionId: 'a' })).affectedRows, 1, wait);
    assert.equal(service.getSessionState('a').connected, true, wait);
    await service.dispose();
  }
});

test('values come whole or marked, by whichever way the driver has, and in a form that SQL reads', needs, async t => {
  for (const product of ['DuckDB', 'Oracle']) {
    const { connection } = await serverOf(t, product), [result] = (await connection.run('VALUES', { maxRows: 10 })).results;
    const [some, large, long, ...others] = result.rows[0];
    assert.equal(some, '0x0102ff', product);
    assert.deepEqual([large.length, long.length], [2 + 2 * 204800, 204800], product);
    // The year of DuckDB is written as the engine writes it, with no plus before it.
    assert.deepEqual(others, ['0.0000000001', '1500', '1E+999999999', '12:00:00', '12:00:00+00:00', '2026-12-23 12:34:56.789+09:00', '2026-12-23 00:00:00.0', product === 'DuckDB' ? '10000-01-01 00:00:00+00:00' : '+10000-01-01T00:00Z',
      '[1, NULL, [2, 3], 0x0102ff]', '<not readable>'], product);
    assert.deepEqual(result.cut, [[0, 1], [0, 2], [0, 12]], 'the beginnings and what the driver cannot read');
    assert.deepEqual(result.cutSizes, [300 * 1024, 600000, null], 'and how large the whole ones are, by whichever way the driver says it');
    assert.deepEqual(result.rows[1], Array(13).fill(null), product);
  }
});

test('Database Explorer reads the rows of a driver that has no streams and no read-only mode', needs, async () => {
  for (const product of ['DuckDB', 'H2']) {
    const { columns, rows, truncated } = await runJdbc({ javaHome, profile: driver(), credential: { url: 'jdbc:fixture:' + product, user: 'reader', password: 'none' }, operation: 'query', sql: 'SELECT CELLS', maxRows: 10 });
    assert.deepEqual([columns.map(column => column.name), rows, truncated], [['note', 'photo'], [['한글', '0x0102ff'], [null, null]], false], product);
  }
});

test('a UUID that a driver calls bytes is shown as the text a statement takes', needs, async t => {
  const { connection } = await serverOf(t, 'H2'), [result] = (await connection.run('UUIDS', { maxRows: 10 })).results;
  assert.deepEqual([result.columns[0].jdbcType, result.rows], [-2, [['0193f8a2-7c11-7d30-9a4b-2f6e5d1c0b9a'], [null]]]);
});

test('what goes to a file is the whole value, and a value that cannot be read ends the export', needs, async t => {
  const { connection } = await serverOf(t, 'DuckDB');
  await connection.cursor('VALUES');
  await refused(connection.next({ maxRows: 10 }), { sqlState: '0A000', message: 'The driver cannot read the values of the column odd. Leave it out of the query.' });
  await connection.leave();
  assert.equal(connection.state().open, true);
});

test('Firebird: a table with an array shows its other columns', needs, async t => {
  const { connection } = await serverOf(t, 'Firebird'), [result] = (await connection.run('ARRAYS', { maxRows: 10 })).results;
  assert.deepEqual(result.columns.map(column => [column.name, column.jdbcType]), [['ID', 4], ['CELLS', 2003], ['NOTE', 12]]);
  assert.deepEqual([result.rows, result.cut], [[['1', null, 'none'], ['2', '<not readable>', 'some']], [[1, 1]]]);
  await connection.cursor('ARRAYS');
  await refused(connection.next({ maxRows: 1 }).then(() => connection.next({ maxRows: 1 })), { message: 'The driver cannot read the values of the column CELLS. Leave it out of the query.' });
  await connection.leave();
});
