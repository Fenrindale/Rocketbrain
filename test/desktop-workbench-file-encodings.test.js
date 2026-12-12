'use strict';

// Editor > File Encodings as recorded in DataGrip and IntelliJ IDEA 2026.3: orig-dg/settings-file-encodings-0250.png and .json,
// the encoding lists (settings-file-encodings-global-popup-0250.png, -project-popup-0250.png, -properties-popup-0250.png), More
// (settings-file-encodings-more-*-0250.png, java-charsets-0248.txt), <Default> for the Global Encoding
// (settings-file-encodings-global-default-0250.png) and ISO-8859-1 for the project (settings-file-encodings-project-iso-0250.png).

const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
const classes = element => typeof element.className === 'string' ? element.className.split(' ') : [];
const korean = { process: { env: { VSCODE_NLS_CONFIG: JSON.stringify({ osLocale: 'ko-kr', userLocale: 'en' }) } } };
const open = async ({ user = {}, workspace = {}, folders = 1, vscodeGlobal = korean } = {}) => {
  // user and workspace hold files.encoding and the properties override ('[properties]').
  const writes = [];
  const configurationService = {
    keys: () => ({ default: ['files.encoding'] }),
    inspect: (key, overrides) => overrides?.overrideIdentifier === 'properties'
      ? { defaultValue: 'utf8', userValue: user['[properties]'] ?? user.value, workspaceValue: workspace['[properties]'] ?? workspace.value,
        default: { value: 'utf8', override: 'utf8' }, user: { value: user.value, override: user['[properties]'] },
        workspace: { value: workspace.value, override: workspace['[properties]'] } }
      : { defaultValue: 'utf8', userValue: user.value, workspaceValue: workspace.value },
    getValue: () => user.value ?? 'utf8',
    async updateValue(key, value, ...rest) { writes.push(JSON.parse(JSON.stringify([key, value === undefined ? null : value, ...rest]))); },
  };
  const workbench = createWorkbench('datagrip', false, folders, [], { configurationService, vscodeGlobal });
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'file-encodings' });
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const all = () => descendants(dialog());
  const byClass = name => all().filter(element => classes(element).includes(name));
  const one = name => byClass(name)[0];
  const encoding = label => all().find(element => element.tag === 'button' && element.attributes.get('aria-label') === label);
  const button = text => all().find(element => element.tag === 'button' && element.textContent === text);
  // The lists open after the dialog, on the Settings backdrop.
  const backdrop = () => workbench.root.querySelector('.rb-settings-backdrop');
  const lists = () => backdrop() ? descendants(backdrop()).filter(element => classes(element).includes('rb-encoding-list')) : [];
  const rows = list => list.children.map(row => row.textContent);
  const key = (element, name) => element.listeners.get('keydown')({ key: name, preventDefault() {}, stopPropagation() {} });
  const flush = () => new Promise(resolve => setImmediate(resolve));
  return { workbench, writes, all, byClass, one, encoding, button, lists, rows, key, flush, dialog, backdrop };
};
const text = element => (element.textContent ?? '') + descendants(element).map(child => child.textContent).join('');

test('Editor > File Encodings shows the encodings, the empty path table and the rows below it in the recorded order', async () => {
  const view = await open();
  assert.equal(view.one('rb-settings-heading').textContent, 'Editor › File Encodings');
  assert.deepEqual(view.byClass('rb-encodings-name').map(name => name.textContent), ['Global Encoding:', 'Project Encoding:',
    'Default encoding for properties files:', 'Create UTF-8 files:']);
  // A setting nobody changed is the editor's UTF-8, as the originals start with UTF-8; the project uses it.
  assert.equal(text(view.encoding('Global Encoding')), 'UTF-8');
  assert.equal(text(view.encoding('Project Encoding')), '<System Default: UTF-8>');
  assert.equal(text(view.encoding('Default encoding for properties files')), '<Properties Default: UTF-8>');
  assert.deepEqual(view.byClass('rb-encodings-tool').map(tool => [tool.attributes.get('aria-label'), tool.disabled]),
    [['Add', true], ['Remove', true], ['Edit', true]]);
  assert.deepEqual(view.byClass('rb-encodings-column').map(column => column.textContent), ['Path', 'Encoding']);
  assert.equal(view.one('rb-encodings-empty').textContent, 'Encodings are not configured');
  const box = descendants(view.one('rb-encodings-check')).find(element => element.tag === 'input');
  assert.deepEqual([box.type, box.checked, box.disabled], ['checkbox', false, true]);
  assert.equal(view.one('rb-encodings-check-name').textContent, 'Transparent native-to-ascii conversion');
  const bom = view.one('rb-encodings-bom');
  assert.deepEqual(bom.children.map(option => option.textContent),
    ['with BOM', 'with NO BOM', 'with BOM under Windows, with no BOM otherwise']);
  assert.deepEqual([bom.value, bom.disabled], ['none', true]);
  const form = view.one('rb-encodings');
  assert.deepEqual(form.children.map(child => classes(child)[0] + (classes(child)[1] ? ' ' + classes(child)[1] : '')), [
    'rb-encodings-top', 'rb-encodings-table', 'rb-encodings-note', 'rb-encodings-line rb-encodings-properties',
    'rb-encodings-check', 'rb-encodings-line rb-encodings-bom-line']);
});

