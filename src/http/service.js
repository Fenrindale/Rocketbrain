'use strict';

const { randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { createAuthorization } = require('./authorize');
const { createEnvironments } = require('./environments');
const { headerOf } = require('./request-body');
const { COOKIES, FOLDER, LOG, MOST_REQUESTS, addToLog, createCookies, isResponse, logEntry, responseName } = require('./records');
const { layOut } = require('./response-text');
const { createMemory, createRequestRunner } = require('./runner');
const { createScripts } = require('./scripts');

// The runs of request files in this window: what each request got, for the tool window, and the files of .idea/httpRequests.

const MOST_RUNS = 40, SHOWN = 4 * 1024 * 1024, IMAGE = 16 * 1024 * 1024;
const IGNORE = '# Requests of the HTTP client with their answers\n/httpRequests/\n';
const quiet = async (work, usual) => { try { return await work(); } catch (error) { if (error.code === 'ENOENT') return usual; throw error; } };

// The certificates that SSLConfiguration of a private environment names, for a connection.
async function secureOptions(value, folder, { read, passphrase }) {
  if (!value) return undefined;
  const open = async item => { const name = typeof item === 'string' ? item : item?.path; if (!name) return undefined; const bytes = await read(path.resolve(folder, name)); if (!bytes) throw Error(`The certificate ${name} was not found`); return { name, bytes, format: (item.format ?? path.extname(name).slice(1)).toUpperCase() }; };
  const certificate = await open(value.clientCertificate), key = await open(value.clientCertificateKey), options = {};
  if (certificate) { if (['P12', 'PFX', 'PKCS12'].includes(certificate.format)) options.pfx = certificate.bytes; else { options.cert = certificate.bytes; options.key = key?.bytes ?? certificate.bytes; } }
  if (value.hasCertificatePassphrase) { options.passphrase = await passphrase?.(); if (options.passphrase === undefined) throw Error('The certificate needs its passphrase'); }
  if (value.verifyHostCertificate === false) options.rejectUnauthorized = false;
  return options;
}

// `read(file)` gives the bytes of a file, `changed(id)` is told what moves, `services()` gives the gRPC services.
function createHttpService({ read = file => quiet(() => fs.readFile(file)), changed = () => {}, now = () => new Date(), scripts = createScripts, env, proxy, services, passphrase, agent, linked, logged = () => undefined } = {}) {
  const runs = new Map(), jars = new Map(), memory = createMemory(), authorization = createAuthorization(), writing = new Map();
  const readText = async file => { const bytes = await read(file); return bytes === undefined ? undefined : Buffer.from(bytes).toString('utf8'); };
  const environments = createEnvironments(readText), folderOf = root => path.join(root, ...FOLDER.split('/'));
  // Changes of the files of a project follow each other.
  const inTurn = (root, work) => { const next = (writing.get(root) ?? Promise.resolve()).then(work); writing.set(root, next.catch(() => {})); return next; };

  async function prepare(root) {
    const folder = folderOf(root), ignore = path.join(root, '.idea', '.gitignore'); await fs.mkdir(folder, { recursive: true });
    try { await fs.writeFile(ignore, IGNORE, { flag: 'wx' }); } catch (error) { if (error.code !== 'EEXIST') throw error; }
    return folder;
  }
  // Two runs at the same time share their cookies; the file is read again when none runs.
  async function cookiesOf(root) {
    const key = root ?? ''; let jar = jars.get(key); if (!jar) { jar = { users: 0, ready: root ? quiet(() => fs.readFile(path.join(folderOf(root), COOKIES), 'utf8'), '').then(text => createCookies(text)) : Promise.resolve(createCookies()) }; jars.set(key, jar); }
    jar.users++; const cookies = await jar.ready;
    return { cookies, done: async () => { if (cookies.changed && root) await inTurn(root, async () => fs.writeFile(path.join(await prepare(root), COOKIES), cookies.text())); if (!--jar.users && root) jars.delete(key); } };
  }
  // A path that is taken gets a number, as >> asks for.
  async function write(name, bytes, force) {
    await fs.mkdir(path.dirname(name), { recursive: true }); if (force) { await fs.writeFile(name, bytes); return name; }
    const end = path.extname(name), start = name.slice(0, name.length - end.length);
    for (let count = 0; ; count++) { const to = count ? `${start}-${count}${end}` : name; try { await fs.writeFile(to, bytes, { flag: 'wx' }); return to; } catch (error) { if (error.code !== 'EEXIST') throw error; } }
  }
  async function keepResponse(root, result) {
    const folder = await prepare(root), { response } = result; let name, file;
    for (let again = 0; !file; again++) { name = responseName(now(), response.status, response.extension, again); try { await fs.writeFile(path.join(folder, name), response.bytes, { flag: 'wx' }); file = path.join(folder, name); } catch (error) { if (error.code !== 'EEXIST') throw error; } }
    const old = (await fs.readdir(folder)).filter(isResponse).map(item => ({ item, key: item.slice(0, 17) })).sort((a, b) => a.key < b.key ? 1 : a.key > b.key ? -1 : b.item.localeCompare(a.item, 'en', { numeric: true })).slice(MOST_REQUESTS);
    for (const { item } of old) if (item !== name) await fs.rm(path.join(folder, item), { force: true });
    return { name, file };
  }
  const keepRequest = async (root, sent, name) => { const file = path.join(await prepare(root), LOG); await fs.writeFile(file, addToLog(await quiet(() => fs.readFile(file, 'utf8'), ''), logEntry({ ...sent, body: sent.text }, name), logged())); };

  const brief = ({ number, label, method, url, file, line, state, head, time, length, stream, socket, tests, error, before, after }) => ({ number, name: label, method, url, file, line, state, status: head?.status, statusText: head?.statusText, time, length, stream: !!stream, socket: !!socket,
    tests: tests.length, failed: tests.filter(test => !test.ok).length, error: !!error, before, after });
  const runOf = id => { const run = runs.get(id); if (!run) throw Error('This run of requests is no longer kept'); return run; };
  const itemOf = (id, number) => { const item = runOf(id).items.find(one => one.number === number); if (!item) throw Error('This request is no longer kept'); return item; };

  // One run. `task` does it and answers with an exit code: 1 when a request got no answer or a test failed.
  function open({ name, file, text, root, folders = [], pick, environment, scratch = false, saveFolder }) {
    const id = randomUUID(), run = { id, name, file, root, scratch, environment: environment || '', live: true, items: [], waiting: [], startedAt: Date.now() }; runs.set(id, run);
    for (const [key, old] of runs) if (runs.size > MOST_RUNS && !old.live) runs.delete(key);
    let due; const tell = () => { due ??= setTimeout(() => { due = undefined; changed(id); }, 60); };
    const listener = (kind, { number, iteration, name: own, method, url, file: from, line, before, after, places, log }, value) => {
      let item = run.items.find(one => one.number === number);
      if (kind === 'start') { if (!iteration) run.waiting.shift(); item = { number, label: iteration ? `${own} (${iteration + 1})` : own, method, url, file: from, line, before, after, places, log, state: 'running', tests: [], logs: { before: [], after: [] }, parts: [], size: 0, messages: [], startedAt: Date.now() }; run.items.push(item); }
      else if (!item) return;
      else if (kind === 'none') run.items.splice(run.items.indexOf(item), 1);
      else if (kind === 'log') item.logs[value.kind].push({ text: value.text, level: value.level });
      else if (kind === 'test') item.tests.push(value);
      else if (kind === 'sent') item.sent = value;
      else if (kind === 'head') { item.head = value; item.headTime = Date.now() - item.startedAt; const type = headerOf(value.headers, 'content-type') ?? ''; item.stream = /^(?:text\/event-stream|application\/(?:x-)?ndjson|application\/stream\+json)\b/iu.test(type); }
      else if (kind === 'data') { if (item.stream && item.size < SHOWN) item.parts.push(value); item.size += value.length; if (!item.stream) return; }
      else if (kind === 'open') item.socket = value;
      else if (kind === 'message') { item.messages.push(value); if (item.messages.length > 2000) item.messages.shift(); }
      else if (kind === 'answer') { item.result = value; item.time = value.response.time; item.length = value.response.length; item.head = value.response; }
      else if (kind === 'end') { item.result = value; item.error = value.error; item.state = value.stopped || value.response?.closed?.stopped ? 'stopped' : value.error ? 'error' : 'done'; item.socket = item.messages.length || item.socket ? { ended: true } : undefined; item.parts = []; }
      tell();
    };
    const task = async signal => {
      const folder = path.dirname(file), places = [...new Set([folder, root, root && folderOf(root), ...folders].filter(Boolean))], scripting = scripts({ folders: places.filter(place => !places.some(other => other !== place && !path.relative(other, place).startsWith('..') && !path.isAbsolute(path.relative(other, place)))), env }); let jar;
      try {
        const { values, secure, files } = environment ? await environments.values(environment, file, root, folders) : { values: {}, files: {} }; jar = await cookiesOf(root);
        const runner = createRequestRunner({ read, write, scripts: scripting, cookies: jar.cookies, memory, authorization, services, proxy, env, agent, places: { projectRoot: root ?? folder, historyFolder: root ? folderOf(root) : folder, ...saveFolder && { saveFolder } } });
        const results = await runner.run({ file, text, pick, signal, environment: { values, secure: await secureOptions(secure, path.dirname(files.private ?? file), { read, passphrase }) }, onPlan: plan => { run.waiting = plan; tell(); } }, (kind, item, value) => {
          listener(kind, item, value);
          // The files are written as each request ends, so the next one can read them.
          if (kind === 'end' && value.response && !value.response.messages && root && item.log) value.kept = inTurn(root, async () => { const kept = await keepResponse(root, value), one = run.items.find(entry => entry.number === item.number); if (one) one.saved = kept; await keepRequest(root, value.sent, kept.name); tell(); await linked?.({ file: item.file, line: item.line, name: kept.name }); })
            .catch(error => { const one = run.items.find(entry => entry.number === item.number); if (one) one.problem = `The answer was not kept: ${error.message}`; tell(); });
        });
        await Promise.all(results.map(result => result.kept));
        return results.some(result => result.error || result.script || result.tests.some(test => !test.ok)) ? 1 : 0;
      } catch (error) { run.error = error.message; return 1; } finally { scripting.dispose(); run.live = false; run.waiting = []; run.endedAt = Date.now(); await jar?.done().catch(error => { run.error ??= `The cookies were not kept: ${error.message}`; }); tell(); }
    };
    return { id, task, run };
  }

  function state(id) {
    const run = runs.get(id); if (!run) return undefined; const first = run.items[0]?.number ?? 0;
    return { id, name: run.name, file: run.file, environment: run.environment, live: run.live, error: run.error, items: [...run.items.map(brief), ...run.waiting.map((item, index) => ({ number: -1 - index - first, name: item.name, method: item.method, url: item.url, file: item.file, line: item.line, state: 'waiting', tests: 0, failed: 0 }))] };
  }
  // What the window shows of one request; `format` lays the body out as another kind of text.
  function content(id, number, format) {
    const item = itemOf(id, number), { result, sent, head } = item, response = result?.response, kind = response?.kind, shown = format && kind !== 'binary' && kind !== 'image' ? format : kind, whole = response ? response.text === undefined ? undefined : layOut(shown, response.text) : item.stream ? Buffer.concat(item.parts).toString('utf8') : undefined;
    const image = kind === 'image' && response.bytes.length <= IMAGE ? { type: (headerOf(response.headers, 'content-type') ?? 'image/png').split(';')[0], data: Buffer.from(response.bytes).toString('base64') } : undefined;
    return { ...brief(item), error: item.error, problem: item.problem ?? result?.problem, sent: sent && { method: sent.method, href: sent.href, version: sent.version, headers: sent.headers, text: sent.text }, head: head && { version: head.version, status: head.status, statusText: head.statusText, headers: head.headers }, headTime: item.headTime,
      redirects: response?.redirects ?? [], kind: shown ?? (item.stream ? 'text' : undefined), own: kind, language: shown === kind ? response?.language : undefined, text: whole?.slice(0, SHOWN), cut: whole !== undefined && whole.length > SHOWN, image, saved: item.saved, files: result?.saved ?? [], messages: item.messages.map(({ from, at, text, bytes }) => ({ from, at, text: text ?? `${bytes.length} bytes` })),
      closed: response?.closed, talking: !!item.socket?.send, logs: item.logs, tests: item.tests, places: item.places, jar: !!response && (response.headers.some(([name]) => name.toLowerCase() === 'set-cookie') || headerOf(response.sent ?? [], 'cookie') !== undefined) };
  }
  // The tests of a request in the shape the test runner draws.
  function tests(id, number) {
    const run = runOf(id), item = itemOf(id, number), live = item.state === 'running', at = { className: null, output: '', failure: null, durationMs: null };
    const status = list => live ? 'running' : list.some(test => !test.ok) ? 'failed' : 'passed', sum = item.tests.reduce((all, test) => all + (test.time ?? 0), 0);
    return { id: `${id}:${number}`, title: 'Test Results', state: live ? 'running' : 'completed', startedAt: item.startedAt, endedAt: live ? null : item.startedAt + sum, runningNodeId: null, output: '', nodes: [
      { ...at, id: 'all', parentId: null, kind: 'project', label: 'Test Results', status: status(item.tests), order: 0 }, { ...at, id: 'tests', parentId: 'all', kind: 'suite', label: 'Tests', status: status(item.tests), order: 1 },
      ...item.tests.map((test, index) => ({ ...at, id: `test:${index}`, parentId: 'tests', kind: 'test', label: test.name, status: test.ok ? 'passed' : 'failed', durationMs: test.time ?? 0, order: index + 2, failure: test.ok ? null : { message: test.message ?? 'The test failed', stack: `${test.message ?? 'The test failed'}${test.line ? `\n    at ${path.basename(item.places?.after?.file ?? run.file)}:${test.line + 1}` : ''}` } }))] };
  }

  return {
    environments, authorization, memory, open, state, content, tests, item: itemOf, run: id => runs.get(id), folderOf, prepare,
    send(id, number, text) { const { socket } = itemOf(id, number); if (!socket?.send) throw Error('The connection is closed'); socket.send(text); },
    close(id, number) { itemOf(id, number).socket?.close?.(); },
    // The file with the last requests; made when there is none.
    async history(root) { const file = path.join(await prepare(root), LOG); try { await fs.writeFile(file, '', { flag: 'wx' }); } catch (error) { if (error.code !== 'EEXIST') throw error; } return file; },
  };
}

module.exports = { createHttpService, secureOptions };
