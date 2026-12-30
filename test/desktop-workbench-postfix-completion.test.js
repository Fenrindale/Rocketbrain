'use strict';

// Editor > General > Postfix Completion as recorded in IntelliJ IDEA and DataGrip 2026.3 (orig-idea/settings-postfix-0257.json with
// every tree row in orig-idea/settings-postfix-allrows-0257.json, orig-idea/settings-postfix-off-0257.json with the first box
// cleared; orig-dg/settings-postfix-0257.json, -rows-0257.json and -from-0257.json with a template selected).

const assert = require('node:assert/strict');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');
const { EXAMPLES } = require('../src/java/postfix-templates');

const open = async (mode, stored = {}) => {
  const writes = [], values = new Map(Object.entries(stored));
  const defaults = new Map([['rocketbrain.java.postfixCompletion', true], ['rocketbrain.java.postfixAsCommands', require('../package.json').contributes.configuration.properties['rocketbrain.java.postfixAsCommands'].default], ['rocketbrain.java.postfixDisabled', []]]);
  for (const key of ['rocketbrain.sql.postfixCompletion', 'rocketbrain.sql.postfixDisabled']) defaults.set(key, require('../package.json').contributes.configuration.properties[key]?.default);
  const configurationService = {
    keys: () => ({ default: [...defaults.keys()] }),
    inspect: key => ({ defaultValue: defaults.get(key), userValue: values.get(key) }),
    async updateValue(key, value, ...rest) { writes.push([key, value, ...rest]); values.set(key, value); },
  };
  const workbench = createWorkbench(mode, false, 1, [], { configurationService });
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'editor-postfix-completion' });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const all = () => descendants(workbench.root.querySelector('.rb-settings-backdrop').children[0]);
  const classes = element => typeof element.className === 'string' ? element.className.split(' ') : [];
  const byClass = name => all().filter(element => classes(element).includes(name));
  const tree = () => all().find(element => element.attributes.get('role') === 'tree' && element.attributes.get('aria-label') === 'Postfix templates');
  const rows = () => tree().children.map(row => {
    const box = row.children.find(child => child.type === 'checkbox');
    return { level: row.attributes.get('aria-level'), name: row.attributes.get('aria-label'), checked: box.checked,
      mixed: box.indeterminate === true, disabled: box.disabled, selected: row.attributes.get('aria-selected') === 'true', row, box };
  });
  const control = label => all().find(element => element.attributes.get('aria-label') === label);
  const field = label => all().find(element => classes(element).includes('rb-settings-field') &&
    element.children.some(child => child.textContent === label || child.attributes?.get('aria-label') === label));
  const change = (label, value) => { const target = control(label); target.checked = value; target.listeners.get('change')(); };
  const button = text => all().find(element => element.tag === 'button' && element.textContent === text);
  const press = async text => { button(text).click(); await new Promise(resolve => setImmediate(resolve)); };
  const key = name => tree().listeners.get('keydown')({ key: name, preventDefault() {} });
  const code = label => control(label).children.map(line => line.children[1].textContent);
  const description = () => byClass('rb-postfix-description')[0].textContent;
  return { all, byClass, tree, rows, control, field, change, button, press, key, code, description, writes };
};

test('Postfix Completion has each original\'s rows, groups and templates, with the toolbar disabled', async () => {
  const java = await open('intellij');
  for (const [label, checked, disabled] of [['Enable postfix completion', true, false],
    ['Show postfix completions as command completions', true, false]]) {
    assert.deepEqual([java.control(label).checked, java.control(label).disabled], [checked, disabled], label);
  }
  const rows = java.rows();
  assert.deepEqual(rows.filter(row => row.level === '1').map(row => row.name), ['TypeScript', 'Java', 'JavaScript', 'Kotlin', 'Groovy']);
  assert.equal(rows.filter(row => row.level === '2').length, 134);
  assert.ok(rows.every(row => row.checked), 'every recorded template is checked');
  // The Java templates Rocketbrain completes are the rows that can change; toList has three examples.
  assert.deepEqual(rows.filter(row => !row.disabled).map(row => row.name.split(' ')[0]),
    Object.keys(EXAMPLES).flatMap(key => key === 'toList' ? [key, key, key] : [key]).sort((a, b) => a < b ? -1 : a > b ? 1 : 0));
  assert.deepEqual(java.byClass('rb-file-colors-tool').map(button => [button.attributes.get('aria-label'), button.disabled]),
    [['Add', true], ['Remove', true], ['Edit', true], ['Duplicate', true]]);
  assert.deepEqual(java.code('Before'), ['The code where the template is typed', 'appears here.']);

  const database = await open('datagrip');
  assert.equal(database.control('Show postfix completions as command completions'), undefined);
  assert.deepEqual([database.control('Enable postfix completion').checked, database.control('Enable postfix completion').disabled], [true, false]);
  assert.deepEqual(database.rows().map(row => row.name), ['SQL', 'afrom select [c1 as a1, ...] from authors',
    'cast CAST(\'foo\' as JSON)', 'cfrom select [all columns] from authors', 'from select | from authors',
    'join select * from authors join | on |']);
  assert.ok(database.rows().every(row => row.checked && !row.disabled));
});

