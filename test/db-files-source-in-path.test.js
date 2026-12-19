'use strict';

// New > Data Source in Path on a row of the Files window in DataGrip mode (docs/desktop-04100-files-source-in-path.md).

const assert = require('node:assert/strict');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

test('the New submenu of a Files folder and file opens New Data Source, as DataGrip 2026.3 did on a folder', () => {
  const workbench = createWorkbench('datagrip'), registry = workbench.menuRegistry;
  const title = item => item.command?.title ?? (typeof item.title === 'string' ? item.title : item.title?.value);
  const context = viewItem => ({ getValue: key => ({ view: 'rocketbrain.dbFiles', viewItem })[key] ?? workbench.contextValue(key) });
  const rows = (menu, viewItem) => registry.getMenuItems(menu).filter(item => !item.when || item.when.evaluate(context(viewItem)));
  for (const viewItem of ['rocketbrain.dbFiles.file', 'rocketbrain.dbFiles.directory']) {
    const submenu = rows('view-item-context', viewItem).find(item => title(item) === 'New')?.submenu;
    assert.ok(submenu, viewItem);
    const row = rows(submenu, viewItem).find(item => title(item) === 'Data Source in Path');
    assert.equal(row?.command?.id, 'rocketbrain.desktop.newSourceInPath', viewItem);
    assert.equal(row.command.precondition, undefined, viewItem);
  }
});
