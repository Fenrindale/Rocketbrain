'use strict';

const { createHash } = require('node:crypto');
const { parameters } = require('./sql-lexis');

const LIMITS = Object.freeze({ sqlBytes: 128 * 1024, occurrences: 2000, names: 1000,
  valueBytes: 128 * 1024, combinedValueBytes: 1024 * 1024 });
const error = (code, message) => Object.assign(Error(message), { code });
const hash = value => createHash('sha256').update(value).digest('hex');
const wordStart = c => /[A-Za-z_]/.test(c || '');
const wordPart = c => /[A-Za-z0-9_]/.test(c || '');

/** Read placeholders from an editor draft. This never parses values or runs SQL. */
function scanSqlConsoleParameters(text, { sqlMode = [], dialect } = {}) {
  if (typeof text !== 'string' || text.includes('\0') || Buffer.byteLength(text, 'utf8') > LIMITS.sqlBytes) {
    throw error('ROCKETBRAIN_PARAMETERS_INPUT', 'Use a SQL draft of at most 128 KiB without NUL.');
  }
  if (!Array.isArray(sqlMode) || sqlMode.some(mode => typeof mode !== 'string')) {
    throw error('ROCKETBRAIN_PARAMETERS_INPUT', 'Observed SQL mode must be a string list.');
  }
  if (dialect) {
    const found = new Map(), list = parameters(text, dialect);
    for (const { kind, key, start, end } of list) {
      const known = found.get(key);
      if (known) known.occurrences++;
      else found.set(key, { key, name: key, kind, statementKind: 'SQL', statementKinds: ['SQL'], statement: 0, occurrences: 1, start, end });
    }
    if (found.size > LIMITS.names) throw error('ROCKETBRAIN_PARAMETERS_LIMIT', 'The draft has too many distinct parameters.');
    const styles = new Set(list.map(item => item.kind));
    return { style: styles.size > 1 ? 'mixed' : [...styles][0] ?? 'none', rows: [...found.values()] };
  }
  const modes = new Set(sqlMode.map(mode => mode.toUpperCase()));
  const backslash = !modes.has('NO_BACKSLASH_ESCAPES');
  const rows = new Map();
  let style = 'none', statement = 0, firstWord = '', occurrence = 0, positional = 0;
  const found = (kind, name, start, end) => {
    occurrence++;
    if (occurrence > LIMITS.occurrences) throw error('ROCKETBRAIN_PARAMETERS_LIMIT', 'The draft has too many parameters.');
    style = style === 'none' ? kind : style === kind ? style : 'mixed';
    const key = kind === 'named' ? name : String(++positional);
    const existing = rows.get(key);
    if (existing) {
      existing.occurrences++;
      if (!existing.statementKinds.includes(firstWord || 'SQL')) existing.statementKinds.push(firstWord || 'SQL');
      return;
    }
    if (rows.size >= LIMITS.names) throw error('ROCKETBRAIN_PARAMETERS_LIMIT', 'The draft has too many distinct parameters.');
    rows.set(key, { key, name: kind === 'named' ? name : String(positional), kind,
      statementKind: firstWord || 'SQL', statementKinds: [firstWord || 'SQL'], statement,
      occurrences: 1, start, end });
  };
  for (let i = 0; i < text.length;) {
    const c = text[i], next = text[i + 1];
    if (c === '#' || c === '-' && next === '-' && /\s/.test(text[i + 2] || ' ')) {
      const end = text.indexOf('\n', i);
      i = end < 0 ? text.length : end + 1;
      continue;
    }
    if (c === '/' && next === '*') {
      if (text[i + 2] === '!' || text[i + 2]?.toLowerCase() === 'm' && text[i + 3] === '!') {
        throw error('ROCKETBRAIN_PARAMETERS_INPUT', 'Executable SQL comments require a reviewed dialect before showing parameters.');
      }
      const end = text.indexOf('*/', i + 2);
      if (end < 0) throw error('ROCKETBRAIN_PARAMETERS_INPUT', 'Close the SQL comment before showing parameters.');
      i = end + 2;
      continue;
    }
    if (c === "'" || c === '"' || c === '`') {
      const quote = c;
      const stringQuote = quote === "'" || quote === '"' && !modes.has('ANSI_QUOTES');
      let closed = false;
      for (i++; i < text.length;) {
        if (text[i] === '\\' && stringQuote && backslash) { i = Math.min(text.length, i + 2); continue; }
        if (text[i] === quote) {
          if (text[i + 1] === quote) { i += 2; continue; }
          i++; closed = true; break;
        }
        i++;
      }
      if (!closed) throw error('ROCKETBRAIN_PARAMETERS_INPUT', 'Close the SQL quote before showing parameters.');
      continue;
    }
    if (c === ';') { statement++; firstWord = ''; i++; continue; }
    if (wordStart(c)) {
      const start = i++;
      while (wordPart(text[i])) i++;
      if (!firstWord) {
        firstWord = text.slice(start, i).toUpperCase();
        if (firstWord === 'DELIMITER') throw error('ROCKETBRAIN_PARAMETERS_INPUT',
          'Custom SQL delimiters need a reviewed script before showing parameters.');
      }
      continue;
    }
    if (c === ':' && text[i - 1] !== ':' && next !== ':' && wordStart(next)) {
      const start = i++;
      while (wordPart(text[i])) i++;
      found('named', text.slice(start + 1, i), start, i);
      continue;
    }
    if (c === '?') {
      if (next === '?') throw error('ROCKETBRAIN_PARAMETERS_INPUT', 'Identifier placeholders are not supported.');
      found('positional', undefined, i, i + 1);
    }
    i++;
  }
  return { style, rows: [...rows.values()] };
}

