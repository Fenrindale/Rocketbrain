'use strict';

// Clicks in Database Explorer that the workbench turns into DataGrip's actions.
const assert = require('node:assert/strict');
const { setImmediate: flush } = require('node:timers/promises');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

test('a double-click on an unconnected data source in Database Explorer connects it', async () => {
  const connected = [];
  const workbench = createWorkbench('datagrip', false, 1, [], {
    externalCommands: { 'rocketbrain.db.explorer.connectSelected': () => connected.push('source') },
  });
  await flush();
  workbench.focus('workbench.parts.sidebar', 'rocketbrain.databases');
  // A row holds the given parts; the workbench asks for each part with its own selector.
  const row = (parts, selected = true) => ({ getAttribute: key => key === 'aria-selected' ? String(selected) : null,
    querySelector: query => parts.some(part => query.includes(part)) ? {} : null });
  const at = target => ({ closest: selector => selector === '.monaco-list-row' ? target : null });
  const dblclick = workbench.root.listeners.get('dblclick');
  dblclick({ button: 0, target: at(row(['.codicon-database'])) });
  await flush();
  assert.deepEqual(connected, ['source']);
  // A connected source has a twistie and opens like any tree node; other rows and other views are left alone.
  dblclick({ button: 0, target: at(row(['.codicon-database', '.monaco-tl-twistie.collapsible'])) });
  dblclick({ button: 0, target: at(row(['.codicon-table'])) });
  dblclick({ button: 0, target: at(row(['.codicon-database'], false)) });
  dblclick({ button: 2, target: at(row(['.codicon-database'])) });
  workbench.focus('workbench.parts.sidebar', 'rocketbrain.project');
  dblclick({ button: 0, target: at(row(['.codicon-database'])) });
  await flush();
  assert.deepEqual(connected, ['source']);
});

test('a double-click opens a Database Explorer table without expanding its row, as in DataGrip', async () => {
  const opened = [];
  const workbench = createWorkbench('datagrip', false, 1, [], {
    externalCommands: { 'rocketbrain.openSelectedTable': () => opened.push('table') },
  });
  await flush();
  // Trees expand on a double-click like IntelliJ IDEA and DataGrip.
  assert.equal(workbench.configurationDefaults[0].overrides['workbench.tree.expandMode'], 'doubleClick');
  // Files and other rows that open something open on a double-click too.
  assert.equal(workbench.configurationDefaults[0].overrides['workbench.list.openMode'], 'doubleClick');
  // An opened file gets an ordinary tab, as Enable preview tab is off in IntelliJ IDEA and DataGrip.
  assert.equal(workbench.configurationDefaults[0].overrides['workbench.editor.enablePreview'], false);
  workbench.focus('workbench.parts.sidebar', 'rocketbrain.databases');
  workbench.updateContext('rocketbrain.databaseObjectDataSelected', true);
  const row = parts => ({ getAttribute: key => key === 'aria-selected' ? 'true' : null,
    querySelector: query => parts.some(part => query.includes(part)) ? {} : null });
  const at = target => ({ closest: selector => selector === '.monaco-list-row' ? target : null });
  const click = workbench.root.listeners.get('click');
  const first = { button: 0, detail: 1, target: at(row(['.codicon-table'])) };
  const second = { button: 0, detail: 2, target: at(row(['.codicon-table'])) };
  click(first);
  click(second);
  assert.equal(first.isHandledByList, undefined, 'the first click selects the row as usual');
  assert.equal(second.isHandledByList, true, 'the tree does not toggle the table row');
  workbench.root.listeners.get('dblclick')({ button: 0, target: second.target });
  await flush();
  assert.deepEqual(opened, ['table']);
  // Other rows still expand on the second click.
  const folder = { button: 0, detail: 2, target: at(row(['.codicon-folder'])) };
  click(folder);
  assert.equal(folder.isHandledByList, undefined);
  workbench.updateContext('rocketbrain.databaseObjectDataSelected', false);
  const unopenable = { button: 0, detail: 2, target: at(row(['.codicon-table'])) };
  click(unopenable);
  assert.equal(unopenable.isHandledByList, undefined);
});
