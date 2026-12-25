'use strict';

const { typeFromText } = require('./model/types');
const { countOf, insertions, unwrapped } = require('./types-insert');
const { isNeverCondition } = require('./types-results');

// SqlType: values where a condition has to stand and conditions where a value has to, and lists of names that do not go with the columns of their query.
// Values of another type in =, IN, VALUES, SET and UNION are left alone by the original, because every database turns some of them into the other type by itself.

const CALCULATIONS = new Set(['+', '-', '*', '/', '%', 'DIV', 'MOD']), CONDITIONS = new Set(['not', 'is', 'in', 'between', 'like']);
// What these functions give is no condition, whatever they are given. The types of the others come from the model.
const NO_CONDITIONS = new Set(('ROUND FLOOR CEIL CEILING TRUNC MOD POWER SUM AVG REPLACE EXTRACT SYS_CONTEXT EXISTSNODE DATE_TRUNC AGE CURRENT_SETTING ARRAY_LENGTH GENERATE_SERIES').split(' '));
const NO_CONDITIONS_OF_SQLITE = new Set(('ABS MAX MIN ROUND FLOOR CEIL CEILING MOD POWER SQRT SUBSTR SUBSTRING TYPEOF DATETIME DATE TIME STRFTIME JULIANDAY REPLACE GROUP_CONCAT PRINTF FORMAT UPPER LOWER TRIM LTRIM RTRIM').split(' '));
const MORE_CALCULATIONS = { mysql: ['<<', '>>', '->', '->>'], mariadb: ['<<', '>>', '->', '->>'], sqlserver: ['&', '|', '^'], postgresql: ['->>', '#>>'], cockroach: ['->>', '#>>'] };
const SqlTypeInspection = {
  check({ model, dialect, report }) {
    const isStrict = model.isPostgres || dialect === 'oracle' || dialect === 'sqlserver', shown = isStrict ? 'error' : 'warning';
    const wants = node => { if (node && isNoCondition(model, dialect, unwrapped(node))) report(node, 'This is a value, but a condition has to stand here: something that is true or false.', { shown }); };
    for (const { where, having } of model.all('select')) { wants(where); wants(having); } for (const { where } of model.all('update', 'delete', 'conflict', 'create-index')) wants(where);
    for (const { condition, where, deleteWhere, parent } of model.all('merge-branch')) if (dialect === 'oracle') { wants(where); wants(deleteWhere); } else if (dialect === 'sqlserver' || dialect === 'h2' && !isOfSource(model, parent, condition)) wants(condition);
    if (dialect === 'sqlserver') for (const node of sorted(model)) if (isCondition(unwrapped(node))) report(node, 'SQL Server has no value for true and false, so a condition cannot stand here. Put it into a CASE.', { shown: 'error' });
    names(model, dialect, report);
  }
};

// ---- Conditions and values