function sourceIdentity({ uri, version, text, target = {} }) {
  if (typeof uri !== 'string' || !uri || !Number.isSafeInteger(version) || version < 0 || typeof text !== 'string' ||
      Buffer.byteLength(text, 'utf8') > LIMITS.sqlBytes) {
    throw error('ROCKETBRAIN_PARAMETERS_SOURCE', 'An open SQL document is required.');
  }
  const fields = ['sessionId', 'connectionEpoch', 'connectionId', 'profileId', 'key', 'database'];
  return { uri, version, digest: hash(text), target: fields.map(field => [field, target?.[field] ?? null]) };
}
function sameSource(left, right) {
  return left.uri === right.uri && left.version === right.version && left.digest === right.digest &&
    left.target.every(([key, value], index) => key === right.target[index][0] && value === right.target[index][1]);
}

/** In-memory edit model for a modal Parameters dialog; only confirm returns bindings. */
function createSqlConsoleParameterReview(source, options = {}) {
  const identity = sourceIdentity(source);
  const { style, rows } = scanSqlConsoleParameters(source.text, options);
  if (!rows.length) return null;
  const values = new Map(rows.map(row => [row.key, null]));
  let closed = false;
  const active = () => { if (closed) throw error('ROCKETBRAIN_PARAMETERS_CLOSED', 'The Parameters dialog is closed.'); };
  const check = current => {
    active();
    if (!sameSource(identity, sourceIdentity(current))) {
      throw error('ROCKETBRAIN_PARAMETERS_STALE', 'The SQL document or connection changed. Open Parameters again.');
    }
  };
  const snapshot = () => {
    active();
    return { style, rows: rows.map(row => ({ ...row, statementKinds: [...row.statementKinds],
      value: values.get(row.key) === null ? null : values.get(row.key),
      displayValue: values.get(row.key) === null ? '<null>' : values.get(row.key) })) };
  };
  const setValue = (key, value) => {
    active();
    if (!values.has(key)) throw error('ROCKETBRAIN_PARAMETERS_INPUT', 'Choose a visible parameter.');
    if (value !== null && (typeof value !== 'string' || Buffer.byteLength(value, 'utf8') > LIMITS.valueBytes)) {
      throw error('ROCKETBRAIN_PARAMETERS_LIMIT', 'A parameter value must be text of at most 128 KiB or null.');
    }
    const size = [...values].reduce((total, [name, existing]) => total +
      Buffer.byteLength(name === key ? value ?? '' : existing ?? '', 'utf8'), 0);
    if (size > LIMITS.combinedValueBytes) throw error('ROCKETBRAIN_PARAMETERS_LIMIT', 'Combined parameter values exceed 1 MiB.');
    values.set(key, value);
  };
  const confirm = current => {
    check(current);
    if (style === 'mixed') throw error('ROCKETBRAIN_PARAMETERS_INPUT', 'Choose one placeholder style before confirming parameters.');
    const bytes = [...values.values()].reduce((total, value) => total + (value === null ? 0 : Buffer.byteLength(value, 'utf8')), 0);
    if (bytes > LIMITS.combinedValueBytes) throw error('ROCKETBRAIN_PARAMETERS_LIMIT', 'Combined parameter values exceed 1 MiB.');
    const bindings = style === 'named' ? Object.create(null) : [];
    for (const row of rows) {
      const value = values.get(row.key);
      const typed = value === null ? { kind: 'null' } : { kind: 'text', value };
      if (style === 'named') bindings[row.key] = typed;
      else bindings.push(typed);
    }
    closed = true;
    values.clear();
    return { style, parameters: bindings };
  };
  return { snapshot, setValue, confirm, cancel() { closed = true; values.clear(); }, assertCurrent: check };
}

module.exports = { scanSqlConsoleParameters, createSqlConsoleParameterReview, LIMITS };
