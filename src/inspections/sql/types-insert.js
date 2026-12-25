'use strict';

const { insert } = require('./report');

// Inspections of INSERT: whether there are as many values as columns, and whether a column takes what it is given.

const unwrapped = node => { while (node?.kind === 'paren') node = node.value; return node; };
/** The column of a table that a column of a view hands on, or the column itself. As in the original one with an alias, SELECT a b, is a column of its own, which says nothing of NULL. */
function originOf(model, column) { for (let turn = 0; column?.expression?.kind === 'name' && !column.isNamed && turn < 20; turn++) { const found = model.resolve(column.expression); if (found.is !== 'column') return column; column = found.column; } return column; }
/** Whether a column says itself that it takes no NULL. As in the original a primary key alone does not say it; what a database told of a column counts as it is. */
const takesNoNull = column => column?.definition ? Boolean(column.definition.constraints?.some(rule => rule.word === 'NOT NULL') && !column.definition.constraints.some(rule => rule.word === 'NULL')) : column?.nullable === false;
// A whole number as the primary key of SQLite counts by itself, whatever else stands there.
const countsItself = (model, column) => column.isAutoIncrement && !(model.dialect === 'sqlite' && !column.primaryKey);
const isRowVersion = (model, column) => model.dialect === 'sqlserver' && /^(?:ROWVERSION|TIMESTAMP)$/u.test(column.type?.name ?? '');
/** Whether an INSERT has to give a column a value. */
const isNeeded = (model, column) => takesNoNull(column) && !column.isUntold && !column.hasDefault && !column.isGenerated && !countsItself(model, column) && !isRowVersion(model, column);

// ---- What is inserted, and where

/** The places in a text where rows go into a table: INSERT, the branches of INSERT ALL and those of MERGE. relation: undefined where nobody knows the table. */
function insertions(model) {
  // INSERT INTO t AS x is read by the original in PostgreSQL alone.
  const found = [], add = (node, target, more) => { if (!more.isMerge && target.alias && (target.as ? !model.isPostgres : model.dialect !== 'oracle')) return; const relation = model.relationOf(target); found.push({ node, target, relation: relation.isUnknown || relation.isOpen ? undefined : relation, columns: node.columns?.length ? node.columns : undefined, rows: node.rows ?? [], source: node.source, ...more }); };
  for (const node of model.all('insert', 'insert-branch', 'merge-branch')) { if (node.kind !== 'merge-branch') add(node, node.target, { isMerge: false }); else if (node.rows) add(node, node.parent.target, { isMerge: true }); }
  // MERGE INTO t (a, b) KEY (a) VALUES (1, 2) of H2 is an INSERT of its own kind.
  if (model.dialect === 'h2') for (const node of model.all('merge')) if (!node.on) add(node, node.target, { isMerge: true }); return found;
}
/** The columns the values go to, in their order: { node, column }. column is undefined for a name that nobody knows. Without a list of names all of the table, but those that are hidden. */
function goals(model, { node, columns, relation }) {
  if (columns) return columns.map(node => { const found = node.parts ? model.resolve(node) : undefined; return { node, column: found?.is === 'column' ? found.column : undefined }; });
  return relation?.columns.filter(column => !(column.since > node.start) && !column.isHidden && !column.definition?.constraints?.some(rule => rule.word === 'OTHER' && model.textOf(rule).toUpperCase() === 'INVISIBLE')).map(column => ({ column }));
}
/** The selects of a query that give its rows: one, or those of a UNION. Those in parentheses the original does not look into. */
function selectsOf(query, found = []) { switch (query?.kind) { case 'query': selectsOf(query.body, found); break; case 'union': selectsOf(query.left, found); selectsOf(query.right, found); break; case 'select': found.push(query); break; default: } return found; }

/** How many columns a query gives, undefined where that cannot be told. As in the original one of an unknown table gives none. */
function countOf(model, query) {
  const { columns, isOpen } = model.columnsOf(query); if (!isOpen) return columns.length; while (query && query.kind !== 'select') query = query.kind === 'query' ? query.body : query.kind === 'group' ? query.query : query.kind === 'union' ? query.left : undefined; if (!query) return undefined;
  const relations = model.relationsIn(query.from); for (const { expression } of query.items) { if (expression.kind !== 'star') continue; if (expression.of) return undefined; const own = expression.parts.length ? [model.resolve(expression).relation] : relations; if (own.some(relation => !relation || relation.isOpen && !relation.isUnknown)) return undefined; } return columns.length;
}

