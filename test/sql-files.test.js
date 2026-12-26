'use strict';

// Which files are SQL (src/inspections/sql-files.js), that the editor opens the same ones as SQL, and that Inspect Code reads all of them.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { KEY } = require('../src/file-type-overrides-vscode');
const { COMMANDS, registerInspectCode } = require('../src/inspections/inspect-code');
const { NAMES, findSqlFiles, isSqlName, isSqlUri, keepContext, languageOfName, sqlFiles } = require('../src/inspections/sql-files');
const { codeOssBundle, missingCheckout } = require('./helpers/code-oss-bundle');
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
  assert.deepEqual(sqlOf(['a.sql', 'A.SQL', 'b.dsql', 'c.ddl', 'd.sql.txt', 'sql', 'pks', 'e.java', 'f.pg.sql', 'g.pkbx']), ['a.sql', 'A.SQL', 'b.dsql', 'c.ddl', 'f.pg.sql']);
  const packages = ['ddl', 'fnc', 'pck', 'pkb', 'pks', 'pls', 'prc', 'tpb', 'tps', 'trg', 'vw'].flatMap(end => [`x.${end}`, `X.${end.toUpperCase()}`]); assert.deepEqual(sqlOf(packages), packages); assert.ok(packages.every(isSqlName));
  // Another language of the app that takes its own names ending in .sql has to be left out, too.
  const others = contributes.languages.filter(item => item.id !== 'sql').flatMap(item => item.extensions ?? []).filter(end => /sql$/iu.test(end)); assert.ok(others.length >= 3); assert.deepEqual(sqlOf(others.map(end => `x${end}`)), []);
  // It keeps its data source, its place in the project and its dialect like the others.
  for (const { id, extensions = [] } of contributes.languages) for (const end of extensions) if (/sql$/iu.test(end)) assert.equal(languageOfName(`x${end}`), id);
  const ways = sqlFiles(undefined, { workspace: {} }); assert.ok(others.every(end => ways.isSqlFile(at(`x${end}`)))); assert.equal(ways.isSqlFile(at('x.sqlite')), false); assert.equal(languageOfName('x.duckdb.ddl'), 'sql');
});

test('the file types of the settings come before the name, the longest pattern first', () => {
  const names = ['a.hql', 'a.sql', 'old/b.sql', 'old/b.hql', 'Tables', 'c.pkx', 'c.pky', 'c.pkz', 'x.fix.sql'];
  assert.deepEqual(sqlOf(names, { associations: { '*.hql': 'sql' } }), ['a.hql', 'a.sql', 'old/b.sql', 'old/b.hql', 'x.fix.sql']);
  assert.deepEqual(sqlOf(['a.ddl', 'b.pks', 'c.PKB', 'd.sql'], { associations: { '*.ddl': 'plaintext', '*.pk?': 'xml' } }), ['d.sql'], 'a type that somebody chose for one of the names holds');
  assert.deepEqual(sqlOf(names, { associations: { '*.sql': 'plaintext', tables: 'sql', '*.fix.sql': 'sql' } }), ['Tables', 'x.fix.sql']);
  assert.deepEqual(sqlOf(names, { associations: { '*.hql': 'sql', '**/old/*.hql': 'xml', '**/old/**': 'xml' } }), ['a.hql', 'a.sql', 'x.fix.sql']);
  assert.deepEqual(sqlOf(names, { associations: { '*.{pkx,pky}': 'sql' } }), ['a.sql', 'old/b.sql', 'c.pkx', 'c.pky', 'x.fix.sql']);
  assert.deepEqual(sqlOf(names, { associations: { '*.pk[!z]': 'sql', '?.hql': 'sql', '*.sql': 7, '*.{': 'sql' } }), ['a.hql', 'a.sql', 'old/b.sql', 'old/b.hql', 'c.pkx', 'c.pky', 'x.fix.sql']);
  assert.deepEqual(sqlOf(['a.hql', 'b.pks', 'old/c.trg'], { associations: { ' *.hql ': 'sql', '*.pks ': 'plaintext', '**/old/*.trg\t': 'xml' } }), ['a.hql'], 'blanks around a pattern mean nothing, as in the editor');
});

test('the language of an open file comes before its name, and Override File Type before both', () => {
  assert.deepEqual(sqlOf(['a.txt', 'b.txt', 'c.sql', 'd.sql', 'e.sql'], { associations: { '*.sql': 'sql' }, overrides: { 'a.txt': 'sql', 'c.sql': 'plaintext' }, open: { 'a.txt': 'plaintext', 'b.txt': 'sql', 'c.sql': 'sql', 'd.sql': 'plaintext' } }), ['a.txt', 'b.txt', 'e.sql']);
});

