'use strict';

// Which files are SQL (src/inspections/sql-files.js), and that Inspect Code reads all of them.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { KEY } = require('../src/file-type-overrides-vscode');
const { COMMANDS, registerInspectCode } = require('../src/inspections/inspect-code');
const { sqlFiles } = require('../src/inspections/sql-files');
const { shop, sqlDesk } = require('./helpers/sql-desk');
const { contributes } = require('../package.json');

const ROOT = path.resolve('sql-files-of-tests'), at = name => path.join(ROOT, ...name.split('/'));
/** The names that are SQL. associations: the setting; overrides: { name: language }; open: { name: language }. */
function sqlOf(names, { associations, overrides = {}, open = {} } = {}) {
  const documents = Object.entries(open).map(([name, languageId]) => ({ uri: { scheme: 'file', fsPath: at(name) }, languageId, isClosed: false }));
  const { isSql } = sqlFiles({ workspaceState: { get: (key, usual) => key === KEY ? Object.entries(overrides).map(([name, language]) => [at(name), language]) : usual } }, { workspace: { textDocuments: documents, getConfiguration: section => ({ get: (name, usual) => section === 'files' && name === 'associations' ? associations ?? usual : usual }) } });
  return names.filter(name => isSql(at(name)));
}

test('the end of the name says it where nothing else does', () => {
  assert.deepEqual(sqlOf(['a.sql', 'A.SQL', 'b.dsql', 'c.ddl', 'd.sql.txt', 'sql', 'e.java', 'f.pg.sql']), ['a.sql', 'A.SQL', 'b.dsql', 'f.pg.sql']);
  // Another language of the app that takes its own names ending in .sql has to be left out, too.
  const others = contributes.languages.filter(item => item.id !== 'sql').flatMap(item => item.extensions ?? []).filter(end => /sql$/iu.test(end)); assert.ok(others.length >= 3); assert.deepEqual(sqlOf(others.map(end => `x${end}`)), []);
});

test('the file types of the settings come before the name, the longest pattern first', () => {
  const names = ['a.ddl', 'a.sql', 'old/b.sql', 'old/b.ddl', 'Tables', 'c.pks', 'c.pkb', 'c.pkx', 'x.fix.sql'];
  assert.deepEqual(sqlOf(names, { associations: { '*.ddl': 'sql' } }), ['a.ddl', 'a.sql', 'old/b.sql', 'old/b.ddl', 'x.fix.sql']);
  assert.deepEqual(sqlOf(names, { associations: { '*.sql': 'plaintext', tables: 'sql', '*.fix.sql': 'sql' } }), ['Tables', 'x.fix.sql']);
  assert.deepEqual(sqlOf(names, { associations: { '*.ddl': 'sql', '**/old/*.ddl': 'xml', '**/old/**': 'xml' } }), ['a.ddl', 'a.sql', 'x.fix.sql']);
  assert.deepEqual(sqlOf(names, { associations: { '*.{pks,pkb}': 'sql' } }), ['a.sql', 'old/b.sql', 'c.pks', 'c.pkb', 'x.fix.sql']);
  assert.deepEqual(sqlOf(names, { associations: { '*.pk[!x]': 'sql', '?.ddl': 'sql', '*.sql': 7, '*.{': 'sql' } }), ['a.ddl', 'a.sql', 'old/b.sql', 'old/b.ddl', 'c.pks', 'c.pkb', 'x.fix.sql']);
});

test('the language of an open file comes before its name, and Override File Type before both', () => {
  assert.deepEqual(sqlOf(['a.txt', 'b.txt', 'c.sql', 'd.sql', 'e.sql'], { associations: { '*.sql': 'sql' }, overrides: { 'a.txt': 'sql', 'c.sql': 'plaintext' }, open: { 'a.txt': 'plaintext', 'b.txt': 'sql', 'c.sql': 'sql', 'd.sql': 'plaintext' } }), ['a.txt', 'b.txt', 'e.sql']);
});

test('Inspect Code reads every SQL file, whatever its name, and none that is something else', async t => {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-sql-files-'))), here = name => path.join(root, name), names = ['a.sql', 'b.pks', 'c.txt', 'd.txt', 'e.sql']; t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
  for (const name of names) fs.writeFileSync(here(name), 'delete from invoice;\n');
  const desk = await sqlDesk(t, { root, metadata: shop('mysql') }), { vscode } = desk, shown = [], given = [], request = { scope: { kind: 'project' } }; for (const [id, run] of [['rocketbrain.project.findModules', () => [{ name: 'shop', folder: root }]], ['rocketbrain.project.findScopes', () => []], ['rocketbrain.project.findScope', () => ({})], ['rocketbrain.desktop.inspections.ask', () => request], ['rocketbrain.desktop.inspections.show', value => { shown.push(value); }]]) desk.answers.set(id, run);
  // As in the editor: a file gets the language of its name when it is opened, and that of the override only afterwards.
  const first = { '.pks': 'sql', '.sql': 'sql' }, { openTextDocument } = vscode.workspace; Object.assign(vscode.workspace, { findFiles: async () => names.map(name => vscode.Uri.file(here(name))), getConfiguration: section => ({ get: (name, usual) => section === 'files' && name === 'associations' ? { '*.pks': 'sql' } : usual }),
    openTextDocument: async uri => { const isNew = !vscode.workspace.textDocuments.some(item => item.uri.toString() === uri.toString()), document = await openTextDocument(uri); if (isNew) document.languageId = first[path.extname(uri.path)] ?? 'plaintext'; return document; } });
  vscode.languages.setTextDocumentLanguage = async (document, language) => { given.push([path.basename(document.uri.path), language]); document.languageId = language; return document; }; vscode.languages.getDiagnostics = () => [];
  desk.context.workspaceState = { get: (key, usual) => key === KEY ? [[here('c.txt'), 'sql'], [here('e.sql'), 'plaintext']] : usual }; Object.assign(vscode, { ProgressLocation: { Notification: 15 } }); Object.assign(vscode.window, { withProgress: (_options, run) => run({ report() {} }, {}), showInformationMessage: text => { desk.said.push(text); } });
  const code = registerInspectCode(desk.context, vscode, { java: desk.java, inspections: desk.api, read: async () => ({ files: new Map(), owners: new Map() }), engine: () => undefined, settle: 5, git: { inspectRepository: async () => undefined }, output: { appendLine: text => desk.said.push(text) } }); t.after(() => code.dispose());
  const run = async (name, more) => { await desk.commands.get(COMMANDS[name])(more); return shown.at(-1).files.map(file => file.name); };
  assert.deepEqual(await run('inspect'), ['a.sql', 'b.pks', 'c.txt']); assert.deepEqual(desk.said, []); assert.deepEqual(given, [['c.txt', 'sql']]);
  // The file mask chooses among the names, so *.pks is as good as *.sql.
  request.mask = '*.pks, *.txt'; assert.deepEqual(await run('byName', { inspection: 'SqlWithoutWhereInspection' }), ['b.pks', 'c.txt']);
});
