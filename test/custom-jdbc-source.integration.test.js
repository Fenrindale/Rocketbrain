'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { createJdbcProfiles, customDriverRevision } = require('../src/db/jdbc-profiles');
const { createCustomDriverDialogAdapter } = require('../src/db/custom-driver-dialog-adapter');
const { createCustomJdbcSourceAdapter } = require('../src/db/custom-jdbc-source-adapter');

const jar = process.env.RB_CUSTOM_JDBC_TEST_H2_JAR;
const javaHome = process.env.RB_CUSTOM_JDBC_TEST_JAVA_HOME;
const captures = path.resolve(__dirname, '../research/captures/custom-jdbc-070');
const available = Boolean(jar && javaHome && fs.existsSync(jar) &&
  fs.existsSync(path.join(javaHome, 'bin', process.platform === 'win32' ? 'java.exe' : 'java')) &&
  fs.existsSync(captures));

test('a central custom JDBC data source uses its pinned H2 driver for Test, Open, query and invalidation',
  { skip: available ? false : 'Opt-in H2 JAR, JDK and ignored capture root are required.' }, async t => {
    const folder = path.join(captures, 'source-live-' + randomUUID());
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
    const seedUrl = 'jdbc:h2:file:' + database;
    const url = seedUrl + ';IFEXISTS=TRUE;ACCESS_MODE_DATA=r';
    const script = path.join(folder, 'seed.sql');
    fs.writeFileSync(script, 'CREATE TABLE BOOKS (ID INT PRIMARY KEY, TITLE VARCHAR(60));\n' +
      "INSERT INTO BOOKS VALUES (1, 'source route');\n");
    const java = path.join(javaHome, 'bin', process.platform === 'win32' ? 'java.exe' : 'java');
    const seed = spawnSync(java, ['-cp', jar, 'org.h2.tools.RunScript', '-url', seedUrl,
      '-user', 'sa', '-script', script], { encoding: 'utf8', windowsHide: true, timeout: 30000 });
    assert.equal(seed.status, 0, 'The owned H2 fixture must initialize.');
    const values = new Map();
    const state = { get: key => structuredClone(values.get(key)),
      async update(key, value) { values.set(key, structuredClone(value)); } };
    const api = createJdbcProfiles({ state, isTrusted: () => true, getJavaHome: () => javaHome });
    const drivers = createCustomDriverDialogAdapter(api, { approve: async () => true });
    const sources = createCustomJdbcSourceAdapter({ state, driverApi: api, isTrusted: () => true });
    try {
      const driver = await drivers.save({ profile: { name: 'Owned H2 driver',
        driverClass: 'org.h2.Driver', jar: privateJar, libraries: [],
        urlTemplate: 'jdbc:h2:file:{database};IFEXISTS=TRUE;ACCESS_MODE_DATA=r', user: 'sa' } });
      const draft = { name: 'Owned H2 source', driverId: driver.id, jdbcUrl: url, user: 'sa' };
      const tested = await sources.test({ profile: draft, password: '' });
      assert.match(tested.product, /H2/);
      assert.ok(tested.objects >= 1);
      assert.equal(sources.list().length, 0);
      const saved = await sources.save({ profile: draft });
      assert.equal(saved.driverStatus, 'ready');
      assert.equal(saved.profile.driverVersionId, driver.selectedVersion);
      assert.ok(!JSON.stringify(values.get('rocketbrain.jdbc.sources.v1')).includes('password'));
      const catalog = await sources.open({ id: saved.id, password: '' });
      assert.ok(catalog.objects.some(item => item.name === 'BOOKS'));
      assert.equal(sources.active().id, saved.id);
      const report = await api.query('SELECT TITLE FROM BOOKS ORDER BY ID');
      assert.deepEqual(report.rows, [['source route']]);
      const secondUrl = seedUrl + '-second';
      fs.writeFileSync(script, "CREATE TABLE BOOKS (ID INT PRIMARY KEY, TITLE VARCHAR(60)); INSERT INTO BOOKS VALUES (1, 'second route');");
      const secondSeed = spawnSync(java, ['-cp', jar, 'org.h2.tools.RunScript', '-url', secondUrl,
        '-user', 'sa', '-script', script], { encoding: 'utf8', windowsHide: true, timeout: 30000 });
      assert.equal(secondSeed.status, 0);
      const other = await sources.save({ profile: { ...draft, name: 'Other H2 source', jdbcUrl: secondUrl + ';IFEXISTS=TRUE;ACCESS_MODE_DATA=r' } });
      const firstConnection = api.connectionId(saved.id);
      await sources.open({ id: other.id, password: '' });
      const read = async sourceId => (await api.query('SELECT TITLE FROM BOOKS ORDER BY ID', { sourceId })).rows;
      assert.deepEqual(await read(saved.id), [['source route']]);
      assert.deepEqual(await read(other.id), [['second route']]);
      assert.equal(api.connectionId(saved.id), firstConnection);
      assert.notEqual(api.connectionId(other.id), firstConnection);
      sources.close(other.id);
      assert.equal(sources.active(other.id), null);
      assert.deepEqual(await read(saved.id), [['source route']]);
      await sources.open({ id: other.id, password: '' });
      await api.removeGeneric(driver.id, customDriverRevision(api.list().find(item => item.id === driver.id)));
      for (const id of [saved.id, other.id]) assert.equal(api.connectionId(id), null);
      assert.equal(sources.list()[0].driverStatus, 'missing');
      assert.equal(sources.active(), null);
      await assert.rejects(sources.open({ id: saved.id }), /driver was removed/);
    } finally { sources.dispose(); api.dispose(); }
  });
