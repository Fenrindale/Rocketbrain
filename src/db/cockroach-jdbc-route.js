'use strict';

const path = require('node:path');
const { postgresJdbcEndpointUrl } = require('./postgresql-jdbc');

const { connectionValidationError } = require('./connection-test-diagnostics');
const fail = message => connectionValidationError('ROCKETBRAIN_COCKROACH_ROUTE', message);
const validId = value => typeof value === 'string' && /^[a-f0-9-]{36}$/iu.test(value);
const printable = (value, limit) => typeof value === 'string' && value.length <= limit &&
  !/[\x00-\x1f\x7f]/u.test(value);
const identifier = value => printable(value, 63) && /^[a-z_][a-z0-9_]*$/iu.test(value);
const localFile = value => printable(value, 4096) && path.isAbsolute(value) &&
  !/^[\\/]{2}/u.test(value);

function cockroachProfile(input) {
  if (!validId(input?.id) || !printable(input.name, 120) || !input.name.trim() ||
      !printable(input.user, 128) || !input.user.trim() || !localFile(input.jar) ||
      path.extname(input.jar).toLowerCase() !== '.jar' ||
      input.connectionType !== 'default' || !identifier(input.database) ||
      !identifier(input.schema) || !['user-password', 'no-auth'].includes(input.authMode)) {
    throw fail('Enter a CockroachDB name, database, schema, user and local PostgreSQL JDBC JAR. Only default connection mode is available.');
  }
  const host = String(input.host || '').toLowerCase(), port = Number(input.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw fail('Enter a valid CockroachDB TCP port.');
  // PostgreSQL wire compatibility is only a transport choice. The adapter
  // checks the CockroachDB server identity before exposing an active source.
  postgresJdbcEndpointUrl({ host, port, database: input.database });
  const loopback = ['127.0.0.1', '::1'].includes(host);
  if (input.tlsMode === 'loopback') {
    if (!loopback || input.ca) throw fail('Unencrypted CockroachDB connections require an exact numeric loopback host.');
  } else if (input.tlsMode === 'verify-full') {
    if (!localFile(input.ca)) throw fail('Choose a local root CA file for verified CockroachDB TLS.');
  } else throw fail('Choose loopback or verified TLS for CockroachDB.');
  return { id: input.id, name: input.name.trim(), host, port, database: input.database,
    schema: input.schema, user: input.user.trim(), jar: path.normalize(input.jar),
    connectionType: 'default', authMode: input.authMode, tlsMode: input.tlsMode,
    ...(input.tlsMode === 'verify-full' ? { ca: path.normalize(input.ca) } : {}) };
}

function cockroachJdbcUrl(input) {
  const profile = cockroachProfile(input);
  const host = profile.host.includes(':') ? '[' + profile.host + ']' : profile.host;
  const options = new URLSearchParams({ currentSchema: profile.schema,
    sslmode: profile.tlsMode === 'loopback' ? 'disable' : 'verify-full',
    gssEncMode: 'disable', connectTimeout: '5', socketTimeout: '10',
    readOnlyMode: 'transaction' });
  if (profile.ca) options.set('sslrootcert', profile.ca);
  return `jdbc:postgresql://${host}:${profile.port}/${profile.database}?${options}`;
}

module.exports = { cockroachProfile, cockroachJdbcUrl };
