'use strict';

const path = require('node:path');

const { connectionValidationError } = require('./connection-test-diagnostics');
const fail = message => connectionValidationError('ROCKETBRAIN_FIREBIRD_ROUTE', message);
const validId = value => typeof value === 'string' && /^[a-f0-9-]{36}$/iu.test(value);
const validJar = value => typeof value === 'string' && path.isAbsolute(value) &&
  /\.jar$/iu.test(value) && value.length <= 4096 && !/[\x00-\x1f\x7f]/u.test(value) &&
  !/^[\\/]{2}/u.test(value);
const validHost = value => typeof value === 'string' &&
  /^(?:[A-Za-z0-9](?:[A-Za-z0-9._-]{0,251}[A-Za-z0-9])?)$/u.test(value) &&
  !value.includes('..');
// An alias or a path as the server knows it, with blanks, capitals and letters of any language. The driver hands everything between the
// slash and "?" to the server as it stands; ";" is refused because older drivers begin their options with it. A colon is a drive or part of
// a path: alone it would be read as another server.
const validDatabase = value => typeof value === 'string' && value.length >= 1 && value.length <= 512 && value.trim() === value &&
  value.isWellFormed() && !/[?;\x00-\x1f\x7f]/u.test(value) && (/^(?:[A-Za-z]:)?[\\/]/u.test(value) || !value.includes(':'));

function firebirdProfile(input) {
  if (!validId(input?.id) || typeof input.name !== 'string' || !input.name.trim() ||
      input.name.length > 120 || /[\x00-\x1f\x7f]/u.test(input.name) ||
      typeof input.user !== 'string' || !input.user || input.user.length > 128 ||
      /[\x00-\x1f\x7f]/u.test(input.user) || !validJar(input.jar) ||
      input.connectionType !== 'default' || !validHost(input.host) ||
      !Number.isInteger(Number(input.port)) || Number(input.port) < 1 ||
      Number(input.port) > 65535 || !input.database) {
    throw fail('Enter a Firebird host, port, database alias or path on the server, user, and local Jaybird JAR.');
  }
  if (!validDatabase(input.database))
    throw fail('Enter the Firebird database as an alias or as its full path on the server, without "?" and ";" and without a blank at its beginning or end.');
  return { id: input.id, name: input.name.trim(), host: input.host.toLowerCase(),
    port: Number(input.port), database: input.database, user: input.user,
    jar: path.normalize(input.jar), connectionType: 'default' };
}

function firebirdJdbcUrl(input) {
  const profile = firebirdProfile(input);
  return `jdbc:firebird://${profile.host}:${profile.port}/${profile.database}`;
}

/**
 * The URL a Firebird connection is made with. Without a character set Firebird takes the bytes of a text as they come: an accented letter
 * is stored as two in a column of another character set, and nothing says so. A character set the user wrote stays.
 */
function firebirdUrlWithCharacterSet(url) {
  if (!/^jdbc:firebird(?:sql)?:/iu.test(url) || /[?&;](?:encoding|(?:isc_dpb_)?lc_ctype|char_?set|(?:isc_dpb_)?local_?encoding)=/iu.test(url)) return url;
  return url + (!url.includes('?') ? '?' : /[?&;]$/u.test(url) ? '' : '&') + 'encoding=UTF8';
}

module.exports = { firebirdProfile, firebirdJdbcUrl, firebirdUrlWithCharacterSet, validJar };
