'use strict';

// Calls of functions and procedures that nothing makes: neither the server itself, by the names of functions.json, nor the text, nor the catalog. Where something that nobody
// tells of could have made one, nothing is said.

const { pathOf } = require('./model/current');
const { isPartial } = require('./model/schema');

const LETTERS = { sqlite: 'L', mysql: 'M', mariadb: 'A', postgresql: 'P', oracle: 'O', sqlserver: 'S', h2: 'H' };
let lists;
/** The names, in small letters, that a server has itself. Undefined for one that has no list. */
function builtIn(dialect) {
  if (!lists) { lists = Object.fromEntries(Object.values(LETTERS).map(letter => [letter, new Set()])); for (const [letters, lines] of Object.entries(require('./functions.json').names)) for (const line of lines) for (const name of line.split(' ')) for (const letter of letters) lists[letter].add(name); }
  return lists[LETTERS[dialect]];
}
/** Whether a server has a function with the name of a token. In quotes the capitals count for some. */
function hasFunction(dialect, { value, quoted }) {
  const small = value.toLowerCase(), isExact = Boolean(quoted) && (dialect === 'postgresql' ? value !== small : (dialect === 'oracle' || dialect === 'h2') && value !== value.toUpperCase());
  return !isExact && (Boolean(builtIn(dialect)?.has(small)) || dialect === 'sqlite' && small.startsWith('pragma_'));
}

// Schemas and databases that every server has, and whose routines are in no list here.
const OF_SERVER = { mysql: /^(?:sys|mysql|information_schema|performance_schema)$/iu, postgresql: /^information_schema$/iu, sqlserver: /^(?:sys|information_schema)$/iu, oracle: /^(?:sys|system|public|mdsys|ctxsys|xdb)$/iu, h2: /^information_schema$/iu }; OF_SERVER.mariadb = OF_SERVER.mysql;
// The hundreds of procedures that SQL Server has. They have letters of one size; many of a user begin in the same way, as in sp_GetOrders.
const OF_MASTER = /^(?:(?:sp|xp)_(?:[a-z\d_]+|(?:MS|OA)\w+)|(?:SP|XP)_[A-Z\d_]+)$/u;
const MAKES = new Set('FUNCTION PROCEDURE PROC AGGREGATE ALIAS PACKAGE TYPE OPERATOR SYNONYM ROUTINE'.split(' ')), DROPS = /^(?:FUNCTION|PROCEDURE|ROUTINE|ALIAS)$/u;

const kept = new WeakMap();
// CREATE EVENT TRIGGER … EXECUTE FUNCTION x, CREATE CAST … WITH FUNCTION x and DROP FUNCTION x only name one.
const NAMES = new Set(['EXECUTE', 'WITH', 'DROP', 'ON']);
/** What a text makes in statements that nobody reads: { names: the keys, unread: those in statements that are not understood at all, with their schemas, isOpen: whether it loads an extension, which brings functions of its own }. */
function madeBeside(model) {
  let found = kept.get(model); if (found) return found; const names = new Set(), unread = new Set(), { tokens } = model; let isOpen = model.schema.isLoaded || model.dialect === 'sqlite' && model.all('call').some(({ parts }) => parts?.at(-1).upper === 'LOAD_EXTENSION');
  for (const { tree: own, from, to } of model.statements) {
    // SET se CREATE FUNCTION f …: one that is still being written takes in what follows it.
    const isLoose = own?.kind === 'other' || own?.kind === 'set-option', tree = isLoose && tokens.slice(from + 1, to).some(({ upper }) => upper === 'CREATE') ? undefined : own, first = tokens[from]?.upper, isAlter = first === 'ALTER'; if (tree && (tree.kind !== 'other' || first !== 'CREATE' && !isAlter)) continue;
    if (tree && !isAlter && tokens[from + 1]?.upper === 'EXTENSION') { isOpen = true; continue; }
    // One that is not understood may hold others that follow it. ALTER only gives a new name, RENAME TO x, but in SQL Server it writes the whole routine.
    for (let at = from + 1; at < (tree ? Math.min(to, from + 16) : to); at++) {
      const isRename = tokens[at].upper === 'TO' && tokens[at - 1].upper === 'RENAME'; if (tokens[at].kind !== 'word' || !isRename && (isAlter && tree && model.dialect !== 'sqlserver' || !MAKES.has(tokens[at].upper) || NAMES.has(tokens[at - 1].upper))) continue; let next = at + 1; while (next < to && tokens[next].kind === 'word' && ['IF', 'NOT', 'EXISTS', 'BODY'].includes(tokens[next].upper)) next++;
      const { parts } = next < to ? pathOf(tokens, next) : { parts: [] }; if (parts.length) names.add(model.key(parts.at(-1))); if (!tree) for (const part of parts) unread.add(model.key(part));
    }
  } found = { names, unread, isOpen }; kept.set(model, found); return found;
}

