'use strict';

// The menus of the Documentation tool window of DataGrip and IntelliJ IDEA (docs/desktop-04500-documentation-window-menus.md,
// docs/desktop-04510-java-documentation-tabs.md): the header, the Options (⋮) button and the tabs, whose rows follow the tabs the
// window has.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { setImmediate: flush } = require('node:timers/promises');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

test('DataGrip\'s Documentation tool window has the recorded header, Options and tab menus, shown, marked and enabled from its tabs', async () => {
  const workbench = createWorkbench('datagrip');
  await flush();
  // Alone at its side, it has the header of the side.
  if (workbench.visible.has(2)) { workbench.button('Files').listeners.get('click')(); await flush(); }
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
  const checks = ['Show Documentation Popup First ✓', 'Show on Mouse Move ✓'];
  for (const key of ['PopupFirst', 'MouseMove']) workbench.updateContext('rocketbrain.sql.documentation' + key, true);
  // One kept tab, "crate" (DataGrip 2026.3, console_17).
  workbench.updateContext('rocketbrain.sql.documentationHasTabs', true);
  options();
  assert.deepEqual(rows(), [...checks, 'Auto-Update from Source', 'Adjust Font Size…', '-', 'Close All', ...shared, '-', 'Help (disabled)']);
  // A press on a check mark keeps the menu open and turns the mark at once; the other rows close it.
  find('Auto-Update from Source').click();
  await flush();
  assert.deepEqual(lastCommand(), ['command', 'rocketbrain.sql.documentationFollowCaret']);
  assert.equal(find('Auto-Update from Source').attributes.get('aria-checked'), 'true');
  for (const [title, name] of [['Show Documentation Popup First', 'PopupFirst'], ['Show on Mouse Move', 'MouseMove']]) {
    find(title).click();
    await flush();
    assert.deepEqual(lastCommand(), ['command', 'rocketbrain.sql.documentation' + name]);
    assert.equal(find(title).attributes.get('aria-checked'), 'false');
  }
  find('Adjust Font Size…').click();
  await flush();
  assert.deepEqual(lastCommand(), ['command', 'rocketbrain.sql.documentationFontSize']);
  assert.equal(menu(), undefined);
  workbench.updateContext('rocketbrain.sql.documentationFollowsCaret', true);
  header();
  assert.deepEqual(rows(), [...checks, 'Auto-Update from Source ✓', '-', 'Close All', ...shared, '-', 'Hide', '-', 'Help (disabled)']);
  await escape();
  // The tabs stand in the title, and a right click on one opens its menu and leaves the chosen tab as it is.
  const tell = rows => workbench.commands.executeCommand('rocketbrain.desktop.documentationTabs', 'rocketbrain.sql.documentation', rows), tabs = () => title.children.find(child => child.attributes.get('aria-label') === 'Documentation tabs').children;
  const onTab = at => { const tab = tabs()[at]; tab.closest = selector => selector.includes('.rb-terminal-tab') ? tab : null; tab.querySelector = selector => selector === 'button' ? {} : null; title.listeners.get('contextmenu')({ target: tab, clientX: 120, clientY: 60, preventDefault() {}, stopImmediatePropagation() {} }); };
  await tell([{ id: 4, title: 'crate', shown: true }]); assert.deepEqual(tabs().map(tab => [tab.attributes.get('aria-label'), tab.attributes.get('aria-selected')]), [['crate', 'true']]); onTab(0);
  assert.deepEqual(rows(), ['Close Tab', 'Close All Tabs', 'Close Other Tabs (disabled)', '-', 'Select Next Tab (disabled)',
    'Select Previous Tab (disabled)', '-', ...checks, 'Auto-Update from Source ✓', '-', ...shared, '-', 'Hide', '-', 'Help (disabled)']);
  find('Close Tab').click();
  await flush();
  assert.equal(JSON.stringify(lastCommand()), JSON.stringify(['command', 'rocketbrain.sql.documentationCloseTab', { id: 4 }]));
  // "crate" and "* label": Keep This Documentation on "* label", and the rows for two tabs.
  workbench.updateContext('rocketbrain.sql.documentationManyTabs', true);
  workbench.updateContext('rocketbrain.sql.documentationCanKeep', true);
  await tell([{ id: 4, title: 'crate', shown: true }, { title: '* label', shown: false }]); onTab(0); assert.equal(rows()[0], 'Close Tab', 'a kept tab is kept already'); await escape();
  await tell([{ id: 4, title: 'crate', shown: false }, { title: '* label', shown: true }]); onTab(1);
  assert.deepEqual(rows(), ['Keep This Documentation', '-', 'Close Tab', 'Close All Tabs', 'Close Other Tabs', '-', 'Select Next Tab',
    'Select Previous Tab', 'Show List of Tabs', '-', ...checks, 'Auto-Update from Source ✓', '-', 'Close All', 'Group Tabs (disabled)',
    ...shared, '-', 'Hide', '-', 'Help (disabled)']);
  find('Keep This Documentation').click();
  await flush();
  assert.equal(JSON.stringify(lastCommand()), JSON.stringify(['command', 'rocketbrain.sql.documentationPin', { id: null }]));
  tabs()[0].click(); await flush(); assert.equal(JSON.stringify(lastCommand()), JSON.stringify(['command', 'rocketbrain.sql.documentationShowTab', { id: 4 }]));
  header();
  assert.deepEqual(rows(), ['Keep This Documentation', ...checks, 'Auto-Update from Source ✓', '-', 'Close All', 'Group Tabs (disabled)',
    ...shared, '-', 'Hide', '-', 'Help (disabled)']);
  await escape();
  options();
  assert.deepEqual(rows(), [...checks, 'Auto-Update from Source ✓', 'Adjust Font Size…', '-', 'Close All', 'Group Tabs (disabled)',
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

test('IntelliJ IDEA\'s Documentation tool window has the same tab menu, run by the Java commands, and hides its own window', async () => {
  const workbench = createWorkbench();
  await flush(); await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  descendants(workbench.javaRightTools).find(element => element.attributes.get('aria-label') === 'Documentation').listeners.get('click')();
  await flush(); await flush();
  assert.deepEqual(workbench.events.filter(event => event[0] === 'open-container').at(-1)?.[1], 'workbench.view.extension.rocketbrain-java-documentation');
  const part = workbench.part('workbench.parts.auxiliarybar'), content = part.ownerDocument.createElement('div');
  content.className = 'content';
  part.append(content);
  const menu = () => workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  const row = item => item.children[0] ?? item;
  const rows = () => menu().children.map(item => item.attributes.get('role') === 'separator' ? '-'
    : row(item).textContent + (row(item).disabled ? ' (disabled)' : '') + (row(item).attributes.get('aria-checked') === 'true' ? ' ✓' : ''));
  const lastCommand = () => workbench.events.filter(event => event[0] === 'command').at(-1);
  // "first" kept and "* second" chosen (IntelliJ IDEA 2026.3, Dates.java).
  for (const key of ['HasTabs', 'ManyTabs', 'CanKeep', 'FollowsCaret', 'MouseMove']) workbench.updateContext('rocketbrain.java.documentation' + key, true);
  const title = workbench.toolHeader('auxiliarybar'), tell = () => workbench.commands.executeCommand('rocketbrain.desktop.documentationTabs', 'rocketbrain.java.documentation', [{ id: 1, title: 'first()', kind: 'method', shown: false }, { title: '* second()', kind: 'method', shown: true }]);
  await tell(); const tab = title.children.find(child => child.attributes.get('aria-label') === 'Documentation tabs').children[1]; tab.closest = selector => selector.includes('.rb-terminal-tab') ? tab : null; tab.querySelector = () => ({});
  title.listeners.get('contextmenu')({ target: tab, clientX: 120, clientY: 60, preventDefault() {}, stopImmediatePropagation() {} });
  const shared = ['View Mode (disabled)', 'Move to', 'Resize', '-', 'Remove from Sidebar (disabled)'];
  assert.deepEqual(rows(), ['Keep This Documentation', '-', 'Close Tab', 'Close All Tabs', 'Close Other Tabs', '-', 'Select Next Tab',
    'Select Previous Tab', 'Show List of Tabs', '-', 'Show Documentation Popup First', 'Show on Mouse Move ✓',
    'Auto-Update from Source ✓', '-', 'Close All', 'Group Tabs (disabled)', ...shared, '-', 'Hide', '-', 'Help (disabled)']);
  menu().children.map(row).find(item => item.textContent === 'Close All Tabs').click();
  await flush();
  assert.deepEqual(lastCommand(), ['command', 'rocketbrain.java.documentationCloseAll']);
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.hideToolWindow', 'documentation'), true);
  assert.deepEqual(workbench.events.at(-1), ['close-container', 'workbench.view.extension.rocketbrain-java-documentation']);
});

test('the Java Documentation header keeps Back and Forward, and Auto-Update from Source starts on', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  const header = manifest.contributes.menus['view/title'].filter(item => item.when === 'view == rocketbrain.java.documentation');
  assert.deepEqual(header.map(item => item.command), ['rocketbrain.java.documentationBack', 'rocketbrain.java.documentationForward']);
  const commands = new Map(manifest.contributes.commands.map(item => [item.command, item]));
  for (const [name, title] of [['Pin', 'Keep This Documentation'], ['CloseTab', 'Close Tab'], ['CloseAll', 'Close All Tabs'], ['CloseOthers', 'Close Other Tabs'],
    ['NextTab', 'Select Next Tab'], ['PreviousTab', 'Select Previous Tab'], ['FollowCaret', 'Auto-Update from Source']])
    assert.equal(commands.get('rocketbrain.java.documentation' + name)?.title, title);
  assert.equal(commands.get('rocketbrain.java.documentationBack').enablement, 'rocketbrain.java.documentationCanGoBack');
  const settings = Object.assign({}, ...[manifest.contributes.configuration].flat().map(item => item.properties));
  assert.equal(settings['rocketbrain.java.documentationAutoUpdate'].default, true);
});

test('a layout saved before 0.449.0 with Documentation at the bottom moves it to the right once, and a later move stays', async () => {
  const java = 'workbench.view.extension.rocketbrain-java-documentation', db = 'workbench.view.extension.rocketbrain-db-documentation';
  const custom = {
    locations: { [java]: 1, [db]: 1 }, viewLocations: {}, visible: { sidebar: 'workbench.view.extension.rocketbrain-database', panel: db },
    parts: { sidebar: true, auxiliary: false, panel: true }, structureVisible: false, panelPosition: 2, sideBarPosition: 0,
  };
  const profileStorage = new Map([['rocketbrain.workbench.layout.database', 'custom'], ['rocketbrain.workbench.layoutState.database', JSON.stringify(custom)]]);
  const workbench = createWorkbench('datagrip', false, 1, [], { profileStorage });
  await flush(); await flush();
  assert.equal(workbench.kinds.get(db), 2, 'DataGrip Documentation is on the right');
  assert.equal(workbench.kinds.get(java), 2);
  assert.equal(profileStorage.get('rocketbrain.workbench.documentationRight.database'), '2');
  assert.equal(JSON.parse(profileStorage.get('rocketbrain.workbench.layoutState.database')).locations[db], 2, 'the next start reads the moved layout');
  // The user moves it to the bottom afterwards: the next start keeps it there.
  profileStorage.set('rocketbrain.workbench.layoutState.database', JSON.stringify(custom));
  const again = createWorkbench('datagrip', false, 1, [], { profileStorage });
  await flush(); await flush();
  assert.equal(again.kinds.get(db), 1);
});

test('a layout saved with the Java Documentation page at the bottom leaves the page in its tool window', async () => {
  const java = 'workbench.view.extension.rocketbrain-java-documentation', view = 'rocketbrain.java.documentation';
  const custom = {
    locations: { [java]: 1 }, viewLocations: { [view]: 1 }, visible: { sidebar: 'workbench.view.extension.rocketbrain' },
    parts: { sidebar: true, auxiliary: false, panel: false }, structureVisible: false, panelPosition: 2, sideBarPosition: 0,
  };
  // 1 is the mark of 0.449.0 to 0.452.0, which could leave the old layout behind.
  const profileStorage = new Map([['rocketbrain.workbench.layout.java', 'custom'], ['rocketbrain.workbench.layoutState.java', JSON.stringify(custom)], ['rocketbrain.workbench.documentationRight.java', '1']]);
  const workbench = createWorkbench('intellij', false, 1, [], { profileStorage });
  await flush(); await flush();
  assert.equal(workbench.kinds.get(java), 2);
  assert.equal(workbench.viewContainers.get(view), java);
  assert.equal(workbench.moveCalls.some(call => call[0] === 'view' && call[1] === view), false, 'the page is not moved alone');
  // 0.451.0 and 0.452.0 had put it into a tool window of its own; it comes back.
  const kinds = new Map([[view, 1]]), viewContainers = new Map([[view, 'workbench.views.service.panel.made']]);
  const again = createWorkbench('intellij', false, 1, [], { profileStorage, startKinds: kinds, startViewContainers: viewContainers });
  await flush(); await flush();
  assert.equal(again.viewContainers.get(view), java);
  assert.equal(again.kinds.get(view), 2);
});

test('the second Ctrl+Q knows the editor hover was on show, though the editor closes it as the key goes down', async () => {
  const workbench = createWorkbench();
  await flush();
  const keydown = workbench.windowListeners.get('keydown');
  const hovered = { contextValues: new Map([['editorHoverVisible', true]]) }, plain = { contextValues: new Map([['editorHoverVisible', false]]) };
  keydown({ ctrlKey: true, code: 'KeyQ', target: plain });
  assert.equal(workbench.contextValue('rocketbrain.hoverOnKey'), false, 'the first Ctrl+Q opens the popup');
  keydown({ ctrlKey: true, code: 'KeyW', target: hovered });
  assert.equal(workbench.contextValue('rocketbrain.hoverOnKey'), false);
  keydown({ ctrlKey: true, code: 'KeyQ', target: hovered });
  assert.equal(workbench.contextValue('rocketbrain.hoverOnKey'), true, 'the key is resolved while this is true');
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(workbench.contextValue('rocketbrain.hoverOnKey'), false);
  // Escape closes the hover the same way, and the rows of Escape must know that it did; with Shift the key is another one.
  keydown({ key: 'Escape', code: 'Escape', target: plain }); keydown({ key: 'Escape', code: 'Escape', shiftKey: true, target: hovered });
  assert.equal(workbench.contextValue('rocketbrain.hoverOnKey'), false);
  keydown({ key: 'Escape', code: 'Escape', target: hovered });
  assert.equal(workbench.contextValue('rocketbrain.hoverOnKey'), true);
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(workbench.contextValue('rocketbrain.hoverOnKey'), false);
  // The key map opens the Documentation tool window on this key, and the popup only without it.
  const defaults = require('../desktop/keyboard-defaults.cjs');
  const rows = defaults.newBindings.filter(row => row[0] === 'ctrl+q');
  const when = command => rows.find(row => row[1] === command)[2];
  assert.match(when('rocketbrain.editor.documentationToolWindow'), /\(editorHoverVisible \|\| rocketbrain\.hoverOnKey\)/);
  assert.match(when('rocketbrain.editor.quickDocumentation'), /!editorHoverVisible && !rocketbrain\.hoverOnKey/);
  assert.match(when('rocketbrain.sql.documentationToolWindow'), /\(editorHoverVisible \|\| rocketbrain\.hoverOnKey\)/);
  assert.match(when('rocketbrain.desktop.editorSourceDocumentation'), /!editorHoverVisible && !rocketbrain\.hoverOnKey/);
});
