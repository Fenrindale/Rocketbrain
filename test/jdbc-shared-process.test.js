'use strict';

// All consoles and tables of a JDBC data source share one driver process, and Database Explorer joins it. What one of them does must not take the
// uncommitted changes of another, and nobody may lose a transaction without being told. The stand-ins are the child process, the start of it, and,
// for the real worker, a driver that does not stop its statements.

const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createLineProcess, failure } = require('../src/db/live/process-lines');
const { createJdbcSource, createJdbcSources } = require('../src/db/live/jdbc-source');
const { startJdbcProcess } = require('../src/db/live/jdbc-process');
const { LiveConsoleService } = require('../src/db/live/console-service');
const { createJdbcProfiles, customDriverRevision } = require('../src/db/jdbc-profiles');
const { engineSentenceOf, withEngineSentence } = require('../src/db/jdbc-safe-error');

const turn = (ms = 0) => new Promise(resolve => setTimeout(resolve, ms));
const refusal = work => work.then(() => assert.fail('It was not refused.'), error => error);

// The requests of a child process.

/** A child that answers only when the test says so. `events` keeps what it was asked, and what was told of its end, in order. */
function lineProcess(options = {}) {
  const events = [], child = Object.assign(new EventEmitter(), { stdin: Object.assign(new EventEmitter(), { write() {}, end() {} }), stdout: Object.assign(new EventEmitter(), { setEncoding() {} }),
    kill() { events.push('killed'); setImmediate(() => child.emit('close')); } });
  const lines = createLineProcess(child, { cancelGraceMs: 20, abortGraceMs: 20, bye() { child.emit('close'); },
    read(line) { const { id, error, ...more } = JSON.parse(line); return [id, answer => { Object.assign(answer, more, error && { error: Object.assign(Error(error.message), error) }); return true; }]; },
    write: (target, id, message) => events.push(`write ${message}`), cancel: (target, id, message) => events.push(`cancel ${message}`), onStop: error => events.push(`told ${error.message}`),
    ...options.connections && { abort: (target, id, message) => events.push(`abort ${message}`), giveUp: (id, message) => { events.push(`give up ${message}`); return options.givesUp; }, innocent: () => failure('SHARED', 'It was another one.') } });
  return { ...lines, events, say: answer => child.stdout.emit('data', JSON.stringify(answer) + '\n') };
}

test('a cancelled request that goes on loses its own connection first, and the others go on', async () => {
  const own = lineProcess({ connections: true }), stop = new AbortController();
  const one = refusal(own.request('one', { signal: stop.signal })), two = own.request('two');
  stop.abort(); await turn(30);
  assert.deepEqual(own.events, ['write one', 'write two', 'cancel one', 'abort one']);
  own.say({ id: 1, error: { message: 'connection exception: closed', sessionState: { open: false } } });
  const error = await one;
  assert.deepEqual([error.code, error.message, error.sessionState], ['ROCKETBRAIN_CANCELLED', 'The statement was cancelled. The connection was closed.', { open: false }]);
  await turn(40);
  own.say({ id: 2, rows: 3 });
  assert.equal((await two).rows, 3);
  assert.equal(own.closed(), false);
  assert.ok(!own.events.includes('killed'));
});

test('a statement that ends by its cancel keeps the words of the database', async () => {
  const own = lineProcess({ connections: true }), stop = new AbortController(), one = refusal(own.request('one', { signal: stop.signal }));
  stop.abort(); own.say({ id: 1, error: { message: 'canceling statement due to user request', sessionState: { open: true } } });
  assert.equal((await one).message, 'canceling statement due to user request');
  await turn(50);
  assert.deepEqual(own.events, ['write one', 'cancel one']);
});

test('a request that nothing ends is left to itself when that does no harm, and its late answer is still heard', async () => {
  const own = lineProcess({ connections: true, givesUp: 'It still works.' }), stop = new AbortController(), late = [];
  const one = refusal(own.request('one', { signal: stop.signal, late: answer => late.push(answer) })), two = own.request('two');
  stop.abort();
  assert.equal((await one).message, 'The statement was cancelled. The connection was closed. It still works.');
  own.say({ id: 1, rows: 1 }); own.say({ id: 1, rows: 1 }); own.say({ id: 2, rows: 2 });
  assert.deepEqual([late, (await two).rows, own.closed()], [[{ rows: 1 }], 2, false]);
  assert.ok(!own.events.includes('killed'));
});

