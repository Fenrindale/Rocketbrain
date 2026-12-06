'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { createServer } = require('node:http');
const { providers } = require('../src/db/data-source-provider-catalog');
const { createDataSourceDialogSession } = require('../src/db/data-source-dialog-session');
const { createDynamoDbLocalDialogAdapter, normalizeDynamoDbLocalProfile,
  selectTable, storageKey, localRequest, dynamoDbLocalUrl } = require('../src/db/dynamodb-local-dialog-adapter');

const profile = () => ({ id: randomUUID(), name: 'Local fixture', host: '127.0.0.1',
  port: 8000, region: 'us-east-1', connectionType: 'default', authMode: 'no-auth' });
const state = () => {
  const values = new Map();
  return { values, get: key => values.get(key),
    async update(key, value) { values.set(key, structuredClone(value)); } };
};

test('DynamoDB is a named, explicitly local-only central provider', () => {
  assert.equal(providers.length, 51);
  const provider = providers.find(row => row.name === 'Amazon DynamoDB');
  assert.equal(provider.referenceTier, 'complete');
  assert.equal(provider.dialogAdapter, 'dynamodb-local');
  assert.equal(provider.rocketbrainDialogStatus, 'dynamodb-local-only');
  assert.throws(() => normalizeDynamoDbLocalProfile({ ...profile(), host: 'dynamodb.us-east-1.amazonaws.com' }), /loopback/);
  assert.throws(() => normalizeDynamoDbLocalProfile({ ...profile(), authMode: 'aws-profile' }), /AWS Profile/);
  assert.throws(() => normalizeDynamoDbLocalProfile({ ...profile(), connectionType: 'url-only' }), /default/);
  assert.equal(dynamoDbLocalUrl({ ...profile(), host: 'localhost' }), 'http://127.0.0.1:8000');
  assert.equal(dynamoDbLocalUrl({ ...profile(), host: '::1' }), 'http://[::1]:8000');
  assert.equal(selectTable('SELECT * FROM "Orders";', ['Orders']), 'SELECT * FROM "Orders"');
  assert.throws(() => selectTable('DELETE FROM "Orders"', ['Orders']), /SELECT/);
  assert.throws(() => selectTable('SELECT * FROM "Missing"', ['Orders']), /observed/);
  assert.throws(() => selectTable('SELECT * FROM "Orders"; DROP TABLE "Orders"', ['Orders']), /one PartiQL/);
});

test('invalid local draft remains editable and Test shows the specific validation error', async () => {
  const adapter = createDynamoDbLocalDialogAdapter({ state: state() });
  const manager = { list: () => [], test: async () => {}, save: async () => {}, remove: async () => {} };
  const dialog = createDataSourceDialogSession(manager, { engine: 'dynamodb-local', dynamoDbLocalAdapter: adapter });
  const edited = await dialog.dispatch({ action: 'edit', values: { host: 'aws.example.com' } });
  assert.equal(edited.selected.profile.jdbcUrl, '');
  const tested = await dialog.dispatch({ action: 'test' });
  assert.equal(tested.selected.test.ok, false);
  assert.match(tested.selected.problems[0].message, /loopback/);
  adapter.dispose();
});

test('DynamoDB Local POST never follows a redirect from the selected endpoint', async () => {
  let forwarded = 0;
  const target = createServer((_request, response) => { forwarded++; response.end('{}'); });
  await new Promise(resolve => target.listen(0, '127.0.0.1', resolve));
  const redirect = createServer((_request, response) => {
    response.writeHead(307, { location: `http://127.0.0.1:${target.address().port}/forward` });
    response.end();
  });
  await new Promise(resolve => redirect.listen(0, '127.0.0.1', resolve));
  try {
    await assert.rejects(localRequest({ ...profile(), port: redirect.address().port }, 'ListTables', {}),
      /unavailable/);
    assert.equal(forwarded, 0);
  } finally {
    await Promise.all([new Promise(resolve => redirect.close(resolve)),
      new Promise(resolve => target.close(resolve))]);
  }
});

test('central Test is transient and Apply stores a local profile; explorer and grid reject stale targets', async () => {
  const storage = state(), calls = [];
  const request = async (_profile, action, body) => {
    calls.push({ action, body });
    if (action === 'ListTables') return { TableNames: ['Orders'] };
    if (action === 'DescribeTable') return { Table: { AttributeDefinitions: [{ AttributeName: 'pk', AttributeType: 'S' }] } };
    if (action === 'ExecuteStatement') return { Items: [{ pk: { S: 'one' }, total: { N: '42' } }] };
    throw Error('Unexpected request');
  };
  const adapter = createDynamoDbLocalDialogAdapter({ state: storage, request });
  const manager = { list: () => [], test: async () => {}, save: async () => {}, remove: async () => {} };
  const dialog = createDataSourceDialogSession(manager, { engine: 'dynamodb-local', dynamoDbLocalAdapter: adapter });
  assert.equal(dialog.snapshot().selected.profile.host, '127.0.0.1');
  await dialog.dispatch({ action: 'edit', values: { name: 'Orders local', port: 18347 } });
  const tested = await dialog.dispatch({ action: 'test' });
  assert.equal(tested.selected.test.ok, true);
  assert.equal(adapter.list().length, 0);
  const applied = await dialog.dispatch({ action: 'apply' });
  assert.equal(applied.appliedChanges, 1);
  const saved = adapter.list()[0];
  assert.equal(storage.values.get(storageKey).profiles[0].name, 'Orders local');
  assert.equal(JSON.stringify(storage.values.get(storageKey)).includes('DUMMYIDEXAMPLE'), false);
  const opened = await adapter.openSaved({ id: saved.id, revision: saved.revision });
  assert.deepEqual(opened.tables, ['Orders']);
  const target = { profileId: saved.id, revision: saved.revision, connectionId: opened.connectionId, table: 'Orders' };
  assert.equal((await adapter.describeObject(target)).columns[0].name, 'pk');
  const report = await adapter.objectRequest(target).load();
  assert.deepEqual(report.columns, [{ name: 'pk' }, { name: 'total' }]);
  assert.deepEqual(report.rows, [['one', '42']]);
  assert.ok(calls.some(call => call.action === 'ExecuteStatement' && call.body.Statement === 'SELECT * FROM "Orders"'));
  adapter.closeSaved();
  assert.throws(() => adapter.objectRequest(target), /changed/);
  adapter.dispose();
});
