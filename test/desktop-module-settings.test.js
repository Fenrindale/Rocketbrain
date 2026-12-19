'use strict';

// Open Module Settings and Load/Unload Modules… in the menu of a folder in the Project view, and F4 on such a folder
// (docs/desktop-03900-module-settings.md).
const assert = require('node:assert/strict');
const test = require('node:test');
const { newBindings } = require('../desktop/keyboard-defaults.cjs');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

test('Open Module Settings and Load/Unload Modules… stand before Mark Directory As for the folder of a module and for its roots', async () => {
  const calls = [], workbench = createWorkbench('intellij', false, 1, [], { externalCommands: { 'rocketbrain.java.openModuleSettings': (...args) => { calls.push(args); } } });
  const { menuRegistry: registry } = workbench;
  const title = item => item.command?.title ?? (typeof item.title === 'string' ? item.title : item.title?.value);
  const values = viewItem => ({ view: 'rocketbrain.project', viewItem });
  const context = viewItem => ({ getValue: key => key in values(viewItem) ? values(viewItem)[key] : workbench.contextValue(key) });
  const names = viewItem => {
    const items = registry.getMenuItems('view-item-context').filter(item => !item.when || item.when.evaluate(context(viewItem)))
      .sort((a, b) => String(a.group ?? '').localeCompare(String(b.group ?? '')) || (a.order ?? 0) - (b.order ?? 0));
    const list = items.map((item, index) => index && item.group !== items[index - 1].group ? ['-', item] : [item]).flat()
      .map(item => item === '-' ? '-' : `${title(item)}${item.submenu ? ' >' : !item.command?.precondition || item.command.precondition.evaluate(context(viewItem)) ? '' : ' (off)'}`);
    return list.slice(list.indexOf('Compare With…'), list.indexOf('Mark Directory As >') + 1);
  };
  const shown = ['Compare With…', '-', 'Open Module Settings', 'Load/Unload Modules… (off)', 'Mark Directory As >'];
  const hidden = ['Compare With…', '-', 'Mark Directory As >'];
  for (const viewItem of ['rocketbrain.project.directory.mark-source.marks.source', 'rocketbrain.project.directory.mark-test.source',
    'rocketbrain.project.directory.mark-resource', 'rocketbrain.project.directory.mark-testResource', 'rocketbrain.project.directory.mark-plain.marks.content.root',
    'rocketbrain.project.directory.mark-plain.content']) assert.deepEqual(names(viewItem), shown, viewItem);
  for (const viewItem of ['rocketbrain.project.directory', 'rocketbrain.project.directory.mark-plain.marks', 'rocketbrain.project.directory.mark-excluded.marks',
    'rocketbrain.project.directory.mark-inside.marks.source']) assert.deepEqual(names(viewItem), hidden, viewItem);
  // The row gives the folder of the row to the command of the Java extension.
  const row = registry.getMenuItems('view-item-context').find(item => title(item) === 'Open Module Settings'), folder = { resourceUri: { scheme: 'file', fsPath: 'D:\\work\\demo\\src' } };
  await workbench.commands.executeCommand(row.command.id, folder);
  assert.deepEqual(calls, [[folder]]);
  workbench.dispose();
});

test('F4 in the Project view opens the module settings of the chosen folder', () => {
  const found = newBindings.filter(([, command]) => command === 'rocketbrain.project.openModuleSettings');
  assert.equal(found.length, 1);
  const [key, , when] = found[0];
  assert.equal(key, 'f4');
  for (const part of ['rocketbrain.workspaceMode == intellij', 'focusedView == rocketbrain.project', 'listFocus', '!editorTextFocus']) assert.ok(when.includes(part), part);
});
