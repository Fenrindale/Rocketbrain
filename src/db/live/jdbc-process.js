'use strict';

const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { inspectClasspath, classpathFingerprint, credentials, enterWay, javaExecutable, jvmLanguage, maxLibraries, namesFrom, readReport, removeWorkerFolder, reportOperation } = require('../jdbc');
const { words } = require('../sql-lexis');
const { mayWrite } = require('./read-only');
const { wireScope } = require('../schema-scope');
const source = require('./jdbc-worker-abort');
const { withoutPassword } = require('../jdbc-safe-error');
const { createLineProcess, failure } = require('./process-lines');

const MARK = 'RBLIVE1';
// A question that is not answered in time is ended like a statement that is cancelled. The tables of a large schema take longer than one table
// does, and so may the end of a long transaction.
const START_MS = 30000, CONNECT_MS = 60000, READ_MS = 60000, LIST_MS = 300000, CLOSE_MS = 8000;
const CLOSED = 'The connection was closed. Run the statement again to reconnect.';
const SHARED = 'The connection was closed, because a statement of another console or table of this data source could not be stopped.';
const LEFT = 'The database still works on the statement, but nothing of it will be kept.';
const GOES_ON = 'The database will still carry it out. It could only be stopped together with the changes of another console or table that are not committed yet.';
// Statements whose changes are taken back when their transaction is not committed, and requests that may keep some.
const ROWS = new Set(['INSERT', 'UPDATE', 'DELETE', 'MERGE']), KEEPS = new Set(['commit', 'autocommit']);
const MAX_BYTES = 4 * 1024 * 1024, PART_BYTES = 1024 * 1024;
const wire = value => Buffer.from(String(value), 'utf8').toString('base64');
const plain = field => field === '-' ? null : Buffer.from(field, 'base64').toString('utf8');
// java.sql.Connection.TRANSACTION_*
const LEVELS = { 1: 'READ UNCOMMITTED', 2: 'READ COMMITTED', 4: 'REPEATABLE READ', 8: 'SERIALIZABLE' };
const number = value => value === null || value === '' || !Number.isFinite(Number(value)) ? null : Number(value);
// A driver may leave open what it is asked.
const told = value => value === 'YES' ? true : value === 'NO' ? false : undefined;

/** Puts one line of the worker into an answer. True when it ends the answer. */
function take(answer, tag, fields) {
  const results = answer.results ??= [];
  switch (tag) {
    case 'O': answer.server = { product: fields[0] ?? '', version: fields[1] ?? '', driver: fields[2] ?? '', driverVersion: fields[3] ?? '',
      quote: (fields[4] ?? '').trim(), transactions: fields[5] === 'true', names: namesFrom(fields[6], fields[4]) }; break;
    case 'S': answer.state = { open: fields[0] === 'true', autocommit: fields[1] === 'true', inTransaction: fields[2] === 'true', readOnly: fields[3] === 'true',
      isolation: LEVELS[fields[4]] ?? null, catalog: fields[5], schema: fields[6] }; break;
    case 'X': answer.executedAt = performance.now(); break;
    case 'C': {
      let last = results.at(-1);
      if (!last?.columns || last.done) results.push(last = { columns: [], rows: [] });
      last.columns.push({ name: fields[0] ?? '', jdbcType: Number(fields[1]), typeName: fields[2] ?? '', nullable: fields[3] === '0' ? false : fields[3] === '1' ? true : null,
        precision: Number(fields[4]) || 0, scale: Number(fields[5]) || 0, table: fields[6] ?? '', schema: fields[7] ?? '', column: fields[8] ?? '' });
      break;
    }
    case 'R':
      if (!results.length) results.push({ columns: [], rows: [] });
      results.at(-1).rows.push(fields);
      break;
    // The columns of the last row of which only the beginning came, and how large those values are.
    case 'K': {
      const last = results.at(-1), sizes = (fields[1] ?? '').split(' ').map(Number), columns = (fields[0] ?? '').split(' ').map(Number);
      (last.cut ??= []).push(...columns.map(column => [last.rows.length - 1, column]));
      (last.cutSizes ??= []).push(...columns.map((_column, at) => sizes[at] > 0 ? sizes[at] : null));
      break;
    }
    case 'Z': {
      const list = answer.tables ?? answer.columns;
      if (list) { answer.truncated = fields[0] === 'true'; break; }
      if (!results.at(-1)?.columns || results.at(-1).done) results.push({ columns: [], rows: [] });
      Object.assign(results.at(-1), { done: true, truncated: fields[0] === 'true', ...(fields[1] && { start: Number(fields[1]) }) });
      break;
    }
    case 'U': results.push({ updated: Number(fields[0]) }); break;
    case 'W': (answer.messages ??= []).push({ state: fields[0], code: Number(fields[1]) || 0, text: fields[2] ?? '' }); break;
    case 'N': (answer.names ??= []).push({ name: fields[0], catalog: fields[1] ?? null }); break;
    case 'L': {
      const [way, sequence, name, catalog, schema, table, column, other] = fields, links = answer.links ??= [], incoming = way === 'X';
      let last = links.at(-1);
      // Each key begins with the part numbered 1. Parts of one key follow each other.
      if (!last || Number(sequence) === 1 || last.incoming !== incoming || last.table !== table || last.name !== name) links.push(last = { name, catalog, schema, table, columns: [], referenced: [], incoming });
      last.columns.push(column); last.referenced.push(other);
      break;
    }
    case 'T': (answer.tables ??= []).push({ catalog: fields[0], schema: fields[1], name: fields[2], kind: fields[3], comment: fields[4] || '' }); break;
    case 'F': (answer.columns ??= []).push({ catalog: fields[0], schema: fields[1], table: fields[2], name: fields[3], jdbcType: number(fields[4]), typeName: fields[5] ?? '',
      precision: number(fields[6]), scale: number(fields[7]), nullable: fields[8] === 'YES' ? true : fields[8] === 'NO' ? false : null, defaultValue: fields[12] ? undefined : fields[9], autoIncrement: told(fields[10]),
      // The driver of Firebird says both of a column that numbers itself. Its value can be written, that of a computed one cannot.
      generated: fields[10] === 'YES' ? false : told(fields[11]) }); break;
    case '=': (answer.report ??= []).push(fields); break;
    case 'E': answer.error = Object.assign(Error(fields[2] || 'The statement failed.'), { code: 'ROCKETBRAIN_DATABASE', sqlState: fields[0] ?? undefined, vendorCode: Number(fields[1]) || 0 }); break;
    case 'D': if (answer.error) Object.assign(answer.error, { sessionState: answer.state, results: answer.results, messages: answer.messages }); return true;
    default: throw failure('ROCKETBRAIN_DATABASE_PROCESS', 'The database process returned an unknown answer.');
  }
  return false;
}