test('before the process is stopped all others are told, each with its own reason', async () => {
  const own = lineProcess({ connections: true, givesUp: false }), stop = new AbortController();
  const one = refusal(own.request('one', { signal: stop.signal })), two = refusal(own.request('two'));
  stop.abort();
  assert.deepEqual([(await one).message, (await two).message], ['The statement was cancelled. The connection was closed.', 'It was another one.']);
  assert.deepEqual(own.events.slice(-3), ['give up one', 'told It was another one.', 'killed']);
  assert.equal((await refusal(own.request('three'))).message, 'It was another one.');
});

test('a time limit goes the way of a cancel and does not stop the process at once', async () => {
  const own = lineProcess({ connections: true }), one = refusal(own.request('one', { timeoutMs: 10 }));
  await turn(20);
  own.say({ id: 1, error: { message: 'canceling statement due to user request', sessionState: { open: true } } });
  const error = await one;
  assert.deepEqual([error.code, error.message, error.sessionState], ['ROCKETBRAIN_TIMEOUT', 'The database did not answer in time.', { open: true }]);
  await turn(50);
  assert.deepEqual([own.events, own.closed()], [['write one', 'cancel one'], false]);
});

test('a process with one connection is stopped after the first grace time', async () => {
  const own = lineProcess(), stop = new AbortController(), one = refusal(own.request('one', { signal: stop.signal }));
  stop.abort();
  assert.equal((await one).message, 'The statement was cancelled. The connection was closed.');
  assert.deepEqual(own.events, ['write one', 'cancel one', 'told The statement was cancelled. The connection was closed.', 'killed']);
});

// The sources, with a stand-in for the start of the process.

const route = (url, more) => ({ profile: { jar: 'driver.jar', sha256: 'a'.repeat(64) }, credential: { url, user: 'reader', password: 'none' }, ...more });
/** Processes that are not there: `made` keeps them, `answer` is what their connections run, and `endMs` how long their end takes. */
function processes({ answer = {}, endMs = 0, refuses } = {}) {
  const made = [], events = [];
  const start = async ({ profile }) => {
    let resolve; const own = { profile, options: [], connections: [], isClosed: false, ended: new Promise(done => { resolve = done; }) };
    made.push(own); events.push('start');
    return Object.assign(own, { closed: () => own.isClosed, count: () => own.connections.length,
      async connect(options) {
        const error = refuses?.(options.credential ?? {}, made.indexOf(own)); if (error) throw error;
        own.options.push(options); events.push('connect');
        const connection = { isLost: false, state: () => ({ open: !connection.isLost, autocommit: options.autocommit }), closed: () => connection.isLost, onLost() {}, async close() { own.connections.splice(own.connections.indexOf(connection), 1); },
          report: async ({ operation }) => ({ operation, by: made.indexOf(own) }), run: async (sql, more) => { own.ran = [sql, more]; return answer; } };
        own.connections.push(connection);
        return connection;
      },
      async close() { own.isClosed = true; await turn(endMs); events.push('gone'); resolve(); } });
  };
  return { made, events, start };
}

test('consoles that are made before one of them connects share a process', async () => {
  const { made, start } = processes(), sources = createJdbcSources({ getJavaHome: () => 'java', start }), about = route('jdbc:derby:C:/data/shop');
  const one = sources.source({ engine: 'derby', database: 'APP', ...about }), two = sources.source({ engine: 'custom-jdbc', dialect: 'derby', database: 'SHOP', ...about });
  await Promise.all([one.connect({ autocommit: true }), two.connect({ autocommit: true })]);
  assert.deepEqual([made.length, made[0].connections.length], [1, 2], 'the file of an embedded database takes one process only');
  assert.deepEqual([one.engine, one.database, two.engine, two.database], ['derby', 'APP', 'custom-jdbc', 'SHOP']);
  await sources.dispose();
});

