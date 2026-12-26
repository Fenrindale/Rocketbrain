'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createMysqlTableData } = require('../src/db/mysql-table-data');
const { targetOf } = require('../src/db/source-contents');

/** What opens the rows of tables, for a data source with its settings `now` and the connection `tree` of Database Explorer. Each opened tab is kept with the connection it was given. */
function tableData({ now, tree }) {
  const opened = [], definitions = [], record = { id: now.id, profile: now, db: tree?.db, connectedProfile: tree?.profile };
  const sources = { has: id => id === now.id, record: id => { assert.equal(id, now.id); return record; }, front: () => tree && record,
    assertPlace() { if (record.db && targetOf(record.connectedProfile) !== targetOf(now)) throw Error('The settings were changed.'); } };
  const api = createMysqlTableData({ sources, desktop: true, state: { mysql: true, db: tree?.db, epoch: 1, profile: tree?.profile, schema: [{ name: 'orders', kind: 'table' }], metadata: { database: 'app' } },
    mysqlTables: { service: db => db }, liveTables: { open: async request => { opened.push({ ...request, db: request.createService() }); } }, openConsoleDefinition: async (...values) => { definitions.push(values); } });
  return { ...api, opened, definitions };
}
const at = (host, more) => ({ id: 'a', name: 'A', host, port: 3306, user: 'dev', database: 'app', ...more });

test('Related Rows go to the server the rows came from, whichever one Database Explorer is connected to by now', async () => {
  const owner = { db: 'old connection', profile: at('old.test') }, link = { name: 'customers', schema: 'app', kind: 'table' };
  for (const [tree, expected] of [[undefined, 'old connection'], [{ db: 'tree', profile: at('new.test') }, 'old connection'], [{ db: 'tree', profile: at('old.test') }, 'tree']]) {
    const { openMysqlData, opened, definitions } = tableData({ now: tree?.profile ?? at('old.test'), tree });
    await openMysqlData(owner, { name: 'orders', schema: 'app', kind: 'table' }); await opened[0].openRelated(link, 'id = 1');
    assert.deepEqual(opened.map(({ table, db, server, where }) => [table, db, server, where]), [['orders', expected, targetOf(owner.profile), undefined], ['customers', expected, targetOf(owner.profile), 'id = 1']]);
    await opened[0].openDefinition(); assert.equal(definitions[0][2], targetOf(owner.profile), 'and so does its definition');
  }
});

test('a console tells its server beside its name, and another schema or name of the data source is no other server', async () => {
  const console = { db: 'console', profile: { id: 'a', name: 'A', database: 'app' }, server: targetOf(at('old.test')) }, orders = { name: 'orders', kind: 'table' };
  for (const [tree, expected] of [[at('new.test'), 'console'], [at('old.test', { user: 'other' }), 'console'], [at('old.test', { name: 'Archive', database: 'other' }), 'tree']]) {
    const { openMysqlData, opened } = tableData({ now: tree, tree: { db: 'tree', profile: tree } });
    await openMysqlData(console, orders); assert.equal(opened[0].db, expected); assert.equal(opened[0].source.name, tree.name, 'with the name the source has now');
  }
  // Nobody knows where it leads: it is asked itself.
  const { openMysqlData, opened } = tableData({ now: at('old.test'), tree: { db: 'tree', profile: at('old.test') } });
  await openMysqlData({ ...console, server: undefined }, orders); assert.equal(opened[0].db, 'console');
});

test('a table is not opened by its row while Database Explorer is connected to the server before', async () => {
  const { openTable, opened } = tableData({ now: at('new.test'), tree: { db: 'tree', profile: at('old.test') } });
  await assert.rejects(openTable('orders'), /settings were changed/u); assert.deepEqual(opened, []);
  const current = tableData({ now: at('new.test'), tree: { db: 'tree', profile: at('new.test') } }); await current.openTable('orders'); assert.equal(current.opened[0].db, 'tree');
});
