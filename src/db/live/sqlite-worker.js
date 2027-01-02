'use strict';

// The process of one SQLite console. It opens the file itself with the SQLite of its Node runtime, so what a statement writes
// is in the file at once. The database runs on a second thread and this one listens, so a statement can be cancelled between rows.
const { Worker, isMainThread, parentPort, workerData } = require('node:worker_threads');
const readline = require('node:readline');

const { sqliteDefinition, sqliteScript, sqliteTable, sqliteColumn } = require('./sqlite-definition');
const { sqliteOutline } = require('./sqlite-outline');
// What a grid takes of one value, as Settings says it: characters of a text, bytes of a binary value. A cell without characters costs memory too.
const MOST = 204800, CELL = 16;
const SYSTEM = /^sqlite_/iu;
// The result codes of sqlite3.h in their order.
const CODES = ['OK', 'ERROR', 'INTERNAL', 'PERM', 'ABORT', 'BUSY', 'LOCKED', 'NOMEM', 'READONLY', 'INTERRUPT', 'IOERR', 'CORRUPT', 'NOTFOUND', 'FULL', 'CANTOPEN', 'PROTOCOL', 'EMPTY', 'SCHEMA',
  'TOOBIG', 'CONSTRAINT', 'MISMATCH', 'MISUSE', 'NOLFS', 'AUTH', 'FORMAT', 'RANGE', 'NOTADB'];
/** [1] [SQLITE_ERROR] SQL logic error (no such table: box): the code, its name, what SQLite calls it, and what was wrong. */
function serverWords({ errcode, errstr, message }) {
  const code = errcode & 255, name = CODES[code];
  if (!errcode || !name) return message;
  return `[${code}] [SQLITE_${name}] ${!errstr || errstr === message ? message : `${errstr} (${message})`}`;
}

