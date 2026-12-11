'use strict';

// The Bookmarks tool window menus, recorded in IntelliJ IDEA and DataGrip 2026.3 (both show the same rows).

const assert = require('node:assert/strict');
const { setImmediate: flush } = require('node:timers/promises');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

for (const mode of ['datagrip', 'intellij']) test(`${mode} Bookmarks header and Options menus follow the original rows`, async () => {
  const workbench = createWorkbench(mode, false, 1, [], { sidebarPaneTitles: ['Bookmarks'] });
  await flush();
  // B in the Switcher opens Bookmarks on the left.
  await workbench.commands.executeCommand('rocketbrain.desktop.switchEditorOrTool');
  workbench.windowListeners.get('keydown')({ key: 'b', preventDefault() {}, stopImmediatePropagation() {} });
  await flush(); await flush();
  assert.equal(workbench.visible.get(0), 'rocketbrain.bookmarks.view');
  const title = workbench.toolHeader('sidebar');
  const menu = () => workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  const rows = () => menu().children.map(row => row.attributes.get('role') === 'separator' ? '-' : (row.children[0] ?? row).textContent);
  title.children.find(child => child.className.includes('rb-tool-header-options')).listeners.get('click')({ stopPropagation() {} });
  assert.deepEqual(rows(), ['Group Line Bookmarks by File', 'Ask Before Rewriting Mnemonic', 'Ask Before Deleting Multiple Bookmarks',
    '-', 'Enable Preview Tab', 'Navigate with Single Click', '-', 'Speed Search', '-', 'View Mode', 'Move to', 'Resize', '-',
    'Remove from Sidebar', '-', 'Help']);
  workbench.documentListeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
  title.listeners.get('contextmenu')({ target: title, clientX: 120, clientY: 60, preventDefault() {}, stopImmediatePropagation() {} });
  assert.deepEqual(rows(), ['Ask Before Rewriting Mnemonic', 'Ask Before Deleting Multiple Bookmarks', '-', 'Speed Search', '-',
    'View Mode', 'Move to', 'Resize', '-', 'Remove from Sidebar', '-', 'Hide', '-', 'Help']);
});
