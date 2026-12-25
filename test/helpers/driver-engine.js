'use strict';

const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

// What the engines were seen to do, one by one, where they differ in a transaction. `keepsReadOnly`: the engine refuses a write on a
// connection that was made read-only. `failsWhole`: a statement that fails spoils its transaction until it is rolled back, and COMMIT does that
// without a word. `oneSavepoint`: a second one is refused while there is another.
const ENGINES = {
  h2: { product: 'H2', savepoints: true },
  hsqldb: { product: 'HSQL Database Engine', savepoints: true, keepsReadOnly: true },
  derby: { product: 'Apache Derby', savepoints: /^SAVEPOINT \w+ ON ROLLBACK RETAIN CURSORS$/u, oneSavepoint: true, keepsReadOnly: true },
  firebird: { product: 'Firebird', savepoints: true, keepsReadOnly: true },
  postgresql: { product: 'PostgreSQL', savepoints: true, failsWhole: true, refusesReadOnly: 'manual' },
  duckdb: { product: 'DuckDB', failsWhole: true, refusesReadOnly: 'always' }
};
const refused = (message, sqlState) => Object.assign(Error(message), { code: 'ROCKETBRAIN_DATABASE', ...(sqlState && { sqlState }) });

/**
 * A stand-in for the driver process of an engine: `source` is what jdbc-source.js gives to LiveConsoleService. The rows are real, in a file
 * of SQLite, so that a test can ask what was committed: `stored(sql)`. `sent` has every statement and request in its order, `before(name)`
 * may throw or `lose()` the connection that is asked, a connection `end`s without a word or `vanish`es with its process, and `tables` is the list of the driver where a test needs one of its own.
 * A third function of `before` takes the open transaction back, as an engine does with the victim of a deadlock. `schemas` have the table `box` of
 * main once more, and SET SCHEMA or the driver chooses the one in which `box` is looked for.
 */
