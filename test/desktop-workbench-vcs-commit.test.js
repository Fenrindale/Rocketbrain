'use strict';

// Version Control > Commit as recorded in IntelliJ IDEA and DataGrip 2026.3 (orig-idea/settings-vcs-commit-0266.png and .json,
// orig-dg/settings-vcs-commit-0266.png, -body-0266.png and -subject-0266.png with their .json).

const assert = require('node:assert/strict');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const flush = () => new Promise(resolve => setImmediate(resolve));
// The Git commit message checks with the desktop defaults: off, 72 for every line, no limit of the first line's own.
const own = name => `rocketbrain.vcs.commit.${name}`;
const defaults = () => new Map([[own('clearMessage'), false], [own('blankLine'), false], [own('showMargin'), true], [own('wrap'), false], [own('severity'), {}],
  ...['reformat', 'rearrange', 'optimizeImports', 'cleanup'].map(name => [own(name), false]), ...['analyze', 'todo', 'afterCommit'].map(name => [own(name), true]), ...['cleanupProfile', 'analyzeProfile', 'todoFilter'].map(name => [own(name), '']),
  ['git.inputValidation', false], ['git.inputValidationLength', 72], ['git.inputValidationSubjectLength', null]]);

const open = async (mode, stored = {}) => {
  const writes = [], values = new Map(Object.entries(stored)), known = defaults();
  const configurationService = {
    keys: () => ({ default: [...known.keys()] }),
    inspect: key => ({ defaultValue: known.get(key), userValue: values.get(key), value: values.has(key) ? values.get(key) : known.get(key) }),
    getValue: key => values.has(key) ? values.get(key) : known.get(key),
    async updateValue(key, value, ...rest) { writes.push([key, value, ...rest]); if (value === undefined) values.delete(key); else values.set(key, value); },
  };
  const workbench = createWorkbench(mode, false, 1, [], { configurationService });
  workbench.commands.registerCommand?.('rocketbrain.gitWindow.request', () => ({ value: {} }));
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'vcs-commit' });
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const all = () => descendants(workbench.root.querySelector('.rb-settings-backdrop').children[0]);
  const rows = () => all().filter(element => element.className === 'rb-commit-row');
  const row = name => rows().find(item => item.children[0].textContent === name);
  const checks = () => all().filter(element => element.className.startsWith('rb-commit-check'))
    .map(label => [label.children[1].textContent, label.children[0].checked, label.children[0].disabled]);
  const options = () => all().find(element => element.className.startsWith('rb-commit-options'));
  const margin = () => options().children.find(element => element.tag === 'input' && element.type === 'number');
  const text = element => element.tag === 'input' ? '' : element.textContent ?? element.children.map(text).join('');
  const select = name => row(name).listeners.get('mousedown')({ target: row(name) });
  const tick = (name, checked) => { const box = row(name).children[1]; box.checked = checked; box.listeners.get('change')(); };
  const button = text => all().find(element => element.tag === 'button' && element.textContent === text);
  const apply = async () => { button('Apply').click(); await flush(); await flush(); };
  const menu = () => descendants(workbench.root).filter(element => /^menuitem/.test(element.attributes?.get('role') ?? '')).map(node => ({ node, name: (text(node) || node.attributes.get('aria-label')).trim() }));
  return { all, rows, row, checks, options, margin, select, tick, button, apply, writes, text, menu };
};

test('Commit has the originals\' inspections, check groups and links; three checks have nothing behind them', async () => {
  const groups = {
    intellij: ['Reformat code', 'Rearrange code', 'Optimize imports', 'Cleanup', 'Check malicious dependencies', 'Update copyright'],
    datagrip: ['Reformat code', 'Cleanup'],
  };
  for (const mode of ['intellij', 'datagrip']) {
    const page = await open(mode);
    assert.deepEqual(page.rows().map(item => [item.children[0].textContent, item.children[1].checked, Boolean(item.children[1].disabled)]),
      [['Blank line between subject and body', false, false], ['Limit body line', false, false], ['Limit subject line', false, false]]);
    assert.equal(page.rows()[0].attributes.get('aria-selected'), 'true');
    assert.deepEqual(page.checks(), [['Clear initial commit message', false, false], ...groups[mode].map(name => [name, false, ['Check malicious dependencies', 'Update copyright'].includes(name)]),
      ['Analyze code', true, false], ['Check TODO', true, false], ['Run Configuration', false, true],
      ['Run advanced checks after a commit is done', true, false]]);
    assert.deepEqual(page.all().filter(element => element.className.startsWith('rb-commit-heading ')).map(element => element.children[0].textContent),
      ['Commit Checks', 'Advanced Commit Checks']);
    assert.deepEqual(page.all().filter(element => element.className.startsWith('rb-settings-link rb-commit-link'))
      .map(element => [element.textContent, element.disabled]),
    [['Choose profile', false], ['Choose profile', false], ['Configure', false], ['Choose configuration', true]]);
    assert.deepEqual(page.options().children.map(page.text), ['Severity:', 'Warning']);
  }
});

