'use strict';

// The names that a server gives a constraint which was made without one. A server makes them again, so a script can leave them out.

const escaped = text => String(text).replace(/[\\^$.*+?()[\]{}|]/gu, '\\$&');
const ALWAYS = { h2: /^CONSTRAINT_(?:INDEX_)?[0-9A-F]+$/u, hsqldb: /^SYS_(?:PK|FK|CT)_\d+$/u, derby: /^SQL\d{10,}(?:-[0-9a-f-]{36})?$/iu, firebird: /^INTEG_\d+$/u, oracle: /^SYS_C\d+$/u, sqlserver: /^(?:PK|FK|UQ|CK|DF)__\w+__[0-9A-F]{8,16}$/u };
// Those of PostgreSQL are made of the table and the columns and cut at 63 characters, which nobody undoes here: a name that was cut stays.
const ENDS = { primary: 'pkey', unique: 'key', foreignKey: 'fkey', check: 'check' }, POSTGRES = new Set(['postgresql', 'postgres', 'cockroach', 'cockroachdb']);

/** kind: primary, unique, foreignKey or check. columns: those of the constraint, of a check any of the table. */
function isGeneratedName(dialect, table, kind, name, columns = []) {
  if (name === undefined || name === null) return false;
  if (ALWAYS[dialect]) return ALWAYS[dialect].test(name);
  if (dialect === 'mysql' || dialect === 'mariadb') return kind === 'foreignKey' ? new RegExp(`^${escaped(table)}_ibfk_\\d+$`, 'u').test(name) : kind === 'check' && new RegExp(`^${escaped(table)}_chk_\\d+$`, 'u').test(name);
  if (!POSTGRES.has(dialect)) return false;
  const middle = kind === 'primary' ? '' : kind === 'check' ? `(?:(?:${columns.map(escaped).join('|')})_)?` : `${columns.map(escaped).join('_')}_`;
  return new RegExp(`^${escaped(table)}_${middle}${ENDS[kind]}\\d*$`, 'u').test(name);
}

module.exports = { isGeneratedName };
