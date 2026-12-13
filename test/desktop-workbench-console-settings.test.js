'use strict';

// Editor > General > Console in IntelliJ IDEA and Output Console in DataGrip 2026.3 (orig-idea/settings-console-t-0255.json,
// orig-idea/settings-console-tables-0255.json, orig-dg/settings-output-console-0252.json).

const assert = require('node:assert/strict');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const open = async (mode, page) => {
  const writes = [], values = new Map();
  const defaults = new Map([['rocketbrain.editor.consoleSoftWraps', false]]);
  const configurationService = {
    keys: () => ({ default: [...defaults.keys()] }),
    inspect: key => ({ defaultValue: defaults.get(key), userValue: values.get(key) }),
    async updateValue(key, value, ...rest) { writes.push([key, value, ...rest]); values.set(key, value); },
  };
  const workbench = createWorkbench(mode, false, 1, [], { configurationService });
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const all = () => descendants(workbench.root.querySelector('.rb-settings-backdrop').children[0]);
  const classes = element => typeof element.className === 'string' ? element.className.split(' ') : [];
  const control = label => all().find(element => element.attributes.get('aria-label') === label);
  const headings = () => all().filter(element => classes(element).includes('rb-settings-section-heading')).map(element => element.textContent);
  const names = () => all().filter(element => classes(element).includes('rb-settings-field-name')).map(element => element.textContent);
  const tools = label => control(label).parentElement.children[0].children.map(button => [button.attributes.get('aria-label'), button.disabled]);
  const empty = label => control(label).children.map(child => [classes(child).join(' '), child.textContent]);
  const button = text => all().find(element => element.tag === 'button' && element.textContent === text);
  const press = async text => { button(text).click(); await new Promise(resolve => setImmediate(resolve)); };
  const change = (label, value) => { const target = control(label); target.checked = value; target.listeners.get('change')(); };
  const tree = () => all().filter(element => element.attributes.get('role') === 'treeitem').map(element => element.textContent.trim());
  return { all, control, headings, names, tools, empty, button, press, change, tree, writes };
};

test('Console has the rows of each original, the two empty lists and IntelliJ IDEA\'s Java Stack Trace', async () => {
  const java = await open('intellij', 'editor-console');
  assert.ok(java.tree().some(label => label.endsWith('Console') && !label.includes('Output')), 'IntelliJ IDEA names the page Console');
  // The two value boxes on the line of a check box keep their names for screen readers only.
  assert.deepEqual(java.names(), ['Use soft wraps in console', 'Console commands history size:',
    'Override console cycle buffer size (1024 KB)', 'Console cycle buffer size', 'Default Encoding:', 'Fold console lines that contain:',
    'Exceptions:', 'Fold stack trace longer than', 'Stack trace lines']);
  assert.deepEqual(java.headings(), ['Java Stack Trace']);
  for (const [label, checked, disabled] of [['Use soft wraps in console', false, false],
    ['Override console cycle buffer size (1024 KB)', false, true], ['Fold stack trace longer than', true, true]]) {
    assert.equal(java.control(label).checked, checked, label);
    assert.equal(java.control(label).disabled, disabled, label);
  }
  for (const [label, value] of [['Console commands history size:', '300'], ['Console cycle buffer size', '1024'],
    ['Default Encoding:', 'system'], ['Stack trace lines', '8']]) {
    assert.equal(java.control(label).value, value, label);
    assert.equal(java.control(label).disabled, true, label);
  }
  // Both lists are empty with their tool rows disabled; Rocketbrain folds nothing in its consoles.
  for (const [label, text] of [['Fold console lines that contain:', 'Fold nothing'], ['Exceptions:', 'No exceptions']]) {
    assert.deepEqual(java.tools(label), [['Add', true], ['Remove', true], ['Edit', true]], label);
    assert.deepEqual(java.empty(label), [['rb-settings-list-empty', text]], label);
  }

  // DataGrip calls the page Output Console and has no Java Stack Trace group.
  const database = await open('datagrip', 'editor-output-console');
  assert.ok(database.tree().some(label => label.endsWith('Output Console')), 'DataGrip names the page Output Console');
  assert.deepEqual(database.headings(), []);
  assert.equal(database.control('Fold stack trace longer than'), undefined);
  assert.deepEqual(database.empty('Exceptions:'), [['rb-settings-list-empty', 'No exceptions']]);
});

test('Use soft wraps in console waits for Apply and writes the setting both consoles read', async () => {
  for (const [mode, page] of [['intellij', 'editor-console'], ['datagrip', 'editor-output-console']]) {
    const settings = await open(mode, page);
    assert.equal(settings.button('Apply').disabled, true);
    settings.change('Use soft wraps in console', true);
    assert.equal(settings.button('Apply').disabled, false, mode);
    settings.change('Use soft wraps in console', false);
    assert.equal(settings.button('Apply').disabled, true, `${mode}: unchecking it again leaves nothing to apply`);
    settings.change('Use soft wraps in console', true);
    await settings.press('Apply');
    assert.deepEqual(settings.writes, [['rocketbrain.editor.consoleSoftWraps', true, 2]], mode);
  }
});
