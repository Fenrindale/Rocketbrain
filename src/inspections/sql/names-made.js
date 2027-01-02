'use strict';

// What can be made of a name that nothing has: a CREATE TABLE before the statement, or a new column in the window of its table.

const CHANGES = ['select', 'insert', 'update', 'delete', 'merge'];

/** The relation that a name of a column must belong to, where the statement leaves only one. */
function ownerOf(model, node, said) {
  if (said?.relation) return said.relation; const { parts } = node; if (!parts?.length) return undefined;
  if (node.kind === 'column') { const change = model.ancestor(node, 'insert', 'update'), target = change?.target; if (!target || parts.length > 1) return undefined; const found = model.relationsIn(target); return found.length === 1 && model.ancestor(node, ...CHANGES) === change ? found[0] : undefined; }
  const levels = model.levels(node).filter(({ relations }) => relations.length); if (parts.length > 1) { for (const { relations } of levels) { const found = relations.filter(({ key }) => key === model.key(parts.at(-2))); if (found.length) return found.length === 1 ? found[0] : undefined; } return undefined; }
  return levels.length === 1 && levels[0].relations.length === 1 ? levels[0].relations[0] : undefined;
}

/** Create table definition: every column that the statement names of the table, each int not null. `node` is the table that is not known. */
function tableFix(model, node) {
  if (node.kind !== 'table' || !node.parts?.length || !model.ancestor(node, ...CHANGES) || model.routineAround(node)) return undefined;
  const statement = model.statementOf(node), relation = model.relationOf(node), columns = new Map(); if (!statement?.tree || !relation) return undefined;
  const add = token => { if (token && !columns.has(model.key(token))) columns.set(model.key(token), model.textOf(token)); };
  model.walk(statement.tree, item => {
    if (item.kind === 'insert' && item.target === node) for (const column of item.columns ?? []) add(column.parts ? column.parts.at(-1) : column);
    else if ((item.kind === 'name' || item.kind === 'column') && item.parts?.length) { const said = model.resolve(item); if (['unknown', 'unsure'].includes(said.is) && ownerOf(model, item, said) === relation) add(item.parts.at(-1)); }
  });
  const first = model.tokens[statement.from], isUpper = first && model.textOf(first) === first.upper, word = text => isUpper ? text.toUpperCase() : text, names = columns.size ? [...columns.values()] : ['col'];
  const head = `${word('create table')} ${model.text.slice(node.parts[0].start, node.parts.at(-1).end)}\n(\n    `, at = statement.start;
  return { name: 'Create table definition', edits: [[at, at, `${head}${names.map(name => `${name} ${word('int not null')}`).join(',\n    ')}\n);\n\n`]], select: [at + head.length, at + head.length + names[0].length], isAlone: true };
}

/** What a name is called on the server: PostgreSQL makes it small where it has no quotes. */
const nameOf = (model, token) => model.isPostgres ? model.key(token) : token.value;
/** Add column: opens the window of the table with it. Only for a table of the data source, for of one that the text makes nothing is there yet. */
function columnFix(model, node, token, said) {
  const relation = ownerOf(model, node, said?.is === 'unknown' ? undefined : said), table = relation?.source === 'table' ? relation.table : undefined; if (!table || table.origin !== 'catalog' || table.kind !== 'table' || table.others?.length) return undefined;
  const parts = relation.node?.parts ?? [], schema = parts.length > 1 ? nameOf(model, parts.at(-2)) : undefined, name = nameOf(model, token); return { name: `Add column '${name}' to '${table.name}' table`, action: 'addObject', data: { kind: 'column', table: table.name, ...(schema && { schema }), name } };
}
/** Add table to data source: the window of a new table with the name. */
function newTable(model, node) { const { parts } = node, schema = parts.length > 1 ? nameOf(model, parts.at(-2)) : undefined; return { name: 'Add table to data source', action: 'addObject', data: { kind: 'table', ...(schema && { schema }), name: nameOf(model, parts.at(-1)) } }; }

module.exports = { columnFix, newTable, tableFix };