// ---- Numbers of values

const counted = (count, word) => `${count === 0 ? 'no' : count} ${word}${count === 1 ? '' : 's'}`;
const SqlInsertValuesInspection = {
  check({ model, report }) {
    const wrong = new Set(); unions(model, report, wrong); for (const place of insertions(model)) {
      missingColumns(model, report, place); const list = goals(model, place); if (!list) continue; const most = list.length, least = fewest(model, place, list);
      const tell = (at, count) => { if (count === undefined || count >= least && count <= most) return; report(at, `${least === most ? counted(most, 'value') : least ? `Between ${least} and ${counted(most, 'value')}` : `Up to ${counted(most, 'value')}`} ${most === 1 ? 'goes' : 'go'} in here, but there ${count === 1 ? 'is' : 'are'} ${count === 0 ? 'none' : count}.`); };
      // A record of Oracle has no parentheses, and r.* of PostgreSQL may be any number of values.
      for (const row of place.node.newRow ? [] : place.rows) { const { items } = row; if (!items.length || items.some(item => item.kind === 'star') || model.text[row.end - 1] !== ')') continue; tell([model.text.indexOf('(', row.start), row.end], isWithoutComputed(model, place, items.length) ? undefined : items.length); }
      const { source } = place; if (!source || source.kind === 'group' || source.body?.kind === 'group' || isWrong(source, wrong)) continue; const count = countOf(model, source); if (!isWithoutComputed(model, place, count)) tell(source, count);
    }
  }
};
/** The fewest values that do. PostgreSQL lets those out that have a value of their own or may be NULL, and SQL Server counts the numbers of a table by itself. */
function fewest(model, { columns }, list) {
  if (model.isPostgres) return list.filter(({ column }) => !column || column.expression || isNeeded(model, column) || column.primaryKey && !column.isUntold && !column.hasDefault && !column.isGenerated && !column.isAutoIncrement).length;
  return model.dialect === 'sqlserver' && !columns ? list.filter(({ column }) => !column.isAutoIncrement && !column.isUntold).length : list.length;
}
/** Without a list of names SQL Server takes values for all columns but those it finds itself. */
const isWithoutComputed = (model, { columns, relation }, count) => model.dialect === 'sqlserver' && !columns && relation?.columns.some(column => column.isGenerated) && count === relation.columns.filter(column => !column.isGenerated && !column.isAutoIncrement).length;

/** Both sides of UNION, INTERSECT and EXCEPT. a UNION b UNION c is one row of queries: each is compared with the one before it. */
function unions(model, report, wrong) {
  const isMeet = node => node.operator === 'INTERSECT';
  for (const node of model.all('union')) {
    let { left } = node; if (left.kind === 'union' && isMeet(left) === isMeet(node)) left = left.right; const a = countOf(model, left), b = countOf(model, node.right); if (a === undefined || b === undefined || a === b) continue;
    wrong.add(node); report(node.token, `The query before this gives ${counted(a, 'column')}, the one behind it ${b === 0 ? 'none' : b}.`);
  }
}
const isWrong = (query, wrong) => { if (!query) return false; if (query.kind === 'query') return isWrong(query.body, wrong); if (query.kind === 'group') return isWrong(query.query, wrong); return query.kind === 'union' && (wrong.has(query) || isWrong(query.left, wrong) || isWrong(query.right, wrong)); };

