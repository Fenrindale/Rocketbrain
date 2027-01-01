'use strict';

const { runJdbc, openJdbcSession, reportQuery } = require('../jdbc');
const { startJdbcProcess } = require('./jdbc-process');
const { failure } = require('./process-lines');
const { engineSentenceOf, withEngineSentence, withoutPassword } = require('../jdbc-safe-error');

// How each engine names the place a console works in. These switch the database itself, the others a schema in it.
const SWITCHES = { sqlserver: 'catalog', clickhouse: 'catalog', mysql: 'catalog', mariadb: 'catalog', firebird: null };
/** What a console of a dialect changes to work elsewhere: 'catalog', 'schema', or null where there is one place only. */
const switchOf = dialect => Object.hasOwn(SWITCHES, dialect) ? SWITCHES[dialect] : 'schema';
const RETRIES = 8, RETRY_MS = 500, QUERY_MS = 60000;
// No connection of these can be made read-only: the driver of H2 does not keep it, and that of DuckDB refuses to be asked. What is read for Database
// Explorer was looked at before it is sent.
const UNGUARDED = new Set(['h2', 'duckdb']);
const DIALECTS = [[/^jdbc:mysql:/iu, 'mysql'], [/^jdbc:mariadb:/iu, 'mariadb'], [/^jdbc:postgresql:/iu, 'postgresql'], [/^jdbc:sqlserver:/iu, 'sqlserver'],
  [/^jdbc:oracle:/iu, 'oracle'], [/^jdbc:h2:/iu, 'h2'], [/^jdbc:hsqldb:/iu, 'hsqldb'], [/^jdbc:derby:/iu, 'derby'], [/^jdbc:firebird(?:sql)?:/iu, 'firebird'],
  [/^jdbc:(?:ch|clickhouse):/iu, 'clickhouse'], [/^jdbc:sqlite:/iu, 'sqlite'], [/^jdbc:duckdb:/iu, 'duckdb']];
const dialectOf = url => DIALECTS.find(([pattern]) => pattern.test(url))?.[1] ?? 'generic';

/** Only one process at a time can open the file behind such a URL. */
const embedded = url => /^jdbc:(?:h2:(?!tcp:|ssl:|mem:)|hsqldb:(?!hsqls?:|https?:|mem:|res:|\.$)|derby:(?!\/\/)|duckdb:(?!$|[?;]|:memory:))/iu.test(url);
const taken = error => error.vendorCode === 90020 || /^XSDB6$|^XJ040$/u.test(error.sqlState ?? '') ||
  /already in use|lock file|another instance of derby|lock ?acquisition|file is already open in|could not set lock on file/iu.test(engineSentenceOf(error) ?? error.message);
/** The files of a driver and its class. */
const filesOf = ({ driverClass, sha256, libraries = [] } = {}) => [driverClass, sha256, libraries.map(item => item.sha256)];
/** The first connection decides for all others of the database, also in a server of H2, whether they may write. */
const readsOnly = url => /^jdbc:h2:.*;ACCESS_MODE_DATA=r(?=;|$)/iu.test(url);

/** The URL of a console. Database Explorer reads with options that refuse writing or end a long statement. */
function consoleUrl(url) {
  if (/^jdbc:h2:/iu.test(url)) return url.replace(/;ACCESS_MODE_DATA=r(?=;|$)/iu, '');
  if (/^jdbc:hsqldb:file:/iu.test(url)) return url.replace(/;readonly=true(?=;|$)/iu, '') + (/;shutdown=/iu.test(url) ? '' : ';shutdown=true');
  if (/^jdbc:postgresql:/iu.test(url)) {
    const at = url.indexOf('?');
    if (at < 0) return url;
    const options = [...new URLSearchParams(url.slice(at + 1))], reads = options.findIndex(([name]) => name === 'readOnlyMode');
    // Ten seconds right before it are for what Database Explorer reads as well. A limit that the user wrote stands behind it and holds for the consoles.
    const left = new URLSearchParams(options.filter(([name, value], index) => index !== reads && !(index === reads - 1 && name === 'socketTimeout' && value === '10')));
    return url.slice(0, at) + (left.size ? '?' + left : '');
  }
  return url;
}

/** The rows of a statement in the shape of runJdbc. */
function readRows({ results: [found] = [] }) {
  if (!found?.columns?.length) throw failure('ROCKETBRAIN_DATABASE', 'This statement gives no rows.');
  if (found.cut?.length) throw failure('ROCKETBRAIN_JDBC_LIMIT', 'The JDBC result has a column or value above the supported limit.');
  return { columns: found.columns.map(({ name, jdbcType, typeName, nullable, precision, scale }) => ({ name, jdbcType, typeName, nullable, precision, scale })), rows: found.rows, truncated: Boolean(found.truncated) };
}

