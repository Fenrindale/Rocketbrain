'use strict';

// The Settings tree as recorded in DataGrip 2026.3 (orig-dg/settings-tree-group-database-0241.png, -expanded-0241.png,
// -appearance-0241.png, settings-tree-link-todo-0241.png, settings-tree-reopen-todo-0241.png, -reopen-vcs-0241.png).

const assert = require('node:assert/strict');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
const open = async (settings = {}, options = {}) => {
  const workbench = createWorkbench('datagrip', false, 1, [], settings);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', options);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const tree = () => descendants(dialog()).find(element => element.className === 'rb-settings-tree');
  const rows = () => tree().children.filter(element => element.tag === 'button');
  const row = label => rows().find(element => element.textContent === label);
  const shown = () => rows().map(element => `${'  '.repeat(Number(element.attributes.get('aria-level')) - 1)}${element.textContent}` +
    `${element.attributes.has('aria-expanded') ? element.attributes.get('aria-expanded') === 'true' ? ' -' : ' +' : ''}` +
    `${element.attributes.get('aria-selected') === 'true' ? ' <' : ''}`);
  const key = name => { const event = { key: name, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; },
    stopPropagation() {} }; tree().listeners.get('keydown')(event); return event; };
  const content = () => descendants(dialog()).find(element => element.className === 'rb-settings-content');
  const links = () => descendants(content()).filter(element => element.className === 'rb-settings-group-link');
  const heading = () => descendants(content()).find(element => element.className === 'rb-settings-heading')?.textContent;
  const active = () => workbench.root.ownerDocument.activeElement;
  const cancel = () => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === 'Cancel').click();
  return { workbench, rows, row, shown, key, links, heading, active, cancel, dialog };
};

test('Settings opens with only the path to the selected row unfolded and the focus on that row', async () => {
  const view = await open();
  assert.deepEqual(view.shown(), ['Database -', '  Query Execution + <', '  Data Editor and Viewer', '  Database Explorer', '  CSV Formats', '  AI Tools',
    '  Query Files and Consoles', '  SQL Dialects', '  SQL Resolution Scopes', '  Other', 'Appearance & Behavior +', 'Keymap', 'Editor +', 'Plugins', 'Version Control +', 'Languages +', 'AI +', 'Tools +', 'Backup and Sync', 'Advanced Settings']);
  assert.equal(view.active(), view.row('Query Execution'));
  assert.equal(view.row('Database').className.split(' ').includes('rb-settings-page-top'), true, 'top rows are bold');
  assert.equal(view.row('Query Execution').className.split(' ').includes('rb-settings-page-top'), false);
  assert.deepEqual(view.rows().map(element => element.tabIndex), [-1, 0, ...Array(18).fill(-1)]);
});

test('arrows move through the rows; Right and Left unfold, go in, go out and fold', async () => {
  const view = await open();
  assert.equal(view.key('ArrowDown').defaultPrevented, true);
  for (let step = 0; step < 8; step++) view.key('ArrowDown');
  assert.equal(view.heading(), 'Appearance & Behavior', 'a group row opens its own page');
  assert.deepEqual(view.links().map(element => element.textContent),
    ['Appearance', 'Accessibility', 'Menus and Toolbars', 'System Settings', 'File Colors', 'Scopes', 'Notifications', 'Quick Lists', 'Required Plugins',
      'Trusted Locations', 'Path Variables', 'Presentation Assistant']);
  assert.equal(view.active(), view.row('Appearance & Behavior'));
  view.key('ArrowRight');
  assert.equal(view.row('Appearance & Behavior').attributes.get('aria-expanded'), 'true');
  assert.equal(view.row('Appearance & Behavior').attributes.get('aria-selected'), 'true', 'unfolding keeps the row');
  view.key('ArrowRight');
  assert.equal(view.row('Appearance').attributes.get('aria-selected'), 'true', 'Right on an open group goes to its first row');
  assert.equal(view.row('Appearance').attributes.get('aria-level'), '2');
  view.key('ArrowLeft');
  assert.equal(view.row('Appearance & Behavior').attributes.get('aria-selected'), 'true', 'Left goes to the parent');
  view.key('ArrowLeft');
  assert.equal(view.row('Appearance & Behavior').attributes.get('aria-expanded'), 'false');
  assert.equal(view.row('Appearance'), undefined);
  view.key('End');
  assert.equal(view.row('Advanced Settings').attributes.get('aria-selected'), 'true');
  view.key('Home');
  assert.equal(view.heading(), 'Database');
  assert.equal(view.key('F5').defaultPrevented, false, 'other keys are left alone');
});

