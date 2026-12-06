'use strict';

const fs = require('node:fs/promises');
const fsSync = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const filePattern = /^rocketbrain-demo-sqlite-[a-f0-9-]{36}\.sqlite$/iu;
const canceled = () => Object.assign(Error('Demo SQLite creation was canceled.'),
  { code: 'ROCKETBRAIN_SQLITE_CANCELED' });

function createDemoSqliteSource({ directory, wasmFile, adapter, sqlite, openQuery,
  isTrusted = () => true, loadSql = () => {
    const initSqlJs = require('sql.js');
    return wasmFile && fsSync.existsSync(wasmFile) ?
      initSqlJs({ locateFile: () => wasmFile }) : initSqlJs();
  } }) {
  if (!path.isAbsolute(directory)) throw Error('Demo SQLite requires an application storage directory.');
  let inFlight;
  const check = signal => {
    if (!isTrusted()) throw Error('Trust this open workspace before creating Demo SQLite.');
    if (signal?.aborted) throw canceled();
  };
  const owned = row => row?.profile?.name === 'Demo SQLite' &&
    path.dirname(row.profile.file) === directory && filePattern.test(path.basename(row.profile.file));
  const open = async row => {
    const source = await sqlite.open(row.profile.file);
    await openQuery('actor');
    return { row, source, reused: true };
  };

  async function create(signal) {
    check(signal);
    const previous = adapter.list().find(owned);
    if (previous) return open(previous);

    const SQL = await loadSql();
    check(signal);
    const database = new SQL.Database();
    let bytes;
    try {
      database.run(`PRAGMA foreign_keys = ON;
        CREATE TABLE actor (actor_id INTEGER PRIMARY KEY, first_name TEXT NOT NULL,
          last_name TEXT NOT NULL, last_update TEXT NOT NULL);
        CREATE TABLE film (film_id INTEGER PRIMARY KEY, title TEXT NOT NULL,
          release_year INTEGER NOT NULL);
        CREATE TABLE film_actor (actor_id INTEGER NOT NULL REFERENCES actor(actor_id),
          film_id INTEGER NOT NULL REFERENCES film(film_id),
          PRIMARY KEY (actor_id, film_id));
        INSERT INTO actor VALUES
          (1, 'Mira', 'Park', '2026-01-01'),
          (2, 'Elias', 'Novak', '2026-01-02'),
          (3, 'Amara', 'Reed', '2026-01-03');
        INSERT INTO film VALUES
          (1, 'The Glass Orchard', 2024),
          (2, 'Orbit Market', 2025);
        INSERT INTO film_actor VALUES (1, 1), (2, 1), (2, 2), (3, 2);`);
      bytes = database.export();
    } finally { database.close(); }
    check(signal);

    await fs.mkdir(directory, { recursive: true });
    check(signal);
    const file = path.join(directory, `rocketbrain-demo-sqlite-${randomUUID()}.sqlite`);
    const id = randomUUID();
    let handle, created = false;
    try {
      handle = await fs.open(file, 'wx', 0o600);
      created = true;
      await handle.writeFile(bytes);
      await handle.close();
      handle = undefined;
      check(signal);
      const row = await adapter.save({ profile: { id, name: 'Demo SQLite', file,
        connectionType: 'default' } });
      const result = await open(row);
      return { ...result, reused: false };
    } catch (error) {
      if (handle) await handle.close();
      // Never remove a file whose profile was already committed, even if opening its console failed.
      if (created && !adapter.list().some(row => row.id === id)) await fs.unlink(file);
      throw error;
    }
  }

  return signal => {
    if (inFlight) return inFlight;
    const job = create(signal);
    inFlight = job;
    void job.finally(() => { if (inFlight === job) inFlight = undefined; }).catch(() => {});
    return job;
  };
}

module.exports = { createDemoSqliteSource };
