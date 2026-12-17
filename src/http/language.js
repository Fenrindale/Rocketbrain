'use strict';

const { REQUEST_WORDS, entryAt } = require('./request-file');
const { mimeOf } = require('./request-body');
const { dynamicNames, merge, templatesOf } = require('./variables');

// What the editor knows about a file of requests: completion, structure, problems and where a name comes from. Nothing here
// needs the editor itself.

const METHODS = [...REQUEST_WORDS], HEADERS = ['Accept', 'Accept-Charset', 'Accept-Encoding', 'Accept-Language', 'Accept-Patch', 'Accept-Ranges', 'Access-Control-Allow-Origin', 'Access-Control-Request-Headers', 'Access-Control-Request-Method', 'Age', 'Allow', 'Alt-Svc', 'Authorization', 'Cache-Control', 'Clear-Site-Data', 'Connection', 'Content-Disposition', 'Content-Encoding', 'Content-Language', 'Content-Length', 'Content-Location', 'Content-Range', 'Content-Security-Policy', 'Content-Type', 'Cookie', 'Date', 'DNT', 'ETag', 'Expect', 'Expires', 'Forwarded', 'From', 'Host', 'Idempotency-Key', 'If-Match', 'If-Modified-Since', 'If-None-Match', 'If-Range', 'If-Unmodified-Since', 'Keep-Alive', 'Last-Modified', 'Link', 'Location', 'Max-Forwards', 'Origin', 'Pragma', 'Prefer', 'Priority', 'Proxy-Authenticate', 'Proxy-Authorization', 'Range', 'Referer', 'Referrer-Policy', 'Retry-After', 'Sec-Fetch-Dest', 'Sec-Fetch-Mode', 'Sec-Fetch-Site', 'Sec-Fetch-User', 'Sec-WebSocket-Accept', 'Sec-WebSocket-Extensions', 'Sec-WebSocket-Key', 'Sec-WebSocket-Protocol', 'Sec-WebSocket-Version', 'Server', 'Set-Cookie', 'Strict-Transport-Security', 'TE', 'Trailer', 'Transfer-Encoding', 'Upgrade', 'Upgrade-Insecure-Requests', 'User-Agent', 'Vary', 'Via', 'WWW-Authenticate', 'X-Api-Key', 'X-Content-Type-Options', 'X-Correlation-ID', 'X-CSRF-Token', 'X-Forwarded-For', 'X-Forwarded-Host', 'X-Forwarded-Proto', 'X-Frame-Options', 'X-Http-Method-Override', 'X-Real-IP', 'X-Request-ID', 'X-Requested-With', 'X-XSRF-TOKEN'];
const TYPES = ['application/json', 'application/x-www-form-urlencoded', 'application/xml', 'application/graphql', 'application/octet-stream', 'application/pdf', 'application/problem+json', 'application/x-ndjson', 'application/x-protobuf', 'application/yaml', 'application/zip', 'image/gif', 'image/jpeg', 'image/png', 'image/svg+xml', 'image/webp', 'multipart/mixed; boundary=border', 'multipart/form-data; boundary=border', 'text/css', 'text/csv', 'text/event-stream', 'text/html', 'text/javascript', 'text/plain', 'text/xml'];
const VALUES = { accept: ['*/*', ...TYPES.filter(type => !type.startsWith('multipart'))], 'content-type': TYPES, 'accept-encoding': ['gzip', 'deflate', 'br', 'identity', 'gzip, deflate, br'], 'content-encoding': ['gzip', 'deflate', 'br', 'identity'], 'accept-charset': ['utf-8', 'iso-8859-1'], 'accept-language': ['en', 'en-US', 'de', 'fr', 'ja', 'ko'],
  authorization: ['Basic ', 'Bearer ', 'Digest ', 'Bearer {{$auth.token("")}}'], 'cache-control': ['no-cache', 'no-store', 'max-age=0', 'only-if-cached', 'no-transform'], connection: ['keep-alive', 'close', 'Upgrade'], expect: ['100-continue'], pragma: ['no-cache'], 'x-requested-with': ['XMLHttpRequest'], te: ['trailers', 'gzip'], 'transfer-encoding': ['chunked'], dnt: ['0', '1'], prefer: ['return=minimal', 'return=representation', 'respond-async'] };
