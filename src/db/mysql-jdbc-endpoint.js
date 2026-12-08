'use strict';

const net = require('node:net');
const { dnsName } = require('./connection-security');

const { connectionValidationError } = require('./connection-test-diagnostics');
const fail = message => connectionValidationError('ROCKETBRAIN_MYSQL_JDBC', message);
const schemaName = value => typeof value === 'string' && !/[\0\r\n/?#@%]/u.test(value) && value.length <= 64;

function mysqlJdbcEndpointUrl(value) {
  const { provider, host, port, database } = value || {};
  if (!['mysql', 'mariadb'].includes(provider) || typeof host !== 'string' ||
      !net.isIP(host) && !dnsName(host) || !Number.isInteger(port) || port < 1 || port > 65535 ||
      !schemaName(database)) {
    throw fail('Enter a MySQL or MariaDB host, TCP port and optional database for the JDBC URL.');
  }
  const address = net.isIP(host) === 6 ? '[' + host + ']' : host;
  return `jdbc:${provider}://${address}:${port}${database ? '/' + database : ''}`;
}

function parseMysqlJdbcEndpoint(value, expectedProvider) {
  if (typeof value !== 'string' || value.length > 512) {
    throw fail('Enter a MySQL or MariaDB JDBC URL with one host and port.');
  }
  const match = /^jdbc:(mysql|mariadb):\/\/(\[[^\[\]]+\]|[^:[\]\/\s?#@,%]+):([1-9][0-9]{0,4})(?:\/([^/?#@%]*))?$/u.exec(value);
  if (!match || expectedProvider && match[1] !== expectedProvider) {
    throw fail('Use jdbc:mysql://host:port[/database] or jdbc:mariadb://host:port[/database] without credentials or URL options.');
  }
  const host = match[2].startsWith('[') ? match[2].slice(1, -1) : match[2];
  const endpoint = { provider: match[1], host, port: Number(match[3]), database: match[4] || '' };
  if (mysqlJdbcEndpointUrl(endpoint) !== value) {
    throw fail('Use a canonical JDBC URL with one host, port and optional database.');
  }
  return endpoint;
}

module.exports = { mysqlJdbcEndpointUrl, parseMysqlJdbcEndpoint };
