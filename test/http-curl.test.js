'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { fromCurl, toCurl } = require('../src/http/curl');
const { insertion } = require('../src/http/json-insert');
const { parseRequestFile } = require('../src/http/request-file');
const { SHAPES, shapeText } = require('../src/http/shapes');

// The text a snippet leaves when nothing is typed into its fields; the indentation of its line is added as the editor does.
function plain(snippet, indent = '') {
  let text = snippet; const kept = new Map();
  for (let turns = 0; turns < 5; turns++) text = text.replace(/(?<!\\)\$\{(\d+)(?::((?:\\.|[^\\{}])*)|\|((?:\\.|[^|\\])*)\|)\}/gu, (_whole, number, value, list) => { const use = value ?? list.split(',')[0]; if (!kept.has(number)) kept.set(number, use); return use; });
  text = text.replace(/(?<!\\)\$\{(\d+)\}/gu, (_whole, number) => kept.get(number) ?? '').replace(/(?<!\\)\$\d/gu, ''); return text.replace(/\\([\\$}])/gu, '$1').replaceAll('\n', `\n${indent}`);
}

test('a curl command becomes a request', () => {
  assert.equal(fromCurl(`$ curl 'https://shop.example/items?a=1' -H 'Accept: text/html' -H "X-Own: it\\"s" --compressed`), 'GET https://shop.example/items?a=1\nAccept: text/html\nX-Own: it"s');
  assert.equal(fromCurl(`curl -X PUT --location shop.example/items \\\n  -H 'Content-Type: application/json' \\\n  -d '{"a": "it'\\''s"}'`), `PUT http://shop.example/items\nContent-Type: application/json\n\n{"a": "it's"}`);
  assert.equal(fromCurl('curl ^\r\n  -u ann:oak -d a=1 --data-urlencode "b=two words" {{base}}/in'), 'POST {{base}}/in\nAuthorization: Basic ann oak\nContent-Type: application/x-www-form-urlencoded\n\na=1&b=two+words');
  assert.equal(fromCurl(`curl -Gd q=one -d p=2 https://x.example/find --max-time 5 | sort`), '# @timeout 5 s\nGET https://x.example/find?q=one&p=2');
  assert.equal(fromCurl(`curl --digest -u ann:oak -I https://x.example`), 'HEAD https://x.example\nAuthorization: Digest ann oak');
  assert.equal(fromCurl(`curl https://x.example/up -F note=hi -F 'photo=@pic/a.png;type=image/png' --form-string 'raw=@no'`), 'POST https://x.example/up\nContent-Type: multipart/form-data; boundary=border\n\n--border\nContent-Disposition: form-data; name="note"\n\nhi\n--border\nContent-Disposition: form-data; name="photo"; filename="a.png"\nContent-Type: image/png\n\n< pic/a.png\n--border\nContent-Disposition: form-data; name="raw"\n\n@no\n--border--');
  assert.equal(fromCurl(`curl --json '{"a":1}' https://x.example -b 'seat=1'`), 'POST https://x.example\nContent-Type: application/json\nAccept: application/json\nCookie: seat=1\n\n{"a":1}'); assert.equal(fromCurl(`curl --data-binary @big.bin -H 'Content-Type: image/png' https://x.example`), 'POST https://x.example\nContent-Type: image/png\n\n< big.bin');
  assert.equal(fromCurl(`curl $'https://x.example/a\\'b' --data-raw $'one\\ntwo'`), "POST https://x.example/a'b\nContent-Type: application/x-www-form-urlencoded\n\none\ntwo");
  assert.throws(() => fromCurl('wget https://x.example'), /no curl command/u); assert.throws(() => fromCurl('curl -v'), /no address/u); assert.throws(() => fromCurl(`curl 'https://x.example`), /no end/u);
});

