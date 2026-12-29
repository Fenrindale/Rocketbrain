'use strict';

// The schemas of a data source beside the one that a console is in, for its completion: their names, and what those hold that the statement
// names or that a second Ctrl+Space asks for (docs/desktop-05010-sync-changes.md). Of MySQL and MariaDB it is what Database Explorer shows and
// read last, so nothing is asked of the server. Consoles of other engines ask over the connection that reads their own schema.

const WAIT = 1500, MOST_READ = 12;
/** What the engines keep for themselves. Nobody means those without writing their names, so the wide list leaves them out. */
const OF_THE_ENGINE = /^(?:information_schema|performance_schema|mysql|sys|system|pg_\w+|sys(?:cat|cs_\w+|fun|ibm|proc|stat)|nullid|sqlj|system_lobs)$/iu;

/** The names in front of a dot, in lower case. */
function namesBeforeDots(sql) {
  const found = new Set(), names = /`((?:[^`]|``)*)`\s*\.|"((?:[^"]|"")*)"\s*\.|\[([^\]]*)\]\s*\.|([\p{L}\p{N}_$]+)\s*\./gu;
  for (const [, tick, quoted, bracket, plain] of sql.matchAll(names)) found.add((tick?.replaceAll('``', '`') ?? quoted?.replaceAll('""', '"') ?? bracket ?? plain).toLowerCase());
  return found;
}

/**
 * `sources` holds the contents of MySQL and MariaDB (mysql-sources.js). `reader` asks for a console of another engine: key(document) changes with the
 * session and its objects, schemas(document) answers with names, schemaOf(document, name) with a catalog.
 */
function createOtherSchemas({ sources, reader, wait = WAIT }) {
  const read = new Map(); // By document: { key, names, catalogs }, each as it was asked for once.
  const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
  function shownOf(id) { try { return id ? sources?.shown(id) : undefined; } catch { return undefined; } }
  /** What there is of a promise after `most` ms. */
  const within = async (promise, most) => { let timer; const late = new Promise(resolve => { timer = setTimeout(resolve, most, { isLate: true }); }); try { return await Promise.race([promise.then(value => ({ value }), () => ({})), late]); } finally { clearTimeout(timer); } };
  function stateOf(document) {
    const key = reader?.key(document); if (!key) return undefined; const id = document.uri.toString(), was = read.get(id); if (was?.key === key) return was;
    const own = { key, names: undefined, catalogs: new Map() }; read.set(id, own); return own;
  }
  const wantedOf = (names, sql, isWide) => {
    const named = namesBeforeDots(sql), explicit = [], extra = [];
    for (const name of names) {
      if (named.has(String(name).toLowerCase())) explicit.push(name);
      else if (isWide && !OF_THE_ENGINE.test(name)) extra.push(name);
    }
    return [...explicit, ...extra].slice(0, MOST_READ);
  };
  return {
    /** { schemas, others, isLate }: the names of the other schemas, and the catalogs of those that are wanted. isLate: some are still to come. */
    async of(document, { id, current, sql, isWide = false, caseSensitive = false }) {
      const shown = shownOf(id), start = Date.now();
      const other = name => caseSensitive ? name !== current : !same(name, current);
      if (shown) {
        const schemas = shown.filter(other);
        const others = await Promise.all(wantedOf(schemas, sql, isWide).map(name => sources.load(id, name).catch(() => undefined)));
        return { schemas, others: others.filter(Boolean), isLate: false };
      }
      const state = stateOf(document); if (!state) return { schemas: [], others: [], isLate: false };
      // What failed is asked for again at the next list.
      state.names ??= Promise.resolve(reader.schemas(document)).catch(() => { state.names = undefined; return []; });
      const { value: names = [], isLate = false } = await within(state.names, wait);
      const schemas = names.filter(other);
      const asked = wantedOf(schemas, sql, isWide).map(name => { if (!state.catalogs.has(name)) state.catalogs.set(name, Promise.resolve(reader.schemaOf(document, name)).catch(() => { state.catalogs.delete(name); })); return state.catalogs.get(name); });
      const found = await Promise.all(asked.map(promise => within(promise, Math.max(0, wait - Date.now() + start))));
      return { schemas, others: found.map(({ value }) => value).filter(Boolean), isLate: isLate || found.some(item => item.isLate) };
    },
    forget(document) { read.delete(document.uri.toString()); }
  };
}

module.exports = { createOtherSchemas, namesBeforeDots };
