'use strict';

const assert = require('node:assert/strict');
const { createHmac } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createScripts } = require('../src/http/scripts');

const setup = t => {
  const folder = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-scripts-'))), scripts = createScripts({ folders: [folder] }), file = path.join(folder, 'calls.http');
  t.after(() => { scripts.dispose(); fs.rmSync(folder, { recursive: true, force: true }); });
  const response = { status: 200, headers: [['Content-Type', 'application/json; charset=utf-8'], ['Set-Cookie', 'a=1; Path=/; HttpOnly'], ['Set-Cookie', 'b=2']], body: '{"list":[1,2],"deep":{"x":"y"}}' };
  const run = async (text, task = {}, options = {}) => {
    const logs = [], tests = [], done = await scripts.run({ kind: 'after', script: { text, file, line: 4 }, request: { method: 'GET', url: 'http://box/', headers: [['Accept', '*/*']], body: '' }, ...(task.kind !== 'before' && { response }), ...task },
      { onLog: (log, level) => logs.push(level === 'log' ? log : `${level}:${log}`), onTest: item => tests.push(item), ...options });
    return { ...done, logs, tests };
  };
  return { folder, file, scripts, run };
};

test('a handler reads the answer, keeps variables and runs its tests at the end', async t => {
  const { run } = setup(t), done = await run(`
client.test("right", () => { client.assert(response.status === 200); });
client.test("wrong", function () {
  client.assert(response.body.list.length === 3, "three expected");
});
client.global.set("seen", response.body.deep); client.global.headers.set("X-All", 1);
client.log(response.contentType.mimeType, response.contentType.charset, response.headers.valueOf("content-type"), response.headers.valuesOf("Set-Cookie").length, response.headers.valueOf("none"));
client.log(response.cookies()[0].httpOnly, response.cookiesByName("b")[0].value, Array.isArray(response.body.list), response.body.list instanceof Array);
client.log(request.url(), request.headers.findByName("accept").value(), request.iteration(), jsonPath(response.body, "$.deep.x"));
console.error("bad"); console.log({ a: [1] });`);
  assert.deepEqual(done.logs, ['application/json utf-8 application/json; charset=utf-8 2 null', 'true 2 true true', 'http://box/ */* 0 y', 'error:bad', '{ a: [ 1 ] }']);
  assert.deepEqual(done.tests.map(({ name, ok, line, message, at }) => ({ name, ok, line, message, at })), [{ name: 'right', ok: true, line: 5, message: undefined, at: undefined }, { name: 'wrong', ok: false, line: 6, message: 'three expected', at: 7 }]);
  assert.deepEqual([done.scopes.global, done.headers, done.error], [{ seen: { x: 'y' } }, { 'X-All': '1' }, undefined]);
});

test('a script before a request sees its texts with and without values', async t => {
  const { run } = setup(t), done = await run(`request.variables.set("id", [1, 2]); request.variables.set("who", "Ann");
client.log(request.body.getRaw(), request.body.tryGetSubstituted(), request.url.tryGetSubstituted(), request.headers.all()[0].tryGetSubstitutedValue());
client.log(client.variables.file.get("base"), request.environment.get("host"), request.environment.get("none"), client.variables.environment.get("host"), client.global.isEmpty());
client.log($random.integer(5, 6), $random.uuid.length, typeof $timestamp, $random.name.firstName.length > 0, $env.RB_OWN);
request.variables.set("sign", crypto.hmac.sha256().withTextSecret("k").updateWithText(request.body.tryGetSubstituted()).digest().toHex());`,
  { kind: 'before', scopes: { environment: { host: 'box' }, file: { base: 'http://{{host}}' } }, request: { method: 'POST', url: '{{base}}/a', headers: [['X-Who', '{{who}}!']], body: 'Hi {{who}} {{none}} {{$uuid}}' } });
  assert.match(done.logs[0], /^Hi \{\{who\}\} \{\{none\}\} \{\{\$uuid\}\} Hi Ann \{\{none\}\} [\da-f-]{36} http:\/\/box\/a Ann!$/u);
  assert.equal(done.logs[1], 'http://box box null box true'); assert.match(done.logs[2], /^5 36 number true undefined$/u);
  assert.equal(done.scopes.request.sign, createHmac('sha256', 'k').update(`Hi Ann {{none}} ${done.kept['body0:2']}`).digest('hex'), 'the request is sent with the value that was signed');
});

