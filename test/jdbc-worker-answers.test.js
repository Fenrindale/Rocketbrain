'use strict';

const assert = require('node:assert/strict');
const childProcess = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const test = require('node:test');
const { inspect } = require('node:util');

// Everything here is the real module but the process of the driver: in place of the JVM a Node script answers what a worker answers,
// chosen by the URL it is given, and leaves files in its folder as a driver does.
const driverProcess = String.raw`
const fs = require('node:fs');
const plain = line => Buffer.from(line ?? '', 'base64').toString();
const say = (mark, ...fields) => process.stdout.write([mark, ...fields.map(field => field === null ? '-' : Buffer.from(field).toString('base64'))].join('\t') + '\n');
const answer = (url, user, password) => {
  fs.writeFileSync('libdriver123.so', Buffer.alloc(4096));
  fs.mkdirSync('native'); fs.writeFileSync('native/driver.log', 'started');
  if (process.env.TEMP) fs.symlinkSync(process.env.TEMP + '/../kept', 'elsewhere', 'junction');
  const how = url.split(/[:/]/).at(-1).split('?')[0];
  if (how === 'refused') say('RBJDBC1\tE', '28P01', '7', 'FATAL: ' + user + ' with ' + password + ' is refused by db.example.test');
  else if (how === 'stateless') say('RBJDBC1\tE', null, '0', 'IO Error: Could not set lock on file "C:/data/shop.duckdb"');
  else if (how === 'no-schema') say('RBJDBC1\tE', 'RB005', '0', null);
  else if (how === 'silent') say('RBJDBC1\tE', '08001', '0', null);
  else if (how.startsWith('secret')) say('RBJDBC1\tE', '08001', '0', 'No suitable driver for ' + url);
  else { say('RBJDBC1\tI', /firebird/.test(url) ? 'Firebird 5.0' : 'Lab', '1.0', 'Lab driver', '1.0', url, 'main', 'upper', '"'); say('RBJDBC1\tT', '', 'main', 'orders', 'TABLE'); process.stdout.write('RBJDBC1\tD\tZmFsc2U=\n'); return true; }
};
let text = '', done = false;
process.stdin.on('data', chunk => {
  text += chunk;
  const lines = text.split('\n');
  if (lines[0] === 'RBLIVE1') {
    if (!done) { done = true; process.stdout.write('RBLIVE1\t0\tD\n'); }
    for (const line of lines.filter(line => line.split('\t')[1] === 'open')) { const [id, , , url] = line.split('\t'); say('RBLIVE1\t' + id + '\tE', '08004', '40000', 'Refused: ' + plain(url)); process.stdout.write('RBLIVE1\t' + id + '\tD\n'); }
    return;
  }
  const session = lines[0] === 'RBJDBCSESSION1';
  if (!done && lines.length > (session ? 8 : 16)) { done = true; if (!answer(plain(lines[3]), plain(lines[4]), plain(lines[5])) || !session) process.exitCode = 0, process.stdin.destroy(); }
  if (session && lines.includes('close')) process.stdin.destroy();
});
`;

const folder = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'rocketbrain-worker-answers-')), temp = path.join(folder, 'temp'), kept = path.join(folder, 'kept');
const javaHome = path.join(folder, 'jdk'), jar = path.join(folder, 'driver.jar'), script = path.join(folder, 'driver-process.cjs');
for (const directory of [temp, kept, path.join(javaHome, 'bin')]) fs.mkdirSync(directory, { recursive: true });
fs.writeFileSync(path.join(kept, 'of-the-user.txt'), 'kept');
fs.writeFileSync(path.join(javaHome, 'release'), 'JAVA_VERSION="25.0.5"\n');
for (const name of ['java', 'javac']) fs.writeFileSync(path.join(javaHome, 'bin', name + (process.platform === 'win32' ? '.exe' : '')), '');
fs.writeFileSync(script, driverProcess);
for (const name of ['TEMP', 'TMP', 'TMPDIR']) process.env[name] = temp;

