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

test('Ctrl+Q shows the documentation below the focused row with a More menu, again moves the focus into it, and there opens the Documentation tool window', async () => {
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
    ['Show Documentation Popup First', false], ['Show on Mouse Move', false], ['Adjust Font Size…', false], ['Back', true], ['Forward', true]]);
  assert.deepEqual(rows.slice(1, 3).map(item => item.attributes.get('aria-checked')), ['true', 'true']);
  rows[0].click(); await flush();
  assert.equal(popup(), undefined);
  assert.deepEqual(JSON.parse(JSON.stringify(pages)), [{ key: 'second.sqlite', label: 'second.sqlite', text: 'Dialect: SQLite\n\nDBMS: SQLite (ver. 3.51.1)\n\nContents:\n  1 schema\n  23 tables', found: JSON.parse(JSON.stringify(told)) }]);
  // Ctrl+Q on the same row while the popup is up moves the focus into it, and there it opens the tool window (0.453.0).
  document.activeElement = list;
  await workbench.commands.executeCommand('rocketbrain.desktop.sourceDocumentation'); await flush();
  const shown = popup();
  assert.ok(shown);
  let focused = 0; shown.focus = () => { focused++; document.activeElement = shown; };
  await workbench.commands.executeCommand('rocketbrain.desktop.sourceDocumentation'); await flush();
  assert.deepEqual([popup() === shown, focused, pages.length], [true, 1, 1]);
  workbench.documentListeners.get('keydown')({ key: 'q', code: 'KeyQ', ctrlKey: true, preventDefault() {}, stopPropagation() {} }); await flush();
  assert.equal(popup(), undefined);
  assert.equal(pages.length, 2);
  workbench.dispose();
});

// Quick Documentation of a SQLite table (docs/desktop-04390-table-documentation.md).
const { readPreview, PREVIEW_ROWS } = require('../src/db/sqlite-profile-tree');

test('a table of a saved SQLite file tells where it is and its definition, and reads its first rows or counts them', async () => {
  const vscode = { TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 }, workspace: { isTrusted: true },
    TreeItem: class { constructor(label, state) { this.label = label; this.collapsibleState = state; } }, ThemeIcon: class { constructor(id) { this.id = id; } } };
  const asked = [];
  const tree = createSqliteProfileTree(vscode, { adapter: { list: () => [{ id: 'a', revision: 1, profile: { name: 'local.sqlite', file: 'D:\\q\\local.sqlite' } }] },
    read: async () => outline, definition: async (file, name) => (asked.push(['definition', file, name]), name === 'glow'
      ? { name, kind: 'view', text: 'create view glow as select 1;\n\n' } : { name, kind: 'table', text: 'create table lamp\n(\n    id integer\n);' }),
    preview: async (file, name, options) => (asked.push(['preview', file, name, options]), options.count ? { count: 12 } : { columns: ['id'], rows: [['1']] }) });
  assert.deepEqual(await tree.tableDocumentation('a', 'lamp'), { title: 'lamp', rows: [['Data Source', 'local.sqlite'], ['Schema', 'main'], ['Table', 'lamp']], contents: [],
    code: 'create table lamp\n(\n    id integer\n);', preview: { profileId: 'a', name: 'lamp' } });
  assert.deepEqual(await tree.tablePreview('a', 'lamp'), { columns: ['id'], rows: [['1']] });
  assert.deepEqual(await tree.tablePreview('a', 'lamp', { count: true }), { count: 12 });
  assert.deepEqual(asked, [['definition', 'D:\\q\\local.sqlite', 'lamp'], ['preview', 'D:\\q\\local.sqlite', 'lamp', { count: false }], ['preview', 'D:\\q\\local.sqlite', 'lamp', { count: true }]]);
  // A view keeps its own text, without the empty lines after it.
  const view = await tree.tableDocumentation('a', 'glow');
  assert.deepEqual([view.rows[2], view.code], [['View', 'glow'], 'create view glow as select 1;']);
  assert.equal(await tree.tableDocumentation('gone', 'lamp'), undefined);
  assert.equal(await tree.tablePreview('gone', 'lamp'), undefined);
});

