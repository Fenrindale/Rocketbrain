'use strict';

const ENTRY_LIMIT = 60;
const MAX_SQL = 4000;
const MAX_MESSAGE = 1500;

// DataGrip's Output lines: "3 rows retrieved starting from 1 in 670 ms (execution: 6 ms, fetching: 664 ms)",
// "1 row affected in 5 ms", "completed in 5 ms".
function databaseOutputSummary(result) {
  if (!result) return 'completed';
  const time = Number.isFinite(result.durationMs) && result.durationMs >= 0 ? ` in ${Math.round(result.durationMs)} ms` : '';
  const plural = (count, word) => `${count} ${count === 1 ? word : word + 's'}`;
  const rows = result.columns?.length ? result.rowCount ?? result.rows?.length : undefined;
  const offset = result.browse?.offset ?? (Number.isSafeInteger(result.startRow) ? result.startRow - 1 : undefined);
  const split = time && [result.executionMs, result.fetchingMs].every(value => Number.isFinite(value) && value >= 0)
    ? ` (execution: ${Math.round(result.executionMs)} ms, fetching: ${Math.round(result.fetchingMs)} ms)` : '';
  const lines = [Number.isSafeInteger(rows) && rows >= 0
    ? `${plural(rows, 'row')} retrieved starting from ${Number.isSafeInteger(offset) && offset >= 0 ? offset + 1 : 1}${time}${split}`
    : Number.isSafeInteger(result.affectedRows) && result.affectedRows >= 0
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
  return {
    begin(record) {
      if (entries.size === ENTRY_LIMIT) entries.delete(entries.keys().next().value);
      entries.set(record.id, { id: record.id, timestamp: new Date().toISOString(),
        clientId: record.clientId, clientLabel: record.clientLabel,
        sessionId: record.sessionId, clientUri: record.clientUri,
        sourceLabel: String(record.sourceLabel || record.source || 'Data source').split(' · ')[0].slice(0, 100),
        ...(typeof record.outputSchema === 'string' && record.outputSchema && { schema: record.outputSchema.slice(0, 100) }),
        source: String(record.source ?? '').slice(0, MAX_MESSAGE), sql: record.sql.slice(0, MAX_SQL), status: 'running',
        message: 'Running…' });
    },
    finish(id, result, error, state = result?.state) {
      const entry = entries.get(id);
      if (entry?.status !== 'running') return false;
      const sql = typeof result?.browse?.sql === 'string' ? result.browse.sql.slice(0, MAX_SQL) : entry.sql;
      const client = entry.clientId ?? entry.sessionId, connectionId = state?.connected === false ? undefined : state?.connectionId;
      const connected = client !== undefined && Number.isSafeInteger(connectionId) && connections.get(client) !== connectionId;
      if (connected) connections.set(client, connectionId);
      entries.set(id, { ...entry, sql, status: error ? 'error' : 'done', finishedAt: new Date().toISOString(),
        ...(connected && { connected: true }),
        message: error ? String(error).slice(0, MAX_MESSAGE) : databaseOutputSummary(result) });
      return true;
    },
    snapshot: () => [...entries.values()],
    clear: () => entries.clear(),
  };
}

module.exports = { createDatabaseOutput };
