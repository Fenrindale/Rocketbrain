'use strict';

// Carries the rows of a table or a text file into a table, also one of another engine: the types of a new table, its statement,
// and the inserts. What the Import window of DataGrip 2026.3 proposes was observed in both directions between MariaDB and SQLite
// (_local/qa-0315/observed.md).

const { kindOf, literal, newLiteral, quoteName } = require('./grid-statements');
const { constraint, createTable } = require('./table-ddl');
const { STANDARD, formatReader, isUsual } = require('./csv-formats');

const familyOf = dialect => dialect === 'mysql' || dialect === 'mariadb' ? 'mysql' : dialect;
const baseOf = type => /^[\p{L}_][\p{L}\p{N}_]*(?: (?:precision|varying)\b)?/u.exec(String(type ?? '').trim().toLowerCase())?.[0] ?? '';
const sizeOf = type => /\(\s*(\d+(?:\s*,\s*\d+)?)\s*\)/u.exec(String(type ?? ''))?.[1].replace(/\s*,\s*/u, ', ');

// A type that ends with `*` keeps its length. What is not in a table goes by the kind of its values.
const same = names => Object.fromEntries(names.split(' ').map(name => [name, name]));
const bytes = Object.fromEntries('binary varbinary tinyblob blob mediumblob longblob'.split(' ').map(name => [name, 'blob']));
const TYPES = {
  sqlite: { ...same('tinyint smallint bigint real float double date datetime text boolean'), mediumint: 'integer', int: 'integer', integer: 'integer', decimal: 'decimal*', numeric: 'decimal*', 'double precision': 'double', timestamp: 'datetime',
    time: 'text', year: 'smallint', char: 'character*', character: 'character*', varchar: 'varchar*', 'character varying': 'varchar*', tinytext: 'varchar', mediumtext: 'text', longtext: 'longvarchar', json: 'longvarchar', enum: 'text', set: 'text', ...bytes, bool: 'boolean' },
  mysql: { ...same('tinyint smallint mediumint bigint real date datetime text'), int: 'integer', integer: 'integer', double: 'double precision', 'double precision': 'double precision', float: 'real', numeric: 'bigint', decimal: 'decimal*', blob: 'longblob',
    boolean: 'bool', bool: 'bool', char: 'char*', character: 'char*', varchar: 'tinytext', timestamp: 'text' }
};
const KINDS = {
  sqlite: { integer: 'bigint', decimal: 'decimal*', float: 'double', boolean: 'boolean', binary: 'blob', json: 'text', datetime: 'datetime', text: 'text' },
  mysql: { integer: 'bigint', decimal: 'decimal*', float: 'double precision', boolean: 'bool', binary: 'longblob', json: 'text', datetime: 'text', text: 'text' }
};

