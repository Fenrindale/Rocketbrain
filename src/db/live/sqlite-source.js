'use strict';

const { openSqliteConnection } = require('./sqlite-connection');
const { pathToFileURL } = require('node:url');

/** A SQLite file as the source of consoles. Every console opens the file in a process of its own. */
function createSqliteSource({ file, existing = false, open = openSqliteConnection }) {
  // A saved file may disappear between the last read and the actual open. Only the
  // new-source dialog may create it. SQLite checks mode=rw as part of opening it.
  const connect = options => open({ ...options, file: existing && !options?.readOnly ? `${pathToFileURL(file).href}?mode=rw` : file });
  return { engine: 'sqlite', dialect: 'sqlite', database: 'main', switches: null, connect, close: async () => {} };
}

module.exports = { createSqliteSource };