/** The list of names lacks a column that has to get a value. */
function missingColumns(model, report, { node, target, relation, isMerge }) {
  if (!node.columns || isMerge || model.isMysql && node.token?.upper === 'REPLACE' || target.alias || target.kind !== 'table' || !relation || relation.definition) return; const first = node.open ?? (node.columns.length ? model.tokenBefore(node.columns[0]) : undefined), last = node.close ?? (node.columns.length ? model.tokenAfter(node.columns.at(-1)) : undefined); if (!first || !last) return;
  // home.street of PostgreSQL is a part of the column home.
  const named = new Set(node.columns.map(item => item.parts && model.key(item.parts[model.isPostgres ? 0 : item.parts.length - 1]))), left = relation.columns.filter(column => !named.has(column.key) && column.definition?.parent.kind !== 'alter-action' && isNeeded(model, originOf(model, column))).map(column => column.name);
  if (left.length) report([first.start, last.end], `${left.slice(0, -1).join(', ')}${left.length > 1 ? ' and ' : ''}${left.at(-1)} must get a value here: ${left.length > 1 ? 'they take' : 'it takes'} no NULL and ${left.length > 1 ? 'have' : 'has'} no default.`);
}

// ---- NULL

const SqlInsertNullIntoNotNullInspection = {
  check({ model, report }) {
    const tell = (value, column) => { if (value?.kind === 'null' && column) report(value, `The column ${column.name} takes no NULL.`); };
    for (const place of insertions(model)) {
      const list = place.node.parent?.kind === 'cte' ? undefined : goals(model, place); if (!list) continue; const at = goalsOf(model, place, list);
      // As in the original a row of one value in parentheses is not looked at.
      for (const { items } of place.rows) if (items.length > 1) for (const [index, item] of items.entries()) tell(unwrapped(item), at(index, items.length));
      const { source } = place; if (!source || source.with || source.kind === 'group' || source.body?.kind === 'group') continue;
      for (const select of selectsOf(source)) {
        const count = countOf(model, select); let index = 0; for (const { expression } of select.items) {
          if (expression.kind === 'star') { const width = widthOf(model, expression, select); if (width === undefined) break; index += width; continue; } tell(unwrapped(expression), at(index, count)); index++;
        }
      }
    }
  }
};
/** How many columns a star stands for. */
function widthOf(model, star, select) { if (star.of) return undefined; const relations = star.parts.length ? [model.resolve(star).relation] : model.relationsIn(select.from); if (relations.some(relation => !relation || relation.isOpen) || !star.parts.length && relations.length > 1) return undefined; return relations[0]?.columns.filter(column => !column.isHidden).length; }
/** The column that must not get NULL at a place in a row. */
function goalsOf(model, { columns }, list) {
  const isServer = model.dialect === 'sqlserver' && !columns, hasNull = column => !takesNoNull(column) || (model.isMysql || model.dialect === 'sqlite' && column.primaryKey) && (column.isAutoIncrement || column.isUntold && column.primaryKey) || isRowVersion(model, column) || column.definition?.constraints?.some(rule => rule.word === 'DEFAULT' && rule.onNull), at = column => column && !hasNull(originOf(model, column)) ? column : undefined;
  // The numbers that SQL Server finds itself may be left out: then each value goes one column further. The original does not see that, so only what is wrong either way is told.
  return (index, count) => { const usual = at(list[index]?.column); if (isServer && count !== list.length && list.some(({ column }) => column.isUntold)) return undefined; if (!isServer || count !== list.length - list.filter(({ column }) => column.isAutoIncrement).length || count === list.length) return usual; return usual && at(list.filter(({ column }) => !column.isAutoIncrement)[index]?.column); };
}

// ---- Columns that find their values themselves

