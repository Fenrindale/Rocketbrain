'use strict';

// Editor > Live Templates as recorded in IntelliJ IDEA and DataGrip 2026.3 (orig-idea/settings-live-templates-0261.json with every
// row in -allrows-0261.txt, the rows inside Java's two groups in -nested-0261.txt and Java's sout selected in -sout-0261.json;
// orig-dg/settings-live-templates-0261.json, -allrows-0261.txt and SQL's col selected in -col-0261.json), in the Settings dialog. What
// can be done with the templates is in desktop-live-templates-page.test.js.

const assert = require('node:assert/strict');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');
const { fakeDocument, fakeVscode } = require('./helpers/fake-document');
const { registerLiveTemplates } = require('../src/live-templates');

const key = 'rocketbrain.liveTemplates', later = () => new Promise(resolve => setImmediate(resolve));
const open = async (mode, stored = {}) => {
  const writes = [], values = new Map(Object.entries(stored));
  const defaults = new Map([[key, {}]]);
  const configurationService = {
    keys: () => ({ default: [...defaults.keys()] }),
    inspect: key => ({ defaultValue: defaults.get(key), userValue: values.get(key) }),
    async updateValue(key, value, ...rest) { writes.push([key, value, ...rest]); values.set(key, value); },
  };
  const { vscode } = fakeVscode(fakeDocument(''), { settings: { [key]: stored[key] ?? {} } }), templates = registerLiveTemplates(vscode);
  const workbench = createWorkbench(mode, false, 1, [], { configurationService, externalCommands: { 'rocketbrain.liveTemplates.describe': request => templates.commands.describe(request) } });
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'editor-live-templates' });
  for (let turn = 0; turn < 5; turn++) await later();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const all = () => descendants(workbench.root.querySelector('.rb-settings-backdrop').children[0]);
  const classes = element => typeof element.className === 'string' ? element.className.split(' ') : [];
  const byClass = name => all().filter(element => classes(element).includes(name));
  const tree = () => all().find(element => element.attributes.get('role') === 'tree' && element.attributes.get('aria-label') === 'Live templates');
  const rows = () => tree().children.map(row => {
    const box = row.children.find(child => child.type === 'checkbox');
    return { level: row.attributes.get('aria-level'), name: row.attributes.get('aria-label'), expanded: row.attributes.get('aria-expanded'),
      checked: box.checked, mixed: box.indeterminate === true, disabled: box.disabled, selected: row.attributes.get('aria-selected') === 'true', row, box };
  });
  const control = label => all().find(element => element.attributes.get('aria-label') === label);
  const button = text => all().find(element => element.tag === 'button' && element.textContent === text);
  const press = async text => { button(text).click(); await later(); await later(); };
  const send = name => tree().listeners.get('keydown')({ key: name, preventDefault() {} });
  const pick = (name, level = '2') => rows().find(row => row.name === name && row.level === level).row.listeners.get('mousedown')();
  const type = (label, value) => { const field = control(label); field.value = value; field.listeners.get('input')(); };
  const lower = () => byClass('rb-live-templates-lower')[0];
  return { workbench, all, byClass, tree, rows, control, button, press, key: send, pick, type, lower, writes };
};

test('Live Templates has each original\'s language groups, folded at first, with Add alone on and the note under it', async () => {
  const java = await open('intellij');
  assert.equal(java.control('By default expand with').value, 'tab');
  assert.equal(java.control('By default expand with').disabled, false);
  assert.deepEqual(java.rows().map(row => [row.name, row.expanded]), ['Groovy', 'HTML/XML', 'HTTP Request', 'Java', 'JavaScript',
    'JavaScript Testing', 'Kotlin', 'Maven', 'OpenAPI Specifications (.json)', 'OpenAPI Specifications (.yaml)', 'Shell Script', 'xsl',
    'Zen CSS', 'Zen HTML', 'Zen XSL'].map(name => [name, 'false']));
  assert.ok(java.rows().every(row => row.checked && row.disabled === (row.name !== 'Java')));
  assert.deepEqual(java.byClass('rb-file-colors-tool').map(button => [button.attributes.get('aria-label'), button.disabled]),
    [['Add', false], ['Remove', true], ['Duplicate', true], ['Restore deleted default templates', true]]);
  assert.equal(java.byClass('rb-live-templates-empty')[0].textContent, 'No template is selected');
  // The part under the divider keeps the height IntelliJ IDEA first gives it (orig-idea/settings-live-templates-0261.json).
  assert.equal(java.lower().style.height, '239px');

  // Every recorded row is there once the groups are open: 1,113 templates in IntelliJ IDEA, with eight more inside Java's groups.
  for (let at = 0; at < java.rows().length; at++) {
    const row = java.rows()[at];
    if (row.expanded === 'false') { row.row.listeners.get('mousedown')(); java.key('ArrowRight'); }
  }
  const templates = java.rows().filter(row => row.expanded === undefined);
  assert.equal(templates.length, 1113 - 2 + 8);
  assert.deepEqual(java.rows().filter(row => row.level === '3').map(row => row.name), ['main', 'maina', 'psvm', 'psvma', 'main', 'maina', 'psvm', 'psvma']);
  // Every recorded Java template but one is Rocketbrain's as well.
  const start = java.rows().findIndex(row => row.name === 'Java'), end = java.rows().findIndex(row => row.name === 'JavaScript'), inJava = java.rows().slice(start + 1, end).filter(row => row.expanded === undefined);
  assert.deepEqual(inJava.filter(row => row.disabled).map(row => row.name), ['sts']); assert.equal(inJava.length, 51);
  assert.ok(java.rows().filter(row => !inJava.some(item => item.row === row.row)).every(row => row.disabled || ['Java'].includes(row.name) || row.name.startsWith('Instance')));

  const database = await open('datagrip');
  assert.deepEqual(database.rows().map(row => row.name), ['SQL', 'HTML/XML', 'xsl', 'Zen HTML', 'Zen XSL']);
  database.pick('SQL', '1'); database.key('ArrowRight');
  assert.deepEqual(database.rows().slice(1, 4).map(row => row.name), ['col', 'del', 'first']);
  assert.equal(database.rows().filter(row => row.level === '2').length, 14); assert.ok(database.rows().filter(row => row.level === '2').every(row => !row.disabled));
  assert.equal(database.lower().style.height, '214px');
});

