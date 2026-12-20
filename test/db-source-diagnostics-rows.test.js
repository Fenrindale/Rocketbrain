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
const off = item => item.command?.precondition?.evaluate({ getValue: () => undefined }) === false;

function diagnostics(viewItem) {
  const submenu = rows('view-item-context', viewItem).find(item => title(item) === 'Diagnostics').submenu, shown = [];
  let group;
  for (const item of rows(submenu, viewItem)) {
    if (group !== undefined && item.group !== group) shown.push('-');
    group = item.group;
    shown.push(`${title(item)}${off(item) ? ' (off)' : ''}`);
  }
  return shown;
}

test('a data source has the Diagnostics rows DataGrip shows, with the ones Rocketbrain cannot do off', () => {
  for (const viewItem of ['rocketbrain.sqliteProfileActive', 'rocketbrain.connectionProfile'])
    assert.deepEqual(diagnostics(viewItem), ['Dump Metadata Model (off)', 'Generate Introspector Diagnostic Files', 'Show JDBC Log Settings… (off)', '-',
      'Force Refresh', 'Forget All Cached Schemas (off)', 'Clear Stored Sources (off)', '-', 'Diagnostic Mode (off)']);
});
