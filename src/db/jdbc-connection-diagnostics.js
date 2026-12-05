'use strict';

// Connection-attempt summaries are deliberately not JDBC driver logs. They
// contain only fields created here; driver messages, URL, user and password
// never enter this store or a file.
function createJdbcConnectionDiagnostics({ now = () => Date.now() } = {}) {
  const enabled = new Set();
  const attempts = new Map();
  const knownCategories = new Map([
    ['ROCKETBRAIN_JDBC_JAR', 'driver-approval'],
    ['ROCKETBRAIN_JDBC_CLASS', 'driver-class'],
    ['ROCKETBRAIN_JDBC_JAVA', 'java-runtime'],
    ['ROCKETBRAIN_JDBC_CONNECTION', 'connection'],
    ['ROCKETBRAIN_JDBC_PROFILE', 'profile'],
    ['ROCKETBRAIN_JDBC_SOURCE', 'source'],
    ['ROCKETBRAIN_JDBC_CANCELLED', 'cancelled'],
    ['ROCKETBRAIN_JDBC_TIMEOUT', 'timeout']
  ]);
  const validKey = key => typeof key === 'string' && /^(source|driver):[0-9a-f-]{36}$/iu.test(key);
  const requireKey = key => {
    if (!validKey(key)) throw Error('Choose a current JDBC data source.');
  };
  return {
    setEnabled(key, value) {
      requireKey(key);
      if (value === true) enabled.add(key);
      else { enabled.delete(key); attempts.delete(key); }
    },
    isEnabled(key) { requireKey(key); return enabled.has(key); },
    last(key) {
      requireKey(key);
      return attempts.has(key) ? { ...attempts.get(key) } : null;
    },
    async capture(key, operation) {
      requireKey(key);
      if (!enabled.has(key)) return operation();
      const started = now();
      const record = (outcome, category) => {
        if (!enabled.has(key)) return;
        const completed = now();
        attempts.set(key, { outcome, category, capturedAt: new Date(completed).toISOString(),
          durationMs: Math.max(0, Math.round(completed - started)) });
      };
      try {
        const result = await operation();
        record('connected', 'none');
        return result;
      } catch (cause) {
        record('failed', knownCategories.get(cause?.code) || 'connection');
        throw cause;
      }
    },
    clear() { enabled.clear(); attempts.clear(); }
  };
}

module.exports = { createJdbcConnectionDiagnostics };
