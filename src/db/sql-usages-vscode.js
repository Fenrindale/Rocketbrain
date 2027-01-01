'use strict';

// Find Usages and Show Usages of SQL for the desktop app: from the caret of a SQL editor and from the tables, views and columns of
// Database Explorer (docs/desktop-04580-sql-find-usages.md), and of routines, triggers, indexes, foreign keys and schemas
// (docs/desktop-05480-object-usages.md), also inside what a PostgreSQL database keeps (docs/desktop-05690-stored-definitions.md) and the other engines behind a driver
// (docs/desktop-05830-engine-definitions.md). The names are looked up in what the data source holds; no statement runs.

const fs = require('node:fs/promises');
const { randomUUID } = require('node:crypto');
const { createDocumentCatalogs } = require('./document-catalog');
const { catalogLookup, sqlReferences, usageTarget, usagesIn, isLocal } = require('./sql-usages');
const { KINDS, objectLookup } = require('./sql-object-usages');
const { engineDefinitions, mysqlDefinitions, postgresqlDefinitions, sqliteDefinitions } = require('./stored-definitions');
const { isDefined, readsTexts } = require('./engine-definitions');
const { readOutline } = require('./sqlite-profile-tree');
const { targetOf } = require('./tree-objects');
const { parseSql, LIMITS } = require('./sql-tree');
const { namePlace, treePlace, upwards } = require('./tree-place');
const { namedSource, sourceIdOfRow } = require('./row-action');
const { connectedProfile, isSourceRow, rowSource } = require('./row-source');
const { unreadTables, withColumns } = require('./named-columns');
const { findSqlFiles } = require('../inspections/sql-files');
const { onLines } = require('../vcs/search-scopes');

const SAVED = 'rocketbrain.sql.findUsagesOptions', PROJECT = Object.freeze({ id: 'project', label: 'Project Files' }), ALL = 'All Places';
const EXCLUDE = '**/{.git,.idea,.gradle,node_modules,target,build,out,dist,.vscode-test}/**', MAX_FILES = 2000, KEPT = 20;
const CAPTIONS = { table: 'Table', view: 'View', column: 'Column', alias: 'Alias', output: 'Alias', query: 'Common Table Expression', new: 'View', schema: 'Schema', procedure: 'Routine', function: 'Routine', trigger: 'Trigger', index: 'Index', source: 'Data source' };
const ICONS = { table: 'table', view: 'eye', column: 'symbol-field', alias: 'symbol-variable', output: 'symbol-variable', query: 'symbol-variable', new: 'eye', schema: 'symbol-namespace', procedure: 'symbol-function', function: 'symbol-function', trigger: 'zap', index: 'list-ordered', package: 'package', source: 'database' };
// What the data source itself keeps, by the kind of the object that names the target.
const SCHEME = 'rocketbrain-usage-source', STORED = { view: 'Usage in Views', procedure: 'Usage in Routines', function: 'Usage in Routines', package: 'Usage in Routines', trigger: 'Usage in Triggers', table: 'Usage in Database Schema' }, MOST_TEXTS = 1000, ROWS = 5000;
const CONSOLE_USE = 'Usage in Database Consoles', NOWHERE = ['Cannot search for usages from this location.', 'Place the caret on the element to find usages for and try again.'];
const lower = value => String(value).toLowerCase();
const tableTarget = table => ({ key: lower(`table:${table.schema}\0${table.name}`), kind: table.kind, schema: table.schema, name: table.name });
/** The routines that the driver only names, where the texts that call them can be read. */
const routinePlace = row => { const own = namePlace(row); return own?.place === 'routine' && isDefined(own.engine, 'routines') ? { ...own, family: 'jdbc' } : undefined; };
const labelOf = row => typeof row?.label === 'string' ? row.label : row?.label?.label;

/** The line and the column of places of a text, counted from 1. */
function placeReader(text) {
  const starts = [0]; for (const match of text.matchAll(/\r\n|\n|\r/gu)) starts.push(match.index + match[0].length);
  return offset => { let low = 0, high = starts.length - 1; while (low < high) { const middle = (low + high + 1) >> 1; if (starts[middle] <= offset) low = middle; else high = middle - 1; } return { line: low + 1, column: offset - starts[low] + 1 }; };
}