test('Show table preview reads the first ten rows of a SQLite table and counts all of them', async () => {
  const { DatabaseSync } = require('node:sqlite');
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-preview-')), file = path.join(folder, 'preview.sqlite'), db = new DatabaseSync(file);
  db.exec('create table "shelf row" (n integer primary key, label text)');
  for (let at = 1; at <= 12; at++) db.prepare('insert into "shelf row" values (?, ?)').run(at, at === 2 ? null : `box ${at}`);
  db.close();
  try {
    const found = await readPreview(file, 'shelf row');
    assert.equal(PREVIEW_ROWS, 10);
    assert.deepEqual(found.columns, ['n', 'label']);
    assert.equal(found.rows.length, 10);
    assert.deepEqual(found.rows.slice(0, 3), [['1', 'box 1'], ['2', null], ['3', 'box 3']]);
    assert.deepEqual(await readPreview(file, 'shelf row', { count: true }), { count: 12 });
  } finally { fs.rmSync(folder, { recursive: true, force: true }); }
});

test('a table shows its definition and Show table preview, which reads the first rows and then counts them', async () => {
  const asked = [];
  const told = { title: 'big', rows: [['Data Source', 'local.sqlite'], ['Schema', 'main'], ['Table', 'big']], contents: [], code: 'create table big\n(\n    n integer\n);',
    preview: { profileId: 'a', name: 'big' } };
  const workbench = createWorkbench('datagrip', false, 1, [], { externalCommands: { 'rocketbrain.db.sourceDocumentation': () => told,
    'rocketbrain.db.sourceDocumentationPreview': target => (asked.push(JSON.parse(JSON.stringify(target))), target.count ? { count: 1200 } : { columns: ['n', 'label'], rows: [['1', 'row 1'], ['2', null]] }) } });
  await flush();
  const document = workbench.root.ownerDocument, row = document.createElement('div');
  row.className = 'monaco-list-row focused'; row.isConnected = true;
  document.defaultView.innerHeight = 2000;
  document.activeElement = { closest: selector => selector === '.monaco-list' ? { querySelector: () => row } : null };
  const text = element => element.textContent ?? element.children.map(text).join('');
  const popup = () => workbench.root.children.find(child => child.className === 'rb-source-doc');
  await workbench.commands.executeCommand('rocketbrain.desktop.sourceDocumentation'); await flush();
  const [body] = popup().children;
  assert.deepEqual(body.children.map(text), ['Data Source: local.sqlite', 'Schema: main', 'Table: big', '', 'create table big\n(\n    n integer\n);', 'Show table preview']);
  assert.equal(body.children[4].tag, 'pre');
  body.children.at(-1).click(); await flush(); await flush();
  assert.deepEqual(body.children.slice(5).map(text), ['Rows: ?click to count(*)', '', 'First 2 rows:', 'nlabel1row 12null']);
  const grid = body.children.at(-1);
  assert.deepEqual(grid.children.map(line => line.children.map(cell => cell.tag)), [['th', 'th'], ['td', 'td'], ['td', 'td']]);
  assert.match(grid.children[2].children[1].className, /rb-source-doc-null/u);
  body.children[5].children.at(-1).click(); await flush(); await flush();
  assert.equal(text(body.children[5]), 'Rows: 1200click to refresh');
  assert.deepEqual(asked, [{ profileId: 'a', name: 'big', count: false }, { profileId: 'a', name: 'big', count: true }]);
  // The links take no focus: the tree keeps it (installed 0.439.0).
  const links = [];
  const collect = element => { if (element.className === 'rb-source-doc-link') links.push(element); element.children?.forEach(collect); };
  collect(popup());
  assert.ok(links.length);
  for (const item of links) {
    let prevented = false;
    item.listeners.get('mousedown')({ preventDefault() { prevented = true; } });
    assert.deepEqual([item.tabIndex, prevented], [-1, true], item.textContent);
  }
  workbench.dispose();
});

