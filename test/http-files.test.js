'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { entryAt, parseRequestFile, timeOf } = require('../src/http/request-file');
const { jsonPath, queryPath, readPath } = require('../src/http/json-path');
const { createResolver, dynamicNames, dynamicValue, templatesOf } = require('../src/http/variables');
const { createEnvironments, foldersAbove, parseEnvironments } = require('../src/http/environments');
const { addToLog, createCookies, isResponse, logEntries, logEntry, parseCookies, responseName } = require('../src/http/records');
const { kindOf, layOutJson, layOutXml, readText } = require('../src/http/response-text');

const at = (text, item) => text.slice(item.start, item.end);

test('a file of requests is read into its requests with their names, headers, bodies and scripts', () => {
  const text = ['@host = example.com', '', '### first', '# @no-redirect', '# @timeout 2 m', '< {% one(); %}', 'GET https://{{host}}/a', '    ?x=1', '    &y=2 HTTP/2', 'Accept: text/plain', '# a comment', 'X-Empty:', '', '', '###', '// @name second', 'POST /b',
    'Host: example.com', '', '# not sent', '{"a": 1}', '# sent', '< ./part.json', '', '> {%', '  two();', '%}', '>>! out.json', '<> 2026-01-02T030405.200.json', '', '###', '', 'example.com/c', '', '###', 'run #second (@host=other.example, @n = 2)', 'import ./more.http', 'run ./more.http'].join('\r\n');
  const file = parseRequestFile(text), [first, second, third] = file.requests; assert.deepEqual(file.issues, []);
  assert.deepEqual(file.variables.map(item => [item.name, item.value, text.slice(item.valueStart, item.valueEnd)]), [['host', 'example.com', 'example.com']]);
  assert.deepEqual(file.requests.map(item => [item.name, item.index, item.method, item.url.text, item.version, item.line]), [['first', 1, 'GET', 'https://{{host}}/a?x=1&y=2', 'HTTP/2', 6], ['second', 2, 'POST', '/b', undefined, 16], ['#3', 3, '', 'example.com/c', undefined, 32]]);
  assert.deepEqual([first.options, first.before.script, first.headers.map(item => [item.name, item.value])], [{ redirect: false, cookies: true, log: true, encode: true, timeout: 120000 }, ' one(); ', [['Accept', 'text/plain'], ['X-Empty', '']]]);
  assert.deepEqual([first.body, second.body.parts.map(part => part.file ?? part.text), second.handler.script.trim(), second.handler.line], [undefined, ['{"a": 1}\r\n# sent', './part.json'], 'two();', 24]);
  assert.deepEqual([second.redirects.map(item => [item.path, item.force]), second.responses.map(item => item.path), at(text, second.named)], [[['out.json', true]], ['2026-01-02T030405.200.json'], 'second']);
  assert.deepEqual(file.entries.filter(item => item.kind === 'run').map(item => [item.name, item.path, item.values]), [['second', undefined, { host: 'other.example', n: '2' }], [undefined, './more.http', {}]]); assert.deepEqual(file.imports.map(item => item.path), ['./more.http']);
  // A place belongs to the block it stands in.
  assert.deepEqual([entryAt(file, text.indexOf('# @no-redirect')), entryAt(file, text.indexOf('two()')), entryAt(file, 0)], [first, second, undefined]);
});

test('what cannot be read in a file of requests is told at its place', () => {
  const told = text => parseRequestFile(text).issues.map(item => [item.kind, text.slice(item.start, item.end)]);
  assert.deepEqual(told('@name\nGET http://a.example\n\n> {% x();'), [['variable', '@name'], ['script', '{%']]); assert.deepEqual(told('GET'), [['address', 'GET']]);
  assert.deepEqual(told('# @timeout soon\nGET http://a.example\n\n> a.js\n> b.js\n> {% c %}'), [['time', '@timeout soon'], ['handler', '>'], ['handler', '>']]); assert.deepEqual(told('run #a (b)'), [['variable', 'run #a (b)']]);
  // Two requests of one name are told apart by their places.
  assert.deepEqual(parseRequestFile('### a\nGET x.example\n### a\nGET y.example\n###\nGET z.example').requests.map(item => item.name), ['a #1', 'a #2', '#3']);
  assert.deepEqual(['5', '5 s', '100 ms', '1.5 m', 'x'].map(timeOf), [5000, 5000, 100, 90000, undefined]);
});

