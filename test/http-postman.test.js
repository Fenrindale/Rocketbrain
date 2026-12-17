'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { fromCollection, fromEnvironment } = require('../src/http/postman');
const { parseRequestFile } = require('../src/http/request-file');

test('a collection becomes requests with folders, forms and authorization', () => {
  const made = fromCollection(JSON.stringify({ info: { name: 'Shop' }, auth: { type: 'bearer', bearer: [{ key: 'token', value: '{{token}}' }] }, variable: [{ key: 'base', value: 'https://shop.example' }], item: [
    { name: 'Items', item: [{ name: 'one', request: { method: 'GET', description: 'One item.\nBy its number.', header: [{ key: 'Accept', value: 'text/html' }, { key: 'X-Off', value: '1', disabled: true }], url: { raw: '{{base}}/items/:id?a=1', variable: [{ key: 'id', value: '7' }] } } },
      { name: 'new', event: [{ listen: 'test', script: { exec: ['pm.test()'] } }], request: { method: 'post', auth: { type: 'basic', basic: [{ key: 'username', value: 'ann' }, { key: 'password', value: 'oak' }] }, url: 'https://shop.example/items', body: { mode: 'raw', raw: '{"id": "{{$guid}}"}', options: { raw: { language: 'json' } } } } }] },
    { name: 'form', request: { method: 'POST', auth: { type: 'noauth' }, url: { protocol: 'https', host: ['shop', 'example'], path: ['in'], query: [{ key: 'b', value: '2' }] }, body: { mode: 'formdata', formdata: [{ key: 'note', value: 'hi', type: 'text' }, { key: 'photo', type: 'file', src: 'pic/a.png' }] } } },
    { name: 'words', request: { method: 'POST', auth: { type: 'apikey', apikey: [{ key: 'key', value: 'X-Key' }, { key: 'value', value: 'oak' }] }, url: 'https://shop.example', body: { mode: 'urlencoded', urlencoded: [{ key: 'a', value: '1' }, { key: 'b', value: '2' }] } } }, { name: 'graph', request: { method: 'POST', auth: null, url: 'https://shop.example/graph', body: { mode: 'graphql', graphql: { query: 'query { a }', variables: '{"b": 1}' } } } }] }));
  assert.equal(made.name, 'Shop'); assert.equal(made.requests, 5); assert.equal(made.scripts, 1); const file = parseRequestFile(made.text); assert.deepEqual(file.issues, []);
  assert.deepEqual(file.requests.map(item => [item.name, item.method, item.url.text, item.headers.map(one => `${one.name}: ${one.value}`)]), [['Items / one', 'GET', '{{base}}/items/7?a=1', ['Accept: text/html', 'Authorization: Bearer {{token}}']], ['Items / new', 'POST', 'https://shop.example/items', ['Authorization: Basic ann oak', 'Content-Type: application/json']],
    ['form', 'POST', 'https://shop.example/in?b=2', ['Content-Type: multipart/form-data; boundary=border']], ['words', 'POST', 'https://shop.example', ['X-Key: oak', 'Content-Type: application/x-www-form-urlencoded']], ['graph', 'GRAPHQL', 'https://shop.example/graph', ['Authorization: Bearer {{token}}']]]);
  assert.equal(file.requests[1].body.parts[0].text, '{"id": "{{$uuid}}"}'); assert.equal(file.requests[2].body.parts[1].file, 'pic/a.png'); assert.equal(file.requests[3].body.parts[0].text, 'a = 1 &\nb = 2'); assert.equal(file.variables[0].value, 'https://shop.example');
  assert.throws(() => fromCollection('{}'), /no Postman collection/u); assert.throws(() => fromCollection('{'), /valid JSON/u);
});
test('an environment keeps its secret values apart', () => {
  assert.deepEqual(fromEnvironment('{"name":"dev","values":[{"key":"base","value":"x","enabled":true},{"key":"off","value":"y","enabled":false},{"key":"key","value":"oak","type":"secret","enabled":true}]}'), { name: 'dev', values: { base: 'x' }, secrets: { key: 'oak' } }); assert.throws(() => fromEnvironment('{}'), /no Postman environment/u);
});