// A file is sampled as INTEGER / DOUBLE PRECISION / TEXT. Use a large text
// type on engines that do not have TEXT. Preserve JDBC sizes on local copies.
const TEXT_TYPE = { postgresql: 'text', h2: 'character varying', hsqldb: 'varchar(1000000)', derby: 'clob', firebird: 'blob sub_type text', duckdb: 'varchar' };
// The longest text and the most digits a column takes. Firebird counts four bytes for a character.
const LONGEST = { derby: 32672, firebird: 8191 }, DIGITS = { derby: 31, firebird: 38, duckdb: 38, hsqldb: 1000, h2: 1000, postgresql: 1000 };
// More than the 64 bits of a bigint.
const HUGE = { firebird: 'int128', duckdb: 'hugeint', derby: 'numeric(31)' };
/** A type in small letters, but for the words between quotation marks in it. */
const lowered = type => type.replace(/('(?:[^']|'')*'|"(?:[^"]|"")*")|[^'"]+/gu, (all, quoted) => quoted ?? all.toLowerCase());
function jdbcTypeOf(type, jdbcType, from, to) {
  const name = String(type ?? '').trim().toLowerCase(), base = baseOf(name), size = sizeOf(name);
  const text = TEXT_TYPE[to];
  if (from === undefined) return name === 'text' ? text : name;
  const numeric = size && !(Number(size.split(',')[0]) > DIGITS[to]);
  if (from === to) {
    if (to === 'postgresql') {
      const plain = { int2: 'smallint', int4: 'integer', int8: 'bigint', serial: 'integer', bigserial: 'bigint', smallserial: 'smallint', bool: 'boolean', float4: 'real', float8: 'double precision' };
      if (Object.hasOwn(plain, name)) return plain[name];
      if (base === 'bpchar') return size ? `char(${size})` : 'char';
    }
    return lowered(String(type ?? '').trim()) || text;
  }
  if (base === 'date') return 'date';
  // Derby has no type with a zone.
  if (isZonedType(name)) return to === 'derby' ? 'varchar(64)' : `${base.startsWith('timestamp') ? 'timestamp' : 'time'} with time zone`;
  if (base === 'time') return 'time';
  if (['timestamp', 'datetime'].includes(base) || /^timestamp_/u.test(base)) return 'timestamp';
  if (['varchar', 'character varying', 'character', 'char'].includes(base) && size && /^\d+$/u.test(size) && Number(size) <= (LONGEST[to] ?? 1000000)) return `varchar(${size})`;
  const kind = kindOf(type, jdbcType);
  if (kind === 'binary') return to === 'postgresql' ? 'bytea' : to === 'firebird' ? 'blob sub_type binary' : 'blob';
  if (kind === 'boolean') return 'boolean';
  if (kind === 'integer') return /^(?:u?hugeint|ubigint|int128|bigint(?:\(\d+\))? unsigned)/u.test(name) ? HUGE[to] ?? 'numeric(39)' : 'bigint';
  if (kind === 'float') return 'double precision';
  if (kind === 'decimal') {
    if (numeric) return `numeric(${size})`;
    if (to === 'postgresql') return 'numeric';
  }
  return text;
}

const isZonedType = name => /^(?:time(?:stamp)?tz\b|time.* with time zone$)/u.test(name);
/** A type of a JDBC engine for MySQL and MariaDB. Theirs for SQLite, where a word says little about the values, are in TYPES. */
function mysqlTypeOf(type, jdbcType) {
  const name = String(type ?? '').trim().toLowerCase(), base = baseOf(name), size = sizeOf(name), [digits, scale = 0] = (size ?? '').split(',').map(Number);
  if (isZonedType(name)) return 'varchar(64)';
  if (base === 'date') return 'date';
  if (base === 'time') return 'time(6)';
  if (['timestamp', 'datetime'].includes(base) || /^timestamp_/u.test(base)) return 'datetime(6)';
  if (['varchar', 'character varying', 'character', 'char', 'bpchar'].includes(base) && digits > 0 && digits <= 4000) return `varchar(${digits})`;
  const kind = kindOf(type, jdbcType);
  if (kind === 'binary') return 'longblob';
  if (kind === 'boolean') return 'bool';
  if (kind === 'integer') return /^(?:u?hugeint|ubigint|int128)/u.test(name) ? 'decimal(39)' : 'bigint';
  if (kind === 'float') return 'double precision';
  // Without a length MySQL would cut the fraction off. These are the most digits it has.
  if (kind === 'decimal') return digits > 0 && digits <= 65 && scale >= 0 && scale <= 30 ? `decimal(${size})` : 'decimal(65, 30)';
  return 'longtext';
}

