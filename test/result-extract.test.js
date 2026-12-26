'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createExtractor, createResultExtract, extractors } = require('../src/db/result-extract');

const result = { columns: ['id', 'city', 'note', 'id'], rows: [[1, 'Seoul', null, 7], [2, 'a,b|c;d', 'say "hi"\nnow', 8]] };

test('data extractors copy a result as delimited text, JSON or Markdown', () => {
  assert.deepEqual([...extractors.values()].map(({ label, extension }) => label + '.' + extension), ['SQL Inserts.sql', 'SQL Updates.sql', 'Where Clause.sql', 'CSV.csv', 'TSV.tsv', 'Pipe-separated.txt', 'Semicolon-separated.txt', 'CSV.csv',
    'HTML (groovy).html', 'JSON.json', 'Markdown.md', 'One-row.sql', 'Pretty.txt', 'Python-DataFrame.py', 'SQL-Insert-Multirow.sql', 'SQL-Insert-Statements.sql', 'XML.xml']);
  assert.equal(createResultExtract(result, 'csv'), '1,Seoul,,7\n2,"a,b|c;d","say ""hi""\nnow",8');
  assert.equal(createResultExtract(result, 'tsv'), '1\tSeoul\t\t7\n2\ta,b|c;d\t"say ""hi""\nnow"\t8');
  assert.equal(createResultExtract(result, 'pipe').split('\n')[1], '2|"a,b|c;d"|"say ""hi""');
  assert.equal(createResultExtract(result, 'semicolon').split('\n')[1], '2;"a,b|c;d";"say ""hi""');
  assert.deepEqual(JSON.parse(createResultExtract(result, 'json')), [
    { id: 1, city: 'Seoul', note: null, id_2: 7 },
    { id: 2, city: 'a,b|c;d', note: 'say "hi"\nnow', id_2: 8 }
  ]);
  assert.equal(createResultExtract(result, 'markdown'), [
    '| id | city | note | id |', '| :--- | :--- | :--- | :--- |', '| 1 | Seoul | null | 7 |', '| 2 | a,b\\|c;d | say "hi"<br>now | 8 |'
  ].join('\n'));
  assert.throws(() => createResultExtract(result, 'xlsx'), /supported data extractor/);
  assert.throws(() => createResultExtract({ columns: ['a'] }, 'csv'), /completed result/);
});

test('delimited extractors add column and row headers and transpose like DataGrip\'s Export Data preview', () => {
  const people = { columns: ['id', 'name'], rows: [[1, 'Ada'], [2, 'Bo']] };
  const csv = options => createResultExtract(people, 'csv', options);
  assert.equal(csv({ columnHeader: true }), 'id,name\n1,Ada\n2,Bo');
  assert.equal(csv({ columnHeader: true, rowHeader: true }), '#,id,name\n1,1,Ada\n2,2,Bo');
  assert.equal(csv({ rowHeader: true }), '1,1,Ada\n2,2,Bo');
  assert.equal(csv({ transpose: true }), '1,2\nAda,Bo');
  assert.equal(csv({ transpose: true, rowHeader: true }), 'id,1,2\nname,Ada,Bo');
  assert.equal(csv({ transpose: true, columnHeader: true }), 'Value (1),Value (2)\n1,2\nAda,Bo');
  assert.equal(csv({ transpose: true, columnHeader: true, rowHeader: true }), 'Column,Value (1),Value (2)\nid,1,2\nname,Ada,Bo');
  assert.equal(createResultExtract(people, 'markdown', { transpose: true }),
    '| | | |\n| :- | :- | :- |\n| **id** | 1 | 2 |\n| **name** | Ada | Bo |');
  assert.equal(createResultExtract(people, 'json', { columnHeader: true, transpose: true }),
    JSON.stringify([{ id: 1, name: 'Ada' }, { id: 2, name: 'Bo' }], null, 2));
});

// The rows the original wrote with each extractor (_local/qa-0315/observed.md).
const item = { columns: [{ name: 'id', kind: 'integer', key: true }, { name: 'box_id', kind: 'integer' }, { name: 'other_id', kind: 'integer' }, { name: 'note', kind: 'text' }], table: 'shop.item', dialect: 'mariadb' };
const rows = [['10', '1', '2', 'x'], ['11', '2', '2', 'y'], ['12', null, '3', 'z'], ['13', '1', null, 'w']];
const write = (id, options, about = item) => { const writer = createExtractor(id, about, options); return rows.map(row => writer.push([row])).join('') + writer.end(); };

test('the SQL extractors write what the preview of the original shows', () => {
  assert.equal(write('insert'), `INSERT INTO shop.item (id, box_id, other_id, note) VALUES (10, 1, 2, 'x');
INSERT INTO shop.item (id, box_id, other_id, note) VALUES (11, 2, 2, 'y');
INSERT INTO shop.item (id, box_id, other_id, note) VALUES (12, null, 3, 'z');
INSERT INTO shop.item (id, box_id, other_id, note) VALUES (13, 1, null, 'w');
`);
  assert.ok(write('insert', {}, { ...item, ddl: 'create table item\n(\n    id int null\n);\n' }).startsWith('create table item\n(\n    id int null\n);\n\nINSERT INTO'));
  assert.equal(write('sql-updates').split('\n')[2], "UPDATE shop.item SET box_id = null, other_id = 3, note = 'z' WHERE id = 12;");
  assert.equal(write('where-clause'), `id = 10 AND box_id = 1 AND other_id = 2 AND note = 'x'
OR id = 11 AND box_id = 2 AND other_id = 2 AND note = 'y'
OR id = 12 AND box_id IS NULL AND other_id = 3 AND note = 'z'
OR id = 13 AND box_id = 1 AND other_id IS NULL AND note = 'w'`);
  assert.equal(write('one-row'), "10, 1, 2, 'x', 11, 2, 2, 'y', 12, null, 3, 'z', 13, 1, null, 'w'");
  assert.equal(write('sql-insert-multirow'), `insert into shop.item (id, box_id, other_id, note)
values  (10, 1, 2, 'x'),
        (11, 2, 2, 'y'),
        (12, null, 3, 'z'),
        (13, 1, null, 'w');`);
  assert.equal(write('sql-insert-statements').split('\n')[1], "insert into shop.item (id, box_id, other_id, note) values (11, 2, 2, 'y');");
});

