'use strict';

const { siblings } = require('./model/scopes');
const { mayBeMade, unknownRoutines } = require('./names-functions');
const { takes } = require('./types-arguments');
const { columnFix, newTable, tableFix } = require('./names-made');

// Names that mean nothing, or more than one thing.

/**
 * Tables whose columns the original does not count: with an alias on either side of a JOIN … USING. H2 is read in another way: there a table without an alias
 * takes USING for one, nothing is seen behind a JOIN that has both, and only the select list is looked at. Nothing: no name of this place counts.
 */
const uncounted = (model, { from, clause }) => {
  const found = new Set(), hide = node => { for (const relation of model.relationsIn(node)) found.add(relation); }, isPlain = node => node.kind !== 'join' && node.kind !== 'nested', isH2 = model.dialect === 'h2'; let isAtAll = true;
  model.walk(from, node => {
    if (node.kind !== 'join' || !node.using) return; if (isH2 && clause !== 'items') isAtAll = false; if (!isH2) { for (const side of [node.left, node.right]) if (isPlain(side) && side.alias) hide(side); return; }
    if (!node.right.alias) hide(node.right); else for (let child = node, up = node.parent; up?.kind === 'join' && up.left === child; child = up, up = up.parent) hide(up.right);
  });
  return isAtAll ? found : undefined;
};

/** A column that several tables of the query have. */
const SqlAmbiguousColumnInspection = {
  check({ model, dialect, report }) {
    for (const node of model.all('name')) {
      const said = model.resolve(node); if (said.is !== 'ambiguous' || said.isOuter) continue; let { found } = said;
      if (said.from) {
        // What ORDER BY does not find among the columns of the result the original leaves alone, in MySQL that of GROUP BY and HAVING, too.
        if (said.clause === 'order' || model.isMysql && (said.clause === 'group' || said.clause === 'having')) continue; const hidden = uncounted(model, said); if (!hidden) continue; found = found.filter(({ relation }) => !hidden.has(relation)); if (found.length < 2) continue;
      }
      const name = model.textOf(node), places = [...new Set(found.map(({ relation }) => relation?.name))].filter(Boolean);
      report(node, places.length > 1 ? `${name} is a column of ${places.slice(0, -1).join(', ')} and of ${places.at(-1)}: say which one is meant.` : `${name} may mean more than one column of ${places[0] ?? 'this query'}.`, dialect === 'sqlite' ? {} : { shown: 'error' });
    }
  }
};

/** Whether a table is looked for there, and not made or named for the first time. A statement with IF EXISTS asks for it itself. */
const isLookedFor = node => {
  const { parent } = node;
  switch (parent?.kind) {
    case undefined: case 'execute': case 'alter-action': return false; case 'alter-table': return !parent.ifExists && parent.actions[0]?.word !== 'OTHER'; case 'into': return parent.table !== node; case 'drop': return !parent.ifExists && /^(?:TABLE|VIEW)$/u.test(parent.what); case 'rename': return !parent.to.includes(node);
    case 'create-table': case 'create-view': case 'create-index': case 'create-routine': case 'create-trigger': case 'create-type': case 'package': return parent.table === node; default: return true;
  }
};

/** How sure it is that a relation lacks a column that it does not tell of: 'weak' where its one table is not known itself, 'unknown' where it reads other tables, too, and undefined where it may have the column. */
function lackOf(model, relation, seen = new Set()) {
  if (relation.isUnknown) return relation.isVariable ? 'unknown' : 'weak'; if (seen.has(relation)) return undefined; seen.add(relation);
  let { body } = (relation.source === 'cte' ? relation.cte?.query : relation.node?.kind === 'derived' ? relation.node.query : madeOf(relation)) ?? {}; while (body?.kind === 'union' || body?.kind === 'group') body = body.kind === 'union' ? body.left : body.query.body; if (body?.kind !== 'select') return undefined;
  let found; for (const { expression } of body.items) {
    if (expression.kind !== 'star' || expression.of) continue; const from = expression.parts.length ? [model.resolve(expression).relation] : model.relationsIn(body.from); if (from[0] && isBare(from[0], expression, model, seen)) { found = 'unknown'; continue; }
    for (const inner of from) { if (!inner) return undefined; if (!inner.isOpen) continue; const lack = lackOf(model, inner, seen); if (!lack) return undefined; found = found === 'unknown' || from.length > 1 || relation.source === 'table' ? 'unknown' : lack; }
  } return found;
}
/** The query that a table or a view of the text is made of. */
const madeOf = ({ source, table }) => source === 'table' && table?.origin === 'file' && /^create-(?:table|view)$/u.test(table.node?.kind) ? table.node.query : undefined;

