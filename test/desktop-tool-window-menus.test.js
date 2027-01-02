'use strict';

// The menus of the Find, Build and TODO tool windows: the title, the Options (⋮) button and the tabs, with View Options
// (docs/desktop-04560-tool-window-menus.md). IntelliJ IDEA and DataGrip have the same rows.
const assert = require('node:assert/strict');
const { setImmediate: flush } = require('node:timers/promises');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const shared = ['View Mode', 'Move to', 'Resize', '-', 'Remove from Sidebar'], choices = ['Navigate with Single Click', 'Sort Members Alphabetically', 'Open Results in New Tab'];

async function open(mode, id, label) {
  const workbench = createWorkbench(mode); await flush(); await flush();
  await workbench.instance.views.openViewContainer(id, true); await flush(); await flush();
  const menu = () => workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu'), row = item => item.children[0] ?? item;
  const named = list => list.map(item => item.attributes.get('role') === 'separator' ? '-' : (row(item).classList.contains('rb-tool-window-context-inner') ? '> ' : '') + (row(item).textContent || item.textContent) + (row(item).disabled && row(item).textContent !== 'Resize' ? ' (disabled)' : '')
    + (row(item).attributes.get('aria-checked') === 'true' ? ' ✓' : ''));
  const find = (text, list = menu().children) => list.map(row).find(item => item.textContent === text);
  const targets = workbench.instance.toolWindowTargets, own = targets.has(id) ? id : [...targets].find(([, item]) => item.label === label && item.kind === 'view')?.[0] ?? id;
  if (own !== id) { await workbench.instance.views.openView(own, true); await flush(); await flush(); }
  const button = workbench.toolHeader('panel').children.find(child => child.className.includes('rb-tool-header-options'));
  return { workbench, named, find, rows: () => named(menu().children),
    show: place => { workbench.instance.showToolWindowContextMenu(button, label, own, targets.get(own)?.kind ?? 'container', place && { x: 40, y: 40 }, undefined, place); },
    choices: () => menu().children.find(item => row(item).textContent === 'View Options').children[1].children,
    async close() { workbench.documentListeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopPropagation() {} }); await flush(); },
    last: () => workbench.events.filter(event => event[0] === 'command').at(-1), menu };
}

for (const mode of ['intellij', 'datagrip']) test(`the menus of Find in ${mode} follow its tabs and keep its choices`, async () => {
  const view = await open(mode, 'workbench.view.extension.rocketbrain-find-panel', 'Find'), { workbench, show, rows, named, find, last } = view;
  const on = new Set(), finding = workbench.instance.finding; finding.option = name => on.has(name);
  // Nothing found yet.
  show(); assert.deepEqual(rows(), ['View Options', '-', 'Speed Search', '-', 'Close All (disabled)', ...shared, '-', 'Help']);
  assert.deepEqual(named(view.choices()), choices); await view.close();
  // One tab.
  for (const name of ['any', 'loose']) on.add(name);
  show('tab'); assert.deepEqual(rows(), ['Close Tab', 'Close All Tabs', 'Close Other Tabs (disabled)', '-', 'Pin Tab', '-', 'Select Next Tab (disabled)', 'Select Previous Tab (disabled)', '-', 'View Options', '-', 'Speed Search', '-',
    'Close All', ...shared, '-', 'Hide', '-', 'Help']);
  find('Pin Tab').click(); await flush(); assert.deepEqual(last(), ['command', 'rocketbrain.desktop.findTab.pin']);
  // Two tabs, the one under the mouse pinned.
  on.delete('loose'); on.add('pinned'); on.add('many');
  show('tab'); assert.deepEqual(rows().slice(0, 16), ['Close Tab', 'Close All Tabs', 'Close Other Tabs', '-', 'Unpin Tab ✓', '-', 'Select Next Tab', 'Select Previous Tab', 'Show List of Tabs', '-', 'View Options', '-', 'Speed Search', '-', 'Close All', 'Group Tabs']);
  find('Close Other Tabs').click(); await flush(); assert.deepEqual(last(), ['command', 'rocketbrain.desktop.findTab.closeOthers']);
  // A press on a choice keeps the menu open and turns its mark at once.
  on.add('sortMembers'); show(); assert.deepEqual(named(view.choices()), ['Navigate with Single Click', 'Sort Members Alphabetically ✓', 'Open Results in New Tab']);
  find('Open Results in New Tab', view.choices()).click(); await flush(); assert.deepEqual(last(), ['command', 'rocketbrain.desktop.findTab.usagesInNewTab']);
  assert.deepEqual(named(view.choices()), ['Navigate with Single Click', 'Sort Members Alphabetically ✓', 'Open Results in New Tab ✓']);
  find('Close All').click(); await flush(); assert.equal(view.menu(), undefined); assert.deepEqual(last(), ['command', 'rocketbrain.desktop.findTab.closeAll']);
});

