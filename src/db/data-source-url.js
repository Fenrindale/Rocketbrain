'use strict';

// New Data Source from URL and from a file: the fields a new draft starts with. Only the connection fields are read; a
// password or another secret in the address is left out, and the caller is told so.
const { isIP } = require('node:net');
const { basename, dirname } = require('node:path');
const { readPostgresOptions } = require('./postgresql-url-options');
const { urlHost } = require('./server-host');

// Both keep a database in files with its name: H2 in shop.mv.db, HSQLDB in shop.script and others beside it.
const h2File = file => /\.(?:mv|h2)\.db$/iu.test(file) ? file : file + '.mv.db';
const hsqldbFiles = file => ({ path: dirname(file), database: basename(file) });

const DEFAULT_PORTS = { postgresql: 5432, mysql: 3306, mariadb: 3306, sqlserver: 1433, oracle: 1521, h2: 9092, hsqldb: 9001,
  derby: 1527, cockroach: 26257, firebird: 3050, clickhouse: 8123 };
const fail = message => Object.assign(new Error(message), { code: 'ROCKETBRAIN_DIALOG' });
const SECRET = /pass|pwd|token|secret|credential|apikey/iu;

// host[:port][/database] of an address, with the options after ? and an optional user before @.
function server(rest, port, separator = '/') {
  const [address, query = ''] = rest.split('?', 2);
  const at = address.lastIndexOf('@', address.indexOf(separator) < 0 ? undefined : address.indexOf(separator));
  const account = at < 0 ? '' : address.slice(0, at), place = at < 0 ? address : address.slice(at + 1);
  const match = /^(\[[0-9a-f:.]+\]|[^:/[\]\s,]+)(?::(\d{1,5}))?(?:\/(.*))?$/iu.exec(place);
  if (!match) throw fail('Use an address with one host, an optional port and a database.');
  const options = new Map([...new URLSearchParams(query)].map(([key, value]) => [key.toLowerCase(), value]));
  const [user, secret] = account.split(':', 2).map(text => { try { return decodeURIComponent(text); } catch { return text; } });
  const number = match[2] ? Number(match[2]) : port;
  if (!(number >= 1 && number <= 65535)) throw fail('Use a port between 1 and 65535.');
  let database;
  try { database = decodeURIComponent(match[3] ?? ''); } catch { throw fail('Write a percent sign in the name of the database as %25.'); }
  return { host: match[1].replace(/^\[|\]$/gu, ''), port: number, database, user: user || options.get('user') || '',
    secret: Boolean(secret) || [...options.keys()].some(key => SECRET.test(key)) };
}

/**
 * The options of a PostgreSQL address. The two that say who connects have fields of their own. One that is not known, or not allowed, is an
 * error that names it.
 */
function options(rest) {
  const query = new URLSearchParams(rest.split('?').slice(1).join('?'));
  for (const name of [...query.keys()]) if (/^(?:user|password)$/iu.test(name)) query.delete(name);
  return { query: String(query), ...readPostgresOptions(String(query)) };
}
function postgresAddress(rest) {
  const found = server(rest, DEFAULT_PORTS.postgresql), { query } = options(rest);
  if (!query) return pick(found);
  // With URL only the window reads host, port and database from the URL.
  return { secret: found.secret, name: sourceName('postgresql', found), values: { connectionType: 'url-only', ...found.user && { user: found.user },
    jdbcUrl: `jdbc:postgresql://${urlHost(found.host)}:${found.port}/${encodeURIComponent(found.database)}?${query}` } };
}
// CockroachDB has fields for how the server is checked and for the schema, and no URL that could keep more.
function cockroachAddress(rest) {
  const { tls, ca, schema, driver } = options(rest);
  if (driver.length) throw fail(`CockroachDB does not keep the option ${driver[0][0]} of the URL. Remove it.`);
  return pick(server(rest, DEFAULT_PORTS.cockroach), { ...tls && { tlsMode: tls }, ...ca && { ca }, ...schema && { schema } });
}

// Firebird takes what stands between the slash and "?" as it is: a path may hold blanks, letters of any language and a percent sign.
function firebirdAddress(rest) {
  const at = rest.indexOf('?'), address = at < 0 ? rest : rest.slice(0, at), query = at < 0 ? '' : rest.slice(at + 1), slash = address.indexOf('/');
  // The user has a field, a secret is told by server(), and texts are always sent as UTF-8. No field keeps another option.
  const lost = [...new URLSearchParams(query)].find(([key, value]) => !/^(?:user(?:_?name)?|password)$/iu.test(key) && !SECRET.test(key) && !(/^(?:encoding|lc_ctype)$/iu.test(key) && /^utf-?8$/iu.test(value)));
  if (lost) throw fail(`A Firebird data source does not keep the option ${lost[0].slice(0, 60)} of the URL. Remove it.`);
  return pick({ ...server((slash < 0 ? address : address.slice(0, slash)) + (query && '?' + query), DEFAULT_PORTS.firebird), database: slash < 0 ? '' : address.slice(slash + 1) });
}

/** The options that ask for a protected connection. One of these is never lost without a word. The others only tune the driver. */
const protections = rest => [...new URLSearchParams(rest.split('?').slice(1).join('?'))]
  .filter(([name, value]) => /ssl|tls|certificate|truststore|keystore/iu.test(name) && !/^(?:false|none|disabled?|preferred)$/iu.test(value));
