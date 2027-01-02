'use strict';

// Tools > Actions on Save as recorded in DataGrip and IntelliJ IDEA 2026.3: orig-dg/settings-actions-on-save-0244.png, the row
// under the mouse (-hover-0244.png), Configure autosave options… (settings-autosave-link-click-0244.png) and Configure scope…
// (settings-configure-scope-press-0244.png); orig-idea/settings-actions-on-save-0244.png with its -hover- shots.

const assert = require('node:assert/strict');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
const classes = element => typeof element.className === 'string' ? element.className.split(' ') : [];
const open = async ({ mode = 'datagrip', values = new Map(), commands = {}, options = { page: mode === 'datagrip' ? 'actions-on-save-datagrip'
  : 'actions-on-save-java' } } = {}) => {
  // Values made inside the workbench context have that context's objects, so writes are kept as plain JSON.
  const writes = [];
  const defaults = new Map([['editor.formatOnSave', false], ['editor.codeActionsOnSave', {}], ['files.autoSave', 'onWindowChange'],
    ['window.confirmBeforeClose', 'keyboardOnly'], ['editor.detectIndentation', true], ['files.eol', 'auto'],
    ['editor.wordWrapColumn', 120], ['editor.rulers', [120]], ['rocketbrain.actionsOnSave.fileTypes', {}], ['rocketbrain.java.cleanupOnSaveProfile', '']]);
  const configurationService = {
    keys: () => ({ default: [...defaults.keys()] }),
    inspect: key => ({ defaultValue: defaults.get(key), userValue: values.get(key) }),
    getValue: key => values.has(key) ? values.get(key) : defaults.get(key),
    async updateValue(key, value, target) { writes.push(JSON.parse(JSON.stringify([key, value, target]))); values.set(key, value); },
  };
  const workbench = createWorkbench(mode, false, 1, [], { configurationService });
  const run = workbench.commands.executeCommand.bind(workbench.commands); workbench.commands.executeCommand = async (id, ...args) => commands[id] ? commands[id](...args) : run(id, ...args);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', options);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const all = () => descendants(dialog());
  const byClass = name => all().filter(element => classes(element).includes(name));
  const one = name => byClass(name)[0];
  const label = text => all().find(element => element.attributes?.get('aria-label') === text);
  const button = text => all().find(element => element.tag === 'button' && element.textContent === text);
  const rows = () => byClass('rb-aos-row').map(row => {
    const box = descendants(row).find(element => element.tag === 'input');
    const name = descendants(row).find(element => classes(element).includes('rb-aos-name')).textContent;
    const links = byClassIn(row, 'rb-aos-link').map(link => `${link.textContent}${classes(link).includes('rb-aos-list') ? ' v' : ''}`);
    const hint = byClassIn(row, 'rb-aos-hint')[0]?.textContent;
    return [box ? `[${box.checked ? 'x' : ' '}]${box.disabled ? '-' : ''}` : '', name, links.join(' | '), hint ?? '',
      byClassIn(row, 'rb-aos-activated')[0].textContent];
  });
  const byClassIn = (root, name) => descendants(root).filter(element => classes(element).includes(name));
  const toggle = control => { control.checked = !control.checked; control.listeners.get('change')(); };
  const active = () => workbench.root.ownerDocument.activeElement;
  const flush = () => new Promise(resolve => setImmediate(resolve));
  return { workbench, writes, values, all, byClass, one, label, button, rows, toggle, active, flush };
};

test('DataGrip lists Reformat code under Action and Activated On, with the autosave link under the table', async () => {
  const view = await open();
  assert.equal(view.one('rb-settings-heading').textContent, 'Tools › Actions on Save');
  assert.deepEqual(view.byClass('rb-aos-column').map(cell => cell.textContent), ['Action', 'Activated On']);
  assert.deepEqual(view.rows(), [['[ ]', 'Reformat code', 'Configure scope… | All file types v', '', 'Any save']]);
  assert.equal(view.one('rb-aos-table').className.includes('rb-aos-tall'), false);
  assert.equal(view.byClass('rb-aos-hover').length, 1, 'Configure scope… shows while the mouse is over the row');
  assert.notEqual(view.byClass('rb-aos-list')[0].disabled, true);
  assert.equal(view.one('rb-aos-autosave').textContent, 'Configure autosave options…');
  const tree = view.byClass('rb-settings-page');
  const row = tree.find(item => item.attributes.get('aria-label') === 'Tools > Actions on Save');
  assert.equal(row.attributes.get('aria-selected'), 'true');
  assert.equal(tree[tree.indexOf(row) - 1].attributes.get('aria-label'), 'Tools > Build Tools');
});