function database() {
  const { DatabaseSync } = require('node:sqlite');
  const stop = new Int32Array(workerData.stop);
  let db, manual = false, queryOnly = false, reading, readingColumns, most = MOST;
  const quote = name => '"' + String(name).replaceAll('"', '""') + '"';
  const all = (sql, ...values) => db.prepare(sql).all(...values);
  const state = () => ({ open: Boolean(db?.isOpen), autocommit: !manual, inTransaction: Boolean(db?.isOpen && db.isTransaction), readOnly: queryOnly, isolation: 'SERIALIZABLE', catalog: null, schema: 'main' });
  const shown = value => {
    if (value === null || value === undefined) return null;
    if (value instanceof Uint8Array) return '0x' + Buffer.from(value.buffer, value.byteOffset, Math.min(value.byteLength, most)).toString('hex');
    const text = typeof value === 'number' && Number.isInteger(value) && Math.abs(value) < 1e15 ? value.toFixed(1) : String(value);
    return typeof value === 'string' && text.length > most ? text.slice(0, most) : text;
  };
  const sizeOf = value => value instanceof Uint8Array ? value.byteLength : typeof value === 'string' ? value.length : 0;
  /** Whether a grid gets only the beginning of the value. */
  const tooLong = value => sizeOf(value) > most;
  // The whole value for another table or a file. Bytes keep telling that they are bytes, whatever the type of their column.
  const whole = value => value instanceof Uint8Array ? { hex: Buffer.from(value.buffer, value.byteOffset, value.byteLength).toString('hex') } : value === null || value === undefined ? null
    : typeof value === 'number' && Number.isInteger(value) && Math.abs(value) < 1e15 ? value.toFixed(1) : String(value);
  const about = item => ({ name: item.name, typeName: item.type ?? '', nullable: null, precision: 0, scale: 0, table: item.table ?? '', schema: item.database ?? '', column: item.column ?? '' });
  // An expression has no type of its own; the first value tells it, as it does for a driver.
  const typed = (columns, row) => row.forEach((value, at) => { const column = columns[at]; if (!column.typeName && column.numeric === undefined && value !== null) column.numeric = typeof value !== 'string' && !(value instanceof Uint8Array); });
  const isShown = (item, schema) => (!schema || item.schema === schema) && !SYSTEM.test(item.name);
  // The tables of a schema by their names, kept while they are handed out in parts.
  let listed;
  const listOf = (schema, skip) => {
    if (!skip || listed?.schema !== schema) listed = { schema, found: all('PRAGMA table_list').filter(item => isShown(item, schema)).sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0) };
    return listed.found;
  };
  const cancelled = () => Object.assign(Error('The statement was cancelled.'), { code: 'ROCKETBRAIN_CANCELLED' });
  const firstWord = sql => /^(?:\s+|--[^\n]*(?:\n|$)|\/\*[\s\S]*?\*\/)*([a-z]+)/iu.exec(sql)?.[1]?.toUpperCase() ?? '';
  const actions = {
    open({ file, readOnly, autocommit }) {
      db = new DatabaseSync(file, { readOnly: Boolean(readOnly), timeout: 5000, enableForeignKeyConstraints: false, enableDoubleQuotedStringLiterals: true });
      manual = autocommit === false; queryOnly = Boolean(readOnly);
      const [{ version }] = all('SELECT sqlite_version() AS version');
      // The first read is what tells a file that is no database.
      all('SELECT count(*) FROM sqlite_schema');
      return { server: { product: 'SQLite', version, driver: 'SQLite', driverVersion: version, quote: '"', transactions: true } };
    },
    run({ sql, skipRows, maxRows, maxBytes, valueBytes = MOST, single }) {
      const word = firstWord(sql);
      most = valueBytes;
      // Outside auto-commit the first statement opens the transaction; these keep their own.
      if (manual && !db.isTransaction && !['BEGIN', 'COMMIT', 'END', 'ROLLBACK', 'PRAGMA', 'VACUUM', 'ATTACH', 'DETACH'].includes(word)) db.exec('BEGIN');
      const statement = db.prepare(sql), given = statement.columns();
      if (single && statement.sourceSQL !== sql) throw Error('Expected exactly one complete SQLite statement.');
      if (!given.length) {
        // What the triggers of the statement changed is not counted.
        const { changes } = statement.run();
        return { results: [{ updated: ['INSERT', 'REPLACE', 'UPDATE', 'DELETE', 'WITH'].includes(word) ? Number(changes) : 0 }], executedAt: true };
      }
      statement.setReturnArrays(true); statement.setReadBigInts(true);
      const rows = [], result = { columns: given.map(about), rows, done: true, truncated: false };
      let count = 0, bytes = 0;
      const cut = new Map();
      const take = row => {
        typed(result.columns, row);
        const cells = row.map(shown);
        for (const cell of cells) bytes += CELL + (cell === null ? 0 : Buffer.byteLength(cell));
        if (row.some(tooLong)) cut.set(cells, [...row.keys()].filter(at => tooLong(row[at])).map(at => [at, sizeOf(row[at])]));
        return cells;
      };
      // A negative skip asks for the last rows: everything is read, and only the end is kept.
      const end = skipRows < 0 ? [] : undefined;
      for (const row of statement.iterate()) {
        if (Atomics.load(stop, 0)) throw cancelled();
        if (end) { end[count++ % maxRows] = row; continue; }
        if (count++ < skipRows) continue;
        if (rows.length >= maxRows || bytes > maxBytes) { result.truncated = true; break; }
        rows.push(take(row));
      }
      if (end) {
        for (let at = count - 1; at >= Math.max(0, count - maxRows) && bytes <= maxBytes; at--) rows.push(take(end[at % maxRows]));
        rows.reverse();
        result.start = count - rows.length;
      }
      // The places of the values that were cut, so that none of them is taken for the whole one, and how large the whole ones are.
      if (cut.size) {
        result.cut = rows.flatMap((cells, at) => (cut.get(cells) ?? []).map(([column]) => [at, column]));
        result.cutSizes = rows.flatMap(cells => (cut.get(cells) ?? []).map(([, size]) => size));
      }
      return { results: [result], executedAt: true };
    },
    // A statement that stays open while its rows are fetched in parts.
    cursor({ sql }) {
      actions.leave();
      const statement = db.prepare(sql), given = statement.columns();
      if (!given.length) throw Error('This statement gives no rows.');
      statement.setReturnArrays(true); statement.setReadBigInts(true);
      reading = statement.iterate(); readingColumns = given.map(about);
      return { results: [{ columns: readingColumns, rows: [] }], executedAt: true };
    },
    next({ maxRows, maxBytes }) {
      if (!reading) throw Error('The statement was closed.');
      // The first rows tell the types that were not known when the statement was opened.
      const rows = [], columns = readingColumns ?? [], told = readingColumns; readingColumns = undefined;
      for (let bytes = 0; rows.length < maxRows && bytes < maxBytes;) {
        if (Atomics.load(stop, 0)) { actions.leave(); throw cancelled(); }
        const { value, done } = reading.next();
        if (done) { reading = undefined; return { results: [{ columns, rows, truncated: false }] }; }
        if (told) typed(columns, value);
        rows.push(value.map(whole));
        for (const cell of rows.at(-1)) bytes += cell === null ? 4 : cell.length ?? cell.hex.length;
      }
      return { results: [{ columns, rows, truncated: true }] };
    },
    leave() { reading?.return?.(); reading = undefined; },
    commit() { if (db.isTransaction) db.exec('COMMIT'); },
    rollback() { if (db.isTransaction) db.exec('ROLLBACK'); },
    autocommit({ on }) { if (on && db.isTransaction) db.exec('COMMIT'); manual = !on; },
    readonly({ on }) { db.exec('PRAGMA query_only = ' + (on ? 'ON' : 'OFF')); queryOnly = Boolean(on); },
    isolation() {},
    schemas: () => ({ names: all('PRAGMA database_list').map(item => ({ name: item.name, catalog: null })) }),
    outline: () => ({ outline: sqliteOutline(all) }),
    // What Quick Documentation of the data source names: the SQLite version and the Node.js that runs node:sqlite.
    about: () => ({ about: { version: all('select sqlite_version() as version')[0]?.version ?? null, node: process.versions.node } }),
    definition: ({ name, options }) => ({ definition: sqliteDefinition(all, name, options) }),
    column: ({ table, column }) => ({ column: sqliteColumn(all, table, column) }),
    script: ({ what, options }) => ({ script: sqliteScript(all, what, options) }),
    table: ({ name, options }) => ({ table: sqliteTable(all, name ?? undefined, options) }),
    // The tables and the columns of a schema are handed out in parts: `skip` says where one begins, and `next` where the one behind it does.
    tables: ({ schema, skip = 0, limit, withLinks }) => {
      const found = listOf(schema, skip), end = skip + limit;
      const tables = found.slice(skip, end).map(item => ({ catalog: null, schema: item.schema, name: item.name, kind: item.type === 'view' ? 'VIEW' : 'TABLE', comment: '', ...(item.type === 'virtual' && { virtual: true }) }));
      // Send the keys with the one page of a small completion catalog. A keystroke must never
      // issue a series of per-table requests. Broken references do not prevent listing the tables.
      if (withLinks && !skip && found.length <= limit && found.length <= 2000) {
        let left = 512 * 1024;
        for (const [index, item] of found.entries()) {
          if (item.type !== 'table') continue;
          try {
            const { links } = actions.links({ schema: item.schema, table: item.name });
            if (!links.length) continue;
            const keys = links.map(({ table, columns, referenced }) => ({ referencedTable: table, columns, referencedColumns: referenced }));
            left -= Buffer.byteLength(JSON.stringify(keys));
            if (left < 0) break;
            tables[index].foreignKeys = keys;
          } catch { /* A table with missing metadata stays usable without JOIN suggestions. */ }
        }
      }
      return { tables, ...(found.length > end && { next: end }) };
    },
    // The foreign keys of a table, and with `incoming` those of other tables that point at it.
    links: ({ schema, table, incoming }) => {
      const links = [], same = (one, other) => one.toLowerCase() === other.toLowerCase();
      const primary = name => all(`PRAGMA ${quote(schema)}.table_info(${quote(name)})`).filter(column => column.pk > 0).sort((one, other) => one.pk - other.pk).map(column => column.name);
      const read = owner => {
        const found = new Map();
        for (const part of all(`PRAGMA ${quote(schema)}.foreign_key_list(${quote(owner)})`)) {
          if (!found.has(part.id)) found.set(part.id, { table: part.table, from: [], to: [] });
          found.get(part.id).from.push(part.from); found.get(part.id).to.push(part.to);
        }
        // A foreign key without columns points at the primary key. SQLite counts the keys from the last one written.
        return [...found].sort(([one], [other]) => other - one).map(([, link]) => ({ ...link, to: link.to.some(name => name == null) ? primary(link.table) : link.to }));
      };
      for (const link of read(table)) links.push({ catalog: null, schema, table: link.table, columns: link.from, referenced: link.to, incoming: false });
      if (incoming) for (const item of all('PRAGMA table_list').filter(item => item.schema === schema && item.type === 'table' && !SYSTEM.test(item.name)).sort((a, b) => a.name < b.name ? -1 : 1)) {
        for (const link of read(item.name)) if (same(link.table, table)) links.push({ catalog: null, schema, table: item.name, columns: link.to, referenced: link.from, incoming: true });
      }
      return { links: links.filter(link => link.columns.length && link.columns.length === link.referenced.length) };
    },
    // Those of `table`, or of whole tables until there are `limit` of them.
    columns: ({ schema, table, skip = 0, limit }) => {
      const columns = [], found = table ? all(`PRAGMA table_list(${quote(table)})`).filter(item => item.name === table && isShown(item, schema)) : listOf(schema, skip);
      // In a list of all tables only a whole number as the primary key is left open: nothing else can have the word.
      const counted = item => /\bAUTOINCREMENT\b/iu.test(all(`SELECT sql FROM ${quote(item.schema)}.sqlite_schema WHERE type = 'table' AND name = ?`, item.name)[0]?.sql ?? '');
      for (let at = table ? 0 : skip; at < found.length; at++) {
        const item = found[at], numbered = table && counted(item);
        if (!table && columns.length >= limit) return { columns, next: at };
        let own;
        // A view whose table is gone cannot be read; the others can.
        try { own = all(`PRAGMA ${quote(item.schema)}.table_xinfo(${quote(item.name)})`); } catch (error) { if (table) throw error; continue; }
        for (const column of own) {
          if (table && columns.length >= limit) return { columns, next: at };
          if (column.hidden !== 1) columns.push({ catalog: null, schema: item.schema, table: item.name, name: column.name, jdbcType: null, typeName: column.type, precision: null, scale: null,
            nullable: !column.notnull, defaultValue: column.dflt_value, primaryKey: column.pk > 0, autoIncrement: table || !column.pk || !/^integer$/iu.test(column.type) ? Boolean(numbered && column.pk) : undefined, generated: column.hidden > 1 });
        }
      }
      return { columns };
    }
  };
  parentPort.on('message', ({ id, action, values }) => {
    let answer;
    Atomics.store(stop, 0, 0);
    try { answer = actions[action](values ?? {}) ?? {}; }
    catch (error) { answer = { error: { message: serverWords(error), code: error.code === 'ROCKETBRAIN_CANCELLED' ? error.code : 'ROCKETBRAIN_DATABASE', vendorCode: error.errcode ?? 0 } }; }
    parentPort.postMessage(JSON.stringify({ id, ...answer, state: state() }));
  });
}

function main() {
  const stop = new SharedArrayBuffer(4), worker = new Worker(__filename, { workerData: { stop } });
  const end = () => process.exit(0);
  worker.on('message', line => process.stdout.write(line + '\n'));
  worker.on('error', error => { process.stderr.write(String(error?.message)); process.exit(1); });
  readline.createInterface({ input: process.stdin }).on('line', line => {
    const message = JSON.parse(line);
    if (message.action === 'cancel') Atomics.store(new Int32Array(stop), 0, 1);
    else if (message.action === 'bye') worker.terminate().then(end, end);
    else worker.postMessage(message);
  }).on('close', () => worker.terminate().then(end, end));
}

if (isMainThread) main(); else database();
