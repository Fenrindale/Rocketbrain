'use strict';

const { STATUS_CODES } = require('node:http');
const WebSocket = require('ws');
const { headerOf } = require('./request-body');

// A WEBSOCKET request: the messages of its body are sent one after the other, and the connection stays open for more until one
// of the two ends it.

const own = /^(?:host|connection|upgrade|content-length|content-type|accept-encoding|sec-websocket-(?:key|version|extensions|protocol))$/iu;

// The messages between the lines of three equal signs; `wait` tells how many answers have to come before a message goes out.
function readMessages(text = '') {
  const messages = []; let lines = [], wait = 0;
  const shut = () => { const value = lines.join('\n').trim(); lines = []; if (value) { messages.push({ text: value, wait }); wait = 0; } };
  for (const line of text.split(/\r?\n/u)) {
    const found = /^===\s*(wait-for-server)?\s*(?:\/\/.*|#.*)?$/u.exec(line);
    if (!found) { lines.push(line); continue; }
    shut(); if (found[1]) wait++;
  }
  shut();
  return messages;
}

// Answers when the connection has ended. `onOpen` gets what the caller can do with it meanwhile.
function converse({ address, headers, messages }, { connectionTimeout = 60000, secure, cookies, agent, signal, onHead, onOpen, onMessage } = {}) {
  return new Promise((resolve, reject) => {
    const protocols = (headerOf(headers, 'sec-websocket-protocol') ?? '').split(',').map(item => item.trim()).filter(Boolean), jar = cookies?.header(address), list = {};
    for (const [name, value] of headers) if (!own.test(name)) list[name] = list[name] === undefined ? value : [].concat(list[name], value);
    if (jar) list.Cookie = [list.Cookie, jar].filter(Boolean).join('; ');
    const socket = new WebSocket(address.href, protocols, { headers: list, followRedirects: false, handshakeTimeout: connectionTimeout, perMessageDeflate: false, agent, ...secure }), start = performance.now(), queue = [...messages];
    let opened = false, done = false, answers = 0, stopped = false, trouble;
    const end = (error, value) => { if (done) return; done = true; signal?.removeEventListener('abort', stop); if (error) reject(error); else resolve(value); };
    const stop = () => { stopped = true; if (opened) { socket.close(1000); setTimeout(() => socket.terminate(), 2000).unref?.(); } else { socket.terminate(); end(Error('The request was stopped')); } };
    const tell = (from, data, binary) => onMessage?.({ from, at: Date.now(), ...(binary ? { bytes: Buffer.from(data) } : { text: String(data) }) });
    const send = text => { if (socket.readyState !== WebSocket.OPEN) throw Error('The connection is closed'); socket.send(text); tell('client', text, false); };
    const next = () => { while (queue.length && queue[0].wait <= answers) { answers -= queue[0].wait; send(queue.shift().text); if (queue[0]?.wait) answers = 0; } };
    if (signal?.aborted) { stop(); return; } signal?.addEventListener('abort', stop, { once: true });
    socket.on('upgrade', response => {
      const raw = []; for (let at = 0; at < response.rawHeaders.length; at += 2) raw.push([response.rawHeaders[at], response.rawHeaders[at + 1]]);
      cookies?.store(address, raw.filter(item => item[0].toLowerCase() === 'set-cookie').map(item => item[1]));
      onHead?.({ status: response.statusCode, statusText: response.statusMessage || STATUS_CODES[response.statusCode], version: `HTTP/${response.httpVersion}`, headers: raw, href: address.href, redirects: [], sent: headers });
    });
    socket.on('open', () => { opened = true; onOpen?.({ send, close: () => socket.close(1000) }); next(); });
    socket.on('message', (data, binary) => { tell('server', data, binary); answers++; next(); });
    socket.on('unexpected-response', (request, response) => { response.resume(); end(Error(`${address.host} answered ${response.statusCode} ${response.statusMessage} and opened no WebSocket`)); socket.terminate(); });
    socket.on('error', error => { trouble = error; if (!opened) end(Error(({ ECONNREFUSED: `${address.host} refused the connection`, ENOTFOUND: `The host ${address.hostname} is not known` })[error.code] ?? `No WebSocket was opened: ${error.message}`, { cause: error })); });
    socket.on('close', (code, reason) => end(undefined, { code, reason: reason.toString('utf8'), stopped, time: performance.now() - start, ...(trouble && { error: trouble.message }) }));
  });
}

module.exports = { converse, readMessages };