test('a driver that was approved again is used by the next process', async () => {
  const { made, start } = processes(), sources = createJdbcSources({ getJavaHome: () => 'java', start }), about = route('jdbc:h2:tcp://localhost/shop');
  const first = await sources.source({ engine: 'h2', ...about }).connect({ autocommit: true });
  await first.close();
  await sources.source({ engine: 'h2', ...about, profile: { ...about.profile, jar: 'newer.jar' } }).connect({ autocommit: true });
  assert.deepEqual(made.map(item => item.profile.jar), ['driver.jar', 'newer.jar']);
  await sources.dispose();
});

test('two drivers approved for the same endpoint and login keep separate processes for consoles and Explorer', async t => {
  const { made, start } = processes(), sources = createJdbcSources({ getJavaHome: () => 'java', start,
    read: async () => assert.fail('a matching process was already open') });
  t.after(() => sources.dispose());
  const first = route('jdbc:postgresql://localhost/shop');
  const second = { ...first, profile: { ...first.profile, libraries: [{ sha256: 'c'.repeat(64) }] } };
  const consoles = [first, second].map(options => sources.source({ engine: 'custom-jdbc', ...options }));
  const one = await consoles[0].connect({}), two = await consoles[1].connect({});
  assert.equal(made.length, 2);
  for (const [index, about] of [first, second].entries()) {
    assert.deepEqual(await sources.run({ ...about, operation: 'catalog' }), { operation: 'catalog', by: index });
  }
  await two.close();
  assert.equal(made[0].isClosed, false);
  assert.equal(made[1].isClosed, true);
  await one.close();
});

for (const [url, isWaiting] of [['jdbc:h2:tcp://localhost/shop;IFEXISTS=TRUE;ACCESS_MODE_DATA=r', true], ['jdbc:h2:~/shop;ACCESS_MODE_DATA=r', true], ['jdbc:duckdb:C:/data/shop.duckdb', true],
  ['jdbc:hsqldb:file:C:/data/shop;readonly=true', true], ['jdbc:h2:mem:shop', false], ['jdbc:duckdb:', false], ['jdbc:duckdb::memory:', false], ['jdbc:hsqldb:hsql://localhost/shop', false], ['jdbc:postgresql://localhost/shop', false]]) {
  test(`a console ${isWaiting ? 'connects after' : 'does not wait for'} what Database Explorer reads just now: ${url}`, async () => {
    const { events, start } = processes(); let finish;
    const read = () => new Promise(resolve => { finish = () => { events.push('read'); resolve({ objects: [] }); }; });
    const sources = createJdbcSources({ getJavaHome: () => 'java', start, read }), about = route(url);
    const reading = sources.run({ ...about, operation: 'catalog' }); await turn();
    const connecting = sources.source({ engine: 'custom-jdbc', ...about }).connect({ autocommit: true }); await turn(10);
    assert.deepEqual(events, isWaiting ? ['start'] : ['start', 'connect']);
    finish(); await Promise.all([reading, connecting]);
    assert.deepEqual(events, isWaiting ? ['start', 'read', 'connect'] : ['start', 'connect', 'read']);
    await sources.dispose();
  });
}

test('a console that waits for Database Explorer can be cancelled', async () => {
  const { made, start } = processes(), sources = createJdbcSources({ getJavaHome: () => 'java', start, read: () => new Promise(() => {}) }), about = route('jdbc:h2:file:C:/data/shop;ACCESS_MODE_DATA=r');
  void sources.run({ ...about, operation: 'catalog' }); await turn();
  const stop = new AbortController(), connecting = refusal(sources.source({ engine: 'h2', ...about }).connect({ autocommit: true, signal: stop.signal }));
  await turn(); stop.abort();
  assert.equal((await connecting).code, 'ROCKETBRAIN_CANCELLED');
  assert.deepEqual([made.length, made[0].isClosed, made[0].options.length], [1, true, 0]);
});

test('Database Explorer reads after the process of the last console has left the file', async () => {
  const { events, start } = processes({ endMs: 20 }), sources = createJdbcSources({ getJavaHome: () => 'java', start, read: async () => { events.push('read'); return 'alone'; } }), about = route('jdbc:duckdb:C:/data/shop.duckdb');
  const connection = await sources.source({ engine: 'duckdb', ...about }).connect({ autocommit: true });
  assert.deepEqual(await sources.run({ ...about, operation: 'catalog' }), { operation: 'catalog', by: 0 }, 'an open console is joined');
  const closing = connection.close(); await turn();
  assert.equal(await sources.run({ ...about, operation: 'catalog' }), 'alone');
  await closing;
  assert.deepEqual(events.slice(-2), ['gone', 'read']);
});

