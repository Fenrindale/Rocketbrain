'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { LANGUAGES, cleanStyle, codeStyleOf, createSqlFormatter, dialectFinder, joined, moveOlderStyle, nameTemplates, skippedMessage } = require('../src/db/sql-code-style');
const { registerSqlEditing } = require('../src/db/sql-editing-vscode');
const { previewOf } = require('../src/db/sql-code-style-preview');
const { layout } = require('../src/db/sql-layout');
const { ROWS, PAGE, WITHOUT_EFFECT } = require('../src/db/sql-layout/options');

const apply = (text, edits) => { let out = '', at = 0; for (const { start, end, text: own } of edits) { assert.ok(start >= at && end >= start, 'in order'); out += text.slice(at, start) + own; at = end; } return out + text.slice(at); };

/** A window with settings and one document. global, workspace: what the two settings files say. */
function host(text = '', { language = 'sql', global = {}, workspace = {}, options = { tabSize: 4, insertSpaces: true }, uri = 'file:///draft.sql' } = {}) {
  const files = { 1: { ...global }, 2: { ...workspace } }, told = [], errors = [], commands = {}, providers = {};
  class Position { constructor(line, character) { this.line = line; this.character = character; } }
  class Range { constructor(start, end) { this.start = start; this.end = end; } get isEmpty() { return this.start.line === this.end.line && this.start.character === this.end.character; } }
  const document = { languageId: language, uri: { scheme: 'file', toString: () => uri }, version: 1, isClosed: false, eol: 1, getText: () => text,
    positionAt: offset => { const before = text.slice(0, offset).split('\n'); return new Position(before.length - 1, before.at(-1).length); },
    offsetAt: ({ line, character }) => text.split('\n').slice(0, line).reduce((sum, row) => sum + row.length + 1, 0) + character };
  const place = offset => document.positionAt(offset), editor = { document, options, selection: new Range(place(0), place(0)), writes: 0,
    edit: async build => { const edits = []; build({ replace: (range, own) => edits.push({ start: document.offsetAt(range.start), end: document.offsetAt(range.end), text: own }) }); text = apply(text, edits); editor.writes++; document.version++; return true; } };
  const settings = { get: (key, usual) => files[2][key] ?? files[1][key] ?? usual, inspect: key => ({ globalValue: files[1][key], workspaceValue: files[2][key] }),
    update: async (key, value, target) => { if (value === undefined) delete files[target][key]; else files[target][key] = value; } };
  const provider = name => (selector, own) => { providers[name] = { selector, own }; return { dispose() {} }; };
  const vscode = { Range, Position, EndOfLine: { LF: 1, CRLF: 2 }, ConfigurationTarget: { Global: 1, Workspace: 2 }, TextEdit: { replace: (range, newText) => ({ range, newText }) }, CodeActionKind: { QuickFix: 'quickfix' },
    window: { activeTextEditor: editor, visibleTextEditors: [editor], setStatusBarMessage: message => { told.push(message); }, showErrorMessage: async message => { errors.push(message); } },
    workspace: { isTrusted: true, textDocuments: [document], getConfiguration: section => { assert.equal(section, 'rocketbrain.sql'); return settings; } },
    commands: { registerCommand: (id, run) => { commands[id] = run; return { dispose() {} }; } },
    languages: { registerCodeActionsProvider: provider('actions'), registerDocumentFormattingEditProvider: provider('document'), registerDocumentRangeFormattingEditProvider: provider('range'), registerCompletionItemProvider: provider('completion') } };
  const laid = edits => apply(text, edits.map(({ range, newText }) => ({ start: document.offsetAt(range.start), end: document.offsetAt(range.end), text: newText })));
  return { vscode, document, editor, files, told, errors, commands, providers, laid, place, Range, text: () => text };
}
const editing = (shell, dialect, more = {}) => registerSqlEditing({}, shell.vscode, { database: { catalogSnapshot: () => undefined, liveCatalogSnapshot: () => undefined },
  formatter: createSqlFormatter(shell.vscode, { dialectOf: () => dialect, ...more }) });