function read(line) {
  const [mark, id, tag, ...fields] = line.split('\t');
  if (mark !== MARK || !/^\d{1,15}$/u.test(id)) throw failure('ROCKETBRAIN_DATABASE_PROCESS', 'The database process returned an unknown answer.');
  return [Number(id), answer => take(answer, tag, fields.map(plain))];
}

/** The folder of one worker: the approved JARs, checked again byte by byte, and the worker itself. */
async function stage(profile, signal) {
  const folder = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'rocketbrain-console-'));
  const files = { folder, driver: path.join(folder, 'driver.jar'), worker: path.join(folder, 'ConsoleWorker.java'),
    libraries: Array.from({ length: maxLibraries }, (_, index) => path.join(folder, 'library-' + index + '.jar')) };
  // With what the driver left there: Derby its log, DuckDB a library of 40 MB.
  const clean = () => removeWorkerFolder(folder);
  try {
    const approved = [profile, ...Array.isArray(profile.libraries) ? profile.libraries : []];
    const observed = await inspectClasspath(profile.jar, profile.driverClass, approved.slice(1).map(item => item.jar), files, signal);
    if (observed.some((item, index) => item.sha256 !== approved[index].sha256) ||
        profile.classpathFingerprint && classpathFingerprint(profile.driverClass, observed) !== profile.classpathFingerprint) {
      throw failure('ROCKETBRAIN_JDBC_JAR', 'The JDBC driver files changed. Choose the driver again in Data Sources and Drivers.');
    }
    await fs.writeFile(files.worker, source, { flag: 'wx', mode: 0o600 });
    return { folder, approved, clean };
  } catch (error) { await clean(); throw error; }
}

/** The heap of a driver process in MiB, as Help > Change Memory Settings says it. */
const heapOf = value => Number.isInteger(value) && value >= 128 && value <= 65536 ? value : 768;

/** Whether a request may go on to its end with nobody waiting for it: it only reads, or its transaction is taken back when its connection is closed. */
function endsWithoutHarm([, operation, sql], { dialect, autocommit }) {
  if (operation !== 'run' && operation !== 'cursor') return !KEEPS.has(operation);
  if (!mayWrite(sql, dialect)) return true;
  const [first, ...more] = words(sql, dialect);
  // A second statement may end the transaction. SQL Server needs no sign before it. The worker gives those of HSQLDB a transaction of their own.
  return (autocommit === false || dialect === 'hsqldb') && ROWS.has(first?.word) && !more.some(({ sign, word }) => sign === ';' || word === 'COMMIT');
}

/**
 * Starts the process of one JDBC data source. Its connections share the driver and nothing else. `via` is the way of the source to its server
 * (source-network.js), for which Java is prepared once; each connection goes it by itself.
 */
