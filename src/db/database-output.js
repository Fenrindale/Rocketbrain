'use strict';

const { words } = require('./sql-lexis');
const { duration } = require('./console-run-marks');

const ENTRY_LIMIT = 60;
const MAX_SQL = 4000;
const MAX_MESSAGE = 1500;

// DataGrip's Output lines: "3 rows retrieved starting from 1 in 670 ms (execution: 6 ms, fetching: 664 ms)",
// "1 row affected in 5 ms", and "completed in 5 ms" for a statement that neither reads nor changes rows.
const CHANGES = new Set(['INSERT', 'UPDATE', 'DELETE', 'REPLACE', 'MERGE', 'UPSERT', 'WITH', 'LOAD', 'COPY', 'CALL', 'EXEC', 'EXECUTE']);
function databaseOutputSummary(result, sql = '') {
  if (!result) return 'completed';
  const time = Number.isFinite(result.durationMs) && result.durationMs >= 0 ? ` in ${duration(result.durationMs)}` : '';
  const plural = (count, word) => `${count} ${count === 1 ? word : word + 's'}`;
  const rows = result.columns?.length ? result.rowCount ?? result.rows?.length : undefined;
  // The last page of a console is asked for from the end: "starting from -500".
  const offset = result.browse?.offset ?? (Number.isSafeInteger(result.startRow) ? result.startRow - 1 : undefined);
  const split = time && [result.executionMs, result.fetchingMs].every(value => Number.isFinite(value) && value >= 0)
    ? ` (execution: ${duration(result.executionMs)}, fetching: ${duration(result.fetchingMs)})` : '';
  const lines = [Number.isSafeInteger(rows) && rows >= 0
    ? `${plural(rows, 'row')} retrieved${rows === 0 ? '' : ` starting from ${result.fromEnd ? -result.fromEnd : Number.isSafeInteger(offset) && offset >= 0 ? offset + 1 : 1}`}${time}${split}`
    : Number.isSafeInteger(result.affectedRows) && result.affectedRows >= 0 && (result.affectedRows > 0 || CHANGES.has(words(sql, 'generic')[0]?.word))
      ? `${plural(result.affectedRows, 'row')} affected${time}` : `completed${time}`];
  // What the server said: notices, PRINT lines and warnings.
  if (result.messages?.length) lines.push(...result.messages);
  else if (Number.isSafeInteger(result.warningCount) && result.warningCount > 0) lines.push(plural(result.warningCount, 'warning'));
  return lines.join('\n');
}

function createDatabaseOutput() {
  const entries = new Map();
  // The server connection each client last ran on: a new one gets DataGrip's "Connected" line before its statement.
  const connections = new Map();
  const room = () => { if (entries.size === ENTRY_LIMIT) entries.delete(entries.keys().next().value); };
  const joins = (client, state) => {
    const connectionId = state?.connected === false ? undefined : state?.connectionId;
    if (client === undefined || !Number.isSafeInteger(connectionId) || connections.get(client) === connectionId) return false;
    connections.set(client, connectionId);
    return true;
  };
  return {
    /** A line of its own: "Manual transaction mode ON", "transaction committed: @console [shop]". */
    note(record, message, state) {
      room();
      const at = new Date().toISOString(), connected = joins(record.clientId ?? record.sessionId, state);
      entries.set(record.id, { id: record.id, timestamp: at, finishedAt: at, clientId: record.clientId, clientLabel: record.clientLabel, sessionId: record.sessionId,
        clientUri: record.clientUri, sourceLabel: String(record.source ?? 'Data source').split(' · ')[0].slice(0, 100), status: 'note', message: message.slice(0, MAX_MESSAGE),
        ...(connected && { connected }) });
    },
    begin(record) {
      room();
      entries.set(record.id, { id: record.id, timestamp: new Date().toISOString(),
        clientId: record.clientId, clientLabel: record.clientLabel,
        sessionId: record.sessionId, clientUri: record.clientUri,
        sourceLabel: String(record.sourceLabel || record.source || 'Data source').split(' · ')[0].slice(0, 100),
        ...(typeof record.outputSchema === 'string' && record.outputSchema && { schema: record.outputSchema.slice(0, 100) }),
        source: String(record.source ?? '').slice(0, MAX_MESSAGE), sql: record.sql.replace(/(?:\s*;)+\s*$/u, '').slice(0, MAX_SQL), status: 'running',
        message: 'Running…' });
    },
    finish(id, result, error, state = result?.state) {
      const entry = entries.get(id);
      if (entry?.status !== 'running') return false;
      const sql = typeof result?.browse?.sql === 'string' ? result.browse.sql.slice(0, MAX_SQL) : entry.sql;
      const connected = joins(entry.clientId ?? entry.sessionId, state);
      entries.set(id, { ...entry, sql, status: error ? 'error' : 'done', finishedAt: new Date().toISOString(),
        ...(connected && { connected: true }),
        ...(Number.isFinite(result?.durationMs) && result.durationMs >= 0 && { elapsedMs: result.durationMs }),
        message: error ? String(error).slice(0, MAX_MESSAGE) : databaseOutputSummary(result, sql) });
      return true;
    },
    snapshot: () => [...entries.values()],
    /** All of it, or what the sessions with these ids wrote. */
    clear(sessionIds) { if (!sessionIds) entries.clear(); else for (const [id, entry] of entries) if (sessionIds.includes(entry.sessionId) && entry.status !== 'running') entries.delete(id); },
  };
}

module.exports = { createDatabaseOutput };
