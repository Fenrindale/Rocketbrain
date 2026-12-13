'use strict';

// Version Control > Changelists and Shelf as recorded in IntelliJ IDEA and DataGrip 2026.3 (orig-idea/settings-vcs-changelists-0267.json
// with its list in -inactive-list-0267.png, orig-idea/settings-vcs-shelf-0267.json, and the same pages in orig-dg).

const assert = require('node:assert/strict');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const flush = () => new Promise(resolve => setImmediate(resolve));

const open = async (mode, page, stored = {}) => {
  const writes = [], values = new Map(Object.entries(stored)), known = new Map([['rocketbrain.vcs.shelf.removeApplied', false]]);
  const configurationService = {
    keys: () => ({ default: [...known.keys()] }),
    inspect: key => ({ defaultValue: known.get(key), userValue: values.get(key), value: values.has(key) ? values.get(key) : known.get(key) }),
    getValue: key => values.has(key) ? values.get(key) : known.get(key),
    async updateValue(key, value, ...rest) { writes.push([key, value, ...rest]); if (value === undefined) values.delete(key); else values.set(key, value); },
  };
  const workbench = createWorkbench(mode, false, 1, [], { configurationService });
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page });
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const all = () => descendants(workbench.root.querySelector('.rb-settings-backdrop').children[0]);
  const control = label => all().find(element => element.attributes?.get('aria-label') === label && ['input', 'select'].includes(element.tag));
  const button = text => all().find(element => element.tag === 'button' && element.textContent === text);
  const headings = () => all().filter(element => element.className === 'rb-settings-section-heading').map(element => element.textContent);
  const apply = async () => { button('Apply').click(); await flush(); await flush(); };
  return { all, control, button, headings, apply, writes };
};

test('Changelists has the originals\' rows, list and Clear, all with the recorded marks and disabled', async () => {
  for (const mode of ['intellij', 'datagrip']) {
    const page = await open(mode, 'vcs-changelists');
    assert.deepEqual(page.headings(), ['Inactive Changelist', 'Conflicts']);
    for (const [label, checked] of [['Create changelists automatically', false], ['Allow putting changes within one file into different changelists', true],
      ['Highlight files from inactive changelists', false], ['Show dialog on attempt to edit file from inactive changelist', false],
      ['Highlight files with changelist conflicts', true]]) {
      assert.equal(page.control(label).checked, checked, label); assert.equal(page.control(label).disabled, true, label);
    }
    const empty = page.control('When an empty changelist becomes inactive:');
    assert.deepEqual(empty.children.map(option => option.textContent), ['Show options', 'Do nothing', 'Remove silently']);
    assert.equal(empty.value, 'options'); assert.equal(empty.disabled, true);
    assert.ok(page.all().some(element => element.textContent === 'Files with ignored conflicts:'));
    assert.ok(page.all().some(element => element.textContent === 'No ignored files'));
    assert.equal(page.button('Clear').disabled, true);
  }
});

test('Shelf stages Remove successfully applied files from the shelf and keeps the other rows off', async () => {
  for (const mode of ['intellij', 'datagrip']) {
    const page = await open(mode, 'vcs-shelf');
    const remove = page.control('Remove successfully applied files from the shelf');
    assert.equal(remove.checked, false); assert.equal(remove.disabled, false);
    const base = page.control('Shelve base revisions of files under distributed version control systems');
    assert.equal(base.checked, true); assert.equal(base.disabled, true);
    assert.equal(page.button('Change Shelves Location…').disabled, true);
    assert.ok(page.all().some(element => element.textContent === "Shelves are kept with this project's workspace state"));
    remove.checked = true; remove.listeners.get('change')();
    assert.equal(page.writes.length, 0, 'the box is staged');
    await page.apply();
    assert.deepEqual(page.writes.map(([key, value]) => [key, value]), [['rocketbrain.vcs.shelf.removeApplied', true]]);
  }
  const on = await open('intellij', 'vcs-shelf', { 'rocketbrain.vcs.shelf.removeApplied': true });
  assert.equal(on.control('Remove successfully applied files from the shelf').checked, true);
});
