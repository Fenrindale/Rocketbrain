'use strict';

const path = require('node:path');

const { connectionValidationError } = require('./connection-test-diagnostics');
const fail = message => connectionValidationError('ROCKETBRAIN_H2_ROUTE', message);
const validName = value => typeof value === 'string' && /^[A-Za-z][A-Za-z0-9_-]{0,63}$/u.test(value);
const validId = value => typeof value === 'string' && /^[a-f0-9-]{36}$/iu.test(value);
const validJar = value => typeof value === 'string' && path.isAbsolute(value) &&
  /\.jar$/iu.test(value) && value.length <= 4096 && !/[\x00-\x1f\x7f]/u.test(value) &&
  !/^[\\/]{2}/u.test(value);
const localHost = value => ['127.0.0.1', 'localhost'].includes(String(value || '').toLowerCase());
const validPort = value => Number.isInteger(Number(value)) && Number(value) >= 1 && Number(value) <= 65535;
const cleanFile = value => typeof value === 'string' && path.isAbsolute(value) &&
  value.length <= 4096 && !/[;\x00-\x1f\x7f]/u.test(value) && !/^[\\/]{2}/u.test(value) &&
  /\.mv\.db$/iu.test(value);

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
    if (!localHost(input.host) || !validPort(input.port) || !validName(input.database)) {
      throw fail('Remote H2 currently supports a loopback host, port, and simple database name.');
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
    const remote = /^jdbc:h2:tcp:\/\/(127\.0\.0\.1|localhost):([1-9]\d{0,4})\/([A-Za-z][A-Za-z0-9_-]{0,63});IFEXISTS=TRUE;ACCESS_MODE_DATA=r$/iu.exec(url);
    if (remote && validPort(remote[2])) return { ...base, jdbcUrl: url };
    const local = /^jdbc:h2:file:(.+);IFEXISTS=TRUE;ACCESS_MODE_DATA=r$/iu.exec(url);
    if (local && path.isAbsolute(local[1]) && cleanFile(local[1] + '.mv.db')) return { ...base, jdbcUrl: url };
    throw fail('H2 URL only accepts a loopback TCP database or an existing-file read-only URL with enforced read-only options.');
  }
  throw fail('Choose Remote, Embedded, or URL only. In-memory requires a persistent JDBC worker.');
}

function h2JdbcUrl(profile) {
  const route = h2Profile(profile);
  if (route.connectionType === 'remote') return `jdbc:h2:tcp://${route.host}:${route.port}/${route.database};IFEXISTS=TRUE;ACCESS_MODE_DATA=r`;
  if (route.connectionType === 'embedded') return `jdbc:h2:file:${route.file.slice(0, -'.mv.db'.length)};IFEXISTS=TRUE;ACCESS_MODE_DATA=r`;
  return route.jdbcUrl;
}

module.exports = { h2Profile, h2JdbcUrl, validJar };
