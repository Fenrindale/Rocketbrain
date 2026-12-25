'use strict';

// Values with parts: records, collections, objects and rows. Their types come from a routine (TYPE … IS RECORD), from CREATE TYPE, or from a table.
// A shape says what a value is made of: { row: a relation with its fields } or { isCollection, element: the shape of what it holds, of: its type }.
// Where nothing is known there is no shape, and nobody may complain about a part of such a value.

const { SqlType } = require('./types');

const METHODS = new Set(['COUNT', 'FIRST', 'LAST', 'LIMIT', 'NEXT', 'PRIOR', 'EXISTS', 'EXTEND', 'TRIM', 'DELETE']);

class Composites {
  #model; #scopes; #rows = new Map(); #busy = new Set();
  /** scopes gives { variable, resolve, relation(props, read), defined(definitions) }. */
  constructor(model, scopes) { this.#model = model; this.#scopes = scopes; }

  /** The definition that a `type` node names: a type-definition or a create-type. Undefined for a type of the server, and for one that nobody defines. */
  definitionOf(type) {
    if (!type?.parts?.length || type.reference) return undefined; const { parts } = type, own = this.#scopes.variable(type, this.#model.key(parts.at(-1)), parts); return own?.kind === 'type-definition' ? own : this.#model.schema.typeNamed(parts);
  }

  /** The shape of the values of a type. One that leads back to itself has none. */
  ofType(type) { if (!type || this.#busy.has(type)) return undefined; this.#busy.add(type); try { return this.#shapeOf(type); } finally { this.#busy.delete(type); } }
  #shapeOf(type) {
    if (type.reference === 'ROWTYPE') return { row: this.#rowType(type) }; if (type.reference) return this.#ofReference(type); const definition = this.definitionOf(type), shape = definition ? this.ofDefinition(definition) : this.#ofTable(type);
    return type.array ? { isCollection: true, element: shape, of: type } : shape;
  }
  ofDefinition(definition) {
    switch (definition.what) {
      case 'RECORD': case 'OBJECT': return { row: this.#fields(definition) }; case 'SUBTYPE': case 'DOMAIN': return this.ofType(definition.base);
      case 'TABLE': case 'VARRAY': { if (definition.table) return { row: this.#fields(definition) }; const { of } = definition, composites = this; return of && { isCollection: true, get element() { return composites.ofType(of); }, of }; }
      default: return undefined;
    }
  }
  /** Every table of PostgreSQL is a type. */
  #ofTable(type) { const model = this.#model, table = model.isPostgres && model.schema.find(type.parts, type); return table ? { row: this.#scopes.relation({ node: type, source: 'row', table }, () => table) } : undefined; }
  #rowType(type) {
    const model = this.#model, cursor = this.#scopes.variable(type, model.key(type.parts.at(-1)), type.parts); if (cursor?.query) return this.#scopes.relation({ node: type, source: 'row' }, () => model.columnsOf(cursor.query));
    const table = model.schema.find(type.parts, type); return this.#scopes.relation({ node: type, source: 'row', table: table ?? undefined }, () => table ?? { columns: [], isOpen: true });
  }
  /** x%TYPE is what x is: a column or a variable. */
  #ofReference(type) { const found = this.referred(type); return found?.variable ? this.ofVariable(found.variable) : this.#ofColumn(found?.column); }
  /** What a %TYPE names: { variable } or { column, relation }; nothing where it is not known. */
  referred(type) {
    const model = this.#model, { parts } = type, variable = this.#scopes.variable(type, model.key(parts.at(-1)), parts); if (variable) return { variable }; if (parts.length < 2) return undefined;
    const table = model.schema.find(parts.slice(0, -1), type), column = table?.column(model.key(parts.at(-1))); if (column) return { column, relation: table };
    const record = !table && this.#scopes.variable(type, model.key(parts.at(-2)), parts.slice(0, -1)), field = record && this.ofVariable(record)?.row?.column(model.key(parts.at(-1))); return field ? { column: field } : table ? { relation: table } : undefined;
  }
  #ofColumn(column) { return column?.definition?.type ? this.ofType(column.definition.type) : column?.expression ? this.of(column.expression) : undefined; }
  #fields(definition) {
    let row = this.#rows.get(definition); if (row) return row; const { under } = definition;
    this.#rows.set(definition, row = this.#scopes.relation({ node: definition, source: 'row' }, () => { const own = this.#scopes.defined(definition.table?.columns ?? definition.fields ?? []), base = under && this.#model.schema.typeNamed(under.parts); return { columns: [...base ? this.#fields(base).columns : [], ...own.columns], isOpen: Boolean(definition.isBody) || Boolean(under && (!base || this.#fields(base).isOpen)) || !definition.fields && !definition.table }; })); return row;
  }

  /** The shape of what a variable, a parameter, a cursor or the variable of a loop holds. */
  ofVariable(definition) {
    const model = this.#model, row = read => ({ row: this.#scopes.relation({ node: definition, source: 'row' }, read) });
    switch (definition.kind) {
      case 'loop': { const { query, source, dynamic, items } = definition; if (query) return row(() => model.columnsOf(query)); if (items) return undefined; if (dynamic) return row(); const cursor = source?.parts && this.#scopes.variable(definition, model.key(source.parts.at(-1)), source.parts); return row(cursor?.query && (() => model.columnsOf(cursor.query))); }
      case 'cursor-definition': return definition.query && row(() => model.columnsOf(definition.query)); case 'create-type': return this.ofDefinition(definition); case 'type-definition': return undefined; case 'alias-definition': return this.of(definition.value); default:
    }
    const type = definition.type ?? definition.parent?.type; if (!type) return undefined; return this.ofType(type) ?? (this.#mayHaveParts(type) ? row() : undefined);
  }
  #mayHaveParts(type) { if (this.definitionOf(type)) return false; const known = this.#model.typeFrom(type); return !known || known.family === 'other' || known.family === 'row'; }

  /** The shape of the value of an expression. */
  of(node) {
    switch (node?.kind) {
      case 'paren': return this.of(node.value); case 'cast': return this.ofType(node.type); case 'index': { const shape = this.of(node.value); return shape?.isCollection ? shape.element : undefined; }
      case 'name': case 'field': case 'variable': case 'parameter': return this.ofFound(this.#scopes.resolve(node)); case 'call': return this.#ofCall(node); default: return undefined;
    }
  }
  ofFound(found) { return found.is === 'relation' ? { row: found.relation } : found.is === 'variable' && found.definition ? this.ofVariable(found.definition) : found.is === 'column' ? this.#ofColumn(found.column) : undefined; }
  /** rows(1) is an element of a collection, f(1) what a function gives, and pair(1, 2) a new object. */
  #ofCall(node) {
    if (node.of || !node.parts) return undefined; const model = this.#model, { parts } = node;
    if (model.dialect === 'oracle') { const found = this.#scopes.resolve({ kind: 'name', parts, parent: node, start: node.start, end: node.end }), shape = found.is === 'variable' || found.is === 'column' ? this.ofFound(found) : undefined; if (shape) return shape.isCollection && node.items?.length === 1 ? shape.element : undefined; }
    const routine = model.routineOf(node), returns = routine?.node?.returns; if (returns) return this.ofType(returns); if (routine) return undefined; const own = this.#scopes.variable(node, model.key(parts.at(-1)), parts), definition = own?.kind === 'type-definition' ? own : own ? undefined : model.schema.typeNamed(parts); return definition && this.ofDefinition(definition);
  }
  /** What TABLE (x) of Oracle gives: the fields of its objects, or one column. */
  rowsOf(node) {
    const shape = this.of(node); if (!shape?.isCollection) return undefined; const { element, of } = shape; if (element?.row) return element.row; const type = this.#model.typeFrom(of); if (element || !type || type.family === 'other') return undefined;
    return { type: new SqlType(type.name, type.family, { length: type.length, precision: type.precision, scale: type.scale }) };
  }
  /** Whether a word behind the point is one of those that every collection has. */
  isMethod(token) { return METHODS.has(token.upper) && !token.quoted; }
}

module.exports = { Composites };
