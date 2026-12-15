'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { spawn, execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { once } = require('node:events');
const { randomUUID, createHash } = require('node:crypto');
const { createHSQLDBDialogAdapter } = require('../src/db/hsqldb-dialog-adapter');
const { consoleQuery } = require('./support/live-console');

const runFile = promisify(execFile);
const jar = process.env.ROCKETBRAIN_HSQLDB_TEST_JAR;
const javaHome = process.env.ROCKETBRAIN_HSQLDB_TEST_JAVA_HOME;
const ready = Boolean(jar && javaHome);
const java = () => path.join(javaHome, 'bin', process.platform === 'win32' ? 'java.exe' : 'java');
const state = () => {
  const values = new Map();
  return { get: key => values.get(key), async update(key, value) { values.set(key, structuredClone(value)); } };
};
const adapter = storage => createHSQLDBDialogAdapter({ state: storage, getJavaHome: () => javaHome,
  approve: async () => true, approveSource: async () => true });
const fixtureSource = `import java.sql.*;
class HsqlFixture {
  public static void main(String[] args) throws Exception {
    Class.forName("org.hsqldb.jdbc.JDBCDriver");
    try (Connection c = DriverManager.getConnection("jdbc:hsqldb:file:" + args[0], "SA", "");
         Statement s = c.createStatement()) {
      s.execute("CREATE TABLE EVENTS (ID INTEGER PRIMARY KEY, NOTE VARCHAR(80))");
      s.execute("INSERT INTO EVENTS VALUES (1, 'ready')");
      s.execute("SHUTDOWN");
    }
  }
}`;
const serverSource = `import org.hsqldb.server.Server;
class HsqlServerFixture {
  public static void main(String[] args) throws Exception {
    Server server = new Server();
    server.setNoSystemExit(true);
    server.setSilent(true);
    server.setAddress("127.0.0.1");
    server.setPort(Integer.parseInt(args[0]));
    server.setDatabaseName(0, "test");
    server.setDatabasePath(0, "file:" + args[1]);
    server.start();
    System.out.println("READY"); System.out.flush();
    System.in.read();
    server.stop();
  }
}`;
async function fixture(t, cleanup = true) {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-hsql-live-'));
  if (cleanup) t.after(() => removeFixture(folder));
  const source = path.join(folder, 'HsqlFixture.java');
  const base = path.join(folder, 'sample').replaceAll('\\', '/');
  await fs.writeFile(source, fixtureSource);
  await runFile(java(), ['--class-path', jar, '--source', '25', source, base], { cwd: folder, timeout: 30000 });
  assert.ok((await fs.stat(path.join(folder, 'sample.properties'))).isFile());
  assert.ok((await fs.stat(path.join(folder, 'sample.script'))).isFile());
  return { folder, base };
}
async function removeFixture(folder) {
  const actual = await fs.realpath(folder);
  const temporaryRoot = await fs.realpath(os.tmpdir());
  assert.equal(path.dirname(actual), temporaryRoot, 'only a direct child of the test temp folder may be removed');
  assert.match(path.basename(actual), /^rocketbrain-hsql-live-[A-Za-z0-9_-]+$/u);
  await fs.rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
async function filesHash(folder) {
  const hash = createHash('sha256');
  for (const name of (await fs.readdir(folder)).filter(name => name.startsWith('sample.')).sort()) {
    if (name.endsWith('.lck')) continue;
    hash.update(name); hash.update(await fs.readFile(path.join(folder, name)));
  }
  return hash.digest('hex');
}
const freePort = () => new Promise((resolve, reject) => {
  const server = net.createServer();
  server.once('error', reject);
  server.listen(0, '127.0.0.1', () => {
    const port = server.address().port;
    server.close(() => resolve(port));
  });
});
async function startServer(folder, base, port) {
  const source = path.join(folder, 'HsqlServerFixture.java');
  await fs.writeFile(source, serverSource);
  const child = spawn(java(), ['--class-path', jar, '--source', '25', source, String(port), base],
    { cwd: folder, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  let output = '';
  const started = new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error('HSQLDB fixture server did not start: ' + output)), 20000);
    child.stdout.on('data', chunk => {
      output += chunk.toString();
      if (output.includes('READY')) { clearTimeout(timeout); resolve(); }
    });
    child.once('error', reject);
    child.once('exit', code => { if (!output.includes('READY')) reject(Error('HSQLDB server exited: ' + code)); });
  });
  await started;
  return child;
}