/** The type of a column of a new table. `from` and `to` are dialects, `from` is undefined for a file. Within one engine a column keeps its type as it is. */
function newType({ type, jdbcType }, from, to) {
  const target = familyOf(to), base = baseOf(type), size = sizeOf(type), sized = name => name.endsWith('*') ? name.slice(0, -1) + (size ? `(${size})` : '') : name;
  if (Object.hasOwn(TEXT_TYPE, target)) return jdbcTypeOf(type, jdbcType, from, target);
  if (from === undefined) return String(type).toLowerCase();
  if (target === 'mysql' && Object.hasOwn(TEXT_TYPE, from)) return mysqlTypeOf(type, jdbcType);
  // The word for a long text of Firebird begins like that for bytes.
  if (target === 'sqlite' && Object.hasOwn(TEXT_TYPE, from) && base === 'blob' && kindOf(type, jdbcType) === 'text') return 'text';
  if (familyOf(from) === target) return type ? target === 'sqlite' ? String(type).toLowerCase() : String(type) : target === 'sqlite' ? '' : 'text';
  if (base === 'bit') return target === 'sqlite' && (size ?? '1') === '1' ? 'boolean' : KINDS[target].binary;
  // 255 bytes hold 63 characters of any kind.
  if (target === 'mysql' && base === 'varchar' && !(Number(size) <= 63)) return 'text';
  // Without a length MySQL would cut the fraction off.
  if (target === 'mysql' && base === 'decimal' && !size) return 'double precision';
  return sized(TYPES[target][base] ?? (base ? KINDS[target][kindOf(type, jdbcType)] : 'text'));
}

/**
 * `table`: the written name, `columns`: [{ name, type, notNull, initial, comment }], `keys`: [{ name, primary, columns }],
 * `foreignKeys`: [{ name, columns, table (written), targets, onDelete, onUpdate }]. Only MySQL has a place for a `comment` here.
 */
function createStatement({ table, columns, keys = [], foreignKeys = [], comment, dialect, naming }) {
  const label = name => quoteName(name, dialect, naming), mysql = familyOf(dialect) === 'mysql', list = names => `(${names.map(label).join(', ')})`;
  const about = text => mysql && text ? `comment ${literal(text, { kind: 'text' }, dialect)}` : undefined;
  const rows = columns.map(({ name, type, notNull, initial, comment: note }) => ({ label: label(name), type, initial, mark: notNull ? 'not null' : mysql ? 'null' : '', tail: about(note), below: [] })), ends = [];
  const add = (name, names, line) => {
    const row = names.length === 1 && rows[columns.findIndex(column => column.name === names[0])];
    if (row && line.inline) row.below.push(...constraint(name, [line.inline, ...line.more ?? []], 8)); else ends.push(constraint(name, [line.whole, ...line.more ?? []], 4));
  };
  for (const key of keys) add(key.primary && mysql ? undefined : key.name ? label(key.name) : undefined, key.columns, { inline: key.primary ? 'primary key' : mysql ? undefined : 'unique', whole: `${key.primary ? 'primary key' : 'unique'} ${list(key.columns)}` });
  for (const { name, columns: names, table: other, targets, onDelete, onUpdate } of foreignKeys) {
    const acts = [['update', onUpdate], ['delete', onDelete]].filter(([, act]) => act && act !== 'no action').map(([what, act]) => `on ${what} ${act}`).join(' '), to = `references ${other}${targets.length ? ` ${list(targets)}` : ''}`;
    // MySQL overlooks a reference that stands behind a column.
    add(name && label(name), names, { inline: mysql ? undefined : to, whole: `foreign key ${list(names)} ${to}`, more: acts && [`    ${acts}`] });
  }
  return createTable(table, { rows, list: ends, ...(about(comment) && { options: [about(comment)] }) }).trimEnd();
}

// Text files.
const FORMATS = { csv: ',', tsv: '\t', pipe: '|', semicolon: ';' };
const PADDED = /^[ \t]|[ \t]$/u, INTEGER = /^[+-]?(?:0|[1-9]\d{0,17})$/u, NUMBER = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/u, LEADING = /^[+-]?0\d/u;

