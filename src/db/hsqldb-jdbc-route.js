'use strict';

const path = require('node:path');
const { serverHost, serverPort } = require('./server-host');

const { connectionValidationError } = require('./connection-test-diagnostics');
const fail = message => connectionValidationError('ROCKETBRAIN_HSQLDB_ROUTE', message);
const validId = value => typeof value === 'string' && /^[a-f0-9-]{36}$/iu.test(value);
const validJar = value => typeof value === 'string' && path.isAbsolute(value) &&
  /\.jar$/iu.test(value) && value.length <= 4096 && !/[\x00-\x1f\x7f]/u.test(value) &&
  !/^[\\/]{2}/u.test(value);
const validDatabase = value => typeof value === 'string' && /^[\p{L}\p{N}_](?:[\p{L}\p{N}_ .-]{0,126}[\p{L}\p{N}_-])?$/u.test(value);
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
    if (!serverHost(input.host) || !serverPort(input.port) || !validDatabase(input.database))
      throw fail('Enter the host name or IPv4 address of an HSQLDB server, its port, and the name of a database.');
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
