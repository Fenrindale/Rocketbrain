'use strict';

// Change Dialect (…) to… on an SQL file of the Files window in DataGrip mode, kept in .idea/sqldialects.xml
// (docs/desktop-04070-change-dialect.md).

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { SQL_DIALECTS, dialectName, mappingPath, readDialectMappings, writeDialectMapping } = require('../src/db/sql-dialect-mappings');
const { registerSqlDialects, sqlDialectRows, SETTINGS_ROW } = require('../src/db/sql-dialects-vscode');

// A project file as DataGrip 2026.3 wrote it, with made-up paths.
const WRITTEN = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<project version="4">',
  '  <component name="SqlDialectMappings">',
  '    <file url="file://$PROJECT_DIR$/daily.sql" dialect="SQLite" />',
  '    <file url="file://$PROJECT_DIR$/stock.sql" dialect="SQLite" />',
  '  </component>',
  '</project>',
  ''
].join('\n');

test('the list has the 35 dialects of DataGrip 2026.3 in its order, each with the id its file uses', () => {
  assert.equal(SQL_DIALECTS.length, 35);
  assert.deepEqual(SQL_DIALECTS.slice(0, 3).map(item => item.name), ['Amazon DynamoDB', 'Amazon Redshift', 'Apache Cassandra']);
  assert.deepEqual(SQL_DIALECTS.slice(-3).map(item => item.name), ['SQLite', 'Sybase ASE', 'Vertica']);
  assert.equal(new Set(SQL_DIALECTS.map(item => item.id)).size, 35);
  assert.equal(dialectName('TSQL'), 'Microsoft SQL Server');
  assert.equal(dialectName('SQL92'), 'SQL2016');
  assert.equal(dialectName('Unknown'), undefined);
});

test('the file names a dialect per path under the project folder and keeps everything else', () => {
  const read = readDialectMappings(WRITTEN.replace('stock.sql', 'a &amp; b.sql') + '<component name="Other"><file url="file://$PROJECT_DIR$/x.sql" dialect="H2" /></component>');
  assert.deepEqual([...read], [['daily.sql', 'SQLite'], ['a & b.sql', 'SQLite']]);
  assert.deepEqual([...readDialectMappings('<project><component name="SqlDialectMappings"><file url="file://$PROJECT_DIR$/../out.sql" dialect="H2" /></component></project>')], []);
  assert.deepEqual([...readDialectMappings('not xml')], []);
  assert.equal(mappingPath(path.resolve('/work/shop'), path.resolve('/work/shop/sql/plan.sql')), 'sql/plan.sql');
  assert.equal(mappingPath(path.resolve('/work/shop'), path.resolve('/work/other.sql')), undefined);
});