/** Reads delimited text in parts. `push(text)` and at last `end()` give the rows; an empty cell without quotes is null. */
function delimitedReader({ format = 'csv', trim = true } = {}) {
  const delimiter = FORMATS[format];
  if (!delimiter) throw Error('Choose a supported format.');
  let row = [], cell = '', quoted = false, inside = false, closing = false, begun = false, rows = [], skip = false, padded = false;
  const put = () => {
    const text = quoted ? cell : trim ? cell.trim() : cell;
    if (!quoted && PADDED.test(cell)) padded = true;
    row.push(quoted || text !== '' ? text : null); cell = ''; quoted = inside = closing = false;
  };
  const close = () => { put(); rows.push(row); row = []; begun = false; };
  return {
    get padded() { return padded; },
    push(text) {
      for (const sign of text) {
        if (skip) { skip = false; if (sign === '\n') continue; }
        if (inside) { if (sign !== '"') cell += sign; else { inside = false; closing = true; } begun = true; continue; }
        if (closing && sign === '"') { cell += '"'; inside = true; closing = false; continue; }
        if (sign === '\n' || sign === '\r') { skip = sign === '\r'; if (begun || row.length) close(); continue; }
        begun = true;
        if (sign === delimiter) { put(); continue; }
        if (sign === '"' && !quoted && (trim ? cell.trim() === '' : cell === '')) { cell = ''; quoted = inside = true; continue; }
        closing = false;
        // What stands behind the second quote belongs to nothing.
        if (!quoted) cell += sign;
      }
      const made = rows; rows = []; return made;
    },
    end() { if (begun || row.length) close(); const made = rows; rows = []; return made; }
  };
}

/** The reader of a format of Settings | Database | CSV Formats. `header`: whether the first row is one; `trim` goes before what the format says. */
function readerOf({ format: id = 'csv', trim, header, formats = STANDARD }) {
  const format = formats.find(one => one.id === id);
  if (!format || isUsual(format)) return delimitedReader({ format: id, trim: trim ?? true });
  const { header: head, ...body } = format, isTrimmed = trim ?? format.trim;
  return formatReader({ ...body, trim: isTrimmed, ...(head && header !== false && { header: { ...head, trim: isTrimmed } }) });
}

const TYPE_OF = values => !values.length ? 'TEXT' : values.every(value => INTEGER.test(value)) ? 'INTEGER' : values.every(value => NUMBER.test(value) && !LEADING.test(value)) ? 'DOUBLE PRECISION' : 'TEXT';

/** What the beginning of a text file says about it: { format, header, trim }. */
function detectFormat(text) {
  const read = (format, trim) => { const reader = delimitedReader({ format, trim }), rows = reader.push(text).slice(0, 200); return { format, rows: rows.length ? rows : reader.end(), reader }; };
  const found = Object.keys(FORMATS).map(format => {
    const { rows } = read(format, true), width = rows[0]?.length ?? 0;
    return { format, width: width > 1 && rows.filter(row => row.length === width).length >= rows.length * 0.9 ? width : 0 };
  }).reduce((best, next) => next.width > best.width ? next : best);
  const { rows, reader } = read(found.format, false), [first = [], ...rest] = read(found.format, true).rows;
  const named = first.length > 0 && rows.length > 1 && first.every(cell => cell !== null && !NUMBER.test(cell)) && new Set(first).size === first.length;
  const typed = named && first.some((_cell, at) => TYPE_OF(rest.map(row => row[at]).filter(value => value != null)) !== 'TEXT');
  return { format: found.format, header: named && (typed || first.every(cell => /^[\p{L}_][\p{L}\p{N}_ -]*$/u.test(cell))), trim: !reader.padded };
}

/** The columns of the first rows of a file. `rowHeader`: its first column only names the rows. */
function fileColumns(rows, { header, rowHeader } = {}) {
  const [first = [], ...rest] = rows, body = header ? rest : rows, width = Math.max(0, ...rows.map(row => row.length)), taken = new Set();
  return Array.from({ length: width }, (_none, at) => {
    const wanted = (header && first[at]?.trim()) || `c${at + 1}`; let name = wanted;
    for (let next = 2; taken.has(name.toLowerCase()); next++) name = `${wanted}_${next}`;
    taken.add(name.toLowerCase());
    return { name, type: TYPE_OF(body.map(row => row[at]).filter(value => value != null)) };
  }).slice(rowHeader ? 1 : 0);
}

