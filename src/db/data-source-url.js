'use strict';

// New Data Source from URL and from a file: the fields a new draft starts with. Only the connection fields are read; a
// password or another secret in the address is left out, and the caller is told so.
const DEFAULT_PORTS = { postgresql: 5432, mysql: 3306, mariadb: 3306, sqlserver: 1433, oracle: 1521, h2: 9092, hsqldb: 9001,
  derby: 1527, cockroach: 26257, firebird: 3050, clickhouse: 8123 };
const fail = message => Object.assign(new Error(message), { code: 'ROCKETBRAIN_DIALOG' });
const SECRET = /pass|pwd|token|secret|credential|apikey/iu;

// host[:port][/database] of an address, with the options after ? and an optional user before @.
function server(rest, port, separator = '/') {
  const [address, query = ''] = rest.split('?', 2);
  const at = address.lastIndexOf('@', address.indexOf(separator) < 0 ? undefined : address.indexOf(separator));
  const account = at < 0 ? '' : address.slice(0, at), place = at < 0 ? address : address.slice(at + 1);
  const match = /^(\[[0-9a-f:.]+\]|[^:/[\]\s,]+)(?::(\d{1,5}))?(?:\/([^\s]*))?$/iu.exec(place);
  if (!match) throw fail('Use an address with one host, an optional port and a database.');
  const options = new Map([...new URLSearchParams(query)].map(([key, value]) => [key.toLowerCase(), value]));
  const [user, secret] = account.split(':', 2).map(text => { try { return decodeURIComponent(text); } catch { return text; } });
  const number = match[2] ? Number(match[2]) : port;
  if (!(number >= 1 && number <= 65535)) throw fail('Use a port between 1 and 65535.');
  return { host: match[1].replace(/^\[|\]$/gu, ''), port: number, database: decodeURIComponent(match[3] ?? ''), user: user || options.get('user') || '',
    secret: Boolean(secret) || [...options.keys()].some(key => SECRET.test(key)) };
}

// The options SQL Server and Derby write after semicolons.
function properties(text) {
  return new Map(text.split(';').filter(Boolean).map(item => { const at = item.indexOf('='); return at < 0 ? [item.toLowerCase(), ''] : [item.slice(0, at).trim().toLowerCase(), item.slice(at + 1)]; }));
}
const pick = ({ host, port, database, user, secret }, more = {}) => ({ values: { host, port, ...database ? { database } : {}, ...user ? { user } : {}, ...more }, secret });

