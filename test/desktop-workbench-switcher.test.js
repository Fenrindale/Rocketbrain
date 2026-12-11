'use strict';

// The Switcher of IntelliJ IDEA and DataGrip, opened with Ctrl+Tab.

const assert = require('node:assert/strict');
const { setImmediate: flush } = require('node:timers/promises');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const key = (workbench, name, extra = {}) =>
  workbench.windowListeners.get('keydown')({ key: name, preventDefault() {}, stopImmediatePropagation() {}, ...extra });

test('the DataGrip Switcher lists its tool windows with mnemonic keys beside the recent files, in the middle of the window', async () => {
  const editor = (name, fsPath) => ({ getName: () => name, getDescription: () => 'tables in main',
    resource: fsPath ? { scheme: 'file', fsPath } : undefined, isDisposed: () => false });
  const console = editor('console'), people = editor('people'), sql = editor('observe.sql', 'D:\\work\\grid\\observe.sql');
  const group = { contains: candidate => [console, people, sql].includes(candidate) };
  const workbench = createWorkbench('datagrip', false, 1, [], {
    editors: [{ editor: console, groupId: 3 }, { editor: people, groupId: 3 }, { editor: sql, groupId: 3 }],
    getGroup: id => id === 3 ? group : undefined,
  });
  await flush();
  await workbench.commands.executeCommand('rocketbrain.desktop.switchEditorOrTool');
  const switcher = workbench.root.children.find(child => child.className === 'rb-switcher');
  const [title, body, footer] = switcher.children;
  const [tools, files] = body.children;
  assert.equal(title.textContent, 'Switcher');
  assert.equal(tools.attributes.get('aria-label'), 'Tool windows');
  assert.equal(files.attributes.get('aria-label'), 'Files');
  assert.deepEqual(tools.children.map(row => row.children.map(part => part.textContent ?? '').filter(Boolean).join(' ')), [
    '0 Terminal Alt+F12', '1 Database Explorer Alt+1', '4 Files Alt+4', '6 Problems Alt+6', '7 Structure Alt+7',
    '8 Database Output Alt+8', '9 Version Control Alt+9', 'N Notifications', 'S Services', 'T TODO',
    'Recent Locations Ctrl+Shift+E']);
  assert.deepEqual(files.children.map(row => row.attributes.get('aria-label')), ['console', 'people', 'observe.sql']);
  // The previous file is selected and the footer shows where it is.
  assert.ok(files.children[1].classList.contains('rb-selected'));
  assert.equal(footer.textContent, 'tables in main');
  key(workbench, 'ArrowDown');
  assert.ok(files.children[2].classList.contains('rb-selected'));
  assert.equal(footer.textContent, 'D:\\work\\grid');
  key(workbench, 'ArrowDown');
  assert.ok(files.children[0].classList.contains('rb-selected'), 'the list wraps');
  // 500px wide, centred in the 1440x900 window.
  assert.equal(switcher.style.left, '470px');
  assert.match(switcher.style.top, /^\d+px$/);
  key(workbench, 'ArrowLeft');
  assert.ok(tools.children[0].classList.contains('rb-selected'));
  key(workbench, 'Enter');
  await flush();
  assert.equal(workbench.root.children.includes(switcher), false);
  assert.ok(workbench.events.some(event => event[0] === 'command' && event[1] === 'workbench.action.terminal.toggleTerminal'));
});

test('the Switcher closes on Escape without opening anything, and Recent Locations opens from its row', async () => {
  const workbench = createWorkbench('datagrip', false, 1, []);
  await flush();
  await workbench.commands.executeCommand('rocketbrain.desktop.switchEditorOrTool');
  let switcher = workbench.root.children.find(child => child.className === 'rb-switcher');
  const before = workbench.events.length;
  key(workbench, 'Escape');
  assert.equal(workbench.root.children.includes(switcher), false);
  assert.equal(workbench.windowListeners.has('keydown'), false);
  assert.equal(workbench.events.length, before);
  await workbench.commands.executeCommand('rocketbrain.desktop.switchEditorOrTool');
  switcher = workbench.root.children.find(child => child.className === 'rb-switcher');
  const recent = switcher.children[1].children[0].children.at(-1);
  assert.equal(recent.attributes.get('aria-label'), 'Recent Locations');
  recent.listeners.get('click')();
  await flush();
  assert.equal(workbench.root.children.includes(switcher), false);
});