// What the types of the MySQL protocol are called in a definition. The length of a text counts bytes of the character set that the rows come in.
const PLAIN = new Map([[1, 'tinyint'], [2, 'smallint'], [9, 'mediumint'], [3, 'integer'], [8, 'bigint'], [4, 'float'], [5, 'double']]), CLOCKS = new Map([[7, 'timestamp'], [17, 'timestamp'], [11, 'time'], [19, 'time'], [12, 'datetime'], [18, 'datetime']]);
const BYTES = new Map([[63, 1], [33, 3], [83, 3], [45, 4], [46, 4], [255, 4]]), bytesOf = set => BYTES.get(set) ?? (set >= 192 && set <= 215 ? 3 : set >= 224 && set <= 309 ? 4 : 1);
/** The type of a column of a result of MySQL or MariaDB, for a new table. Not one of these holds less than the column does. */
function mysqlFieldType({ type, length, flags = 0, characterSet, decimals }) {
  const unsigned = flags & 32 ? ' unsigned' : '', long = Number.isSafeInteger(length) && length > 0 ? length : undefined;
  if (PLAIN.has(type)) return PLAIN.get(type) + unsigned;
  if (type === 13) return 'year';
  if (type === 0 || type === 246) {
    // The sign and the point are counted too.
    const digits = Number.isSafeInteger(decimals) && long && long - (decimals > 0 ? 1 : 0) - (unsigned ? 0 : 1);
    return digits >= 1 && digits <= 65 && decimals <= Math.min(30, digits) ? `decimal(${digits},${decimals})${unsigned}` : 'decimal(65,30)';
  }
  if (type === 10 || type === 14) return 'date';
  if (CLOCKS.has(type)) return CLOCKS.get(type) + (decimals >= 1 && decimals <= 6 ? `(${decimals})` : '');
  if (type === 16) return `bit(${long && long <= 64 ? long : 64})`;
  if (type === 245) return 'json';
  if (type === 255) return 'geometry';
  if (![15, 247, 248, 249, 250, 251, 252, 253, 254].includes(type)) return type === 242 ? 'longblob' : 'text';
  const binary = characterSet === 63, room = long && Math.ceil(long / bytesOf(characterSet));
  if (type >= 249 && type <= 252 || !room || room > (binary ? 65535 : 16383)) {
    const kind = binary ? 'blob' : 'text';
    return !room || room > 16777215 ? `long${kind}` : room > 65535 ? `medium${kind}` : kind;
  }
  // A list of words arrives as a text of the length of the longest one.
  const fixed = type === 254 && !(flags & (256 | 2048)) && room <= 255;
  return `${fixed ? '' : 'var'}${binary ? 'binary' : 'char'}(${room})`;
}
/** The type of a column that names none, as a computed one of SQLite, told by its values. */
function seenType(values) {
  const there = values.filter(value => value != null);
  if (there.some(value => typeof value.hex === 'string')) return 'blob';
  return { INTEGER: 'bigint', 'DOUBLE PRECISION': 'double precision', TEXT: 'text' }[TYPE_OF(there.map(value => typeof value === 'object' ? JSON.stringify(value) : String(value)))];
}

