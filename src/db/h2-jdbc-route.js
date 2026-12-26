'use strict';

const path = require('node:path');
const { thisComputer, serverHost, urlHost, serverPort, serverDatabase } = require('./server-host');

const { connectionValidationError } = require('./connection-test-diagnostics');
const fail = message => connectionValidationError('ROCKETBRAIN_H2_ROUTE', message);
const validId = value => typeof value === 'string' && /^[a-f0-9-]{36}$/iu.test(value);
const validJar = value => typeof value === 'string' && path.isAbsolute(value) &&
  /\.jar$/iu.test(value) && value.length <= 4096 && !/[\x00-\x1f\x7f]/u.test(value) &&
  !/^[\\/]{2}/u.test(value);
const validHost = value => serverHost(value, { ipv6: true });
/** A database in the memory of the server has only a name. */
const validDatabase = value => serverDatabase(String(value).replace(/^mem:/u, ''));
// While a database is open its first connection decides for all others whether they may write. On another computer those are the ones of other people.
const readOnly = host => thisComputer(host) ? ';ACCESS_MODE_DATA=r' : '';
const cleanFile = value => typeof value === 'string' && path.isAbsolute(value) &&
  value.length <= 4096 && !/[;\x00-\x1f\x7f]/u.test(value) && !/^[\\/]{2}/u.test(value) &&
  /\.mv\.db$/iu.test(value);

/** The server of a URL that opens an existing database, or undefined. */
function remoteUrl(url) {
  const match = /^jdbc:h2:tcp:\/\/(\[[0-9a-f:.]+\]|[^:[\]/;]+):([1-9]\d{0,4})\/([^;]+);IFEXISTS=TRUE(;ACCESS_MODE_DATA=r)?$/iu.exec(url), host = match?.[1].replace(/^\[|\]$/gu, '');
  return match && validHost(host) && serverPort(match[2]) && validDatabase(match[3]) && (match[4] || !thisComputer(host)) ? { host: host.toLowerCase(), port: Number(match[2]) } : undefined;
}

function h2Profile(input) {
  if (!validId(input?.id) || typeof input.name !== 'string' || !input.name.trim() ||
      input.name.length > 120 || /[\x00-\x1f\x7f]/u.test(input.name) ||
      typeof input.user !== 'string' || input.user.length > 128 || /[\x00-\x1f\x7f]/u.test(input.user) ||
      !validJar(input.jar)) throw fail('Enter a H2 name, user, and absolute local H2 JDBC driver JAR.');
  const type = input.connectionType;
  if (type === 'in-memory') {
    throw fail('In-memory H2 needs a persistent JDBC worker. This release cannot keep the same database between Test and queries.');
  }
  const base = { id: input.id, name: input.name.trim(), user: input.user,
    jar: path.normalize(input.jar), connectionType: type };
  if (type === 'remote') {
    if (!validHost(input.host) || !serverPort(input.port) || !validDatabase(input.database)) {
      throw fail('Enter the host and port of an H2 server, and a database as the server knows it, such as books or ~/books.');
    }
    return { ...base, host: input.host.toLowerCase(), port: Number(input.port), database: input.database };
  }
  if (type === 'embedded') {
    if (!cleanFile(input.file)) throw fail('Choose an existing local H2 .mv.db file.');
    return { ...base, file: path.normalize(input.file) };
  }
  if (type === 'url-only') {
    const url = String(input.jdbcUrl || '');
    if (url.length > 4096 || /[\x00-\x1f\x7f]/u.test(url) ||
        /(?:;|[?&#])(?:USER|PASSWORD|INIT|AUTO_SERVER|CIPHER|FILE_LOCK)=/iu.test(url)) {
      throw fail('H2 URL only does not accept credentials or connection side effects in its URL.');
    }
    const remote = remoteUrl(url);
    if (remote) return { ...base, jdbcUrl: url };
    const local = /^jdbc:h2:file:(.+);IFEXISTS=TRUE;ACCESS_MODE_DATA=r$/iu.exec(url);
    if (local && path.isAbsolute(local[1]) && cleanFile(local[1] + '.mv.db')) return { ...base, jdbcUrl: url };
    throw fail('H2 URL only accepts jdbc:h2:tcp://host:port/database;IFEXISTS=TRUE, with ;ACCESS_MODE_DATA=r behind it for a server on this computer, or jdbc:h2:file:path;IFEXISTS=TRUE;ACCESS_MODE_DATA=r.');
  }
  throw fail('Choose Remote, Embedded, or URL only. In-memory requires a persistent JDBC worker.');
}

function h2JdbcUrl(profile) {
  const route = h2Profile(profile);
  if (route.connectionType === 'remote') return `jdbc:h2:tcp://${urlHost(route.host)}:${route.port}/${route.database};IFEXISTS=TRUE${readOnly(route.host)}`;
  if (route.connectionType === 'embedded') return `jdbc:h2:file:${route.file.slice(0, -'.mv.db'.length)};IFEXISTS=TRUE;ACCESS_MODE_DATA=r`;
  return route.jdbcUrl;
}

/** The computer an H2 data source connects to, also where only its URL says it. */
const h2Host = profile => profile?.connectionType === 'remote' ? profile.host : profile?.connectionType === 'url-only' ? remoteUrl(String(profile.jdbcUrl || ''))?.host : undefined;

module.exports = { h2Profile, h2JdbcUrl, h2Host, validJar };
