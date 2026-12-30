'use strict';

const { EventEmitter } = require('node:events');

const inSchema = /information_schema\.(\w+)/u, named = /^SHOW CREATE (?:TABLE|VIEW) `([^`]+)`\.`([^`]+)`$/u;

/**
 * A MySQL or MariaDB server as far as reading its schemas goes: a stand-in for the driver, which answers from `schemas`, a list of tables by schema.
 * A table is { name, columns, indexes?, note? }: how many columns and indexes it has, and the comment of each column. Rows come only while the
 * connection is not paused, as from a real one. `answer(sql, values, connection)` goes first: rows, an Error, or 'nothing' for a server that stays silent.
 * USE takes a session to another schema, which is `connection.options.database` from then on.
 * `wait(sql, values)` may give a promise the answer comes after.
 * KILL QUERY ends the statement another connection waits for: with an error there, and that connection stays. `status` of a connection is what the
 * server says of its session: 2 for Auto mode, 1 for an open transaction.
 */
function schemaServer(schemas, { version = '11.4.8-MariaDB', database = 'app', answer, wait } = {}) {
  const asked = [], connections = [];
  function columnsOf(sql, tables) {
    return tables.flatMap(table => Array.from({ length: table.columns }, (_, at) => /IS_NULLABLE/u.test(sql) ?
      [table.name, `c${at}`, 'int', 'YES', null, at ? '' : 'PRI', '', at + 1, table.note ?? '', null, null] : [table.name, `c${at}`, 'int', at ? '' : 'PRI']));
  }
  function rowsOf(sql, values, connection) {
    const own = connection.options?.database || database;
    const area = inSchema.exec(sql)?.[1], show = named.exec(sql);
    if (show) return [[show[2], `CREATE TABLE \`${show[2]}\` (${JSON.stringify(schemas[show[1]].find(table => table.name === show[2]))}) ENGINE=InnoDB`]];
    if (/^SELECT VERSION\(\), DATABASE\(\), @@SESSION\.sql_mode, @@lower_case_table_names, CURRENT_USER\(\)/u.test(sql)) return [[version, own, 'STRICT_TRANS_TABLES', 0, 'tester@localhost']];
    if (/^SELECT VERSION\(\), DATABASE\(\)$/u.test(sql)) return [[version, own]];
    if (/^SELECT VERSION\(\), @@sql_mode/u.test(sql)) return [[version, 'STRICT_TRANS_TABLES', 0]];
    if (/^SELECT @@SESSION\.sql_mode, VERSION\(\), DATABASE\(\), CONNECTION_ID\(\)/u.test(sql)) return [['STRICT_TRANS_TABLES', version, own, connection.threadId]];
    if (/^SELECT CURRENT_USER\(\), CURRENT_ROLE\(\)/u.test(sql)) return [['tester@localhost', null, 0]];
    if (/^SHOW SESSION VARIABLES/u.test(sql)) return [['transaction_isolation', 'REPEATABLE-READ']];
    if (/ FROM mysql\.user |^SELECT CURRENT_USER\(\)$/u.test(sql)) return [];
    if (!area) return [[1]];
    // The names behind the one that is given last, or all of them.
    if (area === 'SCHEMATA' && /= CAST\(\? AS BINARY\)|^SELECT SCHEMA_NAME .*WHERE BINARY SCHEMA_NAME=BINARY \?$/u.test(sql)) return schemas[values[0]] ? [[values[0]]] : [];
    if (area === 'SCHEMATA') return Object.keys(schemas).filter(schema => values[1] === undefined || schema > values[1]).sort().map(schema => [schema, schema]);
    // Every value is given twice where the server compares twice, and all behind the first are names of tables.
    const [schema, ...names] = [...new Set(values)], tables = (schemas[schema] ?? []).filter(table => !names.length || names.includes(table.name));
    if (area === 'TABLES') return (/^SELECT TABLE_NAME,TABLE_TYPE FROM/u.test(sql) ? tables.slice(0, Number(/LIMIT (\d+)$/u.exec(sql)[1])).map(table => [table.name, 'BASE TABLE']) :
      tables.map(table => [table.name, 'BASE TABLE', 'InnoDB', 'utf8mb4_bin', '']));
    if (area === 'COLUMNS') return columnsOf(sql, tables);
    if (area === 'STATISTICS') return tables.flatMap(table => Array.from({ length: table.indexes ?? 1 }, (_, at) => [table.name, at ? `by_${at}` : 'PRIMARY', at ? 1 : 0, 1, `c${at}`, null, 'BTREE', 'A']));
    return [];
  }
  function createConnection(options) {
    const connection = Object.assign(new EventEmitter(), { status: 2 }); let isPaused = false, goOn = () => {};
    const query = (request, done) => {
      const killed = typeof request === 'string' && /^KILL QUERY (\d+)$/u.exec(request)?.[1];
      if (killed) {
        asked.push(request); const refused = answer?.(request, []); if (refused === 'nothing') return undefined;
        queueMicrotask(() => {
          if (refused) { done(refused); return; }
          done(null, { affectedRows: 0, serverStatus: connection.status }); const other = connections.find(item => item.threadId === Number(killed)), waiting = other?.waiting; if (!waiting) return;
          other.waiting = undefined; waiting.emit('error', Object.assign(Error('Query execution was interrupted'), { code: 'ER_QUERY_INTERRUPTED', errno: 1317, sqlState: '70100' }));
        });
        return undefined;
      }
      const [, chosen] = /^USE `([^`]+)`$/u.exec(request.sql ?? request) ?? []; if (chosen !== undefined) connection.options = { ...connection.options, database: chosen };
      if (typeof request === 'string') {
        if (request.startsWith('START TRANSACTION')) connection.status |= 1; else if (['COMMIT', 'ROLLBACK'].includes(request)) connection.status &= ~1;
        queueMicrotask(() => { if (!connection.isDestroyed) done(null, { affectedRows: 0, serverStatus: connection.status }); }); return undefined;
      }
      const { sql, values = [] } = request, stream = new EventEmitter(); asked.push(sql);
      void Promise.resolve(wait?.(sql, values)).then(() => {
        const rows = answer?.(sql, values, connection) ?? rowsOf(sql, values, connection); let at = 0;
        if (rows === 'nothing' || connection.isDestroyed) { connection.waiting = stream; return; }
        if (rows instanceof Error) { stream.emit('error', rows); return; }
        const [, shown] = /^SHOW CREATE (TABLE|VIEW) /u.exec(sql) ?? [], heads = shown && (shown === 'VIEW' ? ['View', 'Create View'] : ['Table', 'Create Table']);
        stream.emit('fields', (rows[0] ?? ['none']).map((_, column) => ({ name: heads?.[column] ?? `f${column}` })));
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