/** The process of one JDBC data source, started for its first connection and ended after its last one. `ready` is awaited before each of them. */
function createJdbcSource({ engine, dialect, profile, credential, getJavaHome, getMemory, database, start = startJdbcProcess, ready = async () => {}, idle, wait = ms => new Promise(resolve => setTimeout(resolve, ms)) }) {
  const route = { ...credential, url: consoleUrl(credential.url) }, name = dialect ?? dialectOf(route.url);
  const made = new Set();
  let running, open = 0, closing = Promise.resolve();
  async function current() {
    for (;;) {
      await closing;
      if (!running) {
        const starting = running = start({ javaHome: getJavaHome(), profile, dialect: name, memory: getMemory?.(), ...(route.via && { via: route.via }) });
        starting.catch(() => { if (running === starting) running = undefined; });
        return starting;
      }
      const known = running, found = await known.catch(() => undefined);
      if (found && !found.closed()) return found;
      // A process that is being stopped has its file until it is gone, and another console may have started the next one by then.
      await found?.ended;
      if (running === known) running = undefined;
    }
  }
  async function leave() {
    if (--open > 0) return;
    if (!running) { idle?.(); return; }
    const last = running; running = undefined;
    closing = last.then(found => found.close(), () => {}).catch(() => {});
    await closing;
    if (!open) idle?.();
  }
  async function connect(options) {
    open++;
    try {
      // The process may start meanwhile: it opens the database for its first connection only.
      const starting = current(); starting.catch(() => {});
      await ready(options?.signal);
      const found = await starting;
      let connection;
      for (let turn = 0; ; turn++) {
        const credential = options?.credential ?? route;
        try { connection = await found.connect({ ...options, credential }); break; }
        catch (error) {
          // A driver may repeat what it was given.
          if (error.code === 'ROCKETBRAIN_DATABASE') for (const key of ['message', 'stack']) error[key] = withoutPassword(credential.password)(error[key]);
          // Another program, or Database Explorer in another window, may be reading the file.
          if (!embedded(route.url) || !taken(error) || turn >= RETRIES || options?.signal?.aborted) throw error;
          await wait(RETRY_MS);
        }
      }
      const { close } = connection; let left = false;
      const own = { ...connection, async close() { if (left) return; left = true; made.delete(own); try { await close(); } finally { await leave(); } } };
      // One that the database or its driver ended has nobody any more who closes it, once another takes its place.
      for (const item of made) if (item.closed()) void item.close().catch(() => {});
      made.add(own);
      return own;
    } catch (error) { await leave(); throw error; }
  }
  return {
    engine, dialect: name, database, embedded: embedded(route.url), switches: switchOf(name), connect, running: () => open > 0,
    /** Whether the process runs this driver. */
    drives: other => JSON.stringify(filesOf(other)) === JSON.stringify(filesOf(profile)),
    /** Resolves when no process is being ended any more. */
    settled: () => closing,
    /** Reads for Database Explorer. With `as`, another user, password or option of the URL for the same database, that one is asked for. */
    async report(options, as) {
      if (options.operation === 'query') reportQuery(route.url, options.sql);
      const connection = await connect({ autocommit: true, readOnly: name !== 'duckdb', signal: options.signal, ...(as && { credential: { ...as, url: consoleUrl(as.url) } }) });
      try {
        // The reader of runJdbc wants a connection of which the driver says that it is read-only.
        if (options.operation === 'query' && UNGUARDED.has(name)) return readRows(await connection.run(options.sql, { maxRows: options.maxRows ?? 200, signal: options.signal, timeoutMs: QUERY_MS }));
        return await connection.report(options);
      } finally { await connection.close(); }
    },
    async close() { const last = running; running = undefined; await last?.then(found => found.close(), () => {}); }
  };
}

