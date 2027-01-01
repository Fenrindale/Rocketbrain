'use strict';

/**
 * What the changes of a result grid become in SQL. DataGrip writes one statement for each row: first the deleted rows,
 * then the changed ones, then the new ones. DML Preview shows them over several lines and Output in one.
 */
const { engineFinder, engineValue, isArray, quoteBytes, quoteText } = require('./engine-values');
const { isReserved } = require('./reserved-words');

const fail = (message, rowId) => Object.assign(Error(message), { code: 'ROCKETBRAIN_GRID_VALUE', ...(rowId !== undefined && { rowId }) });
const MAX_ROWS = 500, MAX_CELL = 1024 * 1024;

// How a name without quotes is stored, and the marks around one with them.
const FOLD = { postgresql: 'lower', cockroach: 'lower', duckdb: 'any', mysql: 'any', mariadb: 'any', sqlite: 'any', sqlserver: 'any',
  oracle: 'upper', h2: 'upper', hsqldb: 'upper', derby: 'upper', firebird: 'upper' };
const PLAIN = { lower: /^[a-z_][a-z0-9_]*$/u, upper: /^[A-Z][A-Z0-9_]*$/u, any: /^[A-Za-z_][A-Za-z0-9_]*$/u, none: /^(?!)/u };
// H2 has a setting for it, and of an engine that is not known here only its driver can tell. Until it did, such a name gets its quotes.
const ASKED = { h2: 'upper', generic: 'none' };
const CLOSING = { '[': ']' };
const KEYWORDS = new Set(('ALL ALTER ANALYZE AND ANY AS ASC BETWEEN BOTH BY CASE CAST CHECK COLLATE COLUMN CONSTRAINT CREATE CROSS CURRENT_DATE CURRENT_TIME CURRENT_TIMESTAMP CURRENT_USER ' +
  'CURSOR DATABASE DATE DEFAULT DELETE DESC DESCRIBE DISTINCT DROP ELSE END ESCAPE EXCEPT EXEC EXECUTE EXISTS EXPLAIN FALSE FETCH FILE FOR FOREIGN FROM FULL FUNCTION GRANT GROUP GROUPS HAVING IN INDEX ' +
  'INNER INSERT INTERSECT INTERVAL INTO IS JOIN KEY KEYS LATERAL LEADING LEFT LEVEL LIKE LIMIT MINUS MODE NATURAL NOT NULL NUMBER OF OFFSET ON OPTION OR ORDER OUTER OVER PARTITION PRIMARY PROCEDURE RANGE ' +
  'RANK READ RECURSIVE REFERENCES RETURNING REVOKE RIGHT ROW ROWNUM ROWS SCHEMA SELECT SESSION SESSION_USER SET SIZE SOME SYNONYM SYSTEM TABLE THEN TIME TIMESTAMP TO TRAILING TRIGGER TRUE TRUNCATE UID ' +
  'UNION UNIQUE UPDATE USER USING VALUE VALUES VARCHAR VIEW WHEN WHERE WINDOW WITH YEAR').split(' '));

/** Whether the rows of this engine can be changed from a grid. */
const writable = dialect => Object.hasOwn(FOLD, dialect);

/** `naming` is what the driver said of the names of its connection: { fold, mark } of namesFrom in src/db/jdbc.js. */
function quoteName(name, dialect, naming) {
  const text = String(name), isAsked = Object.hasOwn(ASKED, dialect ?? '');
  if (PLAIN[isAsked ? naming?.fold ?? ASKED[dialect] : FOLD[dialect] ?? 'any'].test(text) && !KEYWORDS.has(text.toUpperCase()) && !isReserved(text, dialect)) return text;
  const mark = dialect === 'mysql' || dialect === 'mariadb' ? '`' : dialect === 'sqlserver' ? '[' : dialect === 'generic' ? naming?.mark ?? '"' : '"', end = CLOSING[mark] ?? mark;
  // A driver without a mark says that its engine takes no quotes. ClickHouse reads a backslash in a name as it does in a text.
  return mark ? mark + (dialect === 'clickhouse' ? text.replaceAll('\\', '\\\\') : text).replaceAll(end, end + end) + end : text;
}

