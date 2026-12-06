'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { createDynamoDbLocalDialogAdapter, localRequest } = require('../src/db/dynamodb-local-dialog-adapter');

test('official DynamoDB Local: Test, Apply, explorer, PartiQL, grid and stale disconnect',
  { skip: !process.env.RB_DYNAMODB_LOCAL_PORT }, async () => {
    const values = new Map();
    const state = { get: key => values.get(key), async update(key, value) { values.set(key, structuredClone(value)); } };
    const profile = { id: randomUUID(), name: 'DynamoDB Local integration', host: '127.0.0.1',
      port: Number(process.env.RB_DYNAMODB_LOCAL_PORT), region: 'us-east-1' };
    const table = 'Rocketbrain147' + randomUUID().replaceAll('-', '').slice(0, 12);
    let created = false;
    try {
      await localRequest(profile, 'CreateTable', { TableName: table,
        AttributeDefinitions: [{ AttributeName: 'pk', AttributeType: 'S' }],
        KeySchema: [{ AttributeName: 'pk', KeyType: 'HASH' }],
        ProvisionedThroughput: { ReadCapacityUnits: 1, WriteCapacityUnits: 1 } });
      created = true;
      await localRequest(profile, 'PutItem', { TableName: table,
        Item: { pk: { S: 'one' }, value: { S: 'hello' }, amount: { N: '42' } } });
      const adapter = createDynamoDbLocalDialogAdapter({ state });
      assert.equal((await adapter.test({ profile })).serverVersion, 'DynamoDB Local');
      assert.equal(adapter.list().length, 0);
      const saved = await adapter.save({ profile });
      const opened = await adapter.openSaved({ id: saved.id, revision: saved.revision });
      assert.ok(opened.tables.includes(table));
      const target = { profileId: saved.id, revision: saved.revision, connectionId: opened.connectionId, table };
      assert.equal((await adapter.describeObject(target)).columns[0].name, 'pk');
      const report = await adapter.objectRequest(target).load();
      assert.equal(report.rows.length, 1);
      assert.equal(report.rows[0][report.columns.findIndex(column => column.name === 'value')], 'hello');
      adapter.closeSaved();
      assert.throws(() => adapter.objectRequest(target), /changed/);
      adapter.dispose();
    } finally {
      if (created) await localRequest(profile, 'DeleteTable', { TableName: table });
    }
  });
