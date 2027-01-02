'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  DEFAULTS, OPTIONS, supportedChoices, validateSettings, readQueryExecutionSettings,
  splitVisibleStatements, resolveQueryExecution
} = require('../src/db/query-execution-settings');

test('H2 Execute offers the inner SELECT first only when the caret is in that query', () => {
  const select = 'select n from public.qa_rules where n = 7 order by n';
  for (const prefix of ['explain ', 'EXPLAIN ANALYZE ', 'Explain /* SELECT */ Analyze // select\n']) {
    const text = prefix + select + ';';
    const at = (caretOffset, extra) => resolveQueryExecution({ text, dialect: 'h2', caretOffset, ...extra });
    const ask = at(text.indexOf('qa_rules'));
    assert.equal(ask.kind, 'reviewRequired');
    assert.deepEqual(ask.candidates.map(c => c.sql), [select, text]);
    assert.equal(ask.selected, 0);
    assert.deepEqual(ask.candidates.map(c => text.slice(c.start, c.end)), [select, text]);
    for (const offset of [2, prefix.length - 1, text.length - 1, text.length]) assert.deepEqual(at(offset).statements, [text]);
    assert.deepEqual(at(prefix.length + 3, { selectionStart: 0, selectionEnd: text.length }).statements, [text]);
    assert.deepEqual(at(prefix.length + 3, { dialect: 'postgresql' }).statements, [text]);
  }
  const sql = 'EXPLAIN SELECT 1 UNION ALL SELECT 2;', text = `select 0;\n${sql}`;
  const ask = resolveQueryExecution({ text, dialect: 'h2', wholeScript: true, caretOffset: text.indexOf('1') });
  assert.deepEqual(ask.candidates.map(c => c.sql), ['SELECT 1', 'SELECT 1 UNION ALL SELECT 2', sql, text]);
  assert.equal(ask.selected, 1);
  for (const text of ['EXPLAIN UPDATE t SET x = 1', 'EXPLAIN ANALYZE DELETE FROM t', "SELECT 'EXPLAIN SELECT 1'", 'EXPLAIN /* select */ TABLE t'])
    assert.deepEqual(resolveQueryExecution({ text, dialect: 'h2', caretOffset: text.length - 2 }).statements, [text]);
});

test('a script of Generic SQL is cut at the semicolons, and where a statement begins without one', () => {
  const [whenValid, always, never] = OPTIONS.splitGenericAnsi, mine = (text, caret, splitGenericAnsi, more = {}) => resolveQueryExecution({ text, dialect: 'generic', caretOffset: caret, ...more }, { ...DEFAULTS, splitGenericAnsi });
  const whole = (text, choice, dialect = 'generic') => resolveQueryExecution({ text, dialect, selectionStart: 0, selectionEnd: text.length, caretOffset: 0 }, { ...DEFAULTS, splitGenericAnsi: choice }).statements;
  const two = 'select a from t where b = 1\n  update t set a = 2;\nselect 3';
  assert.deepEqual([whenValid, always, never].map(choice => whole(two, choice)), [['select a from t where b = 1', 'update t set a = 2;', 'select 3'], ['select a from t where b = 1', 'update t set a = 2;', 'select 3'], ['select a from t where b = 1\n  update t set a = 2;', 'select 3']]);
  // What is not known is left whole by the first choice, and the second one cuts it all the same.
  for (const text of ['frobnicate t\nselect 1', 'copy a from b\nselect 1']) assert.deepEqual([whole(text, whenValid).length, whole(text, always).length], [1, 2], text);
  for (const text of ['insert into a\nselect 1', 'create view v as\nselect 1', 'with x as (select 1)\nselect * from x', 'select 1\nunion\nselect 2', 'create procedure p() begin select 1;\nselect 2;\nend', "select 'a\nselect 1'", '-- one\nselect 1']) assert.equal(whole(text, whenValid).length, 1, text);
  assert.deepEqual(whole(two, whenValid, 'postgresql').length, 2, 'only Generic SQL');
  // The statement at the caret, with its marks; the popup offers all of them where there is more than one.
  const at = two.indexOf('update') + 2, one = mine(two, at, whenValid); assert.deepEqual([one.statements, one.marks.map(({ start, end }) => two.slice(start, end))], [['update t set a = 2;'], ['update t set a = 2']]);
  assert.deepEqual(mine(two, at, whenValid, { wholeScript: true }).candidates.map(({ sql }) => sql), ['update t set a = 2;', two]); assert.deepEqual(mine('select 1\nselect 2', 12, whenValid, { wholeScript: true }).candidates.length, 2); assert.deepEqual(mine(two, at, never).statements, ['select a from t where b = 1\n  update t set a = 2;']);
  const nested = 'select 1\nselect * from (select 2) q', inner = mine(nested, nested.indexOf('2'), whenValid); assert.deepEqual(inner.candidates.map(({ sql, start, end }) => [sql, nested.slice(start, end)]), [['select 2', 'select 2'], ['select * from (select 2) q', 'select * from (select 2) q']]);
});