test('each encoding button opens the recorded list with the first row chosen and More with every Java charset', async () => {
  const view = await open();
  view.encoding('Project Encoding').click();
  const [list] = view.lists();
  assert.equal(view.encoding('Project Encoding').attributes.get('aria-expanded'), 'true');
  assert.deepEqual(view.rows(list), ['<Default>', 'ISO-8859-1', 'US-ASCII', 'UTF-16', 'UTF-8', 'x-windows-949', 'More']);
  // Charsets the editor cannot read or write stay in their place, disabled.
  assert.deepEqual(list.children.map(row => row.attributes.get('aria-disabled') === 'true'),
    [false, false, true, false, false, true, false]);
  assert.equal(list.children[0].attributes.get('aria-selected'), 'true');
  view.key(list, 'End'); view.key(list, 'ArrowRight');
  const [, more] = view.lists();
  const recorded = fs.readFileSync(path.join(__dirname, 'fixtures', 'java-charsets-0248.txt'), 'utf8').split(/\r?\n/).filter(Boolean);
  assert.equal(recorded.length, 173);
  assert.deepEqual(view.rows(more), recorded);
  assert.equal(more.children[0].attributes.get('aria-selected'), 'true', 'Big5 is chosen first, as in the original');
  assert.equal(more.children[recorded.indexOf('CESU-8')].attributes.get('aria-disabled'), 'true');
  view.key(more, 'ArrowLeft');
  assert.equal(view.lists().length, 1);
  // The Settings dialog closes on Escape before the workbench sees it, but not while a list is open after it: the list closes
  // first (installed 0.250.0 closed the whole dialog on the first Escape).
  assert.equal(view.backdrop().lastElementChild, list);
  let stopped = 0;
  const escape = target => view.workbench.windowListeners.get('keydown')({ key: 'Escape', target, preventDefault() {},
    stopImmediatePropagation() { stopped++; } });
  escape(list);
  assert.ok(view.dialog(), 'the open list owns the first Escape');
  assert.equal(stopped, 0);
  view.key(list, 'Escape');
  assert.equal(view.lists().length, 0);
  assert.equal(view.encoding('Project Encoding').attributes.get('aria-expanded'), 'false');
  escape(view.encoding('Project Encoding'));
  assert.equal(view.dialog(), undefined, 'the next Escape closes Settings');
});

test('the system charset is the one of the system language, and a Western system lists windows-1252', async () => {
  const western = await open({ vscodeGlobal: { process: { env: { VSCODE_NLS_CONFIG: JSON.stringify({ osLocale: 'de-de' }) } } } });
  western.encoding('Global Encoding').click();
  const [list] = western.lists();
  assert.deepEqual(western.rows(list), ['<Default>', 'ISO-8859-1', 'US-ASCII', 'UTF-16', 'UTF-8', 'windows-1252', 'More']);
  assert.equal(list.children[5].attributes.has('aria-disabled'), false);
});

test('choosing encodings shows them on the buttons and Apply writes them for the user, the workspace and properties files', async () => {
  const view = await open();
  view.encoding('Project Encoding').click();
  let [list] = view.lists();
  view.key(list, 'ArrowDown'); view.key(list, 'Enter');
  assert.equal(view.lists().length, 0);
  assert.equal(text(view.encoding('Project Encoding')), 'ISO-8859-1');
  // The properties default stays UTF-8 when the Project Encoding changes, as in the original.
  assert.equal(text(view.encoding('Default encoding for properties files')), '<Properties Default: UTF-8>');
  view.encoding('Global Encoding').click();
  [list] = view.lists();
  view.key(list, 'End'); view.key(list, 'Enter');
  [, list] = view.lists();
  const recorded = view.rows(list);
  list.children[recorded.indexOf('windows-1251')].click();
  assert.equal(text(view.encoding('Global Encoding')), 'windows-1251');
  view.encoding('Default encoding for properties files').click();
  [list] = view.lists();
  list.children[4].click();
  assert.equal(text(view.encoding('Default encoding for properties files')), 'UTF-8');
  view.button('Apply').click(); await view.flush();
  assert.deepEqual(view.writes.sort((a, b) => JSON.stringify(a) < JSON.stringify(b) ? -1 : 1), [
    ['files.encoding', 'iso88591', 5], ['files.encoding', 'utf8', { overrideIdentifier: 'properties' }, 5],
    ['files.encoding', 'windows1251', 2]]);
});

test('<Default> removes the setting, so the project shows the Global Encoding it inherits', async () => {
  const view = await open({ user: { value: 'windows1252' }, workspace: { value: 'iso88591' } });
  assert.equal(text(view.encoding('Global Encoding')), 'windows-1252');
  assert.equal(text(view.encoding('Project Encoding')), 'ISO-8859-1');
  view.encoding('Project Encoding').click();
  const [list] = view.lists();
  view.key(list, 'Enter');
  assert.equal(text(view.encoding('Project Encoding')), '<System Default: windows-1252>');
  view.button('Apply').click(); await view.flush();
  assert.deepEqual(view.writes, [['files.encoding', null, 5]]);
});

test('without an open folder the project encodings cannot be chosen', async () => {
  const view = await open({ folders: 0 });
  assert.equal(view.encoding('Global Encoding').disabled, false);
  assert.equal(view.encoding('Project Encoding').disabled, true);
  assert.equal(view.encoding('Default encoding for properties files').disabled, true);
});

test('properties files are UTF-8 unless set otherwise, as in the originals', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  assert.deepEqual(manifest.contributes.configurationDefaults['[properties]'], { 'files.encoding': 'utf8' });
});
