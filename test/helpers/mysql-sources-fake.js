'use strict';

// The real src/db/mysql-sources.js on servers, profile managers and a workbench that exist in memory only, for the tests of all who use the sources.
// A test changes the servers: a password, a schema, a failure, a door that lets nothing through for a while.

const { identifyConnection } = require('../../src/db/connection-security');
const { createMysqlSources } = require('../../src/db/mysql-sources');
const { sessionOwner } = require('../../src/db/session-control');
const { autoLevel } = require('../../src/db/introspection-levels');

const settle = async () => { for (let turn = 0; turn < 8; turn++) await new Promise(resolve => setImmediate(resolve)); };
const idOf = letter => `${letter.repeat(8)}-0000-4000-8000-000000000000`;
/** An error as MysqlService throws it: its own sentence, with the code and the state of the server. */
const serviceError = (code, message, more) => Object.assign(Error(message), { code, ...more });
const refused = () => serviceError('ECONNREFUSED', 'The MySQL server refused the connection. Check its address and port.', { errno: -4078 });
const wrongPassword = () => serviceError('ER_ACCESS_DENIED_ERROR', 'MySQL rejected the user name or password.', { errno: 1045, sqlState: '28000' });
const lost = () => serviceError('PROTOCOL_CONNECTION_LOST', 'The database connection was lost. Reconnect this console explicitly; a write may have completed.');
const readTooLong = () => serviceError('ROCKETBRAIN_TIMEOUT', 'The query exceeded 120000 ms.');

/** A catalog as MysqlService.metadata() gives it. `tables`: names, or whole tables, and also { name, kind: 'procedure' | 'function' | 'trigger', table } for what else a schema has. */
function catalogOf(database, tables = [], more) {
  const objects = tables.map(table => typeof table === 'string' ? { name: table } : table).map(table => ({ kind: 'table', columns: [{ name: 'id', type: 'int', primaryKey: true, nullable: false, ordinal: 1 }], indexes: [], foreignKeys: [], checks: [], ...table }));
  return { database, revision: 1, scope: 'database', complete: true, dialect: 'mariadb', serverVersion: '11.4.4-MariaDB', sqlMode: ['STRICT_TRANS_TABLES'], tableNameCaseSensitive: true, semanticContextObserved: true,
    tables: objects.filter(({ kind }) => kind === 'table'), views: objects.filter(({ kind }) => kind === 'view'), routines: objects.filter(({ kind }) => ['procedure', 'function'].includes(kind)).map(({ name, kind }) => ({ name, type: kind.toUpperCase() })),
    triggers: objects.filter(({ kind }) => kind === 'trigger').map(({ name, table }) => ({ name, table, timing: 'BEFORE', event: 'INSERT' })),
    coverage: { tables: 'loaded', columns: 'loaded', indexes: 'loaded', foreignKeys: 'loaded', checks: 'loaded', routines: 'loaded', triggers: 'loaded' }, warnings: [], ...more };
}

/**
 * A server: { schemas: { name: [table] }, version, uid, password, failure, failures: { schema: error }, collations: [name], users: [[name, host]], account: 'name@host' }, to be changed by the test.
 * Without `users` it refuses to tell them, as a server does for an account without rights; without `account` that one is not told either. `failure` ends each login, `failures` the
 * read of a schema. shut(name) => open: nothing passes 'login' or the read of a schema meanwhile. It counts `logins`, `reads` (schemas, in their order), `levels` (what each of them
 * was read with) and `open` connections.
 */
function fakeServer({ schemas = { shop: ['orders'] }, version = '11.4.4-MariaDB', uid = 'server-id', password = 'right', failure, failures = {}, collations = [], users, account } = {}) {
  const doors = new Map();
  return { schemas: structuredClone(schemas), version, uid, password, failure, failures, collations, users, account, lists: 0, logins: 0, reads: [], levels: [], refreshed: [], open: new Set(),
    shut(name) { const { promise, resolve } = Promise.withResolvers(); doors.set(name, promise); return () => { doors.delete(name); resolve(); }; },
    pass: async name => { await doors.get(name); } };
}

