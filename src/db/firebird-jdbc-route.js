'use strict';

const path = require('node:path');

const fail = message => Object.assign(Error(message), { code: 'ROCKETBRAIN_FIREBIRD_ROUTE' });
const validId = value => typeof value === 'string' && /^[a-f0-9-]{36}$/iu.test(value);
const validJar = value => typeof value === 'string' && path.isAbsolute(value) &&
  /\.jar$/iu.test(value) && value.length <= 4096 && !/[\x00-\x1f\x7f]/u.test(value) &&
  !/^[\\/]{2}/u.test(value);
const validHost = value => typeof value === 'string' &&
  /^(?:[A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?)$/u.test(value) &&
  !value.includes('..');
const validDatabase = value => typeof value === 'string' && value.length >= 1 &&
  value.length <= 512 && !/[?#;@\x00-\x1f\x7f]/u.test(value) &&
  (/^[A-Za-z][A-Za-z0-9_$.-]{0,127}$/u.test(value) ||
   /^(?:[A-Za-z]:\/|\/)[^\\]*\.fdb$/iu.test(value));

function firebirdProfile(input) {
  if (!validId(input?.id) || typeof input.name !== 'string' || !input.name.trim() ||
      input.name.length > 120 || /[\x00-\x1f\x7f]/u.test(input.name) ||
      typeof input.user !== 'string' || !input.user || input.user.length > 128 ||
      /[\x00-\x1f\x7f]/u.test(input.user) || !validJar(input.jar) ||
      input.connectionType !== 'default' || !validHost(input.host) ||
      !Number.isInteger(Number(input.port)) || Number(input.port) < 1 ||
      Number(input.port) > 65535 || !validDatabase(input.database)) {
    throw fail('Enter a Firebird host, port, database alias or absolute .fdb path, user, and local Jaybird JAR.');
  }
  return { id: input.id, name: input.name.trim(), host: input.host.toLowerCase(),
    port: Number(input.port), database: input.database, user: input.user,
    jar: path.normalize(input.jar), connectionType: 'default' };
}

function firebirdJdbcUrl(input) {
  const profile = firebirdProfile(input);
  return `jdbc:firebird://${profile.host}:${profile.port}/${profile.database}`;
}

module.exports = { firebirdProfile, firebirdJdbcUrl, validJar };