test('observed Execute defaults and unsupported choices stay distinct', () => {
  assert.equal(DEFAULTS.executeCaretInside, 'Ask what to execute');
  assert.equal(DEFAULTS.executeCaretOutside, 'Nothing');
  assert.equal(DEFAULTS.executeSelection, 'Exactly as separate statements');
  assert.equal(DEFAULTS.reviewParameters, true);
  assert.equal(DEFAULTS.showExecutionTime, true);
  assert.equal(DEFAULTS.warnUnsafeQueries, true);
  for (const key of ['executeCaretInside', 'executeCaretOutside', 'executeSelection', 'splitGenericAnsi']) assert.deepEqual(supportedChoices(key).filter(item => !item.supported), []);
  assert.deepEqual(validateSettings({}), DEFAULTS);
  assert.deepEqual(readQueryExecutionSettings((key, fallback) => key === 'reviewParameters' ? false : fallback),
    { ...DEFAULTS, reviewParameters: false });
  assert.throws(() => validateSettings({ executeCaretOutside: 'Run it all' }), /Invalid executeCaretOutside/);
});

test('selected SQL is split only at visible semicolons', () => {
  const text = "SELECT ';' AS marker; -- ignore ; here\nSELECT 2 /* ; here */;";
  assert.deepEqual(splitVisibleStatements(text).map(item => item.sql),
    ["SELECT ';' AS marker;", '-- ignore ; here\nSELECT 2 /* ; here */;']);
  const intent = resolveQueryExecution({ text, caretOffset: 0, selectionStart: 0, selectionEnd: text.length });
  assert.equal(intent.kind, 'execute');
  assert.equal(intent.scope, 'selection');
  assert.equal(intent.statements.length, 2);
  assert.throws(() => resolveQueryExecution({ text, caretOffset: 0, selectionStart: 0, selectionEnd: text.length },
    { ...DEFAULTS, executeSelection: 'Exactly as a single statement' }), /multiple SQL statements/);
  assert.throws(() => splitVisibleStatements("SELECT 'ambiguous\\' quote';"), /Observe the server SQL mode/);
  assert.equal(splitVisibleStatements("SELECT 'escaped\\' quote';", { noBackslashEscapes: false }).length, 1);
});