/** What a MysqlService does for the sources, against such a server. It logs in with its first question. */
function fakeService(server, config, { sharedSessionId = 'default' } = {}) {
  const { promise: closed, reject } = Promise.withResolvers(), sessions = new Map(['default', sharedSessionId].map(id => [id, { connected: false, inTransaction: false, outcomeUnknown: false, needsReconnect: false }]));
  let login, revision = 0, stops = []; closed.catch(() => {});
  const through = name => Promise.race([server.pass(name), closed, new Promise((_, stop) => { stops.push(stop); })]), service = { server, config, sharedSessionId, sessions, isDisposed: false };
  const connected = async () => {
    if (service.isDisposed) throw serviceError('ROCKETBRAIN_CLOSED', 'The MySQL connection has been closed.');
    await (login ??= (async () => {
      server.logins++; await through('login');
      if (server.failure) throw server.failure; if (config.password !== server.password) throw wrongPassword();
      server.open.add(service);
    })().catch(error => { login = undefined; throw error; }));
  };
  const catalog = schema => catalogOf(schema, server.schemas[schema], { revision: ++revision, serverVersion: server.version, dialect: /mariadb/iu.test(server.version) ? 'mariadb' : 'mysql' });
  // Level 1 has the names of the columns only, as readMetadata() leaves them.
  const namesOf = object => ({ name: object.name, kind: object.kind, unread: true, columns: object.columns.map(({ name }) => ({ name })), indexes: [], foreignKeys: [], checks: [] });
  const atLevel = (found, level) => level === 3 ? found : level === 2 ? { ...found, level } : { ...found, level, tables: found.tables.map(namesOf), views: found.views.map(namesOf), coverage: { ...found.coverage, columns: 'partial', indexes: 'partial', foreignKeys: 'partial', checks: 'partial' } };
  return Object.assign(service, {
    connectMetadata: connected, getMetadataSessionState: () => ({ connected: server.open.has(service), connectionId: 1 }),
    async metadata(schema = config.database, { level = 3 } = {}) {
      await connected(); server.reads.push(schema); await through(schema);
      if (server.failures[schema]) throw server.failures[schema];
      const read = typeof level === 'string' ? autoLevel(level, server.schemas[schema]?.length ?? 0) : level; server.levels.push([schema, level]); return atLevel(catalog(schema), read);
    },
    async refreshCatalog({ before, names, fingerprints, assertCurrent }) {
      await connected(); server.refreshed.push(names); await through(before.database); assertCurrent();
      const now = catalog(before.database), isWanted = ({ name }) => !names || names.includes(name), kept = list => list.filter(item => !isWanted(item));
      return { catalog: { ...now, ...before.level && { level: before.level, coverage: before.coverage }, tables: [...kept(before.tables), ...now.tables.filter(isWanted)], views: [...kept(before.views), ...now.views.filter(isWanted)] }, fingerprints: new Map([...fingerprints, ['read', revision]]),
        processed: names, report: { mode: names ? 'selected' : 'incremental', database: before.database, refreshed: names ?? [], failed: [] } };
    },
    async _metadataQuery(sql) {
      await connected();
      if (/COLLATIONS/u.test(sql)) { server.lists++; await through('server objects'); return { rows: server.collations.map(name => [name]), truncated: false }; }
      if (/mysql\.user/u.test(sql)) { if (!server.users) throw serviceError('ER_TABLEACCESS_DENIED_ERROR', 'SELECT command denied.', { errno: 1142, sqlState: '42000' }); return { rows: server.users, truncated: false }; }
      if (/CURRENT_USER/u.test(sql)) return { rows: server.account ? [[server.account]] : [], truncated: false };
      const rows = /SCHEMATA/u.test(sql) ? Object.keys(server.schemas).map(name => [name]) : /server_u/u.test(sql) ? [[server.uid]] : /VERSION\(\)/u.test(sql) ? [[server.version, 'STRICT_TRANS_TABLES', 0]] : [[1]];
      return { rows, truncated: false };
    },
    schema: async () => { const { tables, views } = await service.metadata(); return [...tables, ...views]; },
    stopMetadata() { for (const stop of stops) stop(serviceError('ROCKETBRAIN_CANCELLED', 'The read was cancelled.')); stops = []; },
    getSessionControl: () => config.sessionControl ?? 'legacy', clientSessionId: (kind, id) => sessionOwner(config.sessionControl ?? 'legacy', kind, id, sharedSessionId),
    getSessionState(id = 'default') { if (!sessions.has(id)) throw Error('Open this console first.'); return { ...sessions.get(id) }; },
    async dispose() { if (service.isDisposed) return; service.isDisposed = true; server.open.delete(service); reject(serviceError('ROCKETBRAIN_CLOSED', 'The MySQL connection has been closed.')); }
  });
}

