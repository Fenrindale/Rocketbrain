'use strict';

const { createHash } = require('node:crypto');
const { parameters, parameterContext } = require('./sql-lexis');
const { MAX_SQL_LENGTH, POSITIONAL_SOURCE } = require('./query-execution-settings');

// A statement is as long as a console can run one; the values are typed into a window and stay short.
const LIMITS = Object.freeze({ sqlLength: MAX_SQL_LENGTH, names: 1000, valueBytes: 128 * 1024, combinedValueBytes: 1024 * 1024 });
const error = (code, message) => Object.assign(Error(message), { code });
const size = value => Buffer.byteLength(value ?? '', 'utf8');

/** The placeholders of a statement, each once, with the expression the first one stands in; a `?` also with its statement. Runs nothing. */
function scanSqlConsoleParameters(text, { dialect = 'mysql' } = {}) {
  if (typeof text !== 'string' || text.length > LIMITS.sqlLength || text.includes('\0')) {
    throw error('ROCKETBRAIN_PARAMETERS_INPUT', 'Use a SQL draft of at most 20 MB without NUL.');
  }
  const found = new Map();
  for (const item of parameters(text, dialect)) {
    const known = found.get(item.key);
    if (known) { known.occurrences++; continue; }
    if (found.size >= LIMITS.names) throw error('ROCKETBRAIN_PARAMETERS_LIMIT', 'The draft has too many distinct parameters.');
    found.set(item.key, { key: item.key, name: item.key, kind: item.kind, context: parameterContext(text, item, dialect), occurrences: 1, start: item.start, end: item.end,
      ...(item.kind === 'positional' && { statement: text.trim() }) });
  }
  return { rows: [...found.values()] };
}

function sourceIdentity({ uri, version, text, target = {} }) {
  if (typeof uri !== 'string' || !uri || !Number.isSafeInteger(version) || version < 0 || typeof text !== 'string' || text.length > LIMITS.sqlLength) {
    throw error('ROCKETBRAIN_PARAMETERS_SOURCE', 'An open SQL document is required.');
  }
  const fields = ['sessionId', 'connectionEpoch', 'connectionId', 'profileId', 'key', 'database'];
  return JSON.stringify([uri, version, createHash('sha256').update(text).digest('hex'), fields.map(field => target?.[field] ?? null)]);
}

/** What the Parameters window edits. `known` holds the values its console used last; only confirm returns values. */
function createSqlConsoleParameterReview(source, { dialect, known } = {}) {
  const identity = sourceIdentity(source), { rows } = scanSqlConsoleParameters(source.text, { dialect });
  if (!rows.length) return null;
  const values = new Map(rows.map(row => [row.key, known?.get(row.key) ?? null]));
  let closed = false;
  const active = () => { if (closed) throw error('ROCKETBRAIN_PARAMETERS_CLOSED', 'The Parameters dialog is closed.'); };
  const assertCurrent = current => {
    active();
    if (identity !== sourceIdentity(current)) throw error('ROCKETBRAIN_PARAMETERS_STALE', 'The SQL document or connection changed. Open Parameters again.');
  };
  return {
    assertCurrent,
    snapshot() { active(); return { rows: rows.map(row => ({ ...row, value: values.get(row.key), displayValue: values.get(row.key) ?? '<null>' })) }; },
    setValue(key, value) {
      active();
      if (!values.has(key)) throw error('ROCKETBRAIN_PARAMETERS_INPUT', 'Choose a visible parameter.');
      if (value !== null && (typeof value !== 'string' || size(value) > LIMITS.valueBytes)) {
        throw error('ROCKETBRAIN_PARAMETERS_LIMIT', 'A parameter value must be text of at most 128 KiB or null.');
      }
      const total = [...values].reduce((sum, [name, existing]) => sum + size(name === key ? value : existing), 0);
      if (total > LIMITS.combinedValueBytes) throw error('ROCKETBRAIN_PARAMETERS_LIMIT', 'Combined parameter values exceed 1 MiB.');
      values.set(key, value);
    },
    /** The text of each parameter. It goes into the statement as it is, so a string needs its quotes. With a `?` among them, the statement too. */
    confirm(current) {
      assertCurrent(current); closed = true;
      return new Map(rows.some(row => row.statement !== undefined) ? [...values, [POSITIONAL_SOURCE, source.text.trim()]] : values);
    },
    cancel() { closed = true; values.clear(); }
  };
}

module.exports = { scanSqlConsoleParameters, createSqlConsoleParameterReview, LIMITS };
