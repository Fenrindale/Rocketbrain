'use strict';

const ENTRY_LIMIT = 60;
const MAX_SQL = 4000;
const MAX_MESSAGE = 1500;

function databaseOutputSummary(result) {
  if (!result) return 'Completed';
  const details = [];
  const count = result.columns?.length ? result.rowCount ?? result.rows?.length : result.affectedRows;
  if (Number.isSafeInteger(count) && count >= 0) {
    details.push(`${count} ${count === 1 ? 'row' : 'rows'} ${result.columns?.length ? 'returned' : 'affected'}`);
  }
  if (result.truncated) details.push('result limited');
  if (Number.isSafeInteger(result.warningCount) && result.warningCount > 0) {
    details.push(`${result.warningCount} ${result.warningCount === 1 ? 'warning' : 'warnings'}`);
  }
  if (Number.isFinite(result.durationMs) && result.durationMs >= 0) details.push(`${Math.round(result.durationMs)} ms`);
  return details.join(' · ') || 'Completed';
}

function createDatabaseOutput() {
  const entries = new Map();
  return {
    begin(record) {
      if (entries.size === ENTRY_LIMIT) entries.delete(entries.keys().next().value);
      entries.set(record.id, { id: record.id, timestamp: new Date().toISOString(),
        clientId: record.clientId, clientLabel: record.clientLabel,
        sessionId: record.sessionId, clientUri: record.clientUri,
        sourceLabel: String(record.sourceLabel || record.source || 'Data source').split(' · ')[0].slice(0, 100),
        source: String(record.source ?? '').slice(0, MAX_MESSAGE), sql: record.sql.slice(0, MAX_SQL), status: 'running',
        message: 'Running…' });
    },
    finish(id, result, error) {
      const entry = entries.get(id);
      if (entry?.status !== 'running') return false;
      const sql = typeof result?.browse?.sql === 'string' ? result.browse.sql.slice(0, MAX_SQL) : entry.sql;
      entries.set(id, { ...entry, sql, status: error ? 'error' : 'done',
        message: error ? String(error).slice(0, MAX_MESSAGE) : databaseOutputSummary(result) });
      return true;
    },
    snapshot: () => [...entries.values()],
    clear: () => entries.clear(),
  };
}

module.exports = { createDatabaseOutput };