test('caret outside a statement does nothing and nesting requires review', () => {
  const text = '  SELECT 1;\n\nSELECT (SELECT 2);\n';
  assert.deepEqual(resolveQueryExecution({ text, caretOffset: 0 }),
    { kind: 'none', reason: 'caret-outside-statement' });
  const first = resolveQueryExecution({ text, caretOffset: 5 });
  assert.equal(first.kind, 'execute');
  assert.deepEqual(first.statements, ['SELECT 1;']);
  assert.deepEqual(resolveQueryExecution({ text: 'SELECT 1;', caretOffset: 'SELECT 1;'.length }).statements,
    ['SELECT 1;']);
  const nested = resolveQueryExecution({ text, caretOffset: text.indexOf('SELECT 2') + 3 });
  assert.equal(nested.kind, 'reviewRequired');
  assert.equal(nested.reason, 'nested-query-scope');
  const smallest = resolveQueryExecution({ text, caretOffset: text.indexOf('SELECT 2') + 3 },
    { ...DEFAULTS, executeCaretInside: 'Smallest statement' });
  assert.equal(smallest.kind, 'execute');
  assert.deepEqual(smallest.statements, ['SELECT (SELECT 2);']);
  assert.deepEqual(resolveQueryExecution({ text, caretOffset: text.length }),
    { kind: 'none', reason: 'caret-outside-statement' });
  // A statement with a subquery runs at once when the caret is in its outer part, as in DataGrip.
  const outer = resolveQueryExecution({ text, caretOffset: text.indexOf('SELECT (') + 3 });
  assert.equal(outer.kind, 'execute');
  assert.deepEqual(outer.statements, ['SELECT (SELECT 2);']);
  const cte = 'WITH RECURSIVE c(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM c WHERE x<1000) SELECT x, x*2 AS y FROM c';
  assert.deepEqual(resolveQueryExecution({ text: cte, caretOffset: cte.length }).statements, [cte]);
  assert.equal(resolveQueryExecution({ text: cte, caretOffset: cte.indexOf('UNION') }).kind, 'reviewRequired');
  // DataGrip's Statements popup for a caret on x+1: the UNION branch, the CTE query, then the whole statement.
  assert.deepEqual(resolveQueryExecution({ text: cte, caretOffset: cte.indexOf('x+1') }).candidates.map(item => item.sql), [
    'SELECT x+1 FROM c WHERE x<1000', 'SELECT 1 UNION ALL SELECT x+1 FROM c WHERE x<1000', cte]);
  assert.deepEqual(resolveQueryExecution({ text: cte, caretOffset: cte.indexOf('SELECT 1') + 2 }).candidates.map(item => item.sql), [
    'SELECT 1', 'SELECT 1 UNION ALL SELECT x+1 FROM c WHERE x<1000', cte]);
  const candidate = resolveQueryExecution({ text: cte, caretOffset: cte.indexOf('x+1') }).candidates[0];
  assert.equal(cte.slice(candidate.start, candidate.end), candidate.sql, 'each candidate keeps its document range');
  const twoLevels = 'SELECT * FROM (SELECT a FROM (SELECT 1 AS a) i) o;';
  assert.deepEqual(resolveQueryExecution({ text: twoLevels, caretOffset: twoLevels.indexOf('1 AS') }).candidates.map(item => item.sql),
    ['SELECT 1 AS a', 'SELECT a FROM (SELECT 1 AS a) i', twoLevels]);
  const derived = 'SELECT * FROM (SELECT 1 AS v) t';
  assert.equal(resolveQueryExecution({ text: derived, caretOffset: derived.length }).kind, 'execute');
  assert.equal(resolveQueryExecution({ text: derived, caretOffset: derived.indexOf('(') }).kind, 'execute', 'just before the parenthesis is outside');
  assert.equal(resolveQueryExecution({ text: derived, caretOffset: derived.indexOf('(') + 1 }).kind, 'reviewRequired');
  assert.equal(resolveQueryExecution({ text: 'SELECT COUNT(*) FROM t', caretOffset: 13 }).kind, 'execute', 'a function call is not a subquery');
});

test('the caret inside a body without CREATE … BEGIN runs all of it', () => {
  for (const [dialect, body, inside] of [
    ['mariadb', 'BEGIN NOT ATOMIC SET @n = 1; DELETE FROM t WHERE id = @n; END;', 'DELETE'], ['mysql', 'CREATE TRIGGER t BEFORE INSERT ON box FOR EACH ROW IF NEW.n > 1 THEN SET NEW.n = 1; SET NEW.m = 2; END IF;', 'NEW.m'],
    ['firebird', 'EXECUTE BLOCK AS BEGIN INSERT INTO a VALUES (1); INSERT INTO b VALUES (2); END;', 'INTO b'], ['oracle', '<<outer>> BEGIN DELETE FROM a WHERE n = 1; NULL; END;', 'NULL']]) {
    const text = `SELECT 1;\n${body}\nSELECT 2;`;
    for (const caretOffset of [text.indexOf(body) + 1, text.indexOf(inside) + 1, text.indexOf(body) + body.length - 2]) assert.deepEqual(resolveQueryExecution({ text, caretOffset, dialect }).statements, [body], `${dialect} ${caretOffset}`);
  }
});