const SqlInsertIntoGeneratedColumnInspection = {
  dialects: ['mysql', 'mariadb', 'postgresql', 'oracle', 'h2', 'sqlserver'],
  check({ model, dialect, report }) {
    if (dialect === 'sqlserver') { ofServer(model, report); return; }
    for (const place of insertions(model)) {
      if (place.isMerge || place.node.kind === 'insert-branch') continue; const list = goals(model, place); if (!list) continue; const isOverriding = /^\s*OVERRIDING\s/iu.test(model.text.slice(place.node.headEnd, place.node.headEnd + 40));
      const why = ({ column, node }) => { if (!column || column.query || model.isPostgres && node?.parts.length > 1) return undefined; if (column.isGenerated && dialect !== 'h2') return `${column.name} is calculated from other columns: only DEFAULT can go in there.`; return column.isAutoIncrement && column.isAlways && !isOverriding ? `${column.name} gets its numbers from the database: only DEFAULT can go in there.` : undefined; };
      const reasons = list.map(why); if (!reasons.some(Boolean)) continue; for (const [at, { node }] of list.entries()) if (node && reasons[at]) report(node, reasons[at]);
      for (const { items } of place.rows) for (const [at, item] of items.entries()) if (reasons[at] && item.kind !== 'default') report(item, reasons[at], { shown: 'error' });
    }
  }
};
function ofServer(model, report) {
  for (const place of insertions(model)) {
    const { node, target, columns, relation, isMerge } = place; if (isMerge || !relation && !columns) continue;
    if (columns) {
      for (const { node: name, column } of goals(model, place)) {
        if (!column || column.query) continue; if (column.isGenerated) report(name, `${column.name} is calculated from other columns, nothing can be put into it.`, { shown: 'error' });
        else if (column.isAutoIncrement && !takesNumbers(model, node, target)) report(name, `${column.name} gets its numbers from SQL Server. They can be given only while IDENTITY_INSERT is on.`, { shown: 'error', fixes: [{ name: 'Surround with SET IDENTITY_INSERT', edits: surrounded(model, node, target) }] });
      } continue;
    }
    if (node.defaults || node.call || !relation.columns.some(column => column.isGenerated && !column.query)) continue;
    // Without a list of names the values are for the other columns: only when there are too many one of them is for this.
    const counts = [...node.rows ?? []].map(row => row.items.length); if (node.source) counts.push(countOf(model, node.source)); if (counts.every(count => count === undefined || isWithoutComputed(model, place, count))) continue;
    report([target.parts[0].start, target.parts.at(-1).end], `${relation.name} has a column that is calculated from others, nothing can be put into that one.`, { shown: 'error' });
  }
}
/** Whether SET IDENTITY_INSERT t ON stands before an INSERT, and no OFF for the same table between them. A routine sees only its own. */
function takesNumbers(model, node, target) {
  const table = model.relationOf(target).table, around = model.routineAround(node); let isOn = false;
  for (const option of identityOptions(model)) { if (option.node.start > node.start) break; if (option.table === table && model.routineAround(option.node) === around) isOn = option.isOn; } return isOn;
}
const options = new WeakMap();
function identityOptions(model) {
  let found = options.get(model); if (found) return found; options.set(model, found = []);
  for (const node of model.all('set-option')) { const { words } = node, at = words.findIndex(token => token.upper === 'IDENTITY_INSERT'); if (at < 0) continue; const last = words.at(-1).upper, parts = words.slice(at + 1, -1).filter(token => token.kind === 'word' || token.kind === 'name'); if (parts.length && (last === 'ON' || last === 'OFF')) found.push({ node, isOn: last === 'ON', table: model.schema.find(parts, node) ?? undefined }); } return found;
}
/** SET IDENTITY_INSERT t ON before the statement and OFF behind it. */
function surrounded(model, node, target) {
  const { text } = model, name = text.slice(target.parts[0].start, target.parts.at(-1).end), next = model.tokenAfter(node), isEnded = next?.value === ';' && next.kind === 'symbol', end = isEnded ? next.end : node.end, lineStart = text.lastIndexOf('\n', node.start - 1) + 1, indent = text.slice(lineStart, node.start);
  // The only statement of an IF, a WHILE or the like: three of them need a BEGIN and an END.
  const { parent } = node, isAlone = parent && !['block', 'try', 'handler'].includes(parent.kind), gap = /^[ \t]*$/u.test(indent) ? `\n${indent}` : isAlone ? ' ' : '\n', stop = isEnded || node.with ? ';' : ''; return [insert(node.start, `${isAlone ? `BEGIN${gap}` : ''}SET IDENTITY_INSERT ${name} ON${stop}${gap}`), insert(end, `${gap}SET IDENTITY_INSERT ${name} OFF${isEnded ? ';' : ''}${isAlone ? `${gap}END` : ''}${model.tokenAfter([end, end]) && !/\s/u.test(text[end] ?? ' ') ? ' ' : ''}`)];
}

module.exports = { SqlInsertIntoGeneratedColumnInspection, SqlInsertNullIntoNotNullInspection, SqlInsertValuesInspection, countOf, insertions, selectsOf, unwrapped };
