'use strict';

const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline');
const util = require('node:util');
const vm = require('node:vm');
const { jsonPath } = require('./json-path');
const { jwt, scriptCrypto } = require('./script-crypto');
const { createResolver, dynamicNames, dynamicValue } = require('./variables');

// Runs the scripts of request files in a process of its own that may read the project and nothing else. A line of JSON brings a
// script with what it may see; lines go back while it runs: what it prints, its tests, and at the end what it changed.

const send = message => process.stdout.write(`${JSON.stringify(message)}\n`);
const exit = Symbol('exit');
const streams = /^(?:text\/event-stream|application\/(?:x-)?ndjson|application\/x-json-stream)$/iu;

function contentType(value) {
  const [kind, ...rest] = String(value ?? '').split(';'), found = rest.map(item => /^\s*charset\s*=\s*"?([^"]*)"?\s*$/iu.exec(item)).find(Boolean);
  return { mimeType: kind.trim(), charset: found?.[1] ?? '' };
}
function cookieOf(line) {
  const [pair, ...rest] = line.split(';'), at = pair.indexOf('='), fields = Object.fromEntries(rest.map(item => { const gap = item.indexOf('='); return gap < 0 ? [item.trim().toLowerCase(), true] : [item.slice(0, gap).trim().toLowerCase(), item.slice(gap + 1).trim()]; }));
  return { name: pair.slice(0, at).trim(), value: pair.slice(at + 1).trim(), domain: fields.domain ?? null, path: fields.path ?? null, expires: fields.expires ?? null, maxAge: fields['max-age'] === undefined ? null : Number(fields['max-age']),
    secure: !!fields.secure, httpOnly: !!fields.httponly, sameSite: fields.samesite ?? null };
}
const failed = error => Object.prototype.toString.call(error) === '[object Error]';
const show = value => typeof value === 'string' ? value : failed(value) ? String(value) : util.inspect(value, { depth: 6, compact: 3, breakLength: 100 });

