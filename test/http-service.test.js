'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createHttpService } = require('../src/http/service');

async function setup(t, options = {}) {
  const asked = [], server = http.createServer((request, response) => {
    asked.push(request); const end = (type, body, more) => { response.writeHead(200, { 'Content-Type': type, ...more }); response.end(body); };
    if (request.url === '/page') end('text/html; charset=utf-8', '<p>hi</p>'); else if (request.url === '/dot') end('image/png', Buffer.from('89504e470d0a1a0a', 'hex'));
    else if (request.url === '/events') { response.writeHead(200, { 'Content-Type': 'text/event-stream' }); let count = 0; const timer = setInterval(() => { response.write(`data: ${++count}\n\n`); if (count === 4) { clearInterval(timer); response.end(); } }, 60); }
    else if (request.url === '/wait') request.on('close', () => {}); else end('application/json', '{"id":7,"list":[1,2]}', request.url === '/login' && { 'Set-Cookie': 'seat=12; Path=/' });
  });
  await new Promise(resolve => { server.listen(0, '127.0.0.1', resolve); });
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-service-'))), base = `http://127.0.0.1:${server.address().port}`; t.after(() => { server.closeAllConnections(); server.close(); fs.rmSync(root, { recursive: true, force: true }); });
  const told = [], service = createHttpService({ changed: id => told.push(id), now: () => new Date(2026, 3, 5, 6, 7, 8), ...options }), file = path.join(root, 'calls.http'), kept = path.join(root, '.idea', 'httpRequests');
  const start = (text, more = {}) => { const opened = service.open({ name: 'calls', file, text: text.replaceAll('<base>', base), root, ...more }), stop = new AbortController(); return { ...opened, stop, ended: opened.task(stop.signal) }; };
  return { asked, base, file, kept, root, service, start, told };
}
const list = folder => fs.readdirSync(folder).sort();

test('a run keeps its answers, its cookies and the log in the project', async t => {
  const { asked, kept, root, service, start, told } = await setup(t, { linked: async link => links.push(link) }), links = [];
  const { id, ended } = start('### in\nPOST <base>/login\nContent-Type: application/json\n\n{"who": 1}\n\n> {%\n  client.test("is in", () => client.assert(response.status === 200));\n  client.test("has a name", () => client.assert(response.body.name, "no name"));\n  client.log("done");\n%}\n\n### page\nGET <base>/page\n\n###\n# @no-log\nGET <base>/dot\n');
  assert.equal(service.state(id).live, true); assert.equal(await ended, 1);
  assert.deepEqual(list(kept), ['2026-04-05T060708.200.html', '2026-04-05T060708.200.json', 'http-client.cookies', 'http-requests-log.http']); assert.match(fs.readFileSync(path.join(root, '.idea', '.gitignore'), 'utf8'), /^\/httpRequests\/$/mu);
  const log = fs.readFileSync(path.join(kept, 'http-requests-log.http'), 'utf8'); assert.ok(log.indexOf('/page') < log.indexOf('/login')); assert.match(log, /<> 2026-04-05T060708\.200\.json/u); assert.doesNotMatch(log, /\/dot/u);
  assert.match(fs.readFileSync(path.join(kept, 'http-client.cookies'), 'utf8'), /^127\.0\.0\.1\t\/\tseat\t12\t-1$/mu); assert.equal(asked[1].headers.cookie, 'seat=12');
  const state = service.state(id); assert.equal(state.live, false); assert.deepEqual(state.items.map(item => [item.name, item.method, item.state, item.status, item.tests, item.failed, item.after]), [['in', 'POST', 'done', 200, 2, 1, true], ['page', 'GET', 'done', 200, 0, 0, false], ['#3', 'GET', 'done', 200, 0, 0, false]]);
  const first = service.content(id, 1); assert.equal(first.text, '{\n  "id": 7,\n  "list": [\n    1,\n    2\n  ]\n}'); assert.equal(first.kind, 'json'); assert.equal(first.saved.name, '2026-04-05T060708.200.json'); assert.equal(first.jar, true); assert.deepEqual(first.logs.after.map(item => item.text), ['done']);
  assert.equal(service.content(id, 1, 'text').text, '{"id":7,"list":[1,2]}'); assert.equal(service.content(id, 2).language, 'html'); assert.equal(service.content(id, 2).jar, true); assert.deepEqual(service.content(id, 3).image, { type: 'image/png', data: 'iVBORw0KGgo=' }); assert.equal(service.content(id, 3).saved, undefined);
  const tests = service.tests(id, 1); assert.deepEqual(tests.nodes.map(node => [node.label, node.status]), [['Test Results', 'failed'], ['Tests', 'failed'], ['is in', 'passed'], ['has a name', 'failed']]); assert.match(tests.nodes[3].failure.stack, /no name\n {4}at calls\.http:9$/u);
  assert.deepEqual(links.map(({ line, name }) => [line, name]), [[1, '2026-04-05T060708.200.json'], [13, '2026-04-05T060708.200.html']]); assert.ok(told.includes(id));
});

