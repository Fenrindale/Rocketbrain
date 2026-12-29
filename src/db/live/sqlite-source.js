'use strict';

const { openSqliteConnection } = require('./sqlite-connection');
const { pathToFileURL } = require('node:url');
const fs = require('node:fs/promises');

async function sqliteFileId(file) {
  const info = await fs.stat(file, { bigint: true });
  return `${info.dev}:${info.ino}:${info.birthtimeNs}`;
}

/** A SQLite file as the source of consoles. Every console opens the file in a process of its own. */
function createSqliteSource({ file, existing = false, open = openSqliteConnection }) {
  // A saved file may disappear between the last read and the actual open. Only the
  // new-source dialog may create it. SQLite checks mode=rw as part of opening it.
  const connect = options => open({ ...options, file: existing && !options?.readOnly ? `${pathToFileURL(file).href}?mode=rw` : file });
  return { engine: 'sqlite', dialect: 'sqlite', database: 'main', switches: null, connect, close: async () => {} };
}

// Keep the last check of a reviewed schema and its DDL on one connection.
// A console would be able to reconnect after losing the write lock.
async function changeSqliteSchema(source, statements, { checkSqlite, verifySqlite, guard, signal, single }) {
  let connection;
  try {
    guard();
    connection = await source.connect({ readOnly: false, signal });
    await connection.run('BEGIN IMMEDIATE', { signal });
    await checkSqlite(connection, signal);
    for (const sql of statements) {
      guard();
      signal.throwIfAborted();
      await connection.run(sql, { signal, single });
    }
    if (verifySqlite) await verifySqlite(connection, signal);
    guard();
    signal.throwIfAborted();
    await connection.commit();
    return { completed: statements.length, attempted: true };
  } catch (failure) {
    if (connection?.state().inTransaction) await connection.rollback().catch(() => {});
    return { completed: 0, attempted: !!connection, failure };
  } finally { await connection?.close(); }
}

module.exports = { createSqliteSource, changeSqliteSchema, sqliteFileId };