test('HSQLDB existing local file reaches Test, saved Explorer, columns, SQL and result without file changes',
  { skip: ready ? false : 'Provide an official HSQLDB 2.7.4 JAR and JDK 25 for a disposable fixture.', timeout: 120000 }, async t => {
    const { folder } = await fixture(t);
    const before = await filesHash(folder), storage = state(), api = adapter(storage);
    t.after(() => api.dispose());
    const reviewedJar = path.join(folder, 'approved-hsqldb.jar');
    await fs.copyFile(jar, reviewedJar);
    const profile = { id: randomUUID(), name: 'Owned HSQLDB file', user: 'SA', jar: reviewedJar,
      connectionType: 'embedded', path: folder, database: 'sample' };
    assert.match((await api.test({ profile, password: '' })).serverVersion, /^2\.7\.4/u);
    assert.equal(api.list().length, 0);
    const saved = await api.save({ profile });
    const opened = await api.openSaved({ id: saved.id, revision: saved.revision, password: '' });
    const index = opened.objects.findIndex(object => object.name === 'EVENTS');
    assert.ok(index >= 0, 'EVENTS must appear in the saved-source Explorer');
    const target = { profileId: saved.id, revision: saved.revision,
      connectionId: opened.connectionId, objectIndex: index, object: opened.objects[index] };
    assert.ok((await api.describeObject(target)).columns.some(column => column.name === 'NOTE'));
    assert.equal((await api.objectRequest(target).load()).rows[0][1], 'ready');
    assert.equal(await filesHash(folder), before, 'Database Explorer must not change database files');
    assert.equal((await consoleQuery(api, 'hsqldb', opened, 'SELECT NOTE FROM PUBLIC.EVENTS WHERE ID = 1;', { javaHome })).rows[0][0], 'ready');
    api.closeSaved();
    const reopened = adapter(storage);
    t.after(() => reopened.dispose());
    const row = reopened.list()[0];
    assert.equal(row.profile.database, 'sample');
    const restored = await reopened.openSaved({ id: row.id, revision: row.revision, password: '' });
    assert.ok(restored.objects.some(object => object.name === 'EVENTS'));
    await fs.appendFile(reviewedJar, 'changed-driver');
    await assert.rejects(consoleQuery(reopened, 'hsqldb', restored, 'SELECT NOTE FROM PUBLIC.EVENTS;', { javaHome }), /artifact|bytes changed|Review the driver/i);
    reopened.closeSaved();
  });

test('HSQLDB loopback server reaches Test, Explorer and SQL, then stops cleanly',
  { skip: ready ? false : 'Provide an official HSQLDB 2.7.4 JAR and JDK 25 for a disposable fixture.', timeout: 120000 }, async t => {
    const { folder, base } = await fixture(t, false), port = await freePort();
    let child;
    const api = adapter(state());
    try {
      const profile = { id: randomUUID(), name: 'Owned HSQLDB server', user: 'SA', jar,
        connectionType: 'remote', host: '127.0.0.1', port, database: 'test' };
      await assert.rejects(api.test({ profile, password: '' }), /.+/);
      assert.equal(api.list().length, 0, 'an unreachable server must not create a saved source');
      child = await startServer(folder, base, port);
      assert.match((await api.test({ profile, password: '' })).serverVersion, /^2\.7\.4/u);
      const saved = await api.save({ profile });
      const opened = await api.openSaved({ id: saved.id, revision: saved.revision, password: '' });
      assert.ok(opened.objects.some(object => object.name === 'EVENTS'));
      assert.equal((await consoleQuery(api, 'hsqldb', opened, 'SELECT NOTE FROM PUBLIC.EVENTS WHERE ID = 1;', { javaHome })).rows[0][0], 'ready');
      api.closeSaved();
    } finally {
      api.dispose();
      if (child && child.exitCode == null) {
        child.stdin.write('\n'); child.stdin.end();
        await Promise.race([once(child, 'close'), new Promise(resolve => setTimeout(resolve, 5000))]);
        if (child.exitCode == null) { child.kill(); await once(child, 'close'); }
      }
      await removeFixture(folder);
    }
  });