test('a chosen dialect changes the line of the file in place, or adds one in path order, and starts the file when there is none', () => {
  assert.equal(writeDialectMapping(WRITTEN, 'daily.sql', 'MySQL'), WRITTEN.replace('daily.sql" dialect="SQLite"', 'daily.sql" dialect="MySQL"'));
  const added = writeDialectMapping(WRITTEN, 'notes.sql', 'MySQL').split('\n');
  assert.deepEqual(added.slice(2, 6), ['  <component name="SqlDialectMappings">', '    <file url="file://$PROJECT_DIR$/daily.sql" dialect="SQLite" />',
    '    <file url="file://$PROJECT_DIR$/notes.sql" dialect="MySQL" />', '    <file url="file://$PROJECT_DIR$/stock.sql" dialect="SQLite" />']);
  assert.equal(writeDialectMapping(undefined, 'sql/plan.sql', 'PostgreSQL'), ['<?xml version="1.0" encoding="UTF-8"?>', '<project version="4">',
    '  <component name="SqlDialectMappings">', '    <file url="file://$PROJECT_DIR$/sql/plan.sql" dialect="PostgreSQL" />', '  </component>', '</project>', ''].join('\n'));
  // Windows line ends stay, and a project file without the component gets one.
  assert.match(writeDialectMapping(WRITTEN.replace(/\n/g, '\r\n'), 'notes.sql', 'H2'), /stock\.sql" dialect="SQLite" \/>\r\n/u);
  assert.match(writeDialectMapping('<?xml version="1.0" encoding="UTF-8"?>\n<project version="4">\n</project>\n', 'a.sql', 'H2'),
    /<component name="SqlDialectMappings">\n {4}<file url="file:\/\/\$PROJECT_DIR\$\/a\.sql" dialect="H2" \/>\n {2}<\/component>\n<\/project>/u);
  assert.match(writeDialectMapping('<project version="4">\n  <component name="SqlDialectMappings" />\n</project>\n', 'a.sql', 'H2'),
    /^<project version="4">\n {2}<component name="SqlDialectMappings">\n {4}<file url="file:\/\/\$PROJECT_DIR\$\/a\.sql" dialect="H2" \/>\n {2}<\/component>\n<\/project>\n$/u);
  assert.throws(() => writeDialectMapping(WRITTEN, '../x.sql', 'H2'), /Choose a file/u);
  assert.throws(() => writeDialectMapping(WRITTEN, 'x.sql', 'Nope'), /Choose a file/u);
});

test('Change SQL Dialect puts the dialect the file has first, then the list, then SQL Dialects... below a line', () => {
  const plain = sqlDialectRows(undefined);
  assert.equal(plain.length, 36);
  assert.deepEqual(plain[0], { id: 'Dynamo', label: 'Amazon DynamoDB', icon: 'database' });
  assert.deepEqual(plain.at(-1), { id: SETTINGS_ROW, label: 'SQL Dialects...', separator: true });
  const mysql = sqlDialectRows('MySQL');
  assert.equal(mysql.length, 37);
  assert.deepEqual(mysql.slice(0, 2), [{ id: 'MySQL', label: 'MySQL', icon: 'database' }, { id: 'Dynamo', label: 'Amazon DynamoDB', icon: 'database', separator: true }]);
  // The dialects other files of the project are set to come there too, once each, after the file's own (installed 0.429.0 check).
  assert.deepEqual(sqlDialectRows(undefined, ['MySQL']).slice(0, 2).map(row => [row.label, row.separator ?? false]), [['MySQL', false], ['Amazon DynamoDB', true]]);
  assert.deepEqual(sqlDialectRows('H2', ['MySQL', 'H2', 'MySQL']).slice(0, 3).map(row => [row.label, row.separator ?? false]), [['H2', false], ['MySQL', false], ['Amazon DynamoDB', true]]);
  assert.equal(sqlDialectRows(undefined, ['Nope']).length, 36);
});

function host(t, { mode = 'datagrip', trusted = true } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-dialect-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.writeFileSync(path.join(root, 'notes.sql'), 'select 1;\n');
  const calls = [], sent = [], errors = [], state = { answer: undefined };
  const handlers = new Map();
  class Uri { constructor(fsPath) { this.scheme = 'file'; this.fsPath = fsPath; this.path = fsPath.replace(/\\/g, '/'); }
    static file(fsPath) { return new Uri(fsPath); } toString() { return `file://${this.path}`; } }
  const folder = { uri: Uri.file(root) };
  const vscode = {
    Uri,
    workspace: { isTrusted: trusted, workspaceFolders: [folder], getWorkspaceFolder: uri => path.relative(root, uri.fsPath).startsWith('..') ? undefined : folder },
    window: { showErrorMessage: async message => { errors.push(message); } },
    commands: {
      registerCommand: (id, handler) => { handlers.set(id, handler); return { dispose() {} }; },
      executeCommand: async (id, value) => {
        if (id === 'rocketbrain.desktop.sqlDialects') { sent.push(value.rows); return true; }
        calls.push([id, value]);
        return id === 'rocketbrain.desktop.newListPopup' ? state.answer : undefined;
      }
    }
  };
  const dialects = registerSqlDialects(vscode, { getMode: () => mode });
  t.after(() => dialects.dispose());
  const row = name => ({ resourceUri: Uri.file(path.join(root, name)), contextValue: 'rocketbrain.dbFiles.file' });
  return { root, row, calls, sent, errors, state, dialects, run: item => handlers.get('rocketbrain.db.files.changeDialect')(item), Uri };
}

test('choosing a dialect writes .idea/sqldialects.xml and the row then names it', async t => {
  const h = host(t);
  await h.dialects.reload();
  assert.deepEqual(h.sent, []);
  h.state.answer = 'MySQL';
  assert.equal(await h.run(h.row('notes.sql')), 'MySQL');
  assert.deepEqual(h.calls[0][1].rows.slice(0, 1), [{ id: 'Dynamo', label: 'Amazon DynamoDB', icon: 'database' }]);
  assert.equal(h.calls[0][1].title, 'Change SQL Dialect');
  assert.match(fs.readFileSync(path.join(h.root, '.idea', 'sqldialects.xml'), 'utf8'), /<file url="file:\/\/\$PROJECT_DIR\$\/notes\.sql" dialect="MySQL" \/>/u);
  assert.equal(h.dialects.dialectOf(h.row('notes.sql').resourceUri), 'MySQL');
  assert.deepEqual(h.sent.at(-1), [[h.row('notes.sql').resourceUri.toString(), 'MySQL']]);
  // Opened again, the list starts with MySQL.
  h.state.answer = undefined;
  await h.run(h.row('notes.sql'));
  assert.deepEqual(h.calls[1][1].rows[0], { id: 'MySQL', label: 'MySQL', icon: 'database' });
  assert.equal(fs.readFileSync(path.join(h.root, '.idea', 'sqldialects.xml'), 'utf8').match(/<file /gu).length, 1);
  assert.deepEqual(h.errors, []);
});

test('SQL Dialects... opens the settings page; other files, other modes and an untrusted folder are refused without a write', async t => {
  const h = host(t);
  h.state.answer = SETTINGS_ROW;
  await h.run(h.row('notes.sql'));
  assert.deepEqual(h.calls.at(-1), ['rocketbrain.desktop.settingsDialog', { page: 'database-sql-dialects' }]);
  fs.writeFileSync(path.join(h.root, 'notes.txt'), 'x');
  await h.run(h.row('notes.txt'));
  assert.match(h.errors.at(-1), /^Change Dialect: Select an SQL file/u);
  const java = host(t, { mode: 'java' });
  java.state.answer = 'MySQL';
  await java.run(java.row('notes.sql'));
  assert.match(java.errors.at(-1), /DataGrip mode/u);
  const untrusted = host(t, { trusted: false });
  untrusted.state.answer = 'MySQL';
  await untrusted.run(untrusted.row('notes.sql'));
  assert.match(untrusted.errors.at(-1), /Trust this workspace/u);
  for (const item of [h, java, untrusted]) assert.equal(fs.existsSync(path.join(item.root, '.idea', 'sqldialects.xml')), false);
});

test('a DataGrip project brings the dialects its files already have', async t => {
  const h = host(t);
  fs.mkdirSync(path.join(h.root, '.idea'));
  fs.writeFileSync(path.join(h.root, '.idea', 'sqldialects.xml'), WRITTEN);
  await h.dialects.reload();
  assert.equal(h.dialects.dialectOf(h.row('daily.sql').resourceUri), 'SQLite');
  assert.deepEqual(h.sent.at(-1).map(([, name]) => name), ['SQLite', 'SQLite']);
});

const spec = name => {
  const line = fs.readFileSync(path.join(__dirname, '../desktop/workbench/rocketbrainTitlebarMenu.ts'), 'utf8').split('\n').find(text => text.startsWith(`export const ${name}`));
  return JSON.parse(line.slice(line.indexOf(' = [') + 3).replace(/;\s*$/u, ''));
};

test('the row sits between Delete… and Override File Type in the Files file menu, and the command is declared', () => {
  const items = spec('datagripContextMenuSpec').find(item => item.place === 'files-file').items, at = items.findIndex(row => row.t === 'Delete…');
  assert.deepEqual(items[at + 1], { t: 'Change Dialect (Generic SQL) to…', c: 'rocketbrain.db.files.changeDialect', w: 'rocketbrain.files.sqlFile' });
  assert.equal(items[at + 2].t, 'Override File Type');
  const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '../package.json'), 'utf8'));
  assert.ok(manifest.contributes.commands.some(entry => entry.command === 'rocketbrain.db.files.changeDialect' && /datagrip/u.test(entry.enablement)));
  assert.match(fs.readFileSync(path.join(__dirname, '../src/extension.js'), 'utf8'), /require\('\.\/db\/sql-dialects-vscode'\)\.registerSqlDialects\(vscode, \{ getMode: \(\) => workspaceMode, workspaceState: context\.workspaceState, filesSelection: dataGripFiles\.selectedItem, database \}\)/u);
});

