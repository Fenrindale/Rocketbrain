'use strict';

// The user parameters of SQL (src/db/parameter-patterns.js): what is found, what it is called, and what a run puts in its place.
const assert = require('node:assert/strict');
const test = require('node:test');
const { HOSTS, STANDARD, createFinder, expressionOf, patternsFor, readPatterns, readUserParameters, unusualPatterns } = require('../src/db/parameter-patterns');
const { parameters, withParameters } = require('../src/db/sql-lexis');
const { scanSqlConsoleParameters } = require('../src/db/sql-console-parameters');

const settings = (more = {}) => ({ ...readUserParameters(() => undefined), ...more }), usual = (dialect = 'mysql', more) => patternsFor(settings(more), { dialect });
const keys = (sql, dialect = 'mysql', patterns = usual(dialect)) => parameters(sql, dialect, patterns).map(({ key, kind }) => kind === 'positional' ? `#${key}` : key);
const own = (...patterns) => patternsFor(settings({ patterns: readPatterns(patterns.map(pattern => ({ pattern }))) }));

test('braces and parentheses behind a dollar are asked for at first, and the other signs are left to SQL', () => {
  assert.deepEqual(keys('select ${a}, $(b c), :d, ? from t where x = ${a}'), ['a', 'b c', 'd', '#1', 'a']);
  assert.deepEqual(keys("select '${a}', `${b}`, \"${c}\" -- ${d}\n/* ${e} */"), [], 'not in texts, names and comments');
  assert.deepEqual(keys('select 5 %name, x %(name)s, $a$ from t'), []); assert.deepEqual(keys('select 1 # ${a}#'), [], 'a comment of MySQL');
  assert.deepEqual(keys("select :'name', :other", 'postgresql'), ['name', 'other']); assert.deepEqual(keys("select :'name'"), []);
  assert.deepEqual(keys('select $${a}$$, $x$ ${b} $x$, ${c}', 'postgresql'), ['c'], 'not in the quotes of PostgreSQL');
  assert.deepEqual(keys('select ${}, ${}'), ['#1', '#2'], 'without a name each place is one of its own');
});

test('a group is the name, and without a group each place is asked for', () => {
  assert.deepEqual(keys('a = %x or b = %x or c = ?', 'mysql', own('%\\w+')), ['#1', '#2', '#3']); assert.deepEqual(keys('a = %x or b = %x', 'mysql', own('%(\\w+)')), ['x', 'x']);
  assert.deepEqual(keys('x = &a.b;', 'oracle', own('&(\\w+)\\.?')), ['a']); assert.deepEqual(keys('@{a} @{b}', 'mysql', own('(?:@)\\{(\\w)\\}')), ['a', 'b'], 'a group that is not kept is no name');
  // An earlier pattern goes first where two begin at one place, and a pattern goes before a comment.
  assert.deepEqual(keys('#one# two #three', 'mysql', own('#(\\w+)#')), ['one']); assert.deepEqual(keys('<<a>>', 'mysql', own('<<(\\w)>>', '<(<\\w>)>')), ['a']); assert.deepEqual(keys('<<a>>', 'mysql', own('<(<\\w>)>', '<<(\\w)>>')), ['<a>']);
});

test('the box for texts looks into single quotes only, and shows the text', () => {
  const patterns = usual('mysql', { inStrings: true }); assert.deepEqual(keys("select '${a} and ${b}', `${c}`, \"${f}\", ':d ?' -- ${e}", 'mysql', patterns), ['a', 'b']);
  assert.deepEqual(scanSqlConsoleParameters("select '${in} text' as a, 'it''s ${out}' as b, ${in} + 1", { patterns }).rows.map(row => [row.name, row.context, row.occurrences]), [['in', "'_ text'", 2], ['out', "'it''s _'", 1]]);
  assert.equal(withParameters("select '${a}!' as x, ${a}", 'mysql', ({ key }) => ({ a: 'one' })[key], patterns), "select 'one!' as x, one");
  assert.equal(withParameters("select '${a}!', ${a}, ${none}", 'mysql', ({ key }) => ({ a: "'one'" })[key], usual()), "select '${a}!', 'one', NULL");
});

