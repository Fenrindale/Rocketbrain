'use strict';

// Numpad * in a tool window tree (docs/desktop-04350-fully-expand-tree-node.md).
const assert = require('node:assert/strict');
const { setImmediate: flush } = require('node:timers/promises');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

test('Numpad * opens the focused tree row and the rows below it that are already read', async () => {
  // A small tree: rows with children are read, and a row with an empty list of children is read only when it is opened.
  const rows = new Map(), opened = [];
  const add = (name, children, collapsed = true) => { rows.set(name, { name, children, collapsed }); return name; };
  add('test', ['demo', 'empty']); add('demo', ['CalcTest']); add('CalcTest', null); add('empty', []);
  add('later', []); add('lots', ['later']);
  const tree = {
    focus: ['test'],
    getFocus() { return this.focus; },
    getNode(name) {
      const row = rows.get(name);
      if (!row) throw new Error('no row ' + name);
      return { element: name, collapsible: row.children !== null, children: (row.children ?? []).map(child => this.getNode(child)) };
    },
    async expand(name) {
      const row = rows.get(name);
      if (!row.collapsed) return false;
      row.collapsed = false; opened.push(name);
      // Opening a row that was not read reads its rows; they stay closed.
      if (name === 'later') { add('leaf', null); row.children = [add('deeper', ['leaf'])]; }
      return true;
    },
  };
  const workbench = createWorkbench('intellij', false, 1, [], { focusedList: tree });
  await flush();
  await workbench.commands.executeCommand('rocketbrain.desktop.tree.expandFully');
  assert.deepEqual(opened, ['test', 'demo', 'empty']);
  // A row whose rows were not read opens two levels a press in IntelliJ IDEA (docs/desktop-06010-tool-windows.md).
  tree.focus = ['lots'];
  await workbench.commands.executeCommand('rocketbrain.desktop.tree.expandFully');
  assert.deepEqual(opened.slice(3), ['lots', 'later', 'deeper']);
  // DataGrip's Database Explorer opened one level a press.
  const database = createWorkbench('datagrip', false, 1, [], { focusedList: tree });
  await flush();
  opened.length = 0; rows.get('later').children = []; for (const name of ['lots', 'later', 'deeper']) rows.get(name).collapsed = true;
  await database.commands.executeCommand('rocketbrain.desktop.tree.expandFully');
  assert.deepEqual(opened, ['lots', 'later']);
  assert.equal(rows.get('deeper').collapsed, true);
  await database.commands.executeCommand('rocketbrain.desktop.tree.expandFully');
  assert.deepEqual(opened.slice(2), ['deeper']);
  // A leaf, a list that is not a tree and no focus do nothing.
  tree.focus = ['CalcTest'];
  await workbench.commands.executeCommand('rocketbrain.desktop.tree.expandFully');
  tree.focus = [];
  await workbench.commands.executeCommand('rocketbrain.desktop.tree.expandFully');
  assert.equal(opened.length, 3);
  const plain = createWorkbench('intellij', false, 1, [], { focusedRows: ['test'] });
  await flush();
  await plain.commands.executeCommand('rocketbrain.desktop.tree.expandFully');
});
