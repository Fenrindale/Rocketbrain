'use strict';

// Quick Documentation of a SQLite data source (docs/desktop-04380-data-source-documentation.md).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { setImmediate: flush } = require('node:timers/promises');
const test = require('node:test');
const { sourceDocumentation } = require('../src/db/source-documentation');
const { createSqliteProfileTree } = require('../src/db/sqlite-profile-tree');
const { openSqliteConnection } = require('../src/db/live/sqlite-connection');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const objects = (kind, count) => Array.from({ length: count }, (_, at) => ({ name: `${kind} ${at}`, kind }));
const many = count => Array.from({ length: count }, (_, at) => ({ name: `n${at}` }));
// The shape of the SQLite file DataGrip 2026.3 described: one schema, tables, views and a virtual table, and Server Objects.
const outline = { schemas: [{ name: 'main', objects: [...objects('table', 23), ...objects('view', 2), ...objects('virtual table', 1)] }],
  server: { collations: many(3), modules: many(9), routines: many(200) } };

test('the documentation names the data source and counts its objects in the order of the original', () => {
  const found = sourceDocumentation({ title: 'second.sqlite', dialect: 'SQLite', product: 'SQLite', version: '3.51.1',
    caseSensitivity: 'plain=mixed, delimited=mixed', driver: 'node:sqlite (Node.js 24.0.0)', outline });
  assert.deepEqual(found.rows, [['Dialect', 'SQLite'], null, ['DBMS', 'SQLite (ver. 3.51.1)'], ['Case sensitivity', 'plain=mixed, delimited=mixed'],
    ['Driver', 'node:sqlite (Node.js 24.0.0)']]);
  assert.deepEqual(found.contents, ['1 schema', '23 tables', '2 views', '9 modules', '200 routines', '1 virtual table', '3 collations']);
  // A kind with none is left out, and what is not known is not named.
  const bare = sourceDocumentation({ title: 'x', dialect: 'SQLite', outline: { schemas: [{ name: 'main', objects: objects('materialized view', 2) }] } });
  assert.deepEqual(bare.rows, [['Dialect', 'SQLite'], null]);
  assert.deepEqual(bare.contents, ['1 schema', '2 materialized views']);
});

test('a saved SQLite file tells its documentation from what its rows read', async () => {
  const vscode = { TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 }, workspace: { isTrusted: true },
    TreeItem: class { constructor(label, state) { this.label = label; this.collapsibleState = state; } }, ThemeIcon: class { constructor(id) { this.id = id; } } };
  let reads = 0;
  const tree = createSqliteProfileTree(vscode, { adapter: { list: () => [{ id: 'a', revision: 1, profile: { name: 'local.sqlite', file: 'D:\\q\\local.sqlite' } }] },
    read: async () => { reads++; return outline; }, about: async file => (assert.equal(file, 'D:\\q\\local.sqlite'), { version: '3.50.4', node: '24.1.0' }) });
  const found = await tree.documentation('a');
  assert.equal(found.title, 'local.sqlite');
  assert.deepEqual(found.rows.slice(2), [['DBMS', 'SQLite (ver. 3.50.4)'], ['Case sensitivity', 'plain=mixed, delimited=mixed'], ['Driver', 'node:sqlite (Node.js 24.1.0)']]);
  assert.equal(found.contents[1], '23 tables');
  // The outline the rows read is used again.
  await tree.documentation('a');
  assert.equal(reads, 1);
  assert.equal(await tree.documentation('gone'), undefined);
});

test('the SQLite worker tells its SQLite version and the Node.js that runs it', async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-about-')), file = path.join(folder, 'about.sqlite');
  const connection = await openSqliteConnection({ file });
  try {
    const about = await connection.about();
    assert.match(about.version, /^\d+\.\d+\.\d+/u);
    assert.equal(about.node, process.versions.node);
  } finally { await connection.close(); fs.rmSync(folder, { recursive: true, force: true }); }
});

test('Ctrl+Q shows the documentation below the focused row with a More menu, and again opens the Documentation tool window', async () => {
  const pages = [];
  const told = { title: 'second.sqlite', rows: [['Dialect', 'SQLite'], null, ['DBMS', 'SQLite (ver. 3.51.1)']], contents: ['1 schema', '23 tables'] };
  const workbench = createWorkbench('datagrip', false, 1, [], { externalCommands: {
    'rocketbrain.db.sourceDocumentation': () => told, 'rocketbrain.sql.documentationPage': page => { pages.push(page); return true; } } });
  await flush();
  const document = workbench.root.ownerDocument, row = document.createElement('div');
  row.className = 'monaco-list-row focused'; row.isConnected = true;
  // The made-up elements are all 900 high; a taller window leaves room below the row.
  document.defaultView.innerHeight = 2000;
  const list = { closest: selector => selector === '.monaco-list' ? { querySelector: () => row } : null };
  document.activeElement = list;
  const text = element => element.textContent ?? element.children.map(text).join('');
  const popup = () => workbench.root.children.find(child => child.className === 'rb-source-doc');
  await workbench.commands.executeCommand('rocketbrain.desktop.sourceDocumentation'); await flush();
  assert.equal(popup().attributes.get('aria-label'), 'Documentation: second.sqlite');
  const [body, more] = popup().children;
  assert.deepEqual(body.children.map(text), ['Dialect: SQLite', '', 'DBMS: SQLite (ver. 3.51.1)', '', 'Contents:', '1 schema23 tables']);
  // Below the row, at its left.
  assert.deepEqual([popup().style.left, popup().style.top], ['8px', '74px']);
  more.click();
  const menu = workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  const rows = menu.children.filter(child => child.tag === 'button');
  assert.deepEqual(rows.map(item => [item.textContent, item.disabled]), [['Open in Documentation Tool Window', false],
    ['Show Documentation Popup First', true], ['Show on Mouse Move', true], ['Adjust Font Size…', true], ['Back', true], ['Forward', true]]);
  rows[0].click(); await flush();
  assert.equal(popup(), undefined);
  assert.deepEqual(JSON.parse(JSON.stringify(pages)), [{ key: 'second.sqlite', label: 'second.sqlite', text: 'Dialect: SQLite\n\nDBMS: SQLite (ver. 3.51.1)\n\nContents:\n  1 schema\n  23 tables' }]);
  // Ctrl+Q on the same row while the popup is up opens the tool window. The menu had the focus; the tree gets it back.
  document.activeElement = list;
  await workbench.commands.executeCommand('rocketbrain.desktop.sourceDocumentation'); await flush();
  assert.ok(popup());
  await workbench.commands.executeCommand('rocketbrain.desktop.sourceDocumentation'); await flush();
  assert.equal(popup(), undefined);
  assert.equal(pages.length, 2);
  workbench.dispose();
});
