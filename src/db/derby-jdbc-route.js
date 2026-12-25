'use strict';

const path = require('node:path');

const { connectionValidationError } = require('./connection-test-diagnostics');
const fail = message => connectionValidationError('ROCKETBRAIN_DERBY_ROUTE', message);
const validId = value => typeof value === 'string' && /^[a-f0-9-]{36}$/iu.test(value);
const printable = (value, limit) => typeof value === 'string' && value.length <= limit && !/[\x00-\x1f\x7f]/u.test(value);
const localPath = (value, extension) => printable(value, 4096) && path.isAbsolute(value) &&
  !/^[\\/]{2}/u.test(value) && !value.includes(';') && (!extension || path.extname(value).toLowerCase() === extension);
const databaseName = value => printable(value, 128) && /^[A-Za-z][A-Za-z0-9_-]{0,127}$/u.test(value);
const loopback = value => ['127.0.0.1', 'localhost'].includes(String(value || '').toLowerCase());

function derbyProfile(input) {
  if (!validId(input?.id) || !printable(input.name, 120) || !input.name.trim() ||
      !printable(input.user, 128) || !localPath(input.jar, '.jar') ||
      path.basename(input.jar).toLowerCase() !== 'derbytools.jar') {
    throw fail('Enter a Derby data source name, user, and the local derbytools.jar.');
  }
  const base = { id: input.id, name: input.name.trim(), user: input.user,
    jar: path.normalize(input.jar), connectionType: input.connectionType };
  if (input.connectionType === 'embedded') {
    if (!localPath(input.path)) throw fail('Choose an existing local Derby database directory.');
    return { ...base, path: path.normalize(input.path) };
  }
  if (input.connectionType === 'remote') {
    if (!loopback(input.host) || !Number.isInteger(Number(input.port)) ||
        Number(input.port) < 1 || Number(input.port) > 65535 || !databaseName(input.database)) {
      throw fail('Enter a loopback Derby server, port, and database alias.');
    }
    return { ...base, host: input.host.toLowerCase(), port: Number(input.port), database: input.database };
  }
  throw fail('This Derby route supports existing Embedded databases and loopback Remote databases.');
}

function derbyLibraries(profile) {
  const route = derbyProfile(profile), directory = path.dirname(route.jar);
  return route.connectionType === 'embedded' ?
    [path.join(directory, 'derby.jar'), path.join(directory, 'derbyshared.jar')] :
    [path.join(directory, 'derbyclient.jar'), path.join(directory, 'derbyshared.jar')];
}

function derbyDriverClass(profile) {
  return derbyProfile(profile).connectionType === 'embedded' ?
    'org.apache.derby.jdbc.EmbeddedDriver' : 'org.apache.derby.jdbc.ClientDriver';
}

function derbyJdbcUrl(profile) {
  const route = derbyProfile(profile);
  if (route.connectionType === 'embedded')
    return 'jdbc:derby:' + route.path.replaceAll('\\', '/');
  return `jdbc:derby://${route.host}:${route.port}/${route.database}`;
}

module.exports = { derbyProfile, derbyLibraries, derbyDriverClass, derbyJdbcUrl };