test('Ctrl+Q on a row of MySQL shows its popup, connected or not, and nothing on an unknown row', async () => {
  let answer;
  const failures = [], workbench = createWorkbench('datagrip', false, 1, [], { onNotificationError: error => failures.push(error.message), externalCommands: { 'rocketbrain.db.sourceDocumentation': () => undefined, 'rocketbrain.sql.rowDocumentation': () => { if (answer instanceof Error) throw answer; return answer; } } });
  await flush();
  const document = workbench.root.ownerDocument, row = document.createElement('div');
  row.className = 'monaco-list-row focused'; row.isConnected = true;
  document.activeElement = { closest: selector => selector === '.monaco-list' ? { querySelector: () => row } : null };
  const popups = async () => { await workbench.commands.executeCommand('rocketbrain.desktop.sourceDocumentation'); await flush(); return workbench.root.children.filter(child => child.className === 'rb-source-doc').length; };
  workbench.updateContext('rocketbrain.mysqlConnected', true); assert.equal(await popups(), 0, 'a source in front is no reason to show something');
  workbench.updateContext('rocketbrain.mysqlConnected', false);
  answer = { title: 'orders', rows: [['Data Source', 'A'], ['Schema', 'shop'], ['Table', 'orders']], contents: [], code: 'create table orders' }; assert.equal(await popups(), 1);
  // What went wrong is told, and the popup of the row before is gone.
  row.isConnected = false; answer = Error('The settings were changed.'); assert.deepEqual([await popups(), failures], [0, ['The settings were changed.']]);
  workbench.dispose();
});

test('Quick Documentation in the menu of a data source shows the documentation below its focused row in Database Explorer', async () => {
  const told = { title: 'second.sqlite', rows: [['Dialect', 'SQLite']], contents: [] };
  const workbench = createWorkbench('datagrip', false, 1, [], { externalCommands: { 'rocketbrain.db.sourceDocumentation': () => told } });
  await flush();
  const document = workbench.root.ownerDocument, row = document.createElement('div');
  row.className = 'monaco-list-row focused'; row.isConnected = true;
  document.defaultView.innerHeight = 2000;
  // The menu has the focus, outside any list.
  document.activeElement = { closest: () => null };
  workbench.databaseTree.container.querySelector = selector => selector === '.monaco-list-row.focused' ? row : null;
  await workbench.commands.executeCommand('rocketbrain.desktop.sourceDocumentation'); await flush();
  const popup = workbench.root.children.find(child => child.className === 'rb-source-doc');
  assert.equal(popup?.attributes.get('aria-label'), 'Documentation: second.sqlite');
  workbench.dispose();
});

// Quick Documentation of a SQLite column (docs/desktop-04400-column-documentation.md).
const { sqliteColumn } = require('../src/db/live/sqlite-definition');
const { readColumn } = require('../src/db/sqlite-profile-tree');

test('a column is written as the statement that adds it, with its first line of the table definition only', async () => {
  const { DatabaseSync } = require('node:sqlite');
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-column-')), file = path.join(folder, 'column.sqlite'), db = new DatabaseSync(file);
  db.exec(`create table people (id integer primary key, name text not null, city text default 'Busan', score integer references people (id));
    create table "odd shelf" ("box label" varchar(20) collate nocase); create view glow as select id from people`);
  const all = (sql, ...values) => db.prepare(sql).all(...values);
  try {
    assert.deepEqual(sqliteColumn(all, 'people', 'id'), { table: 'people', column: 'id', text: 'alter table people\n    add id integer;' });
    assert.equal(sqliteColumn(all, 'people', 'name').text, 'alter table people\n    add name text not null;');
    assert.equal(sqliteColumn(all, 'people', 'CITY').text, "alter table people\n    add city text default 'Busan';");
    // A reference stands below the column's line in the table, so it is left out as the primary key is.
    assert.equal(sqliteColumn(all, 'people', 'score').text, 'alter table people\n    add score integer;');
    assert.equal(sqliteColumn(all, 'odd shelf', 'box label').text, 'alter table "odd shelf"\n    add "box label" varchar(20) collate NOCASE;');
    assert.throws(() => sqliteColumn(all, 'people', 'gone'), /no column gone/u);
    assert.throws(() => sqliteColumn(all, 'glow', 'id'), /no table glow/u);
    db.close();
    assert.deepEqual(await readColumn(file, 'people', 'name'), { table: 'people', column: 'name', text: 'alter table people\n    add name text not null;' });
  } finally { if (db.isOpen) db.close(); fs.rmSync(folder, { recursive: true, force: true }); }
});

