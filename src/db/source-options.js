'use strict';

const { EventEmitter } = require('node:events');
const { levels } = require('./transaction-isolation');

/**
 * What the tab Options of Data Sources and Drivers says of the connections of a data source (docs/desktop-05720-data-source-options.md). It is kept
 * beside the source and not in it, so a change of it needs no other connection and works for every engine alike. A source without a record has DEFAULTS.
 */
const KEY = 'rocketbrain.database.sourceOptions.v1';
const DEFAULTS = Object.freeze({ readOnly: false, transaction: 'auto', isolation: '', timeZone: '', keepAlive: false, keepAliveSeconds: 60,
  autoDisconnect: false, autoDisconnectSeconds: 300, startupScript: '', autoSync: true });
const MOST_SECONDS = 86400, LONGEST_SCRIPT = 8000;
const fail = message => Object.assign(Error(message), { code: 'ROCKETBRAIN_DIALOG' });

const isSeconds = value => Number.isInteger(value) && value >= 1 && value <= MOST_SECONDS;
const CHECKS = {
  readOnly: value => typeof value === 'boolean', keepAlive: value => typeof value === 'boolean', autoDisconnect: value => typeof value === 'boolean', autoSync: value => typeof value === 'boolean',
  transaction: value => value === 'auto' || value === 'manual',
  isolation: value => value === '' || levels.includes(value),
  // A name such as Asia/Seoul or an offset such as +09:00: nothing that could end the text it is sent in.
  timeZone: value => typeof value === 'string' && /^[A-Za-z0-9_+\-:/]{0,64}$/u.test(value),
  keepAliveSeconds: isSeconds, autoDisconnectSeconds: isSeconds,
  startupScript: value => typeof value === 'string' && value.length <= LONGEST_SCRIPT && !value.includes('\0')
};
const WRONG = {
  isolation: 'Choose an isolation level of the list.', timeZone: 'Enter a time zone such as Asia/Seoul, UTC or +09:00.',
  keepAliveSeconds: `Enter from 1 to ${MOST_SECONDS} seconds for the keep-alive query.`, autoDisconnectSeconds: `Enter from 1 to ${MOST_SECONDS} seconds for Auto-disconnect.`,
  startupScript: `Enter a startup script of at most ${LONGEST_SCRIPT} characters.`
};

/** The options with these changes. Throws for a value that is none, and for a name nobody knows. */
function changedOptions(before, changes) {
  if (!changes || typeof changes !== 'object' || Array.isArray(changes)) throw fail('The options of the data source are not valid.');
  const next = { ...DEFAULTS, ...before };
  for (const [name, value] of Object.entries(changes)) {
    if (!Object.hasOwn(CHECKS, name) || !CHECKS[name](value)) throw fail(WRONG[name] ?? 'The options of the data source are not valid.');
    next[name] = value;
  }
  return next;
}
/** A record as it was kept: what is not valid in it has its default. */
function readOptions(record) {
  const kept = record && typeof record === 'object' && !Array.isArray(record) ? record : {};
  return Object.fromEntries(Object.keys(DEFAULTS).map(name => [name, Object.hasOwn(kept, name) && CHECKS[name](kept[name]) ? kept[name] : DEFAULTS[name]]));
}
const sameOptions = (one, other) => Object.keys(DEFAULTS).every(name => one[name] === other[name]);

/** What the settings of a session say that a MySQL or MariaDB source has had in its own record until now. They count until its options are saved for the first time. */
function optionsOf(profile) {
  const { initialSql = '', keepAliveSeconds = 0, idleSeconds = 0 } = profile?.sessionLifecycle ?? {};
  return { ...DEFAULTS, ...(initialSql && { startupScript: initialSql }), ...(keepAliveSeconds && { keepAlive: true, keepAliveSeconds }),
    ...(idleSeconds && { autoDisconnect: true, autoDisconnectSeconds: idleSeconds }) };
}

