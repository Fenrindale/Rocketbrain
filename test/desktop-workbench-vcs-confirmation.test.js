'use strict';

// Version Control > Confirmation as recorded in IntelliJ IDEA and DataGrip 2026.3 (orig-idea/settings-vcs-confirmation-0266.json,
// orig-dg/settings-vcs-confirmation-0266.json; the lists in orig-dg/settings-vcs-confirmation-*-list-0266.png).

const assert = require('node:assert/strict');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const flush = () => new Promise(resolve => setImmediate(resolve));

const open = async (mode, stored = {}) => {
  const writes = [], values = new Map(Object.entries(stored)), known = new Map([['scm.diffDecorations', 'all'], ['rocketbrain.vcs.confirm.created', 'ask'], ['rocketbrain.vcs.confirm.createdOutside', false], ['rocketbrain.vcs.confirm.deleted', 'ask'], ['rocketbrain.vcs.confirm.update', true], ['rocketbrain.vcs.confirm.dropCommits', true], ['rocketbrain.vcs.confirm.patch', 'ask'], ['rocketbrain.vcs.history.limit', true], ['rocketbrain.vcs.history.rows', 1000]]);
  const configurationService = {
    keys: () => ({ default: [...known.keys()] }),
    inspect: key => ({ defaultValue: known.get(key), userValue: values.get(key), value: values.has(key) ? values.get(key) : known.get(key) }),
    getValue: key => values.has(key) ? values.get(key) : known.get(key),
    async updateValue(key, value, ...rest) { writes.push([key, value, ...rest]); if (value === undefined) values.delete(key); else values.set(key, value); },
  };
  const workbench = createWorkbench(mode, false, 1, [], { configurationService });
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: `vcs-confirmation-${mode === 'intellij' ? 'java' : 'datagrip'}` });
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const all = () => descendants(workbench.root.querySelector('.rb-settings-backdrop').children[0]);
  const control = label => all().find(element => element.attributes?.get('aria-label') === label && ['input', 'select'].includes(element.tag));
  const button = text => all().find(element => element.tag === 'button' && element.textContent === text);
  const headings = () => all().filter(element => element.className === 'rb-settings-section-heading').map(element => element.textContent);
  const click = label => { const box = control(label); box.checked = !box.checked; box.listeners.get('change')(); };
  const apply = async () => { button('Apply').click(); await flush(); await flush(); };
  return { all, control, button, headings, click, apply, writes };
};

const gutter = 'Highlight modified lines in the gutter';
const stripe = 'Highlight modified lines in error stripe on the scrollbar';
// The rows that do something. The others show what the originals have and cannot be changed.
const usable = new Set(['When files are created:', 'When files are deleted:', 'When patch is created:', 'History rows', 'Update', 'Ask for confirmation to drop commits', 'Limit history to']);

test('Confirmation has the originals\' groups, lists and rows, with the question about new files and the two gutter boxes on', async () => {
  for (const mode of ['intellij', 'datagrip']) {
    const page = await open(mode);
    assert.deepEqual(page.headings(), ['Confirmation', 'Changes', 'Gutter']);
    assert.deepEqual(page.control('When files are created:').children.map(option => option.textContent), ['Ask', 'Do not add', 'Add silently']);
    assert.deepEqual(page.control('When files are deleted:').children.map(option => option.textContent), ['Ask', 'Do not remove', 'Remove silently']);
    assert.deepEqual(page.control('When patch is created:').children.map(option => option.textContent), ['Ask', 'Do nothing', 'Show in Explorer']);
    const outside = 'Apply to files created outside Rocketbrain';
    for (const [label, value] of [['When files are created:', 'ask'], ['When files are deleted:', 'ask'], ['When patch is created:', 'ask'],
      ['Minutes between checks', '60'], ['Days a file stays highlighted', '31'], ['History rows', '1000']]) {
      assert.equal(String(page.control(label).value), value, label); assert.equal(Boolean(page.control(label).disabled), !usable.has(label), label);
    }
    for (const [label, checked] of [[outside, false], ['Update', true], ['Ask for confirmation to drop commits', true],
      ['Check for conflicts with the server every', false], ['Highlight files changed in the last', false],
      ['Highlight directories that contain modified files in the Project tree', false], ['Restore workspace when switching branches', true],
      ['Limit history to', true], ['Highlight lines with whitespace-only modifications with a different color', true]]) {
      assert.equal(page.control(label).checked, checked, label); assert.equal(page.control(label).disabled, !usable.has(label), label);
    }
    assert.equal(page.control(gutter).checked, true); assert.equal(page.control(gutter).disabled, false);
    assert.equal(page.control(stripe).checked, true); assert.equal(page.control(stripe).disabled, false);
  }
});

test('files of other programs count only while new files are added without a question', async () => {
  const page = await open('intellij'), outside = 'Apply to files created outside Rocketbrain', choose = (label, value) => { const list = page.control(label); list.value = value; list.listeners.get('change')(); };
  choose('When files are created:', 'none'); assert.equal(page.control(outside).disabled, true); choose('When files are created:', 'silent'); assert.equal(page.control(outside).disabled, false); page.click(outside); choose('When files are deleted:', 'none'); assert.equal(page.writes.length, 0);
  await page.apply(); assert.deepEqual(page.writes.map(([key, value]) => [key, value]).sort(), [['rocketbrain.vcs.confirm.created', 'silent'], ['rocketbrain.vcs.confirm.createdOutside', true], ['rocketbrain.vcs.confirm.deleted', 'none']]);
  const saved = await open('datagrip', { 'rocketbrain.vcs.confirm.created': 'silent', 'rocketbrain.vcs.confirm.createdOutside': true }); assert.deepEqual([saved.control(outside).checked, saved.control(outside).disabled], [true, false]);
});

test('the gutter boxes stage the editor\'s change marks: gutter alone, then none', async () => {
  const page = await open('intellij');
  page.click(stripe);
  assert.equal(page.writes.length, 0, 'the boxes are staged');
  await page.apply();
  assert.deepEqual(page.writes.map(([key, value]) => [key, value]), [['scm.diffDecorations', 'gutter']]);

  const off = await open('datagrip');
  off.click(gutter);
  assert.equal(off.control(stripe).disabled, true, 'the error stripe box waits for the gutter box');
  await off.apply();
  assert.deepEqual(off.writes.map(([key, value]) => [key, value]), [['scm.diffDecorations', 'none']]);
});

test('saved change marks open on their boxes, and checking the gutter box again brings both back', async () => {
  const none = await open('intellij', { 'scm.diffDecorations': 'none' });
  assert.equal(none.control(gutter).checked, false);
  assert.equal(none.control(stripe).checked, true, 'a clear gutter box shows what checking it gives');
  assert.equal(none.control(stripe).disabled, true);
  none.click(gutter);
  assert.equal(none.control(stripe).disabled, false);
  await none.apply();
  assert.deepEqual(none.writes.map(([key, value]) => [key, value]), [['scm.diffDecorations', 'all']]);

  const gutterOnly = await open('datagrip', { 'scm.diffDecorations': 'gutter' });
  assert.equal(gutterOnly.control(gutter).checked, true);
  assert.equal(gutterOnly.control(stripe).checked, false);
  gutterOnly.click(stripe);
  await gutterOnly.apply();
  assert.deepEqual(gutterOnly.writes.map(([key, value]) => [key, value]), [['scm.diffDecorations', 'all']]);
});