test('a column of a saved SQLite table tells where it is and the statement that adds it', async () => {
  const vscode = { TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 }, workspace: { isTrusted: true },
    TreeItem: class { constructor(label, state) { this.label = label; this.collapsibleState = state; } }, ThemeIcon: class { constructor(id) { this.id = id; } } };
  const tree = createSqliteProfileTree(vscode, { adapter: { list: () => [{ id: 'a', revision: 1, profile: { name: 'local.sqlite', file: 'D:\\q\\local.sqlite' } }] },
    read: async () => outline, column: async (file, table, column) => ({ table, column, text: `alter table ${table}\n    add ${column} text;` }) });
  assert.deepEqual(await tree.columnDocumentation('a', 'lamp', 'glow'), { title: 'glow', rows: [['Data Source', 'local.sqlite'], ['Schema', 'main'], ['Table', 'lamp'], ['Column', 'glow']],
    contents: [], code: 'alter table lamp\n    add glow text;' });
  assert.equal(await tree.columnDocumentation('gone', 'lamp', 'glow'), undefined);
});

test('the column rows of a SQLite table can show Quick Documentation, those of a view cannot', async () => {
  const vscode = { TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 }, workspace: { isTrusted: true },
    TreeItem: class { constructor(label, state) { this.label = label; this.collapsibleState = state; } }, ThemeIcon: class { constructor(id) { this.id = id; } } };
  const small = { schemas: [{ name: 'main', objects: [{ name: 'lamp', kind: 'table', columns: [{ name: 'id', type: 'integer' }] },
    { name: 'glow', kind: 'view', columns: [{ name: 'shine', type: 'text' }] }] }], server: {} };
  const tree = createSqliteProfileTree(vscode, { adapter: { list: () => [{ id: 'a', revision: 1, profile: { name: 'local.sqlite', file: 'D:\\q\\local.sqlite' } }] }, read: async () => small });
  const columns = [];
  const walk = async (node, depth) => {
    for (const child of await tree.getChildren(node)) {
      if (child.kind === 'source-element' && child.elementKind === 'column') columns.push([child.label, child.contextValue, child.profileId]);
      else if (depth < 6) await walk(child, depth + 1);
    }
  };
  await walk(undefined, 0);
  assert.deepEqual(columns, [['id', 'rocketbrain.sqliteColumn', 'a'], ['shine', undefined, 'a']]);
});

