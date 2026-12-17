'use strict';

const path = require('node:path');

// A GRPC request: grpc://host:port/package.Service/Method with a JSON body, checked against the .proto files of the project.
// Calls with one request are sent; the server may answer once or many times.

const load = () => ({ grpc: require('@grpc/grpc-js'), loader: require('@grpc/proto-loader'), protobuf: require('protobufjs') });

// The services of the files: name → { file, methods: { Method: {...} } }. A file that cannot be read is left out, with its reason.
function readServices(files, read) {
  const { loader, protobuf } = load(), services = new Map(), problems = [];
  const byEnd = wanted => files.find(file => file.replace(/\\/gu, '/').endsWith(`/${wanted}`));
  for (const file of files) {
    try {
      if (!/^\s*service\s/mu.test(read(file))) continue;
      const root = new protobuf.Root();
      root.resolvePath = (from, target) => { if (!from) return target; const near = path.resolve(path.dirname(from), target); if (files.some(item => path.relative(item, near) === '')) return near; return byEnd(target) ?? target; };
      // The known types of Google come with the library; everything else is a file of the project.
      root.fetch = undefined;
      const open = (name, from) => {
        const common = /(?:^|\/)(google\/protobuf\/.+)$/u.exec(name.replace(/\\/gu, '/'));
        if (common && protobuf.common.get(common[1])) { root.addJSON(protobuf.common.get(common[1]).nested); return; }
        if (root.files.includes(name)) return; root.files.push(name);
        const text = read(name); if (text === undefined) throw Error(`${name} was not found (imported by ${from})`);
        const parsed = protobuf.parse(text, root, { keepCase: true });
        for (const other of [...parsed.imports ?? [], ...parsed.weakImports ?? []]) open(/^google\/protobuf\//u.test(other) ? other : root.resolvePath(name, other), name);
      };
      open(file); root.resolveAll();
      const all = loader.fromJSON(root.toJSON({ keepComments: false }), { keepCase: true, longs: String, enums: String, oneofs: true, defaults: false });
      for (const [name, entry] of Object.entries(all)) if (!entry.format && !services.has(name)) services.set(name, { file, methods: entry });
    } catch (error) { problems.push({ file, message: error.message }); }
  }
  return { services, problems };
}

function methodOf(services, address) {
  const [, service, method] = address.path.split('?')[0].split('/'); if (!service || !method) throw Error('Name the method of a gRPC request as host:port/package.Service/Method');
  const found = services.services.get(service); if (!found) throw Error(`No .proto file of the project holds the service ${service}`);
  const call = found.methods[method]; if (!call) throw Error(`${service} has no method ${method}`);
  if (call.requestStream) throw Error(`${method} takes a stream of requests, which is not sent here`);
  return call;
}
function metadataOf(grpc, headers) {
  const result = new grpc.Metadata();
  for (const [name, value] of headers) {
    const key = name.toLowerCase(); if (['content-type', 'te', 'host', 'accept', 'accept-encoding', 'user-agent', 'content-length'].includes(key) || key.startsWith('grpc-')) continue;
    if (key.endsWith('-bin')) result.add(key, Buffer.from(value, 'base64')); else result.add(key, value);
  }
  return result;
}

// Answers { status, statusText, headers, length, time }; `onMessage` gets every answer as JSON.
function call({ address, headers, body, services }, { timeout = 60000, signal, onHead, onMessage } = {}) {
  const { grpc } = load(), method = methodOf(services, address), start = performance.now(); let value;
  try { value = JSON.parse(body?.trim() || '{}'); } catch (error) { throw Error(`The body is no JSON: ${error.message}`, { cause: error }); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('A gRPC request needs one JSON object');
  const problem = method.requestType.type && checkValue(method.requestType, value); if (problem) throw Error(problem);
  const client = new grpc.Client(`${address.hostname.includes(':') ? `[${address.hostname}]` : address.hostname}:${address.port}`, address.protocol === 'grpcs' ? grpc.credentials.createSsl() : grpc.credentials.createInsecure(), { 'grpc.enable_retries': 0 });
  return new Promise((resolve, reject) => {
    let length = 0, done = false, head = []; const end = (error, result) => { if (done) return; done = true; signal?.removeEventListener('abort', stop); client.close(); if (error) reject(error); else resolve(result); };
    const stop = () => { running?.cancel(); end(Error('The request was stopped')); }, take = message => { const text = JSON.stringify(message); length += Buffer.byteLength(text); onMessage?.(text); };
    const list = data => Object.entries(data?.getMap?.() ?? {}).map(([name, item]) => [name, Buffer.isBuffer(item) ? item.toString('base64') : String(item)]);
    const finish = status => end(undefined, { status: status.code, statusText: grpc.status[status.code] ?? 'UNKNOWN', problem: status.code ? status.details : undefined, headers: [...head, ...list(status.metadata)], length, time: performance.now() - start });
    let running;
    try {
      const args = [address.path.split('?')[0], method.requestSerialize, method.responseDeserialize, value, metadataOf(grpc, headers), { deadline: Date.now() + timeout }];
      running = method.responseStream ? client.makeServerStreamRequest(...args) : client.makeUnaryRequest(...args, (error, message) => { if (!error) take(message); });
      signal?.addEventListener('abort', stop, { once: true }); if (signal?.aborted) { stop(); return; }
      running.on('metadata', data => { head = list(data); onHead?.(head); });
      if (method.responseStream) { running.on('data', take); running.on('error', () => {}); }
      running.on('status', finish);
    } catch (error) { end(error); }
  });
}

// A name that the message does not know would be left out in silence; it is told instead.
function checkValue({ type }, value) {
  const names = new Set((type.field ?? []).map(field => field.name)), unknown = Object.keys(value).find(name => !names.has(name) && !(type.field ?? []).some(field => field.jsonName === name));
  return unknown === undefined ? undefined : `${type.name} has no field ${unknown}`;
}

module.exports = { call, methodOf, readServices };