const started = [], spawn = childProcess.spawn;
childProcess.spawn = (file, args, options) => { started.push({ file, args, folder: options.cwd }); return spawn(process.execPath, [script], options); };
const { crc32 } = require('../src/java/signature-compiler');
const { examineJdbcDriver, runJdbc, openJdbcSession } = require('../src/db/jdbc');
const { connectionTestDiagnostics, driverDetails } = require('../src/db/connection-test-diagnostics');
const { safeJdbcError } = require('../src/db/jdbc-safe-error');
const { firebirdUrlWithCharacterSet } = require('../src/db/firebird-jdbc-route');
test.after(() => { childProcess.spawn = spawn; fs.rmSync(folder, { recursive: true, force: true }); });

/** A JAR that holds the classes of the drivers by name. */
function writeJar(file, names) {
  const body = [], index = [];
  let at = 0;
  for (const name of names) {
    const title = Buffer.from(name), data = Buffer.from('class'), head = Buffer.alloc(30), entry = Buffer.alloc(46);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt32LE(crc32(data), 14); head.writeUInt32LE(data.length, 18); head.writeUInt32LE(data.length, 22); head.writeUInt16LE(title.length, 26);
    entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt16LE(20, 4); entry.writeUInt16LE(20, 6); entry.writeUInt32LE(crc32(data), 16); entry.writeUInt32LE(data.length, 20); entry.writeUInt32LE(data.length, 24);
    entry.writeUInt16LE(title.length, 28); entry.writeUInt32LE(at, 42);
    body.push(head, title, data); index.push(entry, title); at += 30 + title.length + data.length;
  }
  const size = index.reduce((sum, part) => sum + part.length, 0), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(names.length, 8); end.writeUInt16LE(names.length, 10); end.writeUInt32LE(size, 12); end.writeUInt32LE(at, 16);
  fs.writeFileSync(file, Buffer.concat([...body, ...index, end]));
}
writeJar(jar, ['lab/sql/Driver.class', 'org/firebirdsql/jdbc/FBDriver.class']);

const memento = () => { const values = new Map(); return { values, get: key => structuredClone(values.get(key)), async update(key, value) { values.set(key, structuredClone(value)); } }; };
const left = () => fs.readdirSync(temp);
const credential = (url, password = 'not-shown-here') => ({ url, user: 'reader', password });
const refusal = action => action.then(() => assert.fail('It should not have connected.'), error => error);
const routes = [['one-shot worker', async options => (await runJdbc({ ...options, operation: 'catalog' })).objects], ['session', async options => { const session = await openJdbcSession(options); try { return session.catalog.objects; } finally { await session.close(); } }]];

for (const [name, open] of routes) test(`${name}: what a driver leaves in the folder does not cost the answer, and nothing stays`, async () => {
  const profile = await examineJdbcDriver(jar, 'lab.sql.Driver');
  assert.deepEqual((await open({ javaHome, profile, credential: credential('jdbc:lab:shop') })).map(item => item.name), ['orders']);
  assert.deepEqual(left(), []);
  assert.equal((await refusal(open({ javaHome, profile, credential: credential('jdbc:lab:refused') }))).code, 'ROCKETBRAIN_JDBC_SERVER');
  assert.deepEqual(left(), []);
  assert.equal(fs.readFileSync(path.join(kept, 'of-the-user.txt'), 'utf8'), 'kept', 'a link the driver made is removed, not what it points at');
  assert.ok(started.at(-1).args.includes('-Duser.language=en'), 'drivers write their messages in English');
  assert.ok(started.at(-1).folder.startsWith(temp + path.sep));
});