test('a top-level UNION asks for its branch like DataGrip, and a caret at the end counts from the start', () => {
  const union = 'SELECT n FROM big WHERE n <= 300 UNION ALL SELECT n FROM big WHERE n > 600 ORDER BY n';
  const ask = caretOffset => {
    const decision = resolveQueryExecution({ text: union, caretOffset });
    return [decision.kind, decision.reason, ...(decision.candidates || []).map(item => item.sql)];
  };
  // Observed in DataGrip 2026.3: each branch with the whole statement selected last; ORDER BY after the last branch runs at once.
  assert.deepEqual(ask(union.indexOf('300')), ['reviewRequired', 'set-operation-branch', 'SELECT n FROM big WHERE n <= 300', union]);
  assert.deepEqual(ask(union.indexOf('600')), ['reviewRequired', 'set-operation-branch', 'SELECT n FROM big WHERE n > 600', union]);
  assert.deepEqual(ask(union.length), ['reviewRequired', 'set-operation-branch', 'SELECT n FROM big WHERE n <= 300', union]);
  assert.deepEqual(ask(union.indexOf('ORDER') + 3), ['execute', undefined]);
  const bare = 'SELECT 1 AS v INTERSECT SELECT 1;';
  assert.deepEqual(resolveQueryExecution({ text: bare, caretOffset: bare.length - 1 }).candidates.map(item => item.sql), ['SELECT 1 AS v', bare]);
  const candidate = resolveQueryExecution({ text: union, caretOffset: union.indexOf('600') }).candidates[0];
  assert.equal(union.slice(candidate.start, candidate.end), candidate.sql);
  // A subquery inside a branch lists the subquery, then the branch, then the statement.
  const nested = 'SELECT n FROM big UNION SELECT m FROM (SELECT n AS m FROM big) d';
  assert.deepEqual(resolveQueryExecution({ text: nested, caretOffset: nested.indexOf('n AS m') }).candidates.map(item => item.sql),
    ['SELECT n AS m FROM big', 'SELECT m FROM (SELECT n AS m FROM big) d', nested]);
  // Without a set operation, a caret at the end still runs the statement at once.
  const cte = 'WITH RECURSIVE c(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM c WHERE x<1200) SELECT x FROM c';
  assert.equal(resolveQueryExecution({ text: cte, caretOffset: cte.length }).kind, 'execute');
});
test('all of the text is offered behind the statement when there is more than one, only to who asks for it', () => {
  const ask = (text, caretOffset, settings) => { const { kind, reason, candidates = [], selected } = resolveQueryExecution({ text, caretOffset, noBackslashEscapes: false, wholeScript: true }, settings); return [kind, reason, selected, ...candidates.map(item => (item.isScript ? 'all: ' : '') + item.sql)]; };
  const three = '\n-- numbers\nSELECT 1;\nSELECT 2;\nSELECT 3;\n', whole = `all: ${three.trim()}`;
  // The first, one between two others and the last one.
  for (const number of [1, 2, 3]) assert.deepEqual(ask(three, three.indexOf(`SELECT ${number}`) + 2).slice(0, 3), ['reviewRequired', 'several-statements', 0], String(number));
  assert.deepEqual(ask(three, three.indexOf('SELECT 2')).slice(3), ['SELECT 2;', whole]);
  const nested = 'SELECT (SELECT 2) + 1; SELECT 3;';
  assert.deepEqual(ask(nested, 10), ['reviewRequired', 'nested-query-scope', 1, 'SELECT 2', 'SELECT (SELECT 2) + 1;', `all: ${nested}`]);
  assert.deepEqual(ask('SELECT 1; -- the end\n', 3), ['execute', undefined, undefined], 'a comment is no statement'); assert.equal(ask(';SELECT 1;;\n;', 3)[0], 'execute', 'a semicolon alone is none either'); assert.equal(ask(';;SELECT 1;; SELECT 2;', 4)[1], 'several-statements');
  for (const at of [0, 1, 2]) assert.equal(ask(';;', at)[0], 'none', 'and it is not sent');
  assert.deepEqual(ask(three, 3), ['none', 'caret-outside-statement', undefined]);
  assert.deepEqual(ask(three, three.indexOf('SELECT 2'), { ...DEFAULTS, executeCaretInside: 'Smallest statement' }), ['execute', undefined, undefined]);
  assert.equal(resolveQueryExecution({ text: three, caretOffset: three.indexOf('SELECT 2') }).kind, 'execute', 'Explain Plan and Execute to File work on one statement');
});
test('a text that cannot be divided stops the run', () => {
  assert.throws(() => splitVisibleStatements('SELECT /* unclosed'), /block comment is not closed/);
});