/** Whether a condition of MERGE in H2 is only a column of the source, called by the name of its table: the original leaves it alone, and H2 makes true or false of it. */
const isOfSource = (model, { source }, condition) => { const { kind, parts } = condition ? unwrapped(condition) : {}; return kind === 'name' && parts.length > 1 && source?.kind === 'table' && !source.alias && model.key(parts.at(-2)) === model.key(source.parts.at(-1)); };
/** Whether something is certainly no condition, as far as the original tells it in this dialect. */
function isNoCondition(model, dialect, node) {
  if (dialect === 'sqlite') return isNoConditionOfSqlite(model, node);
  const { kind, operator } = node, isOracle = dialect === 'oracle', isServer = dialect === 'sqlserver';
  if (kind === 'binary') {
    if (MORE_CALCULATIONS[dialect]?.includes(operator)) return true; if (operator === '||') return isOracle || dialect === 'h2'; if (!CALCULATIONS.has(operator)) return false; if (!isOracle) return true;
    const [left, right] = [node.left, node.right].map(side => model.typeOf(side)); return Boolean(left?.isNumeric && right?.isNumeric || isTime(left) && (right?.isNumeric || isTime(right)));
  }
  if (kind === 'unary') return operator === 'PRIOR' ? isNoCondition(model, dialect, unwrapped(node.value)) : operator === '-' || operator === '+' || operator === '~' && (model.isMysql || isServer) || operator === 'BINARY' && model.isMysql;
  if (kind === 'collate') return model.isMysql || isServer; if (isServer) return false; const type = kindOf(model, node);
  if (kind === 'name' || kind === 'variable' || kind === 'field') {
    if (isOracle && node.parts?.length === 1 && /^ROW(?:NUM|ID)$/u.test(node.parts[0].upper) && model.resolve(node).is === 'system') return true;
    // MySQL takes a whole number for true and false. BIT is another word for BOOLEAN in H2.
    return Boolean(type) && !(model.isMysql && ['integer', 'bit'].includes(type.family)) && !(dialect === 'h2' && type.family === 'bit');
  }
  if (kind === 'cast' && dialect === 'h2' && type?.family === 'bit') return false;
  if (model.isMysql) return false; if (kind === 'number') return true; if (kind === 'string') return !isOracle || !/^(?:X|B)$/u.test(node.token.prefix); if (kind === 'system') return Boolean(type) && !(dialect === 'h2' && node.token.upper === 'USER');
  if (kind === 'call') { const name = nameOf(model, node); return NO_CONDITIONS.has(name) || isNeverCondition(dialect, name) || isChosen(model, dialect, name, node.items) || Boolean(type) && !(model.isPostgres && /^(?:COALESCE|NVL|IFNULL|ISNULL)$/u.test(name)); } return Boolean(type) && ['literal', 'interval', 'cast', 'outer', 'index'].includes(kind);
}
/** Functions that give one of their arguments, or a type they are told: nvl2(a, true, false) is a condition. */
function isChosen(model, dialect, name, items) {
  const isTrue = node => model.typeOf(node)?.family === 'boolean', isOracle = dialect === 'oracle';
  if (name === 'CONVERT') return dialect !== 'h2' || items.length === 2 && !['boolean', 'bit', 'other', undefined].includes(typeFromText(model.textOf(items[1]), dialect)?.family);
  if (name === 'NVL2') return (isOracle || dialect === 'h2') && !items.slice(1).some(isTrue); if (name !== 'DECODE' || dialect === 'h2') return false;
  return !isOracle || !items.some((item, at) => at > 1 && (at % 2 === 0 || at === items.length - 1) && isTrue(item));
}
/** SQLite has no conditions: the original leaves alone what is called INTEGER, and takes a calculation for what its left side is. */
function isNoConditionOfSqlite(model, node) {
  const { kind, operator } = node, isWhole = value => value.kind === 'number' && /^(?:\d+|0[xX].*)$/u.test(value.token.value), isBoolean = value => value.kind === 'name' && model.typeOf(value)?.family === 'boolean';
  if (kind === 'binary') { if (operator === '||') return true; if (!['+', '-', '*', '/'].includes(operator)) return false; const left = unwrapped(node.left), type = model.typeOf(left); return isTime(type) || isBoolean(left) || Boolean(type?.isNumeric) && type.name !== 'INTEGER' || left.kind === 'call' && isNoConditionOfSqlite(model, left); }
  if (kind === 'number') return !isWhole(node); if (kind === 'unary') return node.value.kind === 'number' && !isWhole(node.value);
  if (kind === 'call') {
    const name = nameOf(model, node); if (NO_CONDITIONS_OF_SQLITE.has(name) || isNeverCondition('sqlite', name)) return true; if (!GIVES_ARGUMENT.test(name)) return false;
    const given = unwrapped(node.items[name === 'IIF' ? 1 : 0]), type = given && ['name', 'number', 'string', 'call', 'cast'].includes(given.kind) ? model.typeOf(given) : undefined; return Boolean(type) && (type.name !== 'INTEGER' || name === 'COALESCE' || name === 'IFNULL');
  }
  if (!['name', 'string', 'literal', 'system', 'cast'].includes(kind)) return false; const type = model.typeOf(node); if (type?.family === 'boolean') return kind === 'name' || kind === 'cast'; return Boolean(type) && !['null', 'row'].includes(type.family) && type.name !== 'INTEGER';
}
// Of these SQLite functions the result has the type of an argument.
const GIVES_ARGUMENT = /^(?:SUM|AVG|TOTAL|COALESCE|IFNULL|NULLIF|HEX|QUOTE|IIF|LIKELY|UNLIKELY|LIKELIHOOD|FIRST_VALUE|LAST_VALUE|NTH_VALUE|LAG|LEAD)$/u;
const isTime = type => type?.family === 'date' || type?.family === 'datetime';
/** The type of something that is no condition, undefined where it may be one. */
function kindOf(model, node, withEnum) { const type = model.typeOf(node); return type && !type.isArray && !['boolean', 'null', 'other', 'json', 'row'].includes(type.family) && (withEnum || type.name !== 'ENUM') ? type : undefined; }
/** The name of a function that the text does not define itself. */
const nameOf = (model, { parts }) => parts?.length === 1 && !parts[0].quoted && !model.schema.routinesNamed(parts[0]).length ? parts[0].upper : '';
/** Whether something is true or false and nothing else. EXISTS the original leaves alone. */
const isCondition = node => CONDITIONS.has(node.kind) || node.kind === 'binary' && /^(?:AND|OR|[=<>!]=?|<>|![<>])$/u.test(node.operator);
/** What rows are put in order or into groups by, those of ROLLUP, CUBE and GROUPING SETS too. */
function* sorted(model) { for (const { expression } of model.all('sort')) if (expression.parent?.kind === 'sort') yield* groupsIn(expression); }
function* groupsIn(node) { if (node.kind === 'tuple' && node.isGrouping || node.kind === 'call' && node.parts?.length === 1 && /^(?:ROLLUP|CUBE|GROUPING SETS)$/u.test(node.parts[0].upper)) for (const item of node.items) yield* groupsIn(item); else yield node; }