for (const [name, open] of routes) test(`${name}: the window gets the sentence of the engine, the error itself does not carry it`, async () => {
  const profile = await examineJdbcDriver(jar, 'lab.sql.Driver');
  const fails = (url, password) => refusal(open({ javaHome, profile, credential: credential(url, password) }));
  const window = error => { const { message } = connectionTestDiagnostics(error, 'h2', { host: '127.0.0.1', port: 9092 }); assert.equal(safeJdbcError(error), message); return message; };
  const refused = await fails('jdbc:lab:refused');
  assert.equal(window(refused), '[28P01][7] FATAL: reader with *** is refused by db.example.test');
  assert.equal(refused.message, 'The JDBC operation failed (SQLSTATE 28P01).');
  assert.doesNotMatch(inspect(refused, { showHidden: true, depth: 9 }) + JSON.stringify(refused), /db\.example\.test|reader/u, 'a log that takes the error gets no host and no user');

  // A driver without SQLSTATE, as DuckDB's, was started all the same.
  const stateless = await fails('jdbc:lab:stateless');
  assert.equal(stateless.code, 'ROCKETBRAIN_JDBC_SERVER');
  assert.equal(window(stateless), 'IO Error: Could not set lock on file "C:/data/shop.duckdb"');
  assert.equal(window(await fails('jdbc:lab:silent')), 'The JDBC operation failed (SQLSTATE 08001).');

  assert.match(window(await fails('jdbc:lab:no-schema')), /^The server did not open the database and the schema of this data source\. Check that the schema exists/u);
  assert.equal(window(await fails('jdbc:lab:refused', 'a-b.c*(d)')), '[28P01][7] FATAL: reader with *** is refused by db.example.test');
  assert.equal(window(await fails('jdbc:lab:refused', 're')), '[28P01][7] FATAL: reader with *** is refused by db.example.test', 'a short password is not looked for inside words');
  assert.equal(window(await fails('jdbc:lab:refused', '')), '[28P01][7] FATAL: reader with  is refused by db.example.test');
  assert.equal(window(await fails('jdbc:lab://localhost/shop?password=hunter2&mode=x:secret')), 'The JDBC operation failed (SQLSTATE 08001).', 'a URL that holds a secret is not repeated');
});

test('Data Sources and Drivers shows the sentence for a driver the user added, in Test of the driver and of the source', async t => {
  const { createJdbcProfiles } = require('../src/db/jdbc-profiles');
  const { createCustomJdbcSourceAdapter } = require('../src/db/custom-jdbc-source-adapter');
  const { createCustomDriverDialogAdapter } = require('../src/db/custom-driver-dialog-adapter');
  const { createDataSourceDialogSession } = require('../src/db/data-source-dialog-session');
  const state = memento(), api = createJdbcProfiles({ state, isTrusted: () => true, getJavaHome: () => javaHome });
  t.after(() => api.dispose());
  const drivers = createCustomDriverDialogAdapter(api, { approve: async () => true }), sources = createCustomJdbcSourceAdapter({ state, driverApi: api });
  const driver = await drivers.save({ profile: { name: 'Lab', driverClass: 'lab.sql.Driver', jar, libraries: [], user: 'reader', urlTemplate: 'jdbc:lab:' } });
  const manager = { list: () => [], async test() { assert.fail('not a MySQL source'); }, async save() {}, async remove() {} };
  const dialog = createDataSourceDialogSession(manager, { driverAdapter: drivers, customJdbcAdapter: sources });
  await dialog.dispatch({ action: 'addCustomSource', driverId: driver.id });
  const testSource = async url => { await dialog.dispatch({ action: 'edit', values: { name: 'Shop', jdbcUrl: url, user: 'reader' } }); return (await dialog.dispatch({ action: 'test', password: 'not-shown-here' })).selected; };
  const refused = await testSource('jdbc:lab:refused');
  assert.deepEqual(refused.test, { ok: false, diagnostics: { dbms: 'JDBC', code: 'ROCKETBRAIN_JDBC_SERVER', sqlState: '28P01', message: '[28P01][7] FATAL: reader with *** is refused by db.example.test' } });
  assert.equal((await testSource('jdbc:lab:stateless')).test.diagnostics.message, 'IO Error: Could not set lock on file "C:/data/shop.duckdb"');
  assert.deepEqual((await testSource('jdbc:lab:shop')).test, { ok: true, database: 'jdbc:lab:shop', serverVersion: '1.0' });
  await dialog.dispatch({ action: 'driverSelect', id: driver.id });
  const view = await dialog.dispatch({ action: 'driverTest', url: 'jdbc:lab:refused', user: 'reader', password: 'not-shown-here' });
  assert.equal(view.selectedDriver.test.problem.message, '[28P01][7] FATAL: reader with *** is refused by db.example.test');
  assert.doesNotMatch(JSON.stringify([...state.values]), /db\.example\.test|not-shown-here/u);
  assert.deepEqual(left(), []);
});