test('the three boxes of Query Execution are read by a run: on at first, off only when turned off', () => {
  const { executionSwitch, reviewsParameters } = require('../src/db/query-execution-settings');
  const stored = values => (key, fallback) => Object.hasOwn(values, key) ? values[key] : fallback;
  for (const key of ['reviewParameters', 'showExecutionTime', 'warnUnsafeQueries']) {
    assert.equal(executionSwitch(stored({}), key), true);
    assert.equal(executionSwitch(stored({ [key]: false }), key), false);
    assert.equal(executionSwitch(stored({ [key]: true }), key), true);
  }
  assert.throws(() => executionSwitch(stored({}), 'executeSelection'), /Unknown query execution switch/u);
  // Without the review the Parameters window still opens for a parameter that has no value yet.
  const asked = [{ key: 'least' }, { key: '1' }];
  assert.equal(reviewsParameters(true, asked, new Map([['least', '3'], ['1', "'a'"]])), true);
  assert.equal(reviewsParameters(false, asked, new Map([['least', '3'], ['1', "'a'"]])), false);
  assert.equal(reviewsParameters(false, asked, new Map([['least', '3']])), true);
  assert.equal(reviewsParameters(false, asked, undefined), true);
  // The first ? of another statement is another parameter; a name is the same one everywhere.
  const { scanSqlConsoleParameters, createSqlConsoleParameterReview } = require('../src/db/sql-console-parameters');
  const given = sql => { const source = { uri: 'file:///console.sql', version: 1, text: sql }; return createSqlConsoleParameterReview(source).confirm(source); };
  const asks = (sql, known) => reviewsParameters(false, scanSqlConsoleParameters(sql).rows, known), select = 'select * from customers where id = ?', remove = 'delete from orders where id = ?';
  let known = new Map(given(select));
  assert.deepEqual([asks(select, known), asks(remove, known)], [false, true]);
  known = new Map([...known, ...given(remove)]);
  assert.deepEqual([asks(select, known), asks(remove, known)], [true, false]);
  known = new Map([...known, ...given('select :id')]);
  assert.deepEqual([asks('delete from orders where id = :id', known), asks(remove, known), asks('select :id, ?', known)], [false, false, true]);
  // Each of them is asked for where a statement runs.
  const workbench = require('node:fs').readFileSync(require('node:path').join(__dirname, '../src/database-workbench.js'), 'utf8');
  for (const key of ['reviewParameters', 'showExecutionTime', 'warnUnsafeQueries']) assert.ok(workbench.includes(`executionSwitch(document, '${key}')`), key);
});