/** CREATE INDEX, INSERT and UPDATE with a column that an ALTER TABLE before them dropped: the original does not see that it is gone. SET t.a of PostgreSQL names no such column. */
const isOfDropped = (model, { kind, parent, parts }) => { const target = kind === 'column' && !(model.isPostgres && parts.length > 1) && (parent.kind === 'create-index' ? parent.table : parent.kind === 'insert' ? parent.target : parent.kind === 'set-column' ? model.ancestor(parent, 'update')?.target : undefined), table = target?.kind === 'from' ? target.items[0] : target; return table?.kind === 'table' && Boolean(model.relationOf(table).table?.node?.columns?.some(({ name }) => name && model.same(name, parts.at(-1)))); };
/** missing.x and missing.*: where the table of that name is not known, the original already misses the name before the point. Not so for new.x in a trigger. */
const isBare = (relation, node, model, seen) => (relation.isUnknown && !relation.isVariable || Boolean(madeOf(relation)) && model.ancestor(relation.node, 'select', 'delete')?.kind !== 'delete' && Boolean(lackOf(model, relation, new Set(seen)))) && !relation.alias && node.kind !== 'column' && node.parts?.length > (node.kind === 'star' ? 0 : 1) && model.key(node.parts.at(node.kind === 'star' ? -1 : -2)) === relation.key;
/** The same for a name that said has a relation for. Of a name alone the original says so weakly only where one table could have it. */
function lackOfName(model, node, said) {
  const { relation } = said, lack = relation && lackOf(model, relation); if (!lack) return undefined; if (node.parts?.length !== 1 || node.kind !== 'name' && node.kind !== 'column') return lack;
  const key = model.key(node.parts[0]), levels = node.kind === 'name' ? model.levels(node) : [], at = levels.findIndex(({ relations }) => relations.includes(relation)), level = levels[at] ?? (node.parent.kind === 'set-column' ? { relations: model.relationsIn(model.ancestor(node, 'update')?.target) } : undefined);
  // A query around it may have the column.
  if (!level) return lack; if (said.variable || model.isPostgres && level.relations.some(other => other.key === key) || levels.slice(at + 1).some(({ relations }) => relations.some(other => !other.onlyQualified && other.column(key)))) return undefined;
  if (level.node?.kind === 'join' || level.relations.length <= 1) return lack; if (level.node?.kind === 'merge' && level.relations.some(other => other.isUnknown)) return 'weak'; return level.relations.every(other => !other.isOpen || lackOf(model, other)) ? 'unknown' : undefined;
}
/** Whether a column of a query is only another name for one of an unknown table. One that CREATE TABLE or CREATE VIEW made of it is there. */
function isOfNothing(model, said, depth = 0) {
  const { column } = said; if (said.relation?.source === 'table' || depth > 9 || said.is !== 'column' && said.is !== 'alias' || !column?.expression || column.isNamed || column.expression.kind !== 'name') return false; const inner = model.resolve(column.expression);
  return inner.is === 'unsure' && Boolean(inner.relation) && !isBare(inner.relation, column.expression, model) && lackOfName(model, column.expression, inner) === 'weak' || isOfNothing(model, inner, depth + 1);
}