test('the editor, the page File Types and the rule know the same names', () => {
  const given = contributes.languages.filter(item => item.id === 'sql'); assert.equal(given.length, 1); assert.deepEqual(Object.keys(given[0]).sort(), ['extensions', 'id'], 'the name of the language stays the one of Code OSS');
  // Code OSS brings the first two itself.
  assert.deepEqual(given[0].extensions, NAMES.slice(2).map(name => `.${name}`)); const page = fs.readFileSync(path.join(__dirname, '..', 'desktop', 'workbench', 'rocketbrainFileTypes.ts'), 'utf8');
  const rows = [...page.matchAll(/\['SQL', \[([^\]]+)\]\]/gu)].map(([, list]) => [...list.matchAll(/'\*\.(\w+)'/gu)].map(([, name]) => name)); assert.equal(rows.length, 1); assert.deepEqual(rows[0], NAMES.filter(name => name !== 'dsql').sort());
});

test('with the names of package.json the editor of the pinned Code OSS opens these files as SQL, and as what the settings say', { skip: missingCheckout ?? false }, async () => {
  const text = await codeOssBundle(`export { LanguagesRegistry } from './editor/common/services/languagesRegistry.js'; export { clearConfiguredLanguageAssociations, registerConfiguredLanguageAssociation } from './editor/common/services/languagesAssociations.js'; export { URI } from './base/common/uri.js';`,
    { own: /^(?:editor\/common\/(?:services\/languages(?:Registry|Associations)|languages\/modesRegistry)|platform\/(?:registry\/common\/platform|configuration\/common\/configurationRegistry|jsonschemas\/common\/jsonContributionRegistry))\.ts$/u, format: 'cjs', platform: 'node' });
  const made = { exports: {} }; new Function('module', 'exports', 'require', text)(made, made.exports, require); const { LanguagesRegistry, URI, clearConfiguredLanguageAssociations, registerConfiguredLanguageAssociation } = made.exports, registry = new LanguagesRegistry(false);
  registry._registerLanguages([{ id: 'sql', extensions: ['.sql', '.dsql'], aliases: ['MS SQL', 'T-SQL'] }, ...contributes.languages.map(({ configuration, icon, ...item }) => item)]);
  const languageOf = name => registry.guessLanguageIdByFilepathOrFirstLine(URI.file(at(name)), '').find(language => !['plaintext', 'unknown'].includes(language)), names = [...NAMES.flatMap(name => [`a.${name}`, `A.${name.toUpperCase()}`]), 'x.duckdb.sql', 'x.sqlite.sql', 'x.jdbc.sql', 'x.duckdb.ddl', 'a.pkx', 'pks'];
  assert.deepEqual(names.map(name => [name, languageOf(name)]), names.map(name => [name, languageOfName(name)])); assert.equal(registry.getLanguageName('sql'), 'MS SQL');
  registerConfiguredLanguageAssociation({ id: 'plaintext', mime: 'text/plain', filepattern: '*.pks' }); assert.deepEqual(['a.pks', 'a.pkb'].map(languageOf), [undefined, 'sql']); clearConfiguredLanguageAssociations();
});

