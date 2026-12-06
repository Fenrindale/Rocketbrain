'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const test = require('node:test');
const { examineJdbcDriver, openJdbcSession } = require('../src/db/jdbc');
const { createClickHouseDialogAdapter, validateClickHouseSelect, storageKey } =
  require('../src/db/clickhouse-dialog-adapter');
const { createClickHouseProfileTree } = require('../src/db/clickhouse-profile-tree');

// The real worker requires JDK 25. Keep CI without this fixture JDK functional.
const javaHome = process.env.ROCKETBRAIN_TEST_JAVA_HOME;
const executable = name => path.join(javaHome, 'bin', process.platform === 'win32' ? name + '.exe' : name);

test('ClickHouse dialog and persistent session run the actual JDBC worker without transactions',
  { skip: !javaHome, timeout: 120000 }, async () => {
    const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-clickhouse-worker-'));
    const classes = path.join(folder, 'classes');
    const jar = path.join(folder, 'clickhouse-fixture.jar');
    const compiled = path.join(classes, 'com', 'clickhouse', 'jdbc', 'ClickHouseDriver.class');
    let adapter, session;
    try {
      await fs.mkdir(classes);
      const source = path.join(__dirname, 'fixtures', 'clickhouse-readonly-driver', 'ClickHouseDriver.java');
      execFileSync(executable('javac'), ['-d', classes, source], { windowsHide: true });
      execFileSync(executable('jar'), ['--create', '--file', jar, '-C', classes, '.'], { windowsHide: true });
      const plan = await examineJdbcDriver(jar, 'com.clickhouse.jdbc.ClickHouseDriver');
      const values = new Map();
      const state = { get: key => values.get(key),
        async update(key, value) { values.set(key, structuredClone(value)); } };
      let driverApprovals = 0, endpointApprovals = 0;
      adapter = createClickHouseDialogAdapter({ state, getJavaHome: () => javaHome,
        approve: async () => { driverApprovals++; return true; },
        approveSource: async () => { endpointApprovals++; return true; } });
      const profile = { id: randomUUID(), name: 'Owned ClickHouse fixture', host: 'mock',
        port: 8123, database: 'fixture', user: 'reader', jar, connectionType: 'default' };
      assert.equal((await adapter.test({ profile, password: 'ephemeral' })).database, 'fixture');
      const saved = await adapter.save({ profile });
      const opened = await adapter.openSaved({ id: saved.id, revision: saved.revision,
        password: 'ephemeral' });
      assert.deepEqual(opened.objects.map(row => [row.name, row.kind]), [
        ['events', 'TABLE'], ['events_view', 'VIEW'], ['events_mv', 'MATERIALIZED VIEW'],
        ['cache', 'MEMORY TABLE'], ['events_log', 'LOG TABLE'],
        ['events_remote', 'REMOTE TABLE'], ['labels', 'DICTIONARY'],
        ['system_events', 'SYSTEM TABLE'], ['tmp_events', 'TEMPORARY TABLE']
      ]);
      const vscode = { workspace: { isTrusted: true },
        TreeItemCollapsibleState: { None: 0, Collapsed: 1 },
        TreeItem: class { constructor(label, collapsibleState) {
          this.label = label; this.collapsibleState = collapsibleState;
        } },
        ThemeIcon: class { constructor(id) { this.id = id; } } };
      const tree = createClickHouseProfileTree(vscode, { adapter });
      const nodes = tree.getChildren(tree.getChildren()[0]).filter(node => node.kind === 'clickhouse-object');
      assert.deepEqual(nodes.map(node => [node.label, node.objectTarget.object.kind]),
        opened.objects.map(row => [row.name, row.kind]));
      assert.equal(nodes.find(node => node.label === 'events_mv').iconPath.id, 'eye');
      assert.equal(nodes.find(node => node.label === 'events_remote').iconPath.id, 'cloud');
      assert.equal(nodes.find(node => node.label === 'labels').iconPath.id, 'book');
      assert.equal(nodes.find(node => node.label === 'system_events').iconPath.id, 'gear');
      for (const row of opened.objects)
        assert.equal(validateClickHouseSelect('SELECT * FROM fixture.' + row.name, opened.objects),
          'SELECT * FROM fixture.' + row.name);
      const target = { profileId: saved.id, revision: saved.revision, connectionId: opened.connectionId,
        objectIndex: 0, object: opened.objects[0] };
      assert.deepEqual(await adapter.listProjections(target), [{ name: 'by_day', type: 'Normal' }]);
      assert.match(await adapter.projectionDefinition({ ...target, projectionName: 'by_day' }),
        /PROJECTION "by_day" \(\nSELECT id ORDER BY day\n\)/);
      assert.deepEqual((await adapter.objectRequest(target).load()).rows, [['7']]);
      assert.deepEqual((await adapter.querySaved({ connectionId: opened.connectionId,
        sql: 'SELECT id FROM fixture.events;' })).rows, [['7']]);
      await assert.rejects(adapter.querySaved({ connectionId: opened.connectionId,
        sql: 'DELETE FROM fixture.events' }), /simple SELECT/);
      assert.equal(driverApprovals, 1);
      assert.equal(endpointApprovals, 1);
      assert.equal(JSON.stringify(values.get(storageKey)).includes('ephemeral'), false);

      const anonymousProfile = { ...profile, id: randomUUID(), name: 'Anonymous ClickHouse fixture',
        user: '', authMode: 'no-auth' };
      assert.equal((await adapter.test({ profile: anonymousProfile })).database, 'fixture');
      const anonymousSaved = await adapter.save({ profile: anonymousProfile });
      const anonymousOpened = await adapter.openSaved({ id: anonymousSaved.id,
        revision: anonymousSaved.revision });
      assert.equal(anonymousOpened.connection.product, 'ClickHouse');
      assert.deepEqual((await adapter.querySaved({ connectionId: anonymousOpened.connectionId,
        sql: 'SELECT id FROM fixture.events;' })).rows, [['7']]);
      assert.equal(values.get(storageKey).profiles.find(row => row.id === anonymousSaved.id).authMode,
        'no-auth');

      session = await openJdbcSession({ javaHome, profile: { ...plan, libraries: [] },
        credential: { url: 'jdbc:clickhouse://mock:8123/fixture', user: 'reader',
          password: 'ephemeral' } });
      assert.equal(session.catalog.connection.product, 'ClickHouse');
      assert.deepEqual((await session.run({ operation: 'query', sql: 'SELECT currentDatabase()' })).rows,
        [['fixture']]);
      await session.close();
      session = await openJdbcSession({ javaHome, profile: { ...plan, libraries: [] },
        credential: { url: 'jdbc:clickhouse://mock:8123/fixture', user: '',
          password: '', authMode: 'no-auth' } });
      assert.equal(session.catalog.connection.product, 'ClickHouse');
    } finally {
      await session?.close();
      adapter?.dispose();
      await fs.unlink(jar).catch(error => { if (error.code !== 'ENOENT') throw error; });
      await fs.unlink(compiled).catch(error => { if (error.code !== 'ENOENT') throw error; });
      for (const dir of [path.dirname(compiled), path.join(classes, 'com', 'clickhouse'),
        path.join(classes, 'com'), classes, folder]) {
        await fs.rmdir(dir).catch(error => { if (error.code !== 'ENOENT') throw error; });
      }
    }
  });