/** integer, decimal, float, boolean, binary, json, datetime, text: what a value of this column type is. */
function kindOf(type, jdbcType) {
  const name = String(type ?? '').toLowerCase(), base = /^[a-z_ ]+/u.exec(name)?.[0].trim() ?? '';
  // An array, a range and a UUID are shown as texts, whatever they are made of; the drivers of H2 and HSQLDB say that a UUID is bytes. Firebird has blobs of text.
  if (jdbcType === 2003 || isArray(type) || /^(?:uuid$|(?:int[48]|num|date|ts|tstz)(?:multi)?range|blob sub_type (?:text|1)\b)/u.test(name)) return 'text';
  if (/^binary_(?:float|double)/u.test(name)) return 'float';
  if ([-2, -3, -4, 2004].includes(jdbcType) || /blob|binary|bytea|^raw|^long raw|^image|^rowversion/u.test(base) || / for bit data/u.test(name)) return 'binary';
  if ([16].includes(jdbcType) || /^bool/u.test(base)) return 'boolean';
  if ([91, 92, 93, 2013, 2014].includes(jdbcType) || /^(?:date|time|year$|timestamp|smalldatetime)/u.test(base)) return 'datetime';
  if (/^json/u.test(base)) return 'json';
  if ([-6, -5, 4, 5].includes(jdbcType) || /int|serial/u.test(base) && !/^(?:interval|point)/u.test(base)) return 'integer';
  if ([2, 3].includes(jdbcType) || /^(?:dec|num|money|smallmoney|fixed)/u.test(base)) return 'decimal';
  if ([6, 7, 8].includes(jdbcType) || /^(?:real|float|double|binary_)/u.test(base)) return 'float';
  return 'text';
}

const NUMBER = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/u;
/** Whether a text is a number as SQLite gives it. '007', '1.', '1.10' or twenty digits in a column without a type can only be a text: read as a number they come back changed. */
function sqliteNumber(text) {
  const [, whole, fraction, exponent] = /^-?(0|[1-9]\d*)(\.(?:0|\d*[1-9]))?(e[+-]\d+)?$/u.exec(text) ?? [];
  if (whole === undefined || !Number.isFinite(Number(text))) return false;
  if (String(Number(text)) === text) return true;
  if (!fraction && !exponent) return BigInt.asIntN(64, BigInt(text)).toString() === text;
  // Fifteen digits are what a floating-point number keeps of every text.
  return !/^e[+-]\d$/u.test(exponent) && (whole + (fraction === '.0' ? '' : fraction ?? '')).replace('.', '').replace(/^0+/u, '').length <= 15;
}
/** The value of a cell in SQL. `value` is null or the text the grid shows. */
function literal(value, column, dialect) {
  if (value === null) return 'null';
  // Bytes as reading in parts gives them, whatever the type of the column (live/sqlite-worker.js).
  if (typeof value.hex === 'string') return quoteBytes(value.hex, dialect);
  const text = String(value), kind = column.kind ?? 'text';
  if (text.length > MAX_CELL) throw fail(`The value of ${column.name} is longer than 1 MiB.`);
  const own = engineValue(text, column, dialect);
  if (own !== undefined) return own;
  if (kind === 'binary' && /^0x(?:[0-9a-f]{2})*$/iu.test(text)) return quoteBytes(text.slice(2), dialect);
  // SQLite keeps what it is given in a column without a type, whatever kind the first value gave that column (result-extract.js, fieldKind).
  if (dialect === 'sqlite' && !column.type) return sqliteNumber(text) ? text : quoteText(text, dialect);
  if (['integer', 'decimal', 'float'].includes(kind) && NUMBER.test(text)) return text;
  if (kind === 'boolean') {
    if (/^(?:true|false)$/iu.test(text) && !['mysql', 'mariadb', 'sqlserver', 'oracle'].includes(dialect)) return text.toLowerCase();
    if (/^(?:true|false)$/iu.test(text)) return /^t/iu.test(text) ? '1' : '0';
    if (NUMBER.test(text) && dialect !== 'postgresql' && dialect !== 'cockroach') return text;
  }
  if (dialect === 'oracle' && kind === 'datetime' && /^\d{4}-\d\d-\d\d(?: \d\d:\d\d:\d\d(?:\.\d+)?)?$/u.test(text))
    return text.length === 10 ? `DATE '${text}'` : `TIMESTAMP '${text}'`;
  return quoteText(text, dialect);
}
/** A value SQLite did not hold yet: typed into a cell, or a number of a file or another engine. '2.50' is a number there, also in a column without a type. */
function newLiteral(value, column, dialect) {
  if (typeof value !== 'string' || value.length > 40 || dialect !== 'sqlite' || column.type) return literal(value, column, dialect);
  const plain = value.replace(/(\.\d*?)0+$/u, (_all, kept) => kept === '.' ? '.0' : kept);
  return sqliteNumber(plain) ? value : literal(value, column, dialect);
}