/**
 * Data sources by a letter, each with a server of its own: { a: { schemas, name, database, password, ... } }. The rest is given to createMysqlSources.
 * Answers { sources, state, rows, servers, passwords, asked, sessions, events, ids, service }:
 *   passwords  Map by letter: what is saved. Without one the user is asked: `answer(letter)` gives the password, or undefined for Cancel
 *   asked      the letters whose password the user was asked for
 *   sessions   consoles and data tabs of the window: { sourceId, id, db, kind, inTransaction, ... }, to be changed by the test
 *   events     'connected a', 'contents a shop read', ... in their order; clear it with events.length = 0
 */
function fakeSources({ servers: given = { a: {}, b: {} }, saved = ({ letter }) => letter !== undefined, answer = () => undefined, state = {}, workbench, sessionControl, ...options } = {}) {
  const letters = Object.keys(given), ids = Object.fromEntries(letters.map(letter => [letter, idOf(letter)])), letterOf = id => letters.find(letter => ids[letter] === String(id).toLowerCase()) ?? id;
  const servers = Object.fromEntries(letters.map(letter => [letter, fakeServer(given[letter])])), sessions = [], events = [], asked = [], passwords = new Map(), services = [];
  const rows = letters.map(letter => ({ id: ids[letter], revision: `${letter}-1`, profile: { id: ids[letter], name: letter.toUpperCase(), group: '', color: 'none', host: `${letter}.test`, port: 3306, user: 'dev', database: given[letter].database ?? 'shop',
    tls: { mode: 'disabled' }, ...sessionControl && { sessionControl }, ...given[letter].profile } }));
  for (const letter of letters) if (saved({ letter })) passwords.set(letter, servers[letter].password);
  Object.assign(state, { running: new Set(), connecting: new Set(), candidates: new Set(), switching: false, disposed: false, sampleData: false, desktop: true, db: { schema: async () => [], dispose: async () => {} }, schema: [], metadata: null, profile: null,
    tableLayoutConnection: undefined, label: 'No data source', mysql: false, epoch: 0, ...state });
  const configOf = (row, password) => identifyConnection({ host: row.profile.host, port: row.profile.port, user: row.profile.user, database: row.profile.database, password, sessionControl: row.profile.sessionControl, writeProtection: row.profile.writeProtection }, row.profile);
  const sources = createMysqlSources({ state, ...options,
    profiles: { list: () => structuredClone(rows), async connect(id, { quiet }) {
      const row = rows.find(one => one.id === id), letter = letterOf(id); let password = passwords.get(letter);
      if (password === undefined) { if (quiet) return false; asked.push(letter); password = await answer(letter); if (password === undefined) return false; }
      await sources.attach(configOf(row, password)); return true;
    } },
    openService(config, more) { const service = fakeService(servers[config.host.split('.')[0]], config, more); services.push(service); return service; },
    workbench: { sessionsOf: id => sessions.filter(session => session.sourceId === id), async closeSessions(id) { const own = sessions.filter(session => session.sourceId === id); for (const session of own) sessions.splice(sessions.indexOf(session), 1); return own.length; }, ...workbench } });
  sources.onDidChange(({ sourceId, kind, schema, from }) => events.push([kind, letterOf(sourceId), schema, from].filter(Boolean).join(' ')));
  return { sources, state, rows, servers, passwords, asked, sessions, events, ids, services, configOf, letterOf };
}

module.exports = { catalogOf, fakeServer, fakeService, fakeSources, idOf, lost, readTooLong, refused, serviceError, settle, wrongPassword };
