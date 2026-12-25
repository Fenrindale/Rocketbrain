'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { conditions, gridStatements, kindOf, literal, newLiteral, quoteName } = require('../src/db/grid-statements');

// Each expected text ran on the engine: it finds the row that holds the value, and written it gives the same value back.
const of = (type, jdbcType, name = 'c') => ({ name, type, kind: kindOf(type, jdbcType) });
const finds = (dialect, type, jdbcType, value) => conditions('c', value, of(type, jdbcType), dialect).join(' AND ');
const writes = (dialect, type, jdbcType, value) => literal(value, of(type, jdbcType), dialect);

test('an array, a range and a UUID are texts, whatever they are made of', () => {
  assert.deepEqual([['INTEGER ARRAY', 2003], ['VARCHAR(20) ARRAY[4]', 2003], ['_int4', 2003], ['INTEGER[]', 2003], ['INTEGER[3]', 2003], ['DECIMAL(18,3)[]'], ['int4range', 1111], ['numrange', 1111], ['daterange', 1111],
    ['tstzmultirange', 1111], ['UUID', -2], ['uuid', 1111], ['BLOB SUB_TYPE TEXT', -1]].map(pair => kindOf(...pair)), Array(13).fill('text'));
  assert.deepEqual([['INTEGER', 4], ['date', 91], ['BLOB SUB_TYPE BINARY', -4], ['BINARY(4)', -2], ['VARCHAR(16) FOR BIT DATA'], ['timestamp', -2], ['BINARY_FLOAT', 100], ['binary_double', 101], ['TIMESTAMP WITH TIME ZONE', 2014]].map(pair => kindOf(...pair)),
    ['integer', 'datetime', 'binary', 'binary', 'binary', 'binary', 'float', 'float', 'datetime']);
});

test('a row without a key is found by every type its engine has', () => {
  for (const [dialect, type, jdbcType, value, expected] of [
    ['h2', 'JSON', 1111, '{"k":"it\'s"}', `c = JSON '{"k":"it''s"}'`], ['h2', 'INTEGER ARRAY', 2003, '[null, 5]', "CAST(c AS VARCHAR) = '[null, 5]'"], ['h2', 'CHARACTER VARYING(9) ARRAY', 2003, "[a, it's]", "CAST(c AS VARCHAR) = '[a, it''s]'"],
    ['h2', 'ROW(A INTEGER, B INTEGER)', 1111, 'ROW (1, 2)', "CAST(c AS VARCHAR) = 'ROW (1, 2)'"], ['h2', 'REAL', 7, '1.1', 'c = 1.1'],
    ['hsqldb', 'INTEGER ARRAY', 2003, 'ARRAY[NULL,-1]', "CAST(c AS VARCHAR(1048576)) = 'ARRAY[NULL,-1]'"], ['hsqldb', 'TIMESTAMP WITH TIME ZONE', 2014, '2026-12-23 12:34:56.123456+9:00', "c = TIMESTAMP '2026-12-23 12:34:56.123456+9:00'"],
    ['hsqldb', 'TIME WITH TIME ZONE', 2013, '0:00:00-14:00', "c = TIME '0:00:00-14:00'"], ['hsqldb', 'TIMESTAMP', 93, '2024-02-29 12:00:00', "c = '2024-02-29 12:00:00'"],
    ['derby', 'REAL', 7, '3.4028235E38', 'c = CAST(3.4028235E38 AS REAL)'], ['derby', 'REAL', 7, '1.5', 'c = 1.5'], ['derby', 'CLOB', 2005, "it's", "CAST(c AS VARCHAR(32672)) = 'it''s'"], ['derby', 'LONG VARCHAR', -1, '', "CAST(c AS VARCHAR(32672)) = ''"],
    ['derby', 'LONG VARCHAR FOR BIT DATA', -4, '0x0102', "CAST(c AS VARCHAR(32672) FOR BIT DATA) = X'0102'"], ['derby', 'VARCHAR(9) FOR BIT DATA', -3, '0x0102', "c = X'0102'"], ['derby', 'BLOB', 2004, '0xcafe00', 'LENGTH(c) = 3'], ['derby', 'BLOB', 2004, '0x', 'LENGTH(c) = 0'],
    ['derby', 'XML', 2009, '<a/>', "CAST(XMLSERIALIZE(c AS CLOB) AS VARCHAR(32672)) = '<a/>'"],
    ['postgresql', 'float4', 7, '1.1', 'c = CAST(1.1 AS REAL)'], ['postgresql', 'float4', 7, 'NaN', "c = 'NaN'"], ['postgresql', 'float8', 8, '1.1', 'c = 1.1'], ['postgresql', 'json', 1111, '{"a":  1}', `c::text = '{"a":  1}'`], ['postgresql', 'jsonb', 1111, '{"a": 1}', `c = '{"a": 1}'`],
    ['postgresql', 'xml', 2009, '<a/>', "c::text = '<a/>'"], ['postgresql', 'point', 1111, '(1,2)', "c::text = '(1,2)'"], ['postgresql', 'box', 1111, '(2,2),(1,1)', "c::text = '(2,2),(1,1)'"], ['postgresql', '_json', 2003, '{1}', "c::text = '{1}'"], ['postgresql', '_int4', 2003, '{1,NULL}', "c = '{1,NULL}'"],
    ['firebird', 'FLOAT', 6, '5.1', 'c = CAST(5.1 AS FLOAT)'], ['firebird', 'BLOB SUB_TYPE TEXT', -1, '0x41', "c = '0x41'"], ['duckdb', 'FLOAT', 6, '-3.4028235E38', 'c = CAST(-3.4028235E38 AS FLOAT)'], ['duckdb', 'INTEGER[]', 2003, '[NULL, 5]', "c = '[NULL, 5]'"],
    ['derby', 'CLOB', 2005, null, 'c IS NULL']]) assert.equal(finds(dialect, type, jdbcType, value), expected, `${dialect} ${type}`);
});