test('a link on a group page selects that row, unfolds its group and moves the focus to the tree', async () => {
  const view = await open({}, { page: 'keymap' });
  view.row('Editor').click();
  assert.equal(view.heading(), 'Editor');
  assert.equal(view.row('Editor').attributes.get('aria-expanded'), 'false', 'selecting a group does not unfold it');
  view.links().find(element => element.textContent === 'Inlay Hints').click();
  assert.equal(view.row('Inlay Hints').attributes.get('aria-selected'), 'true');
  assert.equal(view.row('Editor').attributes.get('aria-expanded'), 'true');
  assert.equal(view.active(), view.row('Inlay Hints'));
});

test('the arrow folds and unfolds; folding the group of the selected row selects the group', async () => {
  const view = await open({}, { page: 'quick-lists' });
  assert.equal(view.row('Appearance & Behavior').attributes.get('aria-expanded'), 'true');
  const arrow = label => view.row(label).children[0];
  assert.match(arrow('Appearance & Behavior').className, /codicon-chevron-down/u);
  assert.equal(arrow('Keymap').className, 'rb-settings-twisty', 'rows without children keep the space of the arrow');
  arrow('Editor').listeners.get('click')({ stopPropagation() {}, preventDefault() {} });
  assert.equal(view.row('Editor').attributes.get('aria-expanded'), 'true');
  assert.equal(view.row('Quick Lists').attributes.get('aria-selected'), 'true', 'unfolding another group keeps the selection');
  arrow('Appearance & Behavior').listeners.get('click')({ stopPropagation() {}, preventDefault() {} });
  assert.equal(view.row('Appearance & Behavior').attributes.get('aria-selected'), 'true');
  assert.equal(view.heading(), 'Appearance & Behavior');
  assert.equal(view.row('Quick Lists'), undefined);
});

test('reopening keeps the selected row, also a group, with only its path unfolded', async () => {
  const profileStorage = new Map();
  const first = await open({ profileStorage }, { page: 'quick-lists' });
  first.row('Editor').children[0].listeners.get('click')({ stopPropagation() {}, preventDefault() {} });
  first.cancel();
  const second = await open({ profileStorage });
  assert.equal(second.row('Quick Lists').attributes.get('aria-selected'), 'true');
  assert.equal(second.row('Editor').attributes.get('aria-expanded'), 'false', 'other unfolded groups are folded again');
  second.row('Version Control').click();
  second.cancel();
  const third = await open({ profileStorage });
  assert.equal(third.heading(), 'Version Control');
  assert.equal(third.row('Version Control').attributes.get('aria-selected'), 'true');
});

test('searching shows the matching rows with their groups unfolded', async () => {
  const view = await open();
  const search = descendants(view.dialog()).find(element => element.className === 'rb-settings-search');
  search.value = 'quick';
  search.listeners.get('input')();
  assert.ok(view.shown().includes('  Quick Lists'), view.shown().join('\n'));
  assert.ok(view.shown().includes('Appearance & Behavior -'));
});

test('a letter typed in the tree goes into the search field; Up and Down in the field walk the tree, Escape empties it first', async () => {
  const view = await open(), field = descendants(view.dialog()).find(element => element.attributes.get('aria-label') === 'Search settings');
  for (const letter of 'inlay') assert.equal(view.key(letter).defaultPrevented, true);
  assert.equal(field.value, 'inlay'); assert.ok(view.row('Inlay Hints') && !view.row('Keymap'));
  assert.equal(view.active(), view.rows().find(row => row.attributes.get('aria-selected') === 'true'), 'the tree keeps the focus');
  view.key('Backspace'); assert.equal(field.value, 'inla');
  const press = name => { const event = { key: name, stopped: false, preventDefault() {}, stopPropagation() { this.stopped = true; } }; field.listeners.get('keydown')(event); return event.stopped; };
  const at = () => view.rows().findIndex(row => row.attributes.get('aria-selected') === 'true'), first = at(); press('ArrowDown'); assert.equal(at(), first + 1); press('ArrowUp'); assert.equal(at(), first);
  assert.equal(press('Escape'), true); assert.equal(field.value, ''); assert.equal(press('Escape'), false, 'the second one closes the window');
});
