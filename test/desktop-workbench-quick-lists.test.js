'use strict';

// Appearance & Behavior > Quick Lists as recorded in DataGrip 2026.3 (orig-dg/settings-quick-lists-0235.png,
// -add-0235.png, -add-actions-0235.png) and the Keymap action and popup each list registers.

const assert = require('node:assert/strict');
const { setImmediate: flush } = require('node:timers/promises');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

test('DataGrip Quick Lists settings create and rearrange actions, apply, cancel, and delete', async () => {
  const setting = 'rocketbrain.workbench.quickLists';
  const stored = new Map([[setting, []]]);
  const writes = [];
  const configurationService = {
    keys: () => ({ default: [] }), inspect: () => ({}),
    getValue: key => stored.get(key),
    async updateValue(key, value, target) { writes.push([key, value, target]); stored.set(key, value); },
  };
  const workbench = createWorkbench('datagrip', false, 1, [], { configurationService });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const field = label => descendants(dialog()).find(element => element.attributes.get('aria-label') === label);
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);

  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'quick-lists' });
  assert.ok(descendants(dialog()).some(element => element.textContent === 'Appearance & Behavior › Quick Lists'));
  // orig-dg/settings-quick-lists-0235.png: + and - above an empty list, the page text on the right, no note.
  const quickLists = () => descendants(dialog()).find(element => element.attributes.get('aria-label') === 'Quick Lists');
  const toolbarOf = box => box.parentElement.children.find(element => element.className === 'rb-settings-quick-list-toolbar');
  assert.deepEqual(toolbarOf(quickLists()).children.map(element => element.textContent), ['Add Quick List', 'Remove Quick List']);
  assert.equal(button('Remove Quick List').disabled, true);
  assert.ok(descendants(quickLists()).some(element => element.textContent === 'No quick lists'));
  assert.ok(descendants(dialog()).some(element => element.className === 'rb-settings-quick-list-intro'));
  assert.equal(descendants(dialog()).some(element => element.className === 'rb-settings-note'), false);
  button('Add Quick List').click();
  // orig-dg/settings-quick-lists-add-0235.png: the new list has no name yet and its actions list is empty.
  const listRows = () => quickLists().children.filter(element => element.tag === 'button');
  assert.deepEqual(listRows().map(row => [row.textContent, row.attributes.get('aria-selected')]), [['', 'true']]);
  assert.equal(workbench.root.ownerDocument.activeElement, field('Display name'));
  assert.equal(field('Display name').value, '');
  const actionList = () => descendants(dialog()).find(element => element.attributes.get('aria-label') === 'Quick List actions');
  assert.deepEqual(toolbarOf(actionList()).children.map(element => element.textContent),
    ['Add Actions…', 'Add Separator', 'Remove Action', 'Move Up', 'Move Down']);
  assert.ok(descendants(actionList()).some(element => element.textContent === 'No actions'));
  button('Apply').click(); await flush();
  assert.equal(writes.length, 0, 'a list without a name is not saved');
  field('Display name').value = 'Database Tasks'; field('Display name').listeners.get('input')();
  field('Description').value = 'Query review'; field('Description').listeners.get('input')();
  assert.equal(listRows()[0].textContent, 'Database Tasks', 'the list row follows the name as it is typed');
  assert.equal(field('Display name').listeners.has('change'), false, 'leaving the name field does not redraw the page');
  button('Add Actions…').click();
  const chooser = () => workbench.root.querySelector('.rb-settings-backdrop')?.querySelector('.rb-quick-list-action-backdrop');
  assert.equal(chooser()?.children[0].attributes.get('aria-label'), 'Add Actions to Quick List');
  const chooserField = label => descendants(chooser()).find(element => element.attributes.get('aria-label') === label);
  const chooserButton = label => descendants(chooser()).find(element => element.tag === 'button' && element.textContent === label);
  // orig-dg/settings-quick-lists-add-actions-0235.png: Expand All, Collapse All, search, Find Actions by Shortcut,
  // the Keymap category tree, OK and Cancel.
  const treeRows = () => descendants(chooser()).find(element => element.attributes.get('role') === 'tree').children;
  assert.deepEqual(descendants(chooser()).find(element => element.className === 'rb-quick-list-action-toolbar').children
    .map(element => element.attributes.get('aria-label')), ['Expand All', 'Collapse All', 'Search actions', 'Find Actions by Shortcut']);
  assert.equal(chooserField('Find Actions by Shortcut').disabled, true);
  assert.deepEqual(treeRows().map(row => row.textContent).slice(0, 2), ['Editor Actions', 'Main Menu']);
  assert.ok(treeRows().every(row => row.attributes.get('aria-level') === '1'), 'categories start closed');
  assert.equal(chooserButton('OK').disabled, true);
  chooserField('Expand All').click();
  assert.ok(treeRows().some(row => row.attributes.get('aria-level') === '2'));
  chooserField('Collapse All').click();
  assert.ok(treeRows().every(row => row.attributes.get('aria-level') === '1'));
  const treeKey = key => descendants(chooser()).find(element => element.attributes.get('role') === 'tree')
    .listeners.get('keydown')({ key, preventDefault() {}, stopPropagation() {} });
  const openable = treeRows().findIndex(row => row.attributes.has('aria-expanded'));
  for (let step = 0; step <= openable; step++) treeKey('ArrowDown');
  treeKey('ArrowRight');
  assert.equal(treeRows()[openable].attributes.get('aria-expanded'), 'true', 'Right opens the category');
  treeKey('ArrowRight');
  assert.equal(treeRows()[openable + 1].attributes.get('aria-selected'), 'true', 'Right again selects its first action');
  assert.equal(chooserButton('OK').disabled, false);
  treeKey('ArrowLeft'); treeKey('ArrowLeft');
  assert.equal(treeRows()[openable].attributes.get('aria-expanded'), 'false', 'Left goes to the category and closes it');
  chooserField('Search actions').value = 'workbench.action.files.openFolder';
  chooserField('Search actions').listeners.get('input')();
  const openFolder = treeRows().find(row => row.dataset.command === 'workbench.action.files.openFolder');
  assert.equal(treeRows()[treeRows().indexOf(openFolder) - 1].attributes.get('aria-level') === '1' ||
    treeRows()[treeRows().indexOf(openFolder) - 1].attributes.get('aria-level') === '2', true);
  openFolder.click();
  assert.equal(openFolder.attributes.get('aria-selected'), 'true');
  chooserButton('OK').click();
  assert.equal(chooser(), undefined);
  button('Add Separator').click();
  const actionRows = () => descendants(dialog()).find(element => element.attributes.get('aria-label') === 'Quick List actions').children
    .filter(element => element.tag === 'button');
  assert.equal(actionRows().length, 2);
  actionRows()[1].click(); button('Move Up').click();
  assert.match(actionRows()[0].textContent, /Separator/);
  button('Apply').click(); await flush();
  assert.equal(dialog() !== undefined, true);
  assert.equal(writes.length, 1);
  assert.equal(writes[0][0], setting);
  assert.equal(stored.get(setting)[0].name, 'Database Tasks');
  assert.equal(stored.get(setting)[0].description, 'Query review');
  assert.deepEqual(JSON.parse(JSON.stringify(stored.get(setting)[0].items)),
    [{ separator: true }, { command: 'workbench.action.files.openFolder' }]);
  const commandId = `rocketbrain.quickList.open.${stored.get(setting)[0].id}`;
  assert.ok(workbench.commandRegistry.getCommands().has(commandId));

  field('Display name').value = 'Unsaved'; field('Display name').listeners.get('input')();
  button('Cancel').click();
  assert.equal(stored.get(setting)[0].name, 'Database Tasks');
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'quick-lists' });
  assert.equal(field('Display name').value, 'Database Tasks');
  button('Remove Quick List').click(); button('Apply').click(); await flush();
  assert.equal(stored.get(setting).length, 0);
  assert.equal(workbench.commandRegistry.getCommands().has(commandId), false);
  button('Cancel').click();
});

