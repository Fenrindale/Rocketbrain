'use strict';

const STORAGE_KEY = 'rocketbrain.jdbc.logSettings.v1';
const levels = new Set(['', 'INFO', 'FINE', 'FINEST']);
const validKey = key => typeof key === 'string' && /^(?:source|driver):[0-9a-f-]{36}$/iu.test(key);
const validScope = scope => typeof scope === 'string' && /^[0-9a-f]{64}$/u.test(scope);

// Persist only a source identifier, a revision fingerprint and the three
// choices in the dialog. Driver URLs, names, accounts and log output stay out.
function createJdbcLogSettingsState(state) {
  const saved = state.get(STORAGE_KEY);
  let entries = new Map();
  if (saved?.version === 1 && Array.isArray(saved.entries)) {
    for (const row of saved.entries.slice(-128)) {
      if (!validKey(row?.key) || !validScope(row.scope) || !levels.has(row.level) ||
          typeof row.captureSummary !== 'boolean') continue;
      entries.set(row.key, { key: row.key, scope: row.scope, level: row.level,
        captureSummary: row.captureSummary });
    }
  }
  let pending = Promise.resolve();
  return {
    get(key, scope) {
      if (!validKey(key) || !validScope(scope)) return null;
      const row = entries.get(key);
      return row?.scope === scope ? { level: row.level, captureSummary: row.captureSummary } : null;
    },
    save(key, scope, level, captureSummary, assertCurrent = () => {}) {
      if (!validKey(key) || !validScope(scope) || !levels.has(level) ||
          typeof captureSummary !== 'boolean') throw Error('Invalid JDBC log settings.');
      const update = async () => {
        assertCurrent();
        const next = new Map(entries);
        next.delete(key);
        if (level || captureSummary) next.set(key, { key, scope, level, captureSummary });
        while (next.size > 128) next.delete(next.keys().next().value);
        try {
          await state.update(STORAGE_KEY, { version: 1, entries: [...next.values()] });
        } catch {
          throw Object.assign(Error('Could not save JDBC log settings. Try again.'),
            { code: 'ROCKETBRAIN_JDBC_DIAGNOSTICS_STORE' });
        }
        entries = next;
        assertCurrent();
      };
      const result = pending.then(update);
      pending = result.catch(() => {});
      return result;
    }
  };
}

module.exports = { createJdbcLogSettingsState, STORAGE_KEY };