test('MySQL, MariaDB and SQLite find a row as before, but for a FLOAT and a JSON document that were never found', () => {
  assert.equal(finds('mysql', 'json', undefined, '{"a": "\\\\"}'), `c = CAST('{"a": "\\\\\\\\"}' AS JSON)`);
  assert.equal(finds('mariadb', 'json', undefined, '{"a": 1}'), `c = '{"a": 1}'`);
  assert.deepEqual(['mysql', 'mariadb'].map(dialect => [finds(dialect, 'float', undefined, '1.1'), finds(dialect, 'float', undefined, '1.5'), finds(dialect, 'double', undefined, '1.1')]), Array(2).fill(["CAST(c AS CHAR) = '1.1'", 'c = 1.5', 'c = 1.1']));
  assert.deepEqual([finds('sqlite', 'REAL', undefined, '1.1'), finds('sqlite', '', undefined, { hex: '00ff' }), finds('sqlite', 'TEXT', undefined, "it's")], ['c = 1.1', "c = X'00ff'", "c = 'it''s'"]);
});

test('where no column can be compared at all, nothing is written that might change another row', () => {
  const table = columns => ({ dialect: 'oracle', name: 'NOTES', keySize: 0, rowIds: ['a'], rows: [columns.map(() => 'x')], columns: columns.map(([name, type, jdbcType]) => of(type, jdbcType, name)) });
  assert.equal(gridStatements(table([['ID', 'NUMBER', 2], ['BODY', 'CLOB', 2005]]), { deletes: ['a'] })[0].line, "DELETE FROM NOTES WHERE ID = 'x' AND BODY IS NOT NULL");
  assert.throws(() => gridStatements(table([['BODY', 'CLOB', 2005], ['PIC', 'BLOB', 2004]]), { deletes: ['a'] }), /cannot be compared.*Use an SQL statement/u);
});

