'use strict';

const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const test = require('node:test');
const { failureOf } = require('../src/db/source-failure');
const { createConnectionProfiles } = require('../src/db/connection-profiles');
const { MysqlService } = require('../src/db/mysql');

const ID = '11111111-aaaa-4aaa-8aaa-111111111111', MARKS = ['marker-user', 'marker-host.test', 'marker-pass'];
const PROFILE = { id: ID, name: 'Shop', host: MARKS[1], port: 3307, user: MARKS[0], database: 'shop', tls: { mode: 'disabled' } };
/** An error as the driver throws it: its words name the account and the server. */
const driverError = (code, more) => Object.assign(Error(`${code}: marker-user@marker-host.test (using password: marker-pass)`), { code, fatal: true, ...more });
const refusedLogin = () => driverError('ER_ACCESS_DENIED_ERROR', { errno: 1045, sqlState: '28000', sqlMessage: "Access denied for user 'marker-user'@'marker-host.test'" });
/** A real service whose driver ends every login with this error. */
function serviceThatFails(config, error) {
  return new MysqlService(config, { createConnection: () => Object.assign(new EventEmitter(), { connect: done => setImmediate(done, error), destroy() {} }) });
}
const thrownBy = work => work.then(() => assert.fail('it did not fail'), error => error);
/** The same failure on both of its ways: from the service, and through the profile managers, which keep the code only. */
async function bothWays(error) {
  const service = serviceThatFails({ ...PROFILE, password: MARKS[2], tls: undefined }, error), values = new Map();
  const manager = createConnectionProfiles({ state: { get: (key, fallback) => values.get(key) ?? fallback, update: async (key, value) => { values.set(key, value); } }, secrets: { get: async () => undefined, store: async () => {}, delete: async () => {} },
    isTrusted: () => true, createService: config => serviceThatFails(config, error) });
  try { return [await thrownBy(service.metadata()), await thrownBy(manager.test({ profile: PROFILE, password: MARKS[2] }))]; } finally { await service.dispose(); await manager.dispose(); }
}

test('a failed login says the same sentence whether the service or the profile manager tells of it', async () => {
  const kinds = { ECONNREFUSED: 'refused', ENOENT: 'refused', EACCES: 'refused', EPERM: 'refused', ENOTFOUND: 'not-found', ETIMEDOUT: 'no-answer', ER_ACCESS_DENIED_ERROR: 'login', ER_BAD_DB_ERROR: 'schema', ER_DBACCESS_DENIED_ERROR: 'schema',
    HANDSHAKE_SSL_ERROR: 'certificate', SELF_SIGNED_CERT_IN_CHAIN: 'certificate', DEPTH_ZERO_SELF_SIGNED_CERT: 'certificate', CERT_HAS_EXPIRED: 'certificate', PROTOCOL_CONNECTION_LOST: 'lost' };
  for (const [code, kind] of Object.entries(kinds)) {
    const [direct, sanitized] = await bothWays(driverError(code, { errno: -1 })), failure = failureOf(direct);
    assert.equal(failure.kind, kind, code); assert.equal(failure.code, code);
    assert.equal(failure.text, direct.message, `${code}: the sentence of MysqlService`); assert.doesNotMatch(failure.text, /operation failed/u, code);
    assert.notEqual(sanitized.message, direct.message, 'the managers say one sentence for all'); assert.deepEqual(failureOf(sanitized), failure, code);
  }
});

test('the detail is what Test Connection shows of the driver, with the state of the server in front', () => {
  assert.equal(failureOf(driverError('ECONNREFUSED', { errno: -4078, syscall: 'connect' })).detail, 'Connection refused: connect.', 'as DataGrip writes it in its balloon');
  assert.equal(failureOf(refusedLogin()).detail, '[28000] The database server rejected the user name or password.');
  assert.equal(failureOf(driverError('ER_NO_SUCH_TABLE', { errno: 1146, sqlState: '42S02' })).detail, '[42S02] ER_NO_SUCH_TABLE');
  // A state alone says nothing: then the sentence of the application stands there.
  assert.equal(failureOf(Object.assign(Error('Check the address.'), { code: 'ROCKETBRAIN_PROFILE', connectionDiagnostic: { sqlState: 'HY000' } })).detail, undefined);
  assert.equal(failureOf(Object.assign(Error('Edit this profile first.'), { code: 'ROCKETBRAIN_PROFILE' })).detail, undefined, 'a code of the application says nothing to a user');
});

