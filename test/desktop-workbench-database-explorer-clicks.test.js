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
