'use strict';

const assert = require('node:assert/strict');
const http = require('node:http');
const http2 = require('node:http2');
const https = require('node:https');
const net = require('node:net');
const test = require('node:test');
const zlib = require('node:zlib');
const { digestAnswer, exchange } = require('../src/http/exchange');
const { buildBody, formBody, graphBody, readAddress, readAuthorization } = require('../src/http/request-body');
const { selfSigned } = require('./helpers/self-signed');

const serve = async (t, server) => { const sockets = new Set(); server.on('connection', socket => { sockets.add(socket); socket.on('close', () => sockets.delete(socket)); }); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); t.after(() => { for (const socket of sockets) socket.destroy(); server.close(); }); return server.address().port; };
const collect = async (request, options = {}) => { const chunks = []; const answer = await exchange({ method: 'GET', headers: [], ...request, address: readAddress(request.address) }, { timeout: 4000, connectionTimeout: 4000, ...options, onData: chunk => chunks.push(chunk) }); return { ...answer, text: Buffer.concat(chunks).toString('utf8') }; };
const echo = (request, response) => { const chunks = []; request.on('data', chunk => chunks.push(chunk)).on('end', () => { response.setHeader('Content-Type', 'application/json'); response.end(JSON.stringify({ method: request.method, url: request.url, headers: request.headers, body: Buffer.concat(chunks).toString('utf8') })); }); };

test('addresses get their scheme, host and encoding', () => {
  const read = (text, options) => { const { href, port, path } = readAddress(text, options); return [href, port, path]; };
  assert.deepEqual(read('localhost/hello'), ['http://localhost/hello', 80, '/hello']);
  assert.deepEqual(read('/hello?a=1', { host: 'box:81' }), ['http://box:81/hello?a=1', 81, '/hello?a=1']);
  assert.deepEqual(read('https://box/api?name=@#$somebody&qwerty=%40%23%24&p=a/b c&q=1+2'), ['https://box/api?name=%40%23%24somebody&qwerty=%40%23%24&p=a%2Fb%20c&q=1+2', 443, '/api?name=%40%23%24somebody&qwerty=%40%23%24&p=a%2Fb%20c&q=1+2']);
  assert.equal(read('https://box/api?name=@#$somebody&x=%40', { encode: false })[0], 'https://box/api?name=@#$somebody&x=%40');
  assert.equal(read('http://box/a b/한?x=한#end')[2], '/a%20b/%ED%95%9C?x=%ED%95%9C%23end');
  assert.equal(read('http://box/a/../b#end')[2], '/a/../b');
  assert.throws(() => readAddress('/hello'), /Name the host/u); assert.throws(() => readAddress('http://'), /no address|no host/u);
  assert.deepEqual([readAddress('http://ann:p%20w@box/').user, readAddress('http://[::1]:8080/x').hostname], ['ann', '::1']);
  assert.deepEqual([readAuthorization('Basic ann my word'), readAuthorization('Basic YW5u'), readAuthorization('Digest username="x", realm="y"')], [{ kind: 'basic', user: 'ann', password: 'my word' }, undefined, undefined]);
});

test('bodies are built from texts and files', async () => {
  assert.equal(formBody('a = 1 &\nb = %+x & c&\nname=two words&d=%41%&'), 'a=1&b=%2Bx&c&name=two+words&d=%41%26');
  assert.deepEqual(JSON.parse(graphBody('query ($n: Int!) { a(n: $n) { b } }\n\n{ "n": 1 }')), { query: 'query ($n: Int!) { a(n: $n) { b } }', variables: { n: 1 } });
  assert.deepEqual(JSON.parse(graphBody('{\n  a { b }\n}')), { query: '{\n  a { b }\n}' });
  const read = async file => Buffer.from(`<${file}>`), build = async (parts, headers, method) => { const { bytes, added } = await buildBody(parts, { headers, method, read, resolve: text => text.replaceAll('{{x}}', 'y') }); return [bytes?.toString('utf8'), added]; };
  assert.deepEqual(await build([{ text: '{\r\n  "a": "{{x}}"\r\n}' }], [['Content-Type', 'application/json']]), ['{\n  "a": "y"\n}', []]);
  assert.deepEqual(await build([{ file: 'a.txt' }, { text: 'mid' }, { file: '{{x}}.txt' }], []), ['<a.txt>\nmid\n<y.txt>', []]);
  assert.deepEqual(await build([{ text: '--own\nContent-Disposition: form-data; name="f"\n\n// a note\none\n# two\n--own\nContent-Disposition: form-data; name="g"; filename="g"\n' }, { file: 'g' }, { text: '--own--' }], [['Content-Type', 'multipart/form-data']]),
    ['--own\r\nContent-Disposition: form-data; name="f"\r\n\r\none\r\n# two\r\n--own\r\nContent-Disposition: form-data; name="g"; filename="g"\r\n\r\n<g>\r\n--own--\r\n', [['Content-Type', 'multipart/form-data; boundary=own']]]);
  assert.deepEqual(await build([{ text: 'query { a }' }], [], 'GRAPHQL'), ['{"query":"query { a }"}', [['Content-Type', 'application/json']]]);
  assert.deepEqual(await build(undefined, []), [undefined, []]);
});

