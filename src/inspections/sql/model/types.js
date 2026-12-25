'use strict';

// Types of SQL, as far as they are certain. family says what a value is, whatever the dialect calls it:
// text, integer, decimal, float, boolean, bit, date, time, datetime, interval, binary, json, uuid, xml, row, null, other.

const { Expressions } = require('../../../db/syntax/expressions');
const { dialectOf, tokenize } = require('../../../db/syntax/tokens');

// A point stands for a space in the name.
const FAMILIES = new Map(Object.entries({
  text: 'CHAR VARCHAR NCHAR NVARCHAR VARCHAR2 NVARCHAR2 TEXT TINYTEXT MEDIUMTEXT LONGTEXT NTEXT CLOB NCLOB CHARACTER BPCHAR CITEXT NAME STRING LONG SYSNAME ENUM VARCHAR_IGNORECASE CHARACTER.VARYING CHAR.VARYING NATIONAL.CHAR NATIONAL.CHARACTER NATIONAL.VARCHAR ' +
    'NATIONAL.CHARACTER.VARYING NATIONAL.CHAR.VARYING NCHAR.VARYING LONG.VARCHAR CHARACTER.LARGE.OBJECT CHAR.LARGE.OBJECT NATIONAL.CHARACTER.LARGE.OBJECT',
  integer: 'INT INTEGER BIGINT SMALLINT TINYINT MEDIUMINT INT1 INT2 INT3 INT4 INT8 SERIAL BIGSERIAL SMALLSERIAL SERIAL2 SERIAL4 SERIAL8 IDENTITY PLS_INTEGER BINARY_INTEGER SIMPLE_INTEGER NATURAL NATURALN POSITIVE POSITIVEN SIGNED UNSIGNED SIGNED.INTEGER ' +
    'UNSIGNED.INTEGER SIGNED.INT UNSIGNED.INT HUGEINT UBIGINT UINTEGER OID YEAR',
  decimal: 'DECIMAL NUMERIC NUMBER DEC FIXED MONEY SMALLMONEY', float: 'FLOAT REAL DOUBLE DOUBLE.PRECISION FLOAT4 FLOAT8 BINARY_FLOAT BINARY_DOUBLE DECFLOAT', boolean: 'BOOLEAN BOOL', bit: 'BIT BIT.VARYING VARBIT',
  date: 'DATE', time: 'TIME TIMETZ TIME.WITH.TIME.ZONE TIME.WITHOUT.TIME.ZONE', interval: 'INTERVAL', json: 'JSON JSONB', uuid: 'UUID UNIQUEIDENTIFIER', xml: 'XML XMLTYPE',
  datetime: 'TIMESTAMP DATETIME DATETIME2 SMALLDATETIME DATETIMEOFFSET TIMESTAMPTZ TIMESTAMP.WITH.TIME.ZONE TIMESTAMP.WITHOUT.TIME.ZONE TIMESTAMP.WITH.LOCAL.TIME.ZONE TIMESTAMP_LTZ',
  binary: 'BINARY VARBINARY BLOB TINYBLOB MEDIUMBLOB LONGBLOB BYTEA RAW LONG.RAW IMAGE BFILE BINARY.VARYING BINARY.LARGE.OBJECT ROWVERSION', row: 'RECORD'
}).flatMap(([family, names]) => names.split(' ').map(name => [name.replaceAll('.', ' '), family])));
const NUMERIC = new Set(['integer', 'decimal', 'float']);

/** name in capitals, family, length of a text or binary type ('max' too), precision and scale of a number, isUnsigned, isArray, isLiteral: the type of a constant. */
class SqlType {
  constructor(name, family = FAMILIES.get(name) ?? 'other', props) { this.name = name; this.family = family; Object.assign(this, props); }
  get isNumeric() { return NUMERIC.has(this.family) && !this.isArray; }
  get isText() { return this.family === 'text' && !this.isArray; }
  toString() { const given = this.length ?? (this.precision === undefined ? undefined : this.scale === undefined ? this.precision : `${this.precision}, ${this.scale}`); return this.name.toLowerCase() + (given === undefined ? '' : `(${given})`) + (this.isUnsigned ? ' unsigned' : '') + (this.isArray ? '[]' : ''); }
}

