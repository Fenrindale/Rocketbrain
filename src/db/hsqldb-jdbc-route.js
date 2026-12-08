'use strict';

const path = require('node:path');

const { connectionValidationError } = require('./connection-test-diagnostics');
const fail = message => connectionValidationError('ROCKETBRAIN_HSQLDB_ROUTE', message);
const validId = value => typeof value === 'string' && /^[a-f0-9-]{36}$/iu.test(value);
const validJar = value => typeof value === 'string' && path.isAbsolute(value) &&
  /\.jar$/iu.test(value) && value.length <= 4096 && !/[\x00-\x1f\x7f]/u.test(value) &&
  !/^[\\/]{2}/u.test(value);
const validDatabase = value => typeof value === 'string' && /^[A-Za-z][A-Za-z0-9_-]{0,63}$/u.test(value);
const validHost = value => ['127.0.0.1', 'localhost'].includes(String(value || '').toLowerCase());
const validPort = value => Number.isInteger(Number(value)) && Number(value) >= 1 && Number(value) <= 65535;
const validPath = value => typeof value === 'string' && path.isAbsolute(value) &&
  value.length <= 4096 && !/[;\x00-\x1f\x7f]/u.test(value) && !/^[\\/]{2}/u.test(value);

function hsqldbProfile(input) {
  if (!validId(input?.id) || typeof input.name !== 'string' || !input.name.trim() ||
      input.name.length > 120 || /[\x00-\x1f\x7f]/u.test(input.name) ||
      typeof input.user !== 'string' || input.user.length > 128 || /[\x00-\x1f\x7f]/u.test(input.user) ||
      !validJar(input.jar)) throw fail('Enter an HSQLDB name, user, and absolute local JDBC driver JAR.');
  const base = { id: input.id, name: input.name.trim(), user: input.user,
    jar: path.normalize(input.jar), connectionType: input.connectionType };
  if (input.connectionType === 'embedded') {
    if (!validPath(input.path) || !validDatabase(input.database))
      throw fail('Choose an absolute local HSQLDB directory and database name.');
    return { ...base, path: path.normalize(input.path), database: input.database };
  }
  if (input.connectionType === 'remote') {
    if (!validHost(input.host) || !validPort(input.port) || !validDatabase(input.database))
      throw fail('Enter a loopback HSQLDB server host, port, and database alias.');
    return { ...base, host: input.host.toLowerCase(), port: Number(input.port), database: input.database };
  }
  throw fail('This HSQLDB release supports existing Embedded files and Remote default. In-memory and URL only need separate session and URL review.');
}

function hsqldbJdbcUrl(profile) {
  const route = hsqldbProfile(profile);
  if (route.connectionType === 'embedded') {
    const name = path.join(route.path, route.database).replaceAll('\\', '/');
    return `jdbc:hsqldb:file:${name};ifexists=true;readonly=true`;
  }
  return `jdbc:hsqldb:hsql://${route.host}:${route.port}/${route.database}`;
}

module.exports = { hsqldbProfile, hsqldbJdbcUrl, validJar };