test('paths find one place or a list, with slices, filters and functions', () => {
  const value = { shop: { items: [{ name: 'cup', price: 4, tags: ['red'] }, { name: 'pan', price: 20 }, { name: 'jar', price: 9, tags: [] }], 'open now': true }, none: null };
  const cases = [['$.shop.items[0].name', 'cup'], ['shop.items[-1].name', 'jar'], ["$['shop']['open now']", true], ['$.shop.items[*].name', ['cup', 'pan', 'jar']], ['$..name', ['cup', 'pan', 'jar']], ['$.shop.items[0,2].price', [4, 9]], ['$.shop.items[1:].name', ['pan', 'jar']], ['$.shop.items[::2].name', ['cup', 'jar']],
    ['$.shop.items[?(@.price > 5 && @.name != "jar")].name', ['pan']], ['$.shop.items[?(@.tags)].name', ['cup', 'jar']], ["$.shop.items[?(@.name =~ /^P/i)].price", [20]], ['$.shop.items[?(@.name in ["cup","jar"])].price', [4, 9]], ['$.shop.items[?(!(@.price < $.shop.items[1].price))].name', ['pan']], ['$.shop.items.length()', 3], ['$..price.sum()', 33], ['$.shop.items[?(@.price > 10)].price.max()', 20], ['$.gone.length()', null], ['$.none', null], ['$.gone', null], ['$.gone[*]', []]];
  for (const [path, expected] of cases) assert.deepEqual(jsonPath(value, path), expected, path);
  assert.deepEqual([queryPath(value, 'none'), queryPath(value, 'gone'), jsonPath('{"a":[1,2]}', '$.a')], [{ found: true, many: false, value: null }, { found: false, many: false, value: undefined }, [1, 2]]);
  for (const path of ['$.a[', '$.a[?(@.b]', '$.a.sum(1)', '$.', "$['a"]) assert.throws(() => readPath(path), /in the path/u, path); assert.throws(() => jsonPath(value, '$.shop.other()'), /not known/u);
});

