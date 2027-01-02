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
    const now = read.get(id); if (!now) return { catalog: await kept(id), isKept: true };
    if (!now.catalog) { let timer; await Promise.race([now.asked, new Promise(resolve => { timer = setTimeout(resolve, wait); })]); clearTimeout(timer); }
    return now.catalog ? { catalog: now.catalog, isKept: !key } : { catalog: now.last ?? await kept(id), isKept: true, later: key && now.asked };
  }
  /**
   * What each data source that speaks a dialect of .idea/sqldialects.xml has, in the order of their names: [{ id, name, engine, catalogs, isWhole, isKept, later }], none for Generic SQL.
   * isWhole: nothing of it is missing. That can be told where a data source shows its schemas one by one, and of SQLite, which has no others. isKept: it is not connected, or its
   * answer did not come yet; `later` ends with that.
   */
  async function partsOf(dialect) {
    const engines = enginesOfDialect(dialect) ?? [], fitting = dataSources().filter(({ engine }) => engines.includes(engine)).sort((a, b) => a.name.localeCompare(b.name));
    return Promise.all(fitting.map(async ({ id, name, engine }) => {
      try {
        if (MYSQL.has(engine)) { const catalogs = await schemasOf(id); return { id, name, engine, catalogs, isWhole: catalogs.length > 0 && catalogs.length === sources.shown(id).length, isKept: !sources.record?.(id)?.db }; }
        const { catalog, ...state } = await catalogOf(id); return { id, name, engine, catalogs: [catalog].filter(Boolean), isWhole: Boolean(catalog) && engine === 'sqlite', ...state };
      } catch { return { id, name, engine, catalogs: [], isWhole: false, isKept: true }; }
    }));
  }
  return { partsOf,
    /** The same as [{ catalog, source }]. */
    ofDialect: async dialect => (await partsOf(dialect)).flatMap(({ name, catalogs }) => catalogs.map(catalog => ({ catalog, source: name })))
  };
}

const isRead = ({ coverage, complete }) => coverage ? coverage.tables === 'loaded' : complete !== false;
const columnsOf = table => (table.columns ?? []).map(column => typeof column === 'string' ? { name: column } : column), sameColumns = (a, b) => JSON.stringify(columnsOf(a).map(({ name, type }) => [name, type])) === JSON.stringify(columnsOf(b).map(({ name, type }) => [name, type]));
/**
 * All the parts of a dialect as one catalog, each table with its schema, for what asks for one name after the other. A table that two data sources have with other columns has those of both,
 * and counts as one of which not everything is known.
 */
function joinCatalogs(dialect, parts) {
  const own = dialectOf(dialect), isPlain = ['sqlite', 'sqlserver'].includes(own), found = new Map(), lists = { tables: [], views: [] }, routines = [], catalogs = parts.flatMap(part => part.catalogs);
  for (const catalog of catalogs) {
    const home = isPlain ? undefined : catalog.schema ?? catalog.database;
    for (const kind of ['tables', 'views']) for (const given of catalog[kind] ?? []) {
      const table = typeof given === 'string' ? { name: given } : given, schema = table.schema ?? home, key = JSON.stringify([schema, table.name]).toLowerCase(), before = found.get(key);
      if (!before) { const made = { ...table, ...schema && { schema } }; found.set(key, made); lists[kind].push(made); continue; }
      if (sameColumns(before, table)) continue; const names = new Set(columnsOf(before).map(({ name }) => name));
      Object.assign(before, { columns: [...columnsOf(before), ...columnsOf(table).filter(({ name }) => !names.has(name))], unread: true });
    }
    for (const routine of catalog.routines ?? []) if (typeof routine?.name === 'string') routines.push({ ...routine, ...(routine.schema ?? home) && { schema: routine.schema ?? home } });
  }
  const [first, ...others] = catalogs.map(({ sqlMode }) => sqlMode ?? []), sqlMode = (first ?? []).filter?.(mode => others.every(modes => modes.includes(mode))) ?? [];
  return { dialect: own, ...lists, routines, sqlMode, complete: parts.length > 0 && parts.every(part => part.isWhole && part.catalogs.every(isRead)) };
}