test('Firebird connects with UTF8 for Test, Database Explorer and the consoles, and the window shows the URL as it was', async t => {
  const { createFirebirdDialogAdapter, driverClass } = require('../src/db/firebird-dialog-adapter');
  const { startJdbcProcess } = require('../src/db/live/jdbc-process');
  const approved = [], adapter = createFirebirdDialogAdapter({ state: memento(), getJavaHome: () => javaHome, approve: async () => true, approveSource: async source => { approved.push(source.endpoint); return true; } });
  t.after(() => adapter.dispose());
  const profile = { id: randomUUID(), name: 'Firebird', host: '127.0.0.1', port: 3050, database: 'fixture', user: 'SYSDBA', jar, connectionType: 'default' };
  // The stand-in names the URL it was started with as the catalog.
  assert.equal((await adapter.test({ profile, password: 'x' })).database, 'jdbc:firebird://127.0.0.1:3050/fixture?encoding=UTF8');
  assert.deepEqual(approved, ['jdbc:firebird://127.0.0.1:3050/fixture']);
  const saved = await adapter.save({ profile });
  assert.equal((await adapter.openSaved({ id: saved.id, revision: saved.revision, password: 'x' })).connection.catalog, 'jdbc:firebird://127.0.0.1:3050/fixture?encoding=UTF8');
  const route = adapter.consoleRoute({ id: saved.id, revision: saved.revision });
  const consoles = await startJdbcProcess({ javaHome, profile: await examineJdbcDriver(jar, driverClass) });
  try {
    const error = await refusal(consoles.connect({ credential: route.credential }));
    assert.equal(error.message, 'Refused: jdbc:firebird://127.0.0.1:3050/fixture?encoding=UTF8');
    // A console process says it all in its error. Derby is tested through such a process.
    assert.equal(connectionTestDiagnostics(error, 'derby').message, '[08004][40000] Refused: jdbc:firebird://127.0.0.1:3050/fixture?encoding=UTF8');
  } finally { await consoles.close(); }
});

test('Derby and Firebird say in the window what is wrong, in Test Connection and in Apply, and what the driver answered', async t => {
  const { createDerbyDialogAdapter } = require('../src/db/derby-dialog-adapter'), { createFirebirdDialogAdapter } = require('../src/db/firebird-dialog-adapter');
  const { createDataSourceDialogSession } = require('../src/db/data-source-dialog-session');
  const manager = { list: () => [], async test() { assert.fail('not a MySQL source'); }, async save() {}, async remove() {} }, common = { state: memento(), getJavaHome: () => javaHome, approve: async () => true, approveSource: async () => true };
  const derbyAdapter = createDerbyDialogAdapter(common), firebirdAdapter = createFirebirdDialogAdapter(common);
  t.after(() => { derbyAdapter.dispose(); firebirdAdapter.dispose(); });
  const told = async (dialog, values) => {
    await dialog.dispatch({ action: 'edit', values });
    return [(await dialog.dispatch({ action: 'test', password: 'not-shown-here' })).selected.test.diagnostics.message, (await dialog.dispatch({ action: 'apply' })).problem?.message];
  };
  const derby = createDataSourceDialogSession(manager, { engine: 'Apache Derby', derbyAdapter }), firebird = createDataSourceDialogSession(manager, { engine: 'Firebird', firebirdAdapter });
  assert.deepEqual(new Set(await told(derby, { user: 'APP', path: kept, jar })), new Set(['Enter a Derby data source name, user, and the local derbytools.jar.']));
  assert.deepEqual(new Set(await told(firebird, { database: 'no;alias', user: 'reader', jar })), new Set(['Enter the Firebird database as an alias or as its full path on the server, without "?" and ";" and without a blank at its beginning or end.']));
  assert.equal((await told(firebird, { database: 'refused', user: 'reader', jar }))[0], '[28P01][7] FATAL: reader with *** is refused by db.example.test');
});