/** The sources whose consoles are open. Consoles of one data source share a process, and Database Explorer joins it. */
function createJdbcSources({ getJavaHome, getMemory, start, wait, read = runJdbc, openSession = openJdbcSession } = {}) {
  // `reading`: what Database Explorer reads just now in processes of its own, by the database it reads.
  const sources = new Map(), reading = new Map();
  // A file is the same one with other options behind it.
  const placeOf = credential => { const url = consoleUrl(credential.url).toLowerCase(); return embedded(url) ? url.replace(/[;?].*$/su, '') : url; };
  // A second approved driver may have the very same URL and login. It must
  // never inherit a process started with a different class or set of JARs.
  // Neither one of another tunnel or with other certificates.
  const keyOf = (credential, profile) => JSON.stringify([consoleUrl(credential.url), credential.user, credential.password ?? '', filesOf(profile), credential.via?.key ?? null]);
  const find = (credential, profile) => { const source = credential?.url && sources.get(keyOf(credential, profile)); return source?.running() ? source : undefined; };
  /** Waits until Database Explorer has read. A console that connects before that could not open the file, or would be read-only as long as it lives. */
  async function whenRead(place, signal) {
    if (!reading.has(place) || signal?.aborted) return;
    let stop;
    await Promise.race([Promise.allSettled(reading.get(place)), new Promise(resolve => { stop = resolve; signal?.addEventListener('abort', stop, { once: true }); })]);
    signal?.removeEventListener('abort', stop);
    if (signal?.aborted) throw failure('ROCKETBRAIN_CANCELLED', 'The statement was cancelled.');
  }
  /** Only a running or closing process belongs in the map. Resolve it on
   * connect so a console can rejoin after the last process released its file. */
  function source({ engine, dialect, profile, credential, database }) {
    const key = keyOf(credential, profile), place = placeOf(credential);
    const name = dialect ?? dialectOf(credential.url);
    function connect(options) {
      let known = sources.get(key);
      if (!known) {
        const idle = () => { if (sources.get(key) === known) sources.delete(key); };
        known = { place, ...createJdbcSource({ engine, dialect, profile, credential, database, getJavaHome, getMemory,
          start, wait, idle, ready: signal => whenRead(place, signal) }) };
        sources.set(key, known);
      }
      return known.connect(options);
    }
    return { engine, database, dialect: name, switches: switchOf(name), embedded: embedded(credential.url), connect };
  }
  /** Reads in a process of its own while no console of the source is open. */
  async function readAlone(options) {
    const { credential } = options, place = placeOf(credential);
    // The process of the last console may still have the file.
    await Promise.all([...sources.values()].map(item => item.place === place && item.settled()));
    const found = find(credential, options.profile);
    if (found) return found.report(options);
    // Consoles of the same database, opened with another password or another option of the URL, have the file. Only their process can tell whether these
    // are right: any other one hears that the file is in use.
    const holder = embedded(credential.url) && [...sources.values()].find(item => item.place === place && item.running());
    if (holder && holder.drives(options.profile)) return holder.report(options, credential);
    const job = read(options), jobs = reading.get(place) ?? new Set();
    reading.set(place, jobs.add(job));
    try { return await job; }
    catch (error) {
      if (!holder || !taken(error)) throw error;
      throw withEngineSentence(error, `${engineSentenceOf(error) ?? error.message}\nA console or a table of this program has the database open.`);
    } finally { jobs.delete(job); if (!jobs.size) reading.delete(place); }
  }
  return {
    source, find,
    /** runJdbc for Database Explorer: through a console process that runs the approved driver. */
    async run(options) {
      const found = find(options.credential, options.profile), url = options.credential?.url ?? '';
      return found ? found.report(options) : embedded(url) || readsOnly(url) ? readAlone(options) : read(options);
    },
    /** openJdbcSession for the engines whose explorer keeps its connection. */
    async openSession(options) {
      if (!embedded(options.credential.url)) return openSession(options);
      // The file belongs to one process, so the explorer connects where the consoles will. It only reads, so when that process had to be ended it
      // connects again without a word.
      const own = source({ engine: 'derby', profile: options.profile, credential: options.credential }), join = signal => own.connect({ autocommit: true, signal }), left = new AbortController();
      let connection = await join(options.signal), joining;
      const joined = async () => {
        if (left.signal.aborted || !connection.closed()) return connection;
        joining ??= join(left.signal).then(made => { connection = made; }).finally(() => { joining = undefined; });
        await joining;
        return connection;
      };
      const close = async () => { left.abort(); await joining?.catch(() => {}); await connection.close(); };
      try {
        return { catalog: await connection.report({ operation: 'catalog', scope: options.scope, signal: options.signal }), close,
          run: async request => { if (request.operation === 'query') reportQuery(options.credential.url, request.sql); return (await joined()).report(request); } };
      } catch (error) { await close(); throw error; }
    },
    async dispose() { await Promise.allSettled([...sources.values()].map(item => item.close())); sources.clear(); }
  };
}

module.exports = { createJdbcSource, createJdbcSources, consoleUrl, dialectOf, switchOf };