const TAGS = { name: 'Gives the request a name', 'no-log': 'Keeps the request and its answer out of the log', 'no-redirect': 'Shows a redirect instead of following it', 'no-cookie-jar': 'Keeps the cookies of the answer out of the cookie file', 'no-auto-encoding': 'Sends the address as it is written', timeout: 'The longest wait for data', 'connection-timeout': 'The longest wait for the connection' };
const STORE = { 'set(name, value)': 'Keeps a value', 'get(name)': 'The value with this name', 'isEmpty()': 'Whether nothing is kept', 'clear(name)': 'Takes one value away', 'clearAll()': 'Takes all values away' };
// What the scripts can call, by what stands before the dot.
const MEMBERS = {
  client: { 'test(name, function)': 'Adds a test to the results', 'assert(condition, message)': 'Fails the test when the condition does not hold', 'log(text)': 'Writes a line to the output of the script', 'exit()': 'Ends the script', 'global': 'Values that stay until the window closes', 'variables': 'The variables of the request' },
  'client.global': { 'set(name, value)': 'Keeps a value for later requests', 'get(name)': 'The value with this name', 'isEmpty()': 'Whether nothing is kept', 'clear(name)': 'Takes one value away', 'clearAll()': 'Takes all values away', headers: 'Headers that go with every request' }, 'client.global.headers': { 'set(name, value)': 'Adds a header to every later request', 'clear(name)': 'Takes a header away' },
  'client.variables': { global: 'Values of earlier scripts', environment: 'Values of the chosen environment', file: 'Values of this file', request: 'Values of this request' }, ...Object.fromEntries(['global', 'file', 'request'].map(scope => [`client.variables.${scope}`, STORE])), 'client.variables.environment': { 'get(name)': STORE['get(name)'] },
  response: { body: 'What came back: an object for JSON, else a text', headers: 'The headers of the answer', status: 'The number of the status', contentType: 'The type of the answer', 'cookies()': 'The cookies the answer sets', 'cookiesByName(name)': 'The cookies with this name' }, 'response.headers': { 'valueOf(name)': 'The first value of a header', 'valuesOf(name)': 'All values of a header' }, 'response.contentType': { mimeType: 'The type without its options', charset: 'The character set' }, 'response.body': { 'onEachLine(function)': 'Runs for each line of a stream', 'onEachMessage(function)': 'Runs for each message of a stream' },
  request: { method: 'The method of the request', url: 'The address', body: 'The body', headers: 'The headers', variables: 'Values for this request', environment: 'Values of the chosen environment', 'iteration()': 'The number of the turn, from 0', 'templateValue(index)': 'A value as the request sends it' }, 'request.url': { 'getRaw()': 'The address as it is written', 'tryGetSubstituted()': 'The address with the values that are known' }, 'request.body': { 'getRaw()': 'The body as it is written', 'tryGetSubstituted()': 'The body with the values that are known' },
  'request.headers': { 'all()': 'All headers', 'findByName(name)': 'The header with this name' }, 'request.variables': STORE, 'request.environment': { 'get(name)': 'A value of the environment' }, crypto: { md5: 'MD5', sha1: 'SHA-1', sha256: 'SHA-256', sha384: 'SHA-384', sha512: 'SHA-512', hmac: 'With a secret' },
};
const PORTS = ['http://localhost:8080', 'http://localhost:3000', 'http://localhost:5000', 'http://localhost:63342', 'https://localhost:8443'];