const quoted = zone => `'${zone}'`;
const ZONES = {
  postgresql: zone => `SET TIME ZONE ${quoted(zone)}`, cockroach: zone => `SET TIME ZONE ${quoted(zone)}`, h2: zone => `SET TIME ZONE ${quoted(zone)}`, firebird: zone => `SET TIME ZONE ${quoted(zone)}`,
  mysql: zone => `SET time_zone = ${quoted(zone)}`, mariadb: zone => `SET time_zone = ${quoted(zone)}`, oracle: zone => `ALTER SESSION SET TIME_ZONE = ${quoted(zone)}`
};
const hasTimeZone = dialect => Object.hasOwn(ZONES, dialect);
/** What a new connection runs before anybody works with it: the time zone, then the startup script statement by statement. */
function startupStatements({ timeZone, startupScript }, dialect) {
  const { splitVisibleStatements } = require('./query-execution-settings');
  return [...(timeZone && hasTimeZone(dialect) ? [ZONES[dialect](timeZone)] : []),
    ...(startupScript.trim() ? splitVisibleStatements(startupScript, { dialect }).map(({ firstCode, lastCode }) => startupScript.slice(firstCode, lastCode)) : [])];
}

/**
 * What a read-only data source says to a statement of a console that may change something, or undefined for one that it runs. The statement is not sent
 * then, and its user can run it all the same: the source is protected from a slip and not from its user, as in the original.
 */
function refusedWrite(sql, dialect) {
  const { mayWrite } = require('./live/read-only'), { words } = require('./sql-lexis');
  if (!mayWrite(sql, dialect)) return undefined;
  const isDdl = ['CREATE', 'ALTER', 'DROP', 'TRUNCATE', 'RENAME', 'COMMENT', 'GRANT', 'REVOKE'].includes(words(sql, dialect)[0]?.word);
  return `The data source is read-only. This ${isDdl ? 'DDL statement' : 'statement may change data and'} was not run.`;
}

/** `state` keeps the options of the sources of this project, `global` those of the sources that every project has (locate). */
function createSourceOptions({ state, global }) {
  let isGlobal = () => false;
  const events = new EventEmitter(); events.setMaxListeners(0);
  const recordsOf = store => { const kept = store?.get(KEY); return kept && typeof kept === 'object' && !Array.isArray(kept) ? kept : {}; };
  // A source can go from the project to all projects, and its options are then still where they were.
  const recordOf = id => typeof id === 'string' ? recordsOf(state)[id] ?? recordsOf(global)[id] : undefined;
  async function write(id, record) {
    const own = global && isGlobal(id) ? global : state;
    for (const store of new Set([own, state, global])) {
      const kept = recordsOf(store), { [id]: before, ...others } = kept;
      if (store === own && record) await store.update(KEY, { ...others, [id]: record });
      else if (before !== undefined) await store.update(KEY, others);
    }
  }
  return {
    /** Tells which sources every project has: `isOfAll(id)`. */
    locate(isOfAll) { isGlobal = isOfAll; },
    has: id => recordOf(id) !== undefined,
    get: id => readOptions(recordOf(id)),
    /** Keeps the options and tells the open connections of the source. */
    async set(id, options) {
      const next = changedOptions(undefined, options);
      await write(id, next);
      events.emit('change', id);
      return next;
    },
    async forget(id) { if (recordOf(id) !== undefined) { await write(id); events.emit('change', id); } },
    onDidChange(listener) { events.on('change', listener); return { dispose: () => events.off('change', listener) }; },
    /** The options of one source, for its connections: `read()` gives them as they are at that moment. `profile` is asked while the source has no record of its own. */
    of(id, profile) {
      const own = this;
      return { read: () => own.has(id) || !profile ? own.get(id) : optionsOf(profile), onDidChange: listener => own.onDidChange(changed => { if (changed === id) listener(); }) };
    }
  };
}

module.exports = { DEFAULTS, KEY, changedOptions, createSourceOptions, hasTimeZone, optionsOf, refusedWrite, sameOptions, startupStatements };