test('Live Templates shows the selected template, and Apply, Revert and a mistake work as on the other pages', async () => {
  const java = await open('intellij');
  java.pick('Java', '1'); java.key('ArrowRight');
  java.pick('sout');
  assert.equal(java.control('Abbreviation').value, 'sout');
  assert.equal(java.control('Description').value, 'Print a line to System.out');
  assert.equal(java.control('Template text').value, 'System.out.println($END$);');
  assert.equal(java.byClass('rb-live-templates-sentence')[0].textContent, 'Applicable in Java: statement.');
  assert.deepEqual(java.byClass('rb-live-templates-option').map(row => row.children[0].attributes.get('aria-label')),
    ['Reformat according to style', 'Use static import if possible', 'Shorten FQ names']);
  assert.equal(java.lower().style.height, '264px');
  assert.equal(java.button('Edit Variables…').disabled, true);

  // A row of the original without a template of Rocketbrain's keeps its abbreviation, without the original's description or text.
  java.pick('sts');
  assert.deepEqual([java.control('Abbreviation').value, java.control('Description').value, java.control('Template text').value, java.control('Abbreviation').disabled], ['sts', '', '', true]);
  java.pick('sout');
  java.key(' ');
  assert.equal(java.rows().find(row => row.name === 'sout').checked, false);
  assert.equal(java.rows().find(row => row.name === 'Java').mixed, true);
  await java.press('Apply');
  assert.equal(JSON.stringify(java.writes.map(([key, value]) => [key, value])), JSON.stringify([[key, { off: ['Java/sout'] }]]));
  // On again: the setting is taken out.
  java.pick('sout'); java.key(' '); await java.press('Apply');
  assert.equal(JSON.stringify(java.writes[1].slice(0, 2)), JSON.stringify([key, undefined]));

  // A mistake is said when one applies, and nothing is written.
  java.type('Abbreviation', 'so ut'); await java.press('Apply');
  assert.equal(java.writes.length, 2); assert.ok(java.all().some(element => /'so ut' can't be an abbreviation/u.test(element.textContent ?? '')));
  java.type('Abbreviation', 'sout'); java.type('Description', 'Mine'); await java.press('Apply');
  assert.equal(java.writes.length, 3); assert.equal(java.writes[2][1].templates[0].description, 'Mine');

  // A group inside Java opens with the right arrow. Left goes back to the group.
  java.pick("Instance 'main' methods for implicitly declared classes");
  java.key('ArrowRight');
  const inside = java.rows().filter(row => row.level === '3');
  assert.deepEqual(inside.map(row => [row.name, row.checked, row.disabled]), ['main', 'maina', 'psvm', 'psvma'].map(name => [name, true, false]));
  inside[0].row.listeners.get('mousedown')();
  assert.equal(java.byClass('rb-live-templates-option').length, 3);
  java.key('ArrowLeft');
  assert.equal(java.rows().find(row => row.selected).name, "Instance 'main' methods for implicitly declared classes");
  // A group row shows the note, and the part under the divider keeps the room the last template needed.
  assert.equal(java.byClass('rb-live-templates-empty').length, 1);
  assert.equal(java.lower().style.height, '264px');

  const turnedOff = await open('intellij', { [key]: { off: ['Java/main'] } });
  turnedOff.pick('Java', '1'); turnedOff.key('ArrowRight');
  assert.equal(turnedOff.rows().find(row => row.name === 'main' && row.level === '2').checked, false);

  const database = await open('datagrip');
  database.pick('SQL', '1'); database.key('ArrowRight'); database.pick('col');
  assert.deepEqual([database.control('Abbreviation').value, database.control('Template text').value.length > 0], ['col', true]);
  assert.deepEqual(database.byClass('rb-live-templates-option').map(row => row.children[0].attributes.get('aria-label')), ['Reformat according to style']);
  assert.equal(database.lower().style.height, '214px');
});
