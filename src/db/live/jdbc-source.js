'use strict';

const { runJdbc, openJdbcSession, reportQuery } = require('../jdbc');
const { startJdbcProcess } = require('./jdbc-process');

// How each engine names the place a console works in. These switch the database itself, the others a schema in it.
const SWITCHES = { sqlserver: 'catalog', clickhouse: 'catalog', mysql: 'catalog', mariadb: 'catalog', firebird: null };
/** What a console of a dialect changes to work elsewhere: 'catalog', 'schema', or null where there is one place only. */
const switchOf = dialect => Object.hasOwn(SWITCHES, dialect) ? SWITCHES[dialect] : 'schema';
const RETRIES = 8, RETRY_MS = 500;
const DIALECTS = [[/^jdbc:mysql:/iu, 'mysql'], [/^jdbc:mariadb:/iu, 'mariadb'], [/^jdbc:postgresql:/iu, 'postgresql'], [/^jdbc:sqlserver:/iu, 'sqlserver'],
  [/^jdbc:oracle:/iu, 'oracle'], [/^jdbc:h2:/iu, 'h2'], [/^jdbc:hsqldb:/iu, 'hsqldb'], [/^jdbc:derby:/iu, 'derby'], [/^jdbc:firebird(?:sql)?:/iu, 'firebird'],
  [/^jdbc:(?:ch|clickhouse):/iu, 'clickhouse'], [/^jdbc:sqlite:/iu, 'sqlite'], [/^jdbc:duckdb:/iu, 'duckdb']];
const dialectOf = url => DIALECTS.find(([pattern]) => pattern.test(url))?.[1] ?? 'generic';

/** Only one process at a time can open the file behind such a URL. */
const embedded = url => /^jdbc:(?:h2:file:|hsqldb:file:|derby:(?!\/\/))/iu.test(url);
const taken = error => error.vendorCode === 90020 || /^XSDB6$|^XJ040$/u.test(error.sqlState ?? '') || /already in use|lock file|another instance of derby|lockacquisition/iu.test(error.message);

/** The URL of a console. Database Explorer reads with options that refuse writing or end a long statement. */
function consoleUrl(url) {
  if (/^jdbc:h2:/iu.test(url)) return url.replace(/;ACCESS_MODE_DATA=r(?=;|$)/iu, '');
  if (/^jdbc:hsqldb:file:/iu.test(url)) return url.replace(/;readonly=true(?=;|$)/iu, '') + (/;shutdown=/iu.test(url) ? '' : ';shutdown=true');
  if (/^jdbc:postgresql:/iu.test(url)) {
    const at = url.indexOf('?');
    if (at < 0) return url;
    const options = new URLSearchParams(url.slice(at + 1));
    for (const name of ['readOnlyMode', 'socketTimeout']) options.delete(name);
    return url.slice(0, at) + (options.size ? '?' + options : '');
  }
  return url;
}

/** The process of one JDBC data source, started for its first connection and ended after its last one. */
function createJdbcSource({ engine, dialect, profile, credential, getJavaHome, getMemory, database, start = startJdbcProcess, wait = ms => new Promise(resolve => setTimeout(resolve, ms)) }) {
  const route = { ...credential, url: consoleUrl(credential.url) }, name = dialect ?? dialectOf(route.url);
  let running, open = 0, closing = Promise.resolve();
  async function current() {
    await closing;
    if (running) { const found = await running.catch(() => undefined); if (found && !found.closed()) return found; running = undefined; }
    const starting = running = start({ javaHome: getJavaHome(), profile, memory: getMemory?.() });
    starting.catch(() => { if (running === starting) running = undefined; });
    return starting;
  }
  async function leave() {
    if (--open > 0 || !running) return;
    const last = running; running = undefined;
    closing = last.then(found => found.close(), () => {}).catch(() => {});
    await closing;
  }
  async function connect(options) {
    open++;
    try {
      const found = await current();
      let connection;
      for (let turn = 0; ; turn++) {
        try { connection = await found.connect({ ...options, credential: route }); break; }
        catch (error) {
          // Database Explorer may still be reading the file in a process of its own.
          if (!embedded(route.url) || !taken(error) || turn >= RETRIES || options?.signal?.aborted) throw error;
          await wait(RETRY_MS);
        }
      }
      const { close } = connection; let left = false;
      return { ...connection, async close() { if (left) return; left = true; try { await close(); } finally { await leave(); } } };
    } catch (error) { await leave(); throw error; }
  }
  return {
    engine, dialect: name, database, embedded: embedded(route.url), switches: switchOf(name), connect, running: () => open > 0,
    /** Reads for Database Explorer. */
    async report(options) {
      if (options.operation === 'query') reportQuery(route.url, options.sql);
      const connection = await connect({ autocommit: true, readOnly: true, signal: options.signal });
      try { return await connection.report(options); } finally { await connection.close(); }
    },
    async close() { const last = running; running = undefined; await last?.then(found => found.close(), () => {}); }
  };
}

/** The sources whose consoles are open. Consoles of one data source share a process, and Database Explorer joins it. */
function createJdbcSources({ getJavaHome, getMemory, start, wait, read = runJdbc, openSession = openJdbcSession } = {}) {
  const sources = new Map();
  const keyOf = credential => JSON.stringify([consoleUrl(credential.url), credential.user, credential.password ?? '']);
  const find = credential => { const source = credential?.url && sources.get(keyOf(credential)); return source?.running() ? source : undefined; };
  function source({ engine, dialect, profile, credential, database }) {
    const key = keyOf(credential), known = sources.get(key);
    if (known?.running()) return known;
    const made = createJdbcSource({ engine, dialect, profile, credential, database, getJavaHome, getMemory, start, wait });
    sources.set(key, made);
    return made;
  }
  return {
    source, find,
    /** runJdbc for Database Explorer: through the process of the consoles while one is open. */
    run(options) { const found = find(options.credential); return found ? found.report(options) : read(options); },
    /** openJdbcSession for the engines whose explorer keeps its connection. */
    async openSession(options) {
      if (!embedded(options.credential.url)) return openSession(options);
      // The file belongs to one process, so the explorer connects where the consoles will.
      const connection = await source({ engine: 'derby', profile: options.profile, credential: options.credential }).connect({ autocommit: true, signal: options.signal });
      try {
        return { catalog: await connection.report({ operation: 'catalog', signal: options.signal }), close: connection.close,
          run: async request => { if (request.operation === 'query') reportQuery(options.credential.url, request.sql); return connection.report(request); } };
      } catch (error) { await connection.close(); throw error; }
    },
    async dispose() { await Promise.allSettled([...sources.values()].map(item => item.close())); sources.clear(); }
  };
}

module.exports = { createJdbcSource, createJdbcSources, consoleUrl, dialectOf, switchOf };
