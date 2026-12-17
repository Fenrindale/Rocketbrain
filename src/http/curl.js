'use strict';

const { formBody, graphBody, headerOf, paramOf } = require('./request-body');
const { createResolver } = require('./variables');

// A curl command as a request of a .http file, and the other way round.

// The words of a command line, for the shells of Linux and macOS; ^ at the end of a line is the one of Windows.
function wordsOf(text) {
  const words = []; let word, quote, at = 0; const source = text.replace(/\^\r?\n/gu, ' '), add = letter => { word = (word ?? '') + letter; };
  for (; at < source.length; at++) {
    const letter = source[at];
    if (quote === "$'") { if (letter === "'") quote = undefined; else if (letter === '\\') { const found = /^\\(?:u([\dA-Fa-f]{4})|x([\dA-Fa-f]{1,2})|([\s\S]))/u.exec(source.slice(at)); if (!found) { add(letter); continue; } at += found[0].length - 1; add(found[1] ?? found[2] ? String.fromCharCode(parseInt(found[1] ?? found[2], 16)) : { n: '\n', r: '\r', t: '\t' }[found[3]] ?? found[3]); } else add(letter); }
    else if (quote) { if (letter === quote) quote = undefined; else if (letter === '\\' && quote === '"' && /["\\$`\r\n]/u.test(source[at + 1] ?? '')) { at++; if (source[at] === '\r') at++; if (source[at] !== '\n') add(source[at]); } else add(letter); }
    else if (letter === '$' && source[at + 1] === "'") { quote = "$'"; word ??= ''; at++; }
    else if (letter === '"' || letter === "'") { quote = letter; word ??= ''; }
    else if (letter === '\\') { at++; if (source[at] === '\r') at++; if (source[at] !== undefined && source[at] !== '\n') add(source[at]); }
    else if (/\s/u.test(letter)) { if (word !== undefined) words.push(word); word = undefined; }
    else if (/[;&|]/u.test(letter) && word === undefined) break;
    else add(letter);
  }
  if (quote) throw Error('A quoted part of the command has no end'); if (word !== undefined) words.push(word);
  return words;
}

const WITH_VALUE = { X: 'request', H: 'header', u: 'user', d: 'data', F: 'form', b: 'cookie', A: 'user-agent', e: 'referer', m: 'max-time', o: 'output', x: 'proxy', c: 'cookie-jar', T: 'upload-file', E: 'cert', w: 'write-out', r: 'range', K: 'config', D: 'dump-header', U: 'proxy-user', y: 'speed-time', Y: 'speed-limit', z: 'time-cond', C: 'continue-at', P: 'ftp-port', t: 'telnet-option', Q: 'quote' };
const PLAIN = { G: 'get', I: 'head', L: 'location', k: 'insecure', s: 'silent', S: 'show-error', i: 'include', v: 'verbose', f: 'fail', g: 'globoff', j: 'junk-session-cookies', N: 'no-buffer', O: 'remote-name', n: 'netrc', 0: 'http1.0', 1: 'tlsv1', 2: 'sslv2', 3: 'sslv3', 4: 'ipv4', 6: 'ipv6', '#': 'progress-bar', a: 'append', l: 'list-only', p: 'proxytunnel', q: 'disable', R: 'remote-time' };
const LONG = new Set([...Object.values(WITH_VALUE), 'data-ascii', 'data-binary', 'data-raw', 'data-urlencode', 'form-string', 'json', 'url', 'url-query', 'connect-timeout', 'cacert', 'capath', 'key', 'cert-type', 'key-type', 'pass', 'resolve', 'connect-to', 'interface', 'retry', 'retry-delay', 'retry-max-time', 'max-redirs', 'noproxy', 'ciphers', 'limit-rate', 'unix-socket', 'oauth2-bearer', 'dns-servers', 'max-filesize', 'proxy-header', 'socks5', 'socks5-hostname', 'trace', 'trace-ascii', 'stderr']);

function optionsOf(words) {
  const options = [], rest = [...words];
  while (rest.length) {
    const word = rest.shift();
    if (/^--[^-]/u.test(word)) { const name = word.slice(2); options.push([name, LONG.has(name) ? rest.shift() ?? '' : true]); }
    else if (/^-[^-]/u.test(word)) { for (let at = 1; at < word.length; at++) { const letter = word[at]; if (Object.hasOwn(WITH_VALUE, letter)) { options.push([WITH_VALUE[letter], word.slice(at + 1) || (rest.shift() ?? '')]); break; } options.push([PLAIN[letter] ?? letter, true]); } }
    else if (word !== '--') options.push(['url', word]);
  }
  return options;
}

/** The request of a curl command. A name in double braces stays one; what a .http file has no words for is left out. */
function fromCurl(text) {
  const words = wordsOf(text.trim().replace(/^[$>]\s+/u, '')); if (!/(?:^|[\\/])curl(?:\.exe)?$/iu.test(words.shift() ?? '')) throw Error('This is no curl command');
  const headers = [], data = [], form = [], tags = [], lines = []; let method, url, get = false, head = false, user, digest = false;
  const has = name => headers.some(item => item[0].toLowerCase() === name), encode = value => encodeURIComponent(value).replace(/%20/gu, '+');
  for (const [name, value] of optionsOf(words)) {
    if (name === 'url') url ??= value; else if (name === 'request') method = value.toUpperCase(); else if (name === 'get') get = true; else if (name === 'head') head = true;
    else if (name === 'header') { const at = value.indexOf(':'); if (at > 0) headers.push([value.slice(0, at).trim(), value.slice(at + 1).trim()]); else if (value.endsWith(';')) headers.push([value.slice(0, -1).trim(), '']); }
    else if (name === 'user') user = value; else if (name === 'digest') digest = true; else if (name === 'oauth2-bearer') headers.push(['Authorization', `Bearer ${value}`]);
    else if (name === 'cookie') { if (value.includes('=')) headers.push(['Cookie', value]); } else if (name === 'user-agent') headers.push(['User-Agent', value]); else if (name === 'referer') headers.push(['Referer', value]);
    else if (name === 'data-raw') data.push({ text: value }); else if (['data', 'data-ascii', 'data-binary'].includes(name)) data.push(value.startsWith('@') ? { file: value.slice(1) } : { text: value });
    else if (name === 'json') { data.push(value.startsWith('@') ? { file: value.slice(1) } : { text: value, plain: true }); if (!has('content-type')) headers.push(['Content-Type', 'application/json']); if (!has('accept')) headers.push(['Accept', 'application/json']); }
    else if (name === 'data-urlencode') { const at = value.indexOf('='); data.push({ text: at < 0 ? encode(value) : `${at ? `${value.slice(0, at)}=` : ''}${encode(value.slice(at + 1))}` }); }
    else if (name === 'form' || name === 'form-string') form.push({ value, plain: name === 'form-string' });
    else if (name === 'max-time' && Number(value) > 0) tags.push(`# @timeout ${value} s`); else if (name === 'connect-timeout' && Number(value) > 0) tags.push(`# @connection-timeout ${value} s`);
  }
  if (!url) throw Error('The command names no address'); if (!/^[a-z][\w+.-]*:\/\//iu.test(url) && !url.startsWith('{{')) url = `http://${url}`;
  if (user !== undefined && !has('authorization')) { const at = user.indexOf(':'); headers.push(['Authorization', `${digest ? 'Digest' : 'Basic'} ${at < 0 ? user : user.slice(0, at)} ${at < 0 ? '' : user.slice(at + 1)}`.trimEnd()]); }
  if (get && data.length) { const more = data.map(item => item.text ?? '').filter(Boolean).join('&'); url += `${url.includes('?') ? '&' : '?'}${more}`; data.length = 0; }
  if (form.length) {
    const given = headers.find(item => item[0].toLowerCase() === 'content-type'), border = given && paramOf(given[1], 'boundary') || 'border'; if (!given) headers.push(['Content-Type', `multipart/form-data; boundary=${border}`]); else if (!paramOf(given[1], 'boundary')) given[1] += `; boundary=${border}`;
    for (const { value, plain } of form) {
      const at = value.indexOf('='), name = value.slice(0, at), [body, ...more] = plain ? [value.slice(at + 1)] : value.slice(at + 1).split(/;(?=\s*(?:type|filename)=)/u), field = key => more.map(item => item.trim()).find(item => item.startsWith(`${key}=`))?.slice(key.length + 1).replace(/^"|"$/gu, '');
      const file = !plain && /^[@<]/u.test(body) ? body.slice(1).replace(/^"|"$/gu, '') : undefined, shown = field('filename') ?? (file !== undefined && body.startsWith('@') ? file.split(/[\\/]/u).pop() : undefined);
      lines.push(`--${border}`, `Content-Disposition: form-data; name="${name}"${shown === undefined ? '' : `; filename="${shown}"`}`, ...field('type') ? [`Content-Type: ${field('type')}`] : [], '', file === undefined ? body : `< ${file}`);
    }
    lines.push(`--${border}--`);
  } else if (data.length) {
    if (!has('content-type')) headers.push(['Content-Type', 'application/x-www-form-urlencoded']);
    // Files stand on lines of their own; texts are one parameter after another.
    for (const item of data) if (item.file !== undefined) lines.push(`< ${item.file}`); else if (lines.length && !lines.at(-1).startsWith('< ') && !item.plain) lines[lines.length - 1] += `&${item.text}`; else lines.push(item.text);
  }
  method ??= head ? 'HEAD' : lines.length ? 'POST' : 'GET';
  return [...tags, `${method} ${url}`, ...headers.map(([name, value]) => `${name}: ${value}`), ...lines.length ? ['', ...lines] : []].join('\n');
}

const quote = text => /["\\$`!]/u.test(text) ? `'${text.replaceAll("'", "'\\''")}'` : `"${text}"`;
/** A request as a curl command, with the values of its variables; a name without a value stays in its braces. */
function toCurl(request, { file, environment = {}, global = {}, places, env } = {}) {
  if (['WEBSOCKET', 'GRPC'].includes(request.method) || /^(?:wss?|grpcs?):/iu.test(request.url.text)) throw Error('Only HTTP requests can be written for cURL.');
  const resolver = createResolver({ scopes: { environment, global, file: Object.fromEntries((file?.variables ?? []).map(item => [item.name, item.value])) }, places, env }), put = text => resolver.text(text, 'curl');
  const address = put(request.url.text), headers = request.headers.filter(item => item.name && !item.plain).map(item => [item.name, put(item.value)]), type = headerOf(headers, 'content-type') ?? '', border = paramOf(type, 'boundary'), parts = (request.body?.parts ?? []).map(part => part.file === undefined ? put(part.text) : `\u0000${put(part.file)}\u0000`);
  const words = [`curl -X ${request.method === 'GRAPHQL' ? 'POST' : request.method || 'GET'}${request.options.redirect ? ' --location' : ''} ${quote(/^[a-z][\w+.-]*:\/\//iu.test(address) ? address : `http://${address}`)}`]; let data = [];
  const basic = /^(basic|digest)\s+(\S+)[\s:]+(\S.*)$/iu.exec(headerOf(headers, 'authorization') ?? '');
  if (/^multipart\/form-data/iu.test(type) && border) {
    for (const piece of parts.join('\n').split(`--${border}`).slice(1)) {
      if (piece.startsWith('--')) break; const [head, ...body] = piece.replace(/^\r?\n/u, '').split(/\r?\n\r?\n/u), value = body.join('\n\n').replace(/\r?\n$/u, ''), name = /\bname="?([^";\r\n]*)"?/iu.exec(head)?.[1] ?? '', own = /\bfilename="?([^";\r\n]*)"?/iu.exec(head)?.[1], kind = /^content-type:\s*(.+)$/imu.exec(head)?.[1], from = /^\u0000(.*)\u0000$/su.exec(value)?.[1];
      data.push(`-F ${quote(`${name}=${from === undefined ? value : `${own === undefined ? '<' : '@'}${from}`}${own === undefined || from !== undefined && from.split(/[\\/]/u).pop() === own ? '' : `;filename=${own}`}${kind ? `;type=${kind.trim()}` : ''}`)}`);
    }
  } else if (request.method === 'GRAPHQL') { if (!type) headers.push(['Content-Type', 'application/json']); data = [`-d ${quote(Buffer.from(graphBody(parts.join('\n'))).toString('utf8'))}`]; }
  else if (/^application\/x-www-form-urlencoded/iu.test(type) && !parts.some(part => part.includes('\u0000'))) data = [`-d ${quote(formBody(parts.join('\n')))}`];
  else data = parts.map(part => { const from = /^\u0000(.*)\u0000$/su.exec(part)?.[1]; return from === undefined ? `-d ${quote(part)}` : `--data-binary ${quote(`@${from}`)}`; });
  for (const [name, value] of headers) if (/^authorization$/iu.test(name) && basic) words.push(`--${basic[1].toLowerCase()} --user ${quote(`${basic[2]}:${basic[3]}`)}`); else if (!(data[0]?.startsWith('-F') && /^content-type$/iu.test(name))) words.push(`-H ${quote(`${name}: ${value}`)}`);
  return [...words, ...data].join(' \\\n    ');
}

module.exports = { fromCurl, toCurl };