/**
 * The names of the SQL files of Database mode that belong to no data source: those of every data source of their dialect, as the completion offers them. now(document) tells at once what
 * was read last, { id, parts, catalog, isKept }, without `parts` before the first reading, and has it read again; read(document) waits for that. Both answer undefined for every other text.
 * onDidChange(tell): something else was read. ownFiles(document): what the DDL data sources know for one of their own files (ddl-sources.js). Such a file has the names of them alone, and
 * tells so with `isDdl`.
 */
function createFileNames({ names, dialectIdFor, hasSource, isDatabaseMode, ownFiles = () => undefined, pause = 1000 }) {
  const held = new Map(), listeners = new Set(), isFor = document => document?.uri?.scheme === 'file' && isDatabaseMode() && !hasSource(document);
  const isSame = (a, b) => a.length === b.length && a.every((part, at) => ['id', 'name', 'isWhole', 'isKept'].every(key => part[key] === b[at][key]) && part.catalogs.length === b[at].catalogs.length && part.catalogs.every((catalog, index) => catalog === b[at].catalogs[index]));
  const ownOf = id => { if (!held.has(id)) held.set(id, { at: 0 }); return held.get(id); };
  function refresh(id, own = ownOf(id)) {
    return own.asked ??= names.partsOf(id).then(parts => {
      for (const { later } of parts) void later?.then(() => refresh(id));
      if (own.state && isSame(own.state.parts, parts)) return false; own.state = { parts, catalog: joinCatalogs(id, parts), isKept: parts.some(part => part.isKept) }; return true;
    }).catch(() => false).then(isNew => { own.asked = undefined; own.at = Date.now(); if (isNew) for (const tell of listeners) tell(); });
  }
  const joined = new WeakMap();
  /** The same for a file of a DDL data source. */
  function stateOf({ id, parts, isDdl }) {
    if (!parts) return { id, isDdl }; const key = parts[0].catalogs; let own = joined.get(key); if (!own || own.id !== id || !isSame(own.parts, parts)) joined.set(key, own = { id, parts, catalog: joinCatalogs(id, parts) }); return { id, isDdl, isKept: false, parts, catalog: own.catalog };
  }
  return { isFor,
    now(document) { if (!isFor(document)) return undefined; const files = ownFiles(document); if (files) return stateOf(files); const id = dialectIdFor(document.uri), own = ownOf(id); if (Date.now() - own.at > pause) void refresh(id, own); return { id, ...own.state }; },
    async read(document) { if (!isFor(document)) return undefined; const files = ownFiles(document); if (files) { await files.reading; return stateOf(ownFiles(document) ?? files); } const id = dialectIdFor(document.uri); await refresh(id); return { id, ...ownOf(id).state }; },
    onDidChange(tell) { listeners.add(tell); return { dispose: () => listeners.delete(tell) }; }
  };
}

/**
 * For the completion: { dialect, known } of a file that belongs to no data source, undefined for every other text. In Java mode a file without a dialect
 * is completed as before, from the data source in front.
 */
function knownOfFiles({ dataSources, sources, live, names, dialectIdFor, hasSource, isDatabaseMode, ownFiles = () => undefined }) {
  return async (document, structures) => {
    if (document.uri.scheme !== 'file' || hasSource(document)) return undefined;
    const files = isDatabaseMode() ? ownFiles(document) : undefined;
    if (files?.id) { await files.reading; const { id: own, parts = [] } = ownFiles(document) ?? files; return { dialect: dialectOf(own), known: parts.flatMap(({ name, catalogs }) => catalogs.map(catalog => ({ catalog, source: name }))) }; }
    const id = dialectIdFor(document.uri); if (!id && !isDatabaseMode()) return undefined;
    names ??= createKnownNames({ dataSources, sources, live, kept: async source => structures?.read(source) });
    return { dialect: dialectOf(id), known: await names.ofDialect(id) };
  };
}

module.exports = { createFileNames, createKnownNames, joinCatalogs, knownOfFiles };
