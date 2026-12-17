'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { completions, folds, nameAt, problems, structure } = require('../src/http/language');
const { parseRequestFile } = require('../src/http/request-file');

// `|` stands for the caret.
const at = (marked, options) => { const offset = marked.indexOf('|'), text = marked.slice(0, offset) + marked.slice(offset + 1); return completions(parseRequestFile(text), text, offset, options); };
const labels = rows => rows.map(row => row.label);

test('the choices fit what stands at the caret', () => {
  assert.ok(['GET', 'GRPC', 'run'].every(word => labels(at('|')).includes(word))); assert.deepEqual(at('PO|').find(row => row.label === 'POST'), { label: 'POST', length: 2, kind: 'keyword', insert: 'POST ' }); assert.ok(labels(at('X|', { custom: ['PURGE'] })).includes('PURGE'));
  const hosts = at('GET https://shop.example/a\n\n###\nGET {{base}}/b\n\n###\nGET |'); assert.deepEqual(labels(hosts).slice(0, 3), ['https://shop.example', '{{base}}', 'http://localhost:8080']);
  assert.deepEqual(at('GET /a\nAcc|').find(row => row.label === 'Accept'), { label: 'Accept', length: 3, kind: 'header', insert: 'Accept: ', next: true }); assert.equal(at('GET /a\nAcc|ept: x').find(row => row.label === 'Accept').insert, 'Accept');
  assert.deepEqual(at('GET /a\nContent-Type: text/h|').find(row => row.label === 'text/html').length, 6); assert.deepEqual(at('GET /a\nAccept: x\n\n|'), []); assert.deepEqual(at('# plain | words'), []);
  assert.deepEqual(at('# @no|\nGET /a').filter(row => row.label.startsWith('no')).map(row => [row.label, row.length]), [['no-log', 2], ['no-redirect', 2], ['no-cookie-jar', 2], ['no-auto-encoding', 2]]);
});

test('the names of variables with their values, private ones without', () => {
  const rows = at('@own = 1\nGET {{ba|', { scopes: { environment: { base: 'https://x.example', key: 'oak', user: { name: 'ann', 'a b': 1 }, Security: {} } }, hidden: new Set(['key']), auth: ['main'], env: ['PATH'] }), by = Object.fromEntries(rows.map(row => [row.label, row]));
  assert.deepEqual(by.base, { label: 'base', length: 2, kind: 'variable', insert: 'base}}', detail: 'https://x.example' }); assert.equal(by.key.detail, 'private'); assert.equal(by['user.name'].detail, 'ann'); assert.ok(by["user['a b']"]); assert.ok(by.own); assert.ok(!by.Security); assert.equal(by['$auth.token("main")'].insert, '$auth.token("main")}}'); assert.ok(by['$random.email'] && by.$uuid); assert.equal(by['$env.PATH'].detail, undefined);
  assert.equal(at('@own = 1\nGET {{|}}/a').find(row => row.label === 'own').insert, 'own');
});

test('a script gets the members of its objects', () => {
  const rows = at('GET /a\n\n> {%\n  client.te|\n%}'); assert.deepEqual(rows.find(row => row.label.startsWith('test')), { label: 'test(name, function)', detail: 'Adds a test to the results', length: 2, kind: 'function', snippet: 'test("${1:name}", () => {\n\t$2\n})' });
  assert.ok(labels(at('GET /a\n\n> {% client.global.| %}')).includes('set(name, value)')); assert.deepEqual(labels(at('GET /a\n\n> {% re| %}')), ['client', 'request', 'response', 'crypto']); assert.deepEqual(at('GET /a\n\n> {% own.| %}'), []);
});

test('the structure holds scripts, headers and the body', () => {
  const rows = structure(parseRequestFile('### first\n< {% let a = 1; %}\nPOST https://shop.example/items?a=1\nContent-Type: application/json\nX-A: b\n\n{}\n\n> check.js\n\n###\nGET {{base}}/b\n\n###\nrun #first\n'));
  assert.deepEqual(rows.map(row => [row.kind, row.method, row.label, row.detail]), [['request', 'POST', 'first', 'shop.example'], ['request', 'GET', '/b', '{{base}}'], ['run', undefined, 'run #first', '']]);
  assert.deepEqual(rows[0].rows.map(row => [row.kind, row.label, row.detail]), [['script', 'Pre-request handler', ''], ['header', 'Content-Type', 'application/json'], ['header', 'X-A', 'b'], ['body', 'Body: application/json', ''], ['script', 'Response handler', 'check.js']]);
});

test('problems: names without a value, unknown methods and headers', () => {
  const text = '@a = 1\n@b = {{gone}}\nPURGE {{a}}/{{base}}/{{later}}/{{$uuid}}\nX-Own: {{user.name}}\nplain\n\n{{c}}\n\n> {% client.global.set("later", 1) %}\n', file = parseRequestFile(text), rows = problems(file, text, { known: ['user'] });
  assert.deepEqual(rows.map(row => [text.slice(row.start, row.end), row.level]), [['gone', 'warning'], ['PURGE', 'weak'], ['base', 'warning'], ['X-Own', 'weak'], ['plain', 'error'], ['c', 'warning']]);
  assert.deepEqual(problems(file, text, { known: ['user', 'gone', 'base', 'c'], custom: ['PURGE'], headers: ['x-own'] }).map(row => row.level), ['error']);
});

test('folding and what a name means', () => {
  const text = 'import more.http\n\n### a\nPOST {{base}}/a\nAccept: x\n\n{\n  "b": 1\n}\n\n> {%\n  let c;\n%}\n\n### b\nGET /b\n\n<> 2026-01-01T000000.200.json\n\n###\nrun #a\n', file = parseRequestFile(text);
  assert.deepEqual(folds(file, text), [{ start: 3, end: 12 }, { start: 6, end: 8 }, { start: 10, end: 12 }]);
  const name = word => { const found = nameAt(file, text, text.indexOf(word) + 1); return found && { ...found, start: undefined, end: undefined }; }, none = { start: undefined, end: undefined };
  assert.deepEqual(name('base'), { kind: 'variable', name: 'base', ...none }); assert.deepEqual(name('more.http'), { kind: 'path', path: 'more.http', ...none }); assert.deepEqual(name('2026'), { kind: 'path', path: '2026-01-01T000000.200.json', response: true, ...none }); assert.deepEqual(name('#a'), { kind: 'request', name: 'a', ...none }); assert.equal(name('Accept'), undefined);
});
