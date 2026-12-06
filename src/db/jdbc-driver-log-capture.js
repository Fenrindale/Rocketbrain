'use strict';

const supported = new Map([
  ['org.mariadb.jdbc.Driver', 'mariadb'],
  ['org.postgresql.Driver', 'postgresql'],
  ['com.mysql.cj.jdbc.Driver', 'mysql']
]);
const levels = new Set(['INFO', 'FINE', 'FINEST']);
const recordLevels = new Set(['SEVERE', 'WARNING', 'INFO', 'CONFIG', 'FINE', 'FINER', 'FINEST']);
const validKey = key => typeof key === 'string' && /^(source|driver):[0-9a-f-]{36}$/iu.test(key);
const validScope = scope => typeof scope === 'string' && /^[a-f0-9]{64}$/u.test(scope);

// Only the worker's fixed JUL record metadata is retained. The message,
// parameters, stack trace, SQL and credentials are never requested from it.
function createJdbcDriverLogCapture({ now = () => Date.now() } = {}) {
  const settings = new Map(), captures = new Map();
  const requireSource = (key, scope) => {
    if (!validKey(key) || !validScope(scope)) throw Error('Choose a current approved JDBC data source.');
  };
  const current = (key, scope) => {
    requireSource(key, scope);
    const setting = settings.get(key);
    if (setting && setting.scope !== scope) { settings.delete(key); captures.delete(key); return null; }
    return setting || null;
  };
  return {
    configure(key, scope, level) {
      requireSource(key, scope);
      if (level === '') { settings.delete(key); captures.delete(key); return; }
      if (!levels.has(level)) throw Error('Choose INFO, FINE, or FINEST.');
      settings.set(key, { scope, level });
      captures.delete(key);
    },
    level(key, scope) { return current(key, scope)?.level || ''; },
    begin(key, scope, driverClass) {
      const setting = current(key, scope);
      if (!setting) return {};
      const provider = supported.get(driverClass);
      if (!provider) throw Error('This approved JDBC driver has no supported logger.');
      const capture = { provider, configuredLevel: setting.level, events: [], truncated: false };
      captures.set(key, capture);
      return { logLevel: setting.level, onDriverLog: event => {
        if (settings.get(key) !== setting || captures.get(key) !== capture ||
            event?.provider !== provider || !recordLevels.has(event?.level)) return;
        if (capture.events.length >= 128) { capture.truncated = true; return; }
        capture.events.push({ at: new Date(now()).toISOString(), level: event.level });
      } };
    },
    last(key, scope) {
      if (!current(key, scope)) return null;
      const capture = captures.get(key);
      return capture ? { provider: capture.provider, configuredLevel: capture.configuredLevel,
        events: capture.events.map(event => ({ ...event })), truncated: capture.truncated } : null;
    },
    clear() { settings.clear(); captures.clear(); }
  };
}

module.exports = { createJdbcDriverLogCapture, supportedJdbcLogProvider: driverClass => supported.get(driverClass) || null };