async function startJdbcProcess({ javaHome, profile, dialect, memory, via, signal, onExit, cancelGraceMs, abortGraceMs } = {}) {
  const java = await javaExecutable(javaHome), { folder, approved, clean } = await stage(profile, signal);
  let options;
  try { options = await via?.stage(folder) ?? []; } catch (error) { await clean(); throw error; }
  const allowed = new Set(['SYSTEMROOT', 'WINDIR', 'TEMP', 'TMP', 'TMPDIR', 'LANG', 'LC_ALL']);
  const child = spawn(java.executable, [`-Xmx${heapOf(memory)}m`, '-XX:+UseSerialGC', '-XX:TieredStopAtLevel=1', jvmLanguage, '-Duser.home=.', '-Djava.io.tmpdir=.', ...options,
    '--class-path', '.', '--source', '25', 'ConsoleWorker.java'], { cwd: folder, windowsHide: true, shell: false, stdio: ['pipe', 'pipe', 'ignore'],
    env: Object.fromEntries(Object.entries(process.env).filter(([name]) => allowed.has(name.toUpperCase()))) });
  const connections = new Map(), opening = new Set();
  const put = (target, ...parts) => { try { target.stdin.write(parts.join('\t') + '\n'); } catch { /* The exit tells it. */ } };
  let cleaned;
  const lose = error => { for (const item of [...connections.values()]) item.lost(error); };
  const lines = createLineProcess(child, { read, cancelGraceMs, abortGraceMs, onStop: lose, onExit(error) { cleaned = clean(); lose(error); onExit?.(error); }, innocent: () => failure('ROCKETBRAIN_DATABASE_PROCESS', SHARED),
    write(target, id, [name, operation, ...fields]) { put(target, id, operation, name, ...fields.map(wire)); },
    cancel(target, id, [name]) { put(target, id, 'cancel', name); },
    abort(target, id, [name]) { put(target, id, 'abort', name); },
    giveUp(id, message) {
      const [name] = message, own = connections.get(name), others = [...connections].filter(([other]) => other !== name);
      const isHarmless = endsWithoutHarm(message, { dialect, autocommit: own?.state()?.autocommit });
      // When nobody else uses the process, its end is the surest way to stop a statement. It takes the open transactions of the others with it.
      if (!others.length && ![...opening].some(other => other !== name) || !isHarmless && !others.some(([, item]) => item.state()?.inTransaction)) return false;
      if (!own) return true;
      own.lost(failure('ROCKETBRAIN_DATABASE_PROCESS', CLOSED)); put(child, id, 'close', name);
      return isHarmless ? LEFT : GOES_ON;
    },
    bye(target) { put(target, 0, 'bye', ''); } });
  child.stdin.write([MARK, ...[approved[0].sha256, profile.driverClass, approved.length - 1, ...approved.slice(1).map(item => item.sha256)].map(wire)].join('\n') + '\n');
  const { request } = lines;
  try { await request(undefined, { signal, timeoutMs: START_MS }); }
  catch (error) { lines.stop(error); await lines.close(0); throw error; }
  let next = 0;
  async function connect({ credential, autocommit = true, readOnly = false, signal: stop } = {}) {
    const auth = credentials(credential), name = 'c' + ++next;
    let server, state, broken;
    opening.add(name);
    try {
      // The tunnel tells it at once when it breaks. The driver would wait for an answer until its time is up.
      const way = await enterWay(credential.via, auth.url, { signal: stop, onLost(error) { broken = error; connections.get(name)?.lost(error); } });
      // A connection that is made after nobody waits for it any more is closed again.
      try { ({ server, state } = await request([name, 'open', way.url, auth.user, auth.password, auth.noAuth ? 1 : 0, autocommit ? 1 : 0, readOnly ? 1 : 0],
        { signal: stop, timeoutMs: CONNECT_MS, graceMs: 0, late(answer) { if (!answer.error) put(child, 0, 'close', name); } })); }
      catch (error) {
        for (const secret of way.secrets) if (typeof error?.message === 'string') for (const key of ['message', 'stack']) error[key] = withoutPassword(secret)(error[key]);
        await way.release();
        throw broken ?? way.explain(error);
      }
      connections.set(name, { state: () => state, lost(error) { if (closed) return; closed = true; connections.delete(name); void way.release(); if (error === broken) put(child, 0, 'close', name); for (const listener of listeners) listener(error); }, left: way.release });
    } finally { opening.delete(name); }
    const listeners = new Set(), isClosed = () => closed || state?.open === false;
    let closed = false, tail = Promise.resolve();
    if (broken) { connections.get(name).lost(broken); throw broken; }
    // One connection does one thing at a time.
    const ask = (message, options) => {
      const job = tail.then(async () => {
        if (closed) throw broken ?? failure('ROCKETBRAIN_DATABASE_PROCESS', CLOSED);
        try { const answer = await request([name, ...message], options); state = answer.state ?? state; return answer; }
        catch (error) { state = error.sessionState ?? state; throw broken ?? error; }
      });
      tail = job.catch(() => {});
      return job;
    };
    const simple = (...message) => ask(message, { timeoutMs: READ_MS }).then(() => state), ending = operation => ask([operation], { timeoutMs: LIST_MS }).then(() => state);
    return {
      server, state: () => ({ ...state, open: state.open && !closed }), closed: isClosed,
      onLost: listener => { listeners.add(listener); },
      run: (sql, { skipRows = 0, maxRows = 500, maxBytes = MAX_BYTES, valueBytes = 204800, prefetch = 0, signal: abort, timeoutMs } = {}) => ask(['run', sql, skipRows, maxRows, maxBytes, valueBytes, prefetch], { signal: abort, timeoutMs }),
      // A statement whose rows are fetched in parts. Each part tells with `truncated` whether there are more.
      cursor: (sql, { signal: abort } = {}) => ask(['cursor', sql], { signal: abort }),
      next: ({ maxRows = 500, maxBytes = PART_BYTES, signal: abort } = {}) => ask(['next', maxRows, maxBytes], { signal: abort }),
      leave: () => simple('leave'),
      commit: () => ending('commit'), rollback: () => ending('rollback'), setAutocommit: on => simple('autocommit', on ? 1 : 0), setReadOnly: on => simple('readonly', on ? 1 : 0),
      setIsolation: level => simple('isolation', Object.entries(LEVELS).find(([, name_]) => name_ === level)?.[0] ?? 2),
      setSchema: value => simple('schema', value), setCatalog: value => simple('catalog', value),
      schemas: async () => (await ask(['schemas'], { timeoutMs: READ_MS })).names ?? [],
      catalogs: async () => (await ask(['catalogs'], { timeoutMs: READ_MS })).names ?? [],
      tables: async ({ catalog = '', schema = '', limit = 2000 } = {}) => { const { tables = [], truncated = false } = await ask(['tables', catalog, schema, limit], { timeoutMs: LIST_MS }); return { tables, truncated }; },
      routines: async ({ catalog = '', schema = '' } = {}) => readReport((await ask(['report', 'routines', catalog, schema], { timeoutMs: READ_MS })).report ?? [], 'routines'),
      sequences: async ({ catalog = '', schema = '' } = {}) => readReport((await ask(['report', 'sequences', catalog, schema], { timeoutMs: READ_MS })).report ?? [], 'sequences'),
      types: async ({ catalog = '', schema = '' } = {}) => readReport((await ask(['report', 'types', catalog, schema], { timeoutMs: READ_MS })).report ?? [], 'types'),
      columns: async ({ catalog = '', schema = '', table = '', limit = 20000 } = {}) => { const { columns = [], truncated = false } = await ask(['columns', catalog, schema, table, limit], { timeoutMs: table ? READ_MS : LIST_MS }); return { columns, truncated }; },
      /** The names of the columns of the primary key. */
      keys: async ({ catalog = '', schema = '', table }) => ((await ask(['keys', catalog, schema, table], { timeoutMs: READ_MS })).names ?? []).map(item => item.name),
      /** The primary keys of a whole schema: a Map of the tables with the names of the columns. */
      schemaKeys: async ({ catalog = '', schema = '' } = {}) => { const found = new Map(); for (const { name, catalog: table } of (await ask(['keys', catalog, schema, ''], { timeoutMs: LIST_MS })).names ?? []) { if (!found.has(table)) found.set(table, []); found.get(table).push(name); } return found; },
      /** The foreign keys of a table, and with `incoming` those of other tables that point at it. */
      links: async ({ catalog = '', schema = '', table, incoming = false }) => (await ask(['links', catalog, schema, table, incoming ? 1 : 0], { timeoutMs: READ_MS })).links ?? [],
      /** What Database Explorer reads, in the shape of runJdbc. */
      report: async ({ operation, sql = '', object = {}, scope, maxRows = 200, signal: abort }) => readReport((await ask(['report', reportOperation(operation, object),
        ...operation === 'query' ? [sql, maxRows] : operation === 'catalog' ? [wireScope(scope)] : [object.catalog ?? '', object.schema ?? '', object.name ?? '']], { signal: abort, timeoutMs: READ_MS })).report ?? [], operation),
      async close() {
        if (closed) return;
        const { left } = connections.get(name);
        closed = true; connections.delete(name);
        if (!lines.closed()) await request([name, 'close'], { timeoutMs: CLOSE_MS, graceMs: 0 }).catch(() => {});
        await left();
      }
    };
  }
  return { connect, closed: lines.closed, ended: lines.done, count: () => connections.size, async close() { await lines.close(); await cleaned; } };
}

module.exports = { startJdbcProcess, heapOf, take, read, LEVELS };