test('a search finds every SQL file of the project once, also one whose type was overridden', async t => {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-sql-found-'))), here = name => path.join(root, name), asked = []; t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
  for (const name of ['a.sql', 'b.PKS', 'c.txt', 'd.sql', 'e.hql', 'f.vw']) fs.writeFileSync(here(name), 'select 1;\n');
  const file = fsPath => ({ scheme: 'file', fsPath, path: `/${fsPath.replaceAll('\\', '/')}`, toString: () => `file:///${fsPath.replaceAll('\\', '/')}` }), context = { workspaceState: { get: (key, usual) => key === KEY ? [[here('c.txt'), 'sql'], [here('d.sql'), 'plaintext'], [here('gone.txt'), 'sql'], [path.join(os.tmpdir(), 'rb-elsewhere.txt'), 'sql']] : usual } };
  const ends = pattern => (/\{(.+)\}$/u.exec(pattern)?.[1].split(',') ?? [pattern.split('.').at(-1)]).map(end => `.${end}`);
  const vscode = { Uri: { file }, RelativePattern: class { constructor(base, pattern) { Object.assign(this, { base, pattern }); } }, workspace: { textDocuments: [], getWorkspaceFolder: uri => path.dirname(uri.fsPath) === root ? { uri: file(root) } : undefined, getConfiguration: () => ({ get: () => ({ '*.hql': 'sql' }) }),
    findFiles: async (pattern, ...more) => { asked.push([pattern.pattern ?? pattern, pattern.base, ...more]); return fs.readdirSync(root).filter(name => ends(pattern.pattern ?? pattern).some(end => name.endsWith(end))).map(name => file(here(name))).slice(0, more[1]); } } };
  keepContext(context, vscode); const names = found => found.uris.map(uri => path.basename(uri.fsPath)).sort();
  assert.deepEqual(names(await findSqlFiles(vscode, { exclude: '**/out/**', most: 9 })), ['a.sql', 'b.PKS', 'c.txt', 'e.hql', 'f.vw']); assert.ok(asked.every(([, base, exclude, most]) => base === undefined && exclude === '**/out/**' && most === 9));
  asked.length = 0; const some = await findSqlFiles(vscode, { folder: { uri: file(root) }, most: 3 }); assert.equal(some.isFull, true); assert.ok(asked.every(([, base]) => base.uri.fsPath === root)); assert.equal((await findSqlFiles(vscode, { most: 9 })).isFull, false);
  assert.deepEqual(['a.sql', 'b.PKS', 'c.txt', 'd.sql', 'e.hql', 'a.java'].map(name => isSqlUri(vscode, file(here(name)))), [true, true, true, false, true, false]); for (const uri of [undefined, {}, { scheme: 'untitled', fsPath: 'a.sql' }, { scheme: 'file' }]) assert.equal(isSqlUri(vscode, uri), false);
});

test('files whose names have another type now do not crowd out those of SQL, and a folder that is left out stays so', async t => {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-sql-더 많은-'))), here = name => path.join(root, ...name.split('/')); t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
  const own = ['a b.sql', '가.pks', 'db/z.vw', 'notes.txt', 'build/left.txt'], all = [...Array.from({ length: 30 }, (_, at) => `${at}.vw`), ...own]; for (const name of all) { fs.mkdirSync(path.dirname(here(name)), { recursive: true }); fs.writeFileSync(here(name), 'select 1;\r\n'); }
  const file = fsPath => ({ scheme: 'file', fsPath, toString: () => `file:///${fsPath.replaceAll('\\', '/')}` }), settings = { associations: { '*.vw': 'plaintext', '**/db/*.vw': 'sql' } }, asked = [];
  const vscode = { Uri: { file }, workspace: { textDocuments: [], getWorkspaceFolder: () => ({ uri: file(root) }), getConfiguration: () => ({ get: name => settings[name] }), findFiles: async (pattern, exclude, most) => {
    asked.push(pattern); const list = /\{(.+)\}$/u.exec(pattern)?.[1].split(','); return all.filter(name => list ? list.some(end => name.endsWith(`.${end}`)) : pattern === '**/db/*.vw' && name === 'db/z.vw').slice(0, most).map(name => file(here(name)));
  } } };
  keepContext({ workspaceState: { get: key => key === KEY ? ['notes.txt', 'build/left.txt'].map(name => [here(name), 'sql']) : undefined } }, vscode);
  const names = found => found.uris.map(uri => path.relative(root, uri.fsPath).replaceAll('\\', '/')).sort(), found = await findSqlFiles(vscode, { exclude: '**/{node_modules,build}/**', most: 10 });
  assert.deepEqual([names(found), found.isFull], [['a b.sql', 'db/z.vw', 'notes.txt', '가.pks'].sort(), false]);
  // Nothing is searched where every name has another type.
  asked.length = 0; settings.associations = Object.fromEntries(NAMES.map(name => [`*.${name}`, 'plaintext'])); assert.deepEqual(names(await findSqlFiles(vscode, { folder: root, most: 10 })), ['build/left.txt', 'notes.txt']); assert.deepEqual(asked, []);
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

test('a type that the user gives or takes back counts at the next question', () => {
  const kept = {}, settings = {}, context = { workspaceState: { get: (key, usual) => kept[key] ?? usual } };
  const vscode = { workspace: { textDocuments: [], getConfiguration: () => ({ get: (name, usual) => settings[name] ?? usual }) } }, file = path.resolve('/shop/notes.txt'), isSql = () => isSqlUri(vscode, { scheme: 'file', fsPath: file });
  keepContext(context, vscode); assert.equal(isSql(), false);
  kept[KEY] = [[file, 'sql']]; assert.equal(isSql(), true, 'Override File Type'); kept[KEY] = []; assert.equal(isSql(), false, 'the override is gone');
  settings.associations = { '*.txt': 'sql' }; assert.equal(isSql(), true, 'the File Types page'); settings.associations['*.txt'] = 'plaintext'; assert.equal(isSql(), false, 'the same list with another language');
});
