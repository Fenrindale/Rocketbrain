'use strict';

// Editor > File Types as recorded in IntelliJ IDEA and DataGrip 2026.3 (orig-idea/settings-file-types-0262.json with every file
// type's patterns in -0262-patterns.json, the Ignored Files and Folders tab in -0262-ignored.json and the Add Wildcard dialog in
// orig-idea/file-types-add-wildcard-0262.json; orig-dg/settings-file-types-0262.json and -0262-patterns.json).

const assert = require('node:assert/strict');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const flush = () => new Promise(resolve => setImmediate(resolve));
const excludeDefaults = { '**/.git': true, '**/.svn': true, '**/.hg': true, '**/.DS_Store': true, '**/Thumbs.db': true };

const open = async (mode, { entries = [], languages = ['java', 'plaintext', 'json', 'sql', 'xml'], exclude } = {}) => {
  let stored = JSON.parse(JSON.stringify(entries));
  const replaced = [], writes = [];
  const values = new Map(exclude ? [['files.exclude', exclude]] : []);
  const configurationService = {
    keys: () => ({ default: ['files.exclude'] }),
    inspect: key => key === 'files.exclude' ? { defaultValue: excludeDefaults, userValue: values.get(key) } : {},
    async updateValue(key, value, target) { writes.push([key, value, target]); values.set(key, value); },
  };
  const workbench = createWorkbench(mode, false, 1, [], { configurationService, externalCommands: {
    'rocketbrain.project.fileTypesState': () => ({ entries: JSON.parse(JSON.stringify(stored)), languages }),
    'rocketbrain.project.fileTypesReplace': request => {
      assert.deepEqual(JSON.parse(JSON.stringify(request.expected)), stored);
      replaced.push(JSON.parse(JSON.stringify(request.entries)));
      stored = JSON.parse(JSON.stringify(request.entries));
      return { status: 'saved', entries: stored };
    },
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const all = () => descendants(workbench.root);
  const classes = element => typeof element.className === 'string' ? element.className.split(' ') : [];
  const byClass = name => all().filter(element => classes(element).includes(name));
  const labelled = label => all().filter(element => element.attributes?.get('aria-label') === label);
  const list = label => descendants(dialog()).find(element => element.attributes.get('role') === 'listbox' && element.attributes.get('aria-label') === label);
  const rows = label => list(label).children.filter(row => row.attributes.get('role') === 'option').map(row => row.textContent);
  const selected = label => list(label).children.find(row => row.attributes.get('aria-selected') === 'true')?.textContent;
  const pick = (label, text) => list(label).children.find(row => row.textContent === text).listeners.get('mousedown')();
  const tools = label => list(label).parentElement.children.find(child => child.attributes.get('role') === 'toolbar').children
    .map(button => [button.attributes.get('aria-label'), !button.disabled]);
  const tool = (label, name) => list(label).parentElement.children.find(child => child.attributes.get('role') === 'toolbar').children
    .find(button => button.attributes.get('aria-label') === name);
  const tab = name => descendants(dialog()).find(element => element.attributes.get('role') === 'tab' && element.textContent === name);
  const button = text => all().find(element => element.tag === 'button' && element.textContent === text);
  const key = (label, name) => list(label).listeners.get('keydown')({ key: name, preventDefault() {} });
  const show = async () => { await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'file-types' }); await flush(); await flush(); };
  await show();
  return { workbench, dialog, all, byClass, labelled, list, rows, selected, pick, tools, tool, tab, button, key, show, replaced, writes,
    stored: () => stored };
};

test('File Types has both originals\' tabs, file types and patterns, with the recorded rows disabled', async () => {
  const java = await open('intellij');
  assert.deepEqual(java.byClass('rb-file-types-tab').map(tab => [tab.textContent, tab.attributes.get('aria-selected')]),
    [['Recognized File Types', 'true'], ['Ignored Files and Folders', 'false']]);
  const types = java.rows('Recognized file types');
  assert.equal(types.length, 79);
  assert.deepEqual(types.slice(0, 3), ['.dockerignore (DockerIgnore)', '.gitignore (GitIgnore)', '.ignore (IgnoreLang)']);
  assert.equal(java.selected('Recognized file types'), '.dockerignore (DockerIgnore)');
  assert.deepEqual(java.rows('File name patterns'), ['*.dockerignore']);
  assert.equal(java.selected('File name patterns'), '*.dockerignore');
  assert.deepEqual(java.tools('Recognized file types'), [['Add', false], ['Remove', false], ['Edit', false]]);
  // A file type Rocketbrain does not open its own way keeps its patterns, which cannot change.
  assert.deepEqual(java.tools('File name patterns'), [['Add', false], ['Remove', false], ['Edit', false]]);
  assert.deepEqual(java.rows('HashBang patterns'), []);
  assert.equal(java.byClass('rb-file-types-empty').map(note => note.textContent).join('|'), 'No registered file patterns');
  java.pick('Recognized file types', 'Shell script');
  assert.deepEqual(java.rows('HashBang patterns'), ['#!*bash*', '#!*sh*', '#!*zsh*']);
  assert.deepEqual(java.tools('HashBang patterns'), [['Add', false], ['Remove', false], ['Edit', false]]);
  assert.equal(java.button('Associate File Types with Rocketbrain…').disabled, true);
  java.key('Recognized file types', 'End');
  assert.equal(java.selected('Recognized file types'), 'YAML');
  assert.deepEqual(java.rows('File name patterns'), ['*.yaml', '*.yml']);

  const database = await open('datagrip');
  assert.equal(database.rows('Recognized file types').length, 34);
  database.pick('Recognized file types', 'SQL');
  assert.equal(database.rows('File name patterns').length, 12);
  assert.deepEqual(database.tools('File name patterns'), [['Add', true], ['Remove', false], ['Edit', false]]);
});

test('A file type Rocketbrain opens lists its own patterns, which Add Wildcard, Edit Wildcard and Remove stage until Apply', async () => {
  const page = await open('intellij', { entries: [{ pattern: '*.legacy', mode: 'text' }, { pattern: '*.draft', mode: 'ide', language: 'java' }] });
  page.pick('Recognized file types', 'File type auto-detected by file content');
  assert.deepEqual(page.rows('File name patterns'), ['*.legacy']);
  page.pick('Recognized file types', 'Java');
  assert.deepEqual(page.rows('File name patterns'), ['*.draft', '*.java']);
  assert.deepEqual(page.tools('File name patterns'), [['Add', true], ['Remove', true], ['Edit', true]]);
  page.pick('File name patterns', '*.java');
  assert.deepEqual(page.tools('File name patterns'), [['Add', true], ['Remove', false], ['Edit', false]]);
  // A language the editor does not have keeps the recorded patterns only.
  page.pick('Recognized file types', 'Kotlin');
  assert.deepEqual(page.tools('File name patterns'), [['Add', false], ['Remove', false], ['Edit', false]]);

  page.pick('Recognized file types', 'Text');
  page.tool('File name patterns', 'Add').click();
  const wildcard = () => page.byClass('rb-file-types-wildcard')[0];
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const child = text => descendants(wildcard()).find(element => element.tag === 'button' && element.textContent === text);
  assert.equal(wildcard().attributes.get('aria-label'), 'Add Wildcard');
  const field = () => page.labelled('File name pattern')[0];
  field().value = '*.a*'; field().listeners.get('input')();
  assert.equal(child('OK').disabled, true);
  field().value = '*.notes'; field().listeners.get('input')();
  child('OK').click();
  assert.equal(wildcard(), undefined);
  assert.deepEqual(page.rows('File name patterns'), ['*.log', '*.notes', '*.txt']);
  assert.equal(page.selected('File name patterns'), '*.notes');
  assert.equal(page.replaced.length, 0, 'Add is staged');
  page.button('Apply').click(); await flush(); await flush();
  assert.deepEqual(page.stored().at(-1), { pattern: '*.notes', mode: 'ide', language: 'plaintext' });

  page.tool('File name patterns', 'Edit').click();
  assert.equal(wildcard().attributes.get('aria-label'), 'Edit Wildcard');
  assert.equal(field().value, '*.notes');
  field().value = '*.memo'; field().listeners.get('input')();
  child('OK').click();
  page.pick('File name patterns', '*.memo');
  page.tool('File name patterns', 'Remove').click();
  assert.deepEqual(page.rows('File name patterns'), ['*.log', '*.txt']);
  page.button('Apply').click(); await flush(); await flush();
  assert.deepEqual(page.stored(), [{ pattern: '*.legacy', mode: 'text' }, { pattern: '*.draft', mode: 'ide', language: 'java' }]);
  assert.equal(page.replaced.length, 2);

  // Cancel leaves the staged pattern behind.
  page.tool('File name patterns', 'Add').click();
  field().value = 'NOTES'; field().listeners.get('input')();
  child('OK').click();
  page.button('Cancel').click();
  await page.show();
  page.pick('Recognized file types', 'Text');
  assert.deepEqual(page.rows('File name patterns'), ['*.log', '*.txt']);
});

test('Ignored Files and Folders lists files.exclude, adds a name on a line at the top and writes the user value on Apply', async () => {
  const page = await open('intellij', { exclude: { '**/Thumbs.db': false } });
  page.tab('Ignored Files and Folders').click();
  assert.deepEqual(page.rows('Ignored files and folders'), ['.git', '.svn', '.hg', '.DS_Store']);
  assert.deepEqual(page.tools('Ignored files and folders'), [['Add', true], ['Remove', false], ['Edit', false]]);
  page.tool('Ignored files and folders', 'Add').click();
  const line = () => page.labelled('Ignored file or folder')[0];
  assert.equal(page.list('Ignored files and folders').children[0], line());
  line().value = 'build';
  line().listeners.get('keydown')({ key: 'Enter', preventDefault() {}, stopPropagation() {} });
  assert.deepEqual(page.rows('Ignored files and folders'), ['build', '.git', '.svn', '.hg', '.DS_Store']);
  page.pick('Ignored files and folders', '.svn');
  page.tool('Ignored files and folders', 'Remove').click();
  page.pick('Ignored files and folders', '.hg');
  page.key('Ignored files and folders', 'Enter');
  line().value = '*.orig';
  line().listeners.get('keydown')({ key: 'Enter', preventDefault() {}, stopPropagation() {} });
  assert.deepEqual(page.rows('Ignored files and folders'), ['build', '.git', '*.orig', '.DS_Store']);
  // Escape leaves the list as it was.
  page.key('Ignored files and folders', 'Insert');
  line().value = 'nothing';
  line().listeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
  assert.equal(page.rows('Ignored files and folders').length, 4);
  assert.equal(page.writes.length, 0);
  page.button('Apply').click(); await flush(); await flush();
  assert.deepEqual(page.writes.map(([key, value, target]) => [key, JSON.parse(JSON.stringify(value)), target]), [['files.exclude',
    { '**/Thumbs.db': false, '**/.svn': false, '**/.hg': false, '**/build': true, '**/*.orig': true }, 2]]);
});

test('File Types keeps a failed state query on the page and asks once', async () => {
  let loads = 0;
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.project.fileTypesState': () => { loads++; throw Error('extension not ready'); },
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'file-types' });
  await flush(); await flush();
  assert.equal(loads, 1, 'a failed state query does not trigger a render loop');
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  assert.ok(descendants(dialog).some(element => String(element.textContent).includes('extension not ready')));
});
