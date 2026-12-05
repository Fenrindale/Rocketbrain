'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { createFirebirdDialogAdapter } = require('../src/db/firebird-dialog-adapter');

const jar = process.env.ROCKETBRAIN_FIREBIRD_TEST_JAR;
const javaHome = process.env.ROCKETBRAIN_FIREBIRD_TEST_JAVA_HOME;
const host = process.env.ROCKETBRAIN_FIREBIRD_TEST_HOST;
const port = Number(process.env.ROCKETBRAIN_FIREBIRD_TEST_PORT);
const database = process.env.ROCKETBRAIN_FIREBIRD_TEST_DATABASE;
const password = process.env.ROCKETBRAIN_FIREBIRD_TEST_PASSWORD;
const ready = Boolean(jar && javaHome && host && port && database && password);

test('owned Firebird and pinned Jaybird: Test, Apply, metadata, SELECT, wrong password',
  { skip: !ready }, async () => {
    const values = new Map();
    const state = { get: key => values.get(key),
      async update(key, value) { values.set(key, structuredClone(value)); } };
    let adapter = createFirebirdDialogAdapter({ state, getJavaHome: () => javaHome,
      approve: async () => true, approveSource: async () => true });
    const profile = { id: randomUUID(), name: 'Owned Firebird fixture', host, port,
      database, user: 'SYSDBA', jar, connectionType: 'default' };
    try {
      await assert.rejects(adapter.test({ profile, password: password + 'wrong' }));
      const checked = await adapter.test({ profile, password });
      assert.match(checked.serverVersion, /V5\./u);
      assert.equal(adapter.list().length, 0);
      const saved = await adapter.save({ profile });
      assert.equal(JSON.stringify([...values.values()]).includes(password), false);
      adapter.dispose();
      adapter = createFirebirdDialogAdapter({ state, getJavaHome: () => javaHome,
        approve: async () => true, approveSource: async () => true });
      assert.equal(adapter.list()[0].revision, saved.revision);
      const opened = await adapter.openSaved({ id: saved.id, revision: saved.revision, password });
      const tableIndex = opened.objects.findIndex(object => object.name === 'EVENTS' && object.kind === 'TABLE');
      const viewIndex = opened.objects.findIndex(object => object.name === 'EVENT_V' && object.kind === 'VIEW');
      assert.ok(tableIndex >= 0, 'JDBC metadata must show EVENTS');
      assert.ok(viewIndex >= 0, 'JDBC metadata must show EVENT_V');
      const target = { profileId: saved.id, revision: saved.revision,
        connectionId: opened.connectionId, objectIndex: tableIndex, object: opened.objects[tableIndex] };
      assert.ok((await adapter.describeObject(target)).columns.some(column => column.name === 'NOTE'));
      const data = await adapter.objectRequest(target).load();
      assert.equal(data.rows[0][0], '1');
      const console = await adapter.querySaved({ connectionId: opened.connectionId,
        sql: 'SELECT ID, NOTE FROM EVENTS WHERE ID = 1;' });
      assert.equal(console.rows[0][1].trim(), 'ready');
      await assert.rejects(adapter.querySaved({ connectionId: opened.connectionId,
        sql: "UPDATE EVENTS SET NOTE = 'changed' WHERE ID = 1;" }), /read-only|SELECT/i);
      adapter.closeSaved();
      assert.equal(adapter.session(), null);
    } finally { adapter.dispose(); }
  });
