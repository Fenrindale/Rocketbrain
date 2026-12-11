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
  // Opened with Ctrl held, the original shows no tool window shortcuts and no Recent Locations row.
  assert.deepEqual(tools.children.map(row => row.children.map(part => part.textContent ?? '').filter(Boolean).join(' ')), [
    '0 Terminal', '1 Database Explorer', '4 Files', '6 Problems', '7 Structure', '8 Database Output', '9 Version Control',
    'B Bookmarks', 'N Notifications', 'S Services', 'T TODO']);
  assert.ok(switcher.classList.contains('rb-switcher-quick'));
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
  assert.equal(footer.textContent, 'Activate tool window: Terminal');
  key(workbench, 'ArrowUp');
  assert.equal(footer.textContent, 'Activate tool window: TODO', 'the tool window list wraps');
  key(workbench, 'ArrowDown');
  key(workbench, 'Enter');
  await flush();
  assert.equal(workbench.root.children.includes(switcher), false);
  assert.ok(workbench.events.some(event => event[0] === 'command' && event[1] === 'workbench.action.terminal.toggleTerminal'));
});

test('the Switcher closes on Escape without opening anything, and the pinned Switcher has shortcuts and Recent Locations', async () => {
  const workbench = createWorkbench('datagrip', false, 1, []);
  await flush();
  await workbench.commands.executeCommand('rocketbrain.desktop.switchEditorOrTool');
  let switcher = workbench.root.children.find(child => child.className === 'rb-switcher');
  const before = workbench.events.length;
  key(workbench, 'Escape');
  assert.equal(workbench.root.children.includes(switcher), false);
  assert.equal(workbench.windowListeners.has('keydown'), false);
  assert.equal(workbench.events.length, before);
  await workbench.commands.executeCommand('rocketbrain.desktop.switchEditorOrTool', { pinned: true });
  switcher = workbench.root.children.find(child => child.className === 'rb-switcher');
  const tools = switcher.children[1].children[0];
  assert.deepEqual(tools.children[0].children.map(part => part.textContent ?? '').filter(Boolean), ['0', 'Terminal', 'Alt+F12']);
  // Without Ctrl held, letting Ctrl go does not open anything.
  workbench.windowListeners.get('keyup')({ key: 'Control' });
  assert.ok(workbench.root.children.includes(switcher));
  const recent = tools.children.at(-1);
  assert.equal(recent.attributes.get('aria-label'), 'Recent Locations');
  recent.listeners.get('click')();
  await flush();
  assert.equal(workbench.root.children.includes(switcher), false);
});

test('the DataGrip Switcher opens Bookmarks with its mnemonic key', async () => {
  const workbench = createWorkbench('datagrip', false, 1, []);
  await flush();
  await workbench.commands.executeCommand('rocketbrain.desktop.switchEditorOrTool');
  const switcher = workbench.root.children.find(child => child.className === 'rb-switcher');
  const before = workbench.events.length;
  key(workbench, 'b');
  await flush();
  assert.equal(workbench.root.children.includes(switcher), false);
  assert.ok(workbench.events.slice(before).some(event => event.includes('rocketbrain.bookmarks.view')),
    JSON.stringify(workbench.events.slice(before)));
});