test('Test Connection asks the process that has the file open, unless another driver is tested', async () => {
  const id = '11111111-1111-4111-8111-111111111111', newer = '22222222-2222-4222-8222-222222222222', url = 'jdbc:duckdb:C:/data/shop.duckdb';
  const version = (own, name, sha) => ({ id: own, name, driverClass: 'org.fixture.Driver', jar: path.resolve(name + '.jar'), sha256: sha.repeat(64), size: 1024, libraries: [] });
  const saved = { version: 2, profiles: [{ id, name: 'Fixture driver', selectedVersion: id, versions: [version(id, 'first', 'a'), version(newer, 'second', 'b')], user: '' }] };
  const alone = [], { start } = processes(), sources = createJdbcSources({ getJavaHome: () => 'java', start, read: async ({ profile }) => { alone.push(profile.sha256[0]); return { connection: {}, objects: [], by: 'itself' }; } });
  const profiles = createJdbcProfiles({ state: { get: () => structuredClone(saved), update: async () => {} }, isTrusted: () => true, getJavaHome: () => 'java', read: sources.run }), input = { url, user: '', password: '' };
  assert.equal((await profiles.testSaved(id, input)).by, 'itself');
  await profiles.open(id, input);
  const console = await sources.source({ engine: 'custom-jdbc', dialect: 'duckdb', ...profiles.consoleRoute() }).connect({ autocommit: true });
  alone.length = 0;
  assert.deepEqual(await profiles.testSaved(id, input), { operation: 'catalog', by: 0 });
  // The file is refused to it then, and that is told. The driver that is open cannot say anything about this one.
  assert.equal((await profiles.testApprovedVersion(id, newer, input, { expectedRevision: customDriverRevision(profiles.list()[0]) })).by, 'itself');
  assert.deepEqual(alone, ['b']);
  await console.close();
  await sources.dispose();
});

test('another password for a file that a console holds is tried by the process that has it', async () => {
  const wrong = Object.assign(Error('The JDBC operation failed (SQLSTATE 28000).'), { code: 'ROCKETBRAIN_JDBC_SERVER', sqlState: '28000' }), url = 'jdbc:h2:file:C:/data/Shop';
  const alone = [], { made, start } = processes({ refuses: at => at.password === 'wrong' && wrong }), sources = createJdbcSources({ getJavaHome: () => 'java', start, read: async ({ credential }) => {
    alone.push(credential.url);
    // What the engine says stands beside the message of the program.
    throw withEngineSentence(Object.assign(Error('The JDBC operation failed (SQLSTATE 90020).'), { code: 'ROCKETBRAIN_JDBC_SERVER' }), '[90020][90020] Database may be already in use');
  } }), about = route(url);
  const tryOut = (credential, more) => sources.run({ ...about, credential: { ...about.credential, ...credential }, operation: 'catalog', own: true, ...more });
  assert.equal(engineSentenceOf(await refusal(tryOut({ password: 'wrong' }))), '[90020][90020] Database may be already in use', 'without a console the words of the engine are all there is to say');
  const console = await sources.source({ engine: 'h2', ...about }).connect({ autocommit: true });
  assert.equal(await refusal(tryOut({ password: 'wrong' })), wrong);
  // The same file with another option of the URL, or in other letters.
  assert.deepEqual(await tryOut({ url: 'jdbc:h2:file:C:/data/shop;TRACE_LEVEL_FILE=0' }), { operation: 'catalog', by: 0 });
  assert.deepEqual([made.length, made[0].connections.length, alone.length], [1, 1, 1], 'nothing stays open, and no other process was asked');
  // Another driver has to answer for itself, and is refused the file.
  const other = await refusal(tryOut({}, { profile: { jar: 'other.jar', sha256: 'b'.repeat(64) } }));
  assert.equal(engineSentenceOf(other), '[90020][90020] Database may be already in use\nA console or a table of this program has the database open.');
  await console.close();
  await sources.dispose();
});

