'use strict';

// The DDL export of a row of Database Explorer. It captures the source in front, so a row that belongs to another one has to come there first.

const test = require('node:test');
const assert = require('node:assert/strict');
const { registerSchemaDdlExport } = require('../src/db/schema-ddl-export-vscode');
const { rowWindow } = require('./helpers/row-window');

function start(t, given) {
  const captured = [], copied = []; let window;
  const database = { onDidChangeDatabase: () => ({ dispose() {} }), liveCatalogIdentity: () => window.sources.front() && window.sources.identity(window.sources.front().id),
    async captureSchemaSnapshot({ tables }) { captured.push([window.letterOf(window.sources.front().id), tables]); throw Error('captured'); } };
  window = rowWindow({ ...given, database, register: (vscode, own) => { vscode.env.clipboard = { writeText: async text => { copied.push(text); } }; registerSchemaDdlExport({}, vscode, { ...own, objectSources: own.objects }); } });
  t.after(() => window.close()); return Object.assign(window, { captured, copied });
}
const errorsOf = window => window.errors.splice(0).map(text => text.replace('Rocketbrain Schema DDL: ', ''));

test('a table is exported from its own source, which comes to the front', async t => {
  const window = start(t), { ids, sources } = window; await window.keep('a', 'b'); await sources.connect(ids.b);
  await window.run('rocketbrain.schema.exportDdl', await window.row('A', 'shop', 'tables', 'orders'));
  assert.deepEqual([window.captured, errorsOf(window), sources.front().id], [[['a', ['orders']]], ['captured'], ids.a]);
  await window.run('rocketbrain.schema.exportDdl', await window.row('B', 'crm', 'tables', 'orders')); assert.match(errorsOf(window)[0], /default schema of the data source only/u); assert.equal(window.captured.length, 1);
  window.stop('b'); await window.run('rocketbrain.schema.exportDdl', await window.row('B', 'shop', 'tables', 'orders')); assert.match(errorsOf(window)[0], /refused the connection/u); assert.equal(window.captured.length, 1);
});

test('Copy DDL reads the row from its source and its schema, whichever is in front', async t => {
  const window = start(t, { maxConnected: 2 }), { ids, sources, copied } = window; await window.keep('a', 'b'); await sources.connect(ids.a); await sources.connect(ids.b); window.texts('a'); window.texts('b');
  const copy = item => window.run('rocketbrain.schema.copyDdl', { item, profileId: item.catalogProfileId ?? item.profileId, assertSource() {} });
  await copy(await window.row('A', 'crm', 'tables', 'orders')); assert.deepEqual([window.texts('a'), window.texts('b'), copied.length, errorsOf(window)], [['show crm.orders'], [], 1, []]); assert.match(copied[0], /a_id/u);
  // A whole schema is that of the source in front.
  await copy(await window.row('A')); await copy(await window.row('B', 'crm')); assert.deepEqual([window.captured, copied.length], [[], 1]);
  const [one, other] = errorsOf(window); assert.match(one, /connection or catalog changed/u); assert.match(other, /default schema of the data source only. That is "shop"/u);
  await copy(await window.row('B')); await copy(await window.row('B', 'shop')); assert.deepEqual(window.captured, [['b', undefined], ['b', undefined]]);
});
