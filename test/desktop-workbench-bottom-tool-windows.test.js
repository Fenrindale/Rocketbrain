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

test('the first Database Output of a new DataGrip layout is a third of the window high, as in DataGrip', async () => {
  const workbench = createWorkbench('datagrip');
  await flush();
  const heights = () => workbench.events.filter(event => event[0] === 'size' && event[1] === 'workbench.parts.panel').map(event => event[3]);
  await workbench.openView('rocketbrain.results');
  await flush();
  // The window is 900 high: 297 is 33%, DataGrip's 324 of 992.
  assert.deepEqual(heights(), [297]);
  await workbench.commands.executeCommand('workbench.action.closePanel');
  await flush();
  await workbench.openView('rocketbrain.results');
  await flush();
  assert.deepEqual(heights(), [297], 'only the first opening sets the height');
});

test('Database Output draws its header in its view, so the part hides its title row and the view opens the recorded Options menu', async () => {
  const output = 'workbench.view.extension.rocketbrain-query-panel';
  const panelOptions = {}, laidOut = [], part = { options: panelOptions, layout(...place) { laidOut.push([...place, panelOptions.titleHeight?.()]); } };
  // The layout of the window passes over a part whose place and size are what they were.
  const workbench = createWorkbench('datagrip', false, 1, [], { layout: { parts: new Map([['workbench.parts.panel', part]]), layout() {} } });
  await flush();
  part.layout(1400, 300, 600, 0);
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
  assert.deepEqual(laidOut, [[1400, 300, 600, 0, undefined], [1400, 300, 600, 0, 0]], 'the part takes the height of its title in at once');
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.toolWindowOptions', { x: 'left', y: 30 }), false);
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.toolWindowOptions', { x: 600, y: 30 }), true);
  const popup = () => workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  const rows = () => popup().children.map(row => row.attributes.get('role') === 'separator' ? '-'
    : (row.children[0] ?? row).textContent + ((row.children[0] ?? row).disabled ? ' (disabled)' : ''));
  assert.deepEqual(rows(), ['Close All', 'Group Tabs', 'View Mode', 'Move to', 'Resize', '-', 'Remove from Sidebar (disabled)', '-',
    'Hide', '-', 'Help (disabled)']);
  // The menu opens under the view's Options button: the view's corner plus the button's point.
  assert.equal(popup().style.top, '70px');
  const start = workbench.events.length;
  popup().children[0].children[0].click();
  await flush();
  assert.ok(workbench.events.slice(start).some(event => event[0] === 'command' && event[1] === 'rocketbrain.results.closeAllTabs'));
  assert.equal(popup(), undefined);
  // Group Tabs is a check row: the results view keeps the choice and sets the context key the check mark reads.
  const groupTabs = () => popup().children[1].children[0];
  await workbench.commands.executeCommand('rocketbrain.desktop.toolWindowOptions', { x: 600, y: 30 });
  assert.equal(groupTabs().getAttribute('role'), 'menuitemcheckbox');
  assert.equal(groupTabs().getAttribute('aria-checked'), 'false');
  groupTabs().click();
  await flush();
  assert.ok(workbench.events.slice(start).some(event => event[0] === 'command' && event[1] === 'rocketbrain.results.toggleGroupTabs'));
  workbench.updateContext('rocketbrain.results.groupTabs', true);
  await workbench.commands.executeCommand('rocketbrain.desktop.toolWindowOptions', { x: 600, y: 30 });
  assert.equal(groupTabs().getAttribute('aria-checked'), 'true');
  workbench.documentListeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
  await flush();
  // Hide in the menu and the view's Hide button close the tool window, and the part gets its title row back.
  await workbench.commands.executeCommand('rocketbrain.desktop.toolWindowOptions', { x: 600, y: 30 });
  popup().children.find(row => (row.children[0] ?? row).textContent === 'Hide').children[0].click();
  await flush();
  assert.notEqual(workbench.visible.get(1), output);
  assert.equal(panel.classList.contains('rb-title-in-view'), false);
  assert.equal(panelOptions.titleHeight, undefined);
  assert.deepEqual(laidOut.at(-1), [1400, 300, 600, 0, undefined]);
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.hideToolWindow'), false);
  await workbench.openView('rocketbrain.results');
  await flush();
  assert.equal(panel.classList.contains('rb-title-in-view'), true);
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.hideToolWindow'), true);
  await flush();
  assert.notEqual(workbench.visible.get(1), output);
  assert.equal(panel.classList.contains('rb-title-in-view'), false);
});

test('a key pressed in the Database Output webview counts as focus in the bottom tool window', async () => {
  const workbench = createWorkbench('datagrip');
  await flush();
  await workbench.openView('rocketbrain.results');
  await flush();
  // Code OSS draws the webview frame over the bottom part, outside the part's element, so panelFocus stays false.
  const panel = workbench.part('workbench.parts.panel');
  panel.getBoundingClientRect = () => ({ left: 0, top: 500, right: 1400, bottom: 850, width: 1400, height: 350 });
  const frame = workbench.root.ownerDocument.createElement('iframe');
  frame.tagName = 'IFRAME';
  frame.getBoundingClientRect = () => ({ left: 10, top: 540, right: 900, bottom: 840, width: 890, height: 300 });
  frame.focus();
  const keydown = workbench.windowListeners.get('keydown');
  keydown({ key: "'", ctrlKey: true, shiftKey: true });
  assert.equal(workbench.contextValue('rocketbrain.panelWebviewFocus'), true);
  // A webview over another part, or a focused element that is not a frame, does not count.
  frame.getBoundingClientRect = () => ({ left: 10, top: 40, right: 400, bottom: 400, width: 390, height: 360 });
  keydown({ key: "'", ctrlKey: true, shiftKey: true });
  assert.equal(workbench.contextValue('rocketbrain.panelWebviewFocus'), false);
  frame.getBoundingClientRect = () => ({ left: 10, top: 540, right: 900, bottom: 840, width: 890, height: 300 });
  frame.tagName = 'DIV';
  keydown({ key: "'", ctrlKey: true, shiftKey: true });
  assert.equal(workbench.contextValue('rocketbrain.panelWebviewFocus'), false);
});

