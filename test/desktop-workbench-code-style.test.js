'use strict';

// Editor > Code Style and Editor > Code Style > Other File Types as recorded in DataGrip and IntelliJ IDEA 2026.3:
// orig-dg/settings-code-style-general-0243.png, settings-code-style-formatter-0243.png, settings-code-style-other-0243.png,
// code-style-combos-0243.json (the Line separator and Scheme items), and the same pages in orig-idea/, where General adds
// Enable EditorConfig support.

const assert = require('node:assert/strict');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
const classes = element => typeof element.className === 'string' ? element.className.split(' ') : [];
const open = async ({ mode = 'datagrip', values = new Map(), options = { page: 'editor-code-style' } } = {}) => {
  // Values made inside the workbench context have that context's Array, so writes are kept as plain JSON.
  const writes = [];
  const defaults = new Map([['rocketbrain.sql.formatting.keywordCase', 'preserve'], ['editor.detectIndentation', true], ['files.eol', 'auto'], ['editor.wordWrapColumn', 120],
    ['editor.rulers', [120]], ['editor.insertSpaces', true], ['editor.tabSize', 4], ['editor.indentSize', 'tabSize']]);
  const configurationService = {
    keys: () => ({ default: [...defaults.keys()] }),
    inspect: key => ({ defaultValue: defaults.get(key), userValue: values.get(key) }),
    getValue: key => values.has(key) ? values.get(key) : defaults.get(key),
    async updateValue(key, value, target) { writes.push(JSON.parse(JSON.stringify([key, value, target]))); values.set(key, value); },
  };
  const workbench = createWorkbench(mode, false, 1, [], { configurationService });
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', options);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const all = () => descendants(dialog());
  const byClass = name => all().filter(element => classes(element).includes(name));
  const one = name => byClass(name)[0];
  const label = text => all().find(element => element.attributes?.get('aria-label') === text);
  const button = text => all().find(element => element.tag === 'button' && element.textContent === text);
  const tab = name => byClass('rb-sql-tab').find(element => element.textContent === name);
  const texts = name => byClass(name).map(element => element.textContent);
  const type = (control, text) => { control.value = text; control.listeners.get('input')(); };
  const toggle = control => { control.checked = !control.checked; control.listeners.get('change')(); };
  const schemeModified = () => classes(label('Scheme:').children[0]).includes('rb-sql-scheme-modified');
  const active = () => workbench.root.ownerDocument.activeElement;
  const flush = () => new Promise(resolve => setImmediate(resolve));
  return { workbench, writes, values, all, byClass, one, label, button, tab, texts, type, toggle, schemeModified, active, flush };
};

test('Editor > Code Style has the Scheme row, the Indents Detection warning and the General tab of the original', async () => {
  const view = await open();
  assert.equal(view.one('rb-settings-heading').textContent, 'Editor › Code Style');
  assert.equal(view.label('Scheme:').disabled, true);
  assert.equal(view.label('Scheme:').title, 'Project, Default');
  assert.deepEqual(view.label('Scheme:').children.slice(0, 2).map(child => child.textContent), ['Default', 'IDE']);
  assert.equal(view.schemeModified(), false);
  assert.equal(view.label('Show Scheme Actions').disabled, true);
  assert.equal(view.one('rb-sql-set-from'), undefined, 'Set from… belongs to the language pages');
  assert.deepEqual(view.one('rb-sql-indents-warning').children.slice(1).map(child => child.textContent),
    ['Indents found in the file can take the place of these', 'Disable']);
  assert.deepEqual(view.byClass('rb-sql-tab').map(item => [item.textContent, item.attributes.get('aria-selected')]),
    [['General', 'true'], ['Formatter', 'false']]);
  const separator = view.label('Line separator:');
  assert.deepEqual(separator.children.map(option => [option.textContent, option.value, Boolean(option.disabled)]), [
    ['System-Dependent', 'auto', false], ['Unix and macOS (\\n)', '\n', false], ['Windows (\\r\\n)', '\r\n', false],
    ['Classic Mac OS (\\r)', '', true]]);
  assert.equal(separator.value, 'auto');
  assert.deepEqual(view.texts('rb-code-style-label'), ['Line separator:', 'Hard wrap at:', 'Visual guides:']);
  assert.deepEqual(view.texts('rb-code-style-hint'), ['Applied to new files', 'One column (80) or several, separated by commas (80, 120)']);
  assert.deepEqual(view.texts('rb-code-style-unit'), ['columns', 'columns']);
  assert.equal(view.label('Hard wrap at:').value, '120');
  assert.equal(view.label('Wrap on typing').disabled, true);
  assert.equal(view.label('Wrap on typing').checked, false);
  assert.equal(view.label('Visual guides:').value, '');
  assert.equal(view.label('Visual guides:').placeholder, 'Optional');
  assert.equal(view.label('Detect and use existing file indents for editing').checked, true);
  assert.equal(Boolean(view.label('Detect and use existing file indents for editing').disabled), false);
  assert.equal(view.label('Enable EditorConfig support'), undefined, 'DataGrip has no EditorConfig row');
  const tree = view.byClass('rb-settings-page');
  const codeStyle = tree.findIndex(row => row.attributes.get('aria-label') === 'Editor > Code Style');
  assert.equal(tree[codeStyle].attributes.get('aria-selected'), 'true');
  assert.equal(tree[codeStyle].attributes.get('aria-expanded'), 'false', 'the original leaves the selected Code Style row folded');
});

test('IntelliJ IDEA adds Enable EditorConfig support, checked and with its note', async () => {
  const view = await open({ mode: 'intellij' });
  const editorConfig = view.label('Enable EditorConfig support');
  assert.equal(editorConfig.checked, true);
  assert.equal(editorConfig.disabled, true);
  assert.deepEqual(view.texts('rb-code-style-hint').slice(-1), ['An .editorconfig file can take the place of these settings']);
});

