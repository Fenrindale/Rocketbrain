'use strict';

// Bookmarks is a Left Bottom tool window in IntelliJ IDEA and DataGrip 2026.3: it opens in the lower half of the left side,
// below Project or Database Explorer, with its own header. Both originals show the same Bookmarks menus.

const assert = require('node:assert/strict');
const { setImmediate: flush } = require('node:timers/promises');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const bookmarks = 'rocketbrain.bookmarks.view';
const tops = { datagrip: ['Database Explorer', 'workbench.view.extension.rocketbrain-database'],
  intellij: ['Project', 'workbench.view.extension.rocketbrain'] };
const optionsRows = ['Group Line Bookmarks by File', 'Ask Before Rewriting Mnemonic', 'Ask Before Deleting Multiple Bookmarks',
  '-', 'Enable Preview Tab', 'Navigate with Single Click', '-', 'Speed Search', '-', 'View Mode', 'Move to', 'Resize', '-',
  'Remove from Sidebar', '-', 'Help'];
const headerRows = ['Ask Before Rewriting Mnemonic', 'Ask Before Deleting Multiple Bookmarks', '-', 'Speed Search', '-',
  'View Mode', 'Move to', 'Resize', '-', 'Remove from Sidebar', '-', 'Hide', '-', 'Help'];
const event = (target, extra = {}) => ({ target, clientX: 120, clientY: 300, preventDefault() {}, stopPropagation() {},
  stopImmediatePropagation() {}, ...extra });

async function openBookmarks(mode) {
  const [topTitle, top] = tops[mode];
  const workbench = createWorkbench(mode, false, 1, [], { sidebarPaneTitles: [topTitle, 'Bookmarks'] });
  await flush();
  if (workbench.visible.get(0) !== top) await workbench.commands.executeCommand(top);
  assert.equal(workbench.visible.get(0), top, `${topTitle} is open on the left`);
  // B in the Switcher opens Bookmarks.
  await workbench.commands.executeCommand('rocketbrain.desktop.switchEditorOrTool');
  workbench.windowListeners.get('keydown')({ key: 'b', preventDefault() {}, stopImmediatePropagation() {} });
  await flush(); await flush();
  return { workbench, top, topTitle };
}

for (const mode of ['datagrip', 'intellij']) {
  test(`${mode} Bookmarks splits below ${tops[mode][0]} with its own header and menus`, async () => {
    const { workbench, top, topTitle } = await openBookmarks(mode);
    assert.deepEqual(workbench.moveCalls.filter(call => call[1] === bookmarks), [['view-container', bookmarks, top, 'rocketbrain-tool-window-place']]);
    assert.equal(workbench.visible.get(0), top, `${topTitle} stays open above Bookmarks`);
    assert.ok(workbench.events.some(([kind, id]) => kind === 'open-view' && id === bookmarks));
    const sidebar = workbench.part('workbench.parts.sidebar');
    const header = sidebar.querySelectorAll('.monaco-pane-view .pane-header').find(item => item.children[0].textContent === 'Bookmarks');
    assert.ok(header.classList.contains('rb-left-bottom-header'));
    const [options, hide] = header.children.slice(-2);
    assert.deepEqual([options.getAttribute('aria-label'), hide.getAttribute('aria-label')], ['Options for Bookmarks', 'Hide']);
    // The composite title stays the header of the tool window above.
    assert.equal(workbench.toolHeader('sidebar').children.find(child => child.className.includes('rb-tool-header-options'))
      .getAttribute('aria-label'), `Options for ${topTitle}`);
    const menu = () => workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
    const rows = () => menu().children.map(row => row.attributes.get('role') === 'separator' ? '-' : (row.children[0] ?? row).textContent);
    let folded = false;
    header.listeners.get('click')(event(options, { stopImmediatePropagation() { folded = true; } }));
    assert.ok(folded, 'the Options click does not reach the pane header, so the pane does not fold');
    assert.deepEqual(rows(), optionsRows);
    workbench.documentListeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
    header.listeners.get('contextmenu')(event(header));
    assert.deepEqual(rows(), headerRows);
    workbench.documentListeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
    // Hide closes Bookmarks alone and gives it back to its own container.
    header.listeners.get('click')(event(hide));
    assert.ok(workbench.events.some(([kind, id]) => kind === 'close-view' && id === bookmarks));
    assert.deepEqual(workbench.moveCalls.filter(call => call[1] === bookmarks).at(-1), ['view-container', bookmarks, bookmarks, 'rocketbrain-tool-window-place']);
    assert.ok(!workbench.events.some(([kind, id]) => kind === 'close-container' && id === top), `${topTitle} stays open`);
  });
}

test('Shift+Escape in a split Bookmarks hides Bookmarks alone', async () => {
  const { workbench, top } = await openBookmarks('datagrip');
  workbench.focus('workbench.parts.sidebar', bookmarks);
  await workbench.commands.executeCommand('rocketbrain.desktop.hideActiveToolWindow');
  assert.ok(workbench.events.some(([kind, id]) => kind === 'close-view' && id === bookmarks));
  assert.ok(!workbench.events.some(([kind, id]) => kind === 'close-container' && id === top));
  assert.equal(workbench.moveCalls.filter(call => call[1] === bookmarks).at(-1)[2], bookmarks);
});

