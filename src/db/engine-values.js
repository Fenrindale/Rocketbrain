'use strict';

// The values an engine does not take, or does not compare, as a plain text or number. What is said of H2, HSQLDB, Derby, PostgreSQL, Firebird and
// DuckDB was tried on the engines themselves; what is said of SQL Server, Oracle and MySQL is in their manuals.

const NUMBER = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/u;

function quoteText(text, dialect) {
  const escaped = text.replaceAll("'", "''");
  if (dialect === 'mysql' || dialect === 'mariadb') return "'" + escaped.replaceAll('\\', '\\\\') + "'";
  // A national literal, so that no character outside the code page of the database is lost.
  if (dialect === 'sqlserver' && /[^\x00-\x7f]/u.test(text)) return "N'" + escaped + "'";
  return "'" + escaped + "'";
}
function quoteBytes(hex, dialect) {
  // MySQL reads `0x` without digits as the name of a column.
  if (['mysql', 'mariadb', 'sqlserver'].includes(dialect)) return hex || dialect === 'sqlserver' ? '0x' + hex : "x''";
  if (dialect === 'postgresql' || dialect === 'cockroach') return "'\\x" + hex + "'";
  if (dialect === 'oracle') return "HEXTORAW('" + hex + "')";
  return "X'" + hex + "'";
}

/** INTEGER ARRAY and VARCHAR(20) ARRAY[4], _int4, INTEGER[] and INTEGER[3]: the same word for the elements would make a number of the whole. */
const isArray = type => /\sARRAY(?:\[\d+\])?$|\[\d*\]$|^_/iu.test(type ?? '');

/**
 * An array of H2 or HSQLDB as an expression, from the text the grid shows ([1, null] and ARRAY[1,NULL]) or from what its user typed.
 * Undefined where the text does not tell its elements: H2 shows [a, b] for two texts and for the one text 'a, b'.
 */
