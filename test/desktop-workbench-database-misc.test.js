'use strict';

// Database > Database Explorer, AI Tools, SQL Dialects, SQL Resolution Scopes and Other as recorded in DataGrip 2026.3
// (orig-dg/settings-db-explorer-0258.png and .json, orig-dg/settings-*-0271.png and .json): a row without a Rocketbrain option shows
// DataGrip's value, disabled; the color boxes of Database Explorer set where data source colors show (docs/desktop-03510-data-source-colors.md),
// and the SQL Resolution Scopes table lists Rocketbrain's own rules.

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
return { databaseExplorerRows, databaseOtherRows, databaseAiToolsRows, databaseDialectRows, databaseScopeRows, csvSample };`)();

const open = async (page, values = {}) => {
  const writes = [];
  const configurationService = { keys: () => ({ default: [] }), inspect: key => key in values ? { value: values[key], userValue: values[key] } : {}, getValue: () => undefined,
    async updateValue(...args) { writes.push(args); } };
  const workbench = createWorkbench('datagrip', false, 1, [], { configurationService });
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page });
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const all = () => descendants(workbench.root.querySelector('.rb-settings-backdrop').children[0]);
  const of = className => all().filter(element => element.className.split(/\s+/).includes(className));
  const boxes = () => of('rb-dbmisc-box').map(label => [label.children[1].textContent, label.children[0].checked, label.children[0].disabled]);
  const button = text => all().find(element => element.tag === 'button' && element.textContent === text);
  const selects = () => all().filter(element => element.tag === 'select').map(select => [select.attributes.get('aria-label'), select.children.map(option => option.textContent).join(), select.disabled]);
  return { all, of, boxes, button, selects, writes };
};

test('the two pages list DataGrip\'s rows from the top of the page area', () => {
  assert.deepEqual(pages.databaseExplorerRows.map(row => row.kind), ['heading', 'box', 'heading', 'box', 'comment', 'box', 'box', 'box', 'box']);
  assert.deepEqual(pages.databaseOtherRows.filter(row => row.kind === 'heading').map(row => row.text),
    ['Modify Object', 'Refactoring', 'DDL Mappings', 'Code Generation', 'Virtual Foreign Keys', 'SQL Resolution', 'Editor']);
  for (const rows of [pages.databaseExplorerRows, pages.databaseOtherRows])
    assert.deepEqual(rows.map(row => row.top), [...rows.map(row => row.top)].sort((a, b) => a - b));
});

test('Database Explorer shows the filter and color boxes with DataGrip\'s values; the color boxes but Editor backgrounds are settings', async () => {
  const colors = ['show', 'databaseExplorer', 'editorTabs', 'editorToolbars'].map(name => `rocketbrain.database.colors.${name}`);
  const page = await open('database-explorer', Object.fromEntries(colors.map(key => [key, true])));
  assert.equal(page.all().find(element => element.className === 'rb-settings-heading').textContent, 'Database › Database Explorer');
  assert.deepEqual(page.of('rb-dbmisc-heading-text').map(item => item.textContent), ['Filter', 'Colors']);
  assert.deepEqual(page.boxes(), [['Remember whether the filter is ON', true, true], ['Show database colors', true, false],
    ['Database Explorer', true, false], ['Editor tab headers', true, false], ['Editor backgrounds', false, true], ['Editor toolbars', true, false]]);
  assert.equal(page.of('rb-dbmisc-comment').length, 1);
  assert.equal(page.button('Apply').disabled, true);
  const tabs = page.of('rb-dbmisc-box')[3].children[0];
  tabs.checked = false; tabs.listeners.get('change')();
  page.button('Apply').click(); await flush();
  assert.deepEqual(page.writes.map(write => write.slice(0, 2)), [['rocketbrain.database.colors.editorTabs', false]]);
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

test('AI Tools shows the five permissions at Ask every time, each with its line, all disabled', async () => {
  const page = await open('database-ai-tools');
  assert.equal(page.all().find(element => element.className === 'rb-settings-heading').textContent, 'Database › AI Tools');
  assert.deepEqual(page.of('rb-dbmisc-heading-text').map(item => item.textContent), ['Permissions']);
  assert.deepEqual(page.selects(), ['Read database schemas', 'Introspect unselected database schemas', 'Modify database schemas',
    'Read database data', 'Modify database data'].map(name => [name, 'Ask every time', true]));
  assert.equal(page.of('rb-dbmisc-comment').length, 6);
  assert.equal(page.button('Apply').disabled, true);
});

test('SQL Dialects shows both dialects at <None> and an empty Path | SQL Dialect table with its tools off', async () => {
  const page = await open('database-sql-dialects');
  assert.deepEqual(page.selects(), [['Global SQL Dialect:', '<None>', true], ['Project SQL Dialect:', '<None>', true]]);
  assert.deepEqual(page.of('rb-dbmisc-tool').map(tool => [tool.attributes.get('aria-label'), tool.disabled]), [['Add', true], ['Remove', true], ['Edit', true]]);
  assert.deepEqual(page.of('rb-dbmisc-column').map(item => item.textContent), ['Path', 'SQL Dialect']);
  assert.deepEqual(page.of('rb-dbmisc-row'), []);
  assert.deepEqual(page.of('rb-dbmisc-empty').map(item => item.textContent), ['New Mapping Alt+Insert']);
});

test('SQL Resolution Scopes lists Rocketbrain\'s scope rules as Path | Resolution Scope rows, read only', async () => {
  const empty = await open('database-sql-resolution-scopes');
  assert.deepEqual(empty.selects(), [['Project mapping:', '<Default>', true]]);
  assert.deepEqual(empty.of('rb-dbmisc-column').map(item => item.textContent), ['Path', 'Resolution Scope']);
  assert.deepEqual(empty.of('rb-dbmisc-empty').map(item => item.textContent), ['New Mapping Alt+Insert']);
  const rules = [{ source: 'sql/', ddl: 'schema/shop.sql', database: 'shop', dialect: 'mysql' }, { source: 'reports/daily.sql', ddl: 'schema/stats.sql', database: 'stats' },
    { source: 'bad.sql', database: 'no ddl' }];
  const page = await open('database-sql-resolution-scopes', { 'rocketbrain.sql.analysis.resolutionScopes': rules });
  assert.deepEqual(page.of('rb-dbmisc-row').map(row => row.children.map(cell => cell.textContent)),
    [['sql/', 'shop · schema/shop.sql'], ['reports/daily.sql', 'stats · schema/stats.sql']]);
  assert.deepEqual(page.of('rb-dbmisc-empty'), []);
  assert.deepEqual(page.of('rb-dbmisc-tool').map(tool => tool.disabled), [true, true, true]);
  assert.deepEqual(page.writes, []);
  assert.deepEqual(pages.databaseScopeRows('not a list').find(row => row.kind === 'table').rows, []);
});

test('CSV Formats shows DataGrip\'s four formats with CSV selected, its settings disabled and a preview of Rocketbrain\'s sample', async () => {
  const page = await open('database-csv-formats');
  assert.equal(page.all().find(element => element.className === 'rb-settings-heading').textContent, 'Database › CSV Formats');
  const lists = page.of('rb-csv-list');
  assert.deepEqual(lists.map(list => list.attributes.get('aria-label')), ['Formats:', 'Quotation:']);
  assert.deepEqual(lists[0].children.map(row => [row.children.map(cell => cell.textContent).join(''), row.attributes.get('aria-selected')]),
    [['CSV', 'true'], ['TSV', 'false'], ['Pipe-separated', 'false'], ['Semicolon-separated', 'false']]);
  assert.deepEqual(lists[1].children.map(row => row.children.map(cell => cell.textContent)), [['"', '"', 'Escape: duplicate'], ["'", "'", 'Escape: duplicate']]);
  assert.deepEqual(page.of('rb-csv-tool').map(tool => [tool.attributes.get('aria-label'), tool.disabled]),
    [['Add Format', true], ['Remove Format', true], ['Copy Format', true], ['Up', true], ['Down', true], ['Add', true], ['Remove', true], ['Up', true], ['Down', true]]);
  assert.deepEqual(page.selects(), [['Value separator:', 'Comma', true], ['Row separator:', 'Newline', true], ['Null value text:', 'Empty string', true],
    ['Quote values:', 'When needed', true]]);
  assert.deepEqual(page.of('rb-csv-box').map(label => [label.children[1].textContent, label.children[0].checked, label.children[0].disabled]),
    [['Trim whitespaces', false, true], ['First row is header', false, true], ['First column is header', false, true]]);
  assert.equal(page.of('rb-csv-link')[0].disabled, true);
  const lines = page.of('rb-csv-line');
  assert.equal(lines.length, pages.csvSample.length);
  assert.deepEqual(lines[0].children.map(item => item.textContent), ['1', 'order_id,customer,paid,placed_on']);
  const grid = page.of('rb-csv-grid-row');
  assert.deepEqual(grid[0].children.map(item => item.textContent), ['', 'C1', 'C2', 'C3', 'C4']);
  assert.deepEqual(grid[2].children.map(item => item.textContent), ['2', '1', 'Aster Hale', 'true', '2026-03-02']);
  assert.equal(page.button('Apply').disabled, true);
  assert.deepEqual(page.writes, []);
});