// Quick Documentation of a SQLite schema and of the keys, foreign keys, checks and indexes of a table
// (docs/desktop-04410-schema-and-key-documentation.md).
test('each row of a SQLite file says what its Quick Documentation is, and folders have none', async () => {
  const vscode = { TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 }, workspace: { isTrusted: true },
    TreeItem: class { constructor(label, state) { this.label = label; this.collapsibleState = state; } }, ThemeIcon: class { constructor(id) { this.id = id; } } };
  const small = { schemas: [{ name: 'main', objects: [{ name: 'tray', kind: 'table', columns: [{ name: 'id', type: 'integer', primaryKey: true }, { name: 'lamp_id', type: 'integer' }],
    keys: [{ number: 1, columns: ['id'] }], foreignKeys: [{ number: 1, columns: ['lamp_id'], table: 'lamp', referenced: ['id'] }],
    indexes: [{ name: 'tray_lamp', columns: ['lamp_id'], unique: false }], checks: [{ number: 1, text: '(id > 0)' }], triggers: [{ name: 'tray_note', event: 'insert' }] },
  { name: 'glow', kind: 'view', columns: [{ name: 'shine', type: 'text' }] }] }],
  server: { collations: [{ name: 'NOCASE' }], modules: [{ name: 'fts5' }], routines: [{ name: 'abs', arguments: 1 }] } };
  const tree = createSqliteProfileTree(vscode, { adapter: { list: () => [{ id: 'a', revision: 1, profile: { name: 'local.sqlite', file: 'D:\\q\\local.sqlite' } }] },
    read: async () => small, about: async () => ({ version: '3.50.0', node: '24.0.0' }),
    definition: async (file, name, options) => options?.kind === 'trigger' ? { name, kind: 'trigger', text: `create trigger ${name} after insert on tray begin select 1; end;\n\n` }
      : { name, kind: name === 'glow' ? 'view' : 'table', text: `create table ${name}\n` },
    column: async (file, table, column) => ({ table, column, text: `alter table ${table}\n    add ${column} integer;` }) });
  const told = [];
  const walk = async (node, depth) => {
    for (const child of await tree.getChildren(node)) {
      const found = await tree.rowDocumentation(child);
      told.push([child.label, found ? [found.title, ...found.heading ? [found.heading.join(' ')] : [], ...found.rows.map(entry => entry && entry.join(': ')), ...found.lines ?? [],
        ...found.code !== undefined && !/^create table|^alter table/u.test(found.code) ? [found.code] : []] : null]);
      if (depth < 6) await walk(child, depth + 1);
    }
  };
  await walk(undefined, 0);
  const of = label => told.filter(([name]) => name === label).map(([, found]) => found);
  assert.equal(of('local.sqlite')[0][0], 'local.sqlite');
  const [schema] = of('main');
  assert.deepEqual(schema.slice(0, 2), ['main', 'Schema main']);
  assert.match(schema[2], /^Introspected at \S/u);
  assert.deepEqual(of('tray'), [['tray', 'Data Source: local.sqlite', 'Schema: main', 'Table: tray']]);
  assert.deepEqual(of('lamp_id'), [['lamp_id', 'Data Source: local.sqlite', 'Schema: main', 'Table: tray', 'Column: lamp_id']]);
  assert.deepEqual(of('key #1'), [['key #1', 'Data Source: local.sqlite', 'Schema: main', 'Table: tray']]);
  assert.deepEqual(of('foreign-key #1'), [['foreign-key #1', 'Data Source: local.sqlite', 'Schema: main', 'Table: tray']]);
  assert.deepEqual(of('check #1'), [['check #1', 'Data Source: local.sqlite', 'Schema: main', 'Table: tray']]);
  assert.deepEqual(of('tray_lamp'), [['tray_lamp', 'Data Source: local.sqlite', 'Schema: main', 'Table: tray', 'Index: tray_lamp']]);
  // A trigger shows its statement; a view column and a routine say that SQLite keeps none (docs/desktop-04420-trigger-and-routine-documentation.md).
  assert.deepEqual(of('tray_note'), [['tray_note', 'Data Source: local.sqlite', 'Schema: main', 'Table: tray', 'Trigger: tray_note',
    'create trigger tray_note after insert on tray begin select 1; end;']]);
  assert.deepEqual(of('shine'), [['shine', 'Data Source: local.sqlite', 'Schema: main', 'View: glow', 'Column: shine', '-- SQLite stores no definition for it']]);
  assert.deepEqual(of('NOCASE'), [['NOCASE', 'Data Source: local.sqlite', 'Collation: NOCASE']]);
  assert.deepEqual(of('fts5'), [['fts5']]);
  assert.deepEqual(of('abs'), [['abs', 'Data Source: local.sqlite', 'Routine: abs', '-- SQLite stores no definition for it']]);
  assert.deepEqual(of('glow'), [['glow', 'Data Source: local.sqlite', 'Schema: main', 'View: glow']]);
  for (const folder of ['tables', 'views', 'columns', 'keys', 'foreign keys', 'indexes', 'checks', 'triggers', 'Server Objects', 'collations', 'modules', 'routines']) {
    assert.deepEqual(of(folder).filter(Boolean), [], folder);
  }
  // Rows of another tree, and no row.
  assert.equal(await tree.rowDocumentation({ kind: 'source-schema', label: 'main', parent: { kind: 'profile' } }), undefined);
  assert.equal(await tree.rowDocumentation(undefined), undefined);
});