// The rows.
const numbers = new Set(['integer', 'decimal', 'float']);
// PostgreSQL writes +09 and, for years long ago, +08:27:52, and Firebird the name of the zone. There are years of more than four digits, and those before Christ.
const ZONE = String.raw`(?: ?(?:Z|[+-]\d\d(?::?\d\d){0,2}|[A-Z][A-Za-z_]+(?:/[\w+-]+)*))?`;
const DAY = new RegExp(String.raw`^(?:\d{4,6}[-/.]?\d\d?[-/.]?\d\d?(?:[ T]\d\d?:\d\d(?::\d\d(?:\.\d+)?)?${ZONE})?(?: BC)?|-?infinity)$`, 'u'), HOUR = new RegExp(String.raw`^-?\d{1,3}:\d\d(?::\d\d(?:\.\d+)?)?${ZONE}$`, 'u');
/** Whether a column can hold a value. SQLite holds anything anywhere. */
function fits(value, { kind }, dialect) {
  if (value === null || dialect === 'sqlite' || typeof value.hex === 'string') return true;
  const text = String(value).trim();
  if (kind === 'integer') return /^(?:true|false)$/iu.test(text) || NUMBER.test(text) && (/^[+-]?\d+$/u.test(text) || Number.isInteger(Number(text)));
  if (numbers.has(kind)) return NUMBER.test(text);
  if (kind === 'boolean') return /^(?:true|false|[+-]?\d+)$/iu.test(text);
  return kind !== 'datetime' || DAY.test(text) || HOUR.test(text) || /^\d{4}$/u.test(text);
}
/** A value of one column as the other takes it: bits become a number, and true and false become 1 and 0 in a column of numbers. */
function carried(value, from, to, dialect) {
  if (value == null) return null;
  if (typeof value.hex === 'string') return /^bit\b/iu.test(from?.type ?? '') && to.kind !== 'binary' && to.kind !== 'text' ? BigInt('0x' + (value.hex || '0')).toString() : value;
  const text = typeof value === 'object' ? JSON.stringify(value) : String(value);
  if (numbers.has(to.kind) && /^(?:true|false)$/iu.test(text)) return /^t/iu.test(text) ? '1' : '0';
  return numbers.has(to.kind) ? text.trim() : to.kind === 'datetime' && Object.hasOwn(TEXT_TYPE, dialect) ? clock(text, dialect) : text;
}
/** A time as every engine reads it: +09 and +9:00 are +09:00. Firebird keeps four digits of a second and takes no more. */
const clock = (text, dialect) => (dialect === 'firebird' ? text.replace(/(:\d\d\.\d{4})\d+/u, '$1') : text).replace(/(:\d\d(?:\.\d+)?)([+-])(\d\d?)(?::?(\d\d))?$/u, (_all, before, sign, hours, minutes = '00') => `${before}${sign}${hours.padStart(2, '0')}:${minutes}`);

// Firebird has no list of rows in an INSERT. A block of statements stands in for it, which holds 255 of them.
const PART = 500, BLOCK = 200, TEXT = 512 * 1024;
const oneLine = error => String(error?.message ?? error).replace(/\s+/gu, ' ').trim();

/**
 * Writes rows into a table, in one transaction of the session. `read(each, signal)` calls each(rows) for every part and waits for it.
 * `target`: { service, session, dialect, table (written), isOverriding (for columns that always count by themselves), isOneByOne }, `columns`: [{ name, type, at (place in a source row), from (its column there) }].
 * With `errors` ({ write(text) }) a row that is refused goes there and the others stay; without it the first one stops everything.
 * `asNull` writes null in place of a value its column cannot hold. Answers { rows, failed }.
 */