// Fixes that lead to the place where the names come from.
const SCHEMA = [{ name: 'Choose schema', action: 'chooseSchema', data: {} }, { name: 'Refresh schema', action: 'refreshSchema', data: {} }], SOURCES = [{ name: 'Go to SQL Resolution Scopes', action: 'openSettings', data: { page: 'database-sql-resolution-scopes' } }, { name: 'Attach data source', action: 'attachDataSource', data: {} }];
const setOption = option => ({ name: 'Set inspection option', action: 'setOption', data: { inspection: 'SqlResolveInspection', option, value: true } });
const SAID = {
  table: name => `There is no table or view with the name ${name}.`, column: name => `There is no column with the name ${name}.`, variable: name => `There is no variable with the name ${name}.`, cursor: name => `There is no cursor with the name ${name}.`, type: name => `There is no type with the name ${name}.`,
  label: name => `There is no label with the name ${name}.`, window: name => `There is no window with the name ${name}.`, function: name => `There is no function with the name ${name}.`, procedure: name => `There is no procedure with the name ${name}.`, symbol: name => `Nothing here has the name ${name}.`
};

/** Whether a query around a window, or the one that has it in its ORDER BY, defines one with this name. */
function hasWindow(model, node) {
  for (let up = node.parent; up; up = up.parent) { const select = up.kind === 'query' ? up.body : up; if (select?.kind === 'select' && select.windows?.some(({ own }) => own && model.same(own, node.name))) return true; } return false;
}

/** The names that may stand behind the END of a loop, a block, a routine or a package. */
function namesOfEnd(model, node) {
  const { parent, label } = node; if (node.kind === 'package') return [node.target.parts.at(-1)]; const list = parent && siblings(node), before = list?.[list.indexOf(node) - 1];
  return [label, before?.kind === 'label' ? before.name : undefined, !model.isPostgres && parent?.body === node && ['create-routine', 'create-trigger', 'package'].includes(parent.kind) ? parent.target.parts.at(-1) : undefined].filter(Boolean);
}

// Functions that make a value of a type or measure a figure, and those with one argument that the list of the arguments does not have or has in another way.
const OF_ROW = /^(?:ABBREV|AREA|BOOL|BOX|BPCHAR|BYTEA|CENTER|CIDR|CIRCLE|(?:DENSE_)?RANK|DIAMETER|FAMILY|FLOAT[48]|HEIGHT|INT[248]|INT4MULTIRANGE|ISCLOSED|ISOPEN|LSEG|MACADDR8?|MONEY|NAME|NPOINTS|NUMERIC|NUMMULTIRANGE|OID|RADIUS|REGCLASS|TEXT|TIMETZ|VARCHAR|WIDTH|XID|XML)$/u;
const NOT_OF_ROW = /^(?:ANY_VALUE|BIT_XOR|GREATEST|JSON(?:_SERIALIZE)?|LEAST|MAKE_INTERVAL|MODE|NORMALIZE|PARSE_IDENT|RANDOM_NORMAL|RANGE_(?:INTERSECT_)?AGG|SUBSTRING|TRIM)$/u;
/** Whether a name stands behind that of a package whose head is still being written. */
function isOfHalfPackage(model, node, { what, part }) { const before = what === 'column' && part > 0 && node.kind === 'name' ? node.parts[part - 1] : undefined; return Boolean(before) && mayBeMade(model, before, 'symbol') && !model.schema.packagesNamed(model.key(before)).some(({ isBody }) => !isBody); }

/** t.name and (t.home).text of PostgreSQL are name (t) and text (t.home): any function with one argument may stand behind the name of a row like a column of it. */
function isCallOfRow(model, node) {
  if (!model.isPostgres || !(node.kind === 'field' || node.kind === 'name' && node.parts.length > 1)) return false; const token = node.kind === 'field' ? node.name : node.parts.at(-1), key = token && model.key(token); if (!key || key !== key.toLowerCase()) return false;
  if (model.schema.routinesNamed(token).some(({ origin, what, node: made }) => what !== 'PROCEDURE' && (origin !== 'file' || !made.parameters || made.parameters.filter(({ mode }) => mode !== 'OUT').length === 1))) return true;
  const name = key.toUpperCase(); return OF_ROW.test(name) || !NOT_OF_ROW.test(name) && !takes('postgresql', name, -1) && takes('postgresql', name, 1);
}

