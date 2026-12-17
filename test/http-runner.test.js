'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createCookies } = require('../src/http/records');
const { createMemory, createRequestRunner } = require('../src/http/runner');
const { createScripts } = require('../src/http/scripts');

async function setup(t, files = {}) {
  const asked = [], server = http.createServer((request, response) => {
    const chunks = []; request.on('data', part => chunks.push(part)).on('end', () => {
      const body = Buffer.concat(chunks).toString('utf8'); asked.push({ method: request.method, url: request.url, headers: request.headers, body });
      response.writeHead(request.url === '/login' ? 201 : 200, { 'Content-Type': 'application/json', ...(request.url === '/login' && { 'Set-Cookie': 'seat=12; Path=/' }) }); response.end(JSON.stringify({ token: 'till', id: 7, list: ['a', 'b'] }));
    });
  });
  await new Promise(resolve => { server.listen(0, '127.0.0.1', resolve); });
  const folder = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-runner-'))), scripts = createScripts({ folders: [folder] }), cookies = createCookies(), written = {}, base = `http://127.0.0.1:${server.address().port}`;
  t.after(() => { scripts.dispose(); server.closeAllConnections(); server.close(); fs.rmSync(folder, { recursive: true, force: true }); });
  for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(folder, name), text);
  const memory = createMemory(), runner = createRequestRunner({ memory, scripts, cookies, read: async name => { try { return fs.readFileSync(name); } catch { return undefined; } }, write: async (name, bytes, force) => { written[path.basename(name)] = { text: bytes.toString(), force }; return name; } });
  const events = [], run = async (text, options = {}) => { events.length = 0; return runner.run({ file: path.join(folder, 'calls.http'), text, environment: { values: { base } }, ...options }, (kind, item, value) => events.push([kind, item.name, value])); };
  return { asked, base, cookies, events, folder, memory, run, written };
}

test('requests of a file run one after the other; scripts, cookies and kept values carry on', async t => {
  const { asked, run, memory, events } = await setup(t), results = await run(`@who = Ann

### sign in
POST {{base}}/login
Content-Type: application/json

{"who": "{{who}}"}

> {%
  client.global.set("token", response.body.token);
  client.variables.file.set("who", "Ben");
  client.test("created", () => client.assert(response.status === 201));
%}

###
< {% request.variables.set("sign", request.body.tryGetSubstituted().length); %}
PUT {{base}}/item/{{who}}?q=a b
Authorization: Bearer {{token}}
X-Sign: {{sign}}

Hi {{$uuid}}
`);
  assert.deepEqual(results.map(item => [item.item.name, item.response.status, item.error, item.tests.map(one => one.ok)]), [['sign in', 201, undefined, [true]], ['#2', 200, undefined, []]]);
  assert.deepEqual([asked[0].body, asked[1].url, asked[1].headers.authorization, asked[1].headers['x-sign'], asked[1].headers.cookie], ['{"who": "Ann"}', '/item/Ben?q=a%20b', 'Bearer till', '39', 'seat=12']);
  assert.match(asked[1].body, /^Hi [\da-f-]{36}$/u); assert.equal(asked[1].headers['user-agent'], 'Rocketbrain-HTTP-Client'); assert.deepEqual(memory.global, { token: 'till' });
  assert.deepEqual(events.filter(item => item[1] === 'sign in').map(item => item[0]), ['start', 'sent', 'head', 'data', 'answer', 'test', 'end']);
  // The value of the script counts in the next run until the line in the file changes.
  await run('@who = Ann\nGET {{base}}/{{who}}'); await run('@who = Cleo\nGET {{base}}/{{who}}'); assert.deepEqual(asked.slice(2).map(item => item.url), ['/Ben', '/Cleo']);
});

test('a list sends a request for each of its elements', async t => {
  const { asked, run } = await setup(t), results = await run('< {% request.variables.set("all", [{"id": 1, "n": "x"}, {"id": 2, "n": "y"}]); %}\nGET {{base}}/{{$.all..id}}/{{$.all..n}}\n\n> {% client.log(request.iteration(), request.templateValue(1)); %}');
  assert.deepEqual([asked.map(item => item.url), results.map(item => item.logs.after[0].text)], [['/1/x', '/2/y'], ['0 1', '1 2']]);
});

test('a request with a name without a value is not sent, nor one whose script failed', async t => {
  const { asked, run } = await setup(t), results = await run('GET {{base}}/{{gone}}/{{lost}}\n\n###\n< {% nope(); %}\nGET {{base}}/x\n\n###\nGET ftp://box/\n\n###\nGET {{base}}/ok');
  assert.deepEqual(results.map(item => item.error), ['These variables have no value: gone, lost', 'ReferenceError: nope is not defined', 'ftp is no protocol of this client', undefined]); assert.equal(asked.length, 1); assert.equal(results[1].script.line, 3);
});

test('run lines send requests of this and of other files with values of their own', async t => {
  const { asked, run } = await setup(t, { 'other.http': '@name = none\n### one\nGET {{base}}/one/{{name}}\n\n### two\nGET {{base}}/two/{{name}}' });
  await run('import other.http\n@mine = M\n\nrun other.http (@name={{mine}})\n\n###\nrun #two (@name=b)\n\n###\nrun #here\n\n### here\nGET {{base}}/here', { pick: file => file.entries.filter(item => item.kind === 'run') });
  assert.deepEqual(asked.map(item => item.url), ['/one/M', '/two/M', '/two/b', '/here']); await assert.rejects(run('run #no'), /request no was not found/u);
});

test('bodies and scripts come from files, and answers go to files', async t => {
  const { asked, run, written } = await setup(t, { 'body.json': '{"a":1}', 'check.js': 'client.test("from a file", () => {});\nclient.log(response.body.id);' });
  const [result] = await run('POST {{base}}/f\n\n< ./body.json\n\n> check.js\n\n>> out.json\n>>! again.json'); assert.deepEqual([asked[0].body, result.tests[0].name, result.logs.after[0].text, result.sent.text], ['{"a":1}', 'from a file', '7', '< ./body.json']);
  assert.deepEqual(Object.entries(written).map(([name, item]) => [name, item.force, item.text.length > 10]), [['out.json', false, true], ['again.json', true, true]]);
  assert.match((await run('POST {{base}}/f\n\n< ./none.json'))[0].error, /none\.json was not found/u);
});

test('tags steer a request, and a stop ends the run', async t => {
  const { run, cookies } = await setup(t); await run('# @no-cookie-jar\nGET {{base}}/login'); assert.equal(cookies.list().length, 0); await run('GET {{base}}/login'); assert.equal(cookies.list().length, 1);
  const controller = new AbortController(), waiting = run('GET {{base}}/a\n\n> {% for (;;); %}\n\n###\nGET {{base}}/b', { signal: controller.signal }); setTimeout(() => controller.abort(), 600); const results = await waiting; assert.deepEqual([results.length, results[0].stopped], [1, true]);
});