// ---- Names and the columns of a query

function names(model, dialect, report) {
  const isLax = !['mysql', 'mariadb', 'sqlserver', 'h2'].includes(dialect);
  const tell = (place, given, count) => report(place, `There ${given === 1 ? 'is' : 'are'} ${given} name${given === 1 ? '' : 's'} here, but the query gives ${count} column${count === 1 ? '' : 's'}.`);
  /** isFewer: whether the dialect wants a name for each column. */
  const compare = (place, columns, query, isFewer) => { const count = query && countOf(model, query), given = columns.length; if (count && (given > count && isCertain(model, query) || given < count && isFewer)) tell(place, given, count); };
  for (const { name, columns, query } of model.all('cte')) { if (!columns) twice(name, name, query); else { compare(name, columns, query, !model.isPostgres && !(dialect === 'h2' && query.body?.kind === 'values')); if (!isLax && isTwice(columns)) report(name, `Two columns of ${name.value} have the same name.`); } }
  for (const { columns } of model.all('create-table')) if (columns?.length > 1) again(columns.map(column => column.name));
  for (const { token, target, columns, query } of model.all('create-view')) if (columns && query && token.upper !== 'ALTER') { again(columns); compare(target, columns, query, !model.isPostgres && dialect !== 'h2'); }
  if (dialect !== 'oracle' && dialect !== 'sqlite') for (const { alias, columns, query } of model.all('derived')) if (alias && query) { if (!columns) twice(alias, alias, query); else { compare(alias, columns, query, !isLax); if (!isLax && isTwice(columns)) report(alias, `Two columns of ${alias.value} have the same name.`); } }
  // Only PostgreSQL and H2 let a table have other names for its columns.
  if (model.isPostgres || dialect === 'h2') for (const node of model.all('table', 'table-function')) {
    if (!node.alias || !node.columns || node.columns[0]?.kind === 'column') continue; const relation = model.relationOf(node); if (relation.isOpen || relation.isUnknown) continue; const count = relation.columns.filter(column => !column.isExtra).length, given = node.columns.length;
    if (count && (given > count || given < count && dialect === 'h2' && node.kind === 'table')) report(node.alias, `There ${given === 1 ? 'is' : 'are'} ${given} name${given === 1 ? '' : 's'} here for ${count} column${count === 1 ? '' : 's'}.`);
  }
  if (dialect === 'mysql') for (const { node, relation, columns, rows } of insertions(model)) { const count = columns?.length ?? relation?.columns.length, given = rows[0]?.items.length; if (node.newRow && count && given && count !== given) report(node.newRow, `The row has ${given} value${given === 1 ? '' : 's'} for ${count} column${count === 1 ? '' : 's'}.`); }
  // The original tells a from A in SQLite and SQL Server.
  function again(names) { const all = new Map(), key = name => dialect === 'sqlite' || dialect === 'sqlserver' ? name.value : model.key(name); for (const name of names) all.set(key(name), (all.get(key(name)) ?? 0) + 1); if (all.size < names.length) for (const name of names) if (all.get(key(name)) > 1) report(name, `More than one column is called ${name.value}.`); }
  function twice(place, { value }, query) {
    if (isLax) return; let select = query; while (select && select.kind !== 'select') select = select.kind === 'query' ? select.body : select.kind === 'group' ? select.query : select.kind === 'union' ? select.left : undefined; if (!select) return;
    // A column without a name is called by its text.
    const seen = new Set(); let isTold = false; const unsure = () => { if (!isTold) report(place, `Some columns of ${value} have the same name. Give each of them its own.`); isTold = true; };
    for (const item of select.items) {
      const { expression, alias } = item; if (expression.kind === 'star') { for (const column of starred(model, select, expression)) { if (seen.has(column)) unsure(); seen.add(column); } continue; }
      const own = unwrapped(expression), name = alias ?? (own.kind === 'name' ? own.parts.at(-1) : undefined), key = name ? name.value : model.textOf(expression); if (!seen.has(key)) { seen.add(key); continue; }
      if (name) report(item, `${value} has a column ${key} already. Give this one another name.`); else unsure();
    }
  }
}
const isTwice = columns => new Set(columns.map(name => name.value ?? name.parts?.at(-1).value)).size < columns.length;
/** The names that a star stands for. */
function starred(model, select, star) { const item = star.parent; return model.columnsOf(select).columns.filter(column => column.item === item).map(column => column.name); }
/** Whether a query gives no more columns than those that are known. */
const isCertain = (model, query) => !model.columnsOf(query).isOpen;

module.exports = { SqlTypeInspection };
