'use strict';

// Revert changes, changed pages in the tree and Advanced Settings Reset Setting, as recorded in DataGrip 2026.3
// (orig-dg/settings-revert-modified-0239.png, settings-revert-link-0239.png, settings-revert-other-page-0239.png), and the
// 0.238.0 installed-build fixes: Escape in the Advanced Settings search and the empty editor tab row.

const assert = require('node:assert/strict');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const preview = 'Maximum number of results to show in Find in Files/Show Usages preview';
const doubleClick = "Perform 'Hide All Tool Windows' / 'Restore Windows' with double-click on editor tab";

const open = async (user = new Map()) => {
  const key = 'rocketbrain.workbench.findPreviewMaxResults';
  const workbench = createWorkbench('datagrip', false, 1, [], {
    configurationService: {
      keys: () => ({ default: [key] }),
      inspect: selected => selected === key ? { defaultValue: 100, userValue: user.get(key) } : {},
      getValue: selected => selected === key ? user.get(key) ?? 100 : undefined,
      async updateValue(selected, value) { user.set(selected, value); },
    },
  });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const all = () => descendants(dialog());
  const named = label => all().find(element => element.attributes.get('aria-label') === label);
  const heading = () => all().find(element => element.className === 'rb-settings-heading');
  const revert = () => heading().children.find(element => element.className === 'rb-settings-revert-link');
  const treeItem = label => all().find(element => element.className.split(' ').includes('rb-settings-page') &&
    element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'advanced-settings' });
  return { workbench, dialog, all, named, heading, revert, treeItem };
};

test('a changed page shows Revert changes after its title and its name in the tree; Revert changes restores it', async () => {
  const { named, revert, treeItem, all } = await open();
  assert.equal(revert(), undefined, 'nothing changed yet');
  assert.equal(treeItem('Advanced Settings').classList.contains('rb-settings-page-modified'), false);
  named(preview).value = '150'; named(preview).listeners.get('input')();
  const link = revert();
  assert.ok(link, 'Revert changes appears as soon as the row changes');
  assert.equal(link.textContent, 'Revert changes');
  assert.equal(link.title, 'Put this page back to its saved values');
  assert.equal(treeItem('Advanced Settings').classList.contains('rb-settings-page-modified'), true);
  const apply = all().find(element => element.tag === 'button' && element.textContent === 'Apply');
  assert.equal(apply.disabled, false);
  treeItem('Keymap').listeners.get('click')();
  assert.equal(revert(), undefined, 'another page without changes has no link');
  assert.equal(treeItem('Advanced Settings').classList.contains('rb-settings-page-modified'), true, 'the changed page stays marked');
  assert.equal(apply.disabled, false);
  named('Back').listeners.get('click')();
  revert().listeners.get('click')();
  assert.equal(named(preview).value, '100');
  assert.equal(revert(), undefined);
  assert.equal(treeItem('Advanced Settings').classList.contains('rb-settings-page-modified'), false);
  assert.equal(all().find(element => element.tag === 'button' && element.textContent === 'Apply').disabled, true);
});

test('Advanced Settings shows Reset Setting after a row that differs from its default', async () => {
  const user = new Map([['rocketbrain.workbench.findPreviewMaxResults', 250]]);
  const { all, named, revert } = await open(user);
  const resets = () => all().filter(element => element.attributes.get('aria-label') === 'Reset Setting');
  assert.equal(resets().length, 1, 'a saved value other than the default has the button');
  assert.equal(revert(), undefined, 'a saved value is not a change');
  resets()[0].listeners.get('click')({ preventDefault() {} });
  assert.equal(named(preview).value, '100', 'back to the default');
  assert.equal(resets().length, 0);
  assert.ok(revert(), 'the reset is a change until it is applied');
  named(doubleClick).checked = false; named(doubleClick).listeners.get('change')();
  assert.equal(resets().length, 1);
  resets()[0].listeners.get('click')({ preventDefault() {} });
  assert.equal(named(doubleClick).checked, true);
});

test('Escape in the Advanced Settings search clears it before closing Settings', async () => {
  const { workbench, dialog, named } = await open();
  const search = named('Search advanced settings');
  search.value = 'Terminal'; search.listeners.get('input')();
  const field = named('Search advanced settings'); field.focus();
  const escape = () => {
    const event = { key: 'Escape', target: named('Search advanced settings'), defaultPrevented: false,
      preventDefault() { this.defaultPrevented = true; }, stopImmediatePropagation() {}, stopPropagation() {} };
    workbench.windowListeners.get('keydown')(event);
    return event;
  };
  assert.equal(escape().defaultPrevented, true);
  assert.ok(dialog(), 'the first Escape only clears the search');
  assert.equal(named('Search advanced settings').value, '');
  escape();
  assert.equal(dialog(), undefined, 'the next Escape closes Settings');
});

