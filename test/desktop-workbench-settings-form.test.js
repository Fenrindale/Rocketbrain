'use strict';

// Settings pages built from the catalog follow the form layout of IntelliJ IDEA and DataGrip.

const assert = require('node:assert/strict');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const open = async (page, values = new Map(), workspaceValues = new Map(), extraDefaults = new Map()) => {
  const writes = [];
  const defaults = new Map([['workbench.editor.enablePreview', false], ['workbench.editor.showIcons', true],
    ['workbench.editor.wrapTabs', false], ['workbench.editor.tabSizing', 'fit'], ['workbench.editor.pinnedTabsOnSeparateRow', false],
    ['workbench.editor.tabActionLocation', 'right'], ['workbench.editor.openPositioning', 'right'], ['workbench.editor.limit.value', 10],
    ...extraDefaults]);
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
  return { all, control, button, writes, row, workbench };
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

test('Appearance has the rows, groups and columns of the original page', async () => {
  // orig-idea/settings-appearance-0222.png and orig-dg/settings-appearance-0222.png show the same page.
  const defaults = new Map([['workbench.colorTheme', 'Dark 2026'], ['window.autoDetectColorScheme', false],
    ['workbench.list.smoothScrolling', true], ['workbench.tree.renderIndentGuides', 'none']]);
  const { all, control, button, writes, row } = await open('appearance', new Map(), new Map(), defaults);
  const name = element => element.children.find(child => child.className?.startsWith('rb-settings-field-name'))?.textContent ??
    element.children[0].textContent;
  assert.deepEqual(all().filter(element => element.className === 'rb-settings-section-heading').map(element => element.textContent),
    ['UI Options', 'Tree Views', 'Tool Windows', 'Presentation Mode', 'Antialiasing']);
  assert.equal(all().some(element => element.className === 'rb-settings-note'), false, 'no note of Rocketbrain own');
  assert.equal(control('Settings scope'), undefined, 'application settings only');
  // First lines: Theme with Sync with OS beside it, the editor scheme and tool window background under it, then the font.
  const lines = all().filter(element => element.className === 'rb-settings-line').map(line => line.children.map(name));
  assert.deepEqual(lines, [['Theme', 'Sync with OS'], ['Use custom font:', 'Font', 'Size']]);
  assert.equal(control('Theme').value, 'Dark 2026');
  assert.equal(control('Theme').disabled, false);
  assert.ok(row('Editor color scheme').classList.contains('rb-settings-indented-field'));
  assert.equal(control('Editor color scheme').value, 'Theme default');
  assert.equal(control('Editor color scheme').disabled, true);
  assert.ok(all().find(element => element.attributes?.get('aria-label') === 'Font').disabled);
  assert.equal(row('Different tool window background').children
    .find(child => child.className === 'rb-settings-field-description').hidden, false);
  // UI Options and the other two-column groups.
  const columns = all().filter(element => element.className === 'rb-settings-columns')
    .map(body => body.children.map(column => column.children.map(name)));
  assert.deepEqual(columns, [
    [['Compact mode', 'Always show full path in window header', 'Use project colors in main toolbar',
      'Keep popups open for toggle items', 'Main menu', 'Background Image…'],
    ['Drag-and-drop with Alt pressed only', 'Smooth scrolling', 'Enable mnemonics in controls', 'Enable mnemonics in menu',
      'Display icons in menu items']],
    [['Show indent guides'], ['Use smaller indents']],
    [['IDE'], ['Editor']],
  ]);
  const tools = all().filter(element => element.className?.split(' ').includes('rb-settings-field') &&
    ['Show tool window bars', 'Show tool window names', 'Side-by-side layout on the left', 'Side-by-side layout on the right',
      'Widescreen tool window layout', 'Remember size for each tool window'].includes(name(element))).map(name);
  assert.equal(tools.length, 6);
  // Recorded values on rows without Rocketbrain behavior.
  for (const [label, checked] of [['Use project colors in main toolbar', true], ['Enable mnemonics in menu', true],
    ['Always show full path in window header', false], ['Widescreen tool window layout', false]]) {
    assert.equal(control(label).checked, checked, label);
    assert.equal(control(label).disabled, true, label);
  }
  assert.equal(all().find(element => element.tag === 'button' && element.textContent === 'Background Image…').disabled, true);
  assert.equal(control('Zoom').value, '175%');
  assert.equal(row('Compact mode').children.find(child => child.className === 'rb-settings-field-description').textContent,
    'UI elements take up less screen space');
  assert.equal(row('Smooth scrolling').children.find(child => child.className?.includes('rb-settings-help')).title,
    'When using the mouse wheel/touchpad, the entire interface will scroll smoothly instead of line by line');
  assert.equal(control('Smooth scrolling').checked, true);
  assert.equal(control('Show indent guides').checked, false);
  // Theme, Sync with OS and indent guides are Code OSS settings written on Apply.
  control('Theme').value = 'Light 2026'; control('Theme').listeners.get('change')();
  control('Sync with OS').checked = true; control('Sync with OS').listeners.get('change')();
  control('Show indent guides').checked = true; control('Show indent guides').listeners.get('change')();
  button('Apply').click();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(writes.slice(-3).sort(), [['window.autoDetectColorScheme', true, 2], ['workbench.colorTheme', 'Light 2026', 2],
    ['workbench.tree.renderIndentGuides', 'always', 2]]);
});

test('Appearance lists a theme from elsewhere and Show tool window names follows the tool window bars', async () => {
  const defaults = new Map([['workbench.colorTheme', 'Dark 2026']]);
  const { control, button, workbench } = await open('appearance', new Map([['workbench.colorTheme', 'Solarized Dark']]),
    new Map(), defaults);
  assert.equal(control('Theme').value, 'Solarized Dark');
  assert.equal(control('Show tool window names').checked, false);
  control('Show tool window names').checked = true; control('Show tool window names').listeners.get('change')();
  button('OK').click();
  await new Promise(resolve => setImmediate(resolve));
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'appearance' });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = workbench.root.querySelector('.rb-settings-backdrop').children[0];
  assert.equal(descendants(dialog).find(element => element.attributes.get('aria-label') === 'Show tool window names').checked, true);
  assert.ok(descendants(workbench.root).some(element => element.classList?.contains('rb-show-tool-window-names')));
});
