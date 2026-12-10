'use strict';

const { connectionValidationError } = require('./connection-test-diagnostics');
const fail = message => connectionValidationError('ROCKETBRAIN_ORACLE_ENDPOINT', message);
const plain = (value, maximum) => typeof value === 'string' && value.length > 0 &&
  value.length <= maximum && !/[\x00-\x20\x7f]/u.test(value);

function oracleJdbcEndpoint(profile) {
  const connectionType = profile?.connectionType;
  if (!['sid', 'service'].includes(connectionType))
    throw fail('Choose Oracle SID or Service name connection type.');
  const host = profile.host;
  if (!plain(host, 253) || !/^(?:[A-Za-z0-9][A-Za-z0-9._-]*|\[[0-9a-fA-F:]+\])$/u.test(host) ||
      host.includes('..') || /[.:_-]$/u.test(host)) throw fail('Enter one Oracle host or bracketed IPv6 address.');
  const port = Number(profile.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw fail('Enter an Oracle listener port from 1 to 65535.');
  const identifier = connectionType === 'sid' ? profile.sid : profile.service;
  if (!plain(identifier, 128) || !/^[A-Za-z0-9_$#.-]+$/u.test(identifier) || identifier.includes('..'))
    throw fail(connectionType === 'sid' ? 'Enter one Oracle SID.' : 'Enter one Oracle Service name.');
  return connectionType === 'sid' ? `jdbc:oracle:thin:@${host}:${port}:${identifier}` :
    `jdbc:oracle:thin:@//${host}:${port}/${identifier}`;
}

module.exports = { oracleJdbcEndpoint };
