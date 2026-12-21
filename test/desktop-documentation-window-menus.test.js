'use strict';

// The menus of DataGrip's Documentation tool window (docs/desktop-04500-documentation-window-menus.md): the header, the
// Options (⋮) button and the tabs, whose rows follow the tabs the window has.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { setImmediate: flush } = require('node:timers/promises');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

test('DataGrip\'s Documentation tool window has the recorded header, Options and tab menus, shown, marked and enabled from its tabs', async () => {
  const workbench = createWorkbench('datagrip');
  await flush();
  workbench.button('Documentation').listeners.get('click')();
  await flush(); await flush();
  const menu = () => workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  const row = item => item.children[0] ?? item;
  const rows = () => menu().children.map(item => item.attributes.get('role') === 'separator' ? '-'
    : row(item).textContent + (row(item).disabled ? ' (disabled)' : '') + (row(item).attributes.get('aria-checked') === 'true' ? ' ✓' : ''));
  const find = text => menu().children.map(row).find(item => item.textContent === text);
  const escape = async () => { workbench.documentListeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopPropagation() {} }); await flush(); };
  const lastCommand = () => workbench.events.filter(event => event[0] === 'command').at(-1);
  const title = workbench.toolHeader('auxiliarybar');
  const part = workbench.part('workbench.parts.auxiliarybar'), content = part.ownerDocument.createElement('div');
  content.className = 'content';
  part.append(content);
  const options = () => title.children.find(child => child.className.includes('rb-tool-header-options')).click();
  const header = () => title.listeners.get('contextmenu')({ target: title, clientX: 120, clientY: 60, preventDefault() {}, stopImmediatePropagation() {} });
  const shared = ['View Mode (disabled)', 'Move to', 'Resize', '-', 'Remove from Sidebar (disabled)'];
  const checks = ['Show Documentation Popup First (disabled)', 'Show on Mouse Move (disabled)'];
  // One kept tab, "crate" (DataGrip 2026.3, console_17).
  workbench.updateContext('rocketbrain.sql.documentationHasTabs', true);
  options();
  assert.deepEqual(rows(), [...checks, 'Auto-Update from Source', 'Adjust Font Size… (disabled)', '-', 'Close All', ...shared, '-', 'Help (disabled)']);
  find('Auto-Update from Source').click();
  await flush();
  assert.deepEqual(lastCommand(), ['command', 'rocketbrain.sql.documentationFollowCaret']);
  workbench.updateContext('rocketbrain.sql.documentationFollowsCaret', true);
  header();
  assert.deepEqual(rows(), [...checks, 'Auto-Update from Source ✓', '-', 'Close All', ...shared, '-', 'Hide', '-', 'Help (disabled)']);
  await escape();
  // The tab menu, which the view asks for at a point in it.
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.toolWindowOptions', { x: 30, y: 10, tab: true }), true);
  assert.deepEqual(rows(), ['Close Tab', 'Close All Tabs', 'Close Other Tabs (disabled)', '-', 'Select Next Tab (disabled)',
    'Select Previous Tab (disabled)', '-', ...checks, 'Auto-Update from Source ✓', '-', ...shared, '-', 'Hide', '-', 'Help (disabled)']);
  find('Close Tab').click();
  await flush();
  assert.deepEqual(lastCommand(), ['command', 'rocketbrain.sql.documentationCloseTab']);
  // "crate" and "* label", with "* label" chosen: Keep This Documentation, and the rows for two tabs.
  workbench.updateContext('rocketbrain.sql.documentationManyTabs', true);
  workbench.updateContext('rocketbrain.sql.documentationCanKeep', true);
  await workbench.commands.executeCommand('rocketbrain.desktop.toolWindowOptions', { x: 30, y: 10, tab: true });
  assert.deepEqual(rows(), ['Keep This Documentation', '-', 'Close Tab', 'Close All Tabs', 'Close Other Tabs', '-', 'Select Next Tab',
    'Select Previous Tab', 'Show List of Tabs (disabled)', '-', ...checks, 'Auto-Update from Source ✓', '-', 'Close All', 'Group Tabs (disabled)',
    ...shared, '-', 'Hide', '-', 'Help (disabled)']);
  find('Keep This Documentation').click();
  await flush();
  assert.deepEqual(lastCommand(), ['command', 'rocketbrain.sql.documentationPin']);
  header();
  assert.deepEqual(rows(), ['Keep This Documentation', ...checks, 'Auto-Update from Source ✓', '-', 'Close All', 'Group Tabs (disabled)',
    ...shared, '-', 'Hide', '-', 'Help (disabled)']);
  await escape();
  options();
  assert.deepEqual(rows(), [...checks, 'Auto-Update from Source ✓', 'Adjust Font Size… (disabled)', '-', 'Close All', 'Group Tabs (disabled)',
    ...shared, '-', 'Help (disabled)']);
  find('Close All').click();
  await flush();
  assert.deepEqual(lastCommand(), ['command', 'rocketbrain.sql.documentationCloseAll']);
  // The view hides its tool window when its last tab closes; Database Output keeps the command without an argument.
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.hideToolWindow'), false);
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.hideToolWindow', 'documentation'), true);
  assert.deepEqual(workbench.events.at(-1), ['close-container', 'workbench.view.extension.rocketbrain-db-documentation']);
});

test('the Documentation header keeps Back and Forward only, enabled from the history', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  const header = manifest.contributes.menus['view/title'].filter(item => item.when === 'view == rocketbrain.db.documentation');
  assert.deepEqual(header.map(item => item.command), ['rocketbrain.sql.documentationBack', 'rocketbrain.sql.documentationForward']);
  const commands = new Map(manifest.contributes.commands.map(item => [item.command, item]));
  assert.equal(commands.get('rocketbrain.sql.documentationBack').enablement, 'rocketbrain.sql.documentationCanGoBack');
  assert.equal(commands.get('rocketbrain.sql.documentationForward').enablement, 'rocketbrain.sql.documentationCanGoForward');
  const settings = Object.assign({}, ...[manifest.contributes.configuration].flat().map(item => item.properties));
  assert.equal(settings['rocketbrain.database.documentationAutoUpdate'].default, true);
});