test('each choice of When caret inside, When caret outside and For selection runs its own part of the text', () => {
  const text = "select 1;\n\nselect * from (select id from a where x = 1) t;\n-- note\n\nselect 3 union select 4;\n", at = part => text.indexOf(part), run = (settings, caret, more) => { const found = resolveQueryExecution({ text, caretOffset: caret, dialect: 'mysql', noBackslashEscapes: false, ...more }, { ...DEFAULTS, ...settings }); return found.kind === 'execute' ? found.marks.map(({ start, end }) => text.slice(start, end)) : found.kind; };
  const second = 'select * from (select id from a where x = 1) t', third = 'select 3 union select 4', inside = (choice, caret, more) => run({ executeCaretInside: choice }, caret, more), outside = (choice, caret) => run({ executeCaretOutside: choice }, caret);
  assert.deepEqual(inside('Smallest subquery or statement', at('id from')), ['select id from a where x = 1']); assert.deepEqual(inside('Smallest subquery or statement', at('* from')), [second]);
  assert.deepEqual(inside('Smallest subquery or statement', at('4;')), ['select 4']); assert.deepEqual(inside('Smallest statement', at('id from')), [second]); assert.deepEqual(inside('Largest statement', at('id from')), [second]); assert.deepEqual(inside('Largest statement or batch', at('id from')), [second]);
  assert.deepEqual(inside('Whole script', at('id from')), ['select 1', second, third]); assert.deepEqual(inside('Everything from caret', at('id from')), [second, third]); assert.deepEqual(inside('Everything from caret', at('3 union')), [third]);
  const gap = at('\n\nselect * ') + 1; assert.equal(outside('Nothing', gap), 'none'); assert.deepEqual(outside('Whole script', gap), ['select 1', second, third]); assert.deepEqual(outside('Everything below caret', gap), [second, third]); assert.equal(outside('Everything below caret', text.length), 'none');
  // A selection that begins and ends inside of statements.
  const selected = (from, to) => run({ executeSelection: 'Smart expand to script' }, to, { selectionStart: from, selectionEnd: to }); assert.deepEqual(selected(at('id from'), at('3 union')), [second, third]); assert.deepEqual(selected(at('id from'), at(' where x')), ['id from a'], 'no end of a statement in it'); assert.deepEqual(selected(3, 9), ['select 1']); assert.equal(selected(gap, gap + 1), 'none');
  assert.deepEqual(selected(at('\n\nselect * '), at(' (select')), ['select * from'], 'the statement before the selection is not touched');
});

test('the largest statement or batch of SQL Server reaches from GO to GO', () => {
  const text = "use shop;\nGO\ndeclare @a int = 1;\nselect @a;\nselect '\nGO\n';\ngo\nselect 9\n", run = caret => { const { statements, scope } = resolveQueryExecution({ text, caretOffset: caret, dialect: 'sqlserver', noBackslashEscapes: false }, { ...DEFAULTS, executeCaretInside: 'Largest statement or batch' }); return [scope, statements]; };
  assert.deepEqual(run(text.indexOf('9')), ['batch', ['select 9']]); assert.deepEqual(run(2), ['batch', ['use shop;']]);
  assert.deepEqual(run(text.indexOf("select '") + 2), ['batch', ["declare @a int = 1;\nselect @a;\nselect '\nGO\n';"]]);
  assert.deepEqual(run(text.indexOf('select @a') + 2), ['batch', ["declare @a int = 1;\nselect @a;\nselect '\nGO\n';"]], 'GO in a text of another statement of the batch');
});

test('Execute (2) and Execute (3) read choices of their own and share the rest of the page', () => {
  const stored = { executeCaretInside: 'Smallest statement', 'execute2.caretInside': 'Whole script', 'execute2.selection': 'Smart expand to script', 'execute3.caretOutside': 'Whole script', reviewParameters: false }, read = entry => { const { executeCaretInside, executeCaretOutside, executeSelection, reviewParameters } = readQueryExecutionSettings((key, fallback) => stored[key] ?? fallback, entry); return [executeCaretInside, executeCaretOutside, executeSelection, reviewParameters]; };
  assert.deepEqual(read(1), ['Smallest statement', 'Nothing', 'Exactly as separate statements', false]); assert.deepEqual(read(), read(1));
  assert.deepEqual(read(2), ['Whole script', 'Nothing', 'Smart expand to script', false]); assert.deepEqual(read(3), ['Ask what to execute', 'Whole script', 'Exactly as separate statements', false]);
  assert.throws(() => readQueryExecutionSettings((key, fallback) => fallback, 4), /Unknown Execute action/u);
});