test('only the newest answers stay, and other files of the folder are left alone', async t => {
  const { kept, start } = await setup(t); fs.mkdirSync(kept, { recursive: true }); fs.writeFileSync(path.join(kept, 'mine.json'), '{}');
  for (let count = 0; count < 52; count++) fs.writeFileSync(path.join(kept, `2025-01-01T0000${String(count).padStart(2, '0')}.200.json`), '{}');
  await start('GET <base>/x\n').ended; const files = list(kept), answers = files.filter(name => /^\d/u.test(name)); assert.equal(answers.length, 50); assert.equal(answers[0], '2025-01-01T000003.200.json'); assert.equal(answers.at(-1), '2026-04-05T060708.200.json'); assert.ok(files.includes('mine.json'));
  await start('GET <base>/x\n\n###\nGET <base>/y\n').ended; assert.deepEqual(list(kept).filter(name => name.startsWith('2026')), ['2026-04-05T060708-1.200.json', '2026-04-05T060708-2.200.json', '2026-04-05T060708.200.json']);
});

test('environments, files for the answer, streams and stopping', async t => {
  const { asked, base, root, service, start, kept } = await setup(t);
  fs.writeFileSync(path.join(root, 'http-client.env.json'), JSON.stringify({ dev: { base, who: 'open' } })); fs.writeFileSync(path.join(root, 'http-client.private.env.json'), JSON.stringify({ dev: { who: 'own' } }));
  const one = start('GET {{base}}/x\nX-Who: {{who}}\n\n>> out/answer.json\n', { environment: 'dev' }); assert.equal(await one.ended, 0); assert.equal(asked[0].headers['x-who'], 'own'); assert.equal(service.state(one.id).environment, 'dev');
  const two = start('GET {{base}}/x\n\n>> out/answer.json\n', { environment: 'dev' }); await two.ended; assert.deepEqual(list(path.join(root, 'out')), ['answer-1.json', 'answer.json']); assert.deepEqual(service.content(two.id, 1).files, [path.join(root, 'out', 'answer-1.json')]);
  // A file of the application itself leaves nothing beside it.
  const far = start('GET {{base}}/x\n\n>> far.json\n', { environment: 'dev', saveFolder: kept }); await far.ended; assert.deepEqual(service.content(far.id, 1).files, [path.join(kept, 'far.json')]); fs.rmSync(path.join(kept, 'far.json'));
  const gone = start('GET {{base}}/x\n', { environment: 'stage' }); assert.equal(await gone.ended, 1); assert.match(service.state(gone.id).error, /environment stage/u);
  const stream = start('GET <base>/events\n'); for (let turns = 0; turns < 100 && !service.state(stream.id).items[0]?.stream; turns++) await new Promise(resolve => { setTimeout(resolve, 20); });
  await new Promise(resolve => { setTimeout(resolve, 90); }); assert.match(service.content(stream.id, 1).text, /^data: 1\n/u); assert.equal(await stream.ended, 0); assert.match(service.content(stream.id, 1).text, /data: 4/u);
  const wait = start('GET <base>/wait\n\n###\nGET <base>/x\n'); for (let turns = 0; turns < 100 && service.state(wait.id).items[0]?.state !== 'running'; turns++) await new Promise(resolve => { setTimeout(resolve, 20); });
  assert.deepEqual(service.state(wait.id).items.map(item => item.state), ['running', 'waiting']); wait.stop.abort(); assert.equal(await wait.ended, 1); assert.deepEqual(service.state(wait.id).items.map(item => item.state), ['stopped']);
  const lists = start('@all = x\n### each\nGET <base>/{{names}}\n', { environment: 'loop' }); await lists.ended;
  fs.writeFileSync(path.join(root, 'http-client.env.json'), JSON.stringify({ loop: { names: ['a', 'b'] } })); const loop = start('### each\nGET <base>/{{names}}\n', { environment: 'loop' }); await loop.ended; assert.deepEqual(service.state(loop.id).items.map(item => item.name), ['each', 'each (2)']);
});
