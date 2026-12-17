'use strict';

const path = require('node:path');
const { exchange } = require('./exchange');
const { parseRequestFile } = require('./request-file');
const { namesIn } = require('./authorize');
const { buildBody, headerOf, readAddress } = require('./request-body');
const { converse, readMessages } = require('./socket');
const { kindOf, readText } = require('./response-text');
const { createResolver, merge, templatesOf } = require('./variables');

// Runs requests of a file: the script before a request, the request with its values, then its response handler. What happens is
// told to a listener as it happens; a run answers with what came of every request.

const LISTS = 1000;
const standard = agent => [['User-Agent', agent], ['Accept', '*/*'], ['Accept-Encoding', 'br, deflate, gzip, x-gzip']];
const stopped = signal => { if (signal?.aborted) throw Error('The request was stopped'); };
const full = (folder, name) => path.resolve(folder, name.replace(/^file:\/\/\/?/iu, ''));

// Where a script stands: its file and the line before its first one.
const placeOf = (script, file, folder) => !script ? undefined : script.path === undefined ? { file, line: script.line } : { file: full(folder, script.path), line: 0 };

// What the window keeps between two runs: global variables and headers, and what scripts set for a file.
function createMemory() {
  const files = new Map();
  return {
    global: {}, headers: {},
    // A variable of the file that a script changed counts until its line in the file changes.
    file(name, variables, values = {}) {
      const set = files.get(name) ?? new Map(), all = {}; files.set(name, set);
      for (const item of variables) all[item.name] = item.value;
      for (const [key, kept] of set) if (kept.from === all[key]) all[key] = kept.value; else set.delete(key);
      return { ...all, ...values };
    },
    keep(name, variables, before, after) {
      const set = files.get(name) ?? new Map(), own = Object.fromEntries(variables.map(item => [item.name, item.value])); files.set(name, set);
      for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) if (JSON.stringify(before[key]) !== JSON.stringify(after[key])) { if (Object.hasOwn(after, key)) set.set(key, { from: own[key], value: after[key] }); else set.delete(key); }
    },
    clear() { this.global = {}; this.headers = {}; files.clear(); },
  };
}