test('Database Explorer does not ask the driver of DuckDB for a read-only connection, and reads the rows of a table beside a console', async () => {
  const column = { name: 'id', jdbcType: 4, typeName: 'INTEGER', nullable: 0, precision: 10, scale: 0, more: 'not told' };
  const answer = { results: [{ columns: [column], rows: [['1'], ['2']], truncated: true }] }, { made, start } = processes({ answer });
  const sources = createJdbcSources({ getJavaHome: () => 'java', start, read: () => assert.fail('a second process could not open the file') }), about = route('jdbc:duckdb:C:/data/shop.duckdb');
  await sources.source({ engine: 'custom-jdbc', ...about }).connect({ autocommit: true });
  await sources.run({ ...about, operation: 'describe' });
  const { more, ...shown } = column;
  assert.deepEqual(await sources.run({ ...about, operation: 'query', sql: 'SELECT * FROM shop', maxRows: 2 }), { columns: [shown], rows: [['1'], ['2']], truncated: true });
  assert.equal(made[0].ran[1].maxRows, 2);
  assert.deepEqual([made[0].options.map(item => Boolean(item.readOnly)), made[0].connections.length], [[false, false, false], 1]);
  answer.results[0].cut = [[0, 0]];
  assert.equal((await refusal(sources.run({ ...about, operation: 'query', sql: 'SELECT * FROM shop' }))).code, 'ROCKETBRAIN_JDBC_LIMIT');
  await sources.dispose();
});

test('a new process waits until the stopped one has left its file', async () => {
  const { made, events, start } = processes({ endMs: 20 }), source = createJdbcSource({ ...route('jdbc:derby:C:/data/shop'), getJavaHome: () => 'java', start });
  await source.connect({ autocommit: true });
  void made[0].close();
  await Promise.all([source.connect({ autocommit: true }), source.connect({ autocommit: true })]);
  assert.deepEqual([made.length, events], [2, ['start', 'connect', 'gone', 'start', 'connect', 'connect']]);
  await source.close();
});

test('a connection that was ended does not keep the process after the others are closed', async () => {
  const { made, start } = processes(), source = createJdbcSource({ ...route('jdbc:derby:C:/data/shop'), getJavaHome: () => 'java', start });
  await source.connect({ autocommit: true });
  made[0].connections[0].isLost = true;
  const next = await source.connect({ autocommit: true });
  assert.equal(source.running(), true);
  await next.close();
  assert.deepEqual([source.running(), made[0].isClosed], [false, true]);
});

test('the Derby connection of Database Explorer comes back after it was ended', async () => {
  const { made, start } = processes(), sources = createJdbcSources({ getJavaHome: () => 'java', start }), session = await sources.openSession(route('jdbc:derby:C:/data/shop'));
  made[0].connections[0].isLost = true;
  const answers = await Promise.all([session.run({ operation: 'describe' }), session.run({ operation: 'definition' })]);
  assert.deepEqual([answers.map(item => item.operation), made[0].options.length], [['describe', 'definition'], 2]);
  await session.close();
  assert.equal(made[0].isClosed, true);
});

test('the Derby connection of Database Explorer that is closed while it comes back ends that connect', async () => {
  const { made, start } = processes(), sources = createJdbcSources({ getJavaHome: () => 'java', start }), session = await sources.openSession(route('jdbc:derby:C:/data/shop'));
  let asked;
  made[0].connect = ({ signal }) => new Promise((_resolve, reject) => { asked = true; signal?.addEventListener('abort', () => reject(failure('ROCKETBRAIN_CANCELLED', 'It was cancelled.')), { once: true }); });
  made[0].connections[0].isLost = true;
  const reading = refusal(session.run({ operation: 'describe' }));
  for (let tries = 0; !asked && tries < 100; tries++) await turn();
  assert.equal(await Promise.race([session.close().then(() => 'closed'), turn(2000).then(() => 'still waiting')]), 'closed');
  assert.deepEqual([(await reading).code, made[0].isClosed], ['ROCKETBRAIN_CANCELLED', true]);
});

// The real worker and its process, with a driver whose statements do not stop. They need JDK 25.