test('variables take the value of the environment first, name others, and ask for a request for each element of a list', () => {
  const resolver = createResolver({ scopes: { request: { who: 'request', only: 'r' }, file: { who: 'file', deep: '{{base}}/{{only}}' }, global: { who: 'global' }, environment: { who: 'environment', base: 'http://a.example', user: { name: 'Ada' } } } });
  assert.equal(resolver.text('{{who}} {{ deep }} {{user.name}} {{user}}'), 'environment http://a.example/r Ada {"name":"Ada"}'); assert.deepEqual([[...resolver.state.missing], resolver.times], [[], undefined]);
  assert.equal(resolver.text('{{nobody}}!'), '{{nobody}}!'); assert.deepEqual([...resolver.state.missing], ['nobody']);
  assert.match(createResolver({ scopes: { file: { a: '{{b}}', b: '{{a}}' } } }).text('{{a}}'), /\{\{/u);
  const lists = iteration => { const found = createResolver({ scopes: { file: { ids: [1, 2, 3], names: ['a', '{{x}}'], x: 'b' } }, iteration }); return [found.text('{{ids}}-{{names}}'), found.times]; }; assert.deepEqual([lists(0), lists(1)], [['1-a', 2], ['2-b', 2]]);
  // A name with $ keeps its value at its place, so the script before the request and the request see the same.
  const kept = {}, one = createResolver({ kept }).text('{{$uuid}} {{$random.integer(5, 6)}}', 'url'), two = createResolver({ kept }).text('{{$uuid}} {{$random.integer(5, 6)}}', 'url'); assert.equal(one, two); assert.match(one, /^[\da-f-]{36} 5$/u);
  assert.deepEqual([dynamicValue('$env.Shop', { env: { Shop: 'x' } }), dynamicValue('$env.GONE', { env: {} }), dynamicValue('$projectRoot', { places: { projectRoot: 'D:/p' } }), dynamicValue('$nothing'), dynamicValue('$random.integer(6, 5)').error.startsWith('$random.integer(6, 5)')], [{ value: 'x' }, undefined, { value: 'D:/p' }, undefined, true]);
  const plain = dynamicNames.filter(name => !['$projectRoot', '$historyFolder'].includes(name) && !/alphabetic|alphanumeric|hexadecimal|numeric/u.test(name)); for (const name of plain) { const found = dynamicValue(name); assert.ok(found && found.error === undefined && found.value !== undefined, name); }
  assert.deepEqual(templatesOf('a {{ x }} {{y}}').map(({ name, start, from, to }) => [name, start, from, to]), [['x', 5, 2, 9], ['y', 12, 10, 15]]);
});

test('an environment comes from the nearest files, the private one before the public one', async () => {
  const root = path.resolve('/shop'), file = (...parts) => path.join(root, ...parts), files = { [file('http-client.env.json')]: '{"dev":{"host":"far","port":1},"prod":{"host":"p"}}', [file('api', 'http-client.env.json')]: '\uFEFF{"dev":{"host":"near"}}',
    [file('http-client.private.env.json')]: '{"dev":{"host":"mine","SSLConfiguration":{"verifyHostCertificate":false}},"own":{"a":1}}', [file('other', 'http-client.env.json')]: '{"dev":{},"test":{"host":"t"}}' };
  const environments = createEnvironments(async name => files[name]), request = file('api', 'a.http');
  assert.deepEqual(await environments.list(request, root, [root, file('other')]), { own: ['dev', 'prod', 'own'], others: [{ name: 'test', folder: file('other') }] });
  assert.deepEqual(await environments.values('dev', request, root), { values: { host: 'mine' }, files: { public: file('api', 'http-client.env.json'), private: file('http-client.private.env.json') }, secure: { verifyHostCertificate: false } });
  assert.deepEqual([(await environments.values('test', request, root, [file('other')])).values, (await environments.values('', request, root)).values], [{ host: 't' }, {}]); await assert.rejects(environments.values('gone', request, root), /gone/u);
  assert.deepEqual([foldersAbove(file('api', 'v1'), root), foldersAbove(path.resolve('/else'), root)], [[file('api', 'v1'), file('api'), root], [path.resolve('/else')]]);
  assert.deepEqual(parseEnvironments('{"a":{"x":1},"b":2}'), { a: { x: 1 } }); assert.throws(() => parseEnvironments('[1]'), /object/u); assert.throws(() => parseEnvironments('{a}'), /http-client\.env\.json is no valid JSON/u);
});

test('cookies go back to the servers and paths they came from, until they end', () => {
  let now = Date.parse('2026-01-01T00:00:00Z'); const jar = createCookies('# domain\tpath\tname\tvalue\tdate\nexample.com\t/\told\tv\t-1\nexample.com\t/\tgone\tv\tThu, 01 Jan 2020 00:00:00 GMT\n', () => now), home = { hostname: 'www.example.com', path: '/shop/list?x=1' };
  jar.store(home, ['sid=1; Path=/', 'deep=2', 'wide=3; Domain=example.com; Max-Age=60', 'bad=4; Domain=com', 'other=5; Domain=else.example', 'noname']); assert.equal(jar.changed, true);
  assert.equal(jar.header(home), 'deep=2; wide=3; sid=1'); assert.equal(jar.header({ hostname: 'www.example.com', path: '/' }), 'sid=1'); assert.equal(jar.header({ hostname: 'api.example.com', path: '/shop' }), 'wide=3'); assert.equal(jar.header({ hostname: 'example.com', path: '/shopping' }), 'old=v');
  now += 61_000; assert.equal(jar.header(home), 'deep=2; sid=1'); jar.store(home, ['sid=; Path=/; Max-Age=0']); assert.equal(jar.header(home), 'deep=2');
  // The file keeps what is left and is read again as it was written.
  const again = parseCookies(jar.text()); assert.deepEqual(again.map(item => [item.domain, item.path, item.name, item.value, item.expires]), [['example.com', '/', 'old', 'v', Infinity], ['www.example.com', '/shop', 'deep', '2', Infinity]]);
});

test('the log keeps the last fifty requests, the newest first, and names their answers', () => {
  const date = new Date(2026, 0, 2, 3, 4, 5); assert.deepEqual([responseName(date, 200, 'json'), responseName(date, 404, 'html', 1)], ['2026-01-02T030405.200.json', '2026-01-02T030405-1.404.html']); assert.deepEqual(['2026-01-02T030405-1.404.html', '2026-01-02T030405.200.json', 'a.200.json'].map(isResponse), [true, true, false]);
  const entry = logEntry({ method: 'POST', href: 'http://a.example/', headers: [['A', '1']], body: 'x\n\n' }, '2026-01-02T030405.200.json'); assert.equal(entry, 'POST http://a.example/\nA: 1\n\nx\n\n<> 2026-01-02T030405.200.json');
  let text = ''; for (let index = 0; index < 55; index++) text = addToLog(text, `GET http://a.example/${index}`); assert.deepEqual([logEntries(text).length, logEntries(text)[0], logEntries(text).at(-1)], [50, 'GET http://a.example/54', 'GET http://a.example/5']);
  assert.equal(addToLog('', entry), `${entry}\n\n###\n`);
});

test('an answer is told by its type, or by its bytes when the server names none', () => {
  const kind = (type, bytes = Buffer.from('x'), more = []) => { const found = kindOf([...type ? [['Content-Type', type]] : [], ...more], bytes); return [found.kind, found.extension, found.stream ?? false]; };
  assert.deepEqual([kind('application/json; charset=utf-8'), kind('application/problem+json'), kind('text/html'), kind('image/svg+xml'), kind('application/atom+xml'), kind('text/event-stream'), kind('text/plain'), kind('application/pdf'), kind('application/octet-stream'), kind('')],
    [['json', 'json', false], ['json', 'json', false], ['html', 'html', false], ['image', 'svg', false], ['xml', 'xml', false], ['text', 'txt', true], ['text', 'txt', false], ['binary', 'pdf', false], ['binary', 'bin', false], ['text', 'txt', false]]);
  assert.deepEqual([kind('', Buffer.from(' {"a":1}')), kind('', Buffer.from([0, 1])), kind('application/octet-stream', Buffer.from('x'), [['Content-Disposition', 'attachment; filename="a.zip"']])], [['json', 'json', false], ['binary', 'bin', false], ['binary', 'zip', false]]);
  assert.deepEqual([readText(Buffer.from([0xe9]), [['Content-Type', 'text/plain; charset=ISO-8859-1']]), readText(Buffer.from('\uFEFFé'), []), readText(Buffer.from([0xff, 0xfe, 0x41, 0]), [])], ['é', 'é', 'A']);
  assert.equal(layOutJson('{"a":[1.0,{}],"b":"x, y","c":[]}'), '{\n  "a": [\n    1.0,\n    {}\n  ],\n  "b": "x, y",\n  "c": []\n}'); assert.equal(layOutJson('{a}'), '{a}');
  assert.equal(layOutXml('<?xml version="1.0"?><a x="1>"><b>t</b><c/><d><e/></d><f></f></a>'), '<?xml version="1.0"?>\n<a x="1>">\n    <b>t</b>\n    <c/>\n    <d>\n        <e/>\n    </d>\n    <f></f>\n</a>');
});
