'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createResultExtract, extractors } = require('../src/db/result-extract');

const result = { columns: ['id', 'city', 'note', 'id'], rows: [[1, 'Seoul', null, 7], [2, 'a,b|c;d', 'say "hi"\nnow', 8]] };

test('data extractors copy a result as delimited text, JSON or Markdown', () => {
  assert.deepEqual([...extractors.keys()], ['csv', 'tsv', 'pipe', 'semicolon', 'json', 'markdown']);
  assert.equal(createResultExtract(result, 'csv'),
    'id,city,note,id\n1,Seoul,,7\n2,"a,b|c;d","say ""hi""\nnow",8');
  assert.equal(createResultExtract(result, 'tsv'), 'id\tcity\tnote\tid\n1\tSeoul\t\t7\n2\ta,b|c;d\t"say ""hi""\nnow"\t8');
  assert.equal(createResultExtract(result, 'pipe').split('\n')[2], '2|"a,b|c;d"|"say ""hi""');
  assert.equal(createResultExtract(result, 'semicolon').split('\n')[2], '2;"a,b|c;d";"say ""hi""');
  assert.deepEqual(JSON.parse(createResultExtract(result, 'json')), [
    { id: 1, city: 'Seoul', note: null, id_2: 7 },
    { id: 2, city: 'a,b|c;d', note: 'say "hi"\nnow', id_2: 8 }
  ]);
  assert.equal(createResultExtract(result, 'markdown'), [
    '| id | city | note | id |', '| --- | --- | --- | --- |', '| 1 | Seoul |  | 7 |', '| 2 | a,b\\|c;d | say "hi"<br>now | 8 |'
  ].join('\n'));
  assert.throws(() => createResultExtract(result, 'xlsx'), /supported data extractor/);
  assert.throws(() => createResultExtract({ columns: ['a'] }, 'csv'), /completed result/);
});
