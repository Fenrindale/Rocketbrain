'use strict';

const net = require('node:net');
const { dnsName } = require('./connection-security');
const { thisComputer } = require('./server-host');
const { readPostgresOptions, driverTls, certificateFile, tlsModes } = require('./postgresql-url-options');
const { isName, quoted: quotedName } = require('./postgresql-names');

const maxSql = 128 * 1024;
const { connectionValidationError } = require('./connection-test-diagnostics');
const fail = message => connectionValidationError('ROCKETBRAIN_POSTGRESQL', message);
/** The name of a database, which stands in the path of the URL. Capital letters, blanks, dots and dashes are part of it. */
const identifier = value => typeof value === 'string' && /^[^\s"\\,;/](?:[^"\\,;/\x00-\x1f\x7f]*[^\s"\\,;/])?$/u.test(value) &&
  !/[\x00-\x1f\x7f]/u.test(value) && value.isWellFormed() && Buffer.byteLength(value) <= 63;
const validPort = port => Number.isInteger(port) && port >= 1 && port <= 65535;
const denied = new Set(['INSERT', 'UPDATE', 'DELETE', 'MERGE', 'INTO', 'CREATE', 'ALTER', 'DROP', 'TRUNCATE', 'SET',
  'RESET', 'COPY', 'GRANT', 'REVOKE', 'CALL', 'DO', 'LOCK', 'VACUUM', 'REINDEX', 'CLUSTER', 'DISCARD', 'PREPARE',
  'EXECUTE', 'ANALYZE', 'NOTIFY', 'LISTEN', 'UNLISTEN', 'REFRESH', 'BEGIN', 'COMMIT', 'ROLLBACK']);
const functions = new Set(['NEXTVAL', 'SETVAL', 'SET_CONFIG', 'LO_IMPORT', 'LO_EXPORT', 'LO_CREATE', 'LO_UNLINK', 'LO_PUT', 'DBLINK']);
const serverControl = /^(?:PG_(?:ADVISORY_|TRY_ADVISORY_|READ_|WRITE_|LS_|STAT_FILE|RELOAD_CONF|ROTATE_LOGFILE|TERMINATE_BACKEND|CANCEL_BACKEND|CREATE_REPLICATION_SLOT|DROP_REPLICATION_SLOT)|DBLINK_)/;
const words = new Set(['SELECT', 'WITH', 'SHOW', 'VALUES', 'EXPLAIN', 'TABLE']);

const encoded = name => name.replace(/[^\p{L}\p{N}_$.-]/gu, encodeURIComponent);

function postgresJdbcEndpointUrl(value) {
  const { host, port, database } = value ?? {};
  if (typeof host !== 'string' || !net.isIP(host) && !dnsName(host) || !validPort(port) || !identifier(database)) {
    throw fail('Enter a PostgreSQL host, TCP port and database name for the JDBC URL.');
  }
  return `jdbc:postgresql://${net.isIP(host) === 6 ? '[' + host + ']' : host}:${port}/${encoded(database)}`;
}

/** The server of a PostgreSQL URL, the `query` behind it as it is written, and what the options in it mean. */
function readPostgresJdbcUrl(value) {
  if (typeof value !== 'string' || value.length > 2048) throw fail('Enter a PostgreSQL JDBC URL of at most 2048 characters.');
  const match = /^jdbc:postgresql:\/\/(\[[^[\]]+\]|[^:[\]/\s?#@,%]+)(?::([1-9][0-9]{0,4}))?\/([^/?#@,\s]+)(?:\?(.*))?$/su.exec(value);
  if (!match) throw fail('Use jdbc:postgresql://host:port/database with one host, options after ? and no user name or password.');
  let database;
  try { database = decodeURIComponent(match[3].replaceAll('+', ' ')); }
  catch { throw fail('Complete the percent signs in the database name of the PostgreSQL URL.'); }
  const endpoint = { host: match[1].replace(/^\[|\]$/gu, ''), port: Number(match[2] ?? 5432), database };
  postgresJdbcEndpointUrl(endpoint);
  return { endpoint, query: match[4] || '', options: readPostgresOptions(match[4]) };
}

const parsePostgresJdbcEndpoint = value => readPostgresJdbcUrl(value).endpoint;

/** What the data source window takes from a URL: the server, and those of its fields that the options of the URL decide. */
function postgresUrlValues(value) {
  const { endpoint, options: { schema, tls, ca } } = readPostgresJdbcUrl(value);
  return { ...endpoint, ...(schema !== undefined && { schema }), ...(tls !== undefined && { postgresqlTls: tls }), ...(ca !== undefined && { ca }) };
}

/** The options of a URL that the window has no field for. Another connection type would lose them. */
const postgresUrlExtras = value => readPostgresJdbcUrl(value).options.driver.map(([name]) => name);

function postgresqlRoute(value) {
  const connectionType = value?.connectionType ?? 'default';
  if (!['default', 'url-only'].includes(connectionType)) throw fail('Choose default or URL only PostgreSQL connection type.');
  let { host, port, database } = value ?? {}, query = '';
  const { schema, tls, ca } = value ?? {};
  if (connectionType === 'url-only') {
    const parsed = readPostgresJdbcUrl(value?.jdbcUrl), { options } = parsed;
    for (const key of ['host', 'port', 'database']) {
      if (value[key] !== undefined && value[key] !== parsed.endpoint[key]) {
        throw fail('The PostgreSQL JDBC URL conflicts with its host, port or database fields.');
      }
    }
    if (options.schema !== undefined && schema !== options.schema || options.tls !== undefined && tls !== options.tls || options.ca !== undefined && ca !== options.ca) {
      throw fail('The options of the PostgreSQL JDBC URL conflict with the schema or the SSL settings of the data source.');
    }
    ({ host, port, database } = parsed.endpoint);
    ({ query } = parsed);
  } else if (value?.jdbcUrl !== undefined && value.jdbcUrl !== postgresJdbcEndpointUrl({ host, port, database })) {
    throw fail('The computed PostgreSQL JDBC URL cannot override the connection fields.');
  }
  if (typeof host !== 'string' || !net.isIP(host) && !dnsName(host) || !validPort(port) || !identifier(database) || !isName(schema)) {
    throw fail('Enter a PostgreSQL host, TCP port, database name and schema name.');
  }
  if (!tlsModes.includes(tls)) throw fail('Choose on the SSH/SSL page how to connect to the PostgreSQL server.');
  if (tls === 'loopback' && !thisComputer(host)) {
    throw fail(`${host} is another computer. Choose on the SSH/SSL page whether the connection to it uses SSL.`);
  }
  const route = { host, port, database, schema, tls,
    ...(connectionType === 'url-only' && { connectionType, jdbcUrl: postgresJdbcEndpointUrl({ host, port, database }) + (query && '?' + query) }) };
  if (!ca) return route;
  if (!certificateFile(ca)) throw fail('Enter the whole path of the CA file of the PostgreSQL server on this computer.');
  return { ...route, ca };
}

/** The server reads this one like a name in a statement: without quotation marks it would make small letters of it. */
const searchPath = schema => /^[a-z_][a-z0-9_]*$/u.test(schema) ? schema : quotedName(schema);

function postgresJdbcUrl(value) {
  const route = postgresqlRoute(value);
  const { sslmode, ...tls } = driverTls(route);
  const options = new URLSearchParams({ currentSchema: searchPath(route.schema), sslmode,
    gssEncMode: 'disable', connectTimeout: '5', socketTimeout: '10', readOnlyMode: 'transaction', ...tls });
  if (route.connectionType === 'url-only') {
    for (const [name, text] of readPostgresJdbcUrl(route.jdbcUrl).options.driver) { options.delete(name); options.append(name, text); }
  }
  return `${postgresJdbcEndpointUrl(route)}?${options}`;
}

const startsIdentifier = character => Boolean(character && /[A-Za-z_\u0080-\uffff]/.test(character));
const identifierPart = character => Boolean(character && /[A-Za-z0-9_$\u0080-\uffff]/.test(character));

function quoted(sql, offset) {
  const quote = sql[offset];
  const escape = quote === "'" && /e/i.test(sql[offset - 1] || '') && !identifierPart(sql[offset - 2]);
  let value = '', cursor = offset + 1;
  while (cursor < sql.length) {
    if (escape && sql[cursor] === '\\') { cursor += 2; continue; }
    if (sql[cursor] === quote) {
      if (sql[cursor + 1] !== quote) return { end: cursor + 1, value };
      cursor++;
    }
    if (quote === '"') value += sql[cursor];
    cursor++;
  }
  throw fail('Complete the PostgreSQL quoted literal or identifier before running it.');
}

function skipComment(sql, offset) {
  let nesting = 1, cursor = offset + 2;
  while (cursor < sql.length) {
    if (sql.startsWith('/*', cursor)) { nesting++; cursor += 2; }
    else if (sql.startsWith('*/', cursor)) {
      cursor += 2;
      if (!--nesting) return cursor;
    } else cursor++;
    if (nesting > 32) throw fail('The PostgreSQL block comment is nested too deeply.');
  }
  throw fail('Close the PostgreSQL block comment before running the query.');
}

function rejectControl(token, isQuoted = false) {
  if (!isQuoted && denied.has(token) || functions.has(token) || serverControl.test(token)) {
    throw fail('The PostgreSQL query contains a write, control or server resource operation.');
  }
}

function validatePostgreSqlQuery(sql, { forPlan = false } = {}) {
  if (typeof sql !== 'string' || !sql.trim() || sql.includes('\0') || Buffer.byteLength(sql) > maxSql) {
    throw fail('Enter a PostgreSQL query of at most 128 KiB.');
  }
  let first, ended = false, previousBare;
  for (let cursor = 0; cursor < sql.length;) {
    const character = sql[cursor];
    if (/[ \t\r\n\f\v]/.test(character)) { cursor++; continue; }
    if (sql.startsWith('--', cursor)) {
      while (cursor < sql.length && sql[cursor] !== '\n' && sql[cursor] !== '\r') cursor++;
      continue;
    }
    if (sql.startsWith('/*', cursor)) { cursor = skipComment(sql, cursor); continue; }
    if (ended) throw fail('Run one PostgreSQL statement at a time.');
    if (character === ';') { ended = true; cursor++; continue; }
    if (!first && !startsIdentifier(character)) throw fail('Run a supported read-only PostgreSQL statement.');
    if (character === "'" || character === '"') {
      if (/(?:^|[^\w$])u&$/i.test(sql.slice(Math.max(0, cursor - 4), cursor))) throw fail('Use ordinary quoted PostgreSQL syntax in this query.');
      const item = quoted(sql, cursor);
      if (character === '"') rejectControl(item.value.toUpperCase(), true);
      cursor = item.end;
      continue;
    }
    if (character === '$') {
      const delimiter = /^\$(?:[A-Za-z_\u0080-\uffff][A-Za-z0-9_\u0080-\uffff]{0,62})?\$/.exec(sql.slice(cursor, cursor + 66))?.[0];
      if (delimiter) {
        const end = sql.indexOf(delimiter, cursor + delimiter.length);
        if (end === -1) throw fail('Close the PostgreSQL dollar-quoted string before running the query.');
        cursor = end + delimiter.length;
        continue;
      }
      if (/^\$[0-9]/.test(sql.slice(cursor, cursor + 2))) throw fail('Run PostgreSQL queries with literal values in this console.');
    }
    if (startsIdentifier(character)) {
      const start = cursor++;
      while (identifierPart(sql[cursor])) cursor++;
      const token = sql.slice(start, cursor).toUpperCase();
      if (!first) { first = token; if (!words.has(first)) throw fail('Run a supported read-only PostgreSQL statement.'); }
      if (previousBare === 'FOR' && ['SHARE', 'KEY', 'NO'].includes(token)) throw fail('Locking reads are unavailable in the PostgreSQL console.');
      rejectControl(token);
      previousBare = token;
      continue;
    }
    if (character === '`' || character === '\\') throw fail('Use PostgreSQL SQL without shell metacommands or backtick quoting.');
    cursor++;
  }
  if (!first) throw fail('Run a supported read-only PostgreSQL statement.');
  if (forPlan && first !== 'SELECT' && first !== 'WITH') throw fail('Choose a PostgreSQL SELECT or WITH SELECT statement.');
  return sql;
}

module.exports = { postgresqlRoute, postgresJdbcUrl, postgresJdbcEndpointUrl, parsePostgresJdbcEndpoint, postgresUrlValues, postgresUrlExtras,
  postgresName: identifier, searchPath, validatePostgreSqlQuery };