test('a request becomes a curl command that gives the same request', () => {
  const write = (text, more) => { const file = parseRequestFile(text); return toCurl(file.requests[0], { file, ...more }); };
  assert.equal(write('@who = ann\nGET {{base}}/items/{{who}}/{{gone}}\nAccept: text/html\n', { environment: { base: 'https://x.example' } }), 'curl -X GET --location "https://x.example/items/ann/{{gone}}" \\\n    -H "Accept: text/html"');
  assert.equal(write(`# @no-redirect\nPOST https://x.example\nContent-Type: application/json\nAuthorization: Basic ann oak\n\n{"a": "it's"}\n`), `curl -X POST "https://x.example" \\\n    -H "Content-Type: application/json" \\\n    --basic --user "ann:oak" \\\n    -d '{"a": "it'\\''s"}'`);
  for (const text of ['POST https://x.example/up\nContent-Type: multipart/form-data; boundary=border\n\n--border\nContent-Disposition: form-data; name="note"\n\nhi\n--border\nContent-Disposition: form-data; name="photo"; filename="a.png"\nContent-Type: image/png\n\n< pic/a.png\n--border--', 'POST https://x.example\nContent-Type: image/png\n\n< big.bin', 'POST https://x.example\nContent-Type: application/x-www-form-urlencoded\n\na=1&b=two+words'])
    assert.equal(fromCurl(write(text)), text);
  assert.match(write('POST https://x.example\nContent-Type: application/x-www-form-urlencoded\n\na = 1 &\nb = two words'), /-d "a=1&b=two\+words"$/u); assert.match(write('GRAPHQL https://x.example\n\nquery { a }\n\n{"b": 1}'), /^curl -X POST [\s\S]*-d '\{"query":"query \{ a \}","variables":\{"b":1\}\}'$/u);
  assert.throws(() => write('WEBSOCKET ws://x.example\n'), /HTTP requests/u);
});

test('every shape of a new request is one request without a mistake', () => {
  for (const shape of Object.keys(SHAPES)) { const file = parseRequestFile(plain(shapeText(shape))); assert.deepEqual([shape, file.entries.length, file.issues], [shape, 1, []]); assert.ok(file.requests[0].url.text.includes('localhost:8080/'), shape); }
  const graph = parseRequestFile(plain(shapeText('graphql'))).requests[0]; assert.match(graph.body.parts[0].text, /^query Items\(\$count: Int\) \{\n {2}items\(first: \$count\)[\s\S]*\{\n {2}"count": 10\n\}$/u); assert.equal(parseRequestFile(plain(shapeText('websocket'))).requests[0].body.parts[0].text.split('\n').length, 5);
});

test('a member goes to the end of an object of an environment file', () => {
  const put = (text, keys, snippet) => { const { start, end, snippet: shaped } = insertion(text, keys, snippet), line = /^[ \t]*/u.exec(text.slice(text.lastIndexOf('\n', start - 1) + 1))[0], next = text.slice(0, start) + plain(shaped, line) + text.slice(end); JSON.parse(next); return next; };
  assert.equal(put('{}\n', [], '"${1:dev}": {\n  "${2:name}": "${3:value}"\n}'), '{\n  "dev": {\n    "name": "value"\n  }\n}\n');
  const two = put('{\n  "dev": {\n    "name": "a, }"\n  }\n}\n', ['dev'], '"${1:var}": "${2:value}"'); assert.equal(two, '{\n  "dev": {\n    "name": "a, }",\n    "var": "value"\n  }\n}\n');
  assert.equal(put(two, [], '"${1:new}": {}').replace(/\s+/gu, ''), '{"dev":{"name":"a,}","var":"value"},"new":{}}'); assert.deepEqual(JSON.parse(put(two, ['dev', 'Security', 'Auth'], '"${1:auth-id}": {\n  "Type": "OAuth2"\n}')).dev.Security, { Auth: { 'auth-id': { Type: 'OAuth2' } } });
  assert.deepEqual(JSON.parse(put('{"own": [1, {"b": "]"}], "dev": {}}', ['dev'], '"a": 1')), { own: [1, { b: ']' }], dev: { a: 1 } }); assert.throws(() => insertion('[]', [], '"a": 1'), /object/u); assert.throws(() => insertion('{"a": 1}', ['a'], '"b": 1'), /no object/u); assert.throws(() => insertion('{', [], '"a": 1'));
});