test('a character set the user wrote stays, and only Firebird gets one', () => {
  for (const url of ['jdbc:firebirdsql://h/d?encoding=WIN1252', 'jdbc:firebird://h/d?charSet=Cp1252', 'jdbc:firebirdsql://h/d?user=a&lc_ctype=NONE', 'jdbc:firebirdsql://h/d?a=b;isc_dpb_lc_ctype=UTF8',
    'jdbc:postgresql://127.0.0.1:5432/shop', 'jdbc:h2:mem:firebird', 'jdbc:duckdb:C:/data/shop.duckdb']) assert.equal(firebirdUrlWithCharacterSet(url), url);
  assert.equal(firebirdUrlWithCharacterSet('jdbc:firebirdsql://h/d'), 'jdbc:firebirdsql://h/d?encoding=UTF8');
  assert.equal(firebirdUrlWithCharacterSet('jdbc:firebirdsql:embedded:C:/encoding=/d.fdb?wireCrypt=REQUIRED'), 'jdbc:firebirdsql:embedded:C:/encoding=/d.fdb?wireCrypt=REQUIRED&encoding=UTF8');
  const once = firebirdUrlWithCharacterSet('jdbc:firebird://h/d?');
  assert.equal(once, 'jdbc:firebird://h/d?encoding=UTF8');
  assert.equal(firebirdUrlWithCharacterSet(once), once);
});

test('the states of every engine reach the window, a time limit and a refused field are named', () => {
  for (const state of ['S1000', 'XJ040', 'F0000', '90067', '28P01']) assert.equal(driverDetails({ sqlState: state }).sqlState, state);
  for (const state of ['private', '08 01', 'xj040', '', null]) assert.equal(driverDetails({ sqlState: state }).sqlState, undefined);
  assert.equal(connectionTestDiagnostics(Object.assign(Error('raw'), { code: 'ROCKETBRAIN_JDBC_TIMEOUT' }), 'h2').message, 'The JDBC operation reached its time limit.');
  assert.equal(connectionTestDiagnostics(Object.assign(Error('raw text'), { code: 'ELSEWHERE' }), 'h2').message, 'The connection test failed. Review the connection settings.');
  const { firebirdProfile } = require('../src/db/firebird-jdbc-route');
  let refused; try { firebirdProfile({}); } catch (error) { refused = error; }
  assert.match(connectionTestDiagnostics(refused, 'firebird').message, /^Enter a Firebird host, port/u);
});

test('every worker answers a failure with the sentence of the engine', () => {
  for (const source of [require('../src/db/jdbc-worker-source.json'), require('../src/db/jdbc-session-worker-source')]) {
    // Only the method that reads the whole failure writes this line.
    assert.equal(source.match(/emit\("E"/gu).length, 1);
    assert.match(source, /emit\("E", state, number, /u);
    assert.match(source, /catch \(Exception \| LinkageError error\) \{\s+(?:try \{ )?failed\(error\);/u);
  }
});
