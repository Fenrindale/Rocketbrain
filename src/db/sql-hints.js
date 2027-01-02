'use strict';

// The hints DataGrip shows inside a statement, for every dialect: the columns an INSERT fills, the arguments of the user's own routines and how many rows of each side a JOIN
// over a foreign key brings together. They stand on the model of the inspections, so a statement that is only half written has the hints of the parts that are understood.

const MAX_HINTS = 400;
const nameOf = column => column.name ?? column;
/** What an item of a select list is called, where it is nothing but a name. */
const plainName = item => !item.alias && item.expression?.kind === 'name' ? item.expression.parts.at(-1) : undefined;

/** The table of the catalog that stands behind a relation, or undefined for a derived one. */
function tableIn(model, relation) {
  const table = relation?.source === 'table' ? relation.table : undefined; if (table?.origin !== 'catalog' || table.others?.length) return undefined;
  const same = (model.catalog?.tables ?? []).filter(item => model.keyOf(item.name) === table.key && (!item.schema || !table.schemaKey || model.keyOf(item.schema) === table.schemaKey)); return same.length === 1 ? same[0] : undefined;
}

// ---- INSERT

/** The columns an INSERT fills, as { name, key }, or undefined where they cannot be told. */
function filledColumns(model, insert) {
  if (insert.columns?.length) return insert.columns.map(column => column.parts ? column.parts.at(-1) : column).map(token => ({ name: token.value, key: model.key(token) }));
  const relation = insert.target && model.relationOf(insert.target); if (!relation || relation.isUnknown || relation.isOpen) return undefined;
  return relation.columns.filter(column => !column.isHidden);
}
function* ofValues(model, insert) {
  const columns = insert.rows?.length ? filledColumns(model, insert) : undefined; if (!columns?.length) return;
  for (const { items } of insert.rows ?? []) if (items.length === columns.length) for (const [at, item] of items.entries()) yield { offset: item.start, label: `${columns[at].name}:` };
}
function* ofSelect(model, insert) {
  let query = insert.source; while (query && ['query', 'group'].includes(query.kind)) query = query.body ?? query.query; if (query?.kind !== 'select') return; const columns = filledColumns(model, insert); if (!columns?.length) return;
  // A star stands for more columns than it has places.
  if (query.items.length !== columns.length || query.items.some(item => !item.expression || item.expression.kind === 'star')) return;
  for (const [at, item] of query.items.entries()) { const own = plainName(item); if (!own || model.key(own) !== columns[at].key) yield { offset: item.start, label: `${columns[at].name}:` }; }
}

// ---- Arguments

/** The names of what a routine takes, where the text or the catalog has only one list of them for so many values. */
function parametersOf(model, token, count, what) {
  // A procedure and a function may share a name.
  const fits = type => !['PROCEDURE', 'FUNCTION'].includes(type) || type === what, own = model.schema.routinesNamed(token).filter(item => item.origin === 'file' && item.node?.parameters && fits(item.what));
  const lists = own.length ? own.map(({ node }) => node.parameters.filter(parameter => parameter.name).map(parameter => parameter.name.value)) :
    (model.catalog?.routines ?? []).filter(item => Array.isArray(item.parameters) && typeof item.name === 'string' && fits(String(item.type ?? '').toUpperCase()) && model.keyOf(item.name) === model.key(token)).map(item => item.parameters);
  const fitting = lists.filter(names => names.length >= count); return fitting.length && fitting.every(names => names.slice(0, count).every((name, at) => name === fitting[0][at])) ? fitting[0] : undefined;
}
function* ofCall(model, call) {
  if (!call.items?.length || call.opaque || call.star || !call.parts?.length) return; const names = parametersOf(model, call.parts.at(-1), call.items.length, call.parent?.kind === 'call-statement' ? 'PROCEDURE' : 'FUNCTION'); if (!names) return;
  for (const [at, item] of call.items.entries()) {
    // Behind the first argument that names itself the places say nothing any more.
    if (item.kind === 'argument' || item.kind === 'star') return; if (names[at]) yield { offset: item.start, label: `${names[at]}:` };
  }
}

// ---- JOIN