test('no account, address or password of an error of the driver gets into what is told', async () => {
  const errors = [refusedLogin(), driverError('ER_HOST_NOT_PRIVILEGED', { errno: 1130 }), driverError('ECONNRESET', { errno: -4077, syscall: 'read' }), driverError('SOMETHING_NEW', { errno: 9 }), Object.assign(new TypeError('marker-pass'), { code: 1 }), { message: 'marker-pass' }, 'marker-pass', undefined];
  for (const error of errors) for (const seen of [error, ...error?.errno ? await bothWays(error) : []]) for (const mark of MARKS) assert.ok(!JSON.stringify(failureOf(seen)).includes(mark), JSON.stringify(failureOf(seen)));
  assert.equal(failureOf(errors[3]).text, 'The MySQL operation failed (SOMETHING_NEW).'); assert.equal(failureOf(undefined).text, 'The MySQL operation failed (MYSQL_ERROR).');
});

test('a locked account is told as one by MySQL and by MariaDB, whose number the driver takes for another one', async () => {
  // The driver does not call its error fatal then: it is known by where it comes (MariaDB 11.4.8, mysql2 3).
  for (const error of [driverError('ER_ACCOUNT_HAS_BEEN_LOCKED', { errno: 3118, sqlState: 'HY000' }), driverError('ER_BULK_PARSER_INCOMPLETE_ESCAPE_SEQUENCE', { errno: 4151, sqlState: 'HY000', fatal: undefined })])
    for (const seen of await bothWays(error)) assert.deepEqual([failureOf(seen).kind, failureOf(seen).detail], ['login', '[HY000] The account of this user is locked on the database server.']);
  assert.equal(failureOf(driverError('ER_BULK_PARSER_INCOMPLETE_ESCAPE_SEQUENCE', { errno: 4151, sqlState: 'HY000' })).kind, 'other', 'a statement that fails with this number is no login');
});

test('a refused login is told apart from everything where another password does not help', () => {
  assert.equal(failureOf(refusedLogin()).kind, 'login');
  assert.equal(failureOf(driverError('ER_ACCESS_DENIED_NO_PASSWORD_ERROR', { errno: 1698, sqlState: '28000' })).kind, 'login');
  assert.equal(failureOf(Object.assign(Error('refused'), { code: 'SOMETHING_NEW', sqlState: '28000' })).kind, 'login', 'by the state of the server');
  for (const code of ['ER_CON_COUNT_ERROR', 'ER_HOST_IS_BLOCKED', 'ER_HOST_NOT_PRIVILEGED']) assert.equal(failureOf(driverError(code, { errno: 1 })).kind, 'refused', code);
});

test('what the application itself says stays as it was written', () => {
  const ours = (code, message) => failureOf(Object.assign(Error(message), { code }));
  assert.deepEqual(ours('ROCKETBRAIN_PROFILE', 'Enter the database password for this connection.'), { kind: 'setup', code: 'ROCKETBRAIN_PROFILE', text: 'Enter the database password for this connection.', detail: undefined });
  assert.equal(ours('ROCKETBRAIN_RESULT_LIMIT', 'The columns or keys of the schema take more than 64 MiB.').kind, 'limit');
  assert.equal(ours('ROCKETBRAIN_TIMEOUT', 'The query exceeded 120000 ms.').text, 'The query exceeded 120000 ms.');
  assert.equal(ours('ROCKETBRAIN_SSH', 'The SSH tunnel ended.').kind, 'ssh'); assert.equal(ours('ROCKETBRAIN_OPENBAO_TOKEN', 'Enter a token.').kind, 'setup');
  for (const code of ['ROCKETBRAIN_CANCELLED', 'ROCKETBRAIN_CONNECTION_CONTEXT']) assert.equal(ours(code, 'It was ended.').kind, 'cancelled', code);
  assert.deepEqual(failureOf(Error('The metadata session changed. Refresh the full catalog again.')), { kind: 'other', code: undefined, text: 'The metadata session changed. Refresh the full catalog again.', detail: undefined });
});
