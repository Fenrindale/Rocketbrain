'use strict';

// A console or SQL file of thousands of statements works as a short one does: the statement at the caret runs, the suggestions
// come, the parameters are found, the text is formatted and checked.

const test = require('node:test');
const assert = require('node:assert/strict');
const { eachStatement, splitVisibleStatements, statementsFrom, statementEndBefore, statementBounds, lastStatement, caretOnStatement,
  resolveQueryExecution, MAX_SQL_LENGTH } = require('../src/db/query-execution-settings');
const { statementRangeAt } = require('../src/sql');
const { suggestSql } = require('../src/db/sql-suggest');
const { formatSql } = require('../src/db/sql-format');
const { createLongChecks } = require('../src/db/sql-long-checks');
const { registerSQLAnalysis } = require('../src/db/sql-vscode');

const row = at => `insert into shelf (id, title, remark) values (${at}, 'book ${at}', 'it''s (one) -- of; many');`;
const script = count => Array.from({ length: count }, (_, at) => row(at)).join('\n') + '\n';
const elapsed = work => { const from = process.hrtime.bigint(); work(); return Number(process.hrtime.bigint() - from) / 1e6; };

test('Execute runs the statement at the caret of 20,000 statements, in well under a second', () => {
  const text = script(20000), options = { dialect: 'mysql', noBackslashEscapes: false };
  assert.ok(Buffer.byteLength(text) > 1024 * 1024);
  for (const number of [0, 1, 99, 100, 101, 9999, 19999]) {
    const start = text.indexOf(row(number)), caret = start + 12;
    let decision;
    const took = elapsed(() => { decision = resolveQueryExecution({ text, caretOffset: caret, ...options }); });
    assert.deepEqual(decision, { kind: 'execute', scope: 'statement', statements: [row(number)],
      marks: [{ start, end: start + row(number).length - 1 }], ranges: [{ start: number ? start - 1 : 0, end: start + row(number).length }] });
    assert.ok(took < 1000, `statement ${number} took ${took} ms`);
    const offered = elapsed(() => { decision = resolveQueryExecution({ text, caretOffset: caret, wholeScript: true, ...options }); });
    assert.deepEqual([decision.selected, decision.candidates.map(item => item.sql.length)], [0, [row(number).length, text.length - 1]]); assert.ok(offered < 1000, `the list for statement ${number} took ${offered} ms`);
  }
  // Between two statements nothing runs, and a selection of many statements gives them all.
  assert.deepEqual(resolveQueryExecution({ text: text.replace(row(500) + '\n', row(500) + '\n\n'), caretOffset: text.indexOf(row(501)), ...options }),
    { kind: 'none', reason: 'caret-outside-statement' });
  const from = text.indexOf(row(300)), to = text.indexOf(row(700));
  const chosen = resolveQueryExecution({ text, caretOffset: to, selectionStart: from, selectionEnd: to, ...options });
  assert.equal(chosen.statements.length, 400);
  assert.equal(chosen.statements[399], row(699));
});

test('a text is read once: the same question again, and a key later, need no second reading', () => {
  const text = script(20000), options = { dialect: 'postgresql' };
  const at = (value, caret) => statementsFrom(value, caret, options).next().value;
  assert.equal(at(text, text.length - 5).sql, row(19999));
  // The reading above is kept, and the answers below come from it: the editor hands out its text as a new string every time,
  // and a key behind the caret changes nothing before it. Reading the text anew takes many times as long.
  const copies = Array.from({ length: 40 }, (_, number) => number % 2 ? Buffer.from(text).toString() : Buffer.from(text.slice(0, -3) + ' ' + text.slice(-3)).toString());
  const again = elapsed(() => { for (const copy of copies) assert.equal(at(copy, text.length - 5).start, text.length - row(19999).length - 2); }) / copies.length;
  const fresh = Math.min(...[1, 2, 3].map(() => elapsed(() => assert.equal([...eachStatement(text, options)].length, 20000))));
  assert.ok(again < fresh / 3, `asking again took ${again} ms, reading anew ${fresh} ms`);
});

