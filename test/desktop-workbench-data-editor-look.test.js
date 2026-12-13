'use strict';

// Appearance & Behavior > Data Editor and Viewer as recorded in IntelliJ IDEA and DataGrip 2026.3 (orig-idea/settings-ab-data-editor-0277.png
// and .json, orig-dg the same). Every row stages a rocketbrain.database.dataEditor setting; Font, Size and Line height turn on with
// Use custom font:, and the grid under them previews the staged values on Rocketbrain's own sample rows.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { transformSync } = require('esbuild');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const flush = () => new Promise(resolve => setImmediate(resolve));
const source = fs.readFileSync(path.join(__dirname, '..', 'desktop', 'workbench', 'rocketbrainSystemSettingsPages.ts'), 'utf8');
const body = /^\/\/ BEGIN ROCKETBRAIN SYSTEM SETTINGS PAGES\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN SYSTEM SETTINGS PAGES/m.exec(source)[1];
const rows = new Function(`${transformSync(body.replace(/^export /gm, ''), { loader: 'ts', target: 'es2022' }).code}
return { editorFontName, fontChoices, dataEditorSampleRows, dataEditorSampleColumns, dataEditorLook, dataEditorAppearanceRows };`)();

const key = name => `rocketbrain.database.dataEditor.${name}`;
const defaults = { [key('customFont')]: false, [key('fontFamily')]: '', [key('fontSize')]: 13, [key('lineHeight')]: 1.2,
  [key('alternateRowColors')]: false, [key('booleanDisplay')]: 'text', 'editor.fontFamily': "Consolas, 'Courier New', monospace" };
const open = async ({ mode = 'datagrip', values = {} } = {}) => {
  const writes = [];
  const configurationService = { keys: () => ({ default: Object.keys(defaults) }),
    getValue: name => name in values ? values[name] : defaults[name],
    inspect: name => ({ value: values[name], userValue: values[name], defaultValue: defaults[name] }),
    async updateValue(...args) { writes.push(args.slice(0, 2)); } };
  const workbench = createWorkbench(mode, false, 1, [], { configurationService });
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'data-editor-appearance' });
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const all = () => descendants(workbench.root.querySelector('.rb-settings-backdrop').children[0]);
  const of = className => all().filter(element => element.className.split(/\s+/).includes(className));
  const control = label => all().find(element => ['input', 'select'].includes(element.tag) && element.attributes.get('aria-label') === label);
  const box = text => of('rb-dbmisc-box').find(label => label.children[1]?.textContent === text).children[0];
  const button = text => all().find(element => element.tag === 'button' && element.textContent === text);
  const fire = (element, name) => element.listeners.get(name)();
  const apply = async () => { button('Apply').click(); await flush(); await flush(); };
  return { all, of, control, box, button, fire, apply, writes };
};

test('the sample rows are Rocketbrain\'s own, five columns in the original widths with a true or false column', () => {
  assert.deepEqual(rows.dataEditorSampleColumns.map(column => [column.name, column.width]),
    [['order_id', 131], ['customer', 123], ['city', 115], ['paid', 89], ['placed_on', 127]]);
  assert.equal(rows.dataEditorSampleRows.length, 25);
  assert.ok(rows.dataEditorSampleRows.every(row => row.length === 5 && typeof row[3] === 'boolean'));
  assert.deepEqual(rows.dataEditorSampleRows[0], [1, 'Aster Hale', 'Lisbon', true, '2026-03-02']);
  assert.equal(rows.editorFontName("'Cascadia Code', Consolas, monospace"), 'Cascadia Code');
  assert.equal(rows.editorFontName(undefined), 'Consolas');
  assert.deepEqual(rows.fontChoices('Consolas', family => ['Courier New', 'Consolas', 'Fira Code'].includes(family)), ['Consolas', 'Courier New', 'Fira Code']);
  const look = values => rows.dataEditorLook(name => values[name] ?? defaults[name]);
  assert.deepEqual(look({}), { family: undefined, size: undefined, lineHeight: undefined, alternate: false, checkboxes: false });
  assert.deepEqual(look({ [key('customFont')]: true, [key('fontFamily')]: 'Fira "Code"', [key('fontSize')]: 15, [key('lineHeight')]: 1.5 }),
    { family: '"Fira Code", var(--vscode-editor-font-family, monospace)', size: 15, lineHeight: 1.5, alternate: false, checkboxes: false });
  assert.equal(look({ [key('customFont')]: true, [key('fontSize')]: 'big' }).size, undefined, 'a size Apply would refuse is not previewed');
});

test('Font, Size and Line height stay off until Use custom font: is checked, and Apply writes what they stage', async () => {
  const page = await open({ mode: 'intellij' });
  assert.equal(page.of('rb-settings-heading')[0].textContent, 'Appearance & Behavior › Data Editor and Viewer');
  const font = page.control('Font:'), size = page.control('Size:'), line = page.control('Line height:');
  assert.deepEqual([font.value, size.value, line.value], ['Consolas', '13.0', '1.2']);
  assert.deepEqual([font.disabled, size.disabled, line.disabled], [true, true, true]);
  const custom = page.box('Use custom font:');
  custom.checked = true; page.fire(custom, 'change');
  assert.deepEqual([font.disabled, size.disabled, line.disabled], [false, false, false]);
  size.value = '15'; page.fire(size, 'input');
  line.value = '1.5'; page.fire(line, 'input');
  await page.apply();
  assert.deepEqual(page.writes, [[key('customFont'), true], [key('fontSize'), 15], [key('lineHeight'), 1.5]]);
});

test('a size outside its range is refused on Apply with the field\'s name', async () => {
  const page = await open({ values: { [key('customFont')]: true } });
  const size = page.control('Size:');
  assert.equal(size.disabled, false);
  size.value = '99'; page.fire(size, 'input');
  await page.apply();
  assert.deepEqual(page.writes, []);
  assert.ok(page.all().some(element => element.textContent === 'Size must be between 6 and 72.'));
});

test('the preview shades every second row and draws true and false as boxes when those are chosen', async () => {
  const page = await open();
  assert.equal(page.of('rb-dbmisc-grid-row').length, 25);
  assert.deepEqual(page.of('rb-dbmisc-grid-column').map(column => column.textContent), ['order_id', 'customer', 'city', 'paid', 'placed_on']);
  assert.equal(page.of('rb-dbmisc-grid-alternate').length, 0);
  assert.equal(page.of('rb-dbmisc-grid-box').length, 0);
  const alternate = page.box('Alternate row colors');
  alternate.checked = true; page.fire(alternate, 'change');
  assert.equal(page.of('rb-dbmisc-grid-alternate').length, 12);
  const booleans = page.control('Show boolean values as:');
  assert.deepEqual(booleans.children.map(option => option.textContent), ['Text', 'Checkboxes']);
  booleans.value = 'Checkboxes'; page.fire(booleans, 'change');
  assert.equal(page.of('rb-dbmisc-grid-box').length, 25);
  await page.apply();
  assert.deepEqual(page.writes, [[key('alternateRowColors'), true], [key('booleanDisplay'), 'checkboxes']]);
});

test('the editor font is listed first; choosing it again stages nothing', async () => {
  const page = await open({ values: { [key('customFont')]: true, [key('fontFamily')]: 'Fira Code' } });
  const font = page.control('Font:');
  assert.equal(font.value, 'Fira Code');
  assert.equal(font.children[0].textContent, 'Fira Code', 'a saved font the list does not have leads it');
  font.value = 'Consolas'; page.fire(font, 'change');
  await page.apply();
  assert.deepEqual(page.writes, [[key('fontFamily'), '']]);
});