/**
 * What the catalog leaves open. 'all': without one only the text counts, and SQLite has no functions but its own. 'here': the routines of its own database are known. 'values': SQL Server finds
 * a function of a user in an expression only with its schema. Undefined: anybody may have made what is called.
 */
function knownOf({ catalog, dialect, isMysql }) { return !catalog || dialect === 'sqlite' ? 'all' : dialect === 'sqlserver' ? 'values' : isMysql && catalog.database && catalog.complete !== false && catalog.coverage?.routines === 'loaded' ? 'here' : undefined; }

/** The calls whose name nothing has: { token, what: 'function', 'procedure' or 'symbol' }. symbol: what stands before the name is not known. */
function* unknownRoutines(model) {
  const { dialect } = model, known = knownOf(model); if (!known || !builtIn(dialect)) return; const calls = new Calls(model, known);
  for (const node of model.all('call', 'call-statement', 'execute', 'drop')) {
    let found; switch (node.kind) {
      // Of several in one DROP the original says nothing in PostgreSQL.
      case 'drop': if (known !== 'values' && !node.ifExists && DROPS.test(node.what) && !(model.isPostgres && node.targets.length > 1)) for (const target of node.targets) if (target.parts && (found = calls.unknown(target, node.what === 'PROCEDURE' ? 'procedure' : 'function'))) yield found; break;
      case 'execute': if (known !== 'values' && node.target?.parts && (node.target.parts.length > 1 || !OF_MASTER.test(node.target.parts[0].value)) && (found = calls.unknown(node.target, 'procedure'))) yield found; break;
      // CALL p without parentheses. Where there is no catalog, the name is looked for like any other.
      case 'call-statement': if (known === 'here' && node.call.kind === 'name' && node.token?.upper === 'CALL' && (found = calls.unknown(node.call, 'procedure'))) yield found; break;
      default: if (calls.isPlain(node) && (found = calls.unknown(node, node.parent?.kind === 'call-statement' && dialect !== 'h2' ? 'procedure' : 'function'))) yield found;
    }
  }
}

/** Whether an unknown name may be a package, a routine or the synonym of one that a text makes where nobody reads it. what: what the name stands for. */
function mayBeMade(model, token, what) { const { names, unread } = madeBeside(model), key = model.key(token); return unread.has(key) || names.has(key) && !(what === 'table' || what === 'column'); }