test('a schema shows its name after a plain label and when it was read, also in the Documentation tool window', async () => {
  const pages = [];
  const told = { title: 'main', heading: ['Schema', 'main'], rows: [], contents: [], lines: ['Introspected at 12/21/2026, 2:40:49 AM'] };
  const workbench = createWorkbench('datagrip', false, 1, [], { externalCommands: {
    'rocketbrain.db.sourceDocumentation': () => told, 'rocketbrain.sql.documentationPage': page => { pages.push(page); return true; } } });
  await flush();
  const document = workbench.root.ownerDocument, row = document.createElement('div');
  row.className = 'monaco-list-row focused'; row.isConnected = true;
  document.defaultView.innerHeight = 2000;
  document.activeElement = { closest: selector => selector === '.monaco-list' ? { querySelector: () => row } : null };
  const text = element => element.textContent ?? element.children.map(text).join('');
  await workbench.commands.executeCommand('rocketbrain.desktop.sourceDocumentation'); await flush();
  const popup = workbench.root.children.find(child => child.className === 'rb-source-doc');
  const [body] = popup.children;
  assert.deepEqual(body.children.map(child => [child.className, text(child)]),
    [['rb-source-doc-line', 'Schema main'], ['rb-source-doc-gap', ''], ['rb-source-doc-line', 'Introspected at 12/21/2026, 2:40:49 AM']]);
  // The name is bold, the label is not.
  assert.deepEqual(body.children[0].children.map(child => [child.tag, text(child)]), [['span', 'Schema '], ['b', 'main']]);
  // The Documentation tool window gets the same lines.
  document.activeElement = popup;
  popup.children[1].click();
  workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu').children.find(child => child.tag === 'button').click(); await flush();
  assert.deepEqual(JSON.parse(JSON.stringify(pages)), [{ key: 'main', label: 'main', text: 'Schema main\n\nIntrospected at 12/21/2026, 2:40:49 AM', found: JSON.parse(JSON.stringify(told)) }]);
  workbench.dispose();
});

test('after Escape or a press elsewhere closed the documentation, Ctrl+Q on the same row shows it again', async () => {
  const pages = [];
  const told = { title: 'second.sqlite', rows: [['Dialect', 'SQLite']], contents: [] };
  const workbench = createWorkbench('datagrip', false, 1, [], { externalCommands: {
    'rocketbrain.db.sourceDocumentation': () => told, 'rocketbrain.sql.documentationPage': page => { pages.push(page); return true; } } });
  await flush();
  const document = workbench.root.ownerDocument, row = document.createElement('div');
  row.className = 'monaco-list-row focused'; row.isConnected = true;
  document.defaultView.innerHeight = 2000;
  document.activeElement = { closest: selector => selector === '.monaco-list' ? { querySelector: () => row } : null };
  const popup = () => workbench.root.children.find(child => child.className === 'rb-source-doc');
  await workbench.commands.executeCommand('rocketbrain.desktop.sourceDocumentation'); await flush();
  assert.ok(popup());
  workbench.documentListeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
  assert.equal(popup(), undefined);
  await workbench.commands.executeCommand('rocketbrain.desktop.sourceDocumentation'); await flush();
  assert.ok(popup(), 'the popup again, not the tool window');
  workbench.documentListeners.get('pointerdown')({ target: { closest: () => null } });
  assert.equal(popup(), undefined);
  await workbench.commands.executeCommand('rocketbrain.desktop.sourceDocumentation'); await flush();
  assert.ok(popup());
  assert.deepEqual(pages, []);
  workbench.dispose();
});