test('the workbench shows the row on an SQL file of Files and names the dialect the file has', async () => {
  const { createWorkbench } = require('./support/desktop-workbench-harness.js');
  const workbench = createWorkbench('datagrip', false, 1, [], { externalCommands: { 'rocketbrain.db.files.changeDialect': () => undefined } });
  const { menuRegistry: registry } = workbench;
  const title = item => item.command?.title ?? (typeof item.title === 'string' ? item.title : item.title?.value);
  const context = viewItem => ({ getValue: key => ({ view: 'rocketbrain.dbFiles', viewItem })[key] ?? workbench.contextValue(key) });
  const rows = viewItem => registry.getMenuItems('view-item-context').filter(item => !item.when || item.when.evaluate(context(viewItem))).map(title);
  const at = name => ({ scheme: 'file', path: `/d:/work/shop/${name}`, toString: () => `file:///d%3A/work/shop/${name}` });
  const focus = (name, contextValue = 'rocketbrain.dbFiles.file') => { for (const listener of workbench.filesTree.focusListeners) listener({ focus: { resourceUri: at(name), contextValue }, selection: [] }); };
  focus('notes.sql');
  assert.equal(workbench.contextValue('rocketbrain.files.sqlFile'), true);
  assert.ok(rows('rocketbrain.dbFiles.file').includes('Change Dialect (Generic SQL) to…'));
  await workbench.commands.executeCommand('rocketbrain.desktop.sqlDialects', { rows: [['file:///d%3A/work/shop/notes.sql', 'MySQL']] });
  assert.ok(rows('rocketbrain.dbFiles.file').includes('Change Dialect (MySQL) to…'));
  focus('notes.txt');
  assert.equal(workbench.contextValue('rocketbrain.files.sqlFile'), false);
  assert.ok(!rows('rocketbrain.dbFiles.file').some(name => name.startsWith('Change Dialect')));
  focus('orders.pks'); assert.equal(workbench.contextValue('rocketbrain.files.sqlFile'), true, 'a package of Oracle is an SQL file, too');
  // Override File Type counts for a file that is not open, too.
  workbench.updateContext('rocketbrain.fileTypeOverrides.languages', { 'file:///d%3A/work/shop/orders.pks': 'plaintext', 'file:///d%3A/work/shop/notes.txt': 'sql' });
  for (const [name, isSql] of [['orders.pks', false], ['notes.txt', true], ['notes.sql', true]]) { focus(name); assert.equal(workbench.contextValue('rocketbrain.files.sqlFile'), isSql, name); }
  workbench.updateContext('rocketbrain.fileTypeOverrides.languages', undefined); focus('orders.pks'); assert.equal(workbench.contextValue('rocketbrain.files.sqlFile'), true, 'after Revert File Type Override');
  focus('sql', 'rocketbrain.dbFiles.directory');
  assert.equal(workbench.contextValue('rocketbrain.files.sqlFile'), false);
});