/** Looks for what the calls of a text mean. Most mean a function of the server, so all else is only read when one does not. */
class Calls {
  #model; #known; #home; #ctes;
  constructor(model, known) { this.#model = model; this.#known = known; this.#home = model.catalog?.database === undefined ? undefined : model.keyOf(model.catalog.database); }

  /** Whether a call names a function of the text or the server at all. */
  isPlain(node) {
    const model = this.#model, { parts, parent } = node, isServer = model.dialect === 'sqlserver', isLite = model.dialect === 'sqlite', isCall = parent?.kind === 'call-statement', isSource = parent?.kind === 'table-function';
    if (!parts || node.of || parts[0].upper === '$PARTITION' || this.#known === 'values' && (parts.length > 1 || isSource)) return false;
    // {call p (1)} and {fn now ()} are for the driver, and EXEC of Oracle is a command of the console.
    if (isCall && (isServer || isLite || parent.token?.value === '{' || model.dialect === 'oracle' && !parent.token && model.statementOf(node).tree === parent)) return false; const word = model.tokenBefore(node); if (word?.upper === 'FN' && model.tokenBefore(word)?.value === '{') return false;
    // t (NOLOCK), and in SQLite a virtual table with arguments.
    return !(isSource && (isServer || isLite) && model.schema.find(parts, node) !== null);
  }
  /** What nothing has in the name of a call or another node with parts: { token, what }. */
  unknown(node, what) {
    const model = this.#model, { dialect, schema } = model, { parts } = node, name = parts.at(-1), found = { token: name, what }; if (parts.some(({ kind }) => kind === 'parameter' || kind === 'variable') || parts.length < 2 && this.#isOfServer(name)) return undefined;
    const beside = madeBeside(model); if (beside.isOpen || beside.names.has(model.key(name))) return undefined; if (this.#known === 'here') return this.#isHere(node) && !schema.routinesNamed(name).length ? found : undefined;
    if (this.#isMade(node)) return undefined; if (parts.length < 2) return this.#isValue(node) ? undefined : found;
    // What another database has nobody knows.
    if (model.catalog || dialect === 'sqlserver' && (parts.length > 2 || model.text.slice(parts[0].end, name.start).includes('..'))) return undefined; const before = parts.at(-2), key = model.key(before); if (OF_SERVER[dialect]?.test(before.value) || beside.names.has(key)) return undefined;
    if (model.isPostgres && key === 'pg_catalog') return hasFunction(dialect, name) ? undefined : found; const isKnownPart = parts => model.resolve(asName(node, parts)).is !== 'unknown';
    if (dialect === 'oracle' || dialect === 'mariadb') {
      const own = schema.packagesNamed(key), around = model.ancestor(node, 'package'), isInside = Boolean(around) && model.key(around.target.parts.at(-1)) === key;
      if (own.length) return parts.length > 3 ? undefined : !own.some(item => schema.seesPackage(node, item)) ? { token: parts[parts.length > 2 && schema.knowsSchema(parts.slice(0, 2)) ? 1 : 0], what: 'symbol' } : own.some(isPartial) || own.some(item => (!item.isBody || isInside) && declares(model, item, name)) || isKnownPart(parts) ? undefined : found;
    }
    // A method of a value, or what a package of the server has.
    if (schema.knowsSchema(parts)) return found; if ((dialect === 'oracle' || dialect === 'sqlserver') && (isKnownPart(parts) || isKnownPart(parts.slice(0, -1)) || schema.typeNamed(parts.slice(0, -1)))) return undefined; return schema.knowsSchema(parts.slice(0, 2)) ? undefined : { token: parts[0], what: 'symbol' };
  }
  /** A MySQL connection may lead to MariaDB, and the other way round. */
  #isOfServer(name) { const { dialect, isMysql, catalog } = this.#model; return hasFunction(dialect, name) || isMysql && Boolean(catalog) && hasFunction(dialect === 'mysql' ? 'mariadb' : 'mysql', name); }
  /** Whether a call goes to the database of the catalog. */
  #isHere(node) { const { parts } = node; return parts.length < 2 ? (this.#model.schema.pathAt(node)?.[0] ?? this.#home) === this.#home : parts.length < 3 && this.#model.key(parts[0]) === this.#home; }
  /** Whether the text or the catalog makes what is called. */
  #isMade(node) {
    const model = this.#model, { schema } = model, { parts } = node, name = parts.at(-1), type = schema.typeNamed(parts); if (schema.isHalfMade(name)) return true;
    // PostgreSQL makes functions for a range, and the name of any type turns one value into it.
    if (type && (model.dialect === 'oracle' || model.isPostgres && (type.what === 'RANGE' || node.items?.length === 1))) return true; return schema.routinesNamed(name).some(({ origin, node: made }) => origin !== 'file' || schema.means(node, made));
  }
  /** A cursor may stand there with its arguments. Oracle takes an element of a collection as it calls a function, x (1), and PostgreSQL a column of a row: name (t). */
  #isValue(node) {
    const model = this.#model, { parts } = node, own = model.variable(node, model.key(parts[0]), parts); if (own && (model.dialect === 'oracle' || own.kind === 'cursor-definition')) return true; if (model.dialect !== 'oracle' && !model.isPostgres) return false; const { is } = model.resolve(asName(node, parts)); if (model.isPostgres) return node.items?.length === 1 && is === 'column';
    this.#ctes ??= new Set(model.all('cte').map(({ name }) => model.key(name))); return ['column', 'relation', 'alias', 'ambiguous', 'type'].includes(is) || model.schema.find(parts, node) !== null || this.#ctes.has(model.key(parts[0]));
  }
}
/** The name of a call as if it stood there without its arguments. */
const asName = (node, parts) => ({ kind: 'name', parts, parent: node, start: parts[0].start, end: parts.at(-1).end });
/** Whether a package declares something with a name. */
const declares = (model, { declarations = [] }, name) => declarations.some(({ name: own, target }) => { const token = own ?? target?.parts?.at(-1); return token !== undefined && model.same(token, name); });

module.exports = { hasFunction, mayBeMade, unknownRoutines };