/**
 * A name that nothing has. A column of a table that is not known itself is marked weakly, for the table is marked already. What cannot be told is not marked. Which
 * functions are missing tells names-functions.js.
 */
const SqlResolveInspection = {
  options: { suppressForPossibleStringLiterals: false, suppressForLabelBackReferences: false },
  check({ model, dialect, text, option, report }) {
    // "x" is a text for these servers where no column has the name.
    const mayBeText = token => token.kind === 'name' && (model.isMysql || dialect === 'sqlite'), isQuiet = option('suppressForPossibleStringLiterals');
    const tell = (token, what, shown = 'unknown', node, said) => {
      const isText = mayBeText(token); if (isText && isQuiet) return;
      // Where a quote was never closed, a name can run over lines.
      const whole = model.textOf(token).replace(/\s+/gu, ' '), name = whole.length > 80 ? `${whole.slice(0, 80)}…` : whole;
      report(token, shown === 'weak' ? `The table of ${name} is not known, so this column is not known either.` : SAID[what](name), { shown, fixes: [...SCHEMA, ...node && what === 'table' && node.kind === 'table' ? [newTable(model, node), tableFix(model, node)] : node && what === 'column' && shown !== 'weak' ? [columnFix(model, node, token, said)] : [], ...what === 'column' ? [] : SOURCES, isText ? setOption('suppressForPossibleStringLiterals') : undefined].filter(Boolean) });
    };
    for (const node of model.all('name', 'column', 'table', 'star', 'variable', 'parameter', 'field', 'type', 'alter-action')) {
      // {call p} is for the driver.
      if (node.parent?.kind === 'call-statement' && node.parent.token?.value === '{' || node.kind === 'table' && !isLookedFor(node) || node.kind === 'alter-action' && node.ifExists || isOfDropped(model, node) || node.parent?.kind === 'attribute' && node.parts?.[0].upper === 'SQL') continue;
      // DELETE a FROM … of MySQL: a is one of the tables behind FROM.
      const change = node.kind === 'table' && model.isMysql ? model.ancestor(node, 'delete') : undefined;
      if (change?.targets?.items.includes(node)) { const own = model.relationsIn(change.target).find(({ key }) => key === model.key(node.parts.at(-1))); if (own?.alias) continue; if (!own) { tell(node.parts.at(-1), 'table'); continue; } }
      const said = model.resolve(node), { relation } = said;
      const at = part => node.kind === 'field' || node.kind === 'alter-action' ? node.name ?? node.column?.name : node.kind === 'variable' || node.kind === 'parameter' ? node.token : node.parts[part];
      // What ORDER BY takes from the select list is told of there. What has the name may be a package or a function that is still being written.
      if (said.is === 'unknown') { const token = at(said.part ?? 0); if (!said.isOfResult && !mayBeMade(model, token, said.what) && !isOfHalfPackage(model, node, said) && !(said.what === 'column' && isCallOfRow(model, node))) tell(token, said.what in SAID ? said.what : 'symbol', undefined, node, said); continue; } const last = at((node.parts?.length ?? 1) - 1); if (!last) continue;
      if (isOfNothing(model, said)) { if (!isCallOfRow(model, node)) tell(last, 'column', 'weak'); continue; } if (!relation || said.is !== 'unsure' && node.kind !== 'star') continue;
      if (isBare(relation, node, model)) { tell(node.parts[0], 'symbol'); continue; } if (node.kind === 'star' || dialect === 'h2' && node.kind === 'column' && node.parent.kind === 'join') continue; const lack = lackOfName(model, node, said); if (lack && !isCallOfRow(model, node)) tell(last, 'column', lack);
    }
    // OVER w and OVER (w ORDER BY …). Of the second form nothing is said in SQLite, and in Oracle and SQL Server of none.
    if (model.isMysql || model.isPostgres || dialect === 'h2' || dialect === 'sqlite') for (const node of model.all('over')) if (node.name && (dialect !== 'sqlite' || !model.text.slice(node.start, node.name.start).includes('(')) && !hasWindow(model, node)) tell(node.name, 'window');
    for (const node of model.all('goto', 'leave', 'iterate')) {
      if (!node.label || model.labelOf(node)) continue;
      // Behind a loop its label is no longer there for EXIT, but only in MySQL the original says so.
      if (node.kind !== 'goto' && !model.isMysql) { const { tree } = model.statementOf(node); if (model.all('loop', 'block', 'label').some(other => model.statementOf(other).tree === tree && (other.kind === 'label' ? other.name : other.label) && model.same(other.kind === 'label' ? other.name : other.label, node.label))) continue; } tell(node.label, 'label');
    }
    if (!option('suppressForLabelBackReferences')) for (const node of model.all('loop', 'block', 'package')) {
      if (!node.endName || namesOfEnd(model, node).some(own => model.same(own, node.endName))) continue; const name = model.textOf(node.endName);
      report(node.endName, `${name} is not the name of what ends here.`, { shown: 'unknown', fixes: [...SCHEMA, ...SOURCES, setOption('suppressForLabelBackReferences')] });
    }
    for (const { token, what } of unknownRoutines(model)) tell(token, what);
    this.columnNumbers(model, dialect, report); this.stars(model, text, report);
  },
  /** ORDER BY 3 of a result with two columns, and GROUP BY 3 where it takes numbers. */
  columnNumbers(model, dialect, report) {
    const count = node => { const { columns, isOpen } = model.columnsOf(node); return isOpen ? Infinity : columns.length; };
    const look = (item, limit) => { const value = item.kind === 'number' ? model.textOf(item) : ''; if (/^\d{1,10}$/u.test(value) && value < 2 ** 31 && (Number(value) === 0 || Number(value) > limit())) report(item, `The result has no column with the number ${value}.`, { shown: 'unknown' }); };
    const isEasy = model.isMysql || model.isPostgres || dialect === 'sqlite'; for (const query of model.all('query')) if (query.body?.kind !== 'group' && (isEasy || query.body?.kind !== 'values')) for (const item of query.order?.items ?? []) look(item.expression, () => count(query)); if (!isEasy) return;
    const isInSets = node => model.isPostgres && (node.kind === 'tuple' || node.kind === 'call' && /^(?:ROLLUP|CUBE)$/u.test(node.parts?.at(-1).upper));
    for (const select of model.all('select')) if (select.group) model.walk(select.group, node => { if (node.kind === 'number' && (node.parent.kind === 'sort' || isInSets(node.parent))) look(node, () => count(select)); });
  },
  /** A star that is neither a column of the result nor what COUNT counts. */
  stars(model, text, report) {
    for (const node of model.all('star')) {
      const { parent } = node; if (node.of || !parent || parent.kind === 'item' && !parent.alias) continue; const isCall = parent.kind === 'call', name = isCall ? parent.parts?.at(-1).value.toUpperCase() : undefined;
      if (parent.kind === 'paren' && (model.isPostgres || model.dialect === 'h2') || name === 'COUNT' && (!node.parts.length || model.isPostgres || model.dialect === 'oracle') || name === 'JSON_OBJECT' && model.dialect === 'oracle' || model.dialect === 'sqlserver' && /^(?:COUNT_BIG|CONTAINS|FREETEXT|CONTAINSTABLE|FREETEXTTABLE)$/u.test(name) || model.isPostgres && node.parts.length || parent.kind === 'row') continue; report([node.end - 1, node.end], 'A star stands for no columns here.', { shown: 'unknown' });
    }
  }
};

module.exports = { SqlAmbiguousColumnInspection, SqlResolveInspection };