async function run(task) {
  const { id, kind, script, common = [], request, response, iteration = 0, places } = task, before = kind === 'before';
  const scopes = { environment: {}, global: {}, file: {}, request: {}, ...task.scopes }, headers = { ...task.headers };
  const resolver = createResolver({ scopes, places, iteration, kept: task.kept ?? {} }), tests = [], timers = new Map(); let timerCount = 0, failure;
  const context = vm.createContext({}, { name: 'script', codeGeneration: { strings: false, wasm: false } }), inner = vm.runInContext('JSON.parse', context);
  // What a script gets is made of its own kinds of lists and objects.
  const give = value => value === undefined ? null : value === null || typeof value !== 'object' ? value : inner(JSON.stringify(value));
  const plain = value => { if (value === undefined || typeof value === 'function') throw TypeError('A variable holds text, numbers, lists and objects'); return JSON.parse(JSON.stringify(value)); };
  const print = level => (...values) => { send({ id, log: values.map(show).join(' '), level }); };

  // Where a script line stands in its file.
  const name = script.file;
  const place = error => {
    for (const line of String(error?.stack ?? '').split('\n')) { const at = line.lastIndexOf(name), found = at < 0 ? null : /^:(\d+)(?::(\d+))?/u.exec(line.slice(at + name.length)); if (found) return { line: Number(found[1]) - 1, column: Number(found[2] ?? 1) - 1 }; }
    return undefined;
  };
  const told = error => ({ message: failed(error) ? `${error.name && error.name !== 'Error' ? `${error.name}: ` : ''}${error.message}` : show(error), ...place(error) });

  const store = (scope, writable = true) => ({
    get: key => { const raw = scopes[scope][key]; return give(typeof raw === 'string' && raw.includes('{{') ? resolver.open(raw, key) : raw); },
    isEmpty: () => Object.keys(scopes[scope]).length === 0, all: () => give(scopes[scope]),
    ...(writable && {
      set: (key, value) => { scopes[scope][String(key)] = plain(value); resolver.change(scopes); }, clear: key => { delete scopes[scope][key]; resolver.change(scopes); },
      clearAll: () => { scopes[scope] = {}; resolver.change(scopes); },
    }),
  });
  const global = { ...store('global'), headers: {
    set: (key, value) => { if (value === null || value === undefined) delete headers[key]; else headers[String(key)] = String(value); }, clear: key => { delete headers[key]; },
    clearAll: () => { for (const key of Object.keys(headers)) delete headers[key]; }, all: () => give(headers),
  } };
  const client = {
    global, variables: { environment: store('environment', false), global, file: store('file'), request: store('request') }, log: print('log'),
    assert: (condition, message) => { if (!condition) throw Error(message === undefined ? 'The condition is not met' : String(message)); },
    test: (title, body) => { tests.push({ name: String(title), body, ...place(Error('here')) }); }, exit: () => { throw exit; },
  };
  const raw = (text, at) => ({ getRaw: () => text ?? '', tryGetSubstituted: () => resolver.look(text ?? '', at) });
  const header = ([key, value], index) => before ? { name: key, getRawValue: () => value, tryGetSubstitutedValue: () => resolver.look(value, `header${index}`) } : { name: key, value: () => value };
  const asked = {
    method: request.method, variables: before ? store('request') : { get: store('request').get }, environment: { get: store('environment', false).get }, iteration: () => iteration, templateValue: index => give(request.values?.[index]),
    headers: { all: () => request.headers.map(header), findByName: key => { const at = request.headers.findIndex(item => item[0].toLowerCase() === String(key).toLowerCase()); return at < 0 ? null : header(request.headers[at], at); } },
    ...(before ? { body: raw(request.body, 'body0'), url: raw(request.url, 'url') } : { body: () => request.body ?? '', url: () => request.url }),
  };
  const answer = () => {
    const values = key => response.headers.filter(item => item[0].toLowerCase() === String(key).toLowerCase()).map(item => item[1]), type = contentType(values('content-type')[0]), cookies = () => values('set-cookie').map(cookieOf), text = response.body ?? '';
    let body = text;
    if (/[/+]json$/iu.test(type.mimeType)) { try { body = inner(text); } catch { /* It stays a text. */ } }
    else if (streams.test(type.mimeType)) {
      const each = pieces => (subscriber, onFinish) => {
        let on = true; for (const piece of pieces) { if (!on) break; let value = piece; try { value = inner(piece); } catch { /* A text. */ } subscriber(value, () => { on = false; }); }
        onFinish?.();
      };
      const event = item => item.split(/\r?\n/u).filter(line => line.startsWith('data:')).map(line => line.slice(5).trimStart()).join('\n');
      body = { onEachLine: each(text.split(/\r?\n/u).filter(line => line.trim())), onEachMessage: each(text.split(/\r?\n\r?\n/u).map(event).filter(Boolean)), toString: () => text };
    }
    return { body, status: response.status, contentType: type, headers: { valueOf: key => values(key)[0] ?? null, valuesOf: key => give(values(key)) }, cookies: () => give(cookies()), cookiesByName: key => give(cookies().filter(item => item.name === key)) };
  };

  const stop = number => { const timer = timers.get(number); clearTimeout(timer); timers.delete(number); };
  const later = start => (body, time, ...values) => { const number = ++timerCount; timers.set(number, start(() => { if (start === setTimeout) timers.delete(number); try { body(...values); } catch (error) { if (error !== exit) failure ??= told(error); } }, time)); return number; };
  const random = {};
  for (const full of dynamicNames.filter(item => item.startsWith('$random.'))) {
    const parts = full.slice(8).split('.'), last = parts.pop(), home = parts.reduce((now, part) => now[part] ??= {}, random);
    const make = (...values) => { const found = dynamicValue(`${full}(${values.map(value => JSON.stringify(value)).join(',')})`); if (found.error) throw Error(found.error); return found.value; };
    if (!parts.length && ['integer', 'float', 'alphabetic', 'alphanumeric', 'hexadecimal'].includes(last)) home[last] = make; else Object.defineProperty(home, last, { get: make, enumerable: true });
  }
  Object.assign(context, {
    client, request: asked, ...(response && { response: answer() }), console: { log: print('log'), info: print('log'), debug: print('log'), warn: print('warn'), error: print('error') },
    crypto: scriptCrypto, jwt, jsonPath: (value, query) => give(jsonPath(value, query)), sleep: time => new Promise(resolve => { setTimeout(resolve, time); }),
    setTimeout: later(setTimeout), clearTimeout: stop, setInterval: later(setInterval), clearInterval: stop, atob, btoa, URL, URLSearchParams, TextEncoder, TextDecoder, structuredClone,
    $random: random, $env: new Proxy({}, { get: (_, key) => typeof key === 'string' ? dynamicValue(`$env.${key}`)?.value : undefined }), $projectRoot: places?.projectRoot, $historyFolder: places?.historyFolder,
  });
  for (const key of ['uuid', 'timestamp', 'isoTimestamp', 'randomInt']) Object.defineProperty(context, `$${key}`, { get: () => dynamicValue(`$${key}`).value, enumerable: true });

  // Blank lines before a script keep its lines where they stand in the file; common scripts of another file count as lines above it.
  const shared = common.filter(item => item.text.trim()), same = shared.every(item => item.file === name), count = text => text.split('\n').length - 1;
  let code = same ? '' : `${shared.map(item => item.text).join('\n')}\n`; const lineOffset = -count(code);
  for (const item of same ? [...shared, script] : [script]) code += '\n'.repeat(Math.max(0, item.line - count(code) - lineOffset)) + item.text + (item === script ? '' : '\n');
  const modules = new Map(), link = async (specifier, from) => {
    const base = path.resolve(path.dirname(from.identifier), specifier), file = [base, `${base}.js`, `${base}.mjs`].find(item => { try { return fs.statSync(item).isFile(); } catch { return false; } });
    if (!file) throw Error(`The script ${specifier} was not found`);
    if (!modules.has(file)) modules.set(file, new vm.SourceTextModule(fs.readFileSync(file, 'utf8'), { identifier: file, context }));
    return modules.get(file);
  };
  try {
    if (/^[ \t]*(?:import|export)\b/mu.test(code)) { const main = new vm.SourceTextModule(code, { identifier: name, context, lineOffset }); await main.link(link); await main.evaluate(); }
    else await new vm.Script(`(async () => {${code}\n})()`, { filename: name, lineOffset }).runInContext(context);
  } catch (error) { if (error !== exit) failure ??= told(error); }
  // The tests run when the script is through.
  if (!before) for (const { name: title, body, line } of tests) {
    const start = performance.now(); let error; try { await body(); } catch (problem) { if (problem !== exit) error = told(problem); }
    send({ id, test: { name: title, ok: !error, line, time: performance.now() - start, ...(error && { message: error.message, at: error.line }) } });
  }
  for (const timer of timers.values()) clearTimeout(timer);
  send({ id, done: { ...(failure && { error: failure }), scopes: { global: scopes.global, file: scopes.file, request: scopes.request }, headers, kept: resolver.kept } });
}

let tail = Promise.resolve();
readline.createInterface({ input: process.stdin }).on('line', line => { const task = JSON.parse(line); tail = tail.then(() => run(task)).catch(error => send({ id: task.id, done: { error: { message: error.message } } })); }).on('close', () => process.exit(0));