const javaHome = process.env.ROCKETBRAIN_TEST_JAVA_HOME || process.env.ROCKETBRAIN_JDBC_JAVA_HOME, needs = { skip: !javaHome, timeout: 60000 };
const SHARED = 'The connection was closed, because a statement of another console or table of this data source could not be stopped.';
let folder;
function driver() {
  if (!folder) {
    folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-stubborn-driver-'));
    const tool = name => path.join(javaHome, 'bin', process.platform === 'win32' ? name + '.exe' : name), classes = path.join(folder, 'classes');
    execFileSync(tool('javac'), ['-encoding', 'UTF-8', '-d', classes, path.join(__dirname, 'fixtures', 'stubborn-jdbc-driver', 'StubbornDriver.java')], { windowsHide: true });
    execFileSync(tool('jar'), ['--create', '--file', path.join(folder, 'driver.jar'), '-C', classes, '.'], { windowsHide: true });
  }
  const jar = path.join(folder, 'driver.jar');
  return { jar, sha256: createHash('sha256').update(fs.readFileSync(jar)).digest('hex'), driverClass: 'fixture.StubbornDriver', libraries: [] };
}
test.after(() => { if (folder) fs.rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });

/** Consoles of one data source: `console(id)` connects one, whose `told` says how often its state was reported and `run` gives the first value. */
async function stubborn(t, product, dialect = 'generic') {
  let ended = 0;
  const source = createJdbcSource({ engine: dialect, dialect, profile: driver(), credential: { url: 'jdbc:stubborn:' + product, user: 'reader', password: 'none' }, getJavaHome: () => javaHome,
    start: options => startJdbcProcess({ ...options, cancelGraceMs: 300, abortGraceMs: 700, onExit: () => { ended++; } }) });
  t.after(() => source.close());
  const console = async (id, autocommit = true) => {
    const own = { told: 0 }, service = new LiveConsoleService({ ...source, close: async () => {} }, { reportSession: () => { own.told++; own.seen = service.getSessionState?.(id); } });
    await service.openSession(id, { readOnly: false });
    if (!autocommit) await service.setAutocommit(false, { sessionId: id });
    return Object.assign(own, { state: () => service.getSessionState(id), cancel: () => service.cancel(id), commit: () => service.commit({ sessionId: id }),
      run: async sql => { const answer = await service.query(sql, { sessionId: id, allowUnboundedDml: true }); return answer.rows[0]?.[0] ?? answer.affectedRows; } });
  };
  return { source, console, ended: () => ended };
}
/** Cancels what a console runs, and answers with its error. */
async function cancelled(console, sql) { const running = refusal(console.run(sql)); await turn(400); await console.cancel(); return running; }

test('Derby: a cancelled statement ends its own connection, and the transaction of another console is kept', needs, async t => {
  const { console, ended } = await stubborn(t, 'Apache Derby', 'derby'), one = await console('one', false), two = await console('two');
  await one.run('INSERT mine');
  assert.equal((await cancelled(two, 'UPDATE wait')).message, 'The statement was cancelled. The connection was closed.');
  assert.deepEqual([one.state().connected, one.state().inTransaction, two.state().connected, ended()], [true, true, false, 0]);
  assert.equal(await one.run('SELECT rows'), 'mine');
  await one.commit();
  assert.equal(await two.run('SELECT rows'), 'mine', 'the next statement connects again, and the cancelled one changed nothing');
  assert.equal(ended(), 0);
});

for (const [sql, autocommit, why] of [['SELECT wait', true, 'it only reads'], ['UPDATE wait', false, 'its transaction is taken back'], ['UPDATE wait', true, 'the worker gave it a transaction of its own']]) {
  test(`${sql} that nothing stops is left to itself because ${why}`, needs, async t => {
    const { console, ended } = await stubborn(t, 'HSQL Database Engine', 'hsqldb'), one = await console('one', false), two = await console('two', autocommit);
    await one.run('INSERT mine');
    assert.match((await cancelled(two, sql)).message, /The connection was closed\. The database still works on the statement, but nothing of it will be kept\./u);
    assert.deepEqual([one.state().connected, one.state().inTransaction, two.state().connected, ended()], [true, true, false, 0]);
    await one.commit();
    await one.run('SELECT release'); await turn(300);
    assert.equal(await two.run('SELECT rows'), 'mine', 'nothing of the cancelled statement came later');
    assert.equal(ended(), 0);
  });
}

