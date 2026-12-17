'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const grpc = require('@grpc/grpc-js');
const { WebSocketServer } = require('ws');
const { createAuthorization, namesIn } = require('../src/http/authorize');
const { createCookies } = require('../src/http/records');
const { readServices } = require('../src/http/rpc');
const { createRequestRunner } = require('../src/http/runner');
const { readMessages } = require('../src/http/socket');

const open = server => new Promise(resolve => { server.listen(0, '127.0.0.1', () => resolve(`127.0.0.1:${server.address().port}`)); });
function runnerOf(options = {}) {
  const events = [], runner = createRequestRunner({ read: async () => undefined, write: async name => name, cookies: createCookies(), scripts: { run: async () => ({}) }, ...options });
  return { events, run: (text, more) => { events.length = 0; return runner.run({ file: path.resolve('calls.http'), text, ...more }, (kind, item, value) => { events.push([kind, value]); more?.on?.(kind, value); }); } };
}

test('the messages of a WebSocket request', () => {
  assert.deepEqual(readMessages('{"a": 1}\n===  // next\n\ntwo\nlines\n=== wait-for-server\n=== wait-for-server\nthree\n'), [{ text: '{"a": 1}', wait: 0 }, { text: 'two\nlines', wait: 0 }, { text: 'three', wait: 2 }]);
  assert.deepEqual(readMessages(''), []);
});

test('a WebSocket request talks until one side ends it', async t => {
  const server = http.createServer(), sockets = new WebSocketServer({ server, handleProtocols: list => [...list].at(-1) }), seen = []; let asked;
  sockets.on('headers', headers => headers.push('Set-Cookie: seat=4; Path=/'));
  sockets.on('connection', (socket, request) => { asked = request.headers; socket.on('message', data => { seen.push(String(data)); socket.send(`got ${data}`); if (String(data) === 'bye') socket.close(4001, 'done'); }); });
  const host = await open(server); t.after(() => { for (const client of sockets.clients) client.terminate(); server.close(); });
  const { run, events } = runnerOf(); let talk;
  const [result] = await run(`WEBSOCKET ws://${host}/room?x=a b\nX-Own: {{who}}\nSec-WebSocket-Protocol: one, two\n\nfirst\n=== wait-for-server\nsecond\n`, { environment: { values: { who: 'Ann' } },
    on: (kind, value) => { if (kind === 'open') talk = value; if (kind === 'message' && value.text === 'got second') talk.send('bye'); } });
  assert.equal(result.error, undefined); assert.deepEqual(seen, ['first', 'second', 'bye']); assert.equal(asked['x-own'], 'Ann'); assert.equal(asked['sec-websocket-protocol'], 'one,two');
  assert.deepEqual(result.response.messages.map(item => `${item.from} ${item.text}`), ['client first', 'server got first', 'client second', 'server got second', 'client bye', 'server got bye']);
  assert.equal(result.response.status, 101); assert.deepEqual(result.response.closed, { code: 4001, reason: 'done', stopped: false, error: undefined });
  assert.ok(events.some(([kind, value]) => kind === 'head' && value.headers.some(([name]) => name === 'Set-Cookie')));
  const [plain] = await run(`WEBSOCKET ${host.replace(/\d+$/u, '1')}\n`); assert.match(plain.error, /refused the connection/u);
  const stop = new AbortController(), waiting = run(`WEBSOCKET ws://${host}\n`, { signal: stop.signal, on: kind => { if (kind === 'open') stop.abort(); } });
  assert.equal((await waiting)[0].response.closed.stopped, true);
});