test('DataGrip Quick List has a Keymap action and invokes numbered actions from its popup', async () => {
  const setting = 'rocketbrain.workbench.quickLists';
  const list = { id: 'ql-sample-001', name: 'Launch Tools', description: '', items: [
    { command: 'workbench.action.files.openFolder' }, { separator: true }, { command: 'rocketbrain.desktop.focusProjectToolWindow' },
  ] };
  const keybindings = [];
  const saved = [];
  const workbench = createWorkbench('datagrip', false, 1, [], {
    configurationService: { keys: () => ({ default: [] }), inspect: () => ({}), getValue: key => key === setting ? [list] : undefined,
      async updateValue() {} },
    keybindingService: { getKeybindings: () => keybindings, customKeybindingsCount: () => keybindings.length,
      resolveUserBinding: value => [{ getUserSettingsLabel: () => value }] },
    keybindingEditingService: { async addKeybinding(item, key) {
      saved.push([item.command, key]); keybindings.push({ command: item.command, isDefault: false,
        resolvedKeybinding: { getUserSettingsLabel: () => key } });
    } },
  });
  const commandId = 'rocketbrain.quickList.open.ql-sample-001';
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const field = label => descendants(dialog()).find(element => element.attributes.get('aria-label') === label);
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'keymap' });
  const search = field('Search actions and shortcuts'); search.value = 'Launch Tools'; search.listeners.get('input')();
  assert.ok(field(`Add Shortcut: ${commandId}`));
  field(`Add Shortcut: ${commandId}`).click();
  const shortcut = field(`Shortcut for ${commandId}`);
  shortcut.listeners.get('keydown')({ key: 'q', ctrlKey: true, shiftKey: true, altKey: false, metaKey: false,
    preventDefault() {}, stopPropagation() {} });
  button('Apply').click(); await flush();
  assert.deepEqual(saved, [[commandId, 'ctrl+shift+q']]);
  button('Cancel').click();

  await workbench.commands.executeCommand(commandId);
  const popup = () => workbench.root.querySelector('.rb-quick-list-backdrop');
  assert.equal(popup()?.children[0].attributes.get('role'), 'menu');
  assert.equal(descendants(popup()).filter(element => element.attributes.get('role') === 'menuitem').length, 2);
  popup().listeners.get('keydown')({ key: '1', preventDefault() {}, stopPropagation() {} });
  await flush();
  assert.equal(popup(), undefined);
  assert.ok(workbench.events.some(event => event[0] === 'command' && event[1] === 'rocketbrain.desktop.focusProjectToolWindow'));
  await workbench.commands.executeCommand(commandId);
  popup().listeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
  assert.equal(popup(), undefined);

  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'quick-lists' });
  button('Remove Quick List').click(); button('Apply').click(); await flush();
  const status = descendants(dialog()).find(element => element.attributes.get('role') === 'status');
  assert.match(status.textContent, /Remove the deleted Quick List shortcut in Keymap/);
  assert.ok(workbench.commandRegistry.getCommands().has(commandId));
  button('Cancel').click();
});
