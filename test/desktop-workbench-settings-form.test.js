'use strict';

// Settings pages built from the catalog follow the form layout of IntelliJ IDEA and DataGrip.

const assert = require('node:assert/strict');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const open = async (page, values = new Map(), workspaceValues = new Map()) => {
  const writes = [];
  const defaults = new Map([['workbench.editor.enablePreview', false], ['workbench.editor.showIcons', true],
    ['workbench.editor.wrapTabs', false], ['workbench.editor.tabSizing', 'fit'], ['workbench.editor.pinnedTabsOnSeparateRow', false],
    ['workbench.editor.tabActionLocation', 'right'], ['workbench.editor.openPositioning', 'right'], ['workbench.editor.limit.value', 10]]);
  const configurationService = {
    keys: () => ({ default: [...defaults.keys()] }),
    inspect: key => ({ defaultValue: defaults.get(key), userValue: values.get(key), workspaceValue: workspaceValues.get(key) }),
    async updateValue(key, value, target) { writes.push([key, value, target]); values.set(key, value); },
  };
  const workbench = createWorkbench('intellij', false, 1, [], { configurationService });
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop').children[0];
  const all = () => descendants(dialog());
  const control = label => all().find(element => element.attributes.get('aria-label') === label);
  const button = label => all().find(element => element.tag === 'button' && element.textContent === label);
  const row = label => all().find(element => element.className?.includes('rb-settings-field') &&
    element.children.some(child => child.className === 'rb-settings-field-name' && child.textContent === label));
  return { all, control, button, writes, row };
};
const description = row => row.children.find(child => child.className === 'rb-settings-field-description');

test('a check box option is a form row with the check box before its name and the explanation as its tooltip', async () => {
  const { control, row } = await open('editor-tabs');
  const icon = row('Show file icon');
  assert.equal(icon.dataset.kind, 'checkbox');
  assert.equal(control('Show file icon').checked, true);
  assert.equal(icon.title, 'Display file type icons in editor tabs.');
  assert.equal(description(icon).hidden, true, 'the original shows no explanation under the row');
  // Enable preview tab keeps its explanation under the row, as the original does.
  assert.equal(control('Enable preview tab').checked, false);
  assert.equal(description(row('Enable preview tab')).hidden, false);
});

test('Editor Tabs follows the original groups, and a choice shows as "Name: value" with a state note under it', async () => {
  const { all, row } = await open('editor-tabs', new Map(), new Map([['workbench.editor.tabActionLocation', 'left']]));
  const sections = all().filter(element => element.className === 'rb-settings-section-heading').map(element => element.textContent);
  assert.deepEqual(sections, ['Appearance', 'Tab Order', 'Opening Policy', 'Closing Policy']);
  const close = row('Close button position');
  assert.equal(close.dataset.kind, 'select');
  assert.equal(description(close).hidden, false);
  assert.match(description(close).textContent, /Current project overrides this setting\./);
  assert.equal(row('Open new tabs at the end').dataset.kind, 'checkbox');
});

test('Show tabs in is a radio group with the one-row choices under its first button', async () => {
  const { control, row, button, writes } = await open('editor-tabs');
  const show = row('Show tabs in');
  assert.equal(show.dataset.kind, 'radio');
  assert.equal(control('Show tabs in').hidden, true, 'the select keeps the value out of sight');
  const radios = show.children.find(child => child.className === 'rb-settings-radio-group');
  assert.equal(radios.attributes.get('role'), 'radiogroup');
  const choices = radios.children.filter(child => child.className === 'rb-settings-radio').map(child => child.children[1].textContent);
  assert.deepEqual(choices, ["One row, and if tabs don't fit:", 'Multiple rows']);
  // The scroll and squeeze choices sit under the first button and have no name of their own.
  const slot = radios.children[1];
  assert.equal(slot.className, 'rb-settings-radio-slot');
  assert.ok(slot.children[0].classList.contains('rb-settings-nested-field'));
  const scroll = control('Scroll the tabs panel'), squeeze = control('Squeeze tabs');
  assert.equal(scroll.checked, true);
  assert.equal(scroll.disabled, false);
  // Multiple rows turns the one-row choices off; the change waits for Apply.
  const multiple = control('Multiple rows');
  multiple.checked = true; multiple.listeners.get('change')();
  assert.equal(control('Show tabs in').value, 'true');
  assert.equal(squeeze.disabled, true);
  assert.equal(scroll.disabled, true);
  assert.deepEqual(writes, []);
  button('Apply').click();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(writes.at(-1), ['workbench.editor.wrapTabs', true, 2]);
});