// What stands at a place: which part of which request.
function placeAt(file, text, offset) {
  const start = text.lastIndexOf('\n', offset - 1) + 1, before = text.slice(start, offset), entry = entryAt(file, offset), scripts = [...file.common, ...file.requests.flatMap(request => [request.before, request.handler])].filter(item => item?.script !== undefined);
  const script = scripts.find(item => offset >= item.open && offset <= item.close); if (script) return { kind: 'script', before, entry };
  const open = before.lastIndexOf('{{'); if (open >= 0 && !before.slice(open).includes('}}')) return { kind: 'variable', before, word: before.slice(open + 2).trimStart(), entry };
  if (/^(?:#|\/\/)\s*@[\w-]*$/u.test(before)) return { kind: 'tag', before, word: /@([\w-]*)$/u.exec(before)[1], entry };
  if (/^(?:#|\/\/)/u.test(before)) return { kind: 'comment', before };
  const path = /^(?:<|>>!?|>|import|run)\s+([^#{}]*)$/u.exec(before); if (path) return { kind: before.startsWith('run') ? 'target' : 'path', before, word: path[1], entry }; if (/^run\s+#/u.test(before)) return { kind: 'target', before, word: before.replace(/^run\s+/u, ''), entry };
  if (entry?.kind === 'request' && offset >= entry.start) {
    if (offset <= entry.url.end) { const word = /^[A-Z]*$/u.test(before); return word ? { kind: 'method', before, word: before, entry } : { kind: 'address', before, word: before.replace(/^[A-Z][A-Z\d_-]*\s+/u, ''), entry }; }
    if (entry.body && offset >= entry.body.start && offset <= entry.body.end) return { kind: 'body', before, entry };
    const blank = text.slice(entry.url.end, offset).split(/\r?\n/u).slice(1).some((line, index, all) => index < all.length - 1 && !line.trim());
    if (!blank) { const colon = before.indexOf(':'); return colon < 0 ? { kind: 'header', before, word: before.trim(), entry } : { kind: 'value', before, name: before.slice(0, colon).trim().toLowerCase(), word: before.slice(colon + 1).trimStart(), entry }; }
    return { kind: 'body', before, entry };
  }
  return /^[A-Za-z]*$/u.test(before) ? { kind: 'method', before, word: before, entry } : /^[A-Z]+\s+\S*$/u.test(before) ? { kind: 'address', before, word: before.replace(/^[A-Z]+\s+/u, ''), entry } : { kind: 'none', before };
}

// The paths into a value, for names after a dot.
function pathsOf(value, start = '', depth = 0) {
  if (!value || typeof value !== 'object' || depth > 3) return []; if (Array.isArray(value)) return value.length ? pathsOf(value[0], `${start}[0]`, depth + 1) : [];
  return Object.entries(value).slice(0, 200).flatMap(([key, item]) => { const name = /^[\w$-]+$/u.test(key) ? start ? `${start}.${key}` : key : `${start}['${key}']`; return [{ name, value: item }, ...pathsOf(item, name, depth + 1)]; });
}
const brief = value => { const text = typeof value === 'string' ? value : JSON.stringify(value); return text.length > 60 ? `${text.slice(0, 60)}…` : text; };

// The choices at a place: `{label, insert?, snippet?, detail?, kind, length}`, where `length` letters before the caret are replaced.
// `hidden` names the values of the private file: they are offered without what they hold.
function completions(file, text, offset, { scopes = {}, hidden = new Set(), auth = [], env = [], custom = [], targets = [] } = {}) {
  const place = placeAt(file, text, offset), { word = '', kind } = place, item = (label, more = {}) => ({ label, length: word.length, kind: 'value', ...more });
  if (kind === 'method') return [...METHODS, ...custom].map(label => item(label, { kind: 'keyword', insert: `${label} ` })).concat(/^[A-Z]+/u.test(word) ? [] : ['run', 'import'].map(label => item(label, { kind: 'keyword', insert: `${label} ` })));
  if (kind === 'address') { const hosts = [...new Set([...file.requests.map(request => /^(?:[a-z][\w+.-]*:\/\/[^/?#\s]+|\{\{[^}]+\}\})/iu.exec(request.url.text)?.[0]).filter(host => host && host !== word), ...PORTS])]; return hosts.map(label => item(label, { kind: 'address' })); }
  if (kind === 'header') { const colon = text.slice(offset).split(/\r?\n/u)[0].includes(':'); return HEADERS.map(label => item(label, { kind: 'header', insert: colon ? label : `${label}: `, next: !colon })); }
  if (kind === 'value') return (VALUES[place.name] ?? []).map(label => item(label));
  if (kind === 'tag') return Object.entries(TAGS).map(([label, detail]) => item(label, { kind: 'keyword', detail, insert: ['name', 'timeout', 'connection-timeout'].includes(label) ? `${label} ` : label }));
  if (kind === 'target') return targets.map(({ label, detail }) => item(label, { detail, kind: label.startsWith('#') ? 'request' : 'file' }));
  if (kind === 'variable') {
    const own = Object.fromEntries(file.variables.map(one => [one.name, one.value])), all = merge({ ...scopes, file: { ...scopes.file, ...own } }), seen = new Set(), after = /^\s*\}\}/u.test(text.slice(offset)) ? '' : '}}', rows = [];
    for (const { name, value } of pathsOf(Object.fromEntries(Object.entries(all).filter(([key]) => key !== 'Security')))) if (!seen.has(name)) { seen.add(name); rows.push(item(name, { kind: 'variable', insert: name + after, detail: hidden.has(name.split(/[.[]/u)[0]) ? 'private' : brief(value) })); }
    for (const id of auth.length ? auth : ['']) for (const call of ['token', 'idToken']) rows.push(item(`$auth.${call}("${id}")`, { kind: 'function', insert: `$auth.${call}("${id}")${after}` }));
    return [...rows, ...dynamicNames.map(name => item(name, { kind: 'function', insert: name + after })), ...env.map(name => item(`$env.${name}`, { kind: 'constant', insert: `$env.${name}${after}` }))];
  }
  if (kind === 'script') {
    const found = /(?:^|[^\w.])((?:client|request|response|crypto)(?:\.\w+)*)\.(\w*)$/u.exec(place.before), start = found ? undefined : /(?:^|[^\w.$])(\w*)$/u.exec(place.before), rows = found ? MEMBERS[found[1]] : undefined;
    if (rows) return Object.entries(rows).map(([label, detail]) => { const call = /^(\w+)\((.*)\)$/u.exec(label), names = call?.[2].split(', ').filter(Boolean) ?? []; return { label, detail, length: found[2].length, kind: call ? 'function' : 'variable', ...(call && { snippet: `${call[1]}(${names.map((name, index) => name === 'function' ? `() => {\n\t$${index + 1}\n}` : name === 'name' || name === 'message' || name === 'text' ? `"\${${index + 1}:${name}}"` : `\${${index + 1}:${name}}`).join(', ')})` }) }; });
    return start ? ['client', 'request', 'response', 'crypto'].map(label => ({ label, length: start[1].length, kind: 'variable' })) : [];
  }
  return [];
}

const hostOf = url => /^(?:[a-z][\w+.-]*:\/\/)?([^/?#\s]+)/iu.exec(url)?.[1] ?? '';
const pathOf = url => { const rest = url.replace(/^[a-z][\w+.-]*:\/\//iu, '').replace(/^[^/?#\s]+/u, ''); return rest || '/'; };
// The rows of the structure: requests with their scripts, headers and body.
function structure(file) {
  return file.entries.map(entry => {
    if (entry.kind === 'run') return { kind: 'run', label: `run ${entry.target}`, detail: '', start: entry.start, end: entry.end, pick: [entry.targetStart, entry.targetEnd], rows: [] };
    const rows = [], add = (kind, label, detail, start, end) => rows.push({ kind, label, detail, start, end, pick: [start, end] }), end = Math.max(entry.url.end, entry.headers.at(-1)?.valueEnd ?? 0, entry.headers.at(-1)?.nameEnd ?? 0, entry.body?.end ?? 0, entry.handler?.end ?? 0);
    if (entry.before) add('script', 'Pre-request handler', entry.before.path ?? '', entry.before.start, entry.before.end);
    for (const header of entry.headers) add('header', header.name, header.value, header.nameStart, Math.max(header.nameEnd, header.valueEnd));
    if (entry.body) add('body', `Body: ${mimeOf(entry.headers.find(header => header.name.toLowerCase() === 'content-type')?.value) || (entry.method === 'GRAPHQL' ? 'application/graphql' : 'text/plain')}`, '', entry.body.start, entry.body.end);
    if (entry.handler) add('script', 'Response handler', entry.handler.path ?? '', entry.handler.start, entry.handler.end);
    return { kind: 'request', method: entry.method || 'GET', label: entry.named ? entry.name : pathOf(entry.url.text), detail: hostOf(entry.url.text), start: Math.min(entry.start, entry.before?.start ?? entry.start), end, pick: [entry.start, entry.url.end], rows };
  });
}

// What is wrong in a file: `{start, end, level: 'error'|'warning'|'weak', message}`. Scripts may make names that no file holds.
function problems(file, text, { known, custom = [], headers = [] } = {}) {
  const rows = file.issues.map(({ start, end, message }) => ({ start, end, level: 'error', message })), names = new Set([...file.variables.map(item => item.name), ...known ?? []]);
  const scripts = [...file.common, ...file.requests.flatMap(request => [request.before, request.handler])].filter(item => item?.script).map(item => item.script).join('\n');
  for (const found of scripts.matchAll(/\bvariables\s*\.\s*set\(\s*(["'`])([^"'`]+)\1|\bglobal\s*\.\s*set\(\s*(["'`])([^"'`]+)\3/gu)) names.add(found[2] ?? found[4]);
  const check = (piece, start) => { for (const { name, start: at, end } of templatesOf(piece)) if (name && !name.startsWith('$') && !names.has(name) && !names.has(name.split(/[.[]/u)[0])) rows.push({ start: start + at, end: start + end, level: 'warning', message: `${name} has no value in the chosen environment or in this file`, name }); };
  for (const item of file.variables) check(item.value, item.valueStart);
  for (const request of file.requests) {
    if (request.method && !METHODS.includes(request.method) && !custom.includes(request.method)) rows.push({ start: request.start, end: request.start + request.method.length, level: 'weak', message: `${request.method} is no usual method`, method: request.method });
    for (const piece of request.url.pieces) check(piece.text, piece.start);
    for (const header of request.headers) {
      if (header.plain || /\s/u.test(header.name)) rows.push({ start: header.nameStart, end: header.nameEnd, level: 'error', message: header.plain ? 'A header needs : and a value' : 'The name of a header has no blanks' });
      else if (!header.name.includes('{{') && !HEADERS.some(name => name.toLowerCase() === header.name.toLowerCase()) && !headers.some(name => name.toLowerCase() === header.name.toLowerCase())) rows.push({ start: header.nameStart, end: header.nameEnd, level: 'weak', message: `${header.name} is no usual header`, header: header.name });
      check(header.value, header.valueStart);
    }
    for (const part of request.body?.parts ?? []) check(part.text ?? part.file, part.text === undefined ? part.pathStart : part.start);
  }
  return rows.sort((a, b) => a.start - b.start);
}

// The parts that can be folded, as line numbers.
function folds(file, text) {
  const lineAt = offset => text.slice(0, offset).split('\n').length - 1, rows = [], add = (start, end) => { const first = lineAt(start), last = lineAt(end); if (last > first) rows.push({ start: first, end: last }); };
  for (const script of file.common) add(script.start, script.end);
  for (const request of file.requests) { const end = Math.max(request.body?.end ?? 0, request.handler?.end ?? 0, request.headers.at(-1)?.valueEnd ?? request.url.end); add(request.start, end); if (request.body) add(request.body.start, request.body.end); for (const script of [request.before, request.handler]) if (script) add(script.start, script.end); }
  return rows.filter((row, index) => rows.findIndex(other => other.start === row.start) === index);
}

// What a name at a place means: a variable, a request that is run, a file that is named.
function nameAt(file, text, offset) {
  const start = text.lastIndexOf('\n', offset - 1) + 1, end = text.indexOf('\n', offset), line = text.slice(start, end < 0 ? text.length : end), variable = templatesOf(line).find(item => offset - start >= item.start && offset - start <= item.end);
  if (variable) return { kind: 'variable', name: variable.name, start: start + variable.start, end: start + variable.end };
  const inside = item => item && offset >= item.start && offset <= item.end, paths = [];
  for (const entry of file.entries) if (entry.kind === 'run' && offset >= entry.targetStart && offset <= entry.targetEnd) return entry.path === undefined ? { kind: 'request', name: entry.name, start: entry.targetStart, end: entry.targetEnd } : { kind: 'path', path: entry.path, start: entry.targetStart, end: entry.targetEnd };
  for (const entry of file.imports) paths.push({ path: entry.path, start: entry.targetStart, end: entry.targetEnd });
  for (const request of file.requests) { for (const script of [request.before, request.handler]) if (script?.path !== undefined) paths.push(script); for (const part of request.body?.parts ?? []) if (part.file !== undefined) paths.push({ path: part.file, start: part.pathStart, end: part.pathEnd }); for (const item of request.redirects) paths.push(item); for (const item of request.responses) paths.push({ ...item, response: true }); }
  const found = paths.find(inside); return found && { kind: 'path', path: found.path, start: found.start, end: found.end, ...(found.response && { response: true }) };
}

module.exports = { HEADERS, METHODS, completions, folds, hostOf, nameAt, pathOf, placeAt, problems, structure };