test('a statement that nothing stops and that would be kept takes no uncommitted changes of another console with it, and its user is told', needs, async t => {
  const { console, ended } = await stubborn(t, 'HSQL Database Engine', 'hsqldb'), one = await console('one', false), two = await console('two');
  await one.run('INSERT mine');
  assert.equal((await cancelled(two, 'UPDATE wait; COMMIT')).message, 'The statement was cancelled. The connection was closed. The database will still carry it out. It could only be stopped together with the changes of another console or table that are not committed yet.');
  assert.deepEqual([one.state().connected, one.state().inTransaction, two.state().connected, ended()], [true, true, false, 0]);
  await one.commit();
  await one.run('SELECT release'); await turn(300);
  assert.equal(await two.run('SELECT rows'), 'mine,late', 'what was said is what happened');
});

test('the end of the process is told to the other consoles without a question', needs, async t => {
  const { console, ended } = await stubborn(t, 'HSQL Database Engine', 'hsqldb'), one = await console('one'), two = await console('two');
  const told = one.told;
  assert.equal((await cancelled(two, 'UPDATE wait; COMMIT')).message, 'The statement was cancelled. The connection was closed.');
  assert.ok(one.told > told, 'the state is reported without a question');
  assert.deepEqual([one.seen.connected, await one.run('SELECT rows'), ended()], [false, '', 1]);
});

test('a statement that ran beside the one that could not be stopped says why it ended', needs, async t => {
  const { source } = await stubborn(t, 'HSQL Database Engine', 'hsqldb'), one = await source.connect({ autocommit: true }), two = await source.connect({ autocommit: true }), stop = new AbortController(), lost = [];
  one.onLost(error => lost.push(error.message));
  const beside = refusal(one.run('SELECT wait')), running = refusal(two.run('UPDATE wait; COMMIT', { signal: stop.signal }));
  await turn(300); stop.abort(); await running;
  assert.deepEqual([lost, (await beside).message, one.closed(), one.state().open], [[SHARED], SHARED, true, false]);
});

test('a change with a COMMIT behind it is not left to itself, although its connection has a transaction', needs, async t => {
  const { console, ended } = await stubborn(t, 'HSQL Database Engine', 'hsqldb'), one = await console('one'), two = await console('two', false);
  assert.equal((await cancelled(two, 'UPDATE wait; COMMIT')).message, 'The statement was cancelled. The connection was closed.');
  assert.deepEqual([one.state().connected, ended()], [false, 1]);
});

test('a connection that is not made in time does not end the others, and one that is made later is closed', needs, async t => {
  const { source, ended } = await stubborn(t, 'HSQL Database Engine', 'hsqldb'), one = await source.connect({ autocommit: true }), stop = new AbortController();
  const value = async sql => (await one.run(sql, { maxRows: 1 })).results[0].rows[0][0];
  await value('SELECT hold');
  const connecting = refusal(source.connect({ autocommit: true, signal: stop.signal }));
  await turn(300); stop.abort();
  assert.equal((await connecting).code, 'ROCKETBRAIN_CANCELLED');
  assert.equal(await value('SELECT connections'), '1');
  await value('SELECT release'); await turn(500);
  assert.deepEqual([await value('SELECT connections'), ended()], ['1', 0]);
});

test('the folder of the process goes with everything the driver left in it, and the messages of the driver are English', needs, async t => {
  const before = ['TEMP', 'TMP', 'TMPDIR'].map(name => [name, process.env[name]]), profile = driver(), place = fs.mkdtempSync(path.join(folder, 'temp-'));
  t.after(() => { for (const [name, value] of before) if (value === undefined) delete process.env[name]; else process.env[name] = value; });
  for (const [name] of before) process.env[name] = place;
  const own = await startJdbcProcess({ javaHome, profile }), connection = await own.connect({ credential: { url: 'jdbc:stubborn:any', user: 'reader', password: 'none' } });
  const value = async sql => (await connection.run(sql, { maxRows: 1 })).results[0].rows[0][0];
  assert.deepEqual([await value('SELECT language'), await value('SELECT library')], ['en', 'native.bin']);
  assert.equal(fs.readdirSync(place).filter(name => name.startsWith('rocketbrain-console-')).length, 1);
  await own.close();
  assert.deepEqual(fs.readdirSync(place).filter(name => name.startsWith('rocketbrain-console-')), []);
});
