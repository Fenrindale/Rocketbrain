'use strict';

// Appearance & Behavior > Required Plugins, Trusted Locations, Path Variables and Presentation Assistant as recorded in DataGrip and
// IntelliJ IDEA 2026.3 (orig-dg/settings-*-0274.png and .json, orig-idea the same, and orig-dg/trusted-locations-new-0274 for New Trusted
// Location). Rocketbrain has no required plugins, path variables or action popup, so those rows are disabled; Trusted Locations lists the
// folders workspace trust trusts and saves the changed list on Apply.

const assert = require('node:assert/strict');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const flush = () => new Promise(resolve => setImmediate(resolve));

const open = async (page, { mode = 'datagrip', trusted = [], picked } = {}) => {
  const saved = [];
  let list = trusted.map(fsPath => ({ scheme: 'file', fsPath }));
  const trustService = {
    getTrustedUris: () => list,
    async setTrustedUris(uris) { saved.push(Array.from(uris, uri => uri.fsPath)); list = uris; },
    async setUrisTrust() {}, async getUriTrustInfo(uri) { return { uri, trusted: false }; },
  };
  const fileDialogService = { async showOpenDialog(options) { saved.push(['browse', options.canSelectFolders === true, options.canSelectFiles === true]); return picked && [{ fsPath: picked }]; } };
  const configurationService = { keys: () => ({ default: [] }), inspect: () => ({}), async updateValue() {} };
  const workbench = createWorkbench(mode, false, 1, [], { configurationService, trustService, fileDialogService });
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page });
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const all = () => descendants(workbench.root.querySelector('.rb-settings-backdrop').children[0]);
  const everywhere = () => descendants(workbench.root);
  const of = className => all().filter(element => element.className.split(/\s+/).includes(className));
  const rows = () => of('rb-trust-row').map(row => (row.attributes.get('aria-selected') === 'true' ? '> ' : '') + row.textContent);
  const tool = name => all().find(element => element.tag === 'button' && element.attributes.get('aria-label') === name);
  const tools = () => Object.fromEntries(['Add', 'Remove', 'Up', 'Down'].map(name => [name, !tool(name).disabled]));
  let pressed = 0;
  const pick = index => { of('rb-trust-row')[index].listeners.get('mousedown')({ preventDefault() { pressed++; } }); };
  const focused = () => of('rb-settings-heading')[0].ownerDocument.activeElement;
  const dialog = () => everywhere().find(element => element.className.includes('rb-trust-dialog'));
  const inDialog = className => descendants(dialog()).find(element => element.className.split(/\s+/).includes(className));
  const type = text => { inDialog('rb-trust-path').value = text; };
  const key = (target, init) => target.listeners.get('keydown')({ preventDefault() {}, stopPropagation() {}, target, ...init });
  const button = text => all().find(element => element.tag === 'button' && element.textContent === text);
  const apply = async () => { button('Apply').click(); await flush(); await flush(); };
  return { all, of, rows, tool, tools, pick, dialog, inDialog, type, key, button, apply, saved, focused, pressed: () => pressed };
};

test('Trusted Locations lists the trusted folders and turns on Remove, Up and Down by the selected row', async () => {
  const page = await open('trusted-locations', { trusted: ['D:\\Projects\\shop', 'D:\\Projects\\billing', 'D:\\Projects\\docs'] });
  assert.equal(page.of('rb-settings-heading')[0].textContent, 'Appearance & Behavior › Trusted Locations');
  assert.deepEqual(page.rows(), ['D:\\Projects\\shop', 'D:\\Projects\\billing', 'D:\\Projects\\docs']);
  assert.deepEqual(page.tools(), { Add: true, Remove: false, Up: false, Down: false });
  page.pick(0);
  assert.deepEqual(page.tools(), { Add: true, Remove: true, Up: false, Down: true });
  page.pick(2);
  assert.deepEqual(page.tools(), { Add: true, Remove: true, Up: true, Down: false });
  assert.equal(page.pressed(), 2, 'a press on a row does not move the focus itself');
  assert.equal(page.focused() === page.of('rb-trust-list')[0], true, 'the list keeps the focus after a row is picked');
  page.key(page.of('rb-trust-list')[0], { key: 'ArrowUp' });
  assert.deepEqual(page.rows(), ['D:\\Projects\\shop', '> D:\\Projects\\billing', 'D:\\Projects\\docs']);
  assert.equal(page.button('Apply').disabled, true, 'moving the selection changes nothing');
});