/** The equations of an ON clause, or undefined where anything else stands in it. */
function equations(node) {
  if (node?.kind !== 'binary') return undefined; if (node.operator === 'AND') { const left = equations(node.left), right = equations(node.right); return left && right && [...left, ...right]; }
  return node.operator === '=' && node.left.kind === 'name' && node.right.kind === 'name' ? [[node.left, node.right]] : undefined;
}
const keyPairs = key => key.columns.map((column, at) => [nameOf(column), column.referencedColumn ?? key.referencedColumns?.[at]]);
/** Whether no two rows have the same values in these columns. Undefined where nobody read it. */
function isUnique(table, names) {
  const has = list => list.length > 0 && list.every(name => names.includes(name)), primary = table.columns.filter(column => column.primaryKey).map(column => column.name); if (has(primary)) return true;
  if (table.uniqueKeys) return table.uniqueKeys.some(has); return table.indexes?.length ? table.indexes.some(index => index.unique && has((index.columns ?? []).map(nameOf))) : undefined;
}
const isOuter = (join, side) => join.type === 'FULL' || join.type === (side === 'left' ? 'RIGHT' : 'LEFT');
function ofJoin(model, join) {
  if (!join.on || !join.onToken || join.natural || join.comma || !['INNER', 'LEFT', 'RIGHT', 'FULL', undefined].includes(join.type)) return undefined; const pairs = equations(join.on); if (!pairs) return undefined;
  const right = model.relationOf(join.right), others = model.relationsIn(join.left), sides = [], same = (a, b) => a !== undefined && b !== undefined && model.keyOf(a) === model.keyOf(b); if (!right) return undefined; let left;
  for (const pair of pairs) {
    const found = pair.map(node => model.resolve(node)); if (found.some(item => item?.is !== 'column' || !item.relation)) return undefined;
    const at = found[0].relation === right ? 0 : found[1].relation === right ? 1 : -1; if (at < 0 || found[1 - at].relation === right) return undefined;
    left ??= found[1 - at].relation; if (found[1 - at].relation !== left || !others.includes(left)) return undefined; sides.push([found[1 - at].column.name, found[at].column.name]);
  }
  const tables = { left: tableIn(model, left), right: tableIn(model, right) }; if (!tables.left || !tables.right) return undefined;
  for (const [many, one] of [['left', 'right'], ['right', 'left']]) {
    const own = sides.map(pair => many === 'left' ? pair : [pair[1], pair[0]]);
    const key = (tables[many].foreignKeys ?? []).find(item => { const wanted = keyPairs(item); return same(item.referencedTable, tables[one].name) && (!item.referencedSchema || !tables[one].schema || same(item.referencedSchema, tables[one].schema)) && wanted.length === own.length && wanted.every(([from, to]) => own.some(([a, b]) => same(a, from) && same(b, to))); });
    if (!key) continue; const names = own.map(([from]) => from), unique = isUnique(tables[many], names); if (unique === undefined) return undefined;
    // A row of the side with the key always finds the other one where the key may not be NULL.
    const isAlways = names.every(name => tables[many].columns.find(column => column.name === name)?.nullable === false);
    const shown = { [many]: `${isOuter(join, many) ? '0' : '1'}${unique ? isOuter(join, many) ? '..1' : '' : '..n'}`, [one]: isOuter(join, one) && !isAlways ? '0..1' : '1' };
    return `${shown.left}<->${shown.right}:`;
  }
  return undefined;
}

/**
 * The hints of a text between two places: [{ offset, label, kind }] in their order. `model` is a SqlModel with a catalog. `kinds` says which ones are wanted: values and select
 * for the two forms of INSERT, arguments, and INNER, LEFT, RIGHT and FULL for the joins.
 */
const KINDS = ['values', 'select', 'arguments', 'INNER', 'LEFT', 'RIGHT', 'FULL'];
function sqlHints(model, { kinds = KINDS, from = 0, to = Infinity } = {}) {
  const { catalog } = model, hints = []; if (!catalog) return hints; const isNear = node => node.end >= from && node.start <= to;
  const add = (kind, found) => { for (const hint of found) { if (hints.length >= MAX_HINTS) return; if (hint.offset >= from && hint.offset <= to) hints.push({ ...hint, kind }); } };
  for (const insert of model.all('insert').filter(isNear)) { if (kinds.includes('values')) add('values', ofValues(model, insert)); if (kinds.includes('select')) add('select', ofSelect(model, insert)); }
  if (kinds.includes('arguments')) for (const call of model.all('call').filter(isNear)) add('arguments', ofCall(model, call));
  if (catalog.coverage?.foreignKeys === 'loaded') for (const join of model.all('join').filter(isNear)) { const type = join.type ?? 'INNER', label = kinds.includes(type) ? ofJoin(model, join) : undefined; if (label) add(type, [{ offset: join.onToken.start, label }]); }
  return hints.sort((a, b) => a.offset - b.offset);
}

module.exports = { KINDS, sqlHints };
