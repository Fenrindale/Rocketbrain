'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { namedRequests, documentDigest } = require('../src/http/named-requests');

test('indexes all three official HTTP request name forms and disambiguates duplicates', () => {
  const source = [
    '@base = http://127.0.0.1:8123',
    '### first query',
    'GET {{base}}/first',
    '###',
    '# @name second query',
    'POST {{base}}/second',
    '',
    '{}',
    '###',
    '# @name = first query',
    'GET {{base}}/third',
    '###',
    '# @name = 한글 요청',
    'GET {{base}}/fourth',
    ''
  ].join('\n');
  const result = namedRequests(source);
  assert.deepEqual(result.map(item => [item.name, item.label, item.method]), [
    ['first query', 'first query (#2)', 'GET'],
    ['second query', 'second query', 'POST'],
    ['first query', 'first query (#4)', 'GET'],
    ['한글 요청', '한글 요청', 'GET']
  ]);
  for (const item of result) assert.equal(source.slice(item.offset, item.offset + item.method.length), item.method);
  assert.match(documentDigest(source), /^[0-9a-f]{64}$/);
  assert.notEqual(documentDigest(source), documentDigest(source + '\n'));
});

test('ignores unnamed, malformed and body-only names without inventing runnable entries', () => {
  const source = [
    '###', 'GET http://127.0.0.1/unnamed',
    '### too long', '# @name ' + 'x'.repeat(121), 'GET http://127.0.0.1/long',
    '### valid but malformed', 'PATCH',
    '### body name', 'POST http://127.0.0.1/body', '', '# @name after request',
    '### final', 'GET http://127.0.0.1/last'
  ].join('\n');
  assert.deepEqual(namedRequests(source).map(item => item.name), ['body name', 'final']);
});

test('refuses oversized documents before searching for names', () => {
  assert.throws(() => namedRequests('### name\nGET http://127.0.0.1/\n' + 'x'.repeat(530000)), /512 KiB/);
});