test('errors name their line, and exit ends a script quietly', async t => {
  const { run } = setup(t);
  assert.deepEqual((await run('\nconst a = 1;\na.b.c();')).error, { message: "TypeError: Cannot read properties of undefined (reading 'c')", line: 6, column: 4 });
  assert.equal((await run('\n let = ;')).error.line, 5);
  const left = await run('client.log("one"); client.exit(); client.log("two");'); assert.deepEqual([left.logs, left.error], [['one'], undefined]);
  assert.deepEqual((await run('x = 5; client.log(x); return;')).logs, ['5']);
  const waited = await run('const t = setTimeout(() => console.log("never"), 20); setTimeout(() => console.log("once"), 10); clearTimeout(t); await sleep(60); console.log("after"); setTimeout(() => console.log("late"), 500);');
  assert.deepEqual(waited.logs, ['once', 'after']);
});

test('scripts import from files of the project, and a common block serves them all', async t => {
  const { folder, file, run } = setup(t); fs.mkdirSync(path.join(folder, 'lib'));
  fs.writeFileSync(path.join(folder, 'lib', 'say.js'), 'import { mark } from "./mark";\nexport const say = text => client.log(mark + text);\nexport default 7;\n'); fs.writeFileSync(path.join(folder, 'lib', 'mark.js'), 'export const mark = "> ";');
  const common = [{ text: '\nimport seven, { say } from "lib/say";\n', file, line: 0 }], done = await run('say("hi " + seven); client.test("t", () => { throw Error("no"); });', { common });
  assert.deepEqual([done.error, done.logs, done.tests[0].line], [undefined, ['> hi 7'], 4]);
  const other = await run('say("x");\nnope();', { common, script: { text: 'say("x");\nnope();', file: path.join(folder, 'own.js'), line: 0 } }); assert.deepEqual([other.logs, other.error.line], [['> x'], 1]);
  assert.match((await run('import "./gone.js";')).error.message, /gone\.js was not found/u);
});

test('a script cannot write, start programs or see the process', async t => {
  const { run, folder } = setup(t), done = await run('client.log(typeof process, typeof require, typeof fetch); try { new Function("return 1"); } catch (error) { client.log(error.name); }');
  assert.deepEqual(done.logs, ['undefined undefined undefined', 'EvalError']);
  const out = await run(`const outer = client.log.constructor("return process")(), attempt = body => { try { body(); client.log("done"); } catch (error) { client.log(error.code); } };
attempt(() => outer.getBuiltinModule("fs").writeFileSync(${JSON.stringify(path.join(folder, 'x'))}, "x")); attempt(() => outer.getBuiltinModule("fs").readFileSync(${JSON.stringify(process.execPath)})); attempt(() => outer.getBuiltinModule("child_process").spawnSync("cmd"));`);
  assert.deepEqual(out.logs, ['ERR_ACCESS_DENIED', 'ERR_ACCESS_DENIED', 'ERR_ACCESS_DENIED']);
});

test('a stop ends a script that never ends', async t => {
  const { run } = setup(t), controller = new AbortController(), waiting = run('for (;;);', {}, { signal: controller.signal }); setTimeout(() => controller.abort(), 300);
  await assert.rejects(waiting, /was stopped/u); assert.deepEqual((await run('client.log("again")')).logs, ['again']);
});

test('signatures and tokens', async t => {
  const { run } = setup(t), done = await run(`
const pair = crypto.subtle.generateKey({ name: "RSA-PSS", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]), data = new TextEncoder().encode("hi");
const sign = crypto.subtle.sign({ name: "RSA-PSS", saltLength: 32 }, pair.privateKey, data); client.log(crypto.subtle.verify({ name: "RSA-PSS", saltLength: 32 }, pair.publicKey, sign, data));
const ec = crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]), copy = crypto.subtle.importKey("pkcs8", crypto.subtle.exportKey("pkcs8", ec.privateKey), { name: "ECDSA", namedCurve: "P-256" }, true, ["sign"]);
client.log(crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, ec.publicKey, crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, copy, data), data));
const token = jwt.sign({ a: 1 }, "secret", { algorithm: "HS256", issuer: "me", expiresIn: "1h" }); client.log(jwt.verify(token, "secret", { issuer: "me" }).a, jwt.decode(token).iss); try { jwt.verify(token, "other"); } catch (error) { client.log(error.message); }
client.log(jwt.verify(jwt.sign({ b: 2 }, pair.privateKey, { algorithm: "PS256" }), pair.publicKey).b, jwt.verify(jwt.sign({ b: 3 }, ec.privateKey, { algorithm: "ES256" }), ec.publicKey).b);
client.log(crypto.sha256().updateWithText("a").digest().toHex().slice(0, 8), crypto.md5().updateWithText("a").digest().toBase64(), crypto.hmac.sha3("512").withTextSecret("k").updateWithText("a").digest().toHex().length);`);
  assert.deepEqual([done.error, done.logs], [undefined, ['true', 'true', '1 me', 'The signature of the token is wrong', '2 3', 'ca978112 DMF1ucDxtqgxw5niaXcmYQ== 128']]);
});
