'use strict';

// Database > Query Files and Consoles as recorded in DataGrip 2026.3 (orig-dg/settings-query-files-0258.json; -chip-0258 and -chips-0258
// after pressing $SCHEMA$, $DATABASE$ and $SEARCH_PATH$, which went in at the caret and changed the preview at once; -reset-0258 after
// Reset; -noquery-0258 with the last box cleared, which left the preview as it was).

const assert = require('node:assert/strict');
const test = require('node:test');
const { registerEditorTabNames } = require('../src/db/editor-tab-names');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const template = '$NAME$ [$DATASOURCE$]';
const open = async (mode, stored = {}) => {
  const writes = [], values = new Map(Object.entries(stored));
  const defaults = new Map([['rocketbrain.database.console.defaultFileName', 'console'],
    ['rocketbrain.database.console.tabTemplate', template], ['rocketbrain.database.console.tabTemplateForQueryFiles', true]]);
  const configurationService = {
    keys: () => ({ default: [...defaults.keys()] }),
    inspect: key => ({ defaultValue: defaults.get(key), userValue: values.get(key) }),
    async updateValue(key, value, ...rest) { writes.push([key, value, ...rest]); values.set(key, value); },
  };
  const workbench = createWorkbench(mode, false, 1, [], { configurationService });
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'database-query-files' });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const all = () => descendants(workbench.root.querySelector('.rb-settings-backdrop').children[0]);
  const classes = element => typeof element.className === 'string' ? element.className.split(' ') : [];
  const byClass = name => all().filter(element => classes(element).includes(name));
  const control = label => all().find(element => element.attributes.get('aria-label') === label);
  const heading = () => byClass('rb-settings-heading')[0]?.textContent;
  const type = (label, value) => { const input = control(label); input.value = value; input.listeners.get('input')(); };
  const button = text => all().find(element => element.tag === 'button' && element.textContent === text);
  const press = async text => { button(text).click(); await new Promise(resolve => setImmediate(resolve)); };
  const preview = () => byClass('rb-settings-preview')[0].children[1].textContent;
  return { all, byClass, control, heading, type, button, press, preview, writes };
};

test('Query Files and Consoles has DataGrip\'s groups and rows, with the recorded boxes disabled', async () => {
  const page = await open('datagrip');
  assert.equal(page.heading(), 'Database › Query Files and Consoles');
  assert.deepEqual(page.byClass('rb-settings-section-heading').map(element => element.textContent),
    ['Query Files Presentation', 'Query Consoles', 'Editor Tab Display Names']);
  for (const label of ['Show data source name in file tree', 'Use attached search path color in file tree',
    'Use attached data source icon for query files']) {
    assert.deepEqual([page.control(label).checked, page.control(label).disabled], [true, true], label);
  }
  assert.equal(page.control('Default file name:').value, 'console');
  assert.equal(page.control('Template:').value, template);
  assert.deepEqual([page.control('Use this template for query files').checked, page.control('Use this template for query files').disabled],
    [true, false]);
  assert.deepEqual(page.byClass('rb-settings-variable').map(element => element.textContent),
    ['$NAME$', '$DATASOURCE$', '$SEARCH_PATH$', '$DATABASE$', '$SCHEMA$']);
  assert.deepEqual(page.byClass('rb-settings-reset').map(element => element.attributes.get('aria-label')),
    ['Reset Default file name', 'Reset Template']);
  assert.equal(page.preview(), 'query.sql [MySQL]');
  // IntelliJ IDEA mode has no Database pages.
  const java = await open('intellij');
  assert.notEqual(java.heading(), 'Database › Query Files and Consoles');
});

test('the variables go in at the caret, the preview follows the template, Reset puts it back, and Apply writes the settings', async () => {
  const page = await open('datagrip');
  page.type('Template:', '$NAME$ [$DATASOURCE$]');
  const input = page.control('Template:');
  input.selectionStart = input.selectionEnd = '$NAME$'.length;
  page.button('$SCHEMA$').click();
  assert.equal(input.value, '$NAME$$SCHEMA$ [$DATASOURCE$]');
  assert.equal(page.preview(), 'query.sqlinventory [MySQL]');
  page.type('Template:', '$NAME$ ($DATABASE$)');
  assert.equal(page.preview(), 'query.sql (inventory)');
  assert.equal(page.button('Apply').disabled, false);
  page.byClass('rb-settings-reset')[1].listeners.get('click')({ preventDefault() {} });
  assert.equal(input.value, template);
  assert.equal(page.preview(), 'query.sql [MySQL]');
  assert.equal(page.button('Apply').disabled, true, 'Reset to the stored value leaves nothing to apply');
  page.type('Default file name:', 'scratch');
  const box = page.control('Use this template for query files');
  box.checked = false; box.listeners.get('change')();
  assert.equal(page.preview(), 'query.sql [MySQL]', 'clearing the box leaves the preview as it was');
  await page.press('Apply');
  assert.deepEqual(JSON.parse(JSON.stringify(page.writes)).sort(), [
    ['rocketbrain.database.console.defaultFileName', 'scratch', 2], ['rocketbrain.database.console.tabTemplateForQueryFiles', false, 2]]);
});