test('Escape in the list of Show Hidden Tabs is left to the list, so Settings stays open', async () => {
  const { workbench, dialog, named } = await open();
  const item = named('Search advanced settings'); item.focus();
  const escape = () => {
    const event = { key: 'Escape', target: item, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, stopImmediatePropagation() {}, stopPropagation() {} };
    workbench.windowListeners.get('keydown')(event);
    return event;
  };
  const closest = item.closest;
  item.closest = selector => selector === '.rb-sql-hidden-tabs-menu' ? item : closest.call(item, selector);
  assert.equal(escape().defaultPrevented, false, 'the list closes itself');
  assert.ok(dialog());
  item.closest = closest;
  escape();
  assert.equal(dialog(), undefined);
});

test('a section heading keeps the marked part joined to the rest of its name', async () => {
  const { all, named } = await open();
  const search = named('Search advanced settings');
  search.value = 'Terminal'; search.listeners.get('input')();
  const heading = all().find(element => element.className === 'rb-settings-section-heading' && element.textContent === 'Terminal');
  assert.equal(heading.children.length, 1, 'one run of text in the heading row');
  assert.deepEqual(heading.children[0].children.map(element => element.textContent), ['Termin', 'al']);
});

test('double-clicking the empty part of the editor tab row hides tool windows like a tab, never a new untitled file', async () => {
  const build = host => {
    const document = host.root.ownerDocument;
    const part = document.createElement('div'); part.className = 'part editor';
    const group = document.createElement('div'); group.className = 'editor-group-container';
    const title = document.createElement('div'); title.className = 'title';
    const tabs = document.createElement('div'); tabs.className = 'tabs-container';
    title.append(tabs); group.append(title); part.append(group); host.root.append(part);
    return tabs;
  };
  const fire = (host, target) => {
    const result = { prevented: false, stopped: false };
    host.root.listeners.get('dblclick')({ button: 0, target,
      preventDefault() { result.prevented = true; }, stopImmediatePropagation() { result.stopped = true; } });
    return result;
  };
  const on = createWorkbench('datagrip', false, 1, [[0, 'workbench.view.extension.rocketbrain-database']]);
  assert.deepEqual(fire(on, build(on)), { prevented: true, stopped: true }, 'the tool windows toggle and Code OSS does not open a file');
  const off = createWorkbench('datagrip', false, 1, [[0, 'workbench.view.extension.rocketbrain-database']], {
    profileStorage: new Map([['rocketbrain.workbench.hideToolWindowsOnEditorTabDoubleClick.v1', 'false']]) });
  assert.deepEqual(fire(off, build(off)), { prevented: true, stopped: true }, 'with the row off nothing happens there');
  assert.equal(off.visible.get(0), 'workbench.view.extension.rocketbrain-database');
});

test('Revert changes also undoes a page that keeps its own list (Quick Lists)', async () => {
  const stored = new Map([['rocketbrain.workbench.quickLists', []]]);
  const workbench = createWorkbench('datagrip', false, 1, [], { configurationService: {
    keys: () => ({ default: [] }), inspect: () => ({}), getValue: key => stored.get(key),
    async updateValue(key, value) { stored.set(key, value); } } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  const heading = () => descendants(dialog()).find(element => element.className === 'rb-settings-heading');
  const revert = () => heading().children.find(element => element.className === 'rb-settings-revert-link');
  const item = label => descendants(dialog()).find(element => element.className.split(' ').includes('rb-settings-page') &&
    element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'quick-lists' });
  assert.equal(revert(), undefined);
  button('Add Quick List').click();
  assert.ok(revert(), 'a new list is a change of the page');
  assert.equal(item('Quick Lists').classList.contains('rb-settings-page-modified'), true);
  revert().click();
  assert.ok(descendants(dialog()).some(element => element.textContent === 'No quick lists'));
  assert.equal(revert(), undefined);
  assert.equal(item('Quick Lists').classList.contains('rb-settings-page-modified'), false);
  assert.equal(button('Apply').disabled, true);
});
