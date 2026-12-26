'use strict';

const { isIP } = require('node:net');
const { dnsName } = require('./connection-security');
const { providerFor } = require('./data-source-provider-catalog');
const { safeJdbcError, engineSentenceOf, saidBy, withEngineSentence } = require('./jdbc-safe-error');

const validationMessages = new WeakMap();

// Only use this at a local validator with application-authored text.
function connectionValidationError(code, message) {
  const error = Object.assign(new Error(message), { code });
  validationMessages.set(error, message);
  return error;
}

const driverMessages = new Map(Object.entries({
  ECONNREFUSED: 'Connection refused: connect.',
  ECONNRESET: 'The database server reset the connection.',
  ENOTFOUND: 'The database host name could not be resolved.',
  EAI_AGAIN: 'The database host name could not be resolved at this time.',
  ETIMEDOUT: 'The database connection timed out.',
  ROCKETBRAIN_TIMEOUT: 'The database connection timed out.',
  ROCKETBRAIN_SQLITE_OPEN: 'The local SQLite database could not be opened. Check the selected file and its permissions.',
  ROCKETBRAIN_DUCKDB_QUERY: 'DuckDB could not read the selected database.',
  EHOSTUNREACH: 'The database host is unreachable.',
  ENETUNREACH: 'The network is unreachable.',
  ENOENT: 'The local database file, socket or pipe could not be found.',
  EACCES: 'The operating system denied access to the connection resource.',
  EPERM: 'The operating system denied access to the connection resource.',
  PROTOCOL_CONNECTION_LOST: 'The database connection was lost.',
  ER_ACCESS_DENIED_ERROR: 'The database server rejected the user name or password.',
  ER_ACCESS_DENIED_NO_PASSWORD_ERROR: 'The database server does not let this user in without a password.',
  ER_ACCOUNT_HAS_BEEN_LOCKED: 'The account of this user is locked on the database server.',
  ER_MUST_CHANGE_PASSWORD_LOGIN: 'The password of this user has expired and must be changed on the database server.',
  ER_NOT_SUPPORTED_AUTH_MODE: 'The database server asks for a way of logging in that is not supported.',
  ER_HOST_NOT_PRIVILEGED: 'The database server takes no connections from this computer.',
  ER_HOST_IS_BLOCKED: 'The database server blocks this computer after too many failed connections.',
  ER_SERVER_SHUTDOWN: 'The database server is shutting down.',
  ER_DBACCESS_DENIED_ERROR: 'The database user does not have access to the selected database.',
  ER_BAD_DB_ERROR: 'The selected database does not exist.',
  ER_CON_COUNT_ERROR: 'The database server has too many connections.',
  HANDSHAKE_SSL_ERROR: 'The TLS handshake failed. Check the server certificate.',
  SELF_SIGNED_CERT_IN_CHAIN: 'The certificate chain is not trusted.',
  DEPTH_ZERO_SELF_SIGNED_CERT: 'The server certificate is self-signed and is not trusted.',
  CERT_HAS_EXPIRED: 'The server certificate has expired.',
  ERR_TLS_CERT_ALTNAME_INVALID: 'The certificate does not match the database host name.'
}));

const jdbcCodes = new Set(['JAR', 'CLASS', 'JAVA', 'LOG_UNSUPPORTED', 'READ_ONLY', 'LIMIT',
  'DRIVER_DIALOG', 'SOURCE', 'PROFILE', 'CONNECTION', 'CANCELLED', 'TIMEOUT', 'DRIVER', 'SERVER']
  .map(name => 'ROCKETBRAIN_JDBC_' + name));

// The driver has one table of numbers, that of MySQL. This one means a locked account where MariaDB ends a login with it.
const codeOfDriver = error => error?.errno === 4151 && error.fatal ? 'ER_ACCOUNT_HAS_BEEN_LOCKED' : error?.code;

function driverDetails(error, observedVersion) {
  const details = {}, code = codeOfDriver(error);
  if (driverMessages.has(code) || jdbcCodes.has(code)) details.code = code;
  // The engines have classes of their own: S1000 (HSQLDB), XJ040 (Derby), F0000 (PostgreSQL).
  if (typeof error?.sqlState === 'string' && /^[A-Z0-9]{5}$/u.test(error.sqlState)) details.sqlState = error.sqlState;
  // MariaDB can advertise a compatibility prefix. Never copy a free-form server build suffix.
  const version = typeof observedVersion === 'string' && /^(?:5\.5\.5-(?=\d+\.\d+\.\d+-MariaDB))?(\d{1,5}(?:\.\d{1,5}){1,4})(?=$|[-+\s])/u.exec(observedVersion);
  if (version) details.serverVersion = version[1];
  return withEngineSentence(details, saidBy(error));
}

function networkEndpoint(host, port) {
  if (typeof host !== 'string' || host.includes('%') || (!isIP(host) && !dnsName(host)) ||
      !Number.isInteger(port) || port < 1 || port > 65535) return;
  return (isIP(host) === 6 ? '[' + host + ']' : host) + ':' + port;
}

function jdbcEndpoint(url) {
  if (typeof url !== 'string' || url.length > 4096) return;
  // Only expose a single network authority. Userinfo, driver properties and paths are never returned.
  const match = /^jdbc:[a-z][a-z0-9_-]*:\/\/(?:\[([0-9a-f:]+)\]|([a-z0-9.-]+)):([0-9]{1,5})(?=$|[/?;#])/iu.exec(url);
  if (match) return networkEndpoint(match[1] || match[2], Number(match[3]));
}

function connectionTestDiagnostics(error, engine, profile, driverUrl) {
  const provider = engine === 'mysql-family' ? profile?.provider : engine;
  const dbms = providerFor(provider)?.name || (engine === 'mysql-family' ? 'MySQL / MariaDB' : 'JDBC');
  const endpoint = engine === 'custom-jdbc' ? jdbcEndpoint(driverUrl ?? profile?.jdbcUrl)
    : !profile?.transport && !profile?.instance && networkEndpoint(profile?.host, Number(profile?.port));
  const supplied = error?.connectionDiagnostic || error;
  const details = driverDetails(supplied, supplied?.serverVersion);
  const generic = 'The connection test failed. Review the connection settings.';
  let message = driverMessages.get(details.code) || validationMessages.get(error) || engineSentenceOf(details);
  if (!message && jdbcCodes.has(details.code)) message = safeJdbcError(details);
  if (!message && error?.code === 'ROCKETBRAIN_PROFILE') message = 'The database connection could not be verified. Check the address, credentials, certificates and server availability.';
  return { dbms, ...(endpoint && { endpoint }), ...details, message: message || generic };
}

module.exports = { codeOfDriver, connectionTestDiagnostics, connectionValidationError, driverDetails };