test('the workbench hands the tab names from the extension to the editor label service and refuses malformed ones', async () => {
  const workbench = createWorkbench('datagrip', false, 1, [], {});
  const names = [['file:///c%3A/rb/console.sql', 'console [MySQL 8.4 QA]']];
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.editorTabNames', names), true);
  assert.equal(JSON.stringify(workbench.customEditorLabels.names), JSON.stringify(names));
  for (const bad of [undefined, 'x', [['file:///a.sql']], [['file:///a.sql', '']], [['file:///a.sql', 'a\nb']], [[1, 'a']]]) {
    assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.editorTabNames', bad), false);
  }
  assert.equal(JSON.stringify(workbench.customEditorLabels.names), JSON.stringify(names), 'a refused list changes nothing');
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.editorTabNames', []), true);
  assert.equal(JSON.stringify(workbench.customEditorLabels.names), '[]');
});

test('Recent Files and Recent Locations call a console by the name on its tab, also when the tab has been closed', async t => {
  const uri = path => ({ scheme: 'file', path, fsPath: path, toString: () => `file://${path}` }), gone = { dispose() {} };
  const [one, two, file] = ['/consoles/1/console.sql', '/consoles/2/console.sql', '/project/plain.sql'].map(uri), listeners = new Set();
  const control = resource => ({ getModel: () => ({ uri: resource }), getPosition: () => ({ lineNumber: 1, column: 1 }), onDidChangeCursorPosition: () => gone });
  const settings = { workspaceFolders: [{ uri: uri('/project') }], activeEditor: { resource: one }, activeTextEditorControl: control(one), onDidActiveEditorChange(listener) { listeners.add(listener); return gone; },
    editorHistory: { getHistory: () => [one, two, file].map(resource => ({ resource })) }, isInsideWorkspace: () => true,
    fileService: { onDidFilesChange: () => gone, exists: async () => true, readFile: async () => ({ value: { toString: () => 'select 1;' } }) } };
  const workbench = createWorkbench('datagrip', false, 1, [], settings), descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  // The extension names the open tabs. The one of the second console is closed again.
  const tabs = [one, two].map(resource => ({ input: { uri: resource } })), extension = registerEditorTabNames({ window: { tabGroups: { all: [{ tabs }] } }, workspace: {}, commands: {} },
    { describe: resource => ({ kind: 'console', fileName: 'console.sql', dataSource: resource.path.includes('/1/') ? 'one.sqlite' : 'two.sqlite' }) });
  t.after(() => extension.dispose()); const send = () => workbench.commands.executeCommand('rocketbrain.desktop.editorTabNames', extension.names());
  await send(); tabs.pop(); await send(); assert.deepEqual([...workbench.customEditorLabels.names].map(([, name]) => name), ['console [one.sqlite]']);
  await workbench.commands.executeCommand('rocketbrain.desktop.homeRecentFiles');
  const popup = workbench.root.children.find(child => /rb-recent-files/u.test(child.className)), files = popup.children.find(child => child.className === 'rb-switcher-body').children[1];
  assert.deepEqual(files.children.map(row => row.attributes.get('aria-label')).filter(Boolean), ['console [one.sqlite]', 'console [two.sqlite]', 'plain.sql']);
  workbench.windowListeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopImmediatePropagation() {} });
  for (const resource of [two, file]) { settings.activeEditor = { resource }; settings.activeTextEditorControl = control(resource); for (const listener of listeners) listener(); }
  await workbench.commands.executeCommand('rocketbrain.desktop.homeRecentLocations');
  assert.deepEqual(descendants(workbench.root.querySelector('.rb-home-popup-backdrop')).filter(element => element.className === 'rb-project-recent-name').map(element => element.textContent), ['console [two.sqlite]', 'console [one.sqlite]']);
});