test('the style of the window is the setting without what the formatter does not know, and the older settings count until they are moved', () => {
  assert.deepEqual(cleanStyle({ KEYWORD_CASE: 2, COMMA_FORMAT: 'x', QUERY_IN_ONE_STRING: 77, NO_SUCH_FIELD: 1, ALIAS_CASE: null, 'common.KEEP_LINE_BREAKS': false, 'indent.TAB_SIZE': 4 }), { KEYWORD_CASE: 2, 'common.KEEP_LINE_BREAKS': false });
  for (const value of [undefined, null, 'x', [1]]) assert.deepEqual(cleanStyle(value), {});
  assert.deepEqual(codeStyleOf(host().vscode), {});
  assert.deepEqual(codeStyleOf(host('', { global: { 'formatting.keywordCase': 'lower', 'formatting.style': 'compact' } }).vscode), { KEYWORD_CASE: 1, QUERY_IN_ONE_STRING: 3 });
  assert.deepEqual(codeStyleOf(host('', { global: { 'formatting.keywordCase': 'lower', codeStyle: { KEYWORD_CASE: 2 } } }).vscode), { KEYWORD_CASE: 2 });
});

test('the older settings move into the style once, each in the file where it stood', async () => {
  const shell = host('', { global: { 'formatting.keywordCase': 'upper', 'formatting.style': 'expanded' }, workspace: { 'formatting.style': 'compact', codeStyle: { TYPE_CASE: 1 } } });
  assert.equal(await moveOlderStyle(shell.vscode), true);
  assert.deepEqual(shell.files, { 1: { codeStyle: { KEYWORD_CASE: 2 } }, 2: { codeStyle: { QUERY_IN_ONE_STRING: 3, TYPE_CASE: 1 } } });
  assert.equal(await moveOlderStyle(shell.vscode), false);
  const usual = host('', { global: { 'formatting.keywordCase': 'preserve' } }); await moveOlderStyle(usual.vscode); assert.deepEqual(usual.files[1], {});
});

test('a folder that says the usual thing keeps it, and the settings of a folder that is not trusted are not written', async () => {
  const shell = host('', { global: { 'formatting.keywordCase': 'upper', 'formatting.style': 'compact' }, workspace: { 'formatting.keywordCase': 'preserve', 'formatting.style': 'expanded' } }); await moveOlderStyle(shell.vscode);
  assert.deepEqual(shell.files, { 1: { codeStyle: { KEYWORD_CASE: 2, QUERY_IN_ONE_STRING: 3 } }, 2: { codeStyle: { KEYWORD_CASE: 0, QUERY_IN_ONE_STRING: 2 } } });
  const strange = host('', { workspace: { 'formatting.keywordCase': 'upper' } }); strange.vscode.workspace.isTrusted = false; assert.equal(await moveOlderStyle(strange.vscode), false); assert.deepEqual(strange.files[2], { 'formatting.keywordCase': 'upper' }); assert.deepEqual(codeStyleOf(strange.vscode), { KEYWORD_CASE: 2 });
});

test('a document has the dialect of its data source, of its file, or of the connection, in this order', () => {
  const document = { languageId: 'sql', uri: 'a' }, find = given => dialectFinder({ database: { liveConsoleDialect: () => given.live, isProfileSql: () => given.isConsole, catalogSnapshot: () => given.connection && { dialect: given.connection } },
    analysisOf: () => given.catalog && { catalogOf: () => ({ dialect: given.catalog }) }, fileDialect: () => given.file, providerOf: () => given.saved })(document);
  assert.equal(find({ live: 'PostgreSQL', isConsole: true, catalog: 'mysql' }), 'PostgreSQL');
  assert.equal(find({ isConsole: true, catalog: 'mariadb', saved: 'mysql', file: 'Oracle' }), 'mariadb');
  assert.equal(find({ isConsole: true, saved: 'mariadb' }), 'mariadb'); assert.equal(find({ isConsole: true, file: 'Oracle' }), 'mysql');
  assert.equal(find({ file: 'Oracle', catalog: 'mysql', connection: 'mysql' }), 'Oracle'); assert.equal(find({ connection: 'mariadb' }), 'mariadb'); assert.equal(find({}), undefined);
  const own = dialectFinder({ database: {} }); assert.deepEqual(['rocketbrain-sqlite', 'duckdb-sql', 'rocketbrain-jdbc'].map(languageId => own({ languageId })), ['sqlite', 'duckdb', undefined]);
});

