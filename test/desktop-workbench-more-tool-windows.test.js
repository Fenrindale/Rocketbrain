'use strict';

// DataGrip's More Tool Windows button in the header tool window bar.

const assert = require('node:assert/strict');
const { setImmediate: flush } = require('node:timers/promises');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const openMore = async workbench => {
  await flush();
  workbench.button('More Database Tool Windows').listeners.get('click')();
  await flush();
  return workbench.root.children.find(child => child.className.includes('rb-more-tool-windows-menu'));
};
const row = (menu, label) => menu.children.find(item => item.attributes.get('aria-label') === label);
const text = item => item.children.map(part => part.textContent ?? '');

test('More Tool Windows drops DataGrip\'s tool window list below the button, with shortcuts and pins', async () => {
  const workbench = createWorkbench('datagrip', false, 1, []);
  const menu = await openMore(workbench);
  assert.ok(menu, 'the list opens in the window rather than in a quick pick');
  assert.equal(menu.attributes.get('aria-label'), 'More Tool Windows');
  assert.deepEqual(menu.children.map(item => item.attributes.get('aria-label')), ['Commit', 'Database Explorer',
    'Agent Sessions', 'Find', 'Files', 'Debug', 'Problems', 'Structure', 'Database Output', 'Version Control',
    'Bookmarks', 'Coverage', 'Database Changes', 'Hierarchy', 'Learn', 'Notifications', 'Run', 'Services',
    'Terminal', 'TODO']);
  assert.deepEqual(text(row(menu, 'Commit')).slice(1, 3), ['Commit', 'Alt+0']);
  assert.deepEqual(text(row(menu, 'Database Output')).slice(1, 3), ['Database Output', 'Alt+8']);
  assert.deepEqual(text(row(menu, 'Terminal')).slice(1, 3), ['Terminal', 'Alt+F12']);
  // The list sits just below the button, and the first row is selected.
  assert.equal(menu.style.top, '74px');
  assert.equal(menu.style.left, '10px');
  assert.ok(menu.children[0].classList.contains('rb-selected'));
  // Rows Rocketbrain has no tool window for stay in the list, disabled.
  assert.equal(row(menu, 'Agent Sessions').disabled, true);
  assert.equal(row(menu, 'Services').disabled, false);
  assert.equal(row(menu, 'Bookmarks').disabled, false, 'DataGrip opens Bookmarks from this list');
  // DataGrip opens Hierarchy and Coverage on the right, and Database Changes below.
  for (const label of ['Hierarchy', 'Coverage', 'Database Changes']) assert.equal(row(menu, label).disabled, false, label);
  // The three tool windows in the bar show their pin; the others that Rocketbrain has can be pinned.
  const pin = label => row(menu, label).children.at(-1);
  for (const label of ['Database Explorer', 'Database Output', 'Files']) assert.ok(pin(label).classList.contains('rb-pinned'), label);
  assert.deepEqual(['Commit', 'Agent Sessions'].map(label => [pin(label).classList.contains('rb-pinned'), pin(label).classList.contains('rb-unpinnable')]), [[false, false], [false, true]]);
});

test('a pin in More Tool Windows unpins the tool window and keeps the list open; a row opens its tool window', async () => {
  const workbench = createWorkbench('datagrip', false, 1, []);
  const menu = await openMore(workbench);
  const header = workbench.header.children.find(group => group.className === 'rb-database-top-tools');
  const pinned = () => header.children[0].children.map(item => item.attributes.get('aria-label'));
  assert.deepEqual(pinned(), ['Database Explorer', 'Database Output', 'Files']);
  const pin = row(menu, 'Files').children.at(-1);
  pin.listeners.get('click')({ preventDefault() {}, stopPropagation() {} });
  assert.deepEqual(pinned(), ['Database Explorer', 'Database Output']);
  assert.equal(pin.classList.contains('rb-pinned'), false);
  assert.ok(workbench.root.children.includes(menu), 'the pin keeps the list open');
  pin.listeners.get('click')({ preventDefault() {}, stopPropagation() {} });
  assert.deepEqual(pinned(), ['Database Explorer', 'Database Output', 'Files']);
  row(menu, 'Database Output').listeners.get('click')();
  await flush();
  assert.equal(workbench.root.children.includes(menu), false);
  assert.ok(workbench.events.some(event => event[0] === 'open-container' &&
    event[1] === 'workbench.view.extension.rocketbrain-query-panel'));
});