function driverEngine(t, dialect, { setup = "CREATE TABLE box(id INTEGER PRIMARY KEY, label TEXT); INSERT INTO box VALUES (1,'one'),(2,'two'),(3,'three')", tables, schemas = [], before = () => {} } = {}) {
  const rules = ENGINES[dialect], folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-driver-engine-')), file = path.join(folder, 'engine.sqlite'), sent = [], connections = [];
  const open = () => { const db = new DatabaseSync(file); for (const name of schemas) db.exec(`ATTACH '${path.join(folder, name + '.sqlite').replaceAll("'", "''")}' AS ${name}`); return db; };
  for (const name of schemas) { const db = new DatabaseSync(path.join(folder, name + '.sqlite')); db.exec(setup); db.close(); }
  const outside = open();
  outside.exec(setup);
  t.after(() => { outside.close(); for (const item of connections) item.end(); fs.rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });
  const engine = { sent, connections, schemas: [...schemas], before, stored: sql => outside.prepare(sql).all().map(row => Object.values(row).join('|')) };

  async function connect({ autocommit, readOnly }) {
    if (readOnly && rules.refusesReadOnly === 'always') throw refused("Can't change read-only status on connection level.");
    const db = open(), listeners = [];
    let auto = autocommit, isReadOnly = false, dirty = false, spoiled = false, isOpen = true, closed = false, marks = 0, schema = 'main';
    const end = () => { if (isOpen) { isOpen = false; db.close(); } };
    const goTo = name => { if (name !== 'main' && !engine.schemas.includes(name)) throw refused(`There is no schema ${name}`, '3F000'); schema = name; };
    const vanish = () => { end(); for (const listener of listeners) listener(refused('The connection was closed.')); }, lose = () => { vanish(); throw refused('The connection was closed.'); };
    const ask = (name, work) => {
      if (!isOpen) throw refused('The connection was closed.');
      sent.push(name);
      engine.before(name, lose, () => { finish('ROLLBACK'); throw refused('Deadlock detected. The current transaction was rolled back', '40001'); });
      return work();
    };
    const finish = how => { if (db.isTransaction) db.exec(how); dirty = spoiled = false; marks = 0; };
    const setReadOnly = on => {
      if (rules.refusesReadOnly === 'always' || rules.refusesReadOnly === 'manual' && !auto) throw refused('cannot change transaction read-only property in the middle of a transaction');
      // The others only say so.
      if (rules.keepsReadOnly) { isReadOnly = on; db.exec(`PRAGMA query_only = ${on ? 1 : 0}`); }
    };
    function statement(text) {
      const chosen = /^SET SCHEMA (\w+)$/u.exec(text)?.[1];
      if (chosen) { goTo(chosen); return { results: [{ updated: 0 }] }; }
      const sql = schema === 'main' ? text : text.replace(/(?<![\w.'"])box\b/gu, schema + '.box');
      const mark = /^(SAVEPOINT|RELEASE SAVEPOINT|ROLLBACK TO SAVEPOINT)\b/u.exec(sql)?.[1];
      if (spoiled && !(mark === 'ROLLBACK TO SAVEPOINT' && marks)) throw refused('Current transaction is aborted (please ROLLBACK)');
      if (!auto) { if (!db.isTransaction) db.exec('BEGIN'); dirty = true; }
      try {
        if (mark && !(mark === 'SAVEPOINT' && rules.savepoints instanceof RegExp ? rules.savepoints.test(sql) : rules.savepoints)) throw Error('syntax error at or near "SAVEPOINT"');
        if (mark === 'SAVEPOINT') {
          if (rules.oneSavepoint && marks) throw Error('The maximum number of savepoints has been reached.');
          marks++;
        } else if (mark === 'RELEASE SAVEPOINT') marks--;
        else if (mark) spoiled = false;
        const ready = db.prepare(sql.replace(/ ON ROLLBACK RETAIN CURSORS$/u, '')), columns = ready.columns();
        if (!columns.length) return { results: [{ updated: Number(ready.run().changes) }] };
        return { results: [{ columns: columns.map(item => ({ name: item.name, table: item.table, column: item.column, schema, typeName: item.type ?? '' })), rows: ready.all().map(row => Object.values(row).map(value => value === null ? null : String(value))), truncated: false }] };
      } catch (error) { if (rules.failsWhole && !auto) spoiled = true; throw refused(error.message); }
    }
    const connection = {
      server: { product: rules.product, version: '1' }, end, vanish, onLost: listener => { listeners.push(listener); }, closed: () => closed,
      state: () => ({ open: isOpen, autocommit: auto, inTransaction: isOpen && dirty, readOnly: isReadOnly, isolation: 2, catalog: null, schema }),
      run: async sql => ask(sql, () => statement(sql)),
      cursor: async sql => ask(sql, () => { const { results: [item] } = statement(sql); connection.rest = item; return { results: [{ ...item, rows: [] }] }; }),
      next: async () => ask('next', () => ({ results: [connection.rest] })), leave: async () => {},
      commit: async () => ask('commit', () => finish(spoiled ? 'ROLLBACK' : 'COMMIT')), rollback: async () => ask('rollback', () => finish('ROLLBACK')),
      // JDBC commits what is open when it is turned on.
      setAutocommit: async on => ask('autocommit ' + on, () => { if (on) finish(spoiled ? 'ROLLBACK' : 'COMMIT'); auto = on; }),
      setReadOnly: async on => ask('readonly ' + on, () => setReadOnly(on)), setIsolation: async () => ask('isolation', () => { if (dirty) throw refused('Not in a transaction.'); }),
      setSchema: async name => goTo(name), setCatalog: async () => {},
      tables: async () => ({ tables: tables ?? db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map(({ name }) => ({ name, kind: 'TABLE' })), truncated: false }),
      columns: async ({ table }) => ({ columns: (table ? [table] : []).flatMap(name => db.prepare('SELECT name, type, pk FROM pragma_table_info(?, ?)').all(name, schema).map(item => ({ schema, table: name, name: item.name, typeName: item.type, primaryKey: item.pk > 0 }))), truncated: false }),
      keys: async ({ table }) => db.prepare('SELECT name FROM pragma_table_info(?) WHERE pk > 0').all(table).map(item => item.name), links: async () => [],
      close: async () => { closed = true; end(); }
    };
    if (readOnly) setReadOnly(true);
    connections.push(connection);
    return connection;
  }
  engine.source = { engine: dialect, dialect, label: dialect, switches: schemas.length ? 'schema' : null, connect, close: async () => {} };
  return engine;
}

module.exports = { driverEngine, ENGINES };