test('Format Document and Format Selection write small changes, in all languages of SQL', () => {
  const text = 'select a  from t where b=1;\nselect  2;\n', shell = host(text); editing(shell, 'mysql');
  assert.deepEqual(shell.providers.document.selector, LANGUAGES.map(language => ({ language }))); assert.deepEqual(shell.providers.range.selector, shell.providers.document.selector);
  const edits = shell.providers.document.own.provideDocumentFormattingEdits(shell.document, { tabSize: 4, insertSpaces: true });
  assert.equal(shell.laid(edits), 'select a\nfrom t\nwhere b = 1;\nselect 2;\n');
  assert.ok(edits.every(({ range, newText }) => !newText.trim() && shell.document.offsetAt(range.end) - shell.document.offsetAt(range.start) < 3), 'the words are not written again');
  const second = shell.providers.range.own.provideDocumentRangeFormattingEdits(shell.document, new shell.Range(shell.place(text.indexOf('2')), shell.place(text.indexOf('2'))), { tabSize: 4, insertSpaces: true });
  assert.equal(shell.laid(second), 'select a  from t where b=1;\nselect 2;\n');
  assert.deepEqual(shell.told, []);
});

test('Do not keep line breaks of Reformat File counts for the next layout of that text alone', async () => {
  const text = 'select a,\n       b\nfrom t;', shell = host(text); editing(shell, 'mysql');
  const lay = () => shell.laid(shell.providers.document.own.provideDocumentFormattingEdits(shell.document, { tabSize: 4, insertSpaces: true }));
  assert.equal(lay(), text); await shell.commands['rocketbrain.sql.dropLineBreaks'](); assert.equal(lay(), 'select a, b\nfrom t;'); assert.equal(lay(), text);
  await shell.commands['rocketbrain.sql.dropLineBreaks'](); shell.document.version++; assert.equal(lay(), text, 'the text has changed since');
  await shell.commands['rocketbrain.sql.dropLineBreaks'](); await shell.commands['rocketbrain.sql.dropLineBreaks'](false); assert.equal(lay(), text, 'the window Reformat File has taken its wish back');
});

test('several chosen ranges are laid out at once, all without their line breaks', async () => {
  const text = 'select a,\n       b\nfrom t;\nselect 1,\n       2;\nselect c,\n       d\nfrom u;', shell = host(text); editing(shell, 'mysql'); const at = text.indexOf('select c'), ranges = [[0, 24], [at, at + 20]].map(([from, to]) => new shell.Range(shell.place(from), shell.place(to)));
  const lay = () => shell.laid(shell.providers.range.own.provideDocumentRangesFormattingEdits(shell.document, ranges, { tabSize: 4, insertSpaces: true }));
  assert.equal(lay(), text); await shell.commands['rocketbrain.sql.dropLineBreaks'](); assert.equal(lay(), 'select a, b\nfrom t;\nselect 1,\n       2;\nselect c, d\nfrom u;');
});