test('H2 and HSQLDB get an array as an expression, and one whose elements cannot be told apart is refused', () => {
  const h2 = (type, value) => writes('h2', type, 2003, value);
  assert.deepEqual([h2('INTEGER ARRAY', '[1, null, -3]'), h2('INTEGER ARRAY', '[]'), h2('INTEGER ARRAY ARRAY', '[[1, 2], [], null]'), h2('BOOLEAN ARRAY', '[TRUE, null, false]'), h2('DATE ARRAY[3]', '[2024-01-02, null]'), h2('NUMERIC(10, 2) ARRAY', '[1.50, 2.00]'),
    h2('TIMESTAMP WITH TIME ZONE ARRAY', '[2024-01-02 03:04:05+09]'), h2('UUID ARRAY', '[123e4567-e89b-12d3-a456-426614174000]'), h2('CHARACTER VARYING(9) ARRAY', "array['a, b', 'it''s', null]")],
  ['ARRAY[1, NULL, -3]', 'ARRAY[]', 'ARRAY[ARRAY[1, 2], ARRAY[], NULL]', 'ARRAY[TRUE, NULL, FALSE]', "ARRAY['2024-01-02', NULL]", 'ARRAY[1.50, 2.00]', "ARRAY['2024-01-02 03:04:05+09']", "ARRAY['123e4567-e89b-12d3-a456-426614174000']", "ARRAY['a, b', 'it''s', NULL]"]);
  // H2 would store the text [a, b] as an array of one element.
  for (const [type, value] of [['CHARACTER VARYING(9) ARRAY', '[a, b]'], ['CHARACTER VARYING(9) ARRAY', "['a']"], ['BINARY VARYING(3) ARRAY', '[ab]'], ['JSON ARRAY', '[1, 2]'], ['INTEGER ARRAY', '5'], ['INTEGER ARRAY', '[1, 2'], ['INTEGER ARRAY', '[1], 2'], ['INTEGER ARRAY', '[[1, 2] 3]'], ['INTEGER ARRAY', '']])
    assert.throws(() => h2(type, value), { code: 'ROCKETBRAIN_GRID_VALUE', message: /^The elements of c cannot be told apart\./u }, value);
  const hsqldb = (type, value) => writes('hsqldb', type, 2003, value);
  // Without a word about their length HSQLDB makes 'a  ' of 'a' beside 'bcd'.
  assert.deepEqual([hsqldb('INTEGER ARRAY', 'ARRAY[NULL,-1]'), hsqldb('BOOLEAN ARRAY', 'ARRAY[TRUE,UNKNOWN]'), hsqldb('VARCHAR(20) ARRAY[4]', "ARRAY['a','it''s, ',NULL]"), hsqldb('VARCHAR(20) ARRAY[4]', "ARRAY['','bcd']"), hsqldb('CHARACTER(4) ARRAY', "ARRAY['a   ','bcd ']"),
    hsqldb('DATE ARRAY', "ARRAY[DATE'2024-01-02',NULL]"), hsqldb('VARBINARY(3) ARRAY', "ARRAY[X'0102']"), hsqldb('UUID ARRAY', 'ARRAY[123e4567-e89b-12d3-a456-426614174000,NULL]')],
  ['ARRAY[NULL, -1]', 'ARRAY[TRUE, NULL]', "ARRAY[CAST('a' AS VARCHAR(1)), 'it''s, ', NULL]", "ARRAY[CAST('' AS VARCHAR(1)), 'bcd']", "ARRAY['a   ', 'bcd ']", "ARRAY[DATE'2024-01-02', NULL]", "ARRAY[X'0102']", "ARRAY['123e4567-e89b-12d3-a456-426614174000', NULL]"]);
});

test('a value is written so that the engine takes it for what it is', () => {
  assert.equal(writes('h2', 'JSON', 1111, '[1, "it\'s"]'), `JSON '[1, "it''s"]'`);
  assert.equal(newLiteral('{}', of('JSON', 1111), 'h2'), "JSON '{}'", 'also typed into a cell or read from a file');
  assert.deepEqual(['h2', 'hsqldb'].map(dialect => writes(dialect, 'UUID', -2, '0x123E4567e89b12d3a456426614174000')), Array(2).fill("'123E4567-e89b-12d3-a456-426614174000'"));
  assert.equal(writes('hsqldb', 'UUID', -2, '123e4567-e89b-12d3-a456-426614174000'), "'123e4567-e89b-12d3-a456-426614174000'");
  assert.equal(literal('0x123e4567e89b12d3a456426614174000', { name: 'c', type: 'UUID', kind: 'text' }, 'sqlite'), "'0x123e4567e89b12d3a456426614174000'", 'SQLite keeps every text under every type');
  assert.deepEqual(['0xcafe00', '0x'].map(value => writes('derby', 'BLOB', 2004, value)), ["CAST(X'cafe00' AS BLOB)", "CAST(X'' AS BLOB)"]);
  assert.equal(writes('derby', 'XML', 2009, "<a> it's </a>"), "XMLPARSE(DOCUMENT CAST('<a> it''s </a>' AS CLOB) PRESERVE WHITESPACE)");
  assert.equal(writes('firebird', 'BLOB SUB_TYPE TEXT', -1, '0x41'), "'0x41'", 'letters that look like bytes stay letters');
  assert.equal(writes('postgresql', 'int4range', 1111, '[1,5)'), "'[1,5)'");
});

