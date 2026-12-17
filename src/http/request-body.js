'use strict';

// The address and the body of a request as they go over the wire: values in their places, parameters encoded, files read.

const percent = /%[\dA-Fa-f]{2}/gu;
// Encodes a text but leaves what is encoded already.
const encodePart = (text, keep = '') => { let out = '', at = 0; for (const found of text.matchAll(percent)) { out += encodePlain(text.slice(at, found.index), keep) + found[0]; at = found.index + 3; } return out + encodePlain(text.slice(at), keep); };
const encodePlain = (text, keep) => [...text.toWellFormed()].map(letter => keep.includes(letter) ? letter : encodeURIComponent(letter)).join('');
const bytesOf = text => Buffer.from(text, 'utf8').toString('latin1');

// `text` is the address with its values; a request that names only a path takes the host from its Host header.
function readAddress(text, { encode = true, host, scheme = 'http' } = {}) {
  let full = text.trim(); if (!full) throw Error('The request has no address');
  if (full.startsWith('/') && !full.startsWith('//')) { if (!host) throw Error('Name the host in the address or in a Host header'); full = `${scheme}://${host}${full}`; }
  if (!/^[a-z][a-z\d+.-]*:\/\//iu.test(full)) full = `${scheme}://${full.replace(/^\/\//u, '')}`;
  const [, protocol, rest] = /^([a-z][a-z\d+.-]*):\/\/(.*)$/iu.exec(full) ?? [], end = rest.search(/[/?#]/u), place = end < 0 ? rest : rest.slice(0, end), tail = end < 0 ? '' : rest.slice(end);
  let parsed; try { parsed = new URL(`${protocol.toLowerCase().replace(/^ws/u, 'http')}://${place}`); } catch { throw Error(`"${full}" is no address`); }
  if (!parsed.hostname) throw Error(`"${full}" has no host`);
  const ask = tail.indexOf('?'), hash = tail.indexOf('#'), before = (ask >= 0 && (hash < 0 || ask < hash) ? tail.slice(0, ask) : hash < 0 ? tail : tail.slice(0, hash)) || '/', query = ask >= 0 && (hash < 0 || ask < hash) ? tail.slice(ask + 1) : undefined;
  const coded = query === undefined ? '' : `?${encode ? query.split('&').map(part => { const at = part.indexOf('='); return at < 0 ? encodePart(part, '+') : `${encodePart(part.slice(0, at), '+')}=${encodePart(part.slice(at + 1), '+')}`; }).join('&') : query.replace(/\s/gu, '%20')}`;
  const way = encode ? encodePart(before, "/:@!$&'()*+,;=") : before.replace(/\s/gu, '%20'), name = protocol.toLowerCase();
  return { protocol: name, hostname: parsed.hostname.replace(/^\[|\]$/gu, ''), host: parsed.host, port: Number(parsed.port) || (['https', 'wss', 'grpcs'].includes(name) ? 443 : 80), path: bytesOf(way + coded), origin: `${name}://${parsed.host}`,
    href: `${name}://${parsed.host}${way}${coded}`, ...(parsed.username && { user: decodeURIComponent(parsed.username), password: decodeURIComponent(parsed.password) }) };
}

const headerOf = (headers, name) => headers.find(item => item[0].toLowerCase() === name.toLowerCase())?.[1];
const mimeOf = value => (value ?? '').split(';')[0].trim().toLowerCase();
const paramOf = (value, name) => { const found = new RegExp(`;\\s*${name}\\s*=\\s*(?:"([^"]*)"|([^;\\s]*))`, 'iu').exec(value ?? ''); return found ? found[1] ?? found[2] : undefined; };
const codings = { 'iso-8859-1': 'latin1', latin1: 'latin1', 'us-ascii': 'latin1', 'utf-16le': 'utf16le' };

// `name = value &` over several lines; % before a sign of the form takes away its meaning.
function formBody(text) {
  const parts = []; let part = '';
  for (let at = 0; at < text.length; at++) {
    if (text[at] === '%' && '%&=+'.includes(text[at + 1] ?? ' ')) { part += `%${text.charCodeAt(at + 1).toString(16).toUpperCase()}`; at++; }
    else if (text[at] === '&') { parts.push(part); part = ''; } else part += text[at];
  }
  parts.push(part);
  return parts.map(item => { const at = item.indexOf('='), code = value => encodePart(value.trim().replace(/\r?\n/gu, ' '), '+').replace(/%20/gu, '+'); return at < 0 ? code(item) : `${code(item.slice(0, at))}=${code(item.slice(at + 1))}`; }).filter(Boolean).join('&');
}
function graphBody(text) {
  for (const found of text.matchAll(/^[ \t]*\{/gmu)) {
    let variables; try { variables = JSON.parse(text.slice(found.index)); } catch { continue; }
    const query = text.slice(0, found.index).trim(); return query ? JSON.stringify({ query, variables }) : text;
  }
  return JSON.stringify({ query: text.trim() });
}

// `parts` hold texts and files in turn; `read(path)` gives the bytes of a file. Answers the bytes and the headers they need.
async function buildBody(parts, { headers = [], method = 'GET', encode = true, resolve = value => value, read }) {
  const given = headerOf(headers, 'content-type'), kind = mimeOf(given), coding = codings[(paramOf(given, 'charset') ?? '').toLowerCase()] ?? 'utf8', added = [];
  if (!parts?.length) return { bytes: undefined, added };
  const texts = parts.map((part, index) => part.text === undefined ? undefined : resolve(part.text.replace(/\r\n?/gu, '\n'), `body${index}`)), only = texts.every(text => text !== undefined);
  if (method === 'GRAPHQL') { if (!given) added.push(['Content-Type', 'application/json']); if (only) return { bytes: Buffer.from(graphBody(texts.join('\n')), 'utf8'), added }; }
  if (only && kind === 'application/x-www-form-urlencoded') return { bytes: Buffer.from(encode ? formBody(texts.join('\n')) : texts.join('\n').replace(/\n/gu, ''), coding), added };
  const several = kind.startsWith('multipart/'), gap = several ? '\r\n' : '\n', chunks = [];
  for (const [index, part] of parts.entries()) {
    if (index) chunks.push(Buffer.from(gap));
    if (part.text === undefined) { chunks.push(await read(resolve(part.file, `file${index}`))); continue; }
    let text = texts[index];
    if (several) {
      // A comment may stand before the content of a part.
      const lines = text.split('\n'); let open = false; text = lines.filter(line => { if (line.startsWith('--')) open = false; else if (!line.trim()) open = true; else if (open && /^(?:\/\/|#)/u.test(line)) return false; else if (open) open = false; return true; }).join('\r\n');
    }
    chunks.push(Buffer.from(text, coding));
  }
  if (several && !paramOf(given, 'boundary')) { const first = /^--(\S+)/u.exec(texts[0] ?? ''); if (first) added.push(['Content-Type', `${given.trim()}; boundary=${first[1]}`]); }
  if (several) chunks.push(Buffer.from('\r\n'));
  return { bytes: Buffer.concat(chunks), added };
}

// `Basic name password` and `Digest name password` are written plainly in a request file.
function readAuthorization(value) {
  const found = /^(Basic|Digest)\s+(\S+)\s+(.+)$/iu.exec((value ?? '').trim()); if (!found || /^Digest$/iu.test(found[1]) && /=/u.test(found[2])) return undefined;
  const [, kind, user, password] = found; return { kind: kind.toLowerCase(), user: user.replace(/^"(.*)"$/u, '$1'), password: password.replace(/^"(.*)"$/u, '$1') };
}

module.exports = { buildBody, bytesOf, formBody, graphBody, headerOf, mimeOf, paramOf, readAddress, readAuthorization };