test('the other extractors write what the preview of the original shows', () => {
  assert.equal(write('csv-groovy'), '10,1,2,x\n11,2,2,y\n12,null,3,z\n13,1,null,w\n');
  assert.equal(write('csv'), '10,1,2,x\n11,2,2,y\n12,,3,z\n13,1,,w\n');
  assert.equal(write('json').split('\n').slice(0, 8).join('\n'), '[\n  {\n    "id": 10,\n    "box_id": 1,\n    "other_id": 2,\n    "note": "x"\n  },\n  {');
  assert.deepEqual(JSON.parse(write('json'))[3], { id: 13, box_id: 1, other_id: null, note: 'w' });
  assert.equal(write('markdown').split('\n').slice(0, 3).join('\n'), '| id | box\\_id | other\\_id | note |\n| :--- | :--- | :--- | :--- |\n| 10 | 1 | 2 | x |');
  assert.equal(write('pretty'), `+--+------+--------+----+
|id|box_id|other_id|note|
+--+------+--------+----+
|10|1     |2       |x   |
|11|2     |2       |y   |
|12|null  |3       |z   |
|13|1     |null    |w   |
+--+------+--------+----+
`);
  assert.equal(write('python-dataframe'), "import pandas as pd\n\ndata = {'id': [10, 11, 12, 13], 'box_id': [1, 2, None, 1], 'other_id': [2, 2, 3, None], 'note': ['x', 'y', 'z', 'w']}\ndf = pd.DataFrame(data)\n");
  assert.equal(write('xml').split('\n').slice(0, 9).join('\n'), '<?xml version="1.0" encoding="UTF-8"?>\n<data>\n<row>\n  <id>10</id>\n  <box_id>1</box_id>\n  <other_id>2</other_id>\n  <note>x</note>\n</row>\n<row>');
  assert.match(write('html-groovy'), /<col width="25.00%"\/>[\s\S]*<tr>\n {2}<th>id<\/th>\n[\s\S]*<tr>\n {2}<td>13<\/td>\n {2}<td>1<\/td>\n {2}<td>null<\/td>\n {2}<td>w<\/td>\n<\/tr>\n<\/table>\n<\/body>\n<\/html>\n$/u);
  assert.equal(write('pretty', { transpose: true }).split('\n').slice(0, 5).join('\n'), '+--------+---------------+\n|id      |10|11|12  |13  |\n+--------+---------------+\n|box_id  |1 |2 |null|1   |\n+--------+---------------+');
  assert.match(write('xml', { transpose: true }), /<data>\n<id>\n {2}<row1>10<\/row1>\n {2}<row2>11<\/row2>/u);
  assert.equal(write('csv', { transpose: true, rowHeader: true }).split('\n')[1], 'box_id,1,2,,1');
});

test('a format that needs all rows at once takes more of them than a call has arguments', () => {
  const rows = Array.from({ length: 200000 }, (_, at) => [String(at)]);
  for (const id of ['csv', 'pretty', 'python-dataframe']) assert.ok(createResultExtract({ columns: ['n'], rows }, id, { table: 'many', dialect: 'sqlite' }).includes('199999'), id);
});

test('an extractor without rows still writes a whole text, and bytes are written as bytes', () => {
  const empty = id => createExtractor(id, item).end();
  assert.deepEqual([empty('csv'), empty('json'), empty('insert'), empty('sql-insert-multirow'), empty('xml')], ['', '[]', '', '', '<?xml version="1.0" encoding="UTF-8"?>\n<data>\n</data>\n']);
  const bytes = { columns: [{ name: 'data', kind: 'binary' }], table: 't', dialect: 'sqlite' }, one = id => { const writer = createExtractor(id, bytes); return writer.push([[{ hex: '0aff' }]]) + writer.end(); };
  assert.equal(one('insert'), "INSERT INTO t (data) VALUES (X'0aff');\n"); assert.equal(one('csv'), '0x0aff\n');
});

test('a text below a number stays a text in a SQLite column without a type, and a decimal stays one where a JDBC driver names no type', () => {
  const rows = [['7'], ['1.10'], ['007']], write = (field, id) => createResultExtract({ columns: ['n'], fields: [{ name: 'n', numeric: true, ...field }], rows }, id).replace(/\s+/gu, ' ');
  assert.equal(write({ type: '' }, 'json'), '[ { "n": 7 }, { "n": "1.10" }, { "n": "007" } ]');
  for (const field of [{ type: '', jdbcType: 3 }, { type: 'decimal(4, 2)', jdbcType: 3 }]) assert.equal(write(field, 'json'), '[ { "n": 7 }, { "n": 1.10 }, { "n": "007" } ]');
});