/** The type a `type` node writes. %TYPE and %ROWTYPE are the work of the model. */
function typeFromNode(node, dialect) {
  // Scripts that SQL Server writes itself put every name in brackets: [int], [sys].[int].
  if (!node || node.reference) return undefined; const inBrackets = dialect === 'sqlserver' && Boolean(node.parts.at(-1)?.quoted) && (node.parts.length === 1 || /^(?:sys|dbo)$/iu.test(node.parts[0].value)) && FAMILIES.has(node.name.toUpperCase()), name = inBrackets ? node.name.toUpperCase() : node.name, given = node.arguments.map(item => item.kind === 'number' ? Number(item.value) : item.upper === 'MAX' ? 'max' : undefined), props = {};
  let family = !inBrackets && (node.parts.length > 1 || node.parts[0]?.quoted) ? undefined : FAMILIES.get(name);
  // SQLite takes any words: the column gets the kind that they sound like.
  if (!family && name.startsWith('INTERVAL ') && node.parts.length === 1) family = 'interval';
  if (!family && dialect === 'sqlite') family = /INT/u.test(name) ? 'integer' : /CHAR|CLOB|TEXT/u.test(name) ? 'text' : /REAL|FLOA|DOUB/u.test(name) ? 'float' : undefined; if (name === 'TIMESTAMP' && dialect === 'sqlserver') family = 'binary';
  if (family === 'text' || family === 'binary' || family === 'bit') { if (given[0] !== undefined) props.length = given[0]; } else if ((family === 'decimal' || family === 'integer' && dialect !== 'mysql' && dialect !== 'mariadb') && given[0] !== undefined) { [props.precision, props.scale] = given; }
  if (node.array) props.isArray = true; if (node.unsigned || name.startsWith('UNSIGNED')) props.isUnsigned = true; return new SqlType(name, family ?? 'other', props);
}

const read = new Map();
/** The type that a catalog tells as a text: varchar(40), int(10) unsigned. */
function typeFromText(text, dialect) {
  if (typeof text !== 'string' || !text) return undefined; const key = `${dialect}:${text}`; if (read.has(key)) return read.get(key); if (read.size > 2000) read.clear(); let found;
  const own = dialectOf(dialect), { tokens, open } = tokenize(text, own); if (!open && tokens.length) { const reader = new Expressions(text, tokens, { dialect: own, comments: [] }), node = reader.attempt(() => reader.type()); if (node) found = typeFromNode(node, own); } read.set(key, found); return found;
}

