'use strict';

const crypto = require('node:crypto');
const zlib = require('node:zlib');
const { headerOf, readAddress, readAuthorization } = require('./request-body');

// Sends one request and follows where it is sent on. The caller gets the head of the answer as soon as it is there and the body in
// pieces, so a stream of events can be shown while it runs.

// The extension host puts an agent of its own into http.request, which drops the connection a caller gives. This client makes its
// connections itself, so it builds http.ClientRequest, which the extension host leaves alone.
const plain = name => process.getBuiltinModule?.(name) ?? require(name);
const http = plain('node:http'), http2 = plain('node:http2'), net = plain('node:net'), tls = plain('node:tls');

let trusted;
// The certificates of Node.js and of the system.
const authorities = () => { if (trusted === undefined) { trusted = null; try { trusted = [...new Set([...tls.getCACertificates('default'), ...tls.getCACertificates('system')])]; } catch { /* An older Node.js has only its own. */ } } return trusted ? { ca: trusted } : {}; };

const hash = (kind, text) => crypto.createHash(kind).update(text).digest('hex');
// The answer to a Digest question (RFC 7616 and 2617).
function digestAnswer(question, { user, password }, method, target, count = 1, nonce = crypto.randomBytes(8).toString('hex')) {
  const fields = Object.fromEntries([...question.matchAll(/([a-z]+)\s*=\s*(?:"((?:\\.|[^"\\])*)"|([^\s,]+))/giu)].map(([, name, quoted, plain]) => [name.toLowerCase(), quoted ?? plain]));
  const algorithm = (fields.algorithm ?? 'MD5').toUpperCase(), kind = { MD5: 'md5', 'MD5-SESS': 'md5', 'SHA-256': 'sha256', 'SHA-256-SESS': 'sha256' }[algorithm]; if (!kind) throw Error(`The server asks for ${algorithm}, which Digest does not know here`);
  const qop = (fields.qop ?? '').split(',').map(item => item.trim()).includes('auth') ? 'auth' : undefined, times = count.toString(16).padStart(8, '0');
  let first = hash(kind, `${user}:${fields.realm ?? ''}:${password}`); if (algorithm.endsWith('-SESS')) first = hash(kind, `${first}:${fields.nonce}:${nonce}`);
  const response = hash(kind, [first, fields.nonce, ...(qop ? [times, nonce, qop] : []), hash(kind, `${method}:${target}`)].join(':')), quote = value => `"${String(value).replace(/["\\]/gu, '\\$&')}"`;
  return `Digest username=${quote(user)}, realm=${quote(fields.realm ?? '')}, nonce=${quote(fields.nonce ?? '')}, uri=${quote(target)}, response="${response}", algorithm=${algorithm}${qop ? `, qop=${qop}, nc=${times}, cnonce="${nonce}"` : ''}${fields.opaque !== undefined ? `, opaque=${quote(fields.opaque)}` : ''}`;
}

const failed = (message, cause) => Error(message, { cause });
// A socket to the server, through a proxy when there is one; `alpn` names what the two may speak.
function connect(address, { alpn, secure = {}, proxy, time, signal }) {
  return new Promise((resolve, reject) => {
    const safe = address.protocol === 'https', way = proxy ? new URL(proxy) : undefined; let socket, done = false;
    const end = (error, value) => { if (done) return; done = true; clearTimeout(timer); signal?.removeEventListener('abort', stop); if (error) { socket?.destroy(); reject(error); } else resolve(value); };
    const stop = () => end(failed('The request was stopped')), timer = setTimeout(() => end(failed(`No connection to ${address.host} within ${time / 1000} s`)), time);
    if (signal?.aborted) { stop(); return; } signal?.addEventListener('abort', stop);
    const wrap = plain => {
      if (!safe) { end(undefined, plain); return; }
      socket = tls.connect({ socket: plain, host: address.hostname, ...(net.isIP(address.hostname) ? {} : { servername: address.hostname }), ALPNProtocols: alpn, ...authorities(), ...secure });
      socket.once('secureConnect', () => end(undefined, socket)); socket.once('error', error => end(failed(secureText(error, address), error)));
    };
    socket = net.connect(way ? { host: way.hostname.replace(/^\[|\]$/gu, ''), port: Number(way.port) || 80 } : { host: address.hostname, port: address.port });
    socket.once('error', error => end(failed(connectText(error, address), error)));
    socket.once('connect', () => {
      if (!way || !safe) { wrap(socket); return; }
      const plain = socket, user = way.username ? `Proxy-Authorization: Basic ${Buffer.from(`${decodeURIComponent(way.username)}:${decodeURIComponent(way.password)}`).toString('base64')}\r\n` : '', target = `${address.hostname.includes(':') ? `[${address.hostname}]` : address.hostname}:${address.port}`; let head = '';
      const read = chunk => { head += chunk.toString('latin1'); const close = head.indexOf('\r\n\r\n'); if (close < 0) { if (head.length > 65536) end(failed('The proxy gave no answer that can be read')); return; } plain.off('data', read); plain.pause(); if (/^HTTP\/1\.\d 2\d\d/u.test(head)) wrap(plain); else end(failed(`The proxy answered ${head.split('\r\n')[0]}`)); };
      plain.on('data', read); plain.write(`CONNECT ${target} HTTP/1.1\r\nHost: ${target}\r\n${user}\r\n`);
    });
  });
}
const connectText = (error, address) => ({ ECONNREFUSED: `${address.host} refused the connection`, ENOTFOUND: `The host ${address.hostname} is not known`, EAI_AGAIN: `The host ${address.hostname} is not known`, ECONNRESET: `${address.host} closed the connection`, ETIMEDOUT: `${address.host} does not answer` })[error.code] ?? `${address.host}: ${error.message}`;
const secureText = (error, address) => /CERT|certificate|self.signed|ALTNAME/iu.test(`${error.code} ${error.message}`) ? `The certificate of ${address.host} is not trusted: ${error.message}` : connectText(error, address);

const unpack = coding => ({ gzip: () => zlib.createGunzip(), 'x-gzip': () => zlib.createGunzip(), deflate: () => zlib.createInflate(), br: () => zlib.createBrotliDecompress(), ...(zlib.createZstdDecompress && { zstd: () => zlib.createZstdDecompress() }) })[coding]?.();
const latin = value => Buffer.from(String(value), 'utf8').toString('latin1');

// One question and its answer, without following it.
async function once(address, { method, headers, body, version }, { connectionTimeout, timeout, secure, proxy, signal, onHead, onData, keep }) {
  const safe = address.protocol === 'https', prior = version === 'HTTP/2 (Prior Knowledge)', socket = await connect(address, { alpn: version === 'HTTP/1.1' || version === 'HTTP/1.0' || proxy ? ['http/1.1'] : version === 'HTTP/2' || prior ? ['h2', 'http/1.1'] : ['h2', 'http/1.1'], secure, proxy, time: connectionTimeout, signal });
  const two = safe ? socket.alpnProtocol === 'h2' : prior;
  return new Promise((resolve, reject) => {
    let session, request, done = false, timer, length = 0;
    const finish = (error, value) => { if (done) return; done = true; clearTimeout(timer); signal?.removeEventListener('abort', stop); if (error) request?.destroy?.(); session?.destroy(); socket.destroy(); if (error) reject(error); else resolve(value); };
    const stop = () => finish(failed('The request was stopped')), alive = () => { clearTimeout(timer); timer = setTimeout(() => finish(failed(`${address.host} sent nothing for ${timeout / 1000} s`)), timeout); };
    if (signal?.aborted) { stop(); return; } signal?.addEventListener('abort', stop); alive();
    const answer = (status, statusText, spoken, list, stream) => {
      const head = { status, statusText, version: spoken, headers: list, href: address.href }, kept = keep(head);
      if (kept) onHead?.(head);
      const codings = (headerOf(list, 'content-encoding') ?? '').split(',').map(item => item.trim().toLowerCase()).filter(item => item && item !== 'identity').reverse(); let out = stream;
      stream.on('data', () => alive()); stream.on('error', error => finish(failed(connectText(error, address), error))); stream.on('aborted', () => finish(failed(`${address.host} closed the connection before the end`)));
      if (method !== 'HEAD' && status !== 204 && status !== 304) for (const coding of codings) { const step = unpack(coding); if (!step) break; step.on('error', error => { if (!length && error.code === 'Z_BUF_ERROR') finish(undefined, { ...head, length }); else finish(failed(`The body is no valid ${coding}: ${error.message}`, error)); }); out = out.pipe(step); }
      out.on('data', chunk => { length += chunk.length; if (kept) onData?.(chunk); }); out.on('end', () => finish(undefined, { ...head, length }));
    };
    const sent = headers.map(([name, value]) => [name, latin(value)]), size = body?.length ?? 0;
    try {
      if (two) {
        session = http2.connect(address.origin, { createConnection: () => socket }); session.on('error', error => finish(failed(connectText(error, address), error)));
        const fields = { ':method': method, ':path': address.path, ':authority': headerOf(sent, 'host') ?? address.host, ':scheme': address.protocol };
        for (const [name, value] of sent) { const key = name.toLowerCase(); if (['host', 'connection', 'keep-alive', 'proxy-connection', 'transfer-encoding', 'upgrade'].includes(key)) continue; fields[key] = key in fields ? [].concat(fields[key], value) : value; }
        if (size) fields['content-length'] ??= String(size);
        request = session.request(fields, { endStream: !size }); request.on('error', error => finish(failed(connectText(error, address), error)));
        request.on('response', (_, __, raw) => { const list = []; let status = 0; for (let at = 0; raw && at < raw.length; at += 2) { if (raw[at] === ':status') status = Number(raw[at + 1]); else if (raw[at][0] !== ':') list.push([raw[at], raw[at + 1]]); } answer(status, http.STATUS_CODES[status] ?? '', 'HTTP/2', list, request); });
        if (size) request.end(body);
      } else {
        const way = proxy && !safe ? new URL(proxy) : undefined, list = sent.map(([name, value]) => [name, value]); if (way?.username) list.push(['Proxy-Authorization', `Basic ${Buffer.from(`${decodeURIComponent(way.username)}:${decodeURIComponent(way.password)}`).toString('base64')}`]);
        if (!headerOf(list, 'host')) list.unshift(['Host', address.host]); if (size && !headerOf(list, 'content-length') && !headerOf(list, 'transfer-encoding')) list.push(['Content-Length', String(size)]); else if (!size && ['POST', 'PUT', 'PATCH'].includes(method) && !headerOf(list, 'content-length')) list.push(['Content-Length', '0']);
        request = new http.ClientRequest({ method, path: way ? latin(address.href.replace(address.origin, `http://${address.host}`)) : address.path, createConnection: () => socket, headers: list.flat(), setHost: false, insecureHTTPParser: false });
        request.on('error', error => finish(failed(connectText(error, address), error)));
        request.on('response', response => { const raw = []; for (let at = 0; at < response.rawHeaders.length; at += 2) raw.push([response.rawHeaders[at], response.rawHeaders[at + 1]]); answer(response.statusCode, response.statusMessage || (http.STATUS_CODES[response.statusCode] ?? ''), `HTTP/${response.httpVersion}`, raw, response); });
        request.on('upgrade', response => finish(failed(`${address.host} wants to speak ${response.headers.upgrade ?? 'another protocol'}`)));
        request.end(body);
      }
    } catch (error) { finish(error); }
  });
}

const moved = new Set([301, 302, 303, 307, 308]);
// `cookies` answers `header(address)` and takes `store(address, lines)`.
async function exchange({ method, address, headers, body, version }, { redirect = true, timeout = 60000, connectionTimeout = 60000, cookies, secure, proxy, signal, onHead, onData, most = 10 } = {}) {
  const redirects = []; let now = address, list = [...headers], way = method, content = body, login, asked = false;
  const start = performance.now(), written = list.findIndex(item => item[0].toLowerCase() === 'authorization'), plain = written < 0 ? address.user !== undefined ? { kind: 'basic', user: address.user, password: address.password } : undefined : readAuthorization(list[written][1]);
  if (plain) { if (written >= 0) list.splice(written, 1); if (plain.kind === 'basic') list.push(['Authorization', `Basic ${Buffer.from(`${plain.user}:${plain.password}`, 'utf8').toString('base64')}`]); else login = plain; }
  for (;;) {
    const sent = [...list], jar = cookies?.header(now); if (jar) { const own = sent.findIndex(item => item[0].toLowerCase() === 'cookie'); if (own < 0) sent.push(['Cookie', jar]); else sent[own] = ['Cookie', `${sent[own][1].replace(/;\s*$/u, '')}; ${jar}`]; }
    if (asked) sent.push(['Authorization', digestAnswer(asked, login, way, now.path)]);
    const question = head => login && !asked && head.status === 401 ? head.headers.find(item => item[0].toLowerCase() === 'www-authenticate' && /^\s*digest\b/iu.test(item[1]))?.[1] : undefined;
    const next = head => { const to = redirect && moved.has(head.status) && headerOf(head.headers, 'location'); return to ? to : undefined; };
    const answer = await once(now, { method: way, headers: sent, body: content, version }, { connectionTimeout, timeout, secure, proxy: proxy?.(now), signal, onHead: head => onHead?.({ ...head, redirects: [...redirects], sent, method: way }), onData, keep: head => !question(head) && (!next(head) || redirects.length >= most) });
    cookies?.store(now, answer.headers.filter(item => item[0].toLowerCase() === 'set-cookie').map(item => item[1]));
    const digest = question(answer); if (digest) { asked = digest; continue; }
    const to = next(answer);
    if (!to) return { ...answer, sent, method: way, redirects, time: performance.now() - start };
    if (redirects.length >= most) throw Error(`The server sent the request on more than ${most} times`);
    redirects.push({ status: answer.status, href: now.href, to });
    const goal = readAddress(new URL(Buffer.from(to, 'latin1').toString('utf8'), now.href).href), same = goal.origin === now.origin;
    if (!['http', 'https'].includes(goal.protocol)) throw Error(`The server sent the request on to ${goal.protocol}, which is not followed`);
    if (answer.status === 303 && way !== 'HEAD' || [301, 302].includes(answer.status) && way === 'POST') { way = 'GET'; content = undefined; list = list.filter(item => !/^content-/iu.test(item[0])); }
    list = list.filter(item => !/^host$/iu.test(item[0]) && (same || !/^(?:authorization|cookie|proxy-authorization)$/iu.test(item[0]))); if (!same) login = undefined; asked = false; now = goal;
  }
}

module.exports = { digestAnswer, exchange };