test('Maximize Tool Window on a left or right tool window takes the editor\'s width and keeps the other side', async () => {
  const workbench = createWorkbench('datagrip');
  await flush();
  const sizes = workbench.partSizes, store = sizes.set.bind(sizes);
  const sizeEvents = () => workbench.events.filter(event => event[0] === 'size').map(event => [event[1].split('.').at(-1), event[2]]);
  for (const [command, part, other] of [['rocketbrain.desktop.toggleMaximizedAuxiliaryBar', 'auxiliarybar', 'sidebar'],
    ['rocketbrain.desktop.toggleMaximizedSideBar', 'sidebar', 'auxiliarybar']]) {
    const before = sizes.get('workbench.parts.' + part).width, otherBefore = sizes.get('workbench.parts.' + other).width;
    // Like the grid, a part wider than the editor can give takes the rest from the other side tool window.
    sizes.set = (key, value) => {
      store(key, value);
      if (key === 'workbench.parts.' + part && value.width > before) store('workbench.parts.' + other, { width: 170, height: 800 });
      return sizes;
    };
    const start = sizeEvents().length;
    await workbench.commands.executeCommand(command);
    assert.deepEqual(sizeEvents().slice(start), [[part, before + 600], [other, otherBefore]], command);
    await workbench.commands.executeCommand(command);
    assert.deepEqual(sizeEvents().slice(start + 2), [[part, before]], 'the second press restores ' + part);
  }
  // Hiding a maximized tool window forgets its width, so the next press maximizes again.
  sizes.set = store;
  await workbench.commands.executeCommand('rocketbrain.desktop.toggleMaximizedSideBar');
  const shown = workbench.visible.get(0);
  workbench.hidePart('workbench.parts.sidebar');
  workbench.visible.set(0, shown);
  const start = sizeEvents().length;
  await workbench.commands.executeCommand('rocketbrain.desktop.toggleMaximizedSideBar');
  assert.ok(sizeEvents().slice(start)[0][1] > 600);
});

// Java mode was left without a bottom window: its side bar is as high as the window. Set while Database Output still stood below it,
// that height squeezed the output to its smallest, and Code OSS opened it that low the next time (installed 0.494.0).
test('a layout hides what it does not show before it sizes the rest', async () => {
  const java = {
    locations: {}, viewLocations: {}, visible: { sidebar: 'workbench.view.extension.rocketbrain' }, parts: { sidebar: true, auxiliary: false, panel: false },
    sizes: { sidebar: { width: 300, height: 780 }, panel: { width: 1400, height: 300 } }, structureVisible: false, panelPosition: 2, sideBarPosition: 0,
  };
  const workbench = createWorkbench('datagrip', false, 1, [], { profileStorage: new Map([
    ['rocketbrain.workbench.layout.java', 'custom'], ['rocketbrain.workbench.layoutState.java', JSON.stringify(java)]]) });
  await flush();
  await workbench.openView('rocketbrain.results');
  await flush();
  const from = workbench.events.length;
  workbench.button('Java Mode').listeners.get('click')();
  for (let turn = 0; turn < 5; turn++) await flush();
  const now = workbench.events.slice(from), hidden = now.findIndex(event => event[0] === 'hidden' && event[1] === true && event[2] === 'workbench.parts.panel');
  const sized = now.findIndex(event => event[0] === 'size' && event[1] === 'workbench.parts.sidebar' && event[3] === 780);
  assert.ok(hidden >= 0 && sized >= 0, JSON.stringify(now));
  assert.ok(hidden < sized, 'Database Output is gone before the side bar grows');
});

// Select Opened File stood as it was when Files was last drawn, whatever file came to the front.
test('Select Opened File of Files turns on and off with the file in front', async () => {
  const workbench = createWorkbench('datagrip');
  await flush();
  workbench.viewExpanded.delete('rocketbrain.dbFiles');
  workbench.viewContainers.set('rocketbrain.dbFiles', 'workbench.view.extension.rocketbrain-database-files');
  const button = name => workbench.toolHeader('auxiliarybar').children.find(item => item.className === 'rb-files-header-actions')?.children.find(item => item.attributes.get('aria-label') === name);
  const states = [];
  for (const [key, value] of [['isWorkspaceTrusted', true], ['rocketbrain.dbFiles.canSelectOpenedFile', true], ['rocketbrain.dbFiles.canSelectOpenedFile', false], ['rocketbrain.dbFiles.canSelectOpenedFile', true]]) {
    workbench.updateContext(key, value); states.push(button('Select Opened File')?.disabled);
  }
  assert.deepEqual(states.slice(1), [false, true, false]);
  // Trust given or taken while the window stands does the same for Attach Directory to Project.
  assert.equal(button('Attach Directory to Project').disabled, false); workbench.updateContext('isWorkspaceTrusted', false); assert.equal(button('Attach Directory to Project').disabled, true);
});