const unencrypted = (engine, name) => fail(`A ${engine} data source cannot keep the option ${name.slice(0, 60)} of the URL: its connection is not encrypted. Remove the option to go on without.`);
// The window has a connection to MySQL and MariaDB that is checked to the end, or one without encryption, and nothing between the two.
function mysqlAddress(engine, rest) {
  const isMode = name => /^ssl-?mode$/iu.test(name), isChecked = ([name, value]) => isMode(name) && /^verify[-_](?:identity|full)$/iu.test(value);
  const found = server(rest, DEFAULT_PORTS[engine]), asked = protections(rest), lost = asked.find(option => !isChecked(option));
  if (lost) throw fail(`A ${engine === 'mysql' ? 'MySQL' : 'MariaDB'} data source cannot keep the option ${(isMode(lost[0]) ? lost.join('=') : lost[0]).slice(0, 60)} of the URL. Remove it, and choose TLS on the SSH/SSL page.`);
  return pick(found, asked.length ? { tls: { mode: 'verify', serverName: isIP(found.host) ? '' : found.host } } : {});
}
function clickhouseAddress(rest) {
  const [lost] = protections(rest);
  if (lost) throw unencrypted('ClickHouse', lost[0]);
  return pick(server(rest, DEFAULT_PORTS.clickhouse));
}

/** The properties of SQL Server: a value that is more than a plain word stands in braces there, and a closing one in it is written twice. */
const sqlServerProperties = text => new Map([...text.matchAll(/([^=;]+)=(?:\{((?:[^}]|\}\})*)\}|([^;]*))/gu)].map(([, name, inBraces, plain]) =>
  [name.trim().toLowerCase(), inBraces?.replaceAll('}}', '}') ?? plain]));
// The options Derby and H2 write after semicolons.
function properties(text) {
  return new Map(text.split(';').filter(Boolean).map(item => { const at = item.indexOf('='); return at < 0 ? [item.toLowerCase(), ''] : [item.slice(0, at).trim().toLowerCase(), item.slice(at + 1)]; }));
}
const pick = ({ host, port, database, user, secret }, more = {}) => ({ values: { host, port, ...database ? { database } : {}, ...user ? { user } : {}, ...more }, secret });

const readers = {
  postgresql: postgresAddress,
  cockroach: cockroachAddress,
  mysql: rest => mysqlAddress('mysql', rest),
  mariadb: rest => mysqlAddress('mariadb', rest),
  clickhouse: clickhouseAddress,
  firebird: firebirdAddress,
  sqlite: rest => ({ values: { file: rest.split('?', 1)[0] } }),
  duckdb: rest => ({ values: { file: rest.split('?', 1)[0] } }),
  sqlserver(rest) {
    const [address, ...more] = rest.split(';'), options = sqlServerProperties(more.join(';')), [place, instance] = address.split('\\', 2);
    const port = instance?.split(':')[1], found = server(instance === undefined ? place : `${place}${port ? ':' + port : ''}`, DEFAULT_PORTS.sqlserver);
    return pick({ ...found, database: options.get('databasename') ?? options.get('database') ?? '', user: options.get('user') ?? options.get('username') ?? '',
      secret: found.secret || [...options.keys()].some(key => SECRET.test(key)) },
      { ...instance && { instance: instance.split(':')[0] }, ...options.get('trustservercertificate')?.toLowerCase() === 'true' && { trustServerCertificate: true } });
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
    const file = address.replace(/^file:/iu, '');
    return { values: { connectionType: 'embedded', file: h2File(file) }, secret, name: fileName(file) };
  },
  hsqldb(rest) {
    const [address] = rest.split(';'), remote = /^hsql:\/\/(.+)$/iu.exec(address);
    if (remote) return pick(server(remote[1], DEFAULT_PORTS.hsqldb), { connectionType: 'remote' });
    if (!/^file:/iu.test(address)) throw fail('Only HSQLDB servers and HSQLDB files can be opened.');
    return { values: { connectionType: 'embedded', ...hsqldbFiles(address.slice(5)) }, name: fileName(address.slice(5)) };
  },
  derby(rest) {
    const [address, ...more] = rest.split(';'), options = properties(more.join(';')), secret = [...options.keys()].some(key => SECRET.test(key));
    if (!/^(?:off)?$/iu.test(options.get('ssl') ?? '')) throw unencrypted('Derby', 'ssl');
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
  const { values, secret = false, name } = readers[engine](text.slice(found[0].length));
  return { values, secret, name: name ?? sourceName(engine, values) };
}

const fileName = path => path.replace(/[\\/]+$/u, '').split(/[\\/]/u).at(-1);
function readSourceFile(engine, path) {
  const file = typeof path === 'string' ? path.trim() : '';
  if (!file || file.length > 4096 || /[\u0000-\u001f]/u.test(file)) throw fail('Enter the path of a database file.');
  if (!['sqlite', 'duckdb', 'h2', 'hsqldb', 'derby'].includes(engine)) throw fail('This driver does not open files.');
  const embedded = engine === 'h2' ? { file: h2File(file) } : engine === 'hsqldb' ? hsqldbFiles(file.replace(/\.(?:script|properties|data)$/iu, '')) : engine === 'derby' ? { path: file } : undefined;
  return { values: embedded ? { connectionType: 'embedded', ...embedded } : { file }, secret: false, name: fileName(file) };
}

// database@host, or the name of the file, as the originals name a new source.
function sourceName(engine, values) {
  const path = values.file ?? values.path;
  if (path !== undefined) return fileName(path) || 'database';
  return `${values.database ?? values.service ?? values.sid ?? ''}@${values.host}`;
}

module.exports = { PREFIXES, readSourceFile, readSourceUrl };
