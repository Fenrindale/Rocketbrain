'use strict';

const { tokenize } = require('./syntax/tokens');
const { limits } = require('./catalog-refresh');

/** Names changed by a successful MySQL or MariaDB statement. An entry without
 * a name asks for the whole schema. Temporary tables belong to one session. */
function changedObjects(sql, database, mode = []) {
  if (!database) return [];
  if (sql.length > 65536) return [{ schema: database }];
  const { tokens, open } = tokenize(sql, 'mysql', { ansiQuotes: mode.includes('ANSI_QUOTES'), plainBackslash: mode.includes('NO_BACKSLASH_ESCAPES') });
  const action = tokens[0]?.upper;
  if (!['CREATE', 'ALTER', 'DROP', 'RENAME'].includes(action)) return [];
  const whole = [{ schema: database }];
  if (open || tokens.some((token, index) => token.kind === 'symbol' && token.value === ';' && index < tokens.length - 1)) return whole;
  let at = 1;
  const take = word => { if (tokens[at]?.upper !== word) return false; at++; return true; };
  const sign = value => { if (tokens[at]?.kind !== 'symbol' || tokens[at].value !== value) return false; at++; return true; };
  const name = () => ['name', 'word'].includes(tokens[at]?.kind) ? tokens[at++].value : undefined;
  const objects = [];
  function object() {
    const first = name(), qualified = sign('.'), schema = qualified ? first : database, table = qualified ? name() : first;
    if (!schema || !table) return false;
    objects.push({ schema, name: table });
    return true;
  }
  if (take('OR') && !take('REPLACE')) return whole;
  if (take('TEMPORARY')) return [];
  if (!take('TABLE') && !take('VIEW')) return whole;
  if (take('IF')) { take('NOT'); if (!take('EXISTS')) return whole; }
  do {
    if (!object()) return whole;
    if (action === 'RENAME' && (!take('TO') || !object())) return whole;
  } while ((action === 'DROP' || action === 'RENAME') && sign(','));
  if (action === 'ALTER') {
    // RENAME COLUMN/INDEX/KEY only changes the structure of the first table.
    for (; at < tokens.length; at++) if (tokens[at].upper === 'RENAME') {
      at++;
      if (take('COLUMN') || take('INDEX') || take('KEY')) continue;
      if (!take('TO')) take('AS');
      if (!object()) return [{ schema: objects[0].schema }];
      break;
    }
  }
  return objects;
}

/** Group DDL from all consoles of a source by schema. Each batch belongs to
 * the tree connection observed before execution, even if a job has to wait. */
function createMysqlConsoleChanges({ sources, refresh, failed, delay = 150 }) {
  const pending = new Map(), reading = new Map();
  const keyOf = (source, epoch, schema) => JSON.stringify([source.id, epoch, schema]);
  function schedule(source, epoch, schema, name) {
    const key = keyOf(source, epoch, schema);
    let batch = pending.get(key);
    if (!batch) {
      batch = { names: new Set() };
      pending.set(key, batch);
      batch.done = (async () => {
        await new Promise(resolve => setTimeout(resolve, delay));
        pending.delete(key);
        if (!source.db || source.epoch !== epoch) return;
        // Exact spelling is required to distinguish a rename from a deletion.
        const names = source.metadata?.tableNameCaseSensitive &&
          batch.names && batch.names.size <= limits.selected ? [...batch.names] : undefined;
        await refresh(source, epoch, schema, names);
      })().catch(error => {
        if (source.db && source.epoch === epoch && error?.code !== 'ROCKETBRAIN_CANCELLED') failed(source);
      }).finally(() => { if (reading.get(key) === batch) reading.delete(key); });
      reading.set(key, batch);
    }
    if (name) batch.names?.add(name); else batch.names = undefined;
    return batch.done;
  }
  function capture(source, routeKey, database, sql) {
    if (!source?.db || !routeKey || source.tableLayoutConnection !== routeKey) return;
    const { epoch } = source;
    return () => {
      if (!source.db || source.epoch !== epoch || !sources.has(source.id)) return;
      const changes = changedObjects(sql, database, source.metadata?.sqlMode);
      if (!changes.length) return;
      const fold = source.metadata?.tableNameCaseSensitive === false;
      const key = value => fold ? value.toLowerCase() : value;
      const shown = new Map([source.database, ...sources.shown(source.id)].filter(Boolean).map(value => [key(value), value]));
      const jobs = new Set();
      for (const item of changes) {
        const schema = shown.get(key(item.schema));
        if (schema) jobs.add(schedule(source, epoch, schema, item.name));
      }
      return Promise.all(jobs);
    };
  }
  capture.waiting = (source, schema) => reading.get(keyOf(source, source.epoch, schema))?.done;
  return capture;
}

module.exports = { changedObjects, createMysqlConsoleChanges };