test('the indent is that of the editor: the width of a step, the size of a tab, and tabs or blanks', () => {
  const text = 'create procedure p() begin select 1; end;', lay = (options, asked, global) => { const shell = host(text, { options, global }); editing(shell, 'mysql'); return shell.laid(shell.providers.document.own.provideDocumentFormattingEdits(shell.document, asked)); };
  assert.equal(lay({ tabSize: 4 }, { tabSize: 2, insertSpaces: true }), 'create procedure p()\nbegin\n  select 1;\nend;');
  assert.equal(lay({ tabSize: 4 }, { tabSize: 8, insertSpaces: false }), 'create procedure p()\nbegin\n\t\tselect 1;\nend;');
  assert.equal(lay({ tabSize: 4 }, { tabSize: 4, insertSpaces: true }, { codeStyle: { KEYWORD_CASE: 2 } }), 'CREATE PROCEDURE p()\nBEGIN\n    SELECT 1;\nEND;');
});

test('the modes of the server decide what a quoted text is', () => {
  const text = 'select "a"  as b, \'C:\\\', \'  x  \'', lay = (dialect, modes) => { const shell = host(text); editing(shell, dialect, { modesOf: () => modes }); return shell.laid(shell.providers.document.own.provideDocumentFormattingEdits(shell.document, { tabSize: 4, insertSpaces: true })); };
  assert.equal(lay('mysql', ['ANSI_QUOTES', 'NO_BACKSLASH_ESCAPES']), 'select "a" as b, \'C:\\\', \'  x  \'');
  assert.equal(lay('mysql', []), text, 'the text has no end, so nothing changes');
});

test('without a dialect it is the first one that reads the text', () => {
  const lay = text => { const shell = host(text); editing(shell, undefined); return shell.laid(shell.providers.document.own.provideDocumentFormattingEdits(shell.document, { tabSize: 4, insertSpaces: true })); };
  assert.equal(lay('select a  from t'), 'select a\nfrom t');
  assert.equal(lay('select `a`  from t limit 3,4'), 'select `a`\nfrom t\nlimit 3,4');
  assert.equal(lay('create procedure p as begin null;  end;\n/\n'), 'create procedure p as\nbegin\n    null;\nend;\n/\n');
});

test('the command writes one step, tells what stayed as it was, and says so aloud when that is all', async () => {
  const shell = host("select  1;\nselect  'open"); editing(shell, 'mysql');
  await shell.commands['rocketbrain.sql.format'](); assert.equal(shell.text(), "select 1;\nselect  'open"); assert.equal(shell.editor.writes, 1);
  assert.deepEqual([shell.told, shell.errors], [['A quoted text or a comment has no end, so the SQL from line 2 on stays as it is.'], []]);
  await shell.commands['rocketbrain.sql.format'](); assert.equal(shell.editor.writes, 1); assert.deepEqual(shell.errors, ['Rocketbrain SQL: A quoted text or a comment has no end, so the SQL from line 2 on stays as it is.']);
  const done = host('select 1;'); editing(done, 'mysql'); await done.commands['rocketbrain.sql.format'](); assert.deepEqual([done.editor.writes, done.told, done.errors], [0, [], []]);
  const other = host('x', { language: 'java' }); editing(other, 'mysql'); await other.commands['rocketbrain.sql.format'](); assert.deepEqual(other.errors, ['Rocketbrain SQL: Open a SQL document.']);
  assert.equal(skippedMessage('a\nb\nc', [{ start: 2, reason: 'unknown' }, { start: 4, reason: 'tokens' }], true), '2 statements could not be read and stay as they are. The first one is in line 2.');
});

test('two lists of changes become one, which makes the same text and leaves alone what stays', () => {
  let seed = 11; const random = most => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % most;
  const changes = text => { const out = []; for (let at = random(4); at <= text.length;) { const end = Math.min(text.length, at + random(4)), own = 'xyzuvw'.slice(random(4), random(7)); if (end > at || own) out.push({ start: at, end, text: own }); at = end + 1 + random(5); } return out; };
  for (let round = 0; round < 3000; round++) {
    const text = 'abcdefghijklmnopqrst'.slice(0, random(20)), first = changes(text), middle = apply(text, first), later = changes(middle);
    assert.equal(apply(text, joined(text, first, later)), apply(middle, later), JSON.stringify({ text, first, later }));
  }
  assert.deepEqual(joined('select a.x from t', [{ start: 7, end: 8, text: 'b' }], [{ start: 10, end: 11, text: '\n' }]), [{ start: 7, end: 8, text: 'b' }, { start: 10, end: 11, text: '\n' }]);
  assert.deepEqual(joined('abc', [{ start: 1, end: 2, text: 'x' }], [{ start: 1, end: 2, text: 'b' }]), [], 'what is taken back is no change');
});