test('Up, Down and Remove change the list, and Apply saves it through workspace trust', async () => {
  const page = await open('trusted-locations', { trusted: ['D:\\Projects\\shop', 'D:\\Projects\\billing', 'D:\\Projects\\docs'] });
  page.pick(1); page.tool('Up').click();
  assert.deepEqual(page.rows(), ['> D:\\Projects\\billing', 'D:\\Projects\\shop', 'D:\\Projects\\docs']);
  assert.equal(page.button('Apply').disabled, false);
  page.tool('Down').click(); page.tool('Down').click();
  assert.deepEqual(page.rows(), ['D:\\Projects\\shop', 'D:\\Projects\\docs', '> D:\\Projects\\billing']);
  page.tool('Remove').click();
  assert.deepEqual(page.rows(), ['D:\\Projects\\shop', '> D:\\Projects\\docs']);
  page.key(page.of('rb-trust-list')[0], { key: 'Delete' });
  assert.deepEqual(page.rows(), ['> D:\\Projects\\shop']);
  assert.deepEqual(page.saved, [], 'nothing is saved before Apply');
  await page.apply();
  assert.deepEqual(page.saved, [['D:\\Projects\\shop']]);
  assert.equal(page.button('Apply').disabled, true);
});

test('a drive letter Code OSS keeps in lower case is written in upper case', async () => {
  const page = await open('trusted-locations', { trusted: ['d:\\Projects\\shop', '\\\\server\\share'] });
  assert.deepEqual(page.rows(), ['D:\\Projects\\shop', '\\\\server\\share']);
  assert.equal(page.button('Apply').disabled, true);
});

test('putting the list back as it was leaves nothing to apply, and Revert changes drops the changes', async () => {
  const page = await open('trusted-locations', { trusted: ['D:\\Projects\\shop', 'D:\\Projects\\billing'] });
  page.pick(1); page.tool('Up').click();
  assert.equal(page.button('Apply').disabled, false);
  page.tool('Down').click();
  assert.equal(page.button('Apply').disabled, true, 'the list is the saved one again');
  page.pick(0); page.tool('Remove').click();
  assert.deepEqual(page.rows(), ['> D:\\Projects\\billing']);
  page.button('Revert changes').click();
  assert.deepEqual(page.rows(), ['D:\\Projects\\shop', 'D:\\Projects\\billing']);
  assert.equal(page.button('Apply').disabled, true);
});

