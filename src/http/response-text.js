'use strict';

const { headerOf, mimeOf, paramOf } = require('./request-body');

// What an answer is and how its text is laid out to be read.

const images = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/bmp': 'bmp', 'image/x-icon': 'ico', 'image/vnd.microsoft.icon': 'ico', 'image/svg+xml': 'svg' };
const texts = { 'text/css': ['css', 'css'], 'text/csv': ['csv', 'plaintext'], 'text/markdown': ['md', 'markdown'], 'text/yaml': ['yaml', 'yaml'], 'application/yaml': ['yaml', 'yaml'], 'application/x-yaml': ['yaml', 'yaml'], 'application/graphql': ['graphql', 'plaintext'], 'application/sql': ['sql', 'sql'] };
const files = { 'application/pdf': 'pdf', 'application/zip': 'zip', 'application/gzip': 'gz', 'application/java-archive': 'jar' };
const streams = new Set(['text/event-stream', 'application/x-ndjson', 'application/ndjson', 'application/stream+json']);

// `bytes` may be the beginning only: it tells a text from other content when the server names no kind.
function kindOf(headers, bytes) {
  const type = mimeOf(headerOf(headers, 'content-type')), named = /filename\*?=(?:UTF-8'')?"?[^";]*\.([\w-]{1,10})"?\s*(?:;|$)/iu.exec(headerOf(headers, 'content-disposition') ?? '')?.[1]?.toLowerCase(), end = (kind, extension, language) => ({ kind, extension: named ?? extension, ...(language && { language }) });
  if (images[type]) return end('image', images[type]);
  if (type === 'application/json' || type.endsWith('+json') && !streams.has(type) || type === 'text/json') return end('json', 'json', 'json');
  if (type === 'text/html' || type === 'application/xhtml+xml') return end('html', 'html', 'html');
  if (type === 'application/xml' || type === 'text/xml' || type.endsWith('+xml')) return end('xml', 'xml', 'xml');
  if (type === 'application/javascript' || type === 'text/javascript' || type === 'application/ecmascript') return end('text', 'js', 'javascript');
  if (streams.has(type)) return { ...end('text', 'txt', 'plaintext'), stream: true };
  if (texts[type]) return end('text', ...texts[type]);
  if (type.startsWith('text/') || type === 'application/x-www-form-urlencoded') return end('text', 'txt', 'plaintext');
  if (files[type]) return end('binary', files[type]);
  if (type && type !== 'application/octet-stream' || bytes?.includes(0)) return end('binary', 'bin');
  const start = bytes?.subarray(0, 4096).toString('utf8') ?? ''; if (start.includes('�') && bytes.length > 4096 === false) return end('binary', 'bin');
  return !type && /^\s*[[{]/u.test(start) && isJson(bytes.toString('utf8')) ? end('json', 'json', 'json') : type ? end('binary', 'bin') : end('text', 'txt', 'plaintext');
}
const isJson = text => { try { JSON.parse(text); return true; } catch { return false; } };

// The text of an answer in the letters it names; a sign at its start names them too.
function readText(bytes, headers) {
  const marked = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? 'utf-8' : bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : undefined;
  const inside = /^\s*<(?:\?xml[^>]*encoding=["']([\w-]+)|[^]{0,1024}?<meta[^>]*charset=["']?([\w-]+))/iu.exec(bytes.subarray(0, 1200).toString('latin1'));
  for (const name of [marked, paramOf(headerOf(headers, 'content-type'), 'charset'), inside?.[1] ?? inside?.[2], 'utf-8']) if (name) { try { return new TextDecoder(name).decode(bytes); } catch { /* An unknown name. */ } }
  return bytes.toString('latin1');
}

// JSON laid out by its signs, so numbers and texts stay as the server wrote them.
function layOutJson(text) {
  if (!isJson(text)) return text;
  const out = []; let depth = 0; const line = () => `\n${'  '.repeat(depth)}`;
  for (const [token] of text.matchAll(/"(?:\\.|[^"\\])*"|[[\]{}:,]|[^\s"[\]{}:,]+/gu)) {
    const last = out.at(-1);
    if (token === '{' || token === '[') { out.push(token); depth++; out.push(line()); }
    else if (token === '}' || token === ']') { depth--; if (/^\n/u.test(last) && /^[[{]$/u.test(out.at(-2))) out.pop(); else out.push(line()); out.push(token); }
    else if (token === ',') out.push(token, line()); else if (token === ':') out.push(': '); else out.push(token);
  }
  return out.join('');
}

// XML with an element a line; an element that holds only a text stays on its line.
function layOutXml(text) {
  const tokens = text.match(/<!--[^]*?-->|<!\[CDATA\[[^]*?\]\]>|<\?[^]*?\?>|<![^>[]*(?:\[[^]*?\]\s*)?>|<(?:"[^"]*"|'[^']*'|[^>"'])*>|[^<]+/gu); if (!tokens || tokens.join('') !== text) return text;
  const lines = []; let depth = 0; const put = value => lines.push(`${'    '.repeat(Math.max(0, depth))}${value}`);
  for (let at = 0; at < tokens.length; at++) {
    const token = tokens[at];
    if (!token.trim()) continue;
    if (/^<\/[^]/u.test(token)) { depth--; put(token); continue; }
    if (/^<[^!?/]/u.test(token) && !token.endsWith('/>')) {
      const next = tokens[at + 1], end = tokens[at + 2];
      if (next?.startsWith('</')) { put(token + next); at++; continue; }
      if (end?.startsWith('</') && next && (!next.startsWith('<') || next.startsWith('<![CDATA['))) { put(token + next + end); at += 2; continue; }
      put(token); depth++; continue;
    }
    put(token.startsWith('<') ? token : token.trim());
  }
  return lines.join('\n');
}

const layOut = (kind, text) => kind === 'json' ? layOutJson(text) : kind === 'xml' ? layOutXml(text) : text;

module.exports = { kindOf, layOut, layOutJson, layOutXml, readText };
