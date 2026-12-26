'use strict';

// Editor > General > Console in IntelliJ IDEA and Output Console in DataGrip 2026.3 (orig-idea/settings-console-t-0255.json,
// orig-dg/settings-output-console-0252.json).

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const folds = (() => {
  const code = esbuild.buildSync({ entryPoints: [path.join(__dirname, '..', 'desktop', 'workbench', 'rocketbrainConsoleFolds.ts')], bundle: true, write: false, format: 'cjs', logLevel: 'silent' }).outputFiles[0].text;
  const made = { exports: {} }; new Function('module', 'exports', code)(made, made.exports); return made.exports;
})();
const keys = folds.consoleSettings, usual = new Map([['rocketbrain.editor.consoleSoftWraps', false], [keys.fold.java, folds.consoleUsualFolds], [keys.except.java, folds.consoleUsualExceptions], [keys.fold.database, []], [keys.except.database, []],
  [keys.traces, true], [keys.traceLines, 8], [keys.historySize, 300], [keys.overrideBuffer, false], [keys.bufferSize, 1024], [keys.encoding, 'system']]);
const foldList = 'Fold console lines that contain:', exceptions = 'Exceptions:';

const open = async (mode, page) => {
  const writes = [], values = new Map();
  const defaults = usual;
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
  const entries = label => control(label).children.filter(child => child.attributes.get('role') === 'option').map(child => child.textContent);
  const tool = (label, name) => control(label).parentElement.children[0].children.find(button => button.attributes.get('aria-label') === name);
  const write = (label, value) => { const target = control(label); target.value = value; target.listeners.get(target.tag === 'select' ? 'change' : 'input')(); };
  const button = text => all().find(element => element.tag === 'button' && element.textContent === text);
  const press = async text => { button(text).click(); await new Promise(resolve => setImmediate(resolve)); };
  const change = (label, value) => { const target = control(label); target.checked = value; target.listeners.get('change')(); };
  const tree = () => all().filter(element => element.attributes.get('role') === 'treeitem').map(element => element.textContent.trim());
  const written = () => JSON.parse(JSON.stringify(writes));
  return { all, control, headings, names, tools, entries, tool, write, button, press, change, tree, writes, written };
};

test('Console has the rows of each original, its lists and IntelliJ IDEA\'s Java Stack Trace', async () => {
  const java = await open('intellij', 'editor-console');
  assert.ok(java.tree().some(label => label.endsWith('Console') && !label.includes('Output')), 'IntelliJ IDEA names the page Console');
  // The two value boxes on the line of a check box keep their names for screen readers only.
  assert.deepEqual(java.names(), ['Use soft wraps in console', 'Console commands history size:',
    'Override console cycle buffer size (1024 KB)', 'Console cycle buffer size', 'Default Encoding:', foldList,
    exceptions, 'Fold stack trace longer than', 'Stack trace lines']);
  assert.deepEqual(java.headings(), ['Java Stack Trace']);
  for (const [label, checked] of [['Use soft wraps in console', false], ['Override console cycle buffer size (1024 KB)', false], ['Fold stack trace longer than', true]]) {
    assert.equal(java.control(label).checked, checked, label);
    assert.equal(java.control(label).disabled, false, label);
  }
  // The size of the buffer waits for its box.
  for (const [label, value, disabled] of [['Console commands history size:', '300', false], ['Console cycle buffer size', '1024', true],
    ['Default Encoding:', 'system', false], ['Stack trace lines', '8', false]]) {
    assert.equal(String(java.control(label).value), value, label);
    assert.equal(java.control(label).disabled, disabled, label);
  }
  assert.deepEqual(java.entries(foldList), [...folds.consoleUsualFolds]); assert.deepEqual(java.entries(exceptions), [...folds.consoleUsualExceptions]);
  for (const label of [foldList, exceptions]) assert.deepEqual(java.tools(label).map(([name, disabled]) => name === 'Edit' ? name : [name, disabled]), [['Add', false], ['Remove', true], 'Edit'], label);
  // The encodings are those that src/java/console-encoding.js knows.
  const offered = java.control('Default Encoding:').children.map(option => option.value);
  assert.equal(offered[0], 'system'); assert.deepEqual(offered.slice(1).sort(), [...require('../src/java/console-encoding').consoleEncodings].sort());

  // DataGrip calls the page Output Console, starts with empty lists of its own and has no Java Stack Trace group. It starts no programs, so the encoding stays as recorded.
  const database = await open('datagrip', 'editor-output-console');
  assert.ok(database.tree().some(label => label.endsWith('Output Console')), 'DataGrip names the page Output Console');
  assert.deepEqual(database.headings(), []);
  assert.equal(database.control('Fold stack trace longer than'), undefined);
  assert.deepEqual([database.entries(foldList), database.entries(exceptions), database.control('Default Encoding:').disabled], [[], [], true]);
});