test('what is kept of a text answers as a fresh reading does, after any change', () => {
  const samples = {
    mysql: "select 1;\nDELIMITER //\ncreate procedure p() begin select 'a;b'; select 2; end//\nselect 3//\nDELIMITER ;\n/*!40101 set names x */;\nselect `a;` from t; # note ;\nselect 'x\\'y';\ninsert into t values (1);",
    mariadb: "select 1; DELIMITER $$\nDELIMITER $$\nselect END$$ select 2$$\nDELIMITER ;\nselect 3;",
    sqlserver: "select 1\nGO\nselect [a;b] from t;\nselect 2\nGO 3\nbegin select 1; end;\nselect 3",
    oracle: "select q'[a;b]' from dual;\nbegin null; end;\n/\ncreate procedure p as begin null; end;\n/\nselect 2 from dual;",
    postgresql: "select $$a;b$$; select $tag$ ; $tag$;\nselect E'a\\'b;'; /* a /* nested ; */ b */ select 2;\nselect 3",
    sqlite: 'select [a;b], "c;d" from t; -- note ;\nselect 2;\n\nselect 3;  '
  };
  let seed = 20261223;
  const random = below => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % below; };
  const read = (walk, offset) => { const found = []; let failure; try { for (const item of walk()) if (item.end >= offset) found.push([item.start, item.end, item.firstCode, item.lastCode, item.sql, item.nestedRanges.length]); } catch (error) { failure = error.message; } return { found, failure }; };
  const signs = [';', "'", '"', ' ', '\n', 'a', '/', '*', '-', '$', 'GO', '(', ')', 'DELIMITER ;;\n', '\\'];
  for (const [dialect, sample] of Object.entries(samples)) {
    const options = { dialect, noBackslashEscapes: false };
    let text = sample;
    for (let round = 0; round < 400; round++) {
      const offset = random(text.length + 1);
      assert.deepEqual(read(() => statementsFrom(text, offset, options), 0), read(() => eachStatement(text, options), offset), `${dialect}, round ${round}, offset ${offset}: ${JSON.stringify(text)}`);
      const whole = read(() => eachStatement(text, options), 0);
      assert.equal(statementEndBefore(text, offset, options), whole.found.filter(item => item[1] <= offset).at(-1)?.[1] ?? 0);
      if (!whole.failure) {
        assert.deepEqual(lastStatement(text, options)?.sql, whole.found.at(-1)?.[4]);
        const bounds = statementBounds(text, options);
        assert.deepEqual([bounds.starts, bounds.ends], [whole.found.map(item => item[0]), whole.found.map(item => item[1])]);
      }
      // The next text: a sign more or a piece less, anywhere. Now and then the sample again, as when another file is asked about.
      const place = random(text.length + 1);
      text = round % 97 === 96 ? sample : random(3) ? text.slice(0, place) + signs[random(signs.length)] + text.slice(place) : text.slice(0, place) + text.slice(place + 1 + random(4));
    }
  }
});

test('an open quote behind the caret keeps nothing before it from running', () => {
  const text = "select 1;\nselect 2;\nselect 'open";
  assert.deepEqual(resolveQueryExecution({ text, caretOffset: 12, noBackslashEscapes: false }).statements, ['select 2;']);
  assert.throws(() => resolveQueryExecution({ text, caretOffset: text.length, noBackslashEscapes: false }), /quote at offset 27 is not closed/u);
  assert.equal(caretOnStatement(text, 12), true);
  assert.equal(caretOnStatement(text, text.length), true);
  assert.equal(caretOnStatement('select 1;\n\n', 10), false);
});

test('the statement of another engine is found in a long text, and the last one behind the end', () => {
  const text = script(3000) + '\n-- the end\n';
  assert.equal(statementRangeAt(text, text.indexOf(row(2500)) + 4, { dialect: 'postgresql' }).sql, row(2500));
  assert.equal(statementRangeAt(text, text.length, { dialect: 'postgresql' }).sql, row(2999));
  assert.equal(statementRangeAt('', 0, { dialect: 'h2' }).sql, '');
});

test('a text of more than 20 MB is not run from an editor, and says so', () => {
  assert.throws(() => resolveQueryExecution({ text: ' '.repeat(MAX_SQL_LENGTH + 1), caretOffset: 0 }), /at most 20 MB/u);
  assert.equal(splitVisibleStatements('select 1;'.repeat(5000), {}).length, 5000);
});

