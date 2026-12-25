'use strict';

const NAMED = ['name', 'variable', 'parameter', 'field', 'table', 'column', 'type', 'star', 'call', 'argument', 'loop', 'update', 'delete'], VARIABLES = new Set(['variable-definition', 'parameter-definition', 'cursor-definition', 'exception-definition', 'alias-definition', 'loop']);

/**
 * Where a text uses what it defines: a Map from the definition to the nodes that mean it, in the order of the text. Definitions are the nodes of variables, parameters, cursors,
 * exceptions, fields, columns and types, a loop for its variable, the item of a select list, a cte, and a routine. The star uses all items of a query, but no column of a table.
 * As in the original a name also counts for the variables that it hides: those with the same name farther outside, and those that a column of the same name covers.
 */
function findUsages(model) {
  const found = new Map(), hidden = new Map(), put = (definition, node) => { const list = found.get(definition); if (!list) found.set(definition, [node]); else if (list.at(-1) !== node) list.push(node); };
  const add = (definition, node) => { if (!definition) return; put(definition, node); if (!VARIABLES.has(definition.kind) || !definition.parent) return; let others = hidden.get(definition); if (!others) hidden.set(definition, others = hiddenBy(model, definition)); for (const other of others) put(other, node); };
  const ofColumn = (column, node) => { if (!column) return; add(column.item, node); add(column.definition, node); };
  for (const node of model.all(...NAMED)) switch (node.kind) {
    case 'call': {
      // rows(1) of Oracle and cur(1): a value or a cursor, no function.
      const { parts } = node; if (!parts) break; const own = model.variable(node, model.key(parts.at(-1)), parts); if (own && (!model.isPostgres || own.kind === 'cursor-definition')) { add(own, node); break; } if (parts.length > 1) add(model.variable(node, model.key(parts[0])), node); add(model.routineOf(node)?.node, node); break;
    }
    // p => 1 names a parameter; the original finds it only in Oracle, and there only in the routines of a block or a package and in a routine that calls itself.
    case 'argument': if (model.dialect === 'oracle' && node.parent.kind === 'call' && node.parent.parts) for (const { parameters } of routinesAround(model, node.parent)) { const named = parameters.find(item => item.name && model.same(item.name, node.name)); if (named) put(named, node); } break;
    case 'update': case 'delete': if (node.current) add(model.variable(node, model.key(node.current)), node); break;
    // FOR row IN SELECT … of PL/pgSQL fills a variable that is declared before.
    case 'loop': if (model.isPostgres && node.variable && !((node.items || node.source) && node.type === 'FOR')) add(model.variable(node, model.key(node.variable)), node.variable); break;
    case 'star': if (node.parts.length) add(model.variable(node, model.key(node.parts[0])), node); for (const relation of node.parts.length ? [model.resolve(node).relation] : model.relationsIn(model.ancestor(node, 'select')?.from)) for (const { item } of relation?.columns ?? []) add(item, node); break;
    default: {
      const said = model.resolve(node), isOwn = isColumnOfChange(model, node, said); if (!isOwn) { add(said.definition, node); if (!said.variable || !isColumnFirst(model, node)) add(said.variable, node); } if (node.kind === 'table') { add(said.relation?.definition, node); add(said.relation?.cte, node); } add(said.item, node); ofColumn(said.column, node); add(said.routine?.node, node); for (const { column } of said.is === 'ambiguous' ? said.found : []) ofColumn(column, node);
      // The original also takes the name of a table and what stands before a column for a variable, where there is one, and a column that the changed table of a MERGE lacks.
      const { parts } = node; if (parts && (node.kind === 'table' ? parts.length === 1 && !node.parent.kind.startsWith('create-') : node.kind === 'column' ? parts.length === 1 && !said.column && model.ancestor(node, 'merge-branch') : parts.length > 1)) add(model.variable(node, model.key(parts[0])), node);
      // A part of a record uses the record, and cur%ROWTYPE the cursor.
      if (node.parts && node.kind !== 'column' && said.relation?.name === undefined) for (let count = 1; count < node.parts.length + (node.reference ? 1 : 0); count++) { const parts = node.parts.slice(0, count), own = model.variable(node, model.key(parts.at(-1)), parts); if (own) { add(own, node); break; } }
    }
  }
  return found;
}
/**
 * Whether a name is a column of the table that an INSERT, UPDATE or MERGE changes. The original looks for no variable behind such a column, as it does behind those of a query or a DELETE.
 * RETURNING and ON CONFLICT see that table first, even for the targets behind INTO.
 */
function isColumnOfChange(model, node, said) {
  if (node.kind !== 'name' || node.parts.length > 1) return false; const has = tables => model.relationsIn(tables).some(relation => relation.column(model.key(node.parts[0]))), clause = model.ancestor(node, 'returning', 'conflict'); if (clause?.parent?.target && has(clause.parent.target)) return true;
  const relations = said.is === 'ambiguous' ? said.found.map(({ relation }) => relation) : said.column ? [said.relation] : []; return relations.length > 0 && relations.every(relation => {
    const change = relation?.node && model.ancestor(relation.node, 'select', 'insert', 'update', 'merge', 'delete'); if (change?.kind !== 'update') return change?.kind === 'insert' || change?.kind === 'merge';
    const { target, from } = change, isInside = place => place.start >= target.start && place.end <= target.end; return isInside(relation.node) && !isInside(node) && !(from && has(from));
  });
}
/** The routines with the name of a call that the text makes around it, in the same package or block: all forms of them. Of others the original takes only the routine that calls itself. */
function routinesAround(model, call) {
  const before = call.parts.length > 1 ? model.key(call.parts.at(-2)) : undefined, isInside = node => node.start <= call.start && call.end <= node.end;
  const all = model.schema.routinesNamed(call.parts.at(-1)).filter(({ origin }) => origin === 'file').map(({ node }) => node), isAlone = all.filter(node => !node.parent).length === 1;
  return all.filter(node => node.parameters && isInside(node.parent ?? node) && (node.parent ? before === undefined || node.parent.kind === 'package' && model.key(node.parent.target.parts.at(-1)) === before : isAlone));
}
/** #variable_conflict use_column of PL/pgSQL: a name that could be both is no variable. */
function isColumnFirst(model, node) { const token = model.isPostgres && model.ancestor(node, 'create-routine')?.body?.token; return Boolean(token) && /^\s*#variable_conflict\s+use_column\b/imu.test(token.value); }
/** The variables of the blocks and routines farther outside with the name of a variable. */
function hiddenBy(model, definition) {
  const name = definition.kind === 'loop' ? definition.variable : definition.name, found = []; if (!name) return found; const key = model.key(name);
  for (let at = definition.kind === 'loop' ? definition : definition.parent; at; at = at.parent) { const other = model.variable(at, key); if (other && other !== definition && !found.includes(other)) found.push(other); } return found;
}

module.exports = { findUsages };
