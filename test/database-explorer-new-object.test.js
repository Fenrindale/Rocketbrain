'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { registerTableDesigner, seedObjectDraft } = require('../src/db/schema-designer-vscode');

function model() {
  return { modelId: 'model-1', mode: 'alter', database: 'app', references: [{ name: 'parents' }],
    draft: { name: 'orders', columns: [{ name: 'id', type: 'INT' }], indexes: [], foreignKeys: [] } };
}

test('New Column, Index, Primary Key, and Foreign Key prefill only an unreviewed table draft', () => {
  const column = seedObjectDraft(model(), 'column');
  assert.equal(column.draft.columns[1].name, 'column_1');
  assert.equal(column.draft.columns[1].type, 'VARCHAR(100)');
  const index = seedObjectDraft(model(), 'index', 'id');
  assert.equal(index.draft.indexes[0].name, 'index_1');
  assert.deepEqual(index.draft.indexes[0].columns.map(item => item.name), ['id']);
  const primary = seedObjectDraft(model(), 'primaryKey', 'id');
  assert.equal(primary.draft.indexes[0].name, 'PRIMARY');
  assert.deepEqual(primary.draft.indexes[0].columns.map(item => item.name), ['id']);
  const foreign = seedObjectDraft(model(), 'foreignKey', 'id');
  assert.equal(foreign.draft.foreignKeys[0].referencedTable, 'parents');
  assert.deepEqual(foreign.draft.foreignKeys[0].columns, [{ name: 'id', referencedColumn: '' }]);
  assert.equal(foreign.draft.indexes.length, 0);
  const longName = model();
  longName.draft.name = 'x'.repeat(64);
  assert.ok(seedObjectDraft(longName, 'foreignKey').draft.foreignKeys[0].name.length <= 64);
  const existing = model();
  existing.draft.indexes.push({ name: 'PRIMARY', primaryKey: true });
  assert.throws(() => seedObjectDraft(existing, 'primaryKey'), /already has a primary key/);
  assert.throws(() => seedObjectDraft({ ...model(), mode: 'create' }, 'index'), /existing base table/);
  assert.throws(() => seedObjectDraft(model(), 'trigger'), /Unsupported table object/);
});

test('Explorer seeded designer checks source before and after capture, then requires review before apply', async () => {
  const registered = new Map();
  let captures = 0, panels = 0, current = true, backendInput, panelTitle;
  const panel = { webview: { html: '', onDidReceiveMessage: () => ({ dispose() {} }),
    postMessage() {} }, onDidDispose: () => ({ dispose() {} }), dispose() {} };
  const vscode = { workspace: { isTrusted: true,
    registerTextDocumentContentProvider: () => ({ dispose() {} }) },
  ViewColumn: { One: 1 }, window: { createWebviewPanel(_id, title) { panels++; panelTitle = title; return panel; } },
  commands: { registerCommand(id, handler) { registered.set(id, handler); return { dispose() {} }; } } };
  const database = { async openTableDesigner(input) { captures++; backendInput = input; return model(); },
    async discardTableDesign() {} };
  const api = registerTableDesigner({ subscriptions: [] }, vscode, { database });
  const item = { table: { name: 'orders' }, seedNew: 'index', seedColumn: 'id',
    assertSource() { if (!current) throw Error('Selected source changed.'); } };
  const draft = await registered.get('rocketbrain.schema.editTable')(item);
  assert.equal(draft.draft.indexes[0].columns[0].name, 'id');
  assert.equal(backendInput.table, 'orders');
  assert.equal(typeof backendInput.assertSqlSourceCurrent, 'function');
  assert.equal(captures, 1);
  assert.equal(panels, 1);
  assert.equal(panelTitle, 'New Index · orders');
  assert.match(panel.webview.html, /Review and validate/);
  await assert.rejects(api.applyDesigner(draft.modelId, {}), /Review and validate/);
  current = false;
  await assert.rejects(registered.get('rocketbrain.schema.editTable')(item), /source changed/);
  assert.equal(captures, 1);
  await api.dispose();
});