test('New Trusted Location adds a full local path once, browses for a folder and closes on Escape', async () => {
  const page = await open('trusted-locations', { mode: 'intellij', trusted: ['D:\\Projects\\shop'], picked: 'E:\\Work\\api' });
  page.tool('Add').click();
  assert.equal(page.dialog().attributes.get('aria-label'), 'New Trusted Location');
  assert.equal(page.inDialog('rb-trust-browse').title, 'Browse… (Shift+Enter)');
  page.type('relative\\folder'); page.inDialog('rb-trust-browse').focus(); page.inDialog('rb-trust-ok').click();
  assert.equal(page.inDialog('rb-trust-status').textContent, 'Enter the full path of a local folder.');
  assert.equal(page.focused() === page.inDialog('rb-trust-path'), true, 'a refused path keeps the focus in the field');
  page.type('d:\\projects\\SHOP'); page.inDialog('rb-trust-ok').click();
  assert.equal(page.inDialog('rb-trust-status').textContent, 'This folder is already trusted.');
  page.inDialog('rb-trust-browse').click(); await flush();
  assert.deepEqual(page.saved, [['browse', true, false]]);
  assert.equal(page.inDialog('rb-trust-path').value, 'E:\\Work\\api');
  page.key(page.dialog(), { key: 'Enter', target: page.inDialog('rb-trust-path') });
  assert.equal(page.dialog() === undefined, true, 'Enter in the path adds it');
  assert.deepEqual(page.rows(), ['D:\\Projects\\shop', '> E:\\Work\\api']);
  page.tool('Add').click(); page.type('F:\\Other');
  page.key(page.dialog(), { key: 'Escape' });
  assert.equal(page.dialog() === undefined, true, 'Escape closes only New Trusted Location');
  assert.equal(page.button('Apply') !== undefined, true, 'the Settings dialog stays open');
  assert.deepEqual(page.rows(), ['D:\\Projects\\shop', '> E:\\Work\\api']);
  page.key(page.of('rb-trust-list')[0], { key: 'Insert', altKey: true });
  assert.equal(page.dialog() !== undefined, true, 'Alt+Insert opens New Trusted Location');
  page.inDialog('rb-trust-cancel').click();
  await page.apply();
  assert.deepEqual(page.saved.at(-1), ['D:\\Projects\\shop', 'E:\\Work\\api']);
});

test('Required Plugins and Path Variables keep an empty, disabled list in both modes', async () => {
  for (const mode of ['datagrip', 'intellij']) {
    const plugins = await open('required-plugins', { mode });
    assert.deepEqual(plugins.of('rb-appearance-intro').map(line => line.textContent),
      ['List the plugins this project relies on.', 'Rocketbrain lets you know when one of them is missing or out of date.']);
    assert.deepEqual(['Add', 'Remove', 'Edit'].map(name => plugins.tool(name).disabled), [true, true, true]);
    assert.equal(plugins.of('rb-appearance-list')[0].children.length, 0);
    assert.equal(plugins.of('rb-appearance-empty')[0].textContent, 'Nothing to show');
    assert.equal(plugins.of('rb-appearance-page')[0].dataset.mode, mode === 'intellij' ? 'java' : 'database');
    const variables = await open('path-variables', { mode });
    assert.deepEqual(variables.of('rb-appearance-column').map(column => column.textContent), ['Name', 'Value']);
    assert.equal(variables.of('rb-appearance-list')[0].children.length, 0, 'no variables of this computer are shown');
    assert.equal(variables.of('rb-appearance-field')[0].disabled, true);
    assert.equal(variables.of('rb-appearance-name')[0].textContent, 'Ignored Variables:');
  }
});

test('Presentation Assistant shows the recorded values, every control disabled', async () => {
  for (const mode of ['datagrip', 'intellij']) {
    const page = await open('presentation-assistant', { mode });
    const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
    const controls = descendants(page.of('rb-dbmisc-presentation')[0]).filter(element => element.tag === 'select' || element.tag === 'input');
    assert.deepEqual(controls.map(control => [control.attributes.get('aria-label'), control.tag === 'select'
      ? control.children.map(option => option.textContent).join() : control.type === 'checkbox' ? control.checked : control.value, control.disabled]), [
      [undefined, false, true],
      ['Popup size:', 'Medium', true], ['Display for:', '4', true], ['Position:', 'Bottom Center', true],
      ['Main:', 'Windows', true], ['Main keymap label', 'Win/Linux', true], [undefined, false, true],
      ['Additional keymap', 'macOS', true], ['Additional keymap label', 'macOS', true],
    ]);
    assert.deepEqual(page.of('rb-dbmisc-label').map(label => label.textContent), ['Show action names and shortcuts in popup', 'Additional:']);
    assert.equal(page.of('rb-dbmisc-text')[0].textContent, 'seconds');
  }
});