test('the menus of Build have no View Options and no Help', async () => {
  const { workbench, show, rows, find, last, close } = await open('intellij', 'workbench.view.extension.rocketbrain-build-panel', 'Build'), on = new Set(['any', 'loose']);
  workbench.instance.building.option = name => on.has(name);
  show(); assert.deepEqual(rows(), ['Speed Search', '-', 'Close All', ...shared]); await close();
  show('tab'); assert.deepEqual(rows(), ['Close Tab', 'Close All Tabs', 'Close Other Tabs (disabled)', '-', 'Pin Tab', '-', 'Select Next Tab (disabled)', 'Select Previous Tab (disabled)', '-', 'Speed Search', '-', 'Close All', ...shared, '-', 'Hide']);
  find('Close Tab').click(); await flush(); assert.deepEqual(last(), ['command', 'rocketbrain.desktop.buildTab.close']);
});

for (const mode of ['intellij', 'datagrip']) test(`the menus of TODO in ${mode} have Group By with Flatten View below Packages`, async () => {
  const view = await open(mode, 'workbench.view.extension.rocketbrain-db-todo', 'TODO'), { workbench, show, rows, named, find, last } = view;
  const group = () => named(view.choices());
  show(); assert.deepEqual(rows(), ['View Options', '-', 'Speed Search', '-', 'Group Tabs', ...shared, '-', 'Help']);
  assert.deepEqual(group(), ['Navigate with Single Click', '-', 'Group By', 'Modules', 'Packages', '> Flatten View (disabled)']); await view.close();
  workbench.updateContext('rocketbrain.todo.packages', true); show();
  assert.deepEqual(group(), ['Navigate with Single Click', '-', 'Group By', 'Modules', 'Packages ✓', '> Flatten View']);
  find('Modules', view.choices()).click(); await flush(); assert.deepEqual(last(), ['command', 'rocketbrain.todo.modules']); assert.ok(group().includes('Modules ✓'), 'the menu stays');
  await view.close();
  show('fixedTab'); assert.deepEqual(rows(), ['Close All Tabs (disabled)', 'Close Other Tabs (disabled)', '-', 'Select Next Tab', 'Select Previous Tab', 'Show List of Tabs', '-', 'View Options', '-', 'Speed Search', '-', 'Group Tabs',
    ...shared, '-', 'Hide', '-', 'Help']);
  find('Select Next Tab').click(); await flush(); assert.deepEqual(last(), ['command', 'rocketbrain.desktop.tool.nextTab']);
  show(); find('Speed Search').click(); await flush(); assert.deepEqual(last(), ['command', 'rocketbrain.todo.speedSearch']);
});