test('Database Changes opens below from DataGrip\'s More list and gets no button on the bar', async () => {
  const workbench = createWorkbench('datagrip', false, 1, []);
  const menu = await openMore(workbench);
  const header = workbench.header.children.find(group => group.className === 'rb-database-top-tools');
  assert.equal(row(menu, 'Database Changes').children.at(-1).classList.contains('rb-pinned'), false);
  row(menu, 'Database Changes').listeners.get('click')();
  await flush();
  assert.ok(workbench.events.some(event => event[0] === 'open-container' && event[1] === 'workbench.view.extension.rocketbrain-database-changes'));
  assert.equal(workbench.kinds.get('workbench.view.extension.rocketbrain-database-changes'), 1, 'it stands in the lower area');
  assert.deepEqual(header.children[0].children.map(item => item.attributes.get('aria-label')), ['Database Explorer', 'Database Output', 'Files']);
});

test('More Tool Windows moves its selection with the arrow keys past disabled rows and closes on Escape', async () => {
  const workbench = createWorkbench('datagrip', false, 1, []);
  const menu = await openMore(workbench);
  const keydown = workbench.documentListeners.get('keydown');
  const press = key => keydown({ key, preventDefault() {}, stopPropagation() {} });
  const selected = () => menu.children.find(item => item.classList.contains('rb-selected')).attributes.get('aria-label');
  press('ArrowDown');
  assert.equal(selected(), 'Database Explorer');
  press('ArrowDown');
  assert.equal(selected(), 'Find', 'Agent Sessions is disabled');
  press('ArrowUp');
  assert.equal(selected(), 'Database Explorer');
  press('Escape');
  assert.equal(workbench.root.children.includes(menu), false);
});

test('Messages, Evaluate JSONPath and the windows of the dependencies join the bars, the More list and View > Tool Windows once they were used', async () => {
  const workbench = createWorkbench('intellij', false, 1, []), rows = async () => { workbench.button('More Tools').listeners.get('click')(); await flush(); const menu = workbench.root.children.findLast(child => child.className.includes('rb-more-tool-windows-beside')), found = menu.children.map(item => item.attributes.get('aria-label')); workbench.button('More Tools').listeners.get('click')(); await flush(); return found; };
  await flush(); const used = () => workbench.contextValue('rocketbrain.usedTools').split(',');
  for (const label of ['Messages', 'Evaluate JSONPath', 'Dependency Viewer', 'Module Dependencies']) {
    assert.equal(workbench.button(label).hidden, true, label); assert.ok(!(await rows()).includes(label)); assert.ok(!used().includes(label));
    workbench.button(label).click(); await flush(); assert.equal(workbench.button(label).hidden, false, label); assert.ok(used().includes(label), label);
  }
});

test('IntelliJ IDEA\'s More button lists the tool windows that are not on a bar beside itself, without pins', async () => {
  const workbench = createWorkbench('intellij', false, 1, []);
  await flush();
  workbench.button('More Tools').listeners.get('click')();
  await flush();
  const menu = workbench.root.children.find(child => child.className.includes('rb-more-tool-windows-beside'));
  assert.ok(menu);
  assert.deepEqual(menu.children.map(item => item.attributes.get('aria-label')), ['Commit', 'Find', 'Run', 'Debug',
    'Bookmarks', 'Coverage', 'Endpoints', 'Hierarchy', 'Learn', 'TODO', 'Java Tools']);
  assert.deepEqual(text(row(menu, 'Run')).slice(1), ['Run', 'Alt+4']);
  // The list opens to the right of the button, level with its top.
  assert.equal(menu.style.left, '43px');
  assert.equal(menu.style.top, '40px');
  assert.ok(menu.children.every(item => !item.children.some(part => part.className.includes('rb-more-tool-window-pin'))));
  // Endpoints opens its tool window; Learn has none in Rocketbrain.
  assert.equal(row(menu, 'Endpoints').disabled, false);
  assert.equal(row(menu, 'Learn').disabled, true);
  row(menu, 'Bookmarks').listeners.get('click')();
  await flush();
  assert.equal(workbench.root.children.includes(menu), false);
  assert.ok(workbench.events.some(event => event[0] === 'open-view' && event[1] === 'rocketbrain.bookmarks.view'));
  // Java Tools (Spring & JPA Analysis, Java Projects, Kotlin Coroutines) is ours: no bar and no menu of the original names it.
  workbench.button('More Tools').listeners.get('click')();
  await flush();
  const again = workbench.root.children.findLast(child => child.className.includes('rb-more-tool-windows-beside'));
  assert.equal(row(again, 'Java Tools').disabled, false);
  row(again, 'Java Tools').listeners.get('click')();
  await flush();
  assert.ok(workbench.events.some(event => event[0] === 'open-container' && event[1] === 'workbench.view.extension.rocketbrain-java-tools'));
});
