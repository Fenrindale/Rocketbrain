'use strict';

const path = require('node:path');
const { postgresJdbcEndpointUrl, postgresName, searchPath } = require('./postgresql-jdbc');
const { driverTls, tlsModes } = require('./postgresql-url-options');
const { isName } = require('./postgresql-names');
const { thisComputer } = require('./server-host');

const { connectionValidationError } = require('./connection-test-diagnostics');
const fail = message => connectionValidationError('ROCKETBRAIN_COCKROACH_ROUTE', message);
const validId = value => typeof value === 'string' && /^[a-f0-9-]{36}$/iu.test(value);
const printable = (value, limit) => typeof value === 'string' && value.length <= limit &&
  !/[\x00-\x1f\x7f]/u.test(value);
const localFile = value => printable(value, 4096) && path.isAbsolute(value) &&
  !/^[\\/]{2}/u.test(value);

function cockroachProfile(input) {
  if (!validId(input?.id) || !printable(input.name, 120) || !input.name.trim() ||
      !printable(input.user, 128) || !input.user.trim() || !localFile(input.jar) ||
      path.extname(input.jar).toLowerCase() !== '.jar' ||
      input.connectionType !== 'default' || !postgresName(input.database) ||
      !isName(input.schema) || !['user-password', 'no-auth'].includes(input.authMode)) {
    throw fail('Enter a CockroachDB name, database, schema, user and local PostgreSQL JDBC JAR. Only default connection mode is available.');
  }
  const host = String(input.host || '').toLowerCase(), port = Number(input.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw fail('Enter a valid CockroachDB TCP port.');
  // PostgreSQL wire compatibility is only a transport choice. The adapter
  // checks the CockroachDB server identity before exposing an active source.
  postgresJdbcEndpointUrl({ host, port, database: input.database });
  if (!tlsModes.includes(input.tlsMode)) throw fail('Choose on the SSH/SSL page how to connect to the CockroachDB cluster.');
  if (input.tlsMode === 'loopback' && !thisComputer(host)) {
    throw fail(`${host} is another computer. Choose on the SSH/SSL page whether the connection to it uses SSL.`);
  }
  if (input.ca && !localFile(input.ca)) throw fail('Enter the whole path of the CA file of the CockroachDB cluster on this computer.');
  return { id: input.id, name: input.name.trim(), host, port, database: input.database,
    schema: input.schema, user: input.user.trim(), jar: path.normalize(input.jar),
    connectionType: 'default', authMode: input.authMode, tlsMode: input.tlsMode,
    ...(input.ca && { ca: path.normalize(input.ca) }) };
}

function cockroachJdbcUrl(input) {
  const profile = cockroachProfile(input);
  const { sslmode, ...tls } = driverTls({ tls: profile.tlsMode, ca: profile.ca });
  const options = new URLSearchParams({ currentSchema: searchPath(profile.schema), sslmode,
    gssEncMode: 'disable', connectTimeout: '5', socketTimeout: '10', readOnlyMode: 'transaction', ...tls });
  return `${postgresJdbcEndpointUrl(profile)}?${options}`;
}

module.exports = { cockroachProfile, cockroachJdbcUrl };