test('Limit body line turns the Git commit message checks on with its right margin, and its options follow its box', async () => {
  const page = await open('datagrip');
  page.select('Limit body line');
  assert.deepEqual(page.options().children.map(page.text),
    ['Severity:', 'Warning', 'Right margin:', '', 'Show right margin', 'Wrap when typing reaches right margin']);
  assert.equal(page.margin().value, '72'); assert.equal(page.margin().disabled, true);
  assert.deepEqual(page.checks().slice(1, 3), [['Show right margin', true, true], ['Wrap when typing reaches right margin', false, true]]);
  page.tick('Limit body line', true);
  assert.equal(page.margin().disabled, false);
  assert.deepEqual(page.checks().slice(1, 3), [['Show right margin', true, false], ['Wrap when typing reaches right margin', false, false]]);
  page.margin().value = '100'; page.margin().listeners.get('input')();
  page.margin().value = 'x'; page.margin().listeners.get('input')();
  assert.equal(page.writes.length, 0, 'the changes are staged');
  await page.apply();
  assert.deepEqual(page.writes.map(([key, value]) => [key, value]).sort(),
    [['git.inputValidation', true], ['git.inputValidationLength', 100]]);
  page.tick('Limit body line', false);
  assert.equal(page.margin().disabled, true);
  await page.apply();
  assert.deepEqual(page.writes.at(-1).slice(0, 2), ['git.inputValidation', false]);
});

test('Limit subject line gives the first line a limit of its own and takes it away again', async () => {
  const page = await open('intellij', { 'git.inputValidation': true });
  assert.equal(page.row('Limit body line').children[1].checked, true);
  page.select('Limit subject line');
  assert.deepEqual(page.options().children.map(page.text), ['Severity:', 'Warning', 'Right margin:', '']);
  assert.equal(page.margin().value, '72'); assert.equal(page.margin().disabled, true);
  page.tick('Limit subject line', true);
  assert.equal(page.margin().disabled, false);
  page.margin().value = '50'; page.margin().listeners.get('input')();
  await page.apply();
  assert.deepEqual(page.writes.map(([key, value]) => [key, value]), [['git.inputValidationSubjectLength', 50]]);
  const saved = await open('datagrip', { 'git.inputValidationSubjectLength': 60 });
  assert.equal(saved.row('Limit subject line').children[1].checked, true);
  saved.select('Limit subject line');
  assert.equal(saved.margin().value, '60');
  saved.tick('Limit subject line', false);
  await saved.apply();
  assert.deepEqual(saved.writes.map(([key, value]) => [key, value]), [['git.inputValidationSubjectLength', null]]);
});

test('Clear initial commit message, the blank line, the boxes of the margin and the severities are settings', async () => {
  const page = await open('intellij'), box = name => page.all().find(element => element.className.startsWith('rb-commit-check') && element.children[1].textContent === name).children[0];
  const turn = (name, checked) => { const item = box(name); item.checked = checked; item.listeners.get('change')(); };
  const severity = () => page.options().children[1], choose = title => { severity().click(); const row = page.menu().find(item => item.name === title); assert.ok(row, title); row.node.click(); };
  turn('Clear initial commit message', true);
  assert.equal(severity().disabled, true); page.tick('Blank line between subject and body', true); assert.equal(severity().disabled, false);
  choose('Error'); assert.equal(severity().textContent, 'Error');
  page.select('Limit body line'); assert.equal(severity().textContent, 'Warning'); page.tick('Limit body line', true); turn('Show right margin', false); turn('Wrap when typing reaches right margin', true); choose('Weak Warning');
  assert.equal(page.writes.length, 0, 'the changes are staged'); await page.apply();
  assert.deepEqual(JSON.parse(JSON.stringify(page.writes.map(([key, value]) => [key, value]).sort(([a], [b]) => a.localeCompare(b)))), [['git.inputValidation', true], [own('blankLine'), true], [own('clearMessage'), true],
    [own('severity'), { blank: 'ERROR', body: 'WEAK WARNING' }], [own('showMargin'), false], [own('wrap'), true]]);
  // Warning is not written down.
  choose('Warning'); await page.apply(); assert.deepEqual(JSON.parse(JSON.stringify(page.writes.at(-1).slice(0, 2))), [own('severity'), { blank: 'ERROR' }]);
});