test('suggestions come at the end and in the middle of a long console', () => {
  const catalog = { database: 'main', tables: [{ name: 'shelf', columns: [{ name: 'id', type: 'integer' }, { name: 'title', type: 'text' }, { name: 'remark', type: 'text' }] }], views: [] };
  for (const dialect of ['sqlite', 'mysql', 'postgresql']) {
    const text = script(4000) + 'select ti from shelf', caret = text.length - ' from shelf'.length;
    assert.ok(Buffer.byteLength(text) > 128 * 1024);
    const found = suggestSql(text, caret, { dialect, catalog });
    assert.deepEqual([found.start, found.end], [caret - 2, caret]);
    assert.deepEqual(found.items.filter(item => item.kind === 'column').map(item => item.label), ['id', 'title', 'remark'], dialect);
    const middle = text.indexOf(row(2000)) + 'insert into '.length;
    assert.ok(suggestSql(text, middle, { dialect, catalog }).items.some(item => item.label === 'shelf'), dialect);
    // A comment behind the last statement, and a text that is not closed, offer nothing.
    assert.deepEqual(suggestSql(script(4000) + '-- note ', script(4000).length + 8, { dialect, catalog }).items, []);
    assert.deepEqual(suggestSql(script(4000) + "select 'ti", script(4000).length + 10, { dialect, catalog }).items, []);
  }
});

test('a long script is formatted like a short one, and rows too long to read stay as they are', () => {
  const one = at => `select id,   title from shelf where id = ${at} and title = 'a; ${at}';`, done = at => `select id,\n  title\nfrom shelf\nwhere id = ${at} and title = 'a; ${at}';`;
  const routine = 'DELIMITER //\nCREATE PROCEDURE tidy() BEGIN select 1; select 2; END//\nDELIMITER ;';
  const rows = `INSERT INTO shelf VALUES ${Array.from({ length: 30000 }, (_, at) => `(${at},'x')`).join(',')};`;
  const parts = Array.from({ length: 2500 }, (_, at) => at === 1200 ? routine : at === 1800 ? rows : one(at));
  const text = parts.join('\n') + '\n', formatted = formatSql(text, { sqlMode: [] });
  assert.ok(Buffer.byteLength(text) > 128 * 1024 && Buffer.byteLength(rows) > 128 * 1024);
  const lines = formatted.split('\n');
  assert.equal(formatted.startsWith(done(0) + '\n' + done(1) + '\n'), true);
  assert.equal(formatted.endsWith(done(2499) + '\n'), true);
  assert.ok(formatted.includes('\n' + rows + '\n' + done(1801) + '\n'));
  assert.ok(formatted.includes(done(1199) + '\nDELIMITER //\n') && formatted.includes('//\nDELIMITER ;\n' + done(1201)));
  assert.equal(lines.filter(line => line === 'from shelf').length, 2498);
  assert.equal(formatSql(formatted, { sqlMode: [] }), formatted);
  assert.throws(() => formatSql(text + "select 'open", { sqlMode: [] }));
});

test('scripts of every length are formatted, also where the reader stops at its number of tokens', () => {
  const times = (count, one) => Array.from({ length: count }, (_, at) => one(at)).join('\n');
  for (const count of [2000, 2200, 3500, 4600]) {
    assert.equal(formatSql(times(count, () => 'select a,b from t where x=1;')), times(count, () => 'select a,b\nfrom t\nwhere x=1;'), `${count} short queries`);
  }
  const numbers = Array.from({ length: 20 }, (_, at) => at).join(',');
  for (const count of [1000, 1500, 3000]) {
    assert.equal(formatSql(times(count, at => `insert into m (id) values (${at}, ${numbers});`)), times(count, at => `insert into m (id)\nvalues (${at}, ${numbers});`), `${count} rows of numbers`);
  }
  // One statement alone that is too long stays as it is, and the ones around it do not.
  const rows = `insert into t  values ${Array.from({ length: 6000 }, (_, at) => `(${at},1)`).join(',')};`;
  assert.ok(Buffer.byteLength(rows) < 128 * 1024);
  assert.equal(formatSql(rows), rows);
  assert.equal(formatSql(`select a  from t;\n${rows}\nselect b  from t;`), `select a\nfrom t;\n${rows}\nselect b\nfrom t;`);
  // So does what stands between two DELIMITER lines, and only that.
  const program = `DELIMITER $$\ncreate procedure p()\nbegin\n${times(3500, () => 'select a,b  from t where x=1;')}\nend$$\nDELIMITER ;`;
  assert.equal(formatSql(`select a  from t;\n${program}\nselect b  from t;\nselect c  from t;`), `select a\nfrom t;\n${program}\nselect b\nfrom t;\nselect c\nfrom t;`);
  // Below 128 KiB as written and above it with its new lines.
  const wide = at => `select first_long_column_name, second_long_column_name, third_long_column_name from shelf_${at} where id = ${at};`, options = { indent: '        ' };
  const text = times(1100, wide), formatted = formatSql(text, options);
  assert.ok(Buffer.byteLength(text) < 128 * 1024 && Buffer.byteLength(formatted) > 128 * 1024);
  assert.equal(formatted, times(1100, at => wide(at).replaceAll(', ', `,\n${options.indent}`).replace(' from ', '\nfrom ').replace(' where ', '\nwhere ')));
  // What is wrong with a text is still said, wherever it stands.
  const long = times(3500, () => 'select a,b from t where x=1;');
  assert.throws(() => formatSql(`${long}\nselect (1;\n${long}`), /parenthes/u);
  assert.throws(() => formatSql(`${long}\nselect 'open`), /quote/u);
});

