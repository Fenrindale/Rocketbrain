'use strict';

const path = require('node:path');
const { spawn } = require('node:child_process');
const { createLineProcess, failure } = require('./process-lines');

const OPEN_MS = 20000, READ_MS = 60000;
const MAX_BYTES = 4 * 1024 * 1024, PART_BYTES = 1024 * 1024;
// So many tables or columns come in one answer. A longer one would hold up the editor while it is read.
const PART_ITEMS = 2000;
// A statement inside SQLite cannot be stopped between two rows that take long to find; its process is ended instead.
const CANCEL_GRACE_MS = 1500;

/** The worker as a file of its own: next to the bundled extension, or next to this module in the sources. */
const workerFile = () => path.join(__dirname, path.basename(__dirname) === 'live' ? 'sqlite-worker.js' : 'sqlite-console-worker.js');

function read(line) {
  const { id, ...given } = JSON.parse(line);
  return [id, answer => {
    Object.assign(answer, given);
    if (given.executedAt) answer.executedAt = performance.now();
    if (given.error) answer.error = Object.assign(Error(given.error.message), { code: given.error.code, vendorCode: given.error.vendorCode, sessionState: given.state });
    return true;
  }];
}

/** Opens a SQLite file for a console. The shape is that of a JDBC connection of jdbc-process.js. */
async function openSqliteConnection({ file, autocommit = true, readOnly = false, signal, executable = process.execPath, worker = workerFile() } = {}) {
  const allowed = new Set(['SYSTEMROOT', 'WINDIR', 'TEMP', 'TMP', 'TMPDIR', 'LANG', 'LC_ALL']);
  const child = spawn(executable, ['--no-warnings', worker], { windowsHide: true, shell: false, stdio: ['pipe', 'pipe', 'ignore'],
    env: { ...Object.fromEntries(Object.entries(process.env).filter(([name]) => allowed.has(name.toUpperCase()))), ELECTRON_RUN_AS_NODE: '1' } });
  const listeners = new Set();
  const put = (target, message) => { try { target.stdin.write(JSON.stringify(message) + '\n'); } catch { /* The exit tells it. */ } };
  const lines = createLineProcess(child, { read, cancelGraceMs: CANCEL_GRACE_MS, onExit(error) { for (const listener of listeners) listener(error); },
    write: (target, id, [action, values]) => put(target, { id, action, values }), cancel: target => put(target, { action: 'cancel' }), bye: target => put(target, { action: 'bye' }) });
  let state, tail = Promise.resolve();
  const ask = (message, options) => {
    const job = tail.then(async () => {
      try { const answer = await lines.request(message, options); state = answer.state; return answer; }
      catch (error) { state = error.sessionState ?? state; throw error; }
    });
    tail = job.catch(() => {});
    return job;
  };
  /** All parts of a list, until there are `limit` of it. */
  const parts = async (action, values, limit) => {
    const list = [];
    let next = 0;
    while (next !== undefined && list.length < limit) {
      const answer = await ask([action, { ...values, skip: next, limit: Math.min(PART_ITEMS, limit - list.length) }], { timeoutMs: READ_MS });
      for (const item of answer[action]) list.push(item);
      ({ next } = answer);
    }
    return { [action]: list, truncated: next !== undefined };
  };
  const simple = (action, values) => ask([action, values], { timeoutMs: READ_MS }).then(() => state);
  let server;
  try { ({ server } = await ask(['open', { file, readOnly, autocommit }], { signal, timeoutMs: OPEN_MS })); }
  catch (error) { lines.stop(error); await lines.close(0); throw error; }
  return {
    server, state: () => ({ ...state, open: state.open && !lines.closed() }), closed: lines.closed,
    onLost: listener => { listeners.add(listener); },
    run: (sql, { skipRows = 0, maxRows = 500, maxBytes = MAX_BYTES, valueBytes, signal: abort, timeoutMs, single } = {}) => ask(['run', { sql, skipRows, maxRows, maxBytes, valueBytes, single }], { signal: abort, timeoutMs }),
    // A statement whose rows are fetched in parts. Each part tells with `truncated` whether there are more.
    cursor: (sql, { signal: abort } = {}) => ask(['cursor', { sql }], { signal: abort }),
    next: ({ maxRows = 500, maxBytes = PART_BYTES, signal: abort } = {}) => ask(['next', { maxRows, maxBytes }], { signal: abort }),
    leave: () => simple('leave'),
    commit: () => simple('commit'), rollback: () => simple('rollback'), setAutocommit: on => simple('autocommit', { on }), setReadOnly: on => simple('readonly', { on }),
    setIsolation: () => simple('isolation'),
    setSchema: () => { throw failure('ROCKETBRAIN_DATABASE', 'SQLite has no current schema.'); },
    schemas: async () => (await ask(['schemas'], { timeoutMs: READ_MS })).names ?? [], catalogs: async () => [],
    /** The tables, views and server objects with everything Database Explorer shows of them. */
    outline: async () => (await ask(['outline'], { timeoutMs: READ_MS })).outline,
    about: async () => (await ask(['about'], { timeoutMs: READ_MS })).about,
    column: async (table, column) => (await ask(['column', { table, column }], { timeoutMs: READ_MS })).column,
    /** The text of a table, view or trigger for the DDL editor. */
    definition: async (name, options) => (await ask(['definition', { name, options }], { timeoutMs: READ_MS })).definition,
    /** Statements that make what a row of Database Explorer stands for. */
    script: async (what, options) => (await ask(['script', { what, options }], { timeoutMs: READ_MS })).script,
    /** What the Create and Modify window needs of the file and of one table. */
    table: async (name, options) => (await ask(['table', { name, options }], { timeoutMs: READ_MS })).table,
    tables: ({ schema = '', limit = 2000, withLinks = false } = {}) => parts('tables', { schema, withLinks }, limit),
    /** The columns of a table, or of all tables: whole ones then, as many as it takes for `limit` columns. */
    columns: async ({ schema = '', table = '', limit = 20000 } = {}) => {
      if (!table) return parts('columns', { schema }, limit);
      const { columns, next } = await ask(['columns', { schema, table, limit }], { timeoutMs: READ_MS });
      return { columns, truncated: next !== undefined };
    },
    links: async ({ schema = '', table, incoming = false }) => (await ask(['links', { schema: schema || 'main', table, incoming }], { timeoutMs: READ_MS })).links ?? [],
    close: () => lines.close(2000)
  };
}

module.exports = { openSqliteConnection };