test('a request keeps its headers and gets its answer unpacked', async t => {
  const port = await serve(t, http.createServer((request, response) => {
    if (request.url === '/zip') { response.writeHead(200, { 'Content-Encoding': 'gzip', 'Set-Cookie': ['a=1', 'b=2'] }); response.end(zlib.gzipSync('packed')); return; }
    if (request.url === '/none') { response.writeHead(204, 'Nothing'); response.end(); return; }
    echo(request, response);
  })), base = `http://127.0.0.1:${port}`;
  const answer = await collect({ address: `${base}/a?b=c d`, method: 'POST', headers: [['X-Own', 'één'], ['Accept', '*/*']], body: Buffer.from('hi') }), said = JSON.parse(answer.text);
  assert.deepEqual([answer.status, answer.version, said.method, said.url, said.body, Buffer.from(said.headers['x-own'], 'latin1').toString('utf8'), said.headers.host, said.headers['content-length']], [200, 'HTTP/1.1', 'POST', '/a?b=c%20d', 'hi', 'één', `127.0.0.1:${port}`, '2']);
  const packed = await collect({ address: `${base}/zip` }); assert.deepEqual([packed.text, packed.length, packed.headers.filter(item => item[0] === 'Set-Cookie').length], ['packed', 6, 2]);
  const none = await collect({ address: `${base}/none` }); assert.deepEqual([none.status, none.statusText, none.length], [204, 'Nothing', 0]);
  assert.equal(JSON.parse((await collect({ address: base.replace('//', '//ann:word@') })).text).headers.authorization, `Basic ${Buffer.from('ann:word').toString('base64')}`);
});

test('an agent the extension host puts into http.request does not take the connection over', async t => {
  const given = http.request; t.after(() => { http.request = given; }); http.request = options => given({ ...options, createConnection: undefined, agent: new http.Agent(), host: '127.0.0.1', port: 9 });
  const port = await serve(t, http.createServer((request, response) => response.end('here')));
  assert.equal((await collect({ address: `http://127.0.0.1:${port}` })).text, 'here');
});

test('redirects are followed, or shown when the request says so', async t => {
  const seen = [], other = await serve(t, http.createServer(echo)), port = await serve(t, http.createServer((request, response) => {
    seen.push(`${request.method} ${request.url}`);
    if (request.url === '/go') { response.writeHead(302, { Location: '/to?x=1', 'Set-Cookie': 'seat=1' }); response.end('moved'); }
    else if (request.url === '/keep') { response.writeHead(307, { Location: '/to' }); response.end(); }
    else if (request.url === '/away') { response.writeHead(301, { Location: `http://127.0.0.1:${other}/there` }); response.end(); }
    else if (request.url === '/round') { response.writeHead(302, { Location: '/round' }); response.end(); } else echo(request, response);
  })), base = `http://127.0.0.1:${port}`, stored = [], cookies = { header: address => stored.length && address.port === port ? stored.join('; ') : undefined, store: (_, lines) => stored.push(...lines) };
  const answer = await collect({ address: `${base}/go`, method: 'POST', headers: [['Content-Type', 'text/plain'], ['Authorization', 'Basic ann word']], body: Buffer.from('x') }, { cookies }), said = JSON.parse(answer.text);
  assert.deepEqual([said.method, said.url, said.body, said.headers['content-type'], said.headers.cookie, said.headers.authorization], ['GET', '/to?x=1', '', undefined, 'seat=1', 'Basic YW5uOndvcmQ=']);
  assert.deepEqual(answer.redirects, [{ status: 302, href: `${base}/go`, to: '/to?x=1' }]);
  const kept = JSON.parse((await collect({ address: `${base}/keep`, method: 'PUT', body: Buffer.from('x') })).text); assert.deepEqual([kept.method, kept.body], ['PUT', 'x']);
  const away = JSON.parse((await collect({ address: `${base}/away`, headers: [['Authorization', 'Basic ann word'], ['X-Own', '1']] })).text); assert.deepEqual([away.headers.authorization, away.headers['x-own']], [undefined, '1']);
  const plain = await collect({ address: `${base}/go` }, { redirect: false }); assert.deepEqual([plain.status, plain.text, plain.redirects], [302, 'moved', []]);
  await assert.rejects(collect({ address: `${base}/round` }), /more than 10 times/u);
});