/** `database`: the API of database-workbench.js, `live()`: the live data sources, `sources`: src/db/mysql-sources.js. */
function registerSqlUsages(vscode, { context, database, live, sources }) {
  const documents = createDocumentCatalogs({ sources, editorSource: database.editorSource, isOwn: database.isProfileSql, catalogSnapshot: () => database.catalogSnapshot?.(), onDidChangeDatabase: database.onDidChangeDatabase });
  const kept = new Map(), catalogs = new Map(), disposables = [documents];
  let next = 0, memory;
  // The definitions that the results show. The oldest ones go first.
  const texts = new Map(), changes = vscode.EventEmitter && new vscode.EventEmitter();
  if (vscode.workspace.registerTextDocumentContentProvider) disposables.push(vscode.workspace.registerTextDocumentContentProvider(SCHEME, { provideTextDocumentContent: uri => texts.get(uri.toString()) ?? '', ...changes && { onDidChange: changes.event } }));
  if (changes) disposables.push(changes);
  const execute = (command, ...values) => vscode.commands.executeCommand(command, ...values);
  const trusted = () => { if (!vscode.workspace.isTrusted) throw Error('Trust this workspace before finding usages.'); };
  const saved = () => memory ??= context.globalState.get(SAVED) ?? {};
  const remember = value => { memory = { ...saved(), ...value }; return context.globalState.update(SAVED, memory); };

  // What a data source holds is read once for each state of it.
  async function catalogOnce(key, read) {
    const before = catalogs.get(key.id); if (before?.key === key.key) return before.catalog;
    const reading = { key: key.key, catalog: Promise.resolve(read()) }; catalogs.set(key.id, reading);
    try { return await reading.catalog; } catch (error) { if (catalogs.get(key.id) === reading) catalogs.delete(key.id); throw error; }
  }
  /** The same with the columns of the tables that a text names, which the catalog of a very large source comes without. */
  async function catalogWith(text, key, read, columnsOf) {
    const catalog = await catalogOnce(key, read), missing = unreadTables(catalog, text).slice(0, 100);
    if (!missing.length) return catalog;
    const columns = await columnsOf(missing).catch(() => undefined);
    if (!columns) return catalog;
    const whole = withColumns(catalog, columns);
    if (catalogs.get(key.id)?.key === key.key) catalogs.set(key.id, { key: key.key, catalog: whole });
    return whole;
  }
  /**
   * What the data source of a console or an attached file holds. A session sees what its statements made, so it is asked itself. Where it does not
   * answer, and without one, it is what was read of the source last.
   */
  async function ownCatalog(document) {
    const own = documents.sourceOf(document), isKept = own?.isKnown === true, key = isKept && own.schema === undefined ? undefined : database.profileCatalog.key(document);
    if (key) try {
      return await catalogWith(document.getText(), { id: document.uri.toString(), key }, () => database.profileCatalog.read(document), names => database.profileCatalog.columnsOf(document, names));
    } catch (error) { if (!isKept) throw error; }
    return isKept ? documents.load(document) : undefined;
  }
  /** The data source of an editor and what it holds: { id?, name, catalog?, dialect }. */
  async function sourceOfDocument(document) {
    let own; try { own = database.describeEditorFile?.(document.uri); } catch { own = undefined; }
    const id = own?.profileId ?? database.consoleSourceOf?.(document.uri), dialect = database.liveConsoleDialect?.(document);
    if (id) {
      const catalog = await ownCatalog(document);
      const wide = catalog && sources?.has(id) ? await sourceOfSchema(id, catalog.database, catalog) : undefined, item = live()?.find?.(id);
      return { ...wide, id, name: own?.label ?? '', catalog, dialect: catalog?.dialect ?? dialect ?? 'mysql', ...item?.engine === 'sqlite' && { seed: await sqliteSeed(item) } };
    }
    // A file without a data source of its own is read with the one Database Explorer shows, as its completion and its checks are.
    const catalog = documents.front();
    return { name: database.activeConnectionProfile?.()?.name ?? '', catalog, dialect: catalog?.dialect ?? 'mysql' };
  }
  /**
   * What was read last of a saved MySQL or MariaDB source, for a row in one of its schemas: { id, name, catalog, catalogs, dialect, schemas, homeOf, lookupWith }. Nothing is connected for
   * it. homeOf(uri) is the schema that a name alone belongs to in a text: that of its console, or the default one. lookupWith(home) finds a name with a schema there and nowhere else.
   * `own` is what the session of a console sees of its schema.
   */
  async function sourceOfSchema(id, schema, own) {
    const { profile, database: open } = sources.record(id), standard = open ?? profile?.database, all = new Map();
    for (const name of new Set([schema, standard, ...sources.shown(id)])) { const found = name === undefined ? undefined : own && lower(own.database) === lower(name) ? own : await sources.load(id, name); if (found) all.set(lower(name), found); }
    const catalog = own ?? await sources.load(id, schema); if (!catalog) return undefined;
    const lookups = new Map([...all].map(([name, found]) => [name, catalogLookup(found)]));
    const homeOf = uri => uri === undefined ? schema : documents.sourceOf({ uri })?.schema ?? standard;
    const lookupWith = home => Object.assign(parts => lookups.get(lower(parts.length > 1 ? parts[parts.length - 2].value : home))?.(parts), { has: name => [...lookups.values()].some(lookup => lookup.has(name)) });
    return { id, name: profile?.name ?? '', catalog, catalogs: [...all.values()], dialect: catalog.dialect ?? 'mysql', schemas: [...all.values()].map(found => found.database), homeOf, lookupWith };
  }
  /** The indexes and triggers of a SQLite file, which its catalog comes without. */
  const outlines = new Map();
  async function sqliteSeed(item) {
    const key = live().catalogKey?.(item.id), before = outlines.get(item.id); if (key !== undefined && before?.key === key) return before.seed;
    const outline = await readOutline(item.route().file).catch(() => undefined), objects = outline?.schemas[0]?.objects ?? [];
    const seed = [{ dialect: 'sqlite', database: 'main', tables: objects.map(({ name, indexes }) => ({ name, indexes })), triggers: objects.flatMap(({ name, triggers }) => triggers.map(trigger => ({ name: trigger.name, table: name }))) }];
    if (outline && key !== undefined) outlines.set(item.id, { key, seed });
    return seed;
  }
  /** A schema, a routine, an index or a trigger with its data source, and for a foreign key the table it refers to, as in the original. */
  async function objectOfRow(row, { place, family }) {
    const what = row.kind === 'source-name' ? { name: row.element.name, kind: row.element.type?.toLowerCase(), schema: labelOf([...upwards(row)].find(at => at.kind === 'source-schema')) } : targetOf(row), item = live()?.ofNode(row), isSaved = !item && sources && family === 'mysql' && namedSource(row) !== undefined; if (!item && !isSaved) return undefined;
    const schema = place === 'schema' ? what.name : what.schema;
    const source = isSaved ? await sourceOfSchema(sourceIdOfRow(sources, row), schema) : { id: item.id, name: item.name, catalog: await live().catalog(item.id), dialect: item.dialect, ...item.engine === 'sqlite' && { seed: await sqliteSeed(item) } };
    if (!source) return undefined;
    if (place === 'foreignKey') {
      const { table, schema: other } = row.element, kept = [...upwards(row)].find(at => at.table)?.table.foreignKeys?.find(link => link.name === row.element.name);
      const named = [{ value: table }], { lookup } = optionsOf(source), found = lookup([{ value: other ?? kept?.referencedSchema ?? schema ?? '' }, ...named]) ?? lookup(named);
      return found && { source, target: tableTarget(found) };
    }
    if (!what.name) return undefined;
    // The row itself says that there is such an object, also where the catalog of its engine tells nothing of its kind.
    const own = { dialect: source.dialect, database: schema ?? '', ...place === 'index' && { tables: [{ name: what.table, schema, indexes: [{ name: what.name }] }] }, ...place === 'routine' && { routines: [{ name: what.name, type: what.kind }] }, ...place === 'trigger' && { triggers: [{ name: what.name, table: what.table }] } };
    const objects = objectLookup([own], own.database), parts = [{ value: what.name }];
    const target = place === 'schema' ? objects.schema(what.name) : place === 'index' ? objects.index(parts, { schema: own.database, name: what.table }) : objects[place](parts, place === 'routine' ? what.kind === 'procedure' ? 'procedure' : 'function' : undefined);
    return target && { source: { ...source, seed: [...source.seed ?? [], own] }, target };
  }
  /** What a row of Database Explorer stands for, with its data source. */
  async function sourceOfRow(row) {
    if (isSourceRow(row)) { const own = live()?.ofNode(row) ?? rowSource(row); return own?.id === undefined ? undefined : { source: { id: own.id, name: own.name ?? labelOf(row) }, target: { key: lower(`source:${own.id}`), kind: 'source', name: own.name ?? labelOf(row) } }; }
    const place = treePlace(row) ?? routinePlace(row), rows = [...upwards(row)]; if (!place) return undefined;
    if (['schema', 'routine', 'index', 'trigger', 'foreignKey'].includes(place.place)) return objectOfRow(row, place);
    const object = rows.find(at => at.table || at.objectTarget || at.kind === 'catalogObject'), own = object?.objectTarget?.object ?? object?.object ?? object?.table;
    if (!own?.name) return undefined;
    const column = place.place === 'column' ? row.column?.name ?? labelOf(row) : undefined, item = live()?.ofNode(row);
    if (!item && (place.family !== 'mysql' || !rowSource(row)?.id && !database.activeConnectionProfile?.())) return undefined;
    const saved = !item && sources && namedSource(row) !== undefined, wanted = rows.find(at => at.schemaName)?.schemaName;
    const known = saved ? await sourceOfSchema(sourceIdOfRow(sources, row), wanted ?? own.schema) : undefined; if (saved && !known) return undefined;
    // Without the saved sources only the connection Database Explorer has is known.
    const source = item ?? known ?? connectedProfile(database, rowSource(row));
    const catalog = known ? known.catalog : item ? await catalogWith(`"${own.name.replaceAll('"', '""')}"`, { id: item.id, key: live().catalogKey(item.id) ?? '' }, () => live().catalog(item.id), names => live().columnsOf(item.id, names)) : database.liveCatalogSnapshot?.();
    if (!catalog) return undefined;
    // The catalog holds one schema: a table of another one is not taken for the table that has its name there.
    const schema = !item && wanted || own.schema || own.catalog, lookup = catalogLookup(catalog);
    const table = lookup([...schema ? [{ value: schema }] : [], { value: own.name }]) ?? (item ? lookup([{ value: own.name }]) : undefined);
    if (!table) return undefined;
    const named = column === undefined ? undefined : table.columns.find(name => name.toLowerCase() === column.toLowerCase()); if (column !== undefined && named === undefined) return undefined;
    const target = named === undefined ? tableTarget(table)
      : { key: `column:${table.schema}\0${table.name}\0${named}`.toLowerCase(), kind: 'column', schema: table.schema, table: table.name, tableKind: table.kind, name: named };
    return { source: known ?? { id: source.id, name: source.name || '', catalog, dialect: item?.dialect ?? catalog.dialect ?? 'mysql' }, target };
  }
  /** An object by its name with its data source, for Rename (src/db/server-rename-vscode.js): { source, target }, or undefined where the names of its schema were not read. */
  async function subjectOf(id, { kind, schema, table, name }) {
    const item = live()?.find?.(id), owner = table ?? name, isRoutine = ['procedure', 'function'].includes(kind), isSame = item ? (one, other) => one === other : (one, other) => lower(one) === lower(other);
    const source = item ? { id: item.id, name: item.name, dialect: item.dialect, catalog: await catalogWith(`"${owner.replaceAll('"', '""')}"`, { id: item.id, key: live().catalogKey(item.id) ?? '' }, () => live().catalog(item.id), names => live().columnsOf(item.id, names)) }
      : sources?.has(id) ? await sourceOfSchema(id, schema) : undefined;
    if (!source?.catalog || !name || !schema) return undefined;
    if (isRoutine) {
      const own = { dialect: source.dialect, database: schema, routines: [{ name, type: kind }] }, target = objectLookup([own], schema).routine([{ value: name }], kind);
      return target && { source: { ...source, seed: [own] }, target };
    }
    // A name of another schema must not become the object that has this name in the schema that was read.
    const found = (source.lookupWith?.(schema) ?? catalogLookup(source.catalog))([{ value: schema }, { value: owner }]);
    if (!found || !isSame(found.schema, schema) || !isSame(found.name, owner)) return undefined;
    if (kind !== 'column') return { source, target: tableTarget(found) };
    const column = found.columns.find(own => isSame(own, name));
    return column === undefined ? undefined : { source, target: { key: lower(`column:${found.schema}\0${found.name}\0${column}`), kind, schema: found.schema, table: found.name, tableKind: found.kind, name: column } };
  }
  /** How the names of a text are read. `home` is the schema of a definition that the data source keeps. */
  const ordered = new WeakMap();
  const optionsOf = (source, uri, home = source.homeOf?.(uri)) => {
    const { catalog } = source, catalogs = [...source.catalogs ?? (catalog ? [catalog] : []), ...source.seed ?? []], own = home ?? (catalog?.database || (source.dialect === 'sqlite' ? 'main' : ''));
    // Each definition of the source is read with these, so they are made once for a schema.
    if (!ordered.has(source)) ordered.set(source, new Map()); const made = ordered.get(source);
    if (catalogs.length && !made.has(own)) made.set(own, objectLookup(catalogs, own));
    const known = catalog ? catalogLookup(catalog) : undefined, isElsewhere = source.homeOf === undefined && home !== undefined && Boolean(catalog?.database) && lower(home) !== lower(catalog.database);
    return { dialect: source.dialect, ansiQuotes: catalog?.sqlMode?.includes?.('ANSI_QUOTES') === true, lookup: source.lookupWith?.(home) ?? (isElsewhere ? Object.assign(parts => parts.length > 1 ? known(parts) : undefined, { has: known.has }) : known),
      ...made.has(own) && { objects: made.get(own) } };
  };

  /** What the caret stands on: { target, source, uri, text } or undefined. */
  async function underCaret() {
    const editor = vscode.window.activeTextEditor, document = editor?.document; if (document?.languageId !== 'sql') return undefined;
    const text = document.getText(), caret = document.offsetAt(editor.selection.active), { version } = document, source = await sourceOfDocument(document);
    if (document.version !== version || Buffer.byteLength(text) > LIMITS.bytes) return undefined;
    const target = usageTarget(text, caret, optionsOf(source));
    return target && { target, source, uri: document.uri.toString(), text };
  }
  const ofTable = ({ kind }) => ['column', 'index', 'trigger'].includes(kind);
  const nameOf = ({ target }) => isLocal(target) ? target.name : [target.schema, target.kind === 'column' || target.kind === 'index' ? target.table : undefined, target.name].filter(Boolean).join('.');
  const detailOf = ({ target, source }) => isLocal(target) ? undefined : [ofTable(target) ? [target.schema, target.table].filter(Boolean).join('.') : target.kind === 'schema' ? source.name : target.schema, target.kind !== 'source' && source.name && `[${source.name}]`].filter(Boolean).join(' ');

  /** The consoles and the SQL files that read their names in a data source. */
  async function filesOf(source) {
    const files = new Map(), add = (uri, isConsole) => { if (!files.has(uri.toString())) files.set(uri.toString(), { uri, isConsole }); };
    const consoleOf = uri => { try { return database.consoleSourceOf?.(uri); } catch { return undefined; } }, attached = new Map(database.attachedSqlFiles?.() ?? []);
    for (const document of vscode.workspace.textDocuments) {
      if (document.isClosed || document.languageId !== 'sql' || !['file', 'untitled', 'rocketbrain-profile-sql'].includes(document.uri.scheme)) continue;
      const own = consoleOf(document.uri); if (source.id && own === source.id) add(document.uri, true); else if (!own && !source.id && !attached.has(document.uri.toString())) add(document.uri, false);
    }
    if (source.id) {
      for (const path of await database.consoleFilesOf?.(source.id).catch(() => []) ?? []) add(vscode.Uri.file(path), true);
      for (const [uri, id] of attached) if (id === source.id) add(vscode.Uri.parse(uri), false);
    } else for (const uri of (await findSqlFiles(vscode, { exclude: EXCLUDE, most: MAX_FILES })).uris) if (!attached.has(uri.toString()) && !consoleOf(uri)) add(uri, false);
    return [...files.values()];
  }
  async function textOf(uri) {
    if (uri.scheme === SCHEME || texts.has(uri.toString())) return texts.get(uri.toString());
    const open = vscode.workspace.textDocuments.find(document => !document.isClosed && document.uri.toString() === uri.toString()); if (open) return open.getText();
    if (uri.scheme !== 'file') return undefined;
    try { const { size } = await fs.stat(uri.fsPath); return size > LIMITS.bytes ? undefined : await fs.readFile(uri.fsPath, 'utf8'); } catch { return undefined; }
  }
  /** Whether the chosen scope of the window holds a file, and with lines, those lines of it. */
  async function inScope(within, uri, uris) {
    if (!within || within.id === PROJECT.id || within.id === 'all') return () => true;
    const same = path => process.platform === 'win32' ? path.toLowerCase() : path;
    if (within.id === 'current') return other => other.toString() === uri;
    const ask = request => execute('rocketbrain.project.findScope', { id: within.id, ...request }), places = await ask() ?? {};
    const held = new Set((places.filter ? await ask({ files: uris.map(item => item.fsPath) }) ?? [] : places.files ?? []).map(same));
    const changed = places.lines && new Map(Object.entries(places.lines).map(([file, list]) => [same(file), list]));
    return (other, line, endLine) => held.has(same(other.fsPath)) && (!changed || line === undefined || onLines(changed.get(same(other.fsPath)) ?? [], line, endLine)) || (places.folders ?? []).some(folder => same(other.fsPath).startsWith(same(folder.replace(/[\\/]$/u, '') + (process.platform === 'win32' ? '\\' : '/'))));
  }

  /**
   * The definitions that the data source keeps and that may name a target: { found: [{ kind, schema, name, text }], notes }. A server is asked where the source is connected;
   * nothing connects for it.
   */
  async function storedOf(source, target) {
    const name = lower(target.name), table = lower(target.table ?? ''), nothing = { found: [], notes: [] };
    if (source.id === undefined || target.kind === 'source') return nothing;
    const mentions = text => { const own = lower(text); return own.includes(name) || target.kind === 'column' && own.includes('*') && own.includes(table); };
    try {
      const item = live()?.find?.(source.id); if (item?.engine === 'sqlite') return await sqliteDefinitions(item.route().file, mentions);
      if (item) {
        const isPostgresql = item.dialect === 'postgresql';
        if (!isPostgresql && !readsTexts(item.dialect)) return { ...nothing, notes: [`The views, routines and triggers of ${source.name} were not searched. Rocketbrain does not read them of this engine.`] };
        if (!item.active?.()) return { ...nothing, notes: [`${source.name} is not connected, so its views, routines and triggers were not searched.`] };
        return await live().lend(item, async service => {
          const sessionId = 'usages-' + randomUUID(); await service.openSession(sessionId, { readOnly: true });
          const query = async sql => { const answer = await service.query(sql, { ...service.consoleQueryLimits, sessionId, maxRows: ROWS }); if (answer.truncated || answer.cut?.length) throw Error('the server told more than can be read at once'); return answer; };
          const home = source.catalog?.database ?? item.database, naming = live().namingOf?.(item);
          try { return isPostgresql ? await postgresqlDefinitions(query, { target, home, naming }) : await ofEngine(query, { item, source, target, home, naming, mentions }); } finally { await Promise.resolve(service.closeSession(sessionId)).catch(() => {}); }
        });
      }
      if (!sources?.has(source.id) || !source.schemas?.length) return nothing;
      if (!sources.stateOf(source.id).tree) return { ...nothing, notes: [`${source.name} is not connected, so its views, routines and triggers were not searched.`] };
      const own = target.kind === 'column' ? target.table : ['table', 'view'].includes(target.kind) ? target.name : undefined;
      const tables = own === undefined ? [] : source.catalogs.flatMap(catalog => (catalog.tables ?? []).filter(({ foreignKeys }) => foreignKeys?.some(link => lower(link.referencedTable) === lower(own) && lower(link.referencedSchema ?? catalog.database) === lower(target.schema))).map(({ name: other }) => ({ schema: catalog.database, name: other })));
      const defined = await sources.lend(source.id, ({ db, guard }) => mysqlDefinitions(async (sql, values) => { if (!guard()) throw Error('The connection was changed.'); return db._metadataQuery(sql, values); }, { schemas: source.schemas, mentions, tables }), { quiet: true });
      const unread = own === undefined ? [] : source.catalogs.filter(({ level }) => level === 1).map(({ database }) => database);
      return unread.length ? { ...defined, notes: [...defined.notes ?? [], `Only names were read of ${unread.join(', ')} (Introspection Level), so foreign keys there were not searched.`] } : defined;
    } catch (error) { return { ...nothing, notes: [`The views, routines and triggers of ${source.name} could not be read: ${error.message}`] }; }
  }
  /** The views, routines and triggers of the schema that a console begins in, and of the one that has the target. */
  async function ofEngine(query, { item, source, target, home, naming, mentions }) {
    const schemas = [...new Set([home || undefined, target.schema || undefined])], known = schemas.length > 1 ? schemas.filter(Boolean) : schemas;
    const { found, notes } = await engineDefinitions(query, { dialect: item.dialect, schemas: known, home: home || undefined, mentions, naming });
    // The drivers tell the foreign keys of one table after the other.
    return { found, notes: [...notes, ...['table', 'column'].includes(target.kind) ? [`Foreign keys in ${source.name} were not searched.`] : []] };
  }
  /** Keeps a definition for the results and gives its address. Its path shows where the object is. */
  function keepText(source, { kind, schema, name, text }) {
    const uri = vscode.Uri.parse(`${SCHEME}:/${[source.name || 'database', 'schema', schema, ['procedure', 'function'].includes(kind) ? 'routine' : kind, `${name}.sql`].map(part => encodeURIComponent(String(part).replace(/[\\/]/gu, '_'))).join('/')}?${encodeURIComponent(source.id)}`), key = uri.toString(), isNew = texts.has(key) && texts.get(key) !== text;
    texts.delete(key); texts.set(key, text); while (texts.size > MOST_TEXTS) texts.delete(texts.keys().next().value);
    if (isNew) changes?.fire(uri);
    return key;
  }

  /** The places of a target: { uri, line, column, endLine, endColumn, type, access, unit }. */
  async function placesOf(found, chosen = {}) {
    const { target, source, uri } = found, places = [], notes = [], isObject = KINDS.includes(target.kind); if (target.kind === 'source') return { places, notes };
    const read = (file, text, isConsole, stored) => {
      if (typeof text !== 'string') return;
      if (!isLocal(target) && target.kind !== 'column' && !text.toLowerCase().includes(target.name.toLowerCase())) return;
      // The names of a PostgreSQL database are read as its session does, whatever schema the definition is in. The other engines read them in the schema of the definition.
      const options = optionsOf(source, vscode.Uri.parse(file), stored?.home ?? stored?.schema);
      const parsed = parseSql(text, options), at = placeReader(text), type = access => stored ? STORED[stored.kind] : isConsole ? CONSOLE_USE : isLocal(target) || isObject ? 'Unclassified' : access === 'write' ? 'Value write' : 'Value read';
      const put = (start, end, rest) => { const from = at(start), to = at(end); places.push({ uri: file, line: from.line, column: from.column, endLine: to.line, endColumn: to.column, ...rest }); };
      if (parsed.open) notes.push('A SQL file with an open string or comment was not read.');
      const references = sqlReferences(text, { ...options, parsed });
      for (const item of usagesIn(text, target, { references })) put(item.start, item.end, { type: type(item.access), ...isLocal(target) || isObject ? {} : { access: item.access }, unit: stored ? { id: stored.name, title: stored.name, icon: ICONS[stored.kind] } : { id: String(item.statement.start), title: item.statement.title, icon: item.statement.icon } });
      if (chosen.text && !isLocal(target)) for (const comment of parsed.comments) for (const match of text.slice(comment.start, comment.end).matchAll(new RegExp(`(?<![\\p{L}\\p{N}_$])${target.name.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}(?![\\p{L}\\p{N}_$])`, 'giu'))) put(comment.start + match.index, comment.start + match.index + match[0].length, { type: 'Usage in comments', nonCode: true });
    };
    if (isLocal(target)) {
      // The statement may have moved: the same name at the same turn is looked for again.
      const text = await textOf(vscode.Uri.parse(uri)) ?? found.text; if (text !== found.text) { const again = usageTarget(text, Math.min(target.start, text.length), optionsOf(source)); if (again?.kind !== target.kind || again.name !== target.name) return { places, notes }; Object.assign(target, again); }
      read(uri, text, Boolean(database.consoleSourceOf?.(vscode.Uri.parse(uri))));
      return { places, notes };
    }
    const files = await filesOf(source); if (uri && !files.some(file => file.uri.toString() === uri)) files.push({ uri: vscode.Uri.parse(uri), isConsole: false });
    const held = await inScope(chosen.within, uri, files.map(file => file.uri));
    for (const file of files) {
      if (!held(file.uri)) continue; const before = places.length; read(file.uri.toString(), await textOf(file.uri), file.isConsole);
      places.push(...places.splice(before).filter(place => held(file.uri, place.line, place.endLine)));
    }
    if (!chosen.within || [PROJECT.id, 'all'].includes(chosen.within.id)) {
      const stored = await storedOf(source, target); notes.push(...stored.notes);
      for (const item of stored.found) read(keepText(source, item), item.text, false, item);
    }
    return { places, notes: [...new Set(notes)] };
  }

  const describe = (found, chosen) => { const where = isLocal(found.target) ? ALL : chosen?.within?.label ?? PROJECT.label; return { where, title: `${nameOf(found)} in ${where}`, caption: CAPTIONS[found.target.kind], name: found.target.name, detail: detailOf(found), icon: ICONS[found.target.kind] }; };
  async function search(found, { id, chosen = { within: saved().within }, newTab = false } = {}) {
    const { places, notes } = await vscode.window.withProgress({ location: vscode.ProgressLocation.Window, title: 'Find Usages' }, () => placesOf(found, chosen)), shown = describe(found, chosen);
    if (!places.length) { await execute('rocketbrain.desktop.findNothing', { heading: `Usages of ${found.target.name}`, where: isLocal(found.target) ? PROJECT.label : shown.where, notes, options: { command: 'rocketbrain.sql.findUsages.settings' } }); return { found: 0 }; }
    if (places.length === 1 && chosen.single) { await open(places[0]); return { found: 1 }; }
    const own = id ?? `sql-usages:${++next}`; kept.delete(own); kept.set(own, { found, chosen }); while (kept.size > KEPT) kept.delete(kept.keys().next().value);
    await execute('rocketbrain.desktop.findUsagesWindow', { id: own, ...shown, ...isLocal(found.target) || KINDS.includes(found.target.kind) ? {} : { access: true }, places, notes, again: 'rocketbrain.sql.findUsages.again', settings: 'rocketbrain.sql.findUsages.settings', closed: 'rocketbrain.sql.findUsages.closed' }, newTab);
    return { found: places.length };
  }
  const open = place => vscode.window.showTextDocument(vscode.Uri.parse(place.uri), { selection: new vscode.Range(place.line - 1, place.column - 1, place.endLine - 1, place.endColumn - 1), preview: false });
  const nowhere = () => execute('rocketbrain.desktop.editorHint', { lines: NOWHERE });
  const isRow = value => Boolean(value && typeof value === 'object' && (treePlace(value) || routinePlace(value) || isSourceRow(value)));
  async function subject(row) {
    trusted();
    if (!isRow(row)) return underCaret();
    const found = await sourceOfRow(row); return found && { ...found, text: '' };
  }

  /** Find Usages: the window with the check boxes and the scope, then the search. */
  async function settings(argument) {
    const before = argument?.id !== undefined ? kept.get(argument.id) : undefined, found = before?.found ?? await subject(argument); if (!found) return nowhere();
    const local = isLocal(found.target), last = before?.chosen ?? { ...saved(), text: false }, list = local ? [] : await execute('rocketbrain.project.findScopes', { usages: true }) ?? [PROJECT];
    const within = list.find(item => item.id === last.within?.id && !item.off) ?? PROJECT;
    const answer = await execute('rocketbrain.desktop.projectItemDialog', { kind: 'form', title: 'Find Usages', ok: 'Find', width: local ? 236 : 374, subject: { kind: CAPTIONS[found.target.kind], name: found.target.name },
      checks: [...local ? [] : [{ id: 'text', label: 'Text occurrences', checked: last.text === true }], { id: 'single', label: 'Skip results tab with one usage', checked: last.single === true }],
      ...!local && { scopes: { value: within.id, list } }, tab: kept.size ? 'on' : 'off' });
    if (answer?.action !== 'ok') return undefined;
    const checks = answer.checks ?? [], picked = list.find(item => item.id === answer.scope), chosen = { single: checks.includes('single'), text: checks.includes('text'), within: picked && picked.id !== PROJECT.id ? { id: picked.id, label: picked.label } : undefined };
    await remember({ single: chosen.single, ...!local && { within: chosen.within } });
    return search(found, { chosen, newTab: answer.tab === true, id: before && !answer.tab ? argument.id : undefined });
  }
  async function find(argument) { const found = await subject(argument); return found ? search(found, { chosen: { single: saved().single === true, within: saved().within } }) : nowhere(); }
  /** Show Usages: the places in a popup at the caret, or in the middle for a row of Database Explorer. */
  async function show(argument, within = saved().within) {
    const found = await subject(argument); if (!found) return nowhere();
    const chosen = { within: isLocal(found.target) ? undefined : within }, { places, notes } = await placesOf(found, chosen), shown = describe(found, chosen), editor = isRow(argument) ? undefined : vscode.window.activeTextEditor, at = editor && editor.document.offsetAt(editor.selection.active);
    if (!places.length) return execute('rocketbrain.desktop.findNothing', { heading: `Usages of ${found.target.name}`, where: shown.where, ...notes.length && { notes }, options: { command: 'rocketbrain.sql.findUsages.settings' } });
    const answer = await execute('rocketbrain.desktop.usagesPopup', { ...shown, access: !isLocal(found.target) && !KINDS.includes(found.target.kind), places, ...editor && { from: { uri: editor.document.uri.toString(), line: editor.selection.active.line + 1, column: editor.selection.active.character + 1, offset: at } } });
    if (answer?.action === 'window') return search(found, { chosen });
    if (answer?.action === 'scope') { const picked = (await execute('rocketbrain.project.findScopes', { usages: true }) ?? []).find(item => item.id === answer.scope); return show(argument, picked && picked.id !== PROJECT.id ? { id: picked.id, label: picked.label } : undefined); }
    if (answer?.action === 'settings') return settings(argument);
    if (answer?.action === 'open' && places[answer.index]) return open(places[answer.index]);
    return undefined;
  }

  const command = (id, run) => disposables.push(vscode.commands.registerCommand(id, async argument => { try { return await run(argument); } catch (error) { await vscode.window.showErrorMessage(`Find Usages: ${error.message}`); return undefined; } }));
  command('rocketbrain.sql.findUsages', find);
  command('rocketbrain.sql.findUsages.settings', settings);
  command('rocketbrain.sql.showUsages', show);
  command('rocketbrain.sql.findUsages.again', async ({ id } = {}) => { const before = kept.get(id); if (!before) throw Error('Search again from the editor.'); trusted(); return search(before.found, { id, chosen: before.chosen }); });
  command('rocketbrain.sql.findUsages.closed', ({ id } = {}) => kept.delete(id));
  // The lines of the usages that Show Usages lists.
  command('rocketbrain.desktop.usagesPopup.text', async uri => typeof uri === 'string' && vscode.workspace.isTrusted ? await textOf(vscode.Uri.parse(uri)) ?? '' : '');
  return { dispose() { for (const item of disposables) item.dispose(); kept.clear(); catalogs.clear(); texts.clear(); outlines.clear(); }, find, show, settings, placesOf, underCaret, forRename: { subjectOf, optionsOf, storedOf } };
}

module.exports = { registerSqlUsages, placeReader };
