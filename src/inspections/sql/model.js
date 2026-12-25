'use strict';

// What an inspection can ask about a text: its statements with their trees, what each name in them means, and the types of its expressions.
// Everything is found when it is asked for and then kept, so a text that no inspection asks about costs nothing but the reading.
// The kinds of the nodes and what each of them holds are listed at the head of the files in src/db/syntax.

const { childrenOf, parseScript, walk } = require('../../db/syntax');
const { isAggregate } = require('./model/aggregates');
const { Schema } = require('./model/schema');
const { Scopes } = require('./model/scopes');
const { SqlType, typeFromNode, typeOf } = require('./model/types');
const { findUsages } = require('./model/usages');

const ROUTINES = new Set(['create-routine', 'create-trigger', 'package', 'do']);

const isSmall = name => /\p{Ll}/u.test(name);
/**
 * Whether a database of H2 has another rule than capitals for names without quotes, as DATABASE_TO_UPPER=FALSE and DATABASE_TO_LOWER=TRUE give it. No catalog tells it, but there are
 * tables with small letters then and none in capitals. Capitals and small letters count as the same there.
 */
function keepsCase(catalog) {
  if (!catalog) return false; const names = [...catalog.tables ?? [], ...catalog.views ?? []].map(({ name }) => name), schema = catalog.schema ?? catalog.database;
  return Boolean(schema) && isSmall(schema) || names.some(isSmall) && !names.some(name => !isSmall(name) && /\p{Lu}/u.test(name));
}