test('the rows write the settings that the consoles read', async () => {
  const java = await open('intellij', 'editor-console');
  java.change('Override console cycle buffer size (1024 KB)', true); assert.equal(java.control('Console cycle buffer size').disabled, false); java.write('Console cycle buffer size', '64');
  java.change('Fold stack trace longer than', false); assert.equal(java.control('Stack trace lines').disabled, true); java.change('Fold stack trace longer than', true);
  java.write('Stack trace lines', '3'); java.write('Console commands history size:', '20'); java.write('Default Encoding:', 'x-windows-949');
  java.control(foldList).children[1].click(); java.tool(foldList, 'Remove').click();
  java.tool(exceptions, 'Add').click(); const line = java.control(`New entry in ${exceptions}`); line.value = 'at shop.garden.'; line.listeners.get('keydown')({ key: 'Enter', preventDefault() {} });
  await java.press('Apply'); const stored = Object.fromEntries(java.written().map(([key, value]) => [key, value]));
  assert.deepEqual(stored, { [keys.overrideBuffer]: true, [keys.bufferSize]: 64, [keys.traceLines]: 3, [keys.historySize]: 20, [keys.encoding]: 'x-windows-949',
    [keys.fold.java]: folds.consoleUsualFolds.filter((_, index) => index !== 1), [keys.except.java]: [...folds.consoleUsualExceptions, 'at shop.garden.'] });
  assert.deepEqual(folds.readConsoleRules('java', key => stored[key]), { fold: stored[keys.fold.java], except: stored[keys.except.java], trace: 3, buffer: 64 * 1024 });

  const database = await open('datagrip', 'editor-output-console');
  database.tool(foldList, 'Add').click(); const entry = database.control(`New entry in ${foldList}`); entry.value = 'rows affected'; entry.listeners.get('blur')();
  await database.press('Apply'); assert.deepEqual(database.written(), [[keys.fold.database, ['rows affected'], 2]]);
});

test('Edit changes the chosen text in its place, and an empty list says what that means', async () => {
  const database = await open('datagrip', 'editor-output-console'), empty = label => database.control(label).children.filter(child => child.className === 'rb-settings-list-empty').map(child => child.textContent);
  assert.deepEqual([empty(foldList), empty(exceptions)], [['Fold nothing'], ['No exceptions']]);
  database.tool(foldList, 'Add').click(); database.control(`New entry in ${foldList}`).listeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopPropagation() {} }); assert.deepEqual(empty(foldList), ['Fold nothing']);
  for (const name of ['a', 'b', 'c']) { database.tool(foldList, 'Add').click(); assert.deepEqual(empty(foldList), []); const entry = database.control(`New entry in ${foldList}`); entry.value = name; entry.listeners.get('blur')(); }
  database.control(foldList).children[1].click(); assert.equal(database.tool(foldList, 'Edit').disabled, false);
  const edit = (value, key) => { database.tool(foldList, 'Edit').click(); const entry = database.control(`Changed entry in ${foldList}`); assert.equal(entry.value, database.expected); entry.value = value; entry.listeners.get('keydown')({ key, preventDefault() {}, stopPropagation() {} }); };
  database.expected = 'b'; edit('x', 'Escape'); assert.deepEqual(database.entries(foldList), ['a', 'b', 'c']); edit('a', 'Enter'); assert.deepEqual(database.entries(foldList), ['a', 'b', 'c'], 'a text stands in the list once');
  // The keys of the list belong to the text while it is written.
  database.control(foldList).listeners.get('keydown')({ key: 'Delete', target: { nodeName: 'INPUT' }, preventDefault() {} }); assert.deepEqual(database.entries(foldList), ['a', 'b', 'c']);
  edit('water', 'Enter'); assert.deepEqual(database.entries(foldList), ['a', 'water', 'c']); assert.equal(database.control(foldList).children[1].attributes.get('aria-selected'), 'true');
  await database.press('Apply'); assert.deepEqual(database.written(), [[keys.fold.database, ['a', 'water', 'c'], 2]]);
});

test('package.json declares the settings with the usual values of the consoles', () => {
  const declared = Object.assign({}, ...[require('../package.json').contributes.configuration].flat().map(section => section.properties));
  for (const [key, value] of usual) { assert.deepEqual(declared[key]?.default, value, key); assert.equal(declared[key].scope, 'application', key); }
  assert.deepEqual([...declared[keys.encoding].enum].sort(), ['system', ...require('../src/java/console-encoding').consoleEncodings].sort());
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