test('in a SQL console of a SQLite file the name under the caret shows its table or view, or its column when one of the statement has it', async () => {
  const vscode = { TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 }, workspace: { isTrusted: true },
    TreeItem: class { constructor(label, state) { this.label = label; this.collapsibleState = state; } }, ThemeIcon: class { constructor(id) { this.id = id; } } };
  const saved = { schemas: [{ name: 'main', objects: [{ name: 'lamp', kind: 'table', columns: [{ name: 'id' }, { name: 'room' }] },
    { name: 'Crate', kind: 'table', columns: [{ name: 'id' }, { name: 'label' }] }, { name: 'glow', kind: 'view', columns: [{ name: 'room' }] }] }] };
  const tree = createSqliteProfileTree(vscode, { adapter: { list: () => [{ id: 'a', revision: 1, profile: { name: 'local.sqlite', file: 'D:\\q\\local.sqlite' } }] },
    read: async () => saved, definition: async (file, name) => name === 'glow' ? { name, kind: 'view', text: 'create view glow as select room from lamp;\n' }
      : { name, kind: 'table', text: `create table ${name}\n(\n    id integer\n);\n` },
    column: async (file, table, column) => ({ table, column, text: `alter table ${table}\n    add ${column} text;` }) });
  const at = (text, word, nth = 0) => { let index = -1; for (let i = 0; i <= nth; i++) index = text.indexOf(word, index + 1); return index + 1; };
  const place = async (text, word, nth) => (await tree.nameDocumentation('a', text, at(text, word, nth)))?.rows.map(row => row.join(': ')).join(' / ');
  assert.equal(await place('select id, room from lamp', 'lamp'), 'Data Source: local.sqlite / Schema: main / Table: lamp');
  assert.equal((await tree.nameDocumentation('a', 'select id, room from lamp', 25)).code, 'create table lamp\n(\n    id integer\n);');
  assert.equal(await place('select id, room from lamp', 'room'), 'Data Source: local.sqlite / Schema: main / Table: lamp / Column: room');
  assert.equal(await place('select label from crate', 'crate'), 'Data Source: local.sqlite / Schema: main / Table: Crate');
  assert.equal(await place('SELECT LABEL FROM "Crate"', 'LABEL'), 'Data Source: local.sqlite / Schema: main / Table: Crate / Column: label');
  // Two tables of the statement have id: it is that of the first one in FROM. A qualifier or an alias names one.
  assert.equal(await place('select id from lamp, crate', 'id'), 'Data Source: local.sqlite / Schema: main / Table: lamp / Column: id');
  assert.equal(await place('select id from crate, lamp', 'id'), 'Data Source: local.sqlite / Schema: main / Table: Crate / Column: id');
  assert.equal(await place('with lit as (select label as name, id from crate) select name from lit', 'name', 1), 'Data Source: local.sqlite / Schema: main / Table: Crate / Column: label', 'through a WITH query');
  assert.equal(await place('select c.id from lamp join crate as c on 1', 'id'), 'Data Source: local.sqlite / Schema: main / Table: Crate / Column: id');
  assert.equal(await place('select l.id from lamp l, crate', 'id'), 'Data Source: local.sqlite / Schema: main / Table: lamp / Column: id');
  assert.equal(await place('select lamp.id from lamp, crate', 'id'), 'Data Source: local.sqlite / Schema: main / Table: lamp / Column: id');
  // The statement around the caret counts, not the others.
  assert.equal(await place('select label from crate;\nselect room from lamp', 'room'), 'Data Source: local.sqlite / Schema: main / Table: lamp / Column: room');
  assert.equal(await place('select label from lamp;\nselect 1 from crate', 'label'), undefined);
  // A view shows its statement, and a column of a view where it is, as DataGrip 2026.3 showed them in a console.
  assert.equal(await place('select * from glow', 'glow'), 'Data Source: local.sqlite / Schema: main / View: glow');
  assert.equal((await tree.nameDocumentation('a', 'select * from glow', 16)).code, 'create view glow as select room from lamp;');
  assert.equal(await place('select room from glow', 'room'), 'Data Source: local.sqlite / Schema: main / View: glow / Column: room');
  assert.match((await tree.nameDocumentation('a', 'select room from glow', 9)).code, /^-- /);
  assert.equal(await place('select room from lamp, glow', 'room'), 'Data Source: local.sqlite / Schema: main / Table: lamp / Column: room');
  assert.equal(await place('select g.room from lamp, glow g', 'room'), 'Data Source: local.sqlite / Schema: main / View: glow / Column: room');
  // Strings, comments and unknown names show nothing here.
  for (const [text, word] of [["select 'lamp'", 'lamp'], ['-- lamp', 'lamp'], ['/* lamp */ select 1', 'lamp'], ['select x from lamp', 'x'],
    ["select 'glow'", 'glow'], ['select ', 'select']])
    assert.equal(await tree.nameDocumentation('a', text, at(text, word)), undefined, text);
  assert.equal(await tree.nameDocumentation('gone', 'select 1 from lamp', 16), undefined);
  assert.equal(await tree.nameDocumentation('a', 'select 1 from lamp', 3.5), undefined);
});

