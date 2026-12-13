'use strict';

// Database > Database Explorer and Database > Other as recorded in DataGrip 2026.3 (orig-dg/settings-db-explorer-0258.png and .json,
// orig-dg/settings-other-0271.png and .json): Rocketbrain has none of their options, so every row shows DataGrip's value, disabled.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { transformSync } = require('esbuild');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const flush = () => new Promise(resolve => setImmediate(resolve));
const source = fs.readFileSync(path.join(__dirname, '..', 'desktop', 'workbench', 'rocketbrainDatabaseMiscPages.ts'), 'utf8');
const body = /^\/\/ BEGIN ROCKETBRAIN DATABASE MISC PAGES\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN DATABASE MISC PAGES/m.exec(source)[1];
const pages = new Function(`${transformSync(body.replace(/^export /gm, ''), { loader: 'ts', target: 'es2022' }).code}
return { databaseExplorerRows, databaseOtherRows };`)();

const open = async page => {
  const writes = [];
  const configurationService = { keys: () => ({ default: [] }), inspect: () => ({}), getValue: () => undefined,
    async updateValue(...args) { writes.push(args); } };
  const workbench = createWorkbench('datagrip', false, 1, [], { configurationService });
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page });
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const all = () => descendants(workbench.root.querySelector('.rb-settings-backdrop').children[0]);
  const of = className => all().filter(element => element.className.split(/\s+/).includes(className));
  const boxes = () => of('rb-dbmisc-box').map(label => [label.children[1].textContent, label.children[0].checked, label.children[0].disabled]);
  const button = text => all().find(element => element.tag === 'button' && element.textContent === text);
  return { all, of, boxes, button, writes };
};

test('the two pages list DataGrip\'s rows from the top of the page area', () => {
  assert.deepEqual(pages.databaseExplorerRows.map(row => row.kind), ['heading', 'box', 'heading', 'box', 'comment', 'box', 'box', 'box', 'box']);
  assert.deepEqual(pages.databaseOtherRows.filter(row => row.kind === 'heading').map(row => row.text),
    ['Modify Object', 'Refactoring', 'DDL Mappings', 'Code Generation', 'Virtual Foreign Keys', 'SQL Resolution', 'Editor']);
  for (const rows of [pages.databaseExplorerRows, pages.databaseOtherRows])
    assert.deepEqual(rows.map(row => row.top), [...rows.map(row => row.top)].sort((a, b) => a - b));
});

test('Database Explorer shows the filter and color boxes with DataGrip\'s values, all disabled', async () => {
  const page = await open('database-explorer');
  assert.equal(page.all().find(element => element.className === 'rb-settings-heading').textContent, 'Database › Database Explorer');
  assert.deepEqual(page.of('rb-dbmisc-heading-text').map(item => item.textContent), ['Filter', 'Colors']);
  assert.deepEqual(page.boxes(), [['Remember whether the filter is ON', true, true], ['Show database colors', true, true],
    ['Database Explorer', true, true], ['Editor tab headers', true, true], ['Editor backgrounds', false, true], ['Editor toolbars', true, true]]);
  assert.equal(page.of('rb-dbmisc-comment').length, 1);
  assert.equal(page.button('Apply').disabled, true);
});

test('Other shows its groups, the Beta mark, the two choices, the rule table and the delimiter field, all disabled', async () => {
  const page = await open('database-other');
  assert.equal(page.all().find(element => element.className === 'rb-settings-heading').textContent, 'Database › Other');
  assert.deepEqual(page.boxes(), [['Confirm cancellation for dialogs that modify schema', true, true],
    ['Open Modify, DDL, and Data in a single editor tab', false, true], ['Show preview of valid script when updating source text', true, true],
    ['Suggest dumping DDL for new mappings', true, true]]);
  assert.deepEqual(page.of('rb-dbmisc-badge').map(item => item.textContent), ['Beta']);
  assert.deepEqual(page.all().filter(element => element.tag === 'select').map(select => [select.attributes.get('aria-label'), select.children.map(option => option.textContent), select.disabled]),
    [['Generate context templates:', ['Append to existing console'], true], ['Default resolve mode for consoles:', ['Playground'], true]]);
  assert.deepEqual(page.of('rb-dbmisc-tool').map(tool => [tool.attributes.get('aria-label'), tool.disabled]),
    [['Add rule', true], ['Remove rule', true], ['Check...', true]]);
  assert.deepEqual(page.of('rb-dbmisc-column').map(item => item.textContent), ['Column pattern', 'Target column pattern']);
  assert.deepEqual(page.of('rb-dbmisc-row').map(row => row.children.map(cell => cell.textContent)), [['(.*)_(?i)id', '$1##.(?i)id']]);
  const field = page.all().find(element => element.tag === 'input' && element.attributes.get('aria-label') === 'Statement delimiter:');
  assert.equal(field.disabled, true);
  assert.equal(page.button('Apply').disabled, true);
  assert.deepEqual(page.writes, []);
});
