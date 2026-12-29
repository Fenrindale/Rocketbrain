'use strict';

// The Diagnostics submenu of a data source in Database Explorer, as DataGrip 2026.3 showed it on 2026-12-20
// (docs/desktop-04250-source-diagnostics-rows.md).
const assert = require('node:assert/strict');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const workbench = createWorkbench('datagrip', false, 1, []);
workbench.updateContext('rocketbrain.workspaceMode', 'datagrip');
const registry = workbench.menuRegistry;
const title = item => item.command?.title ?? (typeof item.title === 'string' ? item.title : item.title?.value);
const context = viewItem => ({ getValue: key => ({ view: 'rocketbrain.databases', viewItem })[key] ?? workbench.contextValue(key) });
const rows = (menu, viewItem) => registry.getMenuItems(menu).filter(item => !item.when || item.when.evaluate(context(viewItem)))
  .sort((a, b) => String(a.group ?? '').localeCompare(String(b.group ?? '')) || (a.order ?? 0) - (b.order ?? 0));
const off = (item, viewItem) => item.command?.precondition?.evaluate(context(viewItem)) === false;

function diagnostics(viewItem) {
  const submenu = rows('view-item-context', viewItem).find(item => title(item) === 'Diagnostics').submenu, shown = [];
  let group;
  for (const item of rows(submenu, viewItem)) {
    if (group !== undefined && item.group !== group) shown.push('-');
    group = item.group;
    shown.push(`${title(item)}${off(item, viewItem) ? ' (off)' : ''}`);
  }
  return shown;
}

test('a data source has the Diagnostics rows DataGrip shows, with the ones Rocketbrain cannot do off', () => {
  const first = ['Dump Metadata Model (off)', 'Generate Introspector Diagnostic Files', 'Show JDBC Log Settings… (off)', '-', 'Force Refresh'];
  const sqlite = 'rocketbrain.sqliteProfileActive';
  assert.deepEqual(diagnostics('rocketbrain.connectionProfile'), [...first, 'Forget All Cached Schemas (off)', 'Clear Stored Sources (off)', '-', 'Diagnostic Mode (off)']);
  assert.deepEqual(diagnostics(sqlite), [...first, 'Forget All Cached Schemas', 'Clear Stored Sources', '-', 'Diagnostic Mode (off)']);
  workbench.updateContext('rocketbrain.db.sqliteSelection', 'sources');
  assert.deepEqual(diagnostics(sqlite), [...first.slice(0, 2), '-', 'Force Refresh', 'Forget All Cached Schemas']);
  workbench.updateContext('rocketbrain.db.sqliteSelection', 'mixed');
  assert.ok(diagnostics(sqlite).includes('Forget All Cached Schemas (off)'));
  workbench.updateContext('rocketbrain.db.sqliteSelection', 'schema');
  const submenu = item => rows('view-item-context', item).filter(entry => title(entry) === 'Diagnostics').map(entry => entry.submenu);
  const schema = 'rocketbrain.tree.sqlite.schema';
  assert.equal(submenu(schema).length, 1);
  assert.deepEqual(submenu(schema), submenu(sqlite));
  for (const item of [sqlite, schema]) assert.deepEqual(diagnostics(item), [...first.slice(0, 4), 'Force Refresh (off)', 'Forget All Cached Schemas (off)']);
  workbench.updateContext('rocketbrain.db.sqliteSelection', undefined);
  assert.notDeepEqual(submenu(schema), submenu(sqlite));
});