test('a gRPC request is checked against the .proto files of the project', async t => {
  const folder = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-rpc-'))); t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  fs.mkdirSync(path.join(folder, 'part'));
  fs.writeFileSync(path.join(folder, 'part', 'kinds.proto'), 'syntax = "proto3";\npackage shelf;\nmessage Crate { string label = 1; int32 count = 2; }\n');
  fs.writeFileSync(path.join(folder, 'shelf.proto'), 'syntax = "proto3";\npackage shelf;\nimport "part/kinds.proto";\nimport "google/protobuf/timestamp.proto";\nservice Shelf {\n  rpc Find (Crate) returns (Crate);\n  rpc List (Crate) returns (stream Crate);\n  rpc Fill (stream Crate) returns (Crate);\n}\n');
  fs.writeFileSync(path.join(folder, 'broken.proto'), 'service {');
  const files = [path.join(folder, 'shelf.proto'), path.join(folder, 'part', 'kinds.proto'), path.join(folder, 'broken.proto')], services = readServices(files, file => fs.readFileSync(file, 'utf8'));
  assert.deepEqual([...services.services.keys()], ['shelf.Shelf']);
  const server = new grpc.Server(), asked = [];
  server.addService(services.services.get('shelf.Shelf').methods, {
    Find: (call, answer) => { asked.push([call.metadata.get('x-own')[0], call.request]); if (call.request.label === 'none') answer({ code: grpc.status.NOT_FOUND, details: 'no such crate' }); else answer(null, { label: call.request.label, count: 7 }); },
    List: call => { for (let count = 1; count < 4; count++) call.write({ label: call.request.label, count }); call.end(); }, Fill: () => {},
  });
  const port = await new Promise((resolve, reject) => server.bindAsync('127.0.0.1:0', grpc.ServerCredentials.createInsecure(), (error, value) => error ? reject(error) : resolve(value))); t.after(() => server.forceShutdown());
  const { run } = runnerOf({ services: async () => services }), one = async (method, body) => (await run(`GRPC 127.0.0.1:${port}/shelf.Shelf/${method}\nX-Own: mine\n\n${body}\n`))[0];
  const found = await one('Find', '{"label": "oak"}'); assert.equal(found.error, undefined); assert.deepEqual(asked[0], ['mine', { label: 'oak' }]); assert.deepEqual(JSON.parse(found.response.text), { label: 'oak', count: 7 }); assert.equal(found.response.kind, 'json');
  assert.equal((await one('List', '{"label": "ash"}')).response.text.split('\n').length, 3);
  assert.equal((await one('Find', '{"label": "none"}')).error, 'NOT_FOUND: no such crate'); assert.match((await one('Find', '{"lable": "x"}')).error, /Crate has no field lable/u);
  assert.match((await one('Fill', '{}')).error, /stream of requests/u); assert.match((await one('Gone', '{}')).error, /has no method Gone/u);
});

test('tokens come from the configuration of the environment and are kept until they run out', async t => {
  const asked = []; let time = 0, count = 0;
  const server = http.createServer((request, response) => { let body = ''; request.on('data', part => { body += part; }).on('end', () => {
    asked.push({ url: request.url, authorization: request.headers.authorization, body }); response.setHeader('Content-Type', 'application/json');
    if (request.url === '/refuse') { response.statusCode = 400; response.end('{"error": "invalid_client", "error_description": "unknown client"}'); return; }
    response.end(JSON.stringify(request.url === '/token' ? { access_token: `t${++count}`, expires_in: 100, id_token: 'who', ...(body.includes('password') && { refresh_token: 'again' }) } : {}));
  }); });
  const host = await open(server); t.after(() => { server.closeAllConnections(); server.close(); });
  const Auth = { shop: { Type: 'OAuth2', 'Grant Type': 'Client Credentials', 'Token URL': `http://${host}/token`, 'Client ID': 'till', 'Client Secret': '{{secret}}', Scope: 'read', 'Custom Request Parameters': { audience: { Value: 'shop', Use: 'In Token Request' }, hint: { Value: 'x', Use: 'In Auth Request' } } },
    user: { Type: 'OAuth2', 'Grant Type': 'Password', 'Token URL': `http://${host}/token`, 'Client ID': 'till', Username: 'ann', Password: 'pw' }, mock: { Type: 'Mock', Token: 'plain', 'ID Token': 'id' }, bad: { 'Grant Type': 'Client Credentials', 'Token URL': `http://${host}/refuse`, 'Client ID': 'x', 'Client Secret': 'y' }, web: { 'Grant Type': 'Authorization Code' } };
  const authorization = createAuthorization({ now: () => time }), { run } = runnerOf({ authorization }), environment = { values: { secret: 's3', Security: { Auth } } };
  const last = async text => { const [result] = await run(`GET http://${host}/x\nAuthorization: Bearer {{$auth.${text}}}\n`, { environment }); return result.error ?? asked.at(-1).authorization; };
  assert.deepEqual(namesIn(`{{$auth.token("a")}} {{$auth.idToken('b')}}`).map(item => `${item.kind} ${item.name}`), ['token a', 'idToken b']);
  assert.equal(await last('token("shop")'), 'Bearer t1'); assert.equal(asked[0].authorization, `Basic ${Buffer.from('till:s3').toString('base64')}`);
  assert.equal(asked[0].body, 'grant_type=client_credentials&scope=read&audience=shop'); assert.equal(await last('token("shop")'), 'Bearer t1'); time = 95000; assert.equal(await last('token("shop")'), 'Bearer t2');
  assert.equal(await last('idToken("user")'), 'Bearer who'); assert.match(asked.at(-2).body, /grant_type=password&username=ann&password=pw&client_id=till/u); time = 200000; assert.equal(await last('token("user")'), 'Bearer t4'); assert.match(asked.at(-2).body, /grant_type=refresh_token&refresh_token=again/u);
  assert.equal(await last('token("mock")'), 'Bearer plain'); assert.match(await last('token("bad")'), /unknown client/u); assert.match(await last('token("gone")'), /no Auth configuration gone/u); assert.match(await last('token("web")'), /Authorization Code of web is not supported yet/u);
});
