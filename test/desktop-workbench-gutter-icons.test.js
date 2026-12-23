'use strict';

// Editor > General > Gutter Icons as recorded in IntelliJ IDEA and DataGrip 2026.3 (orig-idea/settings-gutter-icons-tables-0256.json,
// orig-idea/settings-gutter-icons-scroll450-0256.png and -scroll900-0256.png, orig-dg/settings-gutter-icons-0252.png, and
// orig-dg/settings-gutter-icons-off-0256.png with Show gutter icons cleared).

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

// The rows of the marks beside Java code with the settings that their module registers when the Java part starts it.
const marksModule = fs.readFileSync(path.join(__dirname, '../desktop/workbench/rocketbrainGutterMarks.ts'), 'utf8');
const markPairs = [...marksModule.slice(marksModule.indexOf('export const gutterMarkSettings'), marksModule.indexOf('];', marksModule.indexOf('export const gutterMarkSettings')))
  .matchAll(/\['([^']+)', '(rocketbrain\.editor\.[A-Za-z]+)'\]/gu)].map(([, label, key]) => [label, key]);

const open = async mode => {
  const writes = [], values = new Map();
  const defaults = new Map([['rocketbrain.editor.gutterIcons', true], ['rocketbrain.editor.gutterRunLineMarker', true]]);
  const configurationService = {
    keys: () => ({ default: [...defaults.keys()] }),
    inspect: key => ({ defaultValue: defaults.get(key), userValue: values.get(key) }),
    async updateValue(key, value, ...rest) { writes.push([key, value, ...rest]); values.set(key, value); },
  };
  const workbench = createWorkbench(mode, false, 1, [], { configurationService });
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'editor-gutter-icons' });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const all = () => descendants(workbench.root.querySelector('.rb-settings-backdrop').children[0]);
  const classes = element => typeof element.className === 'string' ? element.className.split(' ') : [];
  const list = () => all().find(element => element.attributes.get('aria-label') === 'Gutter icons' && element.attributes.get('role') === 'listbox');
  const groups = () => list().children.filter(child => classes(child).includes('rb-settings-check-group')).map(child => child.textContent);
  const rows = () => list().children.filter(child => child.attributes.get('role') === 'option').map(row => {
    const [icon, box, name] = row.children;
    return { name: name.textContent, checked: box.checked, disabled: box.disabled, selected: row.attributes.get('aria-selected') === 'true',
      icon: classes(icon).find(name => name.startsWith('codicon-')) ?? '', box };
  });
  const control = label => all().find(element => element.attributes.get('aria-label') === label);
  const change = (label, value) => { const target = control(label); target.checked = value; target.listeners.get('change')(); };
  const button = text => all().find(element => element.tag === 'button' && element.textContent === text);
  const press = async text => { button(text).click(); await new Promise(resolve => setImmediate(resolve)); };
  const key = name => list().listeners.get('keydown')({ key: name, preventDefault() {} });
  return { list, groups, rows, control, change, button, press, key, writes };
};

test('Gutter Icons lists each original\'s groups and rows with the recorded marks', async () => {
  const java = await open('intellij');
  assert.equal(java.control('Show gutter icons').checked, true);
  assert.deepEqual(java.groups(), ['Air', 'Common', 'Compose Multiplatform', 'Docker', 'EditorConfig', 'HTTP Client', 'Java',
    'JavaScript and TypeScript', 'Kotlin', 'Markdown', 'Natural Languages']);
  const rows = java.rows();
  assert.equal(rows.length, 48);
  // Three rows are cleared in the original; the rest are checked.
  assert.deepEqual(rows.filter(row => !row.checked).map(row => row.name),
    ['Code Notes in Source Files', 'Inferred contract annotations', 'Lambda']);
  // Rows the original draws without an icon keep the space for one.
  assert.deepEqual(rows.filter(row => !row.icon).map(row => row.name),
    ['Code preview', 'HTTP Client line markers', 'HTTP response diff', 'Icon preview']);
  // Run line marker and the five marks of inheritance and recursion have Rocketbrain behavior; the first row starts selected.
  assert.equal(markPairs.length, 5);
  assert.deepEqual(rows.filter(row => !row.disabled).map(row => row.name).sort(), ['Run line marker', ...markPairs.map(([label]) => label)].sort());
  assert.ok(rows.filter(row => row.name === 'Recursive call').length > 1, 'the rows of the other languages keep their recorded marks');
  assert.deepEqual(rows.filter(row => row.selected).map(row => row.name), ['Code Notes in Diffs']);

  const database = await open('datagrip');
  assert.deepEqual(database.groups(), ['Air', 'Common', 'Database Tools and SQL', 'Git', 'Markdown', 'Natural Languages']);
  assert.deepEqual(database.rows().map(row => row.name), ['Code Notes in Diffs', 'Code Notes in Source Files', 'Color preview',
    'Documentation comments in-place rendering', 'LSP Overridden and Implemented Declarations', 'Run line marker', 'Recursive call',
    'Version control ignored directories', 'Alerts', 'Configure HTML image', 'Configure Markdown image', 'Install Mermaid plugin',
    'Install PlantUML', 'AI agent specifications analysis']);
});

