'use strict';

// Editor > General > Breadcrumbs as recorded in IntelliJ IDEA and DataGrip 2026.3 (orig-idea/settings-breadcrumbs-0251.json,
// orig-dg/settings-breadcrumbs-b-0252.json).

const assert = require('node:assert/strict');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const open = async (mode, overrides = {}) => {
  // overrides holds the user's language values ({ java: true }).
  const writes = [], values = new Map();
  const defaults = new Map([['breadcrumbs.enabled', true], ['rocketbrain.editor.breadcrumbsPlacement', 'bottom'],
    ['rocketbrain.editor.breadcrumbs', false]]);
  const configurationService = {
    keys: () => ({ default: [...defaults.keys()] }),
    inspect: (key, options) => {
      const language = options?.overrideIdentifier, override = language ? overrides[language] : undefined;
      return { defaultValue: defaults.get(key), userValue: override ?? values.get(key),
        default: { value: defaults.get(key) }, user: { value: values.get(key), override } };
    },
    async updateValue(key, value, ...rest) {
      writes.push([key, value, ...rest]);
      if (rest.length === 1) values.set(key, value); else overrides[rest[0].overrideIdentifier] = value;
    },
  };
  const workbench = createWorkbench(mode, false, 1, [], { configurationService });
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'editor-breadcrumbs' });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const all = () => descendants(workbench.root.querySelector('.rb-settings-backdrop').children[0]);
  const classes = element => typeof element.className === 'string' ? element.className.split(' ') : [];
  const control = label => all().find(element => element.attributes.get('aria-label') === label);
  const rows = () => all().filter(element => classes(element).includes('rb-settings-field'));
  const name = row => row.children.find(child => classes(child).includes('rb-settings-field-name'))?.textContent
    ?? row.children.find(child => child.className === 'rb-settings-link')?.textContent;
  const row = label => rows().find(item => name(item) === label);
  const change = (label, value) => {
    const target = control(label);
    if (typeof value === 'boolean') target.checked = value; else target.value = value;
    target.listeners.get('change')();
  };
  const press = async text => {
    all().find(element => element.tag === 'button' && element.textContent === text).click();
    await new Promise(resolve => setImmediate(resolve));
  };
  const radios = () => all().filter(element => element.tag === 'input' && element.type === 'radio');
  return { all, control, rows, name, row, change, press, writes, radios };
};

test('Breadcrumbs has the rows of each original: Bottom chosen and every language box clear', async () => {
  const java = await open('intellij');
  const javaLanguages = ['CSS', 'Groovy', 'HTML', 'Java', 'JavaScript', 'JSON', 'Kotlin', 'Markdown', 'TypeScript', 'XHTML', 'XML', 'YAML'];
  assert.deepEqual(java.rows().map(java.name), ['Show breadcrumbs', 'Placement:', 'Languages:', ...javaLanguages, 'Manage colors']);
  assert.equal(java.all().find(element => element.className === 'rb-settings-cells').style.gridTemplateRows, 'repeat(4, auto)');
  assert.equal(java.control('Show breadcrumbs').checked, true);
  assert.deepEqual(java.radios().map(radio => [radio.attributes.get('aria-label'), radio.checked]), [['Top', false], ['Bottom', true]]);
  assert.ok(java.row('Placement:').classList.contains('rb-settings-horizontal-radio'));
  // No language box is checked in the originals; there is no XHTML language here, so that box is disabled.
  assert.deepEqual(javaLanguages.map(label => [java.control(label).checked, java.control(label).disabled]),
    javaLanguages.map(label => [false, label === 'XHTML']));

  const database = await open('datagrip');
  assert.deepEqual(database.rows().map(database.name), ['Show breadcrumbs', 'Placement:', 'Languages:', 'HTML', 'JSON',
    'Markdown', 'SQL', 'XHTML', 'XML', 'YAML', 'Manage colors']);
  assert.equal(database.all().find(element => element.className === 'rb-settings-cells').style.gridTemplateRows, 'repeat(3, auto)');
});

test('clearing Show breadcrumbs disables the placement and the language boxes', async () => {
  const { control, row, change, radios } = await open('datagrip');
  change('Show breadcrumbs', false);
  assert.deepEqual(radios().map(radio => radio.disabled), [true, true]);
  assert.deepEqual(['SQL', 'JSON'].map(label => control(label).disabled), [true, true]);
  assert.ok(row('Placement:').classList.contains('rb-settings-field-off'));
  assert.ok(row('Languages:').classList.contains('rb-settings-field-off'));
  change('Show breadcrumbs', true);
  assert.deepEqual(radios().map(radio => radio.disabled), [false, false]);
  assert.deepEqual(['SQL', 'XHTML'].map(label => control(label).disabled), [false, true]);
});

test('a language box turns breadcrumbs on for that language only, and clearing it removes the language value', async () => {
  const { control, change, press, writes, radios } = await open('intellij', { kotlin: true });
  assert.equal(control('Kotlin').checked, true, 'the user turned breadcrumbs on for Kotlin');
  change('Java', true); change('Kotlin', false);
  const top = radios().find(radio => radio.attributes.get('aria-label') === 'Top');
  top.checked = true; top.listeners.get('change')();
  await press('Apply');
  // The language object comes from the workbench, so the writes are compared as JSON.
  assert.deepEqual(JSON.parse(JSON.stringify(writes.map(write => write.map(part => part === undefined ? null : part))))
    .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))), [
    ['rocketbrain.editor.breadcrumbs', null, { overrideIdentifier: 'kotlin' }, 2],
    ['rocketbrain.editor.breadcrumbs', true, { overrideIdentifier: 'java' }, 2],
    ['rocketbrain.editor.breadcrumbsPlacement', 'top', 2]]);
});