test('checks of a long text keep what they read and go on where they stopped', () => {
  let clock = 0, reads = [];
  const checks = createLongChecks({ budgetMs: 10, most: 3, now: () => clock });
  const read = (source, changed) => { clock += 4; reads.push(source.trim()); return { report: /bad/u.test(source) ? { changed } : undefined, changes: /^\s*use\b/u.test(source) }; };
  const text = 'select 1; bad 2; select 3; use other; bad 5; select 6; bad 7; bad 8;', options = { dialect: 'mysql', noBackslashEscapes: false };
  const first = checks.pass('a', text, options, 'catalog', read);
  // Each statement takes four of the ten milliseconds of a pass: the fourth finds the time over.
  assert.deepEqual([reads, first.pending, first.reports.length], [['select 1;', 'bad 2;', 'select 3;'], true, 1]);
  clock += 100;
  assert.equal(checks.pass('a', text, options, 'catalog', read).pending, true);
  clock += 100;
  const second = checks.pass('a', text, options, 'catalog', read);
  assert.deepEqual([reads.slice(3), second.pending], [['use other;', 'bad 5;', 'select 6;', 'bad 7;', 'bad 8;'], false]);
  // Only the first three that have something to say are told; those behind `use` know that the catalog changed.
  assert.deepEqual(second.reports, [{ start: 9, end: 16, report: { changed: false } }, { start: 37, end: 44, report: { changed: true } }, { start: 54, end: 61, report: { changed: true } }]);
  // A key in one statement: that one alone is read again.
  reads = []; clock += 100;
  const edited = text.replace('select 6', 'select 66'), third = checks.pass('a', edited, options, 'catalog', read);
  assert.deepEqual([reads, third.pending, third.reports.map(item => item.start)], [['select 66;'], false, [9, 37, 55]]);
  // Another catalog: all is read anew. A statement that left the text is forgotten.
  reads = []; clock += 100;
  checks.pass('a', 'bad 2; select 1;', options, 'other catalog', read);
  assert.deepEqual(reads, ['bad 2;', 'select 1;']);
  reads = []; clock += 100;
  checks.pass('a', 'bad 9; select 1;', options, 'other catalog', read);
  checks.pass('a', 'bad 2; select 1;', options, 'other catalog', read);
  assert.deepEqual(reads, ['bad 9;', 'bad 2;']);
});