// `read(file)` answers bytes or undefined, `write(file, bytes, force)` the path that was written.
// `authorization` gives the tokens of {{$auth…}}, `services` the gRPC services of the project.
function createRequestRunner({ read, write, scripts, cookies, memory = createMemory(), send = exchange, authorization, services, agent = 'Rocketbrain-HTTP-Client', proxy, places, env, defaults = {} }) {
  const open = async name => { const bytes = await read(name); if (!bytes) throw Error(`The file ${name} was not found`); return bytes; };
  const parse = async (name, text) => ({ file: name, folder: path.dirname(name), ...parseRequestFile(text ?? (await open(name)).toString('utf8')) });

  // The requests that an entry stands for, with the values a `run` line gives.
  async function expand(source, entries, values = {}, depth = 0) {
    if (depth > 20) throw Error('These files run each other without an end');
    const found = [];
    for (const entry of entries) {
      if (entry.kind === 'request') { found.push({ source, request: entry, values }); continue; }
      const resolver = createResolver({ scopes: { environment: places?.environment, global: memory.global, file: memory.file(source.file, source.variables, values) }, places, env }), given = { ...Object.fromEntries(Object.entries(entry.values).map(([name, value]) => [name, resolver.text(value, `run:${name}`)])) };
      if (entry.path) { const other = await parse(full(source.folder, resolver.text(entry.path, 'run'))); found.push(...await expand(other, other.entries, given, depth + 1)); continue; }
      const own = source.entries.filter(item => item.kind === 'request' && item.name === entry.name || item.kind === 'request' && item.named?.name === entry.name); let place = source;
      if (!own.length) for (const item of source.imports) { const other = await parse(full(source.folder, item.path)), there = other.requests.filter(request => request.name === entry.name || request.named?.name === entry.name); if (there.length) { place = other; own.push(...there); break; } }
      if (!own.length) throw Error(`The request ${entry.name} was not found`);
      found.push(...await expand(place, own.slice(0, 1), given, depth + 1));
    }
    return found;
  }

  const load = async (script, folder, file, resolver) => script.path === undefined ? { text: script.script, file, line: script.line } : { text: (await open(full(folder, resolver.text(script.path, 'script')))).toString('utf8'), file: full(folder, resolver.text(script.path, 'script')), line: 0 };

  // A connection that stays open: its messages are the answer.
  async function talk(address, { list, sent, connectionTimeout, jar, secure, signal, tell }) {
    let head; const said = [], ended = await converse({ address, headers: list, messages: readMessages(sent.text) }, { connectionTimeout, cookies: jar, secure, signal, onHead: value => { head = value; tell('head', head); }, onOpen: socket => tell('open', socket), onMessage: message => { said.push(message); tell('message', message); } });
    return { ...head, sent: list, redirects: [], time: ended.time, length: said.reduce((all, message) => all + (message.from === 'server' ? message.bytes?.length ?? Buffer.byteLength(message.text) : 0), 0), messages: said, closed: { code: ended.code, reason: ended.reason, stopped: ended.stopped, error: ended.error },
      bytes: Buffer.from(said.filter(message => message.from === 'server' && message.text !== undefined).map(message => message.text).join('\n')) };
  }
  async function remote(address, { list, sent, timeout, signal, tell }) {
    const found = await services?.(); if (!found) throw Error('There is no .proto file to read the service from'); const answers = []; let head = { status: 200, statusText: 'OK', version: 'HTTP/2', headers: [], href: address.href, redirects: [] };
    const ended = await require('./rpc').call({ address, headers: list, body: sent.text, services: found }, { timeout, signal, onHead: headers => { head = { ...head, headers }; tell('head', head); }, onMessage: text => { answers.push(text); tell('message', { from: 'server', at: Date.now(), text }); } });
    if (ended.status) throw Error(`${ended.statusText}: ${ended.problem || 'the server gave no reason'}`);
    return { ...head, headers: [['content-type', answers.length === 1 ? 'application/json' : 'application/x-ndjson'], ...ended.headers.filter(([name]) => name.toLowerCase() !== 'content-type')], sent: list, length: ended.length, time: ended.time, bytes: Buffer.from(answers.join('\n')) };
  }

  // One request with the values of one element of its lists.
  async function single({ source, request, values }, { iteration, environment, listener, signal, number }) {
    const { file, folder } = source, item = { number, iteration, name: request.name, method: request.method || 'GET', url: request.url.text, file, line: request.line, log: request.options.log, before: !!request.before, after: !!request.handler, places: { before: placeOf(request.before, file, folder), after: placeOf(request.handler, file, folder) } }, tell = (kind, value) => listener?.(kind, item, value);
    const result = { item, tests: [], logs: { before: [], after: [] } }, inFile = memory.file(file, source.variables, values), scopes = { environment: environment.values ?? {}, global: memory.global, file: inFile, request: {} };
    const parts = request.body?.parts ?? [], common = source.common.map(block => ({ text: block.script, file, line: block.line })), kept = {}; let headers = { ...memory.headers };
    const tokens = new Map(), resolver = createResolver({ scopes, places: { ...places, tokens }, env, iteration, kept });
    const script = async (kind, which, more) => {
      const runs = await scripts.run({ kind, script: await load(which, folder, file, resolver), common, iteration, places, kept: resolver.kept, headers, scopes: { ...scopes, request: scopes.request }, ...more }, { signal,
        onLog: (text, level) => { result.logs[kind].push({ text, level }); tell('log', { kind, text, level }); }, onTest: test => { result.tests.push(test); tell('test', test); } });
      if (runs.scopes) {
        memory.keep(file, source.variables, scopes.file, runs.scopes.file); Object.assign(scopes, runs.scopes); memory.global = scopes.global; memory.headers = headers = runs.headers; Object.assign(resolver.kept, runs.kept); resolver.change(scopes);
      }
      if (runs.error) { const error = { kind, ...runs.error }; result.logs[kind].push({ text: runs.error.message, level: 'error' }); tell('log', { kind, text: runs.error.message, level: 'error' }); return error; }
      return undefined;
    };
    tell('start');
    try {
      stopped(signal);
      const written = request.headers.map(header => [header.name, header.value]), body = parts.map(part => part.text ?? `< ${part.file}`).join('\n');
      if (request.before) { const error = await script('before', request.before, { request: { method: item.method, url: request.url.text, headers: written, body } }); if (error) { result.error = error.message; result.script = error; } }
      if (!result.error) {
        for (const use of namesIn([request.url.text, ...written.flat(), ...parts.map(part => part.text ?? '')].join('\n'))) if (authorization) tokens.set(`${use.kind} ${use.name}`, await authorization.token(use, scopes.environment, { signal, secure: environment.secure, resolve: text => resolver.look(text, 'auth') }));
        const encode = request.options.encode, list = written.map(([name, value], index) => [resolver.text(name, `name${index}`), resolver.text(value, `header${index}`)]), href = resolver.text(request.url.text, 'url');
        const made = await buildBody(parts, { headers: list, method: item.method, encode, resolve: (text, at) => resolver.text(text, at), read: name => open(full(folder, name)) });
        result.times = resolver.times; if (result.times !== undefined && iteration >= result.times) { tell('none'); return { ...result, none: true }; }
        const { missing, errors } = resolver.state; if (errors.length) throw Error(errors[0]);
        if (missing.size) throw Error(`${missing.size > 1 ? 'These variables have' : 'This variable has'} no value: ${[...missing].join(', ')}`);
        // A type that the body asks for stands in the place of the written one; headers of all requests give way to the request's own.
        for (const [name, value] of made.added) { const at = list.findIndex(entry => entry[0].toLowerCase() === name.toLowerCase()); if (at < 0) list.push([name, value]); else list[at] = [list[at][0], value]; }
        for (const [name, value] of [...Object.entries(headers), ...standard(agent)]) if (headerOf(list, name) === undefined) list.push([name, value]);
        const scheme = { GRPC: 'grpc', WEBSOCKET: 'ws' }[item.method] ?? 'http', address = readAddress(href, { encode, scheme, host: headerOf(list, 'host') }), method = item.method === 'GRAPHQL' ? 'POST' : item.method;
        const sent = { method, href: address.href, headers: list, body: made.bytes, text: parts.length ? parts.map((part, index) => part.text === undefined ? `< ${resolver.text(part.file, `file${index}`)}` : resolver.look(part.text, `body${index}`)).join('\n') : '', version: request.version };
        result.sent = sent; tell('sent', sent); const chunks = [], jar = cookies && { header: to => cookies.header(to), store: (to, lines) => { if (request.options.cookies) cookies.store(to, lines); } }, connectionTimeout = request.options.connectionTimeout ?? defaults.connectionTimeout;
        const answer = item.method === 'WEBSOCKET' || /^wss?$/u.test(address.protocol) ? await talk(address, { list, sent, connectionTimeout, jar, secure: environment.secure, signal, tell })
          : item.method === 'GRPC' || /^grpcs?$/u.test(address.protocol) ? await remote(address, { list, sent, timeout: request.options.timeout ?? defaults.timeout, signal, tell }) : !/^https?$/u.test(address.protocol) ? (() => { throw Error(`${address.protocol} is no protocol of this client`); })() : await send({ method, address, headers: list, body: made.bytes, version: request.version }, { redirect: request.options.redirect, timeout: request.options.timeout ?? defaults.timeout, connectionTimeout,
          cookies: jar, secure: environment.secure, proxy, signal, onHead: head => tell('head', head), onData: chunk => { chunks.push(chunk); tell('data', chunk); } });
        if (answer.bytes) chunks.push(answer.bytes); const bytes = Buffer.concat(chunks), kind = kindOf(answer.headers, bytes), text = ['image', 'binary'].includes(kind.kind) ? undefined : readText(bytes, answer.headers);
        sent.headers = answer.sent; sent.href = answer.redirects[0]?.href ?? answer.href; result.response = { ...answer, bytes, ...kind, text }; result.saved = [];
        for (const redirect of request.redirects) { const name = full(places?.saveFolder ?? folder, resolver.text(redirect.path, 'save')); try { result.saved.push(await write(name, bytes, redirect.force)); } catch (error) { result.problem = `${name} was not written: ${error.message}`; } }
        tell('answer', result);
        if (request.handler) {
          const error = await script('after', request.handler, { request: { method: item.method, url: sent.href, headers: sent.headers, body: sent.text, values: resolver.state.values }, response: { status: answer.status, headers: answer.headers, body: text ?? bytes.toString('latin1') } }); if (error) result.script = error;
        }
      }
    } catch (error) { result.error = error.message; result.stopped = !!signal?.aborted; }
    tell('end', result);
    return result;
  }

  return {
    memory,
    // `pick(file)` chooses the entries of the file; every entry runs without it.
    async run({ file, text, pick, environment = {}, signal, onPlan }, listener) {
      places = { ...places, environment: environment.values };
      const source = await parse(file, text), chosen = pick ? pick(source) : source.entries; if (!chosen?.length) throw Error('There is no request here');
      const plan = await expand(source, chosen), results = []; onPlan?.(plan.map(({ request, source: from }) => ({ name: request.name, method: request.method || 'GET', url: request.url.text, file: from.file, line: request.line }))); let number = 1; // The window counts from one: numbers below stand for requests still to come.
      for (const step of plan) {
        let times = 1;
        for (let iteration = 0; iteration < times; iteration++) {
          if (signal?.aborted) return results;
          const result = await single(step, { iteration, environment, listener, signal, number: number++ }); if (result.none) continue;
          results.push(result); if (result.times !== undefined) times = Math.min(result.times, LISTS);
        }
      }
      return results;
    },
  };
}

// The names without a value in a request, for the editor: scripts may still set them.
function unresolved(file, request, scopes) {
  const all = merge(scopes), names = new Set([...file.variables.map(item => item.name), ...Object.keys(all)]), found = [];
  for (const piece of [request.url, ...request.headers.map(item => ({ text: item.value, start: item.valueStart })), ...(request.body?.parts ?? []).filter(part => part.text !== undefined)]) for (const item of templatesOf(piece.text)) if (item.name && !item.name.startsWith('$') && !names.has(item.name.split(/[.[]/u)[0]) && !names.has(item.name)) found.push({ ...item, at: piece.start + item.start });
  return found;
}

module.exports = { createMemory, createRequestRunner, unresolved };