test('the preview of the page shows a sample of its tab, laid out with its settings', () => {
  const tabs = [...Object.keys(PAGE), 'Tabs and Indents'], dialects = ['SQL2016', 'MySQL', 'MariaDB', 'PostgreSQL', 'Oracle', 'Microsoft SQL Server', 'SQLite', 'DuckDB'];
  for (const tab of tabs) for (const dialect of dialects) {
    const { text, words } = previewOf({ tab, dialect }), grammar = dialect === 'Microsoft SQL Server' ? 'sqlserver' : dialect; assert.ok(words.length > 5, `${tab} ${dialect}`);
    const again = layout(text, { dialect: tab === 'Code' && dialect === 'SQL2016' ? 'mysql' : grammar }); assert.deepEqual([again.skipped, again.edits], [[], []], `${tab} ${dialect} is understood and stays as it is`);
    let last = 0; for (const [from, to] of words) { assert.ok(from >= last && to > from); last = to; }
  }
  const { text, words } = previewOf({ tab: 'Case', dialect: 'MySQL', style: { KEYWORD_CASE: 2, IDENTIFIER_CASE: 1 } }); assert.match(text, /^CREATE TABLE customer_order\n\(\n/); assert.ok(words.every(([from, to]) => text.slice(from, to) === text.slice(from, to).toUpperCase() || /^(Int|Varchar|Date)$/.test(text.slice(from, to))));
  assert.match(previewOf({ tab: 'Tabs and Indents', dialect: 'MySQL', indent: { size: 2, tabSize: 2, useTabs: true } }).text, /\n\tid /); assert.match(previewOf({ tab: 'Queries', style: { DISABLE_FORMATTING: true } }).text, /^with recent as \(select customer_id, max/);
  assert.equal(previewOf().text, previewOf({ tab: 'Queries', dialect: 'SQL2016', style: { nothing: 1 }, indent: { size: -1 } }).text);
});

test('most rows of a tab change something in its preview', () => {
  // The rows that the samples of these dialects do not show: rare statements, or a choice that waits for another setting.
  const dialects = ['MySQL', 'PostgreSQL', 'Oracle', 'Microsoft SQL Server'], silent = [];
  for (const [tab, groups] of Object.entries(PAGE)) {
    const before = dialects.map(dialect => previewOf({ tab, dialect }).text);
    for (const [label, field, usual, choices] of groups.flatMap(([, rows]) => rows)) {
      if (WITHOUT_EFFECT.has(field)) continue;
      const others = choices ? choices.map(([, value]) => value).filter(value => value !== usual) : [!usual];
      if (!others.some(value => dialects.some((dialect, at) => previewOf({ tab, dialect, style: { [field]: value } }).text !== before[at]))) silent.push(`${tab} | ${label}`);
    }
  }
  assert.ok(silent.length < (ROWS.length - WITHOUT_EFFECT.size) / 4, silent.join('\n'));
});

test('the names of Code Generation go to the window for tables, the usual ones do not', () => {
  const style = cleanStyle({ PRIMARY_KEY_NAME_TEMPLATE: '{table}_pk', FOREIGN_KEY_NAME_TEMPLATE: 'fk_{table}', INDEX_NAME_TEMPLATE: ' ', KEYWORD_CASE: 'upper' });
  assert.deepEqual(style, { FOREIGN_KEY_NAME_TEMPLATE: 'fk_{table}' }); assert.deepEqual(nameTemplates(style), { keys: undefined, foreignKeys: 'fk_{table}', indexes: undefined });
});