class SqlModel {
  #catalog; #kinds; #schema; #scopes; #usages; #isAnyCase; #types = new Map(); #busy = new Set(); #keys = new WeakMap();
  /**
   * catalog: what is known of the database, as src/db/sql-vscode.js hands it to analyzeSql; without one only the tables of the text count, as in the original.
   * ansiQuotes: "x" is a name in MySQL too. readOnly: the data source lets nothing be changed. read: what parseScript gave for this text.
   */
  constructor(text, { dialect, catalog, ansiQuotes, readOnly, read = parseScript(text, { dialect, ansiQuotes }) } = {}) {
    this.text = text; this.dialect = read.dialect; this.tokens = read.tokens; this.comments = read.comments; this.#catalog = catalog; this.isReadOnly = Boolean(readOnly);
    this.isMysql = this.dialect === 'mysql' || this.dialect === 'mariadb'; this.isPostgres = this.dialect === 'postgresql' || this.dialect === 'cockroach';
    /** { start, end, from, to, tree, batch }: tree is null where a part of the statement is not known; batch counts the GO lines of SQL Server before it. */
    this.statements = read.statements; let batch = 0, at = 0; for (const statement of this.statements) { for (; at < statement.from; at++) if (this.tokens[at].batch) batch++; statement.batch = batch; }
  }
  get catalog() { return this.#catalog; }
  get schema() { return this.#schema ??= new Schema(this); }
  get #names() { return this.#scopes ??= new Scopes(this); }

  // ---- Nodes

  /** All nodes of these kinds in the order of the text, those in routines too. Statements that are not understood have none. */
  all(...kinds) {
    if (!this.#kinds) { this.#kinds = new Map(); for (const { tree } of this.statements) if (tree) walk(tree, node => { const list = this.#kinds.get(node.kind); if (list) list.push(node); else this.#kinds.set(node.kind, [node]); }); }
    const lists = kinds.map(kind => this.#kinds.get(kind)).filter(Boolean); return lists.length < 2 ? lists[0] ?? [] : lists.flat().sort((a, b) => a.start - b.start || b.end - a.end);
  }
  walk(node, visit) { walk(node, visit); }
  childrenOf(node) { return childrenOf(node); }
  /** The nearest node of one of these kinds around a node. */
  ancestor(node, ...kinds) { for (let up = node.parent; up; up = up.parent) if (kinds.includes(up.kind)) return up; return undefined; }
  /** The outermost routine, trigger, package or DO around a node. */
  routineAround(node) { let found; for (let up = node.parent; up; up = up.parent) if (ROUTINES.has(up.kind)) found = up; return found; }
  statementOf(node) { let low = 0, high = this.statements.length - 1; while (low < high) { const middle = low + high + 1 >> 1; if (this.statements[middle].start <= node.start) low = middle; else high = middle - 1; } return this.statements[low]; }

  // ---- Text

  textOf(place) { return this.text.slice(place.start, place.end); }
  /** The number of the first token that ends behind an offset. */
  tokenAt(offset) { let low = 0, high = this.tokens.length; while (low < high) { const middle = low + high >> 1; if (this.tokens[middle].end <= offset) low = middle + 1; else high = middle; } return low; }
  /** The token before a place, and the one behind it. Those inside a body that PostgreSQL takes as a text are not among them. */
  tokenBefore(place) { return this.tokens[this.tokenAt(place.start) - 1]; }
  tokenAfter(place) { const at = this.tokenAt(place.end); return this.tokens[at]?.start < place.end ? this.tokens[at + 1] : this.tokens[at]; }
  commentsIn(from, to) { return this.comments.filter(comment => comment.start >= from && comment.end <= to); }
  /** Whether $IF of Oracle stands in a part of the text. All that it selects from is read, of which only one part counts. */
  hasBranches({ start, end }) {
    if (this.dialect !== 'oracle') return false; if (this.comments.some(comment => comment.isDirective && comment.start >= start && comment.end <= end)) return true;
    for (let at = this.tokenAt(start); this.tokens[at]?.end <= end; at++) if (this.tokens[at].value === '$' && this.tokens[at + 1]?.upper === 'IF') return true; return false;
  }

  // ---- Names

  /** A name as the dialect compares it. Two tokens mean the same name where their keys are equal. */
  key(token) { let found = this.#keys.get(token); if (found === undefined) this.#keys.set(token, found = this.#fold(token.value, token.kind === 'name' || token.kind === 'string')); return found; }
  /** The same for a name out of the catalog or one that is written here. */
  keyOf(name) { return this.#fold(name, true); }
  same(a, b) { return this.key(a) === this.key(b); }
  #fold(value, isExact) {
    switch (this.dialect) { case 'postgresql': case 'cockroach': return isExact ? value : value.toLowerCase(); case 'h2': return isExact && !(this.#isAnyCase ??= keepsCase(this.#catalog)) ? value : value.toUpperCase(); case 'oracle': case 'hsqldb': case 'derby': case 'firebird': return isExact ? value : value.toUpperCase(); default: return value.toLowerCase(); }
  }
  /**
   * What a node of the kinds name, column, table, star, variable, parameter, field and type stands for. `is` tells the sort of the answer:
   *   column { column, relation, variable, alias }: variable and alias are others with the same name that it hides
   *   alias { item }: a name of the select list      variable { definition }: the node that defines it; isOfSession: @x of MySQL      relation { relation }: a table, or a whole row
   *   routine { routine }      type { definition }      system: a pseudo column, a type or a word of the server      ambiguous { found: [{ column, relation }], and where they are columns of tables from, clause, isOuter: of a query around }      isOfResult: ORDER BY found the name among the columns of its query
   *   unknown { what: column, table, symbol, variable, cursor, type, part, relation }: nothing has this name; part is the number of the name that is not found
   *   unsure { relation }: it cannot be told, for example because the columns of `relation` are not known. No inspection may complain about it as about an unknown one.
   */
  resolve(node) { return this.#names.resolve(node); }
  /** The relation a table, a derived table or a function in a FROM clause gives: see Relation in model/scopes.js. */
  relationOf(node) { return this.#names.relationOf(node); }
  /** All relations of a FROM clause or a join. */
  relationsIn(node) { return this.#names.relationsIn(node); }
  /** { columns, isOpen } that a query gives, or a statement with RETURNING. */
  columnsOf(query) { return this.#names.columnsOf(query); }
  /** What a place sees, the nearest first: [{ relations, select, clause }]. */
  levels(node) { return this.#names.levels(node); }
  /** The definition of a variable, parameter or cursor with a key, as a place sees it. */
  variable(node, key) { return this.#names.variable(node, key); }
  labelOf(node) { return this.#names.labelOf(node); }
  /** The nodes that use what the text defines: a variable, parameter, cursor, field or column by the node that defines it, a select item, a cte, a routine. See model/usages.js. */
  usagesOf(definition) { return (this.#usages ??= findUsages(this)).get(definition) ?? []; }
  /** The routine that a call, a CALL or an EXEC starts, where the text or the catalog has just one with this name: { name, what, node, parameters, returns }. */
  routineOf(node) { const parts = node.kind === 'execute' ? node.target?.parts : node.kind === 'call-statement' ? node.call.parts : node.of ? undefined : node.parts; if (!parts) return undefined; const found = this.schema.routinesNamed(parts.at(-1)), own = found.filter(item => item.origin === 'file'); if (!own.length) return found.length === 1 ? found[0] : undefined;
    // In Oracle a routine is often declared first, in the head of its package, and written later.
    const whole = own.filter(({ node: made }) => made.body || made.isExternal || !made.isLocal); return own.length === 1 ? own[0] : whole.length === 1 && own.length === 2 ? whole[0] : undefined;
  }

  /** Whether a call makes one value of the rows of its group: SUM (a), but SUM (a) OVER (…) only withOver. In PostgreSQL one that the text makes counts, too. */
  isAggregate(node, withOver) { return isAggregate(node, this.dialect, withOver) || this.isPostgres && node.kind === 'call' && Boolean(node.parts) && (Boolean(withOver) || !node.over) && this.schema.makesAggregate(node); }

  // ---- Types

  /** The type of an expression, undefined where it cannot be told. See SqlType in model/types.js. */
  typeOf(node) { if (!node) return undefined; if (!this.#types.has(node)) { this.#types.set(node, undefined); this.#types.set(node, typeOf(this, node)); } return this.#types.get(node); }
  /** The type a `type` node writes, or the one it refers to: t.a%TYPE. */
  typeFrom(node) {
    if (!node || this.#busy.has(node)) return undefined; this.#busy.add(node);
    try {
      if (node.reference === 'TYPE') { const found = this.#names.composites.referred(node); return found?.variable ? this.typeOfVariable(found.variable) : found?.column?.type; } const found = typeFromNode(node, this.dialect); if (found?.family !== 'other') return found;
      // A domain or a subtype is what it is made of.
      const definition = this.#names.composites.definitionOf(node); return definition?.base && definition.what !== 'REF CURSOR' ? this.typeFrom(definition.base) : found;
    } finally { this.#busy.delete(node); }
  }
  /** What a type is made of: { row } with its fields as columns, { isCollection, element } or undefined. See model/composites.js. */
  shapeOf(node) { return node.kind === 'type' ? this.#names.composites.ofType(node) : this.#names.composites.of(node); }
  /** The type-definition or create-type node that a `type` node names. */
  typeDefinition(node) { return this.#names.composites.definitionOf(node); }
  typeOfVariable(definition) { if (definition?.kind === 'alias-definition') return this.typeOf(definition.value); if (definition?.kind === 'loop') return definition.items ? new SqlType('INTEGER') : undefined; return definition && this.typeFrom(definition.type ?? (definition.parent?.kind === 'declare' ? definition.parent.type : undefined)); }
}

module.exports = { SqlModel };