test('the boxes and the languages decide where a pattern is used', () => {
  assert.equal(usual('mysql', { inConsoles: false }), undefined); assert.equal(patternsFor(settings({ inLiterals: false }), { place: 'literals', language: 'java' }), undefined);
  const at = (language, text) => { const find = createFinder(text, patternsFor(settings(), { place: 'literals', language })), found = []; for (let i = 0; i < text.length; i++) { const hit = find(i); if (hit) { found.push(text.slice(hit.start, hit.end)); i = hit.end - 1; } } return found; };
  assert.deepEqual(at('xml', '#id# %name ${x}'), ['#id#', '${x}']); assert.deepEqual(at('python', '%(id)s %name $a.b$ V$SESSION'), ['%(id)s', '%name', '$a.b$']); assert.deepEqual(at('java', '%(id)s %name #a.b#'), ['%name', '#a.b#']);
  const list = readPatterns([{ pattern: '%(\\w+)', scripts: false }, { pattern: '&(\\w+)', literals: false, languages: ['oracle'] }, { pattern: '@@(\\w+)', languages: ['sql'] }]);
  const inScript = dialect => patternsFor(settings({ patterns: list }), { dialect })?.list.length ?? 0; assert.deepEqual([inScript('mysql'), inScript('oracle')], [1, 2]);
});

test('the reader of SQL takes a pattern of the user for a parameter', t => {
  const { setUserPatterns, tokenize } = require('../src/db/syntax/tokens'), { parseScript } = require('../src/db/syntax'); t.after(() => setUserPatterns(undefined));
  const found = (sql, dialect = 'mysql') => { const { tokens, statements } = parseScript(sql, { dialect }); return [tokens.filter(({ kind }) => kind === 'parameter').map(({ value }) => value), statements.every(({ tree }) => tree)]; };
  const own = 'select * from orders where id = @{id} and label = @{label};'; assert.equal(found(own)[1], false, 'nobody else knows it');
  const read = settings({ patterns: [...readPatterns(undefined), ...readPatterns([{ pattern: '@\\{(\\w+)\\}', languages: ['mysql'] }])] }); setUserPatterns(dialect => unusualPatterns(read, dialect));
  assert.deepEqual(found(own), [['@{id}', '@{label}'], true]); assert.deepEqual(found("select :'name'", 'postgresql'), [[":'name'"], true]);
  assert.deepEqual(found("select t_${year}.a, ${b}_c, $(d), '@{no}' from t_${year} -- @{no}")[0], ['t_${year}', '${b}_c', '$(d)', 't_${year}'], 'what it knows by itself stays as it was');
  assert.ok(tokenize('a @{b} c', 'mysql', { from: 2, to: 5 }).tokens.every(({ kind, end }) => kind !== 'parameter' && end <= 5), 'not beyond the part that is read'); assert.equal(unusualPatterns(settings(), 'mysql'), undefined);
});

test('a setting is read with care, and an empty list has no patterns', () => {
  assert.equal(readPatterns(undefined).length, 8); assert.equal(readPatterns(null).length, STANDARD.length); assert.deepEqual(readPatterns([]), []); assert.equal(patternsFor(settings({ patterns: [] })), undefined);
  assert.deepEqual(readPatterns([{ pattern: 'a' }, { pattern: '' }, {}, null, { pattern: 'b', scripts: false, languages: ['java', 'java', 'cobol'] }]), [{ pattern: 'a', scripts: true, literals: true }, { pattern: 'b', scripts: false, literals: true, languages: ['java'] }]);
  // A wrong expression and one that finds nothing at all do not disturb the others.
  assert.deepEqual(keys('%a (', 'mysql', own('(', 'x*', '%(\\w)')), ['a']); assert.ok(HOSTS.includes('java'));
});

test('the ends of a text are written as in Java', () => {
  assert.ok(expressionOf('\\Aab\\z').test('ab')); assert.equal(expressionOf('\\Aab\\z').test('ab\n'), false); assert.ok(expressionOf('ab\\Z').test('ab\n')); assert.ok(expressionOf('\\Q$(a)\\E+').test('$(a))')); assert.ok(expressionOf('[\\]A]').test('A')); assert.throws(() => expressionOf('('));
});

test('the window of the parameters has them with the expression they stand in', () => {
  const { rows } = scanSqlConsoleParameters('select * from ${table} where label = ${label} and id = ${label}', { dialect: 'mysql', patterns: usual() });
  assert.deepEqual(rows.map(({ name, kind, context, occurrences }) => [name, kind, context, occurrences]), [['table', 'named', '', 1], ['label', 'named', 'label = _', 2]]);
});

test('a long text is read in one go', () => {
  const sql = 'insert into t values (1, ${a});\n'.repeat(60000), from = process.hrtime.bigint(); assert.equal(keys(sql).length, 60000); assert.ok(Number(process.hrtime.bigint() - from) / 1e6 < 6000);
});
