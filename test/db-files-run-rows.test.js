'use strict';

// Run '<file>' and More Run/Debug on an SQL file of the Files window in DataGrip mode (docs/desktop-04080-files-run-rows.md).

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const spec = name => {
  const line = fs.readFileSync(path.join(__dirname, '../desktop/workbench/rocketbrainTitlebarMenu.ts'), 'utf8').split('\n').find(text => text.startsWith(`export const ${name}`));
  return JSON.parse(line.slice(line.indexOf(' = [') + 3).replace(/;\s*$/u, ''));
};

test('the run rows of the Files file menu stand on SQL files only, as DataGrip 2026.3 left them off .gitignore', () => {
  const items = spec('datagripContextMenuSpec').find(item => item.place === 'files-file').items;
  const at = items.findIndex(row => row.t === 'Run Current File');
  assert.deepEqual(items[at], { t: 'Run Current File', k: 'Ctrl+Shift+F10', c: 'rocketbrain.sql.runContextConfiguration', w: 'rocketbrain.files.sqlFile' });
  assert.equal(items[at + 1].t, 'More Run/Debug');
  assert.equal(items[at + 1].w, 'rocketbrain.files.sqlFile');
});

test('the workbench names the Run row after the SQL file the menu is opened on', () => {
  const { createWorkbench } = require('./support/desktop-workbench-harness.js');
  const workbench = createWorkbench('datagrip', false, 1, [], { externalCommands: { 'rocketbrain.sql.runContextConfiguration': () => undefined,
    'rocketbrain.sql.modifyContextConfiguration': () => undefined, 'rocketbrain.db.files.changeDialect': () => undefined } });
  const { menuRegistry: registry } = workbench;
  const title = item => item.command?.title ?? (typeof item.title === 'string' ? item.title : item.title?.value);
  const context = viewItem => ({ getValue: key => ({ view: 'rocketbrain.dbFiles', viewItem })[key] ?? workbench.contextValue(key) });
  const rows = () => registry.getMenuItems('view-item-context').filter(item => !item.when || item.when.evaluate(context('rocketbrain.dbFiles.file'))).map(title);
  const at = name => ({ scheme: 'file', path: `/d:/work/shop/${name}`, toString: () => `file:///d%3A/work/shop/${encodeURIComponent(name)}` });
  const focus = name => { for (const listener of workbench.filesTree.focusListeners) listener({ focus: { resourceUri: at(name), contextValue: 'rocketbrain.dbFiles.file' }, selection: [] }); };
  focus('notes.sql');
  const shown = rows();
  assert.ok(shown.includes("Run 'notes.sql'") && shown.includes('More Run/Debug'), shown.join(' | '));
  assert.ok(!shown.includes('Run Current File'));
  focus('my notes.sql');
  assert.ok(rows().includes("Run 'my notes.sql'"));
  focus('.gitignore');
  assert.ok(!rows().some(name => name.startsWith('Run ') || name === 'More Run/Debug'));
});
