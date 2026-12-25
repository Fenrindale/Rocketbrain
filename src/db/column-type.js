'use strict';

// A driver tells a type as a name, a size and a number of decimals, and every engine means something else by them. What is written here is
// read back by the engine when a table is made from its definition, so a size is left out only where it is the one the engine takes by itself.

// The size drivers give a text that has no limit is not below this.
const UNLIMITED = 1e9;
const FIELDS = ['YEAR', 'MONTH', 'DAY', 'HOUR', 'MINUTE', 'SECOND'];
const sized = (precision, least = 1) => precision >= least && precision < UNLIMITED;

// These keep the digits they are told, and take six for a timestamp and none for a time that is made without.
const DIGITS = new Set(['h2', 'hsqldb']);
// The types of PostgreSQL that take a size, and their arrays. What else has such a word in its name is a domain, which has its size already.
const SIZED = { postgresql: /^_?(?:bpchar|varchar|numeric)$/u };
SIZED.cockroach = SIZED.postgresql;
/** A time or a timestamp with the digits behind its seconds. */
function clockText(name, { jdbcType, precision, scale }, dialect) {
  // PostgreSQL writes these names small and keeps six digits. A timestamp of SQL Server is a number of bytes.
  if (/^_?(?:(?:time|timestamp)(?:tz)?|interval)$/u.test(name)) return jdbcType !== -2 && scale != null && scale >= 0 && scale < 6 && precision < 100 ? `${name}(${scale})` : name;
  const [, word, zone] = /^(TIME(?:STAMP)?)( WITH TIME ZONE)?$/u.exec(name) ?? [];
  if (!word) return undefined;
  // The length of the text tells the digits, for not every driver gives their number: they and their point stand behind the seconds.
  const stamp = word === 'TIMESTAMP', behind = precision - (stamp ? 19 : 8) - (zone ? 6 : 0), digits = behind && behind - 1;
  if (!(digits >= 0 && digits <= 9) || digits === (stamp ? 6 : 0) || scale != null && scale !== digits) return name;
  // What cannot be told from the types without digits stays without: Firebird always keeps four, Derby nine, and MySQL none.
  if (!DIGITS.has(dialect) && (scale == null && digits === 4 || stamp && !zone && (!digits || scale != null && digits === 9))) return name;
  return `${word}(${digits})${zone ?? ''}`;
}

/** An interval with the digits of its first field and those behind its seconds. */
function intervalText(name, { jdbcType, precision, scale }) {
  const [, first, last = first] = /^INTERVAL ([A-Z]+)(?: TO ([A-Z]+))?$/u.exec(name) ?? [], length = FIELDS.indexOf(last) - FIELDS.indexOf(first), seconds = last === 'SECOND';
  if (!FIELDS.includes(first) || length < 0) return undefined;
  // HSQLDB gives the length of the text: a sign, the first field and three for every other. With seconds in it that can be more than one type.
  const text = jdbcType === 12, whole = text ? seconds ? 2 : precision - 1 - 3 * length : precision, digits = seconds && !text ? scale ?? 6 : 6;
  if (!(whole > 0)) return name;
  if (first === 'SECOND') return digits === 6 && whole === 2 ? name : `${name}(${whole}, ${digits})`;
  return `INTERVAL ${first}${whole === 2 ? '' : `(${whole})`}${length ? ` TO ${last}` : ''}${digits === 6 ? '' : `(${digits})`}`;
}

/** The type of a column as its driver names it, with the length, the precision or the digits it was made with. Some of them only the `dialect` tells. */
function typeText(column, dialect) {
  const name = column.typeName || '', { jdbcType, precision, scale } = column;
  // Without its quotes this is another type, char(1).
  if (name === 'char' && SIZED[dialect]) return '"char"';
  // The size of an array is the number of its values; H2 takes 65536 without one.
  if (/ ARRAY$/u.test(name)) return sized(precision) && precision !== 65536 ? `${name}[${precision}]` : name;
  // Derby leaves the place of the length empty.
  if (/ \(\) /u.test(name)) return name.replace(' ()', precision ? `(${precision})` : '');
  if (/[()]/u.test(name)) return name;
  const time = clockText(name, column, dialect) ?? intervalText(name, column);
  if (time !== undefined || !precision) return time ?? name;
  if (/^DECFLOAT$/iu.test(name)) return precision < 100000 ? `${name}(${precision})` : name;
  // One bit is what a BIT without a length has; the varying one has to have a length.
  if (/^_?(?:bit(?: varying)?|varbit)$/iu.test(name)) return sized(precision, /var/iu.test(name) ? 1 : 2) ? `${name}(${precision})` : name;
  // Oracle gives 4000 for its large objects, which take no size.
  if (/^(?:BLOB|N?CLOB|DBCLOB)$/u.test(name)) return [2004, 2005, 2011].includes(jdbcType) && sized(precision) && precision !== 4000 ? `${name}(${precision})` : name;
  // The length of a LONG VARCHAR is always the same and cannot be written.
  if (!(SIZED[dialect] ?? /char|binary|numeric|decimal|number|^raw$/iu).test(name) || !sized(precision) || name.startsWith('LONG VARCHAR')) return name;
  // The driver of Firebird names bytes as letters.
  if (name === 'CHAR' && jdbcType === -2 || name === 'VARCHAR' && jdbcType === -3) return `${name}(${precision}) CHARACTER SET OCTETS`;
  // A scale below zero comes from the driver of PostgreSQL without its sign. Oracle has -127 where a number has no scale.
  const decimals = !/numeric|decimal|number/iu.test(name) || scale < -100 ? 0 : scale > 1000 ? scale - 2048 : scale;
  return decimals ? `${name}(${precision}, ${decimals})` : `${name}(${precision})`;
}

module.exports = { typeText };
