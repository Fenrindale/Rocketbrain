'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createResultExtract, extractors } = require('../src/db/result-extract');

const result = { columns: ['id', 'city', 'note', 'id'], rows: [[1, 'Seoul', null, 7], [2, 'a,b|c;d', 'say "hi"\nnow', 8]] };

test('data extractors copy a result as delimited text, JSON or Markdown', () => {
  assert.deepEqual([...extractors.keys()], ['csv', 'tsv', 'pipe', 'semicolon', 'json', 'markdown']);
  assert.equal(createResultExtract(result, 'csv'), '1,Seoul,,7\n2,"a,b|c;d","say ""hi""\nnow",8');
  assert.equal(createResultExtract(result, 'tsv'), '1\tSeoul\t\t7\n2\ta,b|c;d\t"say ""hi""\nnow"\t8');
  assert.equal(createResultExtract(result, 'pipe').split('\n')[1], '2|"a,b|c;d"|"say ""hi""');
  assert.equal(createResultExtract(result, 'semicolon').split('\n')[1], '2;"a,b|c;d";"say ""hi""');
  assert.deepEqual(JSON.parse(createResultExtract(result, 'json')), [
    { id: 1, city: 'Seoul', note: null, id_2: 7 },
    { id: 2, city: 'a,b|c;d', note: 'say "hi"\nnow', id_2: 8 }
  ]);
  assert.equal(createResultExtract(result, 'markdown'), [
    '| id | city | note | id |', '| :--- | :--- | :--- | :--- |', '| 1 | Seoul |  | 7 |', '| 2 | a,b\\|c;d | say "hi"<br>now | 8 |'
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