// What a function gives, whatever it is given. Only those are here that mean the same in every dialect that has them.
const RESULTS = new Map(Object.entries({
  integer: 'COUNT COUNT_BIG ROW_NUMBER RANK DENSE_RANK NTILE LENGTH LEN CHAR_LENGTH CHARACTER_LENGTH OCTET_LENGTH DATALENGTH BIT_LENGTH INSTR LOCATE CHARINDEX PATINDEX POSITION STRPOS ASCII UNICODE SIGN DATEDIFF DATEDIFF_BIG DATEPART YEAR MONTH DAY HOUR MINUTE SECOND DAYOFMONTH DAYOFWEEK DAYOFYEAR LAST_INSERT_ROWID',
  text: 'LOWER UPPER LCASE UCASE CONCAT CONCAT_WS SUBSTR SUBSTRING LEFT RIGHT TRIM LTRIM RTRIM LPAD RPAD REPEAT REPLICATE REVERSE INITCAP TO_CHAR STRING_AGG GROUP_CONCAT LISTAGG CHR SPACE QUOTENAME STUFF DATENAME MONTHNAME DAYNAME HEX MD5 SOUNDEX TRANSLATE DATE_FORMAT SPLIT_PART SUBSTRING_INDEX',
  datetime: 'NOW GETDATE GETUTCDATE SYSDATETIME SYSUTCDATETIME LOCALTIMESTAMP TO_TIMESTAMP UTC_TIMESTAMP CLOCK_TIMESTAMP', date: 'CURDATE TO_DATE LAST_DAY MAKEDATE', time: 'CURTIME', float: 'PI RAND RANDOM SQRT EXP LN LOG LOG10 LOG2 SIN COS TAN ASIN ACOS ATAN ATAN2 DEGREES RADIANS PERCENT_RANK CUME_DIST',
  uuid: 'NEWID GEN_RANDOM_UUID NEWSEQUENTIALID UUID_GENERATE_V4', boolean: 'BOOL_AND BOOL_OR REGEXP_LIKE STARTS_WITH', json: 'JSON_OBJECT JSON_ARRAY JSON_BUILD_OBJECT JSONB_BUILD_OBJECT JSON_AGG JSONB_AGG ROW_TO_JSON TO_JSON TO_JSONB'
}).flatMap(([family, names]) => names.split(' ').map(name => [name, family])));
// Those that give what they are given; for these the type of the first argument that has one.
const SAME = new Set('MIN MAX ABS GREATEST LEAST COALESCE IFNULL ISNULL NVL NULLIF FIRST_VALUE LAST_VALUE NTH_VALUE LAG LEAD ANY_VALUE MODE'.split(' '));
const NAMES = { integer: 'INTEGER', text: 'VARCHAR', datetime: 'TIMESTAMP', date: 'DATE', time: 'TIME', float: 'DOUBLE', uuid: 'UUID', boolean: 'BOOLEAN', json: 'JSON', decimal: 'DECIMAL', null: 'NULL', interval: 'INTERVAL' };
const simple = family => new SqlType(NAMES[family], family);
const COMPARED = new Set(['=', '==', '<>', '!=', '^=', '~=', '<', '>', '<=', '>=', '!<', '!>', '<=>', 'AND', 'OR', 'XOR', '&&', '@>', '<@', '~', '~*', '!~', '!~*', 'OVERLAPS', 'MEMBER OF']);

/** The one type of several values: what they agree on. null and unknown ones leave it open. */
function common(types) {
  let found; for (const type of types) { if (type === undefined) return undefined; if (type.family === 'null') continue; if (found === undefined) { found = type; continue; } if (found.isArray !== type.isArray) return undefined; if (found.family === type.family) { if (found.length !== type.length || found.precision !== type.precision || found.scale !== type.scale || found.name !== type.name) found = simple(found.family) ?? found; } else if (found.isNumeric && type.isNumeric) found = simple(found.family === 'float' || type.family === 'float' ? 'float' : 'decimal'); else return undefined; } return found;
}