test('the General rows stage their editor settings, mark the scheme, and Apply writes them', async () => {
  const view = await open({ values: new Map([['editor.rulers', [120, 80]]]) });
  assert.equal(view.label('Visual guides:').value, '80', 'the hard wrap column is not a visual guide');
  const separator = view.label('Line separator:');
  separator.value = '\n'; separator.listeners.get('change')();
  assert.equal(view.schemeModified(), true);
  view.type(view.label('Hard wrap at:'), '100');
  view.type(view.label('Visual guides:'), '80,x');
  assert.equal(view.label('Visual guides:').classList.contains('rb-code-style-invalid'), true);
  view.type(view.label('Visual guides:'), '80, 140');
  assert.equal(view.label('Visual guides:').classList.contains('rb-code-style-invalid'), false);
  view.type(view.label('Hard wrap at:'), '0');
  assert.equal(view.label('Hard wrap at:').classList.contains('rb-code-style-invalid'), true);
  view.type(view.label('Hard wrap at:'), '110');
  view.toggle(view.label('Detect and use existing file indents for editing'));
  assert.deepEqual(view.writes, [], 'nothing is written before Apply');
  view.button('Apply').click();
  await view.flush();
  assert.deepEqual(view.writes, [['files.eol', '\n', 2], ['editor.wordWrapColumn', 110, 2], ['editor.rulers', [110, 80, 140], 2],
    ['editor.detectIndentation', false, 2]]);
});

test('Revert changes puts the General rows back', async () => {
  const view = await open();
  view.type(view.label('Hard wrap at:'), '90');
  view.one('rb-settings-revert-link').click();
  assert.equal(view.label('Hard wrap at:').value, '120');
  assert.equal(view.schemeModified(), false);
  assert.equal(view.button('Apply').disabled, true);
});

test('Disable turns detection off at once and the Detect row follows', async () => {
  const view = await open();
  view.button('Disable').click();
  await view.flush(); await view.flush();
  assert.deepEqual(view.writes, [['editor.detectIndentation', false, 2]]);
  assert.equal(view.one('rb-sql-indents-warning'), undefined);
  assert.equal(view.label('Detect and use existing file indents for editing').checked, false);
  assert.equal(view.schemeModified(), true);
  assert.equal(view.button('Apply').disabled, true);
});

test('the Formatter tab shows the recorded rows, disabled', async () => {
  const view = await open();
  view.tab('Formatter').click();
  assert.equal(view.tab('Formatter').attributes.get('aria-selected'), 'true');
  assert.ok(view.active() === view.tab('Formatter'));
  assert.deepEqual(view.texts('rb-code-style-label'), ['Do not format:', 'Off:', 'On:']);
  assert.equal(view.label('Do not format:').disabled, true);
  assert.equal(view.label('Expand (Shift+Enter)').disabled, true);
  assert.deepEqual(view.texts('rb-code-style-hint'), ['Files and folders are given as glob patterns']);
  assert.deepEqual(['Off:', 'On:'].map(name => [view.label(name).value, view.label(name).disabled]),
    [['@formatter:off', true], ['@formatter:on', true]]);
  assert.deepEqual(['Turn formatter on/off with markers in code comments', 'Enable regular expressions in formatter markers']
    .map(name => [view.label(name).checked, view.label(name).disabled]), [[true, true], [false, true]]);
  view.tab('General').click();
  assert.equal(view.label('Hard wrap at:').value, '120');
});

test('Other File Types sets the tab character, tab size and indent of text files', async () => {
  const view = await open({ options: { page: 'code-style-other' } });
  assert.equal(view.one('rb-settings-heading').textContent, 'Editor › Code Style › Other File Types');
  const tree = view.byClass('rb-settings-page');
  const codeStyle = tree.findIndex(row => row.attributes.get('aria-label') === 'Editor > Code Style');
  const end = tree.findIndex((row, index) => index > codeStyle && Number(row.attributes.get('aria-level')) <= 2);
  assert.deepEqual(tree.slice(codeStyle + 1, end).filter(row => row.attributes.get('aria-level') === '3').map(row => row.textContent),
    ['SQL', 'HTML', 'JSON', 'Markdown', 'Mermaid', 'XML', 'YAML', 'Other File Types'], 'Other File Types is the last Code Style row, as in DataGrip');
  assert.ok(view.one('rb-sql-indents-warning'));
  assert.equal(view.one('rb-code-style-caption').textContent, 'Text files and unsupported file types:');
  assert.equal(view.label('Use tab character').checked, false);
  assert.equal(view.label('Smart tabs').disabled, true);
  assert.deepEqual(['Tab size:', 'Indent:'].map(name => view.label(name).value), ['4', '4']);
  view.toggle(view.label('Use tab character'));
  assert.equal(view.schemeModified(), true);
  view.type(view.label('Tab size:'), '2');
  view.type(view.label('Indent:'), 'x');
  assert.equal(view.label('Indent:').classList.contains('rb-code-style-invalid'), true);
  view.button('OK').click();
  await view.flush();
  assert.deepEqual(view.writes, [['editor.insertSpaces', false, 2], ['editor.tabSize', 2, 2]]);
});

test('opening Settings at a Code Style setting focuses its row', async () => {
  const view = await open({ options: { settingKey: 'files.eol' } });
  assert.ok(view.active() === view.label('Line separator:'));
  const other = await open({ options: { settingKey: 'editor.tabSize' } });
  assert.equal(other.one('rb-settings-heading').textContent, 'Editor › Code Style › Other File Types');
  assert.ok(other.active() === other.label('Tab size:'));
});
