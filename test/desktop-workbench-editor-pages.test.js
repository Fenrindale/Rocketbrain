'use strict';

// Editor > Reader Mode, TextMate Bundles, Natural Languages and Spelling as recorded in IntelliJ IDEA and DataGrip 2026.3
// (orig-{idea,dg}/settings-*-0278.png and .json). The rows keep the originals' first values and are disabled; the TextMate list shows the
// built-in extensions that bring TextMate grammars.

const assert = require('node:assert/strict');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const flush = () => new Promise(resolve => setImmediate(resolve));
const extension = (id, folder, grammars, isBuiltin = true) => ({ identifier: { value: id }, isBuiltin,
  extensionLocation: { path: `/c:/Rocketbrain/resources/app/extensions/${folder}` }, contributes: grammars ? { grammars: [{}] } : {} });
const open = async (page, { mode = 'datagrip', extensions = [] } = {}) => {
  const configurationService = { keys: () => ({ default: [] }), inspect: () => ({}), async updateValue() {} };
  const workbench = createWorkbench(mode, false, 1, [], { configurationService, extensions });
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page });
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const all = () => descendants(workbench.root.querySelector('.rb-settings-backdrop').children[0]);
  const of = className => all().filter(element => element.className.split(/\s+/).includes(className));
  return { all, of, heading: () => of('rb-settings-heading')[0].textContent,
    boxes: (type = 'checkbox') => of('rb-dbmisc-box').filter(label => label.children[0].type === type)
      .map(label => [label.children[1]?.textContent, label.children[0].checked, label.children[0].disabled]) };
};

test('Reader Mode keeps the originals\' first values, disabled, with Code vision hints only in IntelliJ IDEA', async () => {
  const idea = await open('reader-mode', { mode: 'intellij' });
  assert.equal(idea.heading(), 'Editor › Reader Mode');
  assert.deepEqual(idea.boxes().map(([text, checked]) => [text, checked]), [['Enable Reader mode', true], ['Rendered documentation comments', true],
    ['Error and warning highlighting, inspection widget', false], ['Font ligatures', false], ['Increased line height', false],
    ['Code vision hints for usages, inheritors, and related problems', false], ['Format code according to preferred style', true]]);
  assert.deepEqual(idea.boxes('radio'), [['Use active scheme: Default', true, true], ['Choose scheme:', false, true]]);
  assert.ok(idea.boxes().every(([, , disabled]) => disabled));
  const datagrip = await open('reader-mode');
  assert.ok(!datagrip.boxes().some(([text]) => text.startsWith('Code vision')));
  assert.ok(datagrip.all().filter(element => ['input', 'select'].includes(element.tag)).every(control =>
    control.disabled || control.attributes.get('aria-label') === 'Search settings'));
});

test('TextMate Bundles lists the built-in grammar extensions by folder, without Rocketbrain\'s own extension', async () => {
  const page = await open('textmate-bundles', { extensions: [extension('vscode.python', 'python', true), extension('vscode.bat', 'bat', true),
    extension('vscode.git', 'git', false), extension('rocketbrain-local.rocketbrain', 'rocketbrain', true),
    extension('someone.toml', 'someone.toml-1.0.0', true, false)] });
  assert.equal(page.heading(), 'Editor › TextMate Bundles');
  assert.deepEqual(page.of('rb-dbmisc-row').map(row => [row.children[0].children[1].textContent, row.children[1].textContent]),
    [['bat', 'Built-in'], ['python', 'Built-in']]);
  const checks = page.of('rb-dbmisc-row').map(row => row.children[0].children[0]);
  assert.deepEqual(checks.map(box => [box.checked, box.disabled, box.attributes.get('aria-label')]), [[true, true, 'bat'], [true, true, 'python']]);
  assert.deepEqual(page.of('rb-dbmisc-tool').map(tool => [tool.title, tool.disabled]), [['Add', true], ['Remove', true]]);
});

test('Natural Languages and Spelling draw their lists and links as the originals do, all disabled', async () => {
  const languages = await open('natural-languages', { mode: 'intellij' });
  assert.equal(languages.heading(), 'Editor › Natural Languages');
  assert.deepEqual(languages.of('rb-dbmisc-row').map(row => row.children.map(cell => cell.textContent)), [['English (USA)']]);
  assert.ok(languages.of('rb-dbmisc-tools')[0].className.includes('rb-dbmisc-tools-below'));
  assert.deepEqual(languages.boxes().map(([text]) => text), ['Download language updates automatically',
    'Automatically fix simple issues as you type (e.g., convert hyphens to dashes)', 'Use Oxford Spelling for British English',
    'Enable AI agent specification analysis']);
  const spelling = await open('spelling');
  assert.equal(spelling.heading(), 'Editor › Natural Languages › Spelling');
  assert.deepEqual(spelling.of('rb-dbmisc-tool').map(tool => [tool.title, tool.className.split(' ').at(-1)]), [
    ['Add Custom Dictionaries', 'codicon-add'], ['Remove custom dictionaries', 'codicon-remove'], ['Edit Custom Dictionary', 'codicon-edit'],
    ['Add', 'codicon-add'], ['Remove', 'codicon-remove']]);
  assert.ok(spelling.of('rb-dbmisc-link').every(link => link.attributes.get('aria-disabled') === 'true'));
});