/** What finds a row by a value it has, one or more conditions. `name` is the written name of the column. */
function conditions(name, value, column, dialect) {
  if (value === null) return [`${name} IS NULL`];
  return (typeof value.hex === 'string' ? undefined : engineFinder(name, String(value), column.type ?? '', dialect)) ?? [`${name} = ${literal(value, column, dialect)}`];
}

/** What the user put into a cell: null, text, the default of the column, or an expression. `isCopy`: the text is one that the grid shows. */
function given(input, column, dialect, isCopy) {
  if (input === null || input?.kind === 'null') return 'null';
  if (input?.kind === 'default') return 'DEFAULT';
  if (input?.kind === 'expression' && typeof input.text === 'string' && input.text.trim()) return input.text.trim();
  const text = typeof input === 'string' ? input : input?.kind === 'value' && typeof input.text === 'string' ? input.text : undefined;
  if (text === undefined) throw fail(`Enter a value for ${column.name}.`);
  return (isCopy(text) ? literal : newLiteral)(text, column, dialect);
}

/**
 * The columns that find a row again: the key where the result has all of it, else every column.
 */
function locators({ columns, keySize }) {
  const key = columns.filter(column => column.primaryKey);
  return key.length && key.length === (keySize ?? key.length) ? key : columns.filter(column => !column.virtual);
}

/**
 * `target`: { dialect, name (the written table), columns: [{ name, kind, type, primaryKey }], keySize (columns in the key of the table), rowIds, rows,
 *   cut (the places [row, column] of values of which only the beginning was read) }
 * `changes`: { deletes: [rowId], updates: [{ rowId, values: { column: input } }], inserts: [{ values }] }
 * Answers [{ kind, rowId or insert, sql, line }].
 */
