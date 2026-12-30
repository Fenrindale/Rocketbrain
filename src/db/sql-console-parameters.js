'use strict';

const { createHash } = require('node:crypto');
const { parameters, parameterContext, withParameters } = require('./sql-lexis');
const { mentions } = require('./parameter-patterns');
const { MAX_SQL_LENGTH, POSITIONAL_SOURCE } = require('./query-execution-settings');

// A statement is as long as a console can run one; the values are typed into a window and stay short.
const LIMITS = Object.freeze({ sqlLength: MAX_SQL_LENGTH, names: 1000, valueBytes: 128 * 1024, combinedValueBytes: 1024 * 1024 });
const error = (code, message) => Object.assign(Error(message), { code });
const size = value => Buffer.byteLength(value ?? '', 'utf8');

/** The text of the statements of one run, by which their `?` are known again. */
const textOf = statements => [statements].flat().join('\n');
/** `of`: the placeholder at its place in one statement; the numbers of `?` go on from one statement to the next. */
function numbering() {
  let before = 0, last = 0;
  return { key: item => item.kind === 'positional' ? String(last = before + Number(item.key)) : item.key, next() { before = last; } };
}
/**
 * The placeholders of a statement, or of the statements of one run (a list), each once, with the expression the first one stands in; a `?`
 * also with the text it was asked for. Runs nothing.
 */
function scanSqlConsoleParameters(statements, { dialect = 'mysql', patterns } = {}) {
  const text = textOf(statements);
  if ([statements].flat().some(one => typeof one !== 'string') || text.length > LIMITS.sqlLength || text.includes('\0')) {
    throw error('ROCKETBRAIN_PARAMETERS_INPUT', 'Use a SQL draft of at most 20 MB without NUL.');
  }
  const found = new Map();
  const { key: keyOf, next } = numbering();
  for (const sql of [statements].flat()) {
    if (!mentions(sql, patterns)) continue;
    for (const item of parameters(sql, dialect, patterns)) {
      const key = keyOf(item), known = found.get(key);
      if (known) { known.occurrences++; continue; }
      if (found.size >= LIMITS.names) throw error('ROCKETBRAIN_PARAMETERS_LIMIT', 'The draft has too many distinct parameters.');
      const isNumbered = item.kind === 'positional';
      found.set(key, { key, name: isNumbered ? `#${key}` : key, kind: item.kind, context: parameterContext(sql, item, dialect), occurrences: 1, start: item.start, end: item.end,
        ...(isNumbered && { statement: text.trim() }) });
    }
    next();
  }
  return { rows: [...found.values()] };
}

/** The statements with the texts of `values` in the places of their parameters. */
function fillStatements(statements, values, { dialect = 'mysql', patterns } = {}) {
  const { key, next } = numbering();
  return statements.map(sql => { if (!mentions(sql, patterns)) return sql; const text = withParameters(sql, dialect, item => values.get(key(item)), patterns); next(); return text; });
}

function sourceIdentity({ uri, version, text, target = {} }) {
  if (typeof uri !== 'string' || !uri || !Number.isSafeInteger(version) || version < 0 || typeof text !== 'string' || text.length > LIMITS.sqlLength) {
    throw error('ROCKETBRAIN_PARAMETERS_SOURCE', 'An open SQL document is required.');
  }
  const fields = ['sessionId', 'connectionEpoch', 'connectionId', 'profileId', 'key', 'database'];
  return JSON.stringify([uri, version, createHash('sha256').update(text).digest('hex'), fields.map(field => target?.[field] ?? null)]);
}

/** What the Parameters window edits. `statements`: those of the run, where source.text is more than one. `known` holds the values its console used last; only confirm returns values. */
function createSqlConsoleParameterReview(source, { dialect, known, patterns, statements = source.text } = {}) {
  const identity = sourceIdentity(source), { rows } = scanSqlConsoleParameters(statements, { dialect, patterns });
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

module.exports = { scanSqlConsoleParameters, createSqlConsoleParameterReview, fillStatements, textOf, LIMITS };
