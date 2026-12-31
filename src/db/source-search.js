'use strict';

// What Search Everywhere finds in the data sources of every engine (docs/desktop-05750-database-search.md): the names that Database Explorer holds of them,
// also of those that are not connected. Nothing here connects a data source or asks a server; that is left to opening what was found.

const { nameMatcher, byRank } = require('./name-match');

const NO_TEXT = '-- Connect the data source to see the definition.', GONE = 'This data source was removed or changed. Search again.';
const same = (one, other) => String(one).toLowerCase() === String(other).toLowerCase();

/**
 * `live` is createLiveConsoles, `mysql` holds the sources of MySQL and MariaDB (mysql-sources.js) and `front` tells the one that `database` works with. `sqliteTree` and `driverSearch` search theirs.
 * `definitions()` opens and reads the definitions of MySQL and MariaDB, and `ddl()` has the data sources that are made of SQL files (ddl-sources.js). Both are made later.
 */
function createSourceSearch({ live, database, sqliteTree, driverSearch, execute, trusted, contextOf = () => undefined, definitions = () => undefined, ddl = () => undefined }) {
  const mysql = () => database.sources;
  function mysqlRows() {
    const sources = mysql(); if (!sources?.records) return [];
    return sources.records().filter(record => record.profile?.name).map(record => ({ id: record.id, name: record.profile.name, ...(record.profile.provider === 'mariadb' ? { engine: 'mariadb', label: 'MariaDB' } : { engine: 'mysql', label: 'MySQL' }), isMysql: true, isConnected: sources.isConnected(record.id) }));
  }
  const isOpen = row => { try { return row.active() === true; } catch { return false; } };
  // The kind of database of a DDL data source is the dialect of its files.
  const ddlRows = () => (ddl()?.store.list() ?? []).map(source => ({ id: source.id, name: source.name, engine: 'ddl', label: source.dialect || 'Generic SQL', isDdl: true, isConnected: false }));
  /** All data sources by name. A SQLite file has no connection of its own, so it is always there. */
  function rows() {
    if (!trusted()) return [];
    return [...live.rows().map(row => ({ id: row.id, name: row.name, engine: row.engine, label: row.label, isConnected: isOpen(row) })), ...mysqlRows(), ...ddlRows()].sort((one, other) => one.name.localeCompare(other.name, undefined, { sensitivity: 'base' }));
  }
  /** For the lists of the window: the sources with their kind of database, and which one the editor in front belongs to. */
  function list() {
    const sources = rows().map(({ id, name, engine, label, isConnected }) => ({ id, name, engine, label, isConnected })), context = contextOf();
    return { sources, ...(context && sources.some(row => same(row.id, context)) && { context: sources.find(row => same(row.id, context)).id }) };
  }
  /** scope: 'all', 'connected', 'context' or the id of one source. `without`: the kinds of databases that are left out, by their labels. */
  function wantedOf(scope = 'all', without = []) {
    if (scope === 'all' && !without.length) return () => true;
    const one = scope === 'context' ? contextOf() : scope, isIn = row => scope === 'all' || (scope === 'connected' ? row.isConnected : one !== undefined && same(row.id, one));
    const ids = new Set(rows().filter(row => isIn(row) && !without.includes(row.label)).map(row => row.id)); return id => ids.has(id);
  }
  const isSearched = (id, scope, without) => id === undefined || wantedOf(scope, without)(id);
  /** The names in the schemas that a MySQL or MariaDB source shows, as they were read last. */
  async function searchMysql(match, wanted, isWanted) {
    const found = [], sources = mysql();
    for (const { id, name: source } of mysqlRows()) {
      if (!isWanted(id)) continue;
      const add = (name, kind, schema, more, places) => { const hit = typeof name === 'string' && wanted.has(kind) && match(name, places); if (hit) found.push({ name, kind, schema, source, ...hit, target: { mysql: true, profileId: id, name, kind, ...more } }); };
      const shown = sources.shown(id) ?? [];
      if (wanted.has('schema')) { const head = await sources.head(id).catch(() => undefined); for (const name of new Set([...shown, ...head?.names ?? []])) add(name, 'schema', '', { schema: name }, []); }
      for (const schema of shown) {
        const catalog = await sources.load(id, schema).catch(() => undefined); if (!trusted()) return []; if (!catalog) continue;
        for (const [kind, objects] of [['table', catalog.tables], ['view', catalog.views]]) for (const object of objects ?? []) {
          add(object.name, kind, schema, { schema }, [schema]);
          const within = `${schema}.${object.name}`, places = [schema, object.name], part = { schema, table: { name: object.name, kind } };
          if (wanted.has('column')) for (const { name } of object.columns ?? []) add(name, 'column', within, part, places);
          if (wanted.has('index')) for (const { name } of object.indexes ?? []) add(name, 'index', within, part, places);
          // A primary key and a unique index are constraints as well, as the server lists them.
          if (wanted.has('constraint')) for (const { name } of [...(object.indexes ?? []).filter(index => index.primaryKey || index.unique), ...object.foreignKeys ?? [], ...object.checks ?? []]) add(name, 'constraint', within, part, places);
        }
        for (const { name, type } of catalog.routines ?? []) add(name, /^procedure$/iu.test(type) ? 'procedure' : 'function', schema, { schema }, [schema]);
        for (const { name, table } of catalog.triggers ?? []) add(name, 'trigger', table ? `${schema}.${table}` : schema, { schema, ...(table && { table: { name: table, kind: 'table' } }) }, table ? [schema, table] : [schema]);
      }
    }
    return found;
  }
  /** What the files of the DDL data sources make: schemas, tables, views and columns. */
  async function searchDdl(match, wanted, isWanted) {
    const found = [], own = ddl(); if (!own || !['schema', 'table', 'view', 'column'].some(kind => wanted.has(kind))) return found;
    for (const source of own.store.list()) {
      if (!source.files.length || !isWanted(source.id)) continue;
      const outline = await own.tree.outline(source).catch(() => undefined); if (!trusted()) return [];
      const add = (name, kind, schema, places, at) => { const hit = at && wanted.has(kind) && match(name, places); if (hit) found.push({ name, kind, schema, source: source.name, ...hit, target: { ddl: true, profileId: source.id, kind, at: { file: at.file, offset: at.offset } } }); };
      for (const { name: schema, objects } of outline?.schemas ?? []) {
        add(schema, 'schema', source.name, [], objects.find(object => object.at)?.at);
        for (const object of objects) {
          add(object.name, /view/u.test(object.kind) ? 'view' : 'table', schema, [schema], object.at);
          if (wanted.has('column')) for (const column of object.columns ?? []) add(column.name, 'column', `${schema}.${object.name}`, [schema, object.name], column.at ?? object.at);
        }
      }
    }
    return found;
  }
  /** The best names of all data sources first. `kinds`: undefined for tables and views. `withMysql` is false where the caller asks the server of MySQL and MariaDB itself. */
  async function search({ term, kinds, scope, without, withMysql = false } = {}) {
    if (!trusted() || typeof term !== 'string' || !term.trim() || kinds?.length === 0) return [];
    const match = nameMatcher(term), wanted = new Set(kinds ?? ['table', 'view']), isWanted = wantedOf(scope, Array.isArray(without) ? without : []);
    const [files, drivers, servers, scripts] = await Promise.all([sqliteTree?.search(term, kinds, isWanted) ?? [], driverSearch.searchAll(term, kinds, isWanted), withMysql ? searchMysql(match, wanted, isWanted) : [], searchDdl(match, wanted, isWanted)]);
    if (!trusted()) return [];
    const sources = wanted.has('data-source') ? rows().filter(row => isWanted(row.id) && !row.isDdl && (withMysql || !row.isMysql)).flatMap(({ id, name }) => { const hit = match(name); return hit ? [{ name, kind: 'data-source', schema: '', source: '', ...hit, target: { profileId: id, dataSource: true } }] : []; }) : [];
    return byRank([...sources, ...files, ...drivers, ...servers, ...scripts]);
  }
  function rowOf({ profileId }) { if (!trusted() || !mysql()?.has(profileId)) throw Error(GONE); return mysql().record(profileId); }
  const objectOf = ({ schema, name, kind }) => ({ schema, name, kind });
  /** Opens what was found: the data of a table, and of the table of a part of it; the definition of a routine or a trigger; the console for a schema. */
  async function open(target) {
    if (target.ddl) return execute('rocketbrain.db.ddl.open', target.at);
    rowOf(target); const { profileId: sourceId, schema, name, kind, table } = target;
    if (kind === 'schema') return execute('rocketbrain.db.files.openDefaultConsole', { profileId: sourceId });
    if (['procedure', 'function', 'trigger'].includes(kind)) return definitions()?.open(objectOf(target), undefined, kind === 'trigger' ? table : undefined, { sourceId });
    const object = table ? { schema, ...table } : { schema, name, kind };
    return database.openMysqlObjectData({ name: object.name, schema, kind: object.kind }, undefined, { sourceId, ...(kind === 'column' && { column: name }) });
  }
  /** The text for the preview. A source without a connection stays as it is. */
  async function definitionText(target) {
    if (target.ddl) { const source = trusted() && ddl()?.store.find(target.profileId); return target.kind === 'schema' ? '-- A schema has no definition' : source && ddl().tree.textAt(source, target.at) || NO_TEXT; }
    if (target.kind === 'schema') return '-- A schema has no definition';
    try { if (!rowOf(target).db) return NO_TEXT; } catch (error) { return `-- ${error.message}`; }
    const object = target.table && target.kind !== 'trigger' ? { schema: target.schema, ...target.table } : objectOf(target);
    // The words of a server can hold a host or a login.
    try { return String(await definitions()?.text(object, { sourceId: target.profileId }) ?? NO_TEXT); } catch { return '-- The definition could not be read.'; }
  }
  return { list, search, open, definitionText, isSearched };
}

module.exports = { createSourceSearch };
