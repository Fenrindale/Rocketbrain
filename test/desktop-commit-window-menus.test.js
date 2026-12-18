'use strict';

// The Options (⋮) and header menus of the Commit tool window (docs/desktop-03760-git-commit-options.md).
const assert = require('node:assert/strict');
const { setImmediate: flush } = require('node:timers/promises');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

test('the Commit tool window has the recorded Options and header menus, with Show on Double-Click and Configure Local Changes', async () => {
  const workbench = createWorkbench('intellij');
  await flush();
  workbench.button('Commit').listeners.get('click')();
  await flush(); await flush();
  const menu = () => workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  const rows = () => menu().children.map(row => row.attributes.get('role') === 'separator' ? '-' : (row.children[0] ?? row).textContent);
  const submenu = text => menu().children.find(row => row.children[0]?.textContent === text).children[1].children;
  const title = workbench.toolHeader('sidebar');
  title.children.find(child => child.className.includes('rb-tool-header-options')).click();
  // IntelliJ IDEA and DataGrip 2026.3 (_local/qa-0351/observed.md).
  const common = ['Show on Double-Click', 'Configure Local Changes', '-', 'Speed Search', '-', 'View Mode', 'Move to', 'Resize', '-', 'Remove from Sidebar'];
  assert.deepEqual(rows(), [...common, '-', 'Help']);
  assert.deepEqual(submenu('Show on Double-Click').map(row => [row.textContent, row.attributes.get('role'), row.attributes.get('aria-checked')]),
    [['Diff', 'menuitemcheckbox', 'true'], ['Source', 'menuitemcheckbox', 'false']]);
  assert.deepEqual(submenu('Configure Local Changes').map(row => [row.textContent, row.attributes.get('role'), !!row.disabled, row.attributes.get('aria-checked') ?? null]),
    [['Display as', 'presentation', false, null], ['Staging Area', 'menuitem', true, null], ['Changelists', 'menuitemcheckbox', false, 'true']]);
  submenu('Show on Double-Click')[1].click();
  await flush();
  assert.equal(menu(), undefined);
  assert.deepEqual(workbench.events.filter(event => event[0] === 'command').at(-1), ['command', 'rocketbrain.desktop.gitCommit.source']);
  title.listeners.get('contextmenu')({ target: title, clientX: 120, clientY: 60, preventDefault() {}, stopImmediatePropagation() {} });
  assert.deepEqual(rows(), [...common, '-', 'Hide', '-', 'Help']);
});