test('a long value of Derby is written and found in pieces, none of which ends within a character', () => {
  const texts = sql => [...sql.matchAll(/'((?:[^']|'')*)'/gu)].map(found => found[1].replaceAll("''", "'")), long = "it's 한😀".repeat(5000);
  for (const [type, jdbcType, shape] of [['CLOB', 2005, /^CAST\('[^]*' AS CLOB\)$/u], ['VARCHAR(32672)', 12, /^CAST\('[^]*' AS VARCHAR\(\d+\)\)$/u]]) {
    const pieces = writes('derby', type, jdbcType, long).split(' || ');
    assert.equal(pieces.map(piece => texts(piece)[0]).join(''), long); assert.ok(pieces.length > 1 && pieces.every(piece => shape.test(piece) && texts(piece)[0].length <= 20000 && texts(piece)[0].isWellFormed()));
    const [length, ...parts] = conditions('c', long, of(type, jdbcType), 'derby');
    assert.equal(length, `LENGTH(c) = ${long.length}`);
    assert.equal(parts.map(part => { const [, from, size] = /^CAST\(SUBSTR\(c, (\d+), (\d+)\) AS VARCHAR\(\2\)\) = '/u.exec(part), text = texts(part)[0]; assert.equal(text, long.substr(from - 1, size)); return text; }).join(''), long);
  }
  const bytes = 'ab'.repeat(20001), blob = writes('derby', 'BLOB', 2004, '0x' + bytes);
  assert.ok(blob.split(' || ').every(piece => /^CAST\(X'(?:ab){1,8000}' AS BLOB\)$/u.test(piece))); assert.equal(texts(blob).join(''), bytes);
  assert.equal(texts(writes('derby', 'VARCHAR(32672) FOR BIT DATA', -3, '0x' + bytes)).join(''), bytes);
  assert.match(finds('derby', 'VARCHAR(32672) FOR BIT DATA', -3, '0x' + bytes), /^c = CAST\(X'\w+' \|\| X'\w+' \|\| X'\w+' AS VARCHAR\(32672\) FOR BIT DATA\)$/u);
});

test('the preview shows each condition on a line, and a new row of defaults in the words of the engine', () => {
  const target = dialect => ({ dialect, name: 'T', keySize: 0, rowIds: ['a'], rows: [['1', '1.1']], columns: [{ ...of('INTEGER', 4, 'ID'), autoIncrement: true }, { ...of('REAL', 7, 'COUNT'), defaultValue: '1' }] });
  assert.equal(gridStatements(target('derby'), { updates: [{ rowId: 'a', values: { ID: '2' } }] })[0].sql, 'UPDATE T\nSET ID = 2\nWHERE ID = 1\n  AND COUNT = CAST(1.1 AS REAL)');
  assert.deepEqual(['derby', 'oracle', 'h2', 'hsqldb', 'postgresql', 'firebird', 'duckdb', 'sqlite', 'mysql'].map(dialect => gridStatements(target(dialect), { inserts: [{ values: {} }] })[0].line.replace('INSERT INTO T ', '')),
    ['(ID) VALUES (DEFAULT)', '(ID) VALUES (DEFAULT)', ...Array(6).fill('DEFAULT VALUES'), '() VALUES ()']);
});

test('a name is put into quotes where the engine would read it as a word of its own', () => {
  const plain = (dialect, words) => words.split(' ').filter(word => quoteName(word, dialect) === word).join(' ');
  assert.equal(plain('postgresql', 'array only do analyse binary authorization name status position count'), 'name status position count');
  assert.equal(plain('firebird', 'POSITION COUNT START ADD NAME STATUS'), 'NAME STATUS');
  assert.equal(plain('derby', 'FIRST NEXT COUNT NAME IDENTITY PUBLIC XML'), 'COUNT NAME');
  assert.equal(plain('hsqldb', 'NOW TODAY AT CURRENT NAME COUNT'), 'NAME COUNT');
  assert.equal(plain('h2', 'DAY HOUR IF QUALIFY NAME POSITION'), 'NAME POSITION');
  assert.equal(plain('duckdb', 'pivot Lambda qualify name first'), 'name first');
  assert.equal(plain('sqlite', 'commit raise add name first position'), 'name first position');
  assert.equal(plain('sqlserver', 'plan Percent identity name position'), 'name position');
  assert.equal(plain('oracle', 'ACCESS COMMENT START NAME POSITION'), 'NAME POSITION');
  assert.deepEqual(['mysql', 'mariadb'].map(dialect => ['condition', 'lead', 'offset', 'name'].map(word => quoteName(word, dialect)).join(' ')), ['`condition` `lead` `offset` name', '`condition` lead `offset` name']);
  assert.equal(quoteName('commit', 'generic'), '"commit"');
});

test('a name goes into quotes where the engine folds it into another case than the one it has', () => {
  // What the driver says of its engine, which for H2 depends on the options of the URL.
  const shown = naming => ['items', 'ITEMS', 'Items', 'two words'].map(name => quoteName(name, 'h2', naming)).join(' ');
  assert.equal(shown({ fold: 'upper', mark: '"' }), '"items" ITEMS "Items" "two words"');
  assert.equal(shown({ fold: 'lower', mark: '"' }), 'items "ITEMS" "Items" "two words"');
  assert.equal(shown({ fold: 'any', mark: '"' }), 'items ITEMS Items "two words"');
  assert.equal(shown({ fold: 'none', mark: '"' }), '"items" "ITEMS" "Items" "two words"');
  assert.equal(shown(undefined), '"items" ITEMS "Items" "two words"');
  // Nothing is known of another engine, so every name is quoted, with the mark of its driver.
  assert.deepEqual([quoteName('Items', 'generic'), quoteName('it`s', 'generic', { fold: 'none', mark: '`' }), quoteName('items', 'generic', { fold: 'lower', mark: '"' })], ['"Items"', '`it``s`', 'items']);
});