test('SQL postfix templates have a separate group, disabled keys and Cancel / Apply', async () => {
  const page = await open('datagrip', { 'rocketbrain.java.postfixDisabled': ['cast'], 'rocketbrain.sql.postfixDisabled': ['join'] });
  assert.deepEqual(page.rows().map(row => row.checked), [false, true, true, true, true, false]);
  assert.equal(page.rows()[0].mixed, true);
  page.key('ArrowDown'); page.key(' ');
  assert.ok(page.rows().every(row => row.checked));
  page.key(' ');
  assert.ok(page.rows().every(row => !row.checked));
  page.key('ArrowDown'); page.key(' ');
  assert.equal(page.rows()[0].mixed, true);
  page.change('Enable postfix completion', false);
  await page.press('Apply');
  assert.deepEqual(JSON.parse(JSON.stringify(page.writes.sort())), [
    ['rocketbrain.sql.postfixCompletion', false, 2], ['rocketbrain.sql.postfixDisabled', ['cast', 'cfrom', 'from', 'join'], 2]
  ]);
  const again = await open('datagrip');
  const box = again.rows()[2].box;
  box.checked = false; box.listeners.get('change')();
  assert.ok(again.rows()[0].mixed);
  await again.press('Cancel');
  assert.deepEqual(again.writes, []);
});

test('Selecting a template shows its code, the arrows fold and move, and Space turns a Rocketbrain template off until Apply', async () => {
  const page = await open('intellij');
  // A click selects; the details show the template's code.
  page.rows().find(row => row.name === 'if if (expr)').row.listeners.get('mousedown')();
  assert.deepEqual(page.code('Before'), ['expr.if']);
  assert.deepEqual(page.code('After'), ['if (expr)']);
  assert.match(page.description(), /\.if after an expression/);
  // Down moves to the next template, Left goes to the group and folds it, Right opens it again.
  page.key('ArrowDown');
  assert.deepEqual(page.rows().filter(row => row.selected).map(row => row.name), ['inst expr instanceof Type ? ((Type) expr). : null']);
  page.key('ArrowLeft'); page.key('ArrowLeft');
  assert.deepEqual(page.rows().filter(row => row.selected).map(row => row.name), ['Java']);
  assert.equal(page.rows().filter(row => row.level === '2').length, 134 - 46, 'Java is folded');
  page.key('ArrowRight');
  assert.equal(page.rows().filter(row => row.level === '2').length, 134);
  // Space on a recorded row changes nothing; on Rocketbrain's .if it clears the box, the Java group shows a mixed mark.
  page.key('ArrowDown');
  page.key(' ');
  assert.equal(page.button('Apply').disabled, true);
  page.rows().find(row => row.name === 'if if (expr)').row.listeners.get('mousedown')();
  page.key(' ');
  const java = page.rows().find(row => row.name === 'Java');
  assert.deepEqual([java.checked, java.mixed], [false, true]);
  assert.equal(page.button('Apply').disabled, false);
  page.key(' ');
  assert.equal(page.button('Apply').disabled, true, 'checking it again leaves nothing to apply');
  page.key(' ');
  const varRow = page.rows().find(row => row.name === 'var T name = expr');
  varRow.box.checked = false; varRow.box.listeners.get('change')();
  page.change('Show postfix completions as command completions', false);
  page.change('Enable postfix completion', false);
  assert.deepEqual([page.control('Show postfix completions as command completions').disabled, page.control('Expand templates with').disabled],
    [true, true]);
  assert.equal(page.rows().find(row => row.name === 'nn if (expr != null)').disabled, false, 'the tree stays usable');
  await page.press('Apply');
  assert.deepEqual(JSON.parse(JSON.stringify(page.writes.sort())), [['rocketbrain.java.postfixAsCommands', false, 2], ['rocketbrain.java.postfixCompletion', false, 2], ['rocketbrain.java.postfixDisabled', ['if', 'var'], 2]]);
});