test('IntelliJ IDEA lists its nine actions with their notes and links', async () => {
  const view = await open({ mode: 'intellij' });
  assert.deepEqual(view.rows(), [
    ['[ ]', 'Reformat code', 'Configure scope… | All file types v', '', 'Any save'],
    ['[ ]', 'Optimize imports', 'All file types v', '', 'Any save'],
    ['[ ]', 'Rearrange code', 'Configure arrangement rules…', '', 'Any save'],
    ['[ ]', 'Run code cleanup', 'Configure inspections… | Project Profile v', 'Fixes what the code cleanup inspections find', 'Any save'],
    ['', 'Run stylelint --fix', 'Enable Stylelint…', 'Stylelint integration disabled', 'Any save'],
    ['', 'Run eslint --fix', 'Enable ESLint…', 'ESLint integration disabled', 'Any save'],
    ['', 'Run Prettier', 'Configure…', 'Prettier integration disabled', 'Any save'],
    ['[ ]-', 'Build project', 'Compiler settings…', 'Not triggered while running/debugging', 'Any save and\nexternal change'],
    ['', 'Update copyright notice', 'Configure…', 'No copyright is configured', 'Any save'],
  ]);
  assert.equal(view.one('rb-aos-table').className.includes('rb-aos-tall'), true);
  assert.deepEqual(view.byClass('rb-aos-link').filter(link => !link.disabled).map(link => link.textContent), ['Configure scope…', 'All file types', 'All file types', 'Configure inspections…', 'Project Profile', 'Compiler settings…']);
});

test('Reformat code and Optimize imports stage the format and import settings, and Apply writes them', async () => {
  const view = await open({ mode: 'intellij', values: new Map([['editor.codeActionsOnSave', { 'source.fixAll': 'explicit' }]]) });
  view.toggle(view.label('Reformat code'));
  view.toggle(view.label('Optimize imports'));
  view.toggle(view.label('Rearrange code'));
  assert.deepEqual(view.writes, [], 'nothing is written before Apply');
  assert.ok(view.one('rb-settings-heading').children.some(child => classes(child).includes('rb-settings-revert-link')));
  view.button('Apply').click();
  await view.flush();
  assert.deepEqual(view.writes, [['editor.formatOnSave', true, 2],
    ['editor.codeActionsOnSave', { 'source.fixAll': 'explicit', 'source.organizeImports': 'always', 'source.rearrangeCode': 'always' }, 2]]);
  assert.equal(view.label('Optimize imports').checked, true);
  view.toggle(view.label('Optimize imports'));
  view.button('OK').click();
  await view.flush();
  assert.deepEqual(view.writes.at(-1), ['editor.codeActionsOnSave', { 'source.fixAll': 'explicit', 'source.rearrangeCode': 'always' }, 2]);
});

test('Optimize imports reads and keeps the older list form of the setting', async () => {
  const view = await open({ mode: 'intellij', values: new Map([['editor.codeActionsOnSave', ['source.organizeImports', 'source.fixAll']]]) });
  assert.equal(view.label('Optimize imports').checked, true);
  view.toggle(view.label('Optimize imports'));
  view.button('Apply').click();
  await view.flush();
  assert.deepEqual(view.writes, [['editor.codeActionsOnSave', ['source.fixAll'], 2]]);
});

test('Configure scope… opens Editor > Code Style on the Formatter tab', async () => {
  const view = await open();
  view.byClass('rb-aos-hover')[0].click();
  assert.equal(view.one('rb-settings-heading').textContent, 'Editor › Code Style');
  const formatter = view.byClass('rb-sql-tab').find(tab => tab.textContent === 'Formatter');
  assert.equal(formatter.attributes.get('aria-selected'), 'true');
  assert.ok(view.active() === formatter);
});

test('Configure autosave options… opens System Settings with focus on its tree row', async () => {
  const view = await open();
  view.one('rb-aos-autosave').click();
  assert.equal(view.one('rb-settings-heading').textContent, 'Appearance & Behavior › System Settings');
  const row = view.byClass('rb-settings-page').find(item => item.attributes.get('aria-label') ===
    'Appearance & Behavior > System Settings');
  assert.ok(view.active() === row);
});

test('opening Settings at the format setting focuses Reformat code', async () => {
  const view = await open({ options: { settingKey: 'editor.formatOnSave' } });
  assert.equal(view.one('rb-settings-heading').textContent, 'Tools › Actions on Save');
  assert.ok(view.active() === view.label('Reformat code'));
});