test('Ctrl+Q on a name in a SQLite console shows the window below the caret, again opens the tool window, and other names keep the hover', async () => {
  const asked = [], hover = [], pages = [];
  let told = { title: 'lamp', rows: [['Data Source', 'local.sqlite'], ['Schema', 'main'], ['Table', 'lamp']], contents: [], code: 'create table lamp\n(\n    id integer\n);' };
  let column = 23;
  const position = () => ({ lineNumber: 1, column, equals: other => other.lineNumber === 1 && other.column === column });
  const model = { uri: { toString: () => 'file:///q/console.sql' }, getVersionId: () => 1, getOffsetAt: at => at.column - 1 };
  const editor = { getModel: () => model, getPosition: position, getScrolledVisiblePosition: () => ({ left: 190, top: 22, height: 22 }),
    getDomNode: () => ({ getBoundingClientRect: () => ({ left: 440, top: 75 }) }) };
  const workbench = createWorkbench('datagrip', false, 1, [], { activeTextEditorControl: editor, externalCommands: {
    'rocketbrain.sql.nameDocumentation': (uri, offset) => { asked.push([uri, offset]); return told; },
    'editor.action.showHover': () => { hover.push('hover'); return true; },
    'rocketbrain.sql.documentationPage': page => { pages.push(page.key); return true; } } });
  await flush();
  const document = workbench.root.ownerDocument;
  document.defaultView.innerHeight = 2000; document.defaultView.innerWidth = 3000;
  const popup = () => workbench.root.children.find(child => child.className === 'rb-source-doc');
  await workbench.commands.executeCommand('rocketbrain.desktop.editorSourceDocumentation'); await flush();
  assert.deepEqual(asked, [['file:///q/console.sql', 22]]);
  // Below the line of the caret, at the caret, with the focus in it.
  assert.deepEqual([popup().style.left, popup().style.top], ['630px', '119px']);
  assert.equal(document.activeElement, popup());
  assert.deepEqual(hover, []);
  // Ctrl+Q at the same place opens the tool window.
  await workbench.commands.executeCommand('rocketbrain.desktop.editorSourceDocumentation'); await flush();
  assert.deepEqual(pages, ['lamp']);
  assert.equal(popup(), undefined);
  assert.equal(asked.length, 1);
  // A name the extension does not describe keeps the hover.
  told = undefined; column = 3;
  await workbench.commands.executeCommand('rocketbrain.desktop.editorSourceDocumentation'); await flush();
  assert.deepEqual(asked.at(-1), ['file:///q/console.sql', 2]);
  assert.deepEqual(hover, ['hover']);
  assert.equal(popup(), undefined);
  workbench.dispose();
});

test('a view that names a missing column is listed without columns and the rest of the file reads as usual', () => {
  const { DatabaseSync } = require('node:sqlite');
  const { sqliteOutline } = require('../src/db/live/sqlite-outline');
  const db = new DatabaseSync(':memory:');
  db.exec('create table log (id integer primary key, size int); create view good as select id from log; create view ghost as select id, ghost from log');
  const found = sqliteOutline(query => db.prepare(query).all());
  const object = name => found.schemas[0].objects.find(item => item.name === name);
  assert.deepEqual(['log', 'good', 'ghost'].map(name => [object(name)?.kind, object(name)?.columns.map(column => column.name)]),
    [['table', ['id', 'size']], ['view', ['id']], ['view', []]]);
  db.close();
});
