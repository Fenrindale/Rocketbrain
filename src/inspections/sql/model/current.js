'use strict';

// Where a statement looks for a name without a schema: what USE, SET search_path, ALTER DATABASE … SET search_path, SET SCHEMA and ALTER SESSION SET CURRENT_SCHEMA before
// it say, and the schema of the routine it stands in. As in the original such a statement counts for all that stands behind it, whatever happens to its transaction.

const isName = token => token?.kind === 'word' || token?.kind === 'name' || token?.kind === 'string';
/** The names of a.b.c from a token on, and the number of the token behind them. */
function pathOf(tokens, at) { const parts = []; for (; isName(tokens[at]); at += 2) { parts.push(tokens[at]); if (tokens[at + 1]?.value !== '.') { at++; break; } } return { parts, at }; }

class Current {
  #model; #schemas = []; #databases = []; #ofRoutine = new Map();
  constructor(model) {
    this.#model = model; const isServer = model.dialect === 'sqlserver';
    for (const { tree, from, to, start } of model.statements) {
      if (tree?.kind === 'use') { if (isServer) this.#databases.push({ start, key: model.key(tree.name) }); else if (model.dialect !== 'h2') this.#schemas.push({ start, keys: [model.key(tree.name)] }); }
      else if (tree?.kind === 'set-option' || tree?.kind === 'other' && tree.word === 'ALTER') { const keys = this.#told(model.tokens.slice(from, Math.min(to, from + 60)), tree.kind); if (keys !== undefined) this.#schemas.push({ start, keys: keys || undefined }); }
    }
  }
  /** The schemas a statement sets: their keys, null for the usual ones, undefined where it sets something else. */
  #told(words, kind) {
    const is = (at, ...names) => words[at]?.kind === 'word' && names.includes(words[at].upper), { dialect, isPostgres } = this.#model; let at;
    // ALTER DATABASE shop SET search_path and ALTER SYSTEM SET search_path count for the original, too, but not ALTER ROLE and set_config ('search_path', …).
    if (kind === 'other') {
      if (dialect === 'oracle' && is(1, 'SESSION')) at = words.findIndex((token, index) => is(index, 'CURRENT_SCHEMA')); else if (isPostgres && is(1, 'DATABASE', 'SYSTEM')) at = is(1, 'DATABASE') ? 4 : 3; else return undefined; if (isPostgres && !(is(at - 1, 'SET') && is(at, 'SEARCH_PATH'))) return undefined;
    }
    else { at = is(1, 'LOCAL', 'SESSION') ? 2 : 1; if (!(isPostgres && is(at, 'SEARCH_PATH', 'SCHEMA') || ['h2', 'hsqldb', 'derby'].includes(dialect) && is(at, 'SCHEMA', 'SCHEMA_SEARCH_PATH') || dialect === 'duckdb' && is(at, 'SCHEMA', 'SEARCH_PATH'))) return undefined; }
    if (at < 1) return undefined; const isPath = /PATH$/u.test(words[at].upper); at++; if (words[at]?.value === '=' || is(at, 'TO')) at++; if (is(at, 'DEFAULT')) return null;
    // SET search_path FROM CURRENT: the one that counts already.
    if (is(at, 'FROM')) return undefined; const keys = [];
    for (; isName(words[at]); at += 2) { if (words[at].value !== '$user') keys.push(this.#model.key(words[at])); if (!isPath || words[at + 1]?.value !== ',') break; } return keys.length ? keys : undefined;
  }
  #last(list, node) { let low = 0, high = list.length; while (low < high) { const middle = low + high >> 1; if (list[middle].start <= node.start) low = middle + 1; else high = middle; } return list[low - 1]; }
  /** The key of the schema of the routine, the package or the table that a place belongs to. The original does not do so for the query of a view. */
  #owner(node) {
    const model = this.#model; let owner = model.routineAround(node); for (let child = node, up = node.parent; up && !owner; child = up, up = up.parent) if (up.kind === 'create-table' && child !== up.query || up.kind === 'alter-table') owner = up; const parts = owner?.target?.parts; return parts?.length > 1 ? model.key(parts.at(-2)) : undefined;
  }
  /** CREATE FUNCTION … SET search_path = a, b */
  #option(node) {
    const model = this.#model, routine = model.isPostgres ? model.ancestor(node, 'create-routine') : undefined; if (!routine) return undefined; if (this.#ofRoutine.has(routine)) return this.#ofRoutine.get(routine);
    const { from, to } = model.statementOf(routine), at = model.tokens.findIndex((token, index) => index >= from && index < to && token.upper === 'SET' && model.tokens[index + 1]?.upper === 'SEARCH_PATH'), keys = at < 0 ? undefined : this.#told(model.tokens.slice(at, Math.min(to, at + 60)), 'set-option'); this.#ofRoutine.set(routine, keys ?? undefined); return keys ?? undefined;
  }
  /** The keys of the schemas a place looks in, the first one first. Undefined where nobody told any. */
  schemasAt(node) { const own = this.#owner(node), told = this.#option(node) ?? this.#last(this.#schemas, node)?.keys; return own === undefined ? told : [own, ...told ?? [this.#model.schema.defaultSchema]]; }
  /**
   * The schemas in which a call looks for its routine. A function of PostgreSQL looks where everybody does or where its own SET search_path says, that of the others first in its own schema.
   */
  pathAt(node) {
    if (!this.#model.isPostgres) return this.schemasAt(node); const routine = node.kind === 'create-routine' ? undefined : this.#model.ancestor(node, 'create-routine'); if (!routine) return this.schemasAt({ start: node.start });
    const all = this.schemasAt(node); return routine.target?.parts.length > 1 ? all?.slice(1) : all;
  }
  /** SQL Server: the key of the database that the last USE names. */
  databaseAt(node) { return this.#last(this.#databases, node)?.key; }
  /** Whether a USE or the like names a schema. */
  names(key) { return this.#schemas.some(({ keys }) => keys?.includes(key)); }
}

module.exports = { Current, isName, pathOf };
