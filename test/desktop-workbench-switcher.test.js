'use strict';

// The Switcher of IntelliJ IDEA and DataGrip, opened with Ctrl+Tab.

const assert = require('node:assert/strict');
const { setImmediate: flush } = require('node:timers/promises');
const path = require('node:path');
const test = require('node:test');
const { buildSync } = require('esbuild');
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
  const switcher = workbench.root.children.find(child => child.className.startsWith('rb-switcher '));
  const [title, body, footer] = switcher.children;
  const [tools, files] = body.children;
  assert.equal(title.textContent, 'Switcher');
  assert.equal(tools.attributes.get('aria-label'), 'Tool windows');
  assert.equal(files.attributes.get('aria-label'), 'Files');
  // Opened with Ctrl held, the original shows no tool window shortcuts and no Recent Locations row. Coverage is on its list too.
  assert.deepEqual(tools.children.map(row => row.children.map(part => part.textContent ?? '').filter(Boolean).join(' ')), [
    '0 Terminal', '1 Database Explorer', '4 Files', '6 Problems', '7 Structure', '8 Database Output', '9 Version Control',
    'B Bookmarks', 'C Coverage', 'D Database Changes', 'N Notifications', 'T TODO']);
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

test('the keys follow the Alt digits, then the first letters, then the digits that are left', () => {
  const made = { exports: {} }, source = path.join(__dirname, '..', 'desktop', 'workbench', 'rocketbrainToolWindowLayouts.ts');
  new Function('module', 'exports', 'require', buildSync({ entryPoints: [source], bundle: true, format: 'cjs', write: false }).outputFiles[0].text)(made, made.exports, require);
  const keys = list => [...made.exports.switcherKeys(list.map(item => { const [label, shortcut] = item.split(' = '); return { label, shortcut }; }))].map(([label, key]) => `${key} ${label}`).sort();
  // Read from IntelliJ IDEA 2026.3 and DataGrip 2026.3.
  assert.deepEqual(keys(['Commit = Alt+0', 'Project = Alt+1', 'Agent Sessions = Alt+2', 'Find = Alt+3', 'Build', 'Terminal = Alt+F12', 'Problems = Alt+6', 'Structure = Alt+7', 'Services = Alt+8', 'Git = Alt+9', 'Bookmarks', 'Coverage', 'Endpoints', 'Hierarchy', 'Notifications', 'TODO']),
    ['0 Commit', '1 Project', '2 Agent Sessions', '3 Find', '4 Build', '5 Terminal', '6 Problems', '7 Structure', '8 Services', '9 Git', 'B Bookmarks', 'C Coverage', 'E Endpoints', 'H Hierarchy', 'N Notifications', 'T TODO']);
  assert.deepEqual(keys(['Commit = Alt+0', 'Database Explorer = Alt+1', 'Agent Sessions = Alt+2', 'Terminal = Alt+F12', 'Files = Alt+4', 'Problems = Alt+6', 'Structure = Alt+7', 'Database Output = Alt+8', 'Git = Alt+9', 'Bookmarks', 'Database Changes', 'TODO']),
    ['0 Commit', '1 Database Explorer', '2 Agent Sessions', '3 Terminal', '4 Files', '6 Problems', '7 Structure', '8 Database Output', '9 Git', 'B Bookmarks', 'D Database Changes', 'T TODO']);
});

test('the Switcher closes on Escape without opening anything, and the pinned Switcher has shortcuts and Recent Locations', async () => {
  const workbench = createWorkbench('datagrip', false, 1, []);
  await flush();
  await workbench.commands.executeCommand('rocketbrain.desktop.switchEditorOrTool');
  let switcher = workbench.root.children.find(child => child.className.startsWith('rb-switcher '));
  const before = workbench.events.length;
  key(workbench, 'Escape');
  assert.equal(workbench.root.children.includes(switcher), false);
  assert.equal(workbench.windowListeners.has('keydown'), false);
  assert.equal(workbench.events.length, before);
  await workbench.commands.executeCommand('rocketbrain.desktop.switchEditorOrTool', { pinned: true });
  switcher = workbench.root.children.find(child => child.className.startsWith('rb-switcher '));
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
  const switcher = workbench.root.children.find(child => child.className.startsWith('rb-switcher '));
  const before = workbench.events.length;
  key(workbench, 'b');
  await flush();
  assert.equal(workbench.root.children.includes(switcher), false);
  assert.ok(workbench.events.slice(before).some(event => event.includes('rocketbrain.bookmarks.view')),
    JSON.stringify(workbench.events.slice(before)));
});

test('the selected Switcher file row ends with a button that opens the file in a split on the right', async () => {
  const editor = name => ({ getName: () => name, getDescription: () => '', resource: undefined, isDisposed: () => false });
  const app = editor('App.java'), pom = editor('pom.xml');
  const group = { contains: candidate => [app, pom].includes(candidate) };
  const workbench = createWorkbench('intellij', false, 1, [], {
    editors: [{ editor: app, groupId: 3 }, { editor: pom, groupId: 3 }], getGroup: id => id === 3 ? group : undefined,
  });
  await flush();
  await workbench.commands.executeCommand('rocketbrain.desktop.switchEditorOrTool');
  const switcher = workbench.root.children.find(child => child.className.startsWith('rb-switcher '));
  const [tools, files] = switcher.children[1].children;
  const split = row => row.children.find(part => part.className.includes('rb-switcher-split'));
  assert.deepEqual(files.children.map(row => split(row)?.attributes.get('aria-label')), ['Open in Right Split', 'Open in Right Split']);
  assert.equal(tools.children.some(row => split(row)), false, 'tool window rows have no split button');
  // The second file is selected; its button opens it beside the active group (-2 is SIDE_GROUP) and closes the Switcher.
  let reachedRow = false;
  split(files.children[1]).listeners.get('click')({ stopPropagation() { reachedRow = true; } });
  await flush();
  assert.ok(reachedRow, 'the click stops at the button, so the row does not also open the file in its own group');
  assert.equal(workbench.root.children.includes(switcher), false);
  assert.deepEqual(workbench.events.filter(event => event[0] === 'open-editor').map(event => [event[1].getName(), event[3]]), [['pom.xml', -2]]);
});