function arrayOf(text, type, dialect) {
  const element = type.replace(/(?:\sARRAY(?:\[\d+\])?)+$/iu, ''), isPlain = /^(?:TINYINT|SMALLINT|INT|BIGINT|DEC|NUM|REAL|DOUBLE|FLOAT|BOOLEAN|DATE|TIME|UUID)/iu.test(element);
  if (dialect === 'h2' && !isPlain && !/^\s*ARRAY\s*\[/iu.test(text)) return undefined;
  // HSQLDB fills the shorter ones of several texts with spaces, as long as none of them says that it has no fixed length.
  let at = 0, isFixed = dialect === 'hsqldb' && /^(?:LONG)?VARCHAR|^CHARACTER VARYING|^CLOB/iu.test(element);
  const take = pattern => { pattern.lastIndex = at; const found = pattern.exec(text)?.[1]; if (found !== undefined) at = pattern.lastIndex; return found; };
  const value = () => {
    const quoted = take(/\s*((?:[A-Z][A-Z ]*)?'(?:[^']|'')*'(?:\s+(?:YEAR|MONTH|DAY|HOUR|MINUTE|SECOND)[A-Z ]*)?)/iuy);
    if (quoted?.startsWith("'") && isFixed) { isFixed = false; return `CAST(${quoted} AS VARCHAR(${Math.max(1, quoted.slice(1, -1).replaceAll("''", "'").length)}))`; }
    if (quoted) return quoted;
    const bare = take(/\s*([^\s,[\]'](?:[^,[\]']*[^\s,[\]'])?)/uy);
    if (bare === undefined) return undefined;
    if (/^(?:null|unknown)$/iu.test(bare)) return 'NULL';
    return /^(?:true|false)$/iu.test(bare) || NUMBER.test(bare) ? bare.toUpperCase() : isPlain ? quoteText(bare, dialect) : undefined;
  };
  const OPEN = /\s*((?:ARRAY\s*)?\[)/iuy, CLOSE = /\s*(\])\s*/uy, COMMA = /\s*(,)/uy;
  const array = () => {
    const list = [];
    if (!take(CLOSE)) { do list.push(take(OPEN) ? array() : value()); while (take(COMMA)); if (!take(CLOSE)) return undefined; }
    return list.includes(undefined) ? undefined : `ARRAY[${list.join(', ')}]`;
  };
  const written = take(OPEN) ? array() : undefined;
  return at === text.length ? written : undefined;
}

// Derby takes a constant of at most 32672 characters, and long ones of many bytes make its statement "too complex". Characters outside the
// basic plane count twice, and no piece ends within one.
const PIECE = 10000, BYTES = 8000;
const pieces = text => text.match(new RegExp(`[^]{1,${PIECE}}`, 'gu')) ?? [''];
const derbyClob = text => pieces(text).map(part => `CAST(${quoteText(part)} AS CLOB)`).join(' || ');
const isBytes = text => /^0x(?:[0-9a-f]{2})*$/iu.test(text);
const derbyBytes = hex => (hex.match(new RegExp(`.{1,${BYTES * 2}}`, 'gu')) ?? ['']).map(part => `X'${part}'`);
function derbyValue(text, type) {
  if (isBytes(text)) {
    if (/^BLOB/iu.test(type)) return derbyBytes(text.slice(2)).map(part => `CAST(${part} AS BLOB)`).join(' || ');
    if (/ FOR BIT DATA/iu.test(type)) return derbyBytes(text.slice(2)).join(' || ');
  }
  if (/^XML/iu.test(type)) return `XMLPARSE(DOCUMENT ${derbyClob(text)} PRESERVE WHITESPACE)`;
  if (text.length <= PIECE) return undefined;
  return /^CLOB/iu.test(type) ? derbyClob(text) : pieces(text).map(part => `CAST(${quoteText(part)} AS VARCHAR(${part.length}))`).join(' || ');
}

// A constant of Firebird has 65,535 bytes, which are 16,383 characters of UTF8. Only a BLOB holds more than that.
const FIREBIRD = 16000;
function firebirdValue(text, type) {
  if (!/^BLOB/iu.test(type)) return undefined;
  if (isBytes(text) && !/^BLOB SUB_TYPE (?:TEXT|1)\b/iu.test(type)) return text.length <= FIREBIRD * 2 ? undefined : text.slice(2).match(new RegExp(`.{1,${FIREBIRD * 2}}`, 'gu')).map((part, at) => at ? `X'${part}'` : `CAST(X'${part}' AS BLOB SUB_TYPE BINARY)`).join(' || ');
  return text.length <= FIREBIRD ? undefined : text.match(new RegExp(`[^]{1,${FIREBIRD}}`, 'gu')).map((part, at) => at ? quoteText(part) : `CAST(${quoteText(part)} AS BLOB SUB_TYPE TEXT)`).join(' || ');
}

/** A text of the grid as this engine wants it for a column of this type. Undefined where the plain form does. */
function engineValue(text, { name, type = '' }, dialect) {
  // The driver of H2 and HSQLDB gives the sixteen bytes of a UUID.
  if (/^uuid$/iu.test(type) && /^0x[0-9a-f]{32}$/iu.test(text) && !['sqlite', 'mysql', 'mariadb'].includes(dialect)) return quoteText(text.slice(2).replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/u, '$1-$2-$3-$4-$5'), dialect);
  // H2 makes a JSON string of a plain text.
  if (dialect === 'h2' && /^json$/iu.test(type)) return `JSON ${quoteText(text, dialect)}`;
  if ((dialect === 'h2' || dialect === 'hsqldb') && isArray(type)) {
    const written = arrayOf(text, type, dialect);
    // H2 would take the plain text for an array of one element without a word.
    if (written === undefined) throw Object.assign(Error(`The elements of ${name} cannot be told apart. An array of texts is written as ARRAY['a', 'b'].`), { code: 'ROCKETBRAIN_GRID_VALUE' });
    return written;
  }
  return dialect === 'derby' ? derbyValue(text, type) : dialect === 'firebird' ? firebirdValue(text, type) : undefined;
}

// Single precision under its name in each engine. As a decimal 1.1 is another number than the one such a column holds.
const SINGLE = { postgresql: 'REAL', cockroach: 'REAL', derby: 'REAL', sqlserver: 'REAL', firebird: 'FLOAT', duckdb: 'FLOAT' };
const isSingle = (type, dialect) => dialect === 'firebird' || dialect === 'duckdb' ? /^(?:float|real)$/iu.test(type) : /^(?:real|float4)$/iu.test(type);

function derbyFinder(name, type, text) {
  // Nothing of a BLOB can be compared but its length.
  if (isBytes(text) && /^BLOB/iu.test(type)) return [`LENGTH(${name}) = ${(text.length - 2) / 2}`];
  if (isBytes(text) && / FOR BIT DATA/iu.test(type)) {
    // Several pieces together are a LONG VARCHAR FOR BIT DATA, which has no comparison either.
    const plain = value => `CAST(${value} AS VARCHAR(32672) FOR BIT DATA)`, bytes = derbyBytes(text.slice(2));
    return [`${/^LONG/iu.test(type) ? plain(name) : name} = ${bytes.length > 1 ? plain(bytes.join(' || ')) : bytes[0]}`];
  }
  const whole = /^XML/iu.test(type) ? `XMLSERIALIZE(${name} AS CLOB)` : name;
  if (text.length > PIECE) {
    let from = 1;
    return [`LENGTH(${whole}) = ${text.length}`, ...pieces(text).map(part => { const start = from; from += part.length; return `CAST(SUBSTR(${whole}, ${start}, ${part.length}) AS VARCHAR(${part.length})) = ${quoteText(part)}`; })];
  }
  return /^(?:CLOB|LONG VARCHAR|XML)/iu.test(type) ? [`CAST(${whole} AS VARCHAR(32672)) = ${quoteText(text)}`] : undefined;
}
/** The conditions that find a row by a value whose type `=` does not compare, or not with what the grid shows. Undefined where `=` does. */
function engineFinder(name, text, type, dialect) {
  const isRounded = NUMBER.test(text) && Math.fround(Number(text)) !== Number(text);
  if (isRounded && SINGLE[dialect] && isSingle(type, dialect)) return [`${name} = CAST(${text} AS ${SINGLE[dialect]})`];
  switch (dialect) {
    case 'postgresql': case 'cockroach':
      // Boxes, circles and paths have a `=`, but it compares their areas, sizes and numbers of points.
      return /^_?(?:box|circle|json|jsonpath|path|point|polygon|xml)(?:\[\])?$/iu.test(type) ? [`${name}::text = ${quoteText(text, dialect)}`] : undefined;
    case 'h2':
      // An array with a null in it is equal to none, not even to itself.
      return isArray(type) || /^ROW\b/iu.test(type) ? [`CAST(${name} AS VARCHAR) = ${quoteText(text, dialect)}`] : undefined;
    case 'hsqldb':
      if (isArray(type)) return [`CAST(${name} AS VARCHAR(1048576)) = ${quoteText(text, dialect)}`];
      return / WITH TIME ZONE$/iu.test(type) ? [`${name} = ${/^TIMESTAMP/iu.test(type) ? 'TIMESTAMP' : 'TIME'} ${quoteText(text, dialect)}`] : undefined;
    case 'derby': return derbyFinder(name, type, text);
    // These have no comparison at all; the count of the changed rows guards them.
    case 'oracle': return /^(?:n?clob|blob|bfile|long\b|json|sdo_geometry|(?:sys\.|public\.)?xmltype)/iu.test(type) ? [`${name} IS NOT NULL`] : undefined;
    case 'sqlserver': return /^(?:n?text|image|xml|json|geometry|geography)$/iu.test(type) ? [`${name} IS NOT NULL`] : undefined;
    case 'mysql': case 'mariadb':
      // MySQL compares a JSON document with a text as with a JSON string.
      if (dialect === 'mysql' && /^json$/iu.test(type)) return [`${name} = CAST(${quoteText(text, dialect)} AS JSON)`];
      return isRounded && /^float\b/iu.test(type) ? [`CAST(${name} AS CHAR) = ${quoteText(text, dialect)}`] : undefined;
    default: return undefined;
  }
}

module.exports = { engineFinder, engineValue, isArray, quoteBytes, quoteText };