for (const mode of ['intellij', 'datagrip']) test(`Find…, Clear All and Mark All Notifications as Read in the menus of Notifications in ${mode}`, async () => {
  const { show, rows, find, last } = await open(mode, 'workbench.view.extension.rocketbrain-db-notifications', 'Notifications');
  show(); assert.deepEqual(rows().slice(0, 5), ['Find…', '-', 'Clear All Notifications', 'Mark All Notifications as Read', '-']);
  for (const [row, command] of [['Clear All Notifications', 'desktop.notificationsClearAll'], ['Find…', 'db.notifications.find'], ['Mark All Notifications as Read', 'desktop.notificationsMarkRead']]) { show(); find(row).click(); await flush(); assert.deepEqual(last(), ['command', `rocketbrain.${command}`]); }
});

test('a right click anywhere in a header opens the menu of its tool window, not that of Code OSS', async () => {
  const workbench = createWorkbench('intellij', false, 1, [], { sidebarPaneTitles: ['Project', 'Structure'] }); await flush(); await flush();
  const under = element => element.children.flatMap(child => [child, ...under(child)]), menu = () => workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  const press = async (header, target) => {
    let isTaken = false; header.listeners.get('contextmenu')({ target, clientX: 80, clientY: 59, preventDefault() { isTaken = true; }, stopImmediatePropagation() {}, stopPropagation() {} });
    const label = menu()?.attributes.get('aria-label'); workbench.documentListeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopPropagation() {} }); await flush(); return [isTaken, label];
  };
  const add = (header, className) => { const bar = workbench.root.ownerDocument.createElement('div'), free = workbench.root.ownerDocument.createElement('ul'); bar.className = className; free.className = 'actions-container'; bar.append(free); header.append(bar); return free; };
  // The word of Project is a list of views, and the bar of its actions reaches over the free place beside it.
  const title = workbench.toolHeader('sidebar'); add(title, 'actions-of-code-oss title-actions'); const places = [title, ...under(title)];
  assert.ok(places.some(place => place.className === 'rb-project-view-selector') && places.some(place => place.className === 'actions-container'));
  for (const place of places) assert.deepEqual(await press(title, place), [true, 'Project tool window'], place.className);
  // A field, such as the filter of Output, keeps the menu with Paste.
  const field = workbench.root.ownerDocument.createElement('input'); field.closest = selector => selector.split(', ').includes('input') ? field : null; title.append(field);
  title.listeners.get('contextmenu')({ target: field, clientX: 80, clientY: 59, preventDefault() { assert.fail('taken'); }, stopImmediatePropagation() {} }); assert.equal(menu(), undefined);
  // The header of a tool window below another one.
  await workbench.commands.executeCommand('rocketbrain.desktop.focusStructureToolWindow'); await flush(); await flush();
  const structure = workbench.part('workbench.parts.sidebar').querySelectorAll('.monaco-pane-view .pane-header')[1], free = add(structure, 'actions');
  for (const place of [structure, free]) assert.deepEqual(await press(structure, place), [true, 'Structure tool window'], place.className);
});

test('Services has the options of its window in both modes, and each window keeps its own', async () => {
  for (const [mode, id, own, other] of [['datagrip', 'workbench.view.extension.rocketbrain-db-services-panel', 'dbServices', 'services'], ['intellij', 'rocketbrain.java.servicesTool', 'services', 'dbServices']]) {
    const { workbench, show, rows, find, last } = await open(mode, id, 'Services');
    show(); assert.deepEqual(rows(), ['Navigate with Single Click', `Always Select Opened Element${mode === 'datagrip' ? ' ✓' : ''}`, 'Always Select Active Service ✓', 'Show Services Tree ✓', 'Configure Services Tool Window', 'Double Click to Run Configuration ✓', '-',
      'Speed Search', '-', ...shared, '-', 'Help'], mode);
    find('Navigate with Single Click').click(); await flush(); assert.deepEqual(last(), ['command', 'rocketbrain.desktop.services.single']);
    assert.deepEqual([workbench.instance[own].option('single'), workbench.instance[other].option('single')], [true, false], mode);
  }
});