test('with the left side closed, Bookmarks opens alone on the left', async () => {
  const workbench = createWorkbench('datagrip', false, 1, [], { sidebarPaneTitles: ['Database Explorer', 'Bookmarks'] });
  await flush();
  workbench.hidePart('workbench.parts.sidebar');
  await workbench.commands.executeCommand('rocketbrain.desktop.switchEditorOrTool');
  workbench.windowListeners.get('keydown')({ key: 'b', preventDefault() {}, stopImmediatePropagation() {} });
  await flush(); await flush();
  assert.deepEqual(workbench.moveCalls.filter(call => call[1] === bookmarks), []);
  assert.equal(workbench.visible.get(0), bookmarks);
});

test('the Bookmarks tool window command opens it the way its tool window button does', async () => {
  const workbench = createWorkbench('intellij', false, 1, [], { sidebarPaneTitles: ['Project', 'Bookmarks'] });
  await flush();
  if (workbench.visible.get(0) !== tops.intellij[1]) await workbench.commands.executeCommand(tops.intellij[1]);
  await workbench.commands.executeCommand('rocketbrain.desktop.focusBookmarksToolWindow');
  await flush();
  assert.deepEqual(workbench.moveCalls.filter(call => call[1] === bookmarks), [['view-container', bookmarks, tops.intellij[1], 'rocketbrain-tool-window-place']]);
});

// Structure splits below Project in IntelliJ IDEA (Left Bottom) and below Files in DataGrip (Right Bottom).
test('DataGrip Structure opens below Files on the right with its own header', async () => {
  const files = 'workbench.view.extension.rocketbrain-database-files';
  // Code OSS titles the pane Outline; the header shows Structure, as the originals do.
  const workbench = createWorkbench('datagrip', false, 1, [], { auxiliaryPaneTitles: ['Files', 'Outline'] });
  await flush();
  assert.equal(workbench.visible.get(2), files, 'DataGrip opens Files on the right');
  await workbench.commands.executeCommand('rocketbrain.desktop.switchEditorOrTool');
  workbench.windowListeners.get('keydown')({ key: '7', preventDefault() {}, stopImmediatePropagation() {} });
  await flush(); await flush();
  assert.deepEqual(workbench.moveCalls.filter(call => call[1] === 'outline').at(-1), ['view-container', 'outline', files, 'rocketbrain-tool-window-place']);
  assert.ok(workbench.events.some(event => event[0] === 'command' && event[1] === 'outline.focus'));
  assert.equal(workbench.visible.get(2), files, 'Files stays open above Structure');
  const header = workbench.part('workbench.parts.auxiliarybar').querySelectorAll('.monaco-pane-view .pane-header')
    .find(item => item.children[0].textContent === 'Structure');
  assert.ok(header.classList.contains('rb-left-bottom-header'));
  // DataGrip 2026.3 shows the same Structure menus as IntelliJ IDEA.
  const menu = () => workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  const rows = () => menu().children.map(row => row.attributes.get('role') === 'separator' ? '-' : (row.children[0] ?? row).textContent);
  const structureRows = ['Expand All', 'Collapse All', '-', 'Navigate with Single Click', 'Always Select Opened Element', '-',
    'Speed Search', '-', 'View Mode', 'Move to', 'Resize', '-', 'Remove from Sidebar'];
  header.listeners.get('click')(event(header.children.find(child => child.className.includes('rb-left-bottom-options'))));
  assert.deepEqual(rows(), structureRows);
  workbench.documentListeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
  header.listeners.get('contextmenu')(event(header));
  assert.deepEqual(rows(), [...structureRows, '-', 'Hide']);
  workbench.documentListeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
  const hide = header.children.find(child => child.className.includes('rb-left-bottom-hide'));
  header.listeners.get('click')(event(hide));
  assert.ok(workbench.events.some(([kind, id]) => kind === 'close-view' && id === 'outline'));
  // It keeps its side, in a container of its own.
  assert.deepEqual(workbench.moveCalls.filter(call => call[1] === 'outline').at(-1), ['view', 'outline', 2]);
  assert.ok(!workbench.events.some(([kind, id]) => kind === 'close-container' && id === files));
});

test('with its side closed, Structure opens alone there and leaves Project or Files hidden', async () => {
  for (const [mode, side, part] of [['intellij', 0, 'workbench.parts.sidebar'], ['datagrip', 2, 'workbench.parts.auxiliarybar']]) {
    const workbench = createWorkbench(mode, false, 1, [], { sidebarPaneTitles: ['Project', 'Structure'], auxiliaryPaneTitles: ['Files', 'Structure'] });
    await flush();
    workbench.hidePart(part);
    await workbench.commands.executeCommand('rocketbrain.desktop.focusStructureToolWindow');
    await flush(); await flush();
    // Code OSS makes a container for the view on that side.
    assert.deepEqual(workbench.moveCalls.filter(call => call[1] === 'outline').at(-1), ['view', 'outline', side], mode);
    assert.equal(workbench.visible.get(side), 'outline', mode);
    assert.equal(workbench.button('Structure').attributes.get('aria-pressed'), 'true', mode);
  }
});

test('Alt+7 opens Structure below Project, as the tool window button does', async () => {
  const workbench = createWorkbench('intellij', false, 1, [], { sidebarPaneTitles: ['Project', 'Structure'] });
  await flush();
  await workbench.commands.executeCommand('rocketbrain.desktop.focusStructureToolWindow');
  await flush();
  assert.deepEqual(workbench.moveCalls.filter(call => call[1] === 'outline').at(-1),
    ['view-container', 'outline', tops.intellij[1], 'rocketbrain-tool-window-place']);
  assert.equal(workbench.button('Structure').attributes.get('aria-pressed'), 'true');
});