function gridStatements(target, { deletes = [], updates = [], inserts = [] }) {
  const { dialect, name, columns, rowIds, rows, cut = [] } = target;
  if (!writable(dialect)) throw fail('The rows of this data source cannot be changed from the grid.');
  if (deletes.length + updates.length + inserts.length > MAX_ROWS) throw fail(`Submit at most ${MAX_ROWS} changed rows at a time.`);
  const named = new Map(columns.map(column => [column.name, column])), finders = locators(target), statements = [];
  const isCut = (rowId, column) => { const row = rowIds.indexOf(rowId), at = columns.indexOf(column); return cut.some(place => place[0] === row && place[1] === at); };
  // The beginning of a value that was copied into another cell is no more the whole value there.
  const parts = new Set(cut.map(([row, at]) => rows[row]?.[at]));
  const written = (input, column, rowId) => {
    if (parts.size && parts.has(input?.text ?? input)) throw fail(`The value for ${column.name} was copied from a cell of which only the beginning was read. Use an SQL statement.`, rowId);
    // Clone Row and a pasted cell bring what SQLite holds already.
    return given(input, column, dialect, text => dialect === 'sqlite' && !column.type && rows.some(row => row.includes(text)));
  };
  const columnOf = (key, rowId) => {
    const column = named.get(key);
    if (!column || column.editable === false) throw fail(`${key} cannot be changed.`, rowId);
    // What the grid shows of it would take the place of the whole value.
    if (isCut(rowId, column)) throw fail(`Only the beginning of ${key} was read, so it cannot be changed here. Use an SQL statement.`, rowId);
    return column;
  };
  const rowOf = rowId => {
    const row = rows[rowIds.indexOf(rowId)];
    if (!row) throw fail('The rows changed. Reload the page and make the change again.', rowId);
    return row;
  };
  const where = rowId => {
    const row = rowOf(rowId);
    const found = finders.flatMap(column => {
      const value = row[columns.indexOf(column)];
      if (isCut(rowId, column)) throw fail(`This row cannot be found by ${column.name}, of which only the beginning was read. Use an SQL statement.`, rowId);
      return conditions(quoteName(column.name, dialect), value, column, dialect);
    });
    if (found.every(condition => condition.endsWith(' IS NOT NULL'))) throw fail('The values of this table cannot be compared, so its rows cannot be changed here. Use an SQL statement.', rowId);
    return found;
  };
  const push = (kind, about, sql, line) => statements.push({ kind, ...about, sql, line });
  for (const rowId of deletes) {
    const found = where(rowId);
    push('delete', { rowId }, `DELETE\nFROM ${name}\nWHERE ${found.join('\n  AND ')}`, `DELETE FROM ${name} WHERE ${found.join(' AND ')}`);
  }
  for (const { rowId, values } of updates) {
    const found = where(rowId), set = Object.entries(values).map(([key, input]) => { const column = columnOf(key, rowId); return [quoteName(key, dialect), written(input, column, rowId)]; });
    if (!set.length) continue;
    const width = Math.max(...set.map(([key]) => key.length));
    push('update', { rowId }, `UPDATE ${name}\nSET ${set.map(([key, value]) => `${key.padEnd(width)} = ${value}`).join(',\n    ')}\nWHERE ${found.join('\n  AND ')}`,
      `UPDATE ${name} SET ${set.map(pair => pair.join(' = ')).join(', ')} WHERE ${found.join(' AND ')}`);
  }
  inserts.forEach(({ values = {} }, insert) => {
    // A generated or default value is the server's to give; every other column that was left alone is null.
    const list = columns.filter(column => column.insertable !== false).map(column => [column, values[column.name]])
      .filter(([column, input]) => input === undefined ? !column.autoIncrement && column.defaultValue == null : input?.kind !== 'default')
      .map(([column, input]) => [quoteName(column.name, dialect), written(input === undefined ? null : input, column)]);
    // Derby and Oracle have no word for a row of defaults, but one for the default of a column.
    const empty = dialect === 'mysql' || dialect === 'mariadb' ? '() VALUES ()' : dialect === 'derby' || dialect === 'oracle' ? `(${quoteName((columns.find(column => column.insertable !== false) ?? columns[0]).name, dialect)}) VALUES (DEFAULT)` : 'DEFAULT VALUES';
    const [head, tail] = list.length ? [`INSERT INTO ${name} (${list.map(([key]) => key).join(', ')})`, `VALUES (${list.map(([, value]) => value).join(', ')})`] : [`INSERT INTO ${name}`, empty];
    push('insert', { insert }, `${head}\n${tail}`, `${head} ${tail}`);
  });
  return statements;
}

/** The text of DML Preview. */
const previewText = statements => statements.map(({ sql }) => sql + ';\n\n').join('');

module.exports = { conditions, gridStatements, kindOf, literal, newLiteral, previewText, quoteName, sqliteNumber, writable };