async function transferRows({ read, target, columns, errors, asNull = false, signal, progress }) {
  const { service, session, dialect, table, naming, expectedConnectionId, guard } = target, about = columns.map(column => ({ ...column, kind: kindOf(column.type), write: numbers.has(kindOf(column.from?.type, column.from?.jdbcType)) ? newLiteral : literal }));
  const head = `insert into ${table} (${about.map(column => quoteName(column.name, dialect, naming)).join(', ')})${target.isOverriding ? '\noverriding system value' : ''}\nvalues `;
  const insert = rows => dialect === 'firebird' && rows.length > 1 ? `execute block as\nbegin\n${rows.map(row => `${head}${row.text};`).join('\n')}\nend` : head + rows.map(row => row.text).join(',\n       ');
  const check = () => {
    if (signal?.aborted) throw Object.assign(Error('The rows were not copied.'), { code: 'ROCKETBRAIN_CANCELLED' });
    guard?.();
  };
  const send = sql => service.query(sql, { ...service.consoleQueryLimits, sessionId: session, expectedConnectionId,
    ...(target.expectedSqlMode && { expectedSqlMode: target.expectedSqlMode }), maxRows: 1, allowUnboundedDml: true, direct: true });
  // A failed INSERT leaves PostgreSQL unable to run any other statements.
  // Undo the entire batch before splitting it, even on a driver that applied a prefix.
  const recover = errors && dialect !== 'duckdb' && Object.hasOwn(TEXT_TYPE, dialect);
  const mysql = familyOf(dialect) === 'mysql';
  const mark = 'savepoint rb_import' + (dialect === 'derby' ? ' on rollback retain cursors' : '');
  const most = target.isOneByOne ? 1 : dialect === 'firebird' ? BLOCK : PART;
  let done = 0, failed = 0;
  const refuse = async (row, error) => {
    if (!errors) throw error;
    failed++;
    await errors.write(`-- ${oneLine(error)}\n${insert([row])};\n`);
  };
  // After a lost connection or a transaction the server has ended, the rows before this one are gone as well.
  const ended = () => {
    const state = service.getSessionState(session);
    return signal?.aborted || state.needsReconnect === true || state.connected === false || state.outcomeUnknown === true ||
      (mysql || done > 0) && state.inTransaction === false;
  };
  const put = async rows => {
    if (!rows.length) return;
    check();
    if (recover) await send(mark);
    let refused;
    try { check(); await send(insert(rows)); }
    catch (error) {
      // DuckDB has no savepoint, and the first refused statement ends its transaction.
      if (errors && dialect === 'duckdb' && !error.fatal && !signal?.aborted) throw Object.assign(Error(`${error.message.replace(/\.?\s*$/u, '.')} DuckDB takes back everything when it refuses one row.`), { cause: error, state: error.state, code: error.code });
      // Never retry a failed permission, session or lock check as a series of individual inserts.
      if (!errors || error.fatal || ended() || (mysql || recover) && !/^(?:22|23)/u.test(error.sqlState ?? '')) throw error;
      if (recover) await send('rollback to savepoint rb_import');
      refused = error;
    }
    if (recover) await send('release savepoint rb_import');
    if (!refused) { done += rows.length; return; }
    if (rows.length === 1) { await refuse(rows[0], refused); return; }
    const half = rows.length >> 1;
    await put(rows.slice(0, half)); await put(rows.slice(half));
  };
  const written = row => {
    let refused;
    const values = about.map(column => {
      const value = carried(row[column.at], column.from, column, dialect);
      try {
        if (fits(value, column, dialect)) return column.write(value, column, dialect);
        if (asNull) return 'null';
        throw Error(`${JSON.stringify(String(value).slice(0, 80))} is no value for ${column.name} (${column.type}).`);
      } catch (error) { refused ??= error; }
      // The file of the refused rows has the value as it came, unless it is too long for a statement.
      try { return literal(value, { name: column.name, kind: 'text' }, dialect); } catch { return 'null'; }
    });
    return { text: `(${values.join(', ')})`, refused };
  };
  check();
  await read(async rows => {
    check();
    let part = [], size = 0;
    for (const row of rows) {
      const made = written(row);
      if (made.refused) { await refuse(made, made.refused); continue; }
      if (part.length && (part.length === most || size + made.text.length > TEXT)) { await put(part); part = []; size = 0; }
      part.push(made); size += made.text.length;
    }
    await put(part);
    check();
    progress?.(done + failed);
  }, signal);
  check();
  return { rows: done, failed };
}

module.exports = { FORMATS, createStatement, delimitedReader, detectFormat, familyOf, fileColumns, fits, mysqlFieldType, newType, readerOf, seenType, transferRows };