test('a Digest question is answered', async t => {
  // The example of RFC 2617.
  const answer = digestAnswer('Digest realm="testrealm@host.com", qop="auth,auth-int", nonce="dcd98b7102dd2f0e8b11d0f600bfb0c093", opaque="5ccc069c403ebaf9f0171e9517f40e41"', { user: 'Mufasa', password: 'Circle Of Life' }, 'GET', '/dir/index.html', 1, '0a4f113b');
  assert.match(answer, /response="6629fae49393a05397450978507c4ef1"/u);
  let asks = 0; const port = await serve(t, http.createServer((request, response) => { if (!request.headers.authorization) { asks++; response.writeHead(401, { 'WWW-Authenticate': 'Digest realm="r", nonce="n", qop="auth"' }); response.end('who?'); } else echo(request, response); }));
  const done = await collect({ address: `http://127.0.0.1:${port}/x`, headers: [['Authorization', 'Digest ann word']] }); assert.equal(asks, 1); assert.match(JSON.parse(done.text).headers.authorization, /^Digest username="ann", realm="r", nonce="n", uri="\/x"/u);
});

test('HTTP/2 is spoken where the server offers it', async t => {
  const own = selfSigned(), seen = [], two = http2.createSecureServer({ ...own, allowHTTP1: true }, (request, response) => { seen.push(request.httpVersion); response.setHeader('X-Two', 'yes'); echo(request, response); }), port = await serve(t, two), address = `https://localhost:${port}/a`;
  await assert.rejects(collect({ address: address.replace('localhost', '127.0.0.1') }), /certificate of 127\.0\.0\.1:\d+ is not trusted/u);
  const secure = { rejectUnauthorized: false }, answer = await collect({ address: address.replace('localhost', '127.0.0.1'), method: 'POST', headers: [['X-Own', '1'], ['Connection', 'Keep-Alive']], body: Buffer.from('hi') }, { secure }), said = JSON.parse(answer.text);
  assert.deepEqual([answer.version, said.method, said.body, said.headers['x-own'], seen], ['HTTP/2', 'POST', 'hi', '1', ['2.0']]); assert.ok(answer.headers.some(item => item[0] === 'x-two'));
  assert.equal((await collect({ address: address.replace('localhost', '127.0.0.1'), version: 'HTTP/1.1' }, { secure: { ca: own.cert } })).version, 'HTTP/1.1');
  const plain = await serve(t, http2.createServer(echo)); assert.equal((await collect({ address: `http://127.0.0.1:${plain}/p`, version: 'HTTP/2 (Prior Knowledge)' })).version, 'HTTP/2');
});

test('a proxy carries both kinds of addresses', async t => {
  const own = selfSigned(), target = await serve(t, http.createServer(echo)), safe = await serve(t, https.createServer(own, echo)), seen = [];
  const way = http.createServer((request, response) => { seen.push(`${request.method} ${request.url} ${request.headers['proxy-authorization'] ?? ''}`.trim()); const to = new URL(request.url); request.pipe(http.request({ host: to.hostname, port: to.port, path: to.pathname, method: request.method, headers: request.headers }, answer => { response.writeHead(answer.statusCode, answer.headers); answer.pipe(response); })); });
  way.on('connect', (request, socket) => { seen.push(`CONNECT ${request.url}`); const [host, port] = request.url.split(':'); const out = net.connect(Number(port), host, () => { socket.write('HTTP/1.1 200 Fine\r\n\r\n'); out.pipe(socket); socket.pipe(out); }); out.on('error', () => socket.destroy()); socket.on('error', () => out.destroy()); });
  const port = await serve(t, way), proxy = () => `http://ann:word@127.0.0.1:${port}`;
  assert.equal(JSON.parse((await collect({ address: `http://127.0.0.1:${target}/plain` }, { proxy })).text).url, '/plain');
  assert.equal(JSON.parse((await collect({ address: `https://127.0.0.1:${safe}/safe` }, { proxy, secure: { rejectUnauthorized: false } })).text).url, '/safe');
  assert.deepEqual(seen, [`GET http://127.0.0.1:${target}/plain Basic YW5uOndvcmQ=`, `CONNECT 127.0.0.1:${safe}`]);
});

test('time limits, a stop and a refused connection end a request with a reason', async t => {
  const port = await serve(t, http.createServer((request, response) => { if (request.url === '/part') { response.writeHead(200); response.write('one'); } })), closed = await serve(t, http.createServer(echo));
  await assert.rejects(collect({ address: `http://127.0.0.1:${port}/never` }, { timeout: 150 }), /sent nothing for 0\.15 s/u);
  await assert.rejects(collect({ address: `http://127.0.0.1:${port}/part` }, { timeout: 150 }), /sent nothing/u);
  const controller = new AbortController(), waiting = collect({ address: `http://127.0.0.1:${port}/never` }, { signal: controller.signal }); setTimeout(() => controller.abort(), 50); await assert.rejects(waiting, /was stopped/u);
  const gone = http.createServer(); await new Promise(resolve => gone.listen(0, '127.0.0.1', resolve)); const free = gone.address().port; await new Promise(resolve => gone.close(resolve));
  await assert.rejects(collect({ address: `http://127.0.0.1:${free}/` }), new RegExp(`127\\.0\\.0\\.1:${free} refused the connection`, 'u')); assert.ok(closed);
});