function host(source, { catalog, options = {} }) {
  const collection = new Map(), events = {};
  class Emitter { listeners = new Set(); event = listener => { this.listeners.add(listener); return { dispose: () => this.listeners.delete(listener) }; }; fire(value) { for (const listener of this.listeners) listener(value); } dispose() {} }
  class Range { constructor(start, end) { Object.assign(this, { start, end }); } }
  const lineStarts = [0]; for (let at = source.indexOf('\n'); at >= 0; at = source.indexOf('\n', at + 1)) lineStarts.push(at + 1);
  const positionAt = offset => { let low = 0, high = lineStarts.length - 1; while (low < high) { const middle = low + high + 1 >> 1; if (lineStarts[middle] <= offset) low = middle; else high = middle - 1; } return { line: low, character: offset - lineStarts[low] }; };
  const uri = { scheme: 'file', toString: () => 'file:///fixture/long.sql' }, document = { uri, languageId: 'sql', version: 1, isClosed: false, getText: () => source, positionAt };
  const vscode = { EventEmitter: Emitter, Range, DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2 }, Diagnostic: class { constructor(range, message, severity) { Object.assign(this, { range, message, severity }); } },
    languages: new Proxy({ createDiagnosticCollection: () => ({ clear: () => collection.clear(), set: (target, values) => collection.set(target.toString(), values), delete: target => collection.delete(target.toString()), dispose() {} }) }, { get: (target, name) => target[name] ?? (() => ({ dispose() {} })) }),
    window: { activeTextEditor: { document }, showErrorMessage: async () => {} }, commands: { registerCommand: () => ({ dispose() {} }) },
    workspace: { isTrusted: true, textDocuments: [document], getConfiguration: () => ({ get: (key, value) => value }) } };
  for (const name of ['onDidChangeTextDocument', 'onDidCloseTextDocument', 'onDidChangeConfiguration']) { events[name] = new Emitter(); vscode.workspace[name] = events[name].event; }
  const api = registerSQLAnalysis({}, vscode, { catalog: async () => catalog, onDidChangeDatabase: new Emitter().event, catalogSnapshot: () => catalog, desktop: true, ...options });
  return { api, document, diagnostics: () => collection.get(uri.toString()) };
}
const people = { database: 'app', dialect: 'mysql', sqlMode: [], tableNameCaseSensitive: false, visibility: 'current-account', loadedAt: 'observed', coverage: { tables: 'loaded', columns: 'loaded' },
  tables: [{ name: 'people', columns: [{ name: 'id', type: 'bigint', nullable: false }, { name: 'name', type: 'varchar(100)', nullable: false }] }], views: [] };
const settled = async (read, done) => { for (let tries = 0; tries < 400 && !done(read()); tries++) await new Promise(resolve => setTimeout(resolve, 25)); return read(); };
const told = list => (list ?? []).map(item => [item.range.start.line, item.code]);

test('a SQL file longer than 128 KiB is checked to its last statement, and nothing says that it is long', async () => {
  const lines = Array.from({ length: 3000 }, (_, at) => at === 2990 ? 'update people set name = concat(name);' : at === 2995 ? 'select p.missing from people p;' : `select p.id, p.name from people p where p.id = ${at};`);
  const h = host(lines.join('\n') + '\n', { catalog: people });
  try {
    assert.ok(Buffer.byteLength(h.document.getText()) > 128 * 1024);
    assert.equal(h.api.analyzeDocument(h.document).reason, 'document-size-limit');
    assert.deepEqual(told(await settled(h.diagnostics, found => found?.length === 2)), [[2990, 'sql.dml.noWhere'], [2995, 'sql.name.column']]);
  } finally { h.api.dispose(); }
});

test('a console of more than a hundred statements is checked behind the hundredth too', async () => {
  const lines = Array.from({ length: 180 }, (_, at) => at === 150 ? 'delete from people;' : at === 170 ? 'select p.nothing from people p;' : `select p.id from people p where p.id = ${at};`);
  const mysql = host(lines.join('\n') + '\n', { catalog: people, options: { isProfileConsole: () => true, profileCatalog: { key: () => 'session-1', read: async () => ({ ...people, semanticContextObserved: true }) } } });
  const other = host(lines.join('\n') + '\n', { catalog: null, options: { isProfileConsole: () => true, liveDialect: () => 'postgresql', profileCatalog: { key: () => 'session-2', read: async () => undefined } } });
  try {
    mysql.api.analyzeDocument(mysql.document); other.api.analyzeDocument(other.document);
    assert.deepEqual(told(await settled(mysql.diagnostics, found => found?.length === 2)), [[150, 'sql.dml.noWhere'], [170, 'sql.name.column']]);
    // The console of another engine is warned about its unsafe statements, at the word that names them.
    const found = await settled(other.diagnostics, list => list?.length === 1);
    assert.deepEqual([told(found), found[0].range.start.character, found[0].range.end.character], [[[150, 'sql.dml.noWhere']], 0, 6]);
  } finally { mysql.api.dispose(); other.api.dispose(); }
});
