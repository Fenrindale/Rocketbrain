'use strict';

const { EventEmitter } = require('node:events');

const inSchema = /information_schema\.(\w+)/u, named = /^SHOW CREATE (?:TABLE|VIEW) `([^`]+)`\.`([^`]+)`$/u;

/**
 * A MySQL or MariaDB server as far as reading its schemas goes: a stand-in for the driver, which answers from `schemas`, a list of tables by schema.
 * A table is { name, columns, indexes?, note? }: how many columns and indexes it has, and the comment of each column. Rows come only while the
 * connection is not paused, as from a real one. `answer(sql, values)` goes first: rows, an Error, or 'nothing' for a server that stays silent.
 * KILL QUERY ends the statement another connection waits for: with an error there, and that connection stays.
 */
function schemaServer(schemas, { version = '11.4.8-MariaDB', database = 'app', answer } = {}) {
  const asked = [], connections = [];
  function columnsOf(sql, tables) {
    return tables.flatMap(table => Array.from({ length: table.columns }, (_, at) => /IS_NULLABLE/u.test(sql) ?
      [table.name, `c${at}`, 'int', 'YES', null, at ? '' : 'PRI', '', at + 1, table.note ?? '', null, null] : [table.name, `c${at}`, 'int', at ? '' : 'PRI']));
  }
  function rowsOf(sql, values, connection) {
    const area = inSchema.exec(sql)?.[1], show = named.exec(sql);
    if (show) return [[show[2], `CREATE TABLE \`${show[2]}\` (${JSON.stringify(schemas[show[1]].find(table => table.name === show[2]))}) ENGINE=InnoDB`]];
    if (/^SELECT VERSION\(\), DATABASE\(\), @@SESSION\.sql_mode, @@lower_case_table_names, CURRENT_USER\(\)/u.test(sql)) return [[version, database, 'STRICT_TRANS_TABLES', 0, 'tester@localhost']];
    if (/^SELECT VERSION\(\), DATABASE\(\)$/u.test(sql)) return [[version, database]];
    if (/^SELECT VERSION\(\), @@sql_mode/u.test(sql)) return [[version, 'STRICT_TRANS_TABLES', 0]];
    if (/^SELECT @@SESSION\.sql_mode, VERSION\(\), DATABASE\(\), CONNECTION_ID\(\)/u.test(sql)) return [['STRICT_TRANS_TABLES', version, database, connection.threadId]];
    if (/^SELECT CURRENT_USER\(\), CURRENT_ROLE\(\)/u.test(sql)) return [['tester@localhost', null, 0]];
    if (/^SHOW SESSION VARIABLES/u.test(sql)) return [['transaction_isolation', 'REPEATABLE-READ']];
    if (!area) return [[1]];
    // The names behind the one that is given last.
    if (area === 'SCHEMATA') return Object.keys(schemas).filter(schema => schema > values[1]).sort().map(schema => [schema, schema]);
    // Every value is given twice where the server compares twice, and all behind the first are names of tables.
    const [schema, ...names] = [...new Set(values)], tables = (schemas[schema] ?? []).filter(table => !names.length || names.includes(table.name));
    if (area === 'TABLES') return (/^SELECT TABLE_NAME,TABLE_TYPE FROM/u.test(sql) ? tables.slice(0, Number(/LIMIT (\d+)$/u.exec(sql)[1])).map(table => [table.name, 'BASE TABLE']) :
      tables.map(table => [table.name, 'BASE TABLE', 'InnoDB', 'utf8mb4_bin', '']));
    if (area === 'COLUMNS') return columnsOf(sql, tables);
    if (area === 'STATISTICS') return tables.flatMap(table => Array.from({ length: table.indexes ?? 1 }, (_, at) => [table.name, at ? `by_${at}` : 'PRIMARY', at ? 1 : 0, 1, `c${at}`, null, 'BTREE', 'A']));
    return [];
  }
  function createConnection(options) {
    const connection = new EventEmitter(); let status = 2, isPaused = false, goOn = () => {};
    const query = (request, done) => {
      const killed = typeof request === 'string' && /^KILL QUERY (\d+)$/u.exec(request)?.[1];
      if (killed) {
        asked.push(request); const refused = answer?.(request, []); if (refused === 'nothing') return undefined;
        queueMicrotask(() => {
          if (refused) { done(refused); return; }
          done(null, { affectedRows: 0, serverStatus: status }); const other = connections.find(item => item.threadId === Number(killed)), waiting = other?.waiting; if (!waiting) return;
          other.waiting = undefined; waiting.emit('error', Object.assign(Error('Query execution was interrupted'), { code: 'ER_QUERY_INTERRUPTED', errno: 1317, sqlState: '70100' }));
        });
        return undefined;
      }
      if (typeof request === 'string') {
        if (request.startsWith('START TRANSACTION')) status |= 1; else if (['COMMIT', 'ROLLBACK'].includes(request)) status &= ~1;
        queueMicrotask(() => { if (!connection.isDestroyed) done(null, { affectedRows: 0, serverStatus: status }); }); return undefined;
      }
      const { sql, values = [] } = request, stream = new EventEmitter(); asked.push(sql);
      queueMicrotask(() => {
        const rows = answer?.(sql, values) ?? rowsOf(sql, values, connection); let at = 0;
        if (rows === 'nothing' || connection.isDestroyed) { connection.waiting = stream; return; }
        if (rows instanceof Error) { stream.emit('error', rows); return; }
        stream.emit('fields', (rows[0] ?? ['none']).map((_, column) => ({ name: `f${column}` })));
        goOn = () => { while (at < rows.length && !isPaused && !connection.isDestroyed) stream.emit('result', rows[at++]); if (at === rows.length && !isPaused && !connection.isDestroyed) { goOn = () => {}; stream.emit('end'); } };
        goOn();
      });
      return stream;
    };
    connections.push(Object.assign(connection, { options, threadId: connections.length + 7, pauses: 0, isDestroyed: false, query, execute: query, connect: done => queueMicrotask(() => done()), end(done) { done?.(); },
      destroy() { connection.isDestroyed = true; }, pause() { isPaused = true; connection.pauses++; }, resume() { isPaused = false; queueMicrotask(() => goOn()); } }));
    return connection;
  }
  return { createConnection, connections, asked, schemas };
}

const tablesOf = (count, more = {}) => Array.from({ length: count }, (_, at) => ({ name: `t_${String(at).padStart(5, '0')}`, columns: 12, ...more }));

module.exports = { schemaServer, tablesOf };