/** The type of an expression, or undefined where it cannot be told. */
function typeOf(model, node) {
  if (!node) return undefined; const { dialect } = model, given = item => model.typeOf(item);
  switch (node.kind) {
    case 'string': return new SqlType('VARCHAR', 'text', { length: node.token.value.length, isLiteral: true }); case 'null': return simple('null'); case 'boolean': return simple('boolean');
    case 'number': { const text = node.token.value; return /^0[xX]/u.test(text) ? undefined : new SqlType(/^\d+$/u.test(text) ? 'INTEGER' : /[eE]/u.test(text) ? 'DOUBLE' : 'DECIMAL', undefined, { isLiteral: true }); }
    case 'literal': return new SqlType(node.type); case 'interval': return simple('interval'); case 'paren': case 'collate': case 'outer': return given(node.value); case 'assign': return given(node.value);
    case 'cast': return node.type ? model.typeFrom(node.type) : simple('text'); case 'not': case 'is': case 'in': case 'between': case 'like': case 'exists': return simple('boolean');
    case 'unary': { if (node.operator === 'PRIOR' || node.operator === 'CONNECT_BY_ROOT') return given(node.value); const type = given(node.value); return (node.operator === '-' || node.operator === '+') && type && (type.isNumeric || type.family === 'interval') ? type : undefined; }
    case 'binary': {
      const { operator } = node; if (COMPARED.has(operator)) return simple('boolean'); if (operator === '||') return dialect === 'mysql' || dialect === 'mariadb' ? simple('boolean') : textOfBoth(given(node.left), given(node.right)); if (!['+', '-', '*', '/', '%', 'DIV', 'MOD'].includes(operator)) return undefined; const left = given(node.left), right = given(node.right); if (!left || !right) return undefined;
      if (left.isNumeric && right.isNumeric) { if (left.family === 'float' || right.family === 'float') return simple('float'); if (operator === '/' && ['mysql', 'mariadb', 'oracle'].includes(dialect)) return simple('decimal'); return simple(left.family === 'integer' && right.family === 'integer' ? 'integer' : 'decimal'); }
      if (operator === '+' && dialect === 'sqlserver' && left.isText && right.isText) return simple('text'); return undefined;
    }
    case 'case': return common([...node.branches.map(branch => given(branch.then)), ...node.otherwise ? [given(node.otherwise)] : []]);
    case 'subquery': { const { columns, isOpen } = model.columnsOf(node.query); return !isOpen && columns.length === 1 ? columns[0].type : undefined; }
    case 'array': { const type = node.items?.length ? common(node.items.map(given)) : undefined; return type && new SqlType(type.name, type.family, { isArray: true }); } case 'index': { const type = given(node.value); return type?.isArray && node.items.length === 1 ? new SqlType(type.name, type.family) : undefined; }
    case 'system': { const { upper } = node.token; return ['CURRENT_DATE'].includes(upper) ? simple('date') : ['CURRENT_TIMESTAMP', 'LOCALTIMESTAMP', 'SYSTIMESTAMP', 'SYSDATE', 'UTC_TIMESTAMP'].includes(upper) ? simple('datetime') : /USER$/u.test(upper) ? simple('text') : undefined; }
    case 'name': case 'variable': case 'parameter': case 'field': { const found = model.resolve(node); return found.is === 'column' ? found.column.type : found.is === 'alias' ? given(found.item.expression) : found.is === 'variable' ? model.typeOfVariable(found.definition) : undefined; }
    case 'call': return typeOfCall(model, node, given); default: return undefined;
  }
}
const textOfBoth = (left, right) => left?.isArray || right?.isArray || !left && !right || [left?.family, right?.family].some(family => family === 'json' || family === 'binary' || family === 'bit') ? undefined : left && right || left?.isText || right?.isText ? simple('text') : undefined;
function typeOfCall(model, node, given) {
  if (node.of || node.opaque) return undefined; const routine = model.routineOf(node); if (routine) return routine.returns; if (node.parts.length !== 1 || node.parts[0].quoted) return undefined; const { upper } = node.parts[0];
  if (SAME.has(upper)) { if (['GREATEST', 'LEAST', 'COALESCE', 'IFNULL', 'ISNULL', 'NVL'].includes(upper)) return upper === 'ISNULL' && node.items.length === 1 ? simple('boolean') : common(node.items.map(given)); const type = given(node.items[0]); return type && new SqlType(type.name, type.family, { length: type.length, precision: type.precision, scale: type.scale, isArray: type.isArray }); }
  if (upper === 'SUM' || upper === 'AVG') { const type = given(node.items[0]); return !type?.isNumeric ? undefined : type.family === 'float' ? type : upper === 'SUM' && type.family === 'integer' ? simple('integer') : upper === 'AVG' && type.family === 'integer' && model.dialect === 'sqlserver' ? simple('integer') : simple('decimal'); }
  const family = RESULTS.get(upper); return family && simple(family);
}

module.exports = { FAMILIES, SqlType, common, typeFromNode, typeFromText, typeOf };