test('the marks of inheritance and recursion are rows of Java that write the settings of their module', async () => {
  const java = await open('intellij');
  // A setting that nobody has written counts as on. Space on a row clears its box, and Apply writes the setting.
  assert.deepEqual(java.rows().filter(row => !row.disabled && !row.checked), []);
  for (let step = java.rows().findIndex(row => row.name === 'Overridden method' && !row.disabled); step > 0; step--) java.key('ArrowDown');
  assert.deepEqual(java.rows().filter(row => row.selected).map(row => row.name), ['Overridden method']);
  java.key(' '); await java.press('Apply');
  assert.deepEqual(java.writes, [['rocketbrain.editor.gutterOverriddenMethod', false, 2]]);
  // DataGrip lists Recursive call as well, as a recorded row: the marks belong to Java code.
  const database = await open('datagrip');
  assert.deepEqual(database.rows().filter(row => !row.disabled).map(row => row.name), ['Run line marker']);
});

test('Clearing Show gutter icons disables the list, and Space toggles the selected row until Apply writes both settings', async () => {
  const page = await open('datagrip');
  page.change('Show gutter icons', false);
  assert.equal(page.list().attributes.get('aria-disabled'), 'true');
  assert.deepEqual(page.rows().filter(row => !row.disabled), [], 'every box is disabled with the list');
  assert.equal(page.button('Apply').disabled, false);
  page.change('Show gutter icons', true);
  assert.equal(page.list().attributes.get('aria-disabled'), 'false');
  assert.equal(page.button('Apply').disabled, true, 'checking it again leaves nothing to apply');

  // Down moves the selection; Space on a recorded row changes nothing, on Run line marker it clears the box.
  page.key('ArrowDown');
  assert.deepEqual(page.rows().filter(row => row.selected).map(row => row.name), ['Code Notes in Source Files']);
  page.key(' ');
  assert.equal(page.rows()[1].checked, false);
  for (let step = 0; step < 4; step++) page.key('ArrowDown');
  assert.deepEqual(page.rows().filter(row => row.selected).map(row => row.name), ['Run line marker']);
  page.key(' ');
  assert.equal(page.rows()[5].checked, false);
  assert.equal(page.button('Apply').disabled, false);
  page.key(' ');
  assert.equal(page.button('Apply').disabled, true, 'toggling it back leaves nothing to apply');
  page.key(' ');
  page.change('Show gutter icons', false);
  await page.press('Apply');
  assert.deepEqual(page.writes.sort(), [['rocketbrain.editor.gutterIcons', false, 2], ['rocketbrain.editor.gutterRunLineMarker', false, 2]]);
});

test('Show gutter icons and Run line marker take the Java run marker away and bring it back as soon as they change', async () => {
  const uri = 'file:///C:/project/src/main/java/Example.java';
  const values = new Map(), listeners = [];
  let decorations = [];
  const editor = {
    getModel: () => ({ uri: { scheme: 'file', toString: () => uri }, getLanguageId: () => 'java' }),
    onMouseDown() { return { dispose() {} }; },
    onDidChangeModel() { return { dispose() {} }; },
    createDecorationsCollection() { return { set(items) { decorations = items; }, clear() { decorations = []; } }; },
  };
  const configurationService = {
    getValue: key => values.get(key), keys: () => ({ default: [] }), inspect: () => ({}), async updateValue() {},
    onDidChangeConfiguration(listener) { listeners.push(listener); return { dispose() {} }; },
  };
  const workbench = createWorkbench('intellij', false, 1, [], { activeTextEditorControl: editor, configurationService });
  await workbench.commands.executeCommand('rocketbrain.desktop.javaGutterTargets',
    { uri, targets: [{ line: 4, label: 'Example.main()' }], revision: 20 });
  assert.equal(decorations.length, 1, 'shown by default');
  const set = (key, value) => { values.set(key, value); for (const listener of listeners) listener({ affectsConfiguration: name => name === key }); };
  set('rocketbrain.editor.gutterRunLineMarker', false);
  assert.equal(decorations.length, 0, 'Run line marker cleared');
  set('rocketbrain.editor.gutterRunLineMarker', true);
  assert.equal(decorations.length, 1);
  set('rocketbrain.editor.gutterIcons', false);
  assert.equal(decorations.length, 0, 'Show gutter icons cleared');
  set('rocketbrain.editor.gutterIcons', true);
  assert.equal(decorations.length, 1);
});
