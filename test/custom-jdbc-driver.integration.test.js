'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { createJdbcProfiles } = require('../src/db/jdbc-profiles');
const { createCustomDriverDialogAdapter } = require('../src/db/custom-driver-dialog-adapter');

const jar = process.env.RB_CUSTOM_JDBC_TEST_H2_JAR;
const javaHome = process.env.RB_CUSTOM_JDBC_TEST_JAVA_HOME;
const captures = path.resolve(__dirname, '../research/captures/custom-jdbc-070');
const available = Boolean(jar && javaHome && fs.existsSync(jar) &&
  fs.existsSync(path.join(javaHome, 'bin', process.platform === 'win32' ? 'java.exe' : 'java')) &&
  fs.existsSync(captures));

test('custom driver dialog uses an approved independent H2 JDBC JAR for Test, Apply, catalog and query',
  { skip: available ? false : 'Opt-in H2 JAR, JDK and ignored capture root are required.' }, async t => {
    const folder = path.join(captures, 'live-' + randomUUID());
    fs.mkdirSync(folder);
    t.after(() => {
      if (!fs.existsSync(folder)) return;
      const relative = path.relative(fs.realpathSync(captures), fs.realpathSync(folder));
      assert.ok(relative && !relative.startsWith('..') && !path.isAbsolute(relative));
      fs.rmSync(folder, { recursive: true, force: true });
    });
    const privateJar = path.join(folder, 'driver.jar');
    fs.copyFileSync(jar, privateJar);
    const database = path.join(folder, 'fixture').replaceAll('\\', '/');
    const url = 'jdbc:h2:file:' + database + ';IFEXISTS=TRUE;ACCESS_MODE_DATA=r';
    const initUrl = 'jdbc:h2:file:' + database;
    const script = path.join(folder, 'seed.sql');
    fs.writeFileSync(script, 'CREATE TABLE BOOKS (ID INT PRIMARY KEY, TITLE VARCHAR(60));\n' +
      "INSERT INTO BOOKS VALUES (1, 'observed');\n");
    const java = path.join(javaHome, 'bin', process.platform === 'win32' ? 'java.exe' : 'java');
    const seed = spawnSync(java, ['-cp', jar, 'org.h2.tools.RunScript', '-url', initUrl,
      '-user', 'sa', '-script', script], { encoding: 'utf8', windowsHide: true, timeout: 30000 });
    assert.equal(seed.status, 0, 'The owned H2 fixture must initialize.');
    const denied = spawnSync(java, ['-cp', privateJar, 'org.h2.tools.Shell', '-url', url,
      '-user', 'sa', '-sql', "INSERT INTO BOOKS VALUES (2, 'rejected')"],
    { encoding: 'utf8', windowsHide: true, timeout: 30000 });
    assert.match(denied.stdout + denied.stderr, /read.only/i,
      'The server must reject a write through the same read-only JDBC URL.');
    let stored;
    const state = { get: () => stored && structuredClone(stored),
      async update(_, value) { stored = structuredClone(value); } };
    const api = createJdbcProfiles({ state, isTrusted: () => true, getJavaHome: () => javaHome });
    const adapter = createCustomDriverDialogAdapter(api, { approve: async () => true });
    const draft = { name: 'Owned H2 driver', driverClass: 'org.h2.Driver', jar: privateJar,
      libraries: [], urlTemplate: 'jdbc:h2:file:{database};IFEXISTS=TRUE;ACCESS_MODE_DATA=r', user: 'sa' };
    try {
      assert.throws(() => adapter.normalize({ ...draft,
        urlTemplate: 'jdbc:h2://user:password@host/db' }), /credential-free/);
      const tested = await adapter.test({ profile: draft, url, user: 'sa', password: '' });
      assert.match(tested.product, /H2/);
      assert.ok(tested.objects >= 1);
      assert.equal(adapter.list().length, 0, 'Test must not persist an unapproved draft.');
      const saved = await adapter.save({ profile: draft, expectedRevision: null });
      assert.equal(adapter.list().length, 1);
      assert.ok(!JSON.stringify(stored).includes(url));
      assert.ok(!JSON.stringify(stored).includes(database));
      const catalog = await api.open(saved.id, { url, user: 'sa', password: '' });
      assert.ok(catalog.objects.some(item => item.name === 'BOOKS'));
      const report = await api.query('SELECT TITLE FROM BOOKS ORDER BY ID');
      assert.deepEqual(report.rows, [['observed']]);
      await assert.rejects(api.query("DELETE FROM BOOKS WHERE ID=1"), /read-only/i);
      const changed = await adapter.save({ profile: { ...saved.profile, name: 'Renamed H2 driver' },
        expectedRevision: saved.revision });
      assert.equal(changed.profile.name, 'Renamed H2 driver');
      await assert.rejects(adapter.remove({ id: changed.id, expectedRevision: saved.revision }), /changed/);
      await adapter.remove({ id: changed.id, expectedRevision: changed.revision });
      assert.equal(adapter.list().length, 0);
    } finally { api.close(); api.dispose(); }
  });
