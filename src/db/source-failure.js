'use strict';

const { connectionTestDiagnostics } = require('./connection-test-diagnostics');
const { loginRefused } = require('./login-refused');

// The sentences MysqlService (safeError in mysql.js) has for a failed connection. On its way through the profile managers an error keeps its code
// only, as they answer every failure with one general sentence. test/source-failure.test.js compares both.
const TEXTS = {
  ER_ACCESS_DENIED_ERROR: 'MySQL rejected the user name or password.',
  ER_DBACCESS_DENIED_ERROR: 'This MySQL user cannot access the selected database.',
  ER_BAD_DB_ERROR: 'The selected MySQL database does not exist.',
  ECONNREFUSED: 'The MySQL server refused the connection. Check its address and port.',
  ENOENT: 'The database socket or named pipe is unavailable. Check that the local server is listening.',
  EACCES: 'The database transport was denied by the operating system. Check the socket or pipe permissions.',
  EPERM: 'The database transport was denied by the operating system. Check the socket or pipe permissions.',
  ENOTFOUND: 'The MySQL server address could not be found.',
  ETIMEDOUT: 'The MySQL connection timed out.',
  PROTOCOL_CONNECTION_LOST: 'The database connection was lost. Reconnect this console explicitly; a write may have completed.',
  HANDSHAKE_SSL_ERROR: 'The MySQL TLS connection failed. Check the server certificate.',
  SELF_SIGNED_CERT_IN_CHAIN: 'The MySQL TLS certificate is not trusted. Supply the issuing CA certificate.',
  DEPTH_ZERO_SELF_SIGNED_CERT: 'The MySQL TLS certificate is not trusted. Supply the issuing CA certificate.',
  CERT_HAS_EXPIRED: 'The MySQL TLS certificate has expired.'
};
const KINDS = new Map(Object.entries({
  refused: 'ECONNREFUSED ENOENT EACCES EPERM ER_CON_COUNT_ERROR ER_HOST_IS_BLOCKED ER_HOST_NOT_PRIVILEGED ER_SERVER_SHUTDOWN',
  'not-found': 'ENOTFOUND EAI_AGAIN',
  'no-answer': 'ETIMEDOUT EHOSTUNREACH ENETUNREACH ROCKETBRAIN_TIMEOUT',
  login: 'ER_ACCESS_DENIED_ERROR ER_ACCESS_DENIED_NO_PASSWORD_ERROR ER_ACCOUNT_HAS_BEEN_LOCKED ER_MUST_CHANGE_PASSWORD_LOGIN ER_NOT_SUPPORTED_AUTH_MODE',
  schema: 'ER_BAD_DB_ERROR ER_DBACCESS_DENIED_ERROR',
  certificate: 'HANDSHAKE_SSL_ERROR SELF_SIGNED_CERT_IN_CHAIN DEPTH_ZERO_SELF_SIGNED_CERT CERT_HAS_EXPIRED ERR_TLS_CERT_ALTNAME_INVALID UNABLE_TO_VERIFY_LEAF_SIGNATURE ' +
    'ROCKETBRAIN_TLS_REVIEW_CHANGED',
  ssh: 'ROCKETBRAIN_SSH',
  lost: 'PROTOCOL_CONNECTION_LOST ECONNRESET EPIPE ROCKETBRAIN_CONNECTION_LOST ROCKETBRAIN_RECONNECT_REQUIRED ROCKETBRAIN_CLOSED',
  limit: 'ROCKETBRAIN_RESULT_LIMIT',
  setup: 'ROCKETBRAIN_PROFILE ROCKETBRAIN_SOURCE_NETWORK ROCKETBRAIN_CONNECTION_SECURITY ROCKETBRAIN_SESSION_INITIALIZATION ROCKETBRAIN_SESSION_LIFECYCLE ' +
    'ROCKETBRAIN_PASSWORD_FREE_ACCOUNT ROCKETBRAIN_RDS_IAM ROCKETBRAIN_AZURE_MYSQL_ENTRA',
  cancelled: 'ROCKETBRAIN_CANCELLED ROCKETBRAIN_CONNECTION_CONTEXT'
}).flatMap(([kind, codes]) => codes.split(' ').map(code => [code, kind])));
const codeOf = error => { const code = error?.code; return typeof code === 'string' && /^[A-Z][A-Z0-9_]{0,70}$/u.test(code) ? code : undefined; };

/**
 * Why a data source could not be connected or read: { kind, code, text, detail }.
 * kind: 'refused' the server or its socket takes nobody, 'not-found' no such address, 'no-answer' in time, 'login' the user name or the password was not
 * taken, 'schema' the default schema is missing or forbidden, 'certificate', 'ssh', 'lost' the connection ended, 'limit' the schema is too large to be
 * read, 'setup' something is missing or wrong in the settings, 'cancelled' the user or the window ended it and nothing is wrong with the source, 'other'.
 * text: one sentence for the user, as MysqlService says it. detail: what the driver says, as Test Connection shows it, with the state of the server in
 * front as DataGrip writes it, or its code alone; undefined for an error of the application. No address, account or statement is in them: the words of
 * the server itself are left out, as they name the account and the host.
 */
function failureOf(error) {
  // An error of the data sources (mysql-sources.js) says it already.
  if (error?.failure?.kind) return error.failure;
  // The managers put what they know of the driver's error beside their general sentence.
  const cause = error?.connectionDiagnostic, isGeneral = codeOf(error) === 'ROCKETBRAIN_PROFILE' && Boolean(cause), code = codeOf(isGeneral ? cause : error);
  const isOurs = !isGeneral && Boolean(code?.startsWith('ROCKETBRAIN_')), diagnosis = connectionTestDiagnostics(error, 'mysql-family'), said = diagnosis.code && diagnosis.message;
  const kind = KINDS.get(code) ?? (loginRefused(error) ? 'login' : code?.startsWith('ROCKETBRAIN_OPENBAO_') ? 'setup' : 'other');
  // An error of the driver as it is names the account and the host. One without its fields was written by the application, for the user.
  const isRaw = !(error instanceof Error) || error.name !== 'Error' || ['errno', 'sqlMessage', 'syscall'].some(field => error[field] !== undefined);
  const text = TEXTS[code] ?? (isOurs ? error.message : said) ?? (isRaw ? `The MySQL operation failed (${code ?? 'MYSQL_ERROR'}).` : error.message);
  // A state without a word tells nobody anything. The sentence stands for itself then.
  const words = said ?? (isOurs ? undefined : code);
  return { kind, code, text, detail: words && [diagnosis.sqlState && `[${diagnosis.sqlState}]`, words].filter(Boolean).join(' ') };
}

/**
 * Whether the user himself ended what fails with this error, so that nobody has to tell him. A source that did not get its connection because another one was asked for later
 * says `isOvertaken`: what was asked for there did not happen, and he does not know it.
 */
const endedByUser = error => error?.code === 'ROCKETBRAIN_CANCELLED' && !error.isOvertaken;

module.exports = { endedByUser, failureOf };
