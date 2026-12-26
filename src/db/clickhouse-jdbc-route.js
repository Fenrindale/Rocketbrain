'use strict';

const path = require('node:path');

const { connectionValidationError } = require('./connection-test-diagnostics');
const fail = message => connectionValidationError('ROCKETBRAIN_CLICKHOUSE_ROUTE', message);
const validId = value => typeof value === 'string' && /^[a-f0-9-]{36}$/iu.test(value);
const validJar = value => typeof value === 'string' && path.isAbsolute(value) &&
  /\.jar$/iu.test(value) && value.length <= 4096 && !/[\x00-\x1f\x7f]/u.test(value) &&
  !/^[\\/]{2}/u.test(value);
const validHost = value => typeof value === 'string' &&
  /^(?:[A-Za-z0-9](?:[A-Za-z0-9._-]{0,251}[A-Za-z0-9])?)$/u.test(value) &&
  !value.includes('..');
// The server takes any name. What would end the name in a URL, or be read as an option there, is refused.
const validDatabase = value => typeof value === 'string' && value.length >= 1 && value.length <= 128 && value.trim() === value &&
  value.isWellFormed() && !/[?#;&=%/\\\x00-\x1f\x7f]/u.test(value) && !/^\.{1,2}$/u.test(value);

function clickhouseProfile(input) {
  const authMode = input?.authMode ?? 'user-password';
  if (!validId(input?.id) || typeof input.name !== 'string' || !input.name.trim() ||
      input.name.length > 120 || /[\x00-\x1f\x7f]/u.test(input.name) ||
      !['user-password', 'no-auth'].includes(authMode) ||
      typeof input.user !== 'string' || input.user.length > 128 ||
      (authMode === 'user-password' && !input.user) ||
      (authMode === 'no-auth' && input.user !== '') ||
      /[\x00-\x1f\x7f]/u.test(input.user) || !validJar(input.jar) ||
      input.connectionType !== 'default' || !validHost(input.host) ||
      !Number.isInteger(Number(input.port)) || Number(input.port) < 1 ||
      Number(input.port) > 65535 || !input.database) {
    throw fail('Enter a ClickHouse host, HTTP port, database, user, and local ClickHouse JDBC JAR.');
  }
  if (!validDatabase(input.database))
    throw fail('Enter the ClickHouse database by its name, without ? # ; & = % / \\ and without a blank at its beginning or end.');
  return { id: input.id, name: input.name.trim(), host: input.host.toLowerCase(),
    port: Number(input.port), database: input.database, user: input.user,
    authMode, jar: path.normalize(input.jar), connectionType: 'default' };
}

function clickhouseJdbcUrl(input) {
  const profile = clickhouseProfile(input);
  return `jdbc:clickhouse://${profile.host}:${profile.port}/${encodeURIComponent(profile.database)}`;
}

module.exports = { clickhouseProfile, clickhouseJdbcUrl, validJar };
