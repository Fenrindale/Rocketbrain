'use strict';

// What an SQL file that belongs to no data source can be completed with. DataGrip follows the dialect of the file and not the connections: the names
// of every data source that speaks it are offered, as they were read last, each with its schema and its data source. A file of Generic SQL gets none.

const { enginesOfDialect } = require('./attach-data-source-vscode');
const { dialectOf } = require('./syntax');

const MYSQL = new Set(['mysql', 'mariadb']), WAIT = 1500;

/**
 * `dataSources()` tells { id, name, engine } of each data source, `sources` holds the contents of those of MySQL and MariaDB (mysql-sources.js), `live`
 * is that of the other engines (live/live-consoles.js), and `kept(id)` answers with what a console of the data source was completed with last.
 */
function createKnownNames({ dataSources, sources, live = () => undefined, kept = async () => undefined, wait = WAIT }) {
  const read = new Map();
  /** All that a data source of MySQL or MariaDB shows: a catalog for each of its schemas that was read. */
  const schemasOf = async id => (await Promise.all(sources.shown(id).map(schema => sources.load(id, schema).catch(() => undefined)))).filter(Boolean);
  /** What a data source of another engine holds. It is asked where it is connected already, once for each state of it, and nobody waits long for that. */
  async function catalogOf(id) {
    const key = live()?.catalogKey(id), was = read.get(id);
    if (key && was?.key !== key) { const own = { key, last: was?.catalog ?? was?.last, asked: live().catalog(id).then(catalog => { own.catalog = catalog; }, () => {}) }; read.set(id, own); }
    const now = read.get(id); if (!now) return kept(id);
    if (!now.catalog) { let timer; await Promise.race([now.asked, new Promise(resolve => { timer = setTimeout(resolve, wait); })]); clearTimeout(timer); }
    return now.catalog ?? now.last ?? kept(id);
  }
  return {
    /** [{ catalog, source }] of the data sources that speak a dialect of .idea/sqldialects.xml, in the order of their names; none for Generic SQL. */
    async ofDialect(dialect) {
      const engines = enginesOfDialect(dialect) ?? [], fitting = dataSources().filter(({ engine }) => engines.includes(engine)).sort((a, b) => a.name.localeCompare(b.name));
      const found = await Promise.all(fitting.map(async ({ id, name, engine }) => {
        try { return (MYSQL.has(engine) ? await schemasOf(id) : [await catalogOf(id)]).filter(Boolean).map(catalog => ({ catalog, source: name })); } catch { return []; }
      }));
      return found.flat();
    }
  };
}

/**
 * For the completion: { dialect, known } of a file that belongs to no data source, undefined for every other text. In Java mode a file without a dialect
 * is completed as before, from the data source in front.
 */
function knownOfFiles({ dataSources, sources, live, dialectIdFor, hasSource, isDatabaseMode }) {
  let names;
  return async (document, structures) => {
    if (document.uri.scheme !== 'file' || hasSource(document)) return undefined;
    const id = dialectIdFor(document.uri); if (!id && !isDatabaseMode()) return undefined;
    names ??= createKnownNames({ dataSources, sources, live, kept: async source => structures?.read(source) });
    return { dialect: dialectOf(id), known: await names.ofDialect(id) };
  };
}

module.exports = { createKnownNames, knownOfFiles };