const readers = {
  postgresql: rest => pick(server(rest, DEFAULT_PORTS.postgresql)),
  cockroach: rest => pick(server(rest, DEFAULT_PORTS.cockroach)),
  mysql: rest => pick(server(rest, DEFAULT_PORTS.mysql)),
  mariadb: rest => pick(server(rest, DEFAULT_PORTS.mariadb)),
  clickhouse: rest => pick(server(rest, DEFAULT_PORTS.clickhouse)),
  firebird: rest => pick(server(rest, DEFAULT_PORTS.firebird)),
  sqlite: rest => ({ values: { file: rest.split('?', 1)[0] } }),
  duckdb: rest => ({ values: { file: rest.split('?', 1)[0] } }),
  sqlserver(rest) {
    const [address, ...more] = rest.split(';'), options = properties(more.join(';')), [place, instance] = address.split('\\', 2);
    const port = instance?.split(':')[1], found = server(instance === undefined ? place : `${place}${port ? ':' + port : ''}`, DEFAULT_PORTS.sqlserver);
    return pick({ ...found, database: options.get('databasename') ?? options.get('database') ?? '', user: options.get('user') ?? options.get('username') ?? '',
      secret: found.secret || [...options.keys()].some(key => SECRET.test(key)) }, instance ? { instance: instance.split(':')[0] } : {});
  },
  oracle(rest) {
    const match = /^(?:([^/@\s]+)(?:\/([^@\s]*))?)?@(?:\/\/)?([^:/\s]+)(?::(\d{1,5}))?([:/])([\w$#.-]+)$/u.exec(rest);
    if (!match) throw fail('Use jdbc:oracle:thin:@host:port:SID or jdbc:oracle:thin:@//host:port/service.');
    const service = match[5] === '/';
    return { values: { host: match[3], port: Number(match[4] ?? DEFAULT_PORTS.oracle), connectionType: service ? 'service' : 'sid', [service ? 'service' : 'sid']: match[6], ...match[1] ? { user: match[1] } : {} }, secret: Boolean(match[2]) };
  },
  h2(rest) {
    const [address, ...more] = rest.split(';'), secret = [...properties(more.join(';')).keys()].some(key => SECRET.test(key));
    const remote = /^tcp:\/\/(.+)$/iu.exec(address);
    if (remote) return { ...pick(server(remote[1], DEFAULT_PORTS.h2), { connectionType: 'remote' }), secret };
    if (/^(?:mem|ssl|zip):/iu.test(address)) throw fail('Only H2 servers and H2 files can be opened.');
    return { values: { connectionType: 'embedded', file: address.replace(/^file:/iu, '') }, secret };
  },
  hsqldb(rest) {
    const [address] = rest.split(';'), remote = /^hsql:\/\/(.+)$/iu.exec(address);
    if (remote) return pick(server(remote[1], DEFAULT_PORTS.hsqldb), { connectionType: 'remote' });
    if (!/^file:/iu.test(address)) throw fail('Only HSQLDB servers and HSQLDB files can be opened.');
    return { values: { connectionType: 'embedded', path: address.slice(5) } };
  },
  derby(rest) {
    const [address, ...more] = rest.split(';'), options = properties(more.join(';')), secret = [...options.keys()].some(key => SECRET.test(key));
    if (address.startsWith('//')) return pick({ ...server(address.slice(2), DEFAULT_PORTS.derby), user: options.get('user') ?? '', secret }, { connectionType: 'remote' });
    return { values: { connectionType: 'embedded', path: address.replace(/^directory:/iu, '') }, secret };
  }
};

// The beginnings of the addresses, the driver they belong to, and what is left for its reader.
const PREFIXES = [['jdbc:postgresql://', 'postgresql'], ['postgresql://', 'postgresql'], ['postgres://', 'postgresql'], ['jdbc:cockroachdb://', 'cockroach'],
  ['jdbc:mysql://', 'mysql'], ['mysql://', 'mysql'], ['jdbc:mariadb://', 'mariadb'], ['mariadb://', 'mariadb'], ['jdbc:sqlite:', 'sqlite'], ['jdbc:duckdb:', 'duckdb'],
  ['jdbc:sqlserver://', 'sqlserver'], ['jdbc:oracle:thin:', 'oracle'], ['jdbc:h2:', 'h2'], ['jdbc:hsqldb:', 'hsqldb'], ['jdbc:derby:', 'derby'],
  ['jdbc:firebirdsql://', 'firebird'], ['jdbc:firebird://', 'firebird'], ['jdbc:clickhouse://', 'clickhouse'], ['jdbc:clickhouse:http://', 'clickhouse'], ['jdbc:ch://', 'clickhouse'], ['jdbc:ch:http://', 'clickhouse']];

function readSourceUrl(engine, url) {
  const text = typeof url === 'string' ? url.trim() : '';
  if (!text || text.length > 2048 || /[\u0000-\u001f]/u.test(text)) throw fail('Enter the URL of a database.');
  const found = PREFIXES.filter(([start]) => text.toLowerCase().startsWith(start)).sort((left, right) => right[0].length - left[0].length)[0];
  // CockroachDB speaks the PostgreSQL protocol, so its address may carry that name.
  if (!found || found[1] !== engine && !(engine === 'cockroach' && found[1] === 'postgresql') && !(new Set([engine, found[1]]).size === 2 && ['mysql', 'mariadb'].includes(engine) && ['mysql', 'mariadb'].includes(found[1])))
    throw fail('This URL does not belong to the chosen driver.');
  const { values, secret = false } = readers[engine](text.slice(found[0].length));
  return { values, secret, name: sourceName(engine, values) };
}

const fileName = path => path.replace(/[\\/]+$/u, '').split(/[\\/]/u).at(-1);
function readSourceFile(engine, path) {
  const file = typeof path === 'string' ? path.trim() : '';
  if (!file || file.length > 4096 || /[\u0000-\u001f]/u.test(file)) throw fail('Enter the path of a database file.');
  const key = ['hsqldb', 'derby'].includes(engine) ? 'path' : 'file';
  if (!['sqlite', 'duckdb', 'h2', 'hsqldb', 'derby'].includes(engine)) throw fail('This driver does not open files.');
  const plain = engine === 'h2' ? file.replace(/\.(?:mv|h2)\.db$/iu, '') : engine === 'hsqldb' ? file.replace(/\.(?:script|properties|data)$/iu, '') : file;
  return { values: { ...['h2', 'hsqldb', 'derby'].includes(engine) ? { connectionType: 'embedded' } : {}, [key]: plain }, secret: false, name: fileName(file) };
}

// database@host, or the name of the file, as the originals name a new source.
function sourceName(engine, values) {
  const path = values.file ?? values.path;
  if (path !== undefined) return fileName(path) || 'database';
  return `${values.database ?? values.service ?? values.sid ?? ''}@${values.host}`;
}

module.exports = { PREFIXES, readSourceFile, readSourceUrl };
