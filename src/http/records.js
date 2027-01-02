'use strict';

// What a project keeps of its requests in .idea/httpRequests: the cookies of the servers, the last requests and their responses.
const FOLDER = '.idea/httpRequests', COOKIES = 'http-client.cookies', LOG = 'http-requests-log.http', MOST_COOKIES = 300, MOST_REQUESTS = 50;
const HEAD = '# domain\tpath\tname\tvalue\tdate';

// One cookie a line; -1 in place of the date keeps it for good.
function parseCookies(text) {
  const cookies = [];
  for (const line of text.split(/\r?\n/u)) {
    if (!line.trim() || line.startsWith('#')) continue;
    const parts = line.includes('\t') ? line.split('\t') : /^(\S+)\s+(\S+)\s+(\S+)\s+(\S*)\s+(.+)$/u.exec(line)?.slice(1); if (!parts || parts.length < 5) continue;
    const [domain, path, name, value] = parts, date = parts.slice(4).join(' ').trim(), expires = date === '-1' ? Infinity : Date.parse(date.replace(/ [A-Z]{3,4} (\d{4})$/u, ' $1'));
    if (domain && name && !Number.isNaN(expires)) cookies.push({ domain, path: path || '/', name, value, expires });
  }
  return cookies;
}
const cookieText = cookies => `${[HEAD, ...cookies.map(item => [item.domain, item.path, item.name, item.value, item.expires === Infinity ? '-1' : new Date(item.expires).toUTCString()].join('\t'))].join('\n')}\n`;

const inDomain = (host, domain) => domain.startsWith('.') ? host === domain.slice(1) || host.endsWith(domain) : host === domain;
const inPath = (path, scope) => path === scope || path.startsWith(scope) && (scope.endsWith('/') || path[scope.length] === '/');
const address = /^(?:[\d.]+|[\da-f:]*:[\da-f:.]*)$/iu;

// The cookies for a run of requests. `now` gives the time.
function createCookies(text = '', now = Date.now) {
  let cookies = parseCookies(text), changed = false;
  const live = () => cookies.filter(item => item.expires > now());
  return {
    header({ hostname, path }) {
      const host = hostname.toLowerCase(), way = path.split('?')[0], found = live().filter(item => inDomain(host, item.domain.toLowerCase()) && inPath(way, item.path)).sort((a, b) => b.path.length - a.path.length);
      return found.map(item => `${item.name}=${item.value}`).join('; ') || undefined;
    },
    store({ hostname, path }, lines) {
      const host = hostname.toLowerCase();
      for (const line of lines) {
        const [pair, ...rest] = line.split(';'), gap = pair.indexOf('='); if (gap < 1 || /[\t\r\n]/u.test(line)) continue;
        const fields = Object.fromEntries(rest.map(item => { const at = item.indexOf('='); return at < 0 ? [item.trim().toLowerCase(), ''] : [item.slice(0, at).trim().toLowerCase(), item.slice(at + 1).trim()]; }));
        const name = pair.slice(0, gap).trim(), value = pair.slice(gap + 1).trim(), given = fields.domain?.replace(/^\./u, '').toLowerCase();
        // A server speaks for itself and for the hosts below a name of its own, not for a whole ending such as "com".
        if (given && given !== host && (!given.includes('.') || address.test(host) || !host.endsWith(`.${given}`))) continue;
        const domain = given && !address.test(host) && given.includes('.') ? `.${given}` : host, way = path.split('?')[0], scope = fields.path?.startsWith('/') ? fields.path : way.slice(0, Math.max(1, way.lastIndexOf('/')));
        const seconds = /^-?\d+$/u.test(fields['max-age'] ?? '') ? Number(fields['max-age']) : undefined, date = seconds !== undefined ? now() + seconds * 1000 : fields.expires ? Date.parse(fields.expires.replace(/-/gu, ' ')) : Infinity;
        const expires = Number.isNaN(date) ? Infinity : date; cookies = cookies.filter(item => !(item.domain === domain && item.path === scope && item.name === name)); changed = true;
        if (expires > now()) cookies.push({ domain, path: scope, name, value, expires });
      }
      if (cookies.length > MOST_COOKIES) cookies = live().slice(-MOST_COOKIES);
    },
    text: () => cookieText(live()), get changed() { return changed; }, list: live,
  };
}

const two = value => String(value).padStart(2, '0');
// The name of a response file tells when the answer came and what it was.
const stamp = date => `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}T${two(date.getHours())}${two(date.getMinutes())}${two(date.getSeconds())}`;
const responseName = (date, status, extension, again = 0) => `${stamp(date)}${again ? `-${again}` : ''}.${status}.${extension}`;
const isResponse = name => /^\d{4}-\d\d-\d\dT\d{6}(?:-\d+)?\.\d{3}\.[\w-]+$/u.test(name);

// The requests of the log as texts, the newest first.
const logEntries = text => text.split(/^###[^\n]*(?:\n|$)/mu).map(item => item.trim()).filter(Boolean);
const addToLog = (text, entry, most = MOST_REQUESTS) => `${[entry.trim(), ...logEntries(text.replace(/\r\n/gu, '\n'))].slice(0, most).join('\n\n###\n\n')}\n\n###\n`;
// A request as it was sent, with the name of its response file.
function logEntry({ method, href, headers, body, version }, response) {
  const lines = [`${method} ${href}${version ? ` ${version}` : ''}`, ...headers.map(([name, value]) => `${name}: ${value}`)]; if (body) lines.push('', body.replace(/\s+$/u, '')); if (response) lines.push('', `<> ${response}`); return lines.join('\n');
}

module.exports = { COOKIES, FOLDER, LOG, MOST_REQUESTS, addToLog, createCookies, isResponse, logEntries, logEntry, parseCookies, responseName };
