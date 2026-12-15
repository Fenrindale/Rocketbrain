'use strict';

const { openSqliteConnection } = require('./sqlite-connection');

/** A SQLite file as the source of consoles. Every console opens the file in a process of its own. */
function createSqliteSource({ file, open = openSqliteConnection }) {
  return { engine: 'sqlite', dialect: 'sqlite', database: 'main', switches: null, connect: options => open({ ...options, file }), close: async () => {} };
}

module.exports = { createSqliteSource };
