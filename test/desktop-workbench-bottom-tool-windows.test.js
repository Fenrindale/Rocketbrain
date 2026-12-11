'use strict';

// The bottom part and the Database Output tool window: their width, Maximize Tool Window and the header the results view
// draws. Kept apart from desktop-workbench.test.js, which is at its size limit.
const assert = require('node:assert/strict');
const { setImmediate: flush } = require('node:timers/promises');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

test('bottom tool windows span the window, and Maximize Tool Window gives the bottom part the window height and back', async () => {
  for (const mode of ['intellij', 'datagrip']) {
    const workbench = createWorkbench(mode);
    await flush();
    // IntelliJ IDEA and DataGrip put the bottom tool windows under the left and right ones, across the window.
    assert.deepEqual(workbench.events.filter(event => event[0] === 'panel-alignment'), [['panel-alignment', 'justify']], mode);
  }
  const workbench = createWorkbench('datagrip', false, 1, [], { panelAlignment: 'justify' });
  await flush();
  assert.equal(workbench.events.some(event => event[0] === 'panel-alignment'), false, 'a justified part stays as it is');
  await workbench.openView('rocketbrain.results');
  await flush();
  const heights = () => workbench.events.filter(event => event[0] === 'size' && event[1] === 'workbench.parts.panel').map(event => event[3]);
  const before = heights().at(-1) ?? 800;
  const start = heights().length;
  await workbench.commands.executeCommand('rocketbrain.desktop.toggleMaximizedPanel');
  await workbench.commands.executeCommand('rocketbrain.desktop.toggleMaximizedPanel');
  // The window is 900 high; the grid keeps the smallest height of the parts above.
  assert.deepEqual(heights().slice(start), [900, before]);
});

test('Database Output draws its header in its view, so the part hides its title row and the view opens the recorded Options menu', async () => {
  const output = 'workbench.view.extension.rocketbrain-query-panel';
  const panelOptions = {};
  let relayouts = 0;
  const workbench = createWorkbench('datagrip', false, 1, [], {
    layout: { parts: new Map([['workbench.parts.panel', { options: panelOptions }]]), layout() { relayouts++; } } });
  await flush();
  const panel = workbench.part('workbench.parts.panel');
  const content = panel.ownerDocument.createElement('div');
  content.className = 'content';
  panel.append(content);
  assert.equal(panel.classList.contains('rb-title-in-view'), false);
  await workbench.openView('rocketbrain.results');
  await flush();
  assert.equal(workbench.visible.get(1), output);
  // The results view draws DataGrip's one header row, so the part's own title row takes no height.
  assert.equal(panel.classList.contains('rb-title-in-view'), true);
  assert.equal(panelOptions.titleHeight(), 0);
  assert.ok(relayouts > 0);
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.toolWindowOptions', { x: 'left', y: 30 }), false);
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.toolWindowOptions', { x: 600, y: 30 }), true);
  const popup = () => workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  const rows = () => popup().children.map(row => row.attributes.get('role') === 'separator' ? '-'
    : (row.children[0] ?? row).textContent + ((row.children[0] ?? row).disabled ? ' (disabled)' : ''));
  assert.deepEqual(rows(), ['Close All', 'Group Tabs (disabled)', 'View Mode', 'Move to', 'Resize', '-', 'Remove from Sidebar (disabled)', '-',
    'Hide', '-', 'Help (disabled)']);
  // The menu opens under the view's Options button: the view's corner plus the button's point.
  assert.equal(popup().style.top, '70px');
  const start = workbench.events.length;
  popup().children[0].children[0].click();
  await flush();
  assert.ok(workbench.events.slice(start).some(event => event[0] === 'command' && event[1] === 'rocketbrain.results.closeAllTabs'));
  assert.equal(popup(), undefined);
  // Hide in the menu and the view's Hide button close the tool window, and the part gets its title row back.
  await workbench.commands.executeCommand('rocketbrain.desktop.toolWindowOptions', { x: 600, y: 30 });
  popup().children.find(row => (row.children[0] ?? row).textContent === 'Hide').children[0].click();
  await flush();
  assert.notEqual(workbench.visible.get(1), output);
  assert.equal(panel.classList.contains('rb-title-in-view'), false);
  assert.equal(panelOptions.titleHeight, undefined);
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.hideToolWindow'), false);
  await workbench.openView('rocketbrain.results');
  await flush();
  assert.equal(panel.classList.contains('rb-title-in-view'), true);
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.hideToolWindow'), true);
  await flush();
  assert.notEqual(workbench.visible.get(1), output);
  assert.equal(panel.classList.contains('rb-title-in-view'), false);
});
