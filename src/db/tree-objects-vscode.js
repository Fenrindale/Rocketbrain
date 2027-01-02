'use strict';

const { randomUUID } = require('node:crypto');
const { isSourceRow } = require('./row-source');
const { namePlace, treePlace, upwards } = require('./tree-place');
const { targetOf, targetsOf, tablesOf, outermost, dependentsFirst, namesOf, dropSql, refreshSql, truncateSql, truncateAll, choicesFor, withConstraints, renamer, template, statements, isFolder } = require('./tree-objects');
const { sourcesOf } = require('./front-source');
const { defaultOf, isReadOnly } = require('./kept-rows');
const { driverDetail, unread } = require('./engine-tree');
const { readOutline, readScript, readTable } = require('./sqlite-profile-tree');
const { sqliteObjectSource } = require('./sqlite-object-editor-vscode');
const { postgresqlEditing, readPostgresql } = require('./definition-editing');
const { createTableEditor, sqliteTableModel } = require('./table-editor-vscode');
const { createVirtualRows, ownerOf } = require('./virtual-rows-vscode');
const { readPostgresqlTable, readPostgresqlView } = require('./postgresql-table-model');
const { codeStyleOf, nameTemplates } = require('./sql-code-style');
const { createDataTransfer } = require('./data-transfer-vscode');
const { textOf } = require('./explorer-drag-vscode');
const jdbcTransfer = require('./jdbc-transfer');
const { mysqlView, sqliteView } = require('./view-model');
const { jdbcTable, jdbcView, jdbcScriptText, scriptOrder } = require('./jdbc-ddl');
const { switchOf } = require('./live/jdbc-source');
const { placeOf } = require('./table-ddl');
const { createStoredRows, isStored } = require('./stored-rows-vscode');
const { kindsOf, readSchemaObjects, readSchemaParts, readsTexts } = require('./engine-definitions');
const { registerSqlGeneratorWindow } = require('./sql-generator-window-vscode');
const { readsOf } = require('./ddl-sources');
const { createSqlFormatter } = require('./sql-code-style');
const { createRenamePreview } = require('./rename-preview-vscode');
const { sqliteRename } = require('./sqlite-rename-vscode');
const { serverRename } = require('./server-rename-vscode');

const PREVIEW = 'rocketbrain.db.tree.renamePreview';
// The rows the actions of MySQL and MariaDB know. A key, an index or a folder stands for the nearest of them above it.
const ACTIONS = {
  newConsole: ['rocketbrain.db.explorer.newConsole', 'table', 'catalogObject', 'schema', 'catalogSchema', 'profile'],
  newSchema: ['rocketbrain.db.explorer.newSchema', 'schema', 'catalogSchema', 'profile'],
  refresh: ['rocketbrain.db.explorer.refresh', 'column', 'table', 'catalogObject', 'schema', 'catalogSchema', 'profile'],
  documentation: ['rocketbrain.sql.documentationFromExplorer', 'column', 'table'], sqlGenerator: ['rocketbrain.db.explorer.sqlGenerator', 'table'],
  selectSchema: ['rocketbrain.db.explorer.selectSchema', 'profile'], generatePojos: ['rocketbrain.db.explorer.generatePojos', 'table'], importData: ['rocketbrain.db.explorer.importData', 'table'],
  diagram: ['rocketbrain.db.explorer.diagram', 'column', 'table', 'catalogObject', 'schema', 'catalogSchema'],
  diagramPopup: ['rocketbrain.db.explorer.diagramPopup', 'column', 'table', 'catalogObject', 'schema', 'catalogSchema'],
  diagnosticFiles: ['rocketbrain.db.explorer.generateIntrospectorDiagnostics', 'profile']
};
const WORDS = { foreignKey: 'foreign key' };
// What SQL Generator can do for each engine: its Generate choices, Place constraints, DROP CASCADE and the names that the server makes itself. SQLite makes none.
const CAN = { sqlite: { modes: ['create', 'asIs', 'truncate', 'drop'], place: true, cascade: false, surrogate: false }, mysql: { modes: ['create', 'asIs', 'truncate', 'drop'], place: true, cascade: true, surrogate: true } };
/** The same for the engine of a JDBC driver. IF EXISTS and CASCADE are not in the DROP of every one of them. ClickHouse has no constraints of this kind, and DuckDB takes none after the table. */
const NAMES_KEYS = new Set(['h2', 'hsqldb', 'derby', 'firebird', 'oracle', 'sqlserver', 'postgresql', 'cockroach']);
const canOf = names => {
  const { ifExists, cascade } = choicesFor(['table', 'view'].map(kind => ({ kind, name: 'one' })), names);
  return { modes: ['create', 'truncate', 'drop'], place: names.dialect !== 'clickhouse', cascade, surrogate: NAMES_KEYS.has(names.dialect), ...(!ifExists && { exists: false }), ...(names.dialect === 'duckdb' && { after: false }) };
};
// The boxes of Confirm Drop and what they choose.
const DROP_BOXES = [['ifExists', 'Use IF EXISTS syntax'], ['cascade', 'Use DROP CASCADE syntax']];
const CHANGED = 'The settings of this data source were changed since this row was read. Refresh the data source in Database Explorer first.', READ_ONLY = 'The selected data source is read only.';
// The engines whose tables and views the Create and Modify window writes (docs/desktop-05680-postgresql-tables.md).
const UNWRITTEN = 'Rocketbrain writes these statements for MySQL, MariaDB, PostgreSQL and SQLite.', isPostgresql = item => item.engine !== 'sqlite' && item.dialect === 'postgresql';
const plain = ({ kind, schema, name, table, columns, primary, unique, text, names }) => ({ kind, schema, name, table, columns, primary, unique, text, names });

/**
 * The actions of the rows below a data source in Database Explorer, for every engine. `renames` is registerSchemaRename, `usages()` what src/db/sql-usages-vscode.js gives for Rename, and `speakers(uri)` the ids of
 * the data sources that speak the dialect of an SQL file, or undefined where none is set for it. `virtualObjects`: those of db/virtual-objects-vscode.js.
 */
function createTreeObjects(vscode, { database, dbConnections, objectSources, renames, memory, scripts = () => undefined, usages = () => undefined, speakers = () => undefined, generator, subscriptions, virtualObjects }) {
  const execute = (command, ...values) => vscode.commands.executeCommand(command, ...values), sources = sourcesOf(database);
  const trusted = () => { if (!vscode.workspace.isTrusted) throw Error('Trust this workspace before using the database connection.'); };
  const live = () => dbConnections.liveConsoles, children = async row => await database.databaseExplorerChildren(row) ?? [];
  /** Whether the options of a source protect it from changes (source-options.js). Only a new name is given all the same, once the user has said so. */
  const isGuarded = id => database.isReadOnlySource?.(id) === true;
  const mayRename = async source => !isGuarded(source.id) || await vscode.window.showWarningMessage(`${source.name} is read-only. Rename the object all the same?`, { modal: true }, 'Rename') === 'Rename';
  const selected = item => {
    const row = item ?? database.selectedDatabaseExplorerItem?.();
    if (!row || !treePlace(row)) throw Error('Select an object in Database Explorer.');
    return row;
  };
  /** The usages of a data source can be asked for too. */
  const usable = item => { const row = item ?? database.selectedDatabaseExplorerItem?.(); return isSourceRow(row) ? row : selected(row); };
  /** The rows a command works on: all selected ones when the row it was called for is among them. */
  const several = (item, items) => {
    const row = selected(item), all = items?.length ? items : database.selectedDatabaseExplorerItems?.() ?? [];
    return all.length > 1 && all.includes(row) ? all : [row];
  };

  /** The id of the MySQL or MariaDB source a row belongs to, and the connection its rows were read over: `shown` tells which server they are of. */
  function belongingOf(row) {
    const rows = [...upwards(row)], own = rows.find(at => at.catalogConnection !== undefined);
    return { id: own?.sourceId ?? rows.find(at => at.kind === 'profile')?.profileId ?? own?.catalogProfileId, shown: own?.catalogConnection };
  }
  /** The data source of a row: how it writes names, what it runs statements with, and where its definitions come from. */
  function sourceOf(row) {
    trusted();
    const { family } = treePlace(row);
    if (family === 'mysql') { const { id, shown } = belongingOf(row); return mysqlSource(id, shown); }
    const item = live()?.ofNode(row);
    if (!item) throw Error('This data source was removed or changed. Refresh Database Explorer.');
    return liveSource(item, family);
  }
  function liveSource(item, family) {
    const detailOf = node => [...upwards(node)].find(at => at.details)?.details() ?? {};
    /**
     * What Database Explorer read of the table `what` stands for or is a part of, with the schema of that table: { schema, detail }. The row of the
     * table reads it. Where that row does not stand above, as for a word of a console or a key that is shown below the schema, it is looked for by
     * its name. `lenient` gives nothing where the data source shows no such table.
     */
    const readOf = async (what, lenient) => {
      const name = what.table ?? what.name, found = [...upwards(what.node)].some(at => at.details) ? what : await tableNamed(item, what, name);
      if (!found && !lenient) throw Error(`${name} is not among the ${what.kind === 'view' ? 'views' : 'tables'} Database Explorer shows of this data source. Refresh Database Explorer.`);
      if (!found) return undefined;
      const owner = [...upwards(found.node)].find(at => at.objectTarget);
      return { schema: found.schema, type: found.type ?? (owner && targetOf(owner)?.type), detail: await detailOf(found.node) };
    };
    /** The same over a connection that was lent. The row of the table does not read it then, but as there it has to belong to the connection of now. */
    const describe = async (service, what, signal) => {
      const row = [...upwards(what.node)].find(at => at.objectTarget);
      if (!row) return (await readOf(what)).detail;
      return row.isCurrent?.() === false ? unread() : driverDetail(await service.describe(row.objectTarget.object, { signal }), item.dialect);
    };
    const script = family === 'sqlite' ? (what, options) => readScript(item.route().file, plain(what), options) : async (what, options) => {
      if (what.kind === 'view') {
        const { schema, detail, type } = await readOf(what);
        return jdbcView({ name: what.name, detail, type, dialect: item.dialect, naming: live().namingOf?.(item), schema, qualified: true, heading: false, ...options });
      }
      // A part below a row that does not name its table (src/db/jdbc-vscode.js) would be written as a table of the part's name.
      if (!what.table && what.kind !== 'table') throw Error('The JDBC driver gives no definition of this object.');
      const { schema, detail } = await readOf(what);
      return jdbcTable({ name: what.table ?? what.name, detail, dialect: item.dialect, naming: live().namingOf?.(item), schema, qualified: true, heading: false, ...(what.table && { only: what }), ...options });
    };
    /** Asks the server for what a window needs, over a connection of its own that only reads. */
    const asked = work => live().lend(item, async service => {
      const sessionId = 'model-' + randomUUID(); await service.openSession(sessionId, { readOnly: true });
      try {
        return await work(async sql => {
          const found = await service.query(sql, { ...service.consoleQueryLimits, sessionId, maxRows: 100000 });
          if (found.truncated || found.cut?.length) throw Error('The server told more of this object than the window can hold.');
          return found;
        });
      } finally { await Promise.resolve(service.closeSession(sessionId)).catch(() => {}); }
    });
    const canImport = family === 'jdbc' && jdbcTransfer.supported(item) && !item.readOnly && !isGuarded(item.id) && item.active?.() && live().jdbcCatalog;
    let destination;
    return { family, id: item.id, name: item.name, item, names: namesOf({ family, dialect: item.dialect, current: live().workingSchema?.(item) ?? item.database, naming: live().namingOf?.(item) }), script, readOf, describe,
      get isReadOnly() { return Boolean(item.readOnly) || isGuarded(item.id); }, ask: asked,
      get destination() { return canImport ? destination ??= jdbcTransfer.destination(live(), item) : undefined; },
      tableModel: async ({ schema, name }) => family === 'jdbc' ? asked(query => readPostgresqlTable(query, { schema, name })) : sqliteTableModel(await readTable(item.route().file, name)),
      viewModel: async ({ schema, name }) => { if (family === 'jdbc') return asked(query => readPostgresqlView(query, { schema, name })); const { view } = await readTable(item.route().file, name); if (!view) throw Error(`${name} is no longer a view. Refresh Database Explorer.`); return sqliteView(view); },
      run: (sql, options) => live().run(item, sql, options), lend: (work, options) => live().lend(item, work, options), assertCurrent() {
        trusted();
        const now = live().find(item.id);
        if (!now || now.revision !== item.revision || now.server !== item.server) throw Error('The data source changed. Select the object again.');
      } };
  }
  // The stand-in of a workbench without these sources has the schema of its connection.
  const schemaIn = record => defaultOf(record) ?? record.database;
  /** The names for statements of MySQL and MariaDB, with the schema one without its schema means. */
  const mysqlNames = (dialect, current) => ({ ...namesOf({ family: 'mysql', dialect, current }), current });
  /** How the statements of a source write names. Which words are reserved is known as soon as something was read of the server. */
  function namesIn(id) {
    const dialect = (sources.peek(id) ?? sources.peekHead?.(id))?.dialect ?? (database.sources ? undefined : database.liveCatalogSnapshot?.()?.dialect);
    return mysqlNames(dialect, schemaIn(sources.record(id)));
  }
  /**
   * A saved MySQL or MariaDB source by its id. An id nobody knows is an error, and never means the source in front. It need not be connected: what it
   * reads, runs and lends connects it first, also when another one is connected by then. `shown` is that of belongingOf.
   */
  function mysqlSource(id, shown) {
    trusted();
    if (id === undefined) throw Error('Select a saved data source.');
    const { profile, key, tableLayoutConnection } = sources.record(id), current = schemaIn(sources.record(id));
    if (!profile) throw Error('Select a saved data source.');
    sources.assertPlace?.(id);
    if (shown !== undefined && shown !== key && shown !== tableLayoutConnection) throw Error(CHANGED);
    const isSame = (one, other) => one === other || (sources.peek(id) ?? sources.peekHead?.(id))?.tableNameCaseSensitive === false && String(one).toLowerCase() === String(other).toLowerCase();
    const assertCurrent = () => {
      trusted(); sources.assertPlace?.(id);
      const record = sources.record(id);
      // A statement names no schema where it means the default one, and so it would mean another table after that has changed.
      if (record.key !== key || !isSame(schemaIn(record), current)) throw Error('The settings of this data source were changed. Select the object again.');
    };
    const connect = async () => { assertCurrent(); await sources.connect(id, { front: false }); assertCurrent(); }, assertWrites = () => { if (isReadOnly(sources.record(id))) throw Error(READ_ONLY); };
    const readers = objectSources.sourceReaders(id), here = read => async (...values) => { assertCurrent(); return read(...values); };
    let names;
    return { family: 'mysql', id, name: profile.name, assertCurrent, connect,
      get isReadOnly() { return isReadOnly(sources.record(id)) || isGuarded(id); },
      get names() { return names?.dialect ? names : names = namesIn(id); },
      script: here((what, options) => readers.script(plain(what), options)), objects: here(schema => readers.objects(schema)), tableModel: here(what => readers.tableModel(what)),
      viewModel: here(async what => { const { sql, dialect } = await readers.viewSource(what); return mysqlView(sql, { dialect }); }),
      /** `schemas`: where the statements change something, or ALL where they change which schemas there are. */
      async run(list, { schemas = [], ...options } = {}) {
        assertWrites(); await connect(); assertWrites();
        const outcome = await database.runCatalogStatements({ statements: list, sourceId: id, assertSource: assertCurrent, ...options });
        if (outcome.attempted) await readAgain(id, schemas);
        return outcome;
      },
      async lend(work, options) {
        if (options?.writes) assertWrites(); await connect();
        try { return await database.lendCatalogService(work, { sourceId: id, assertSource: assertCurrent, ...options }); } finally { if (options?.writes) written.add(id); }
      } };
  }
  const ALL = 'all', written = new Set();
  /** Behind a change the workbench reads the default schema again. The tree shows other schemas too, and these are read here. What cannot be read stays as it was read last. */
  async function readAgain(id, schemas) {
    try {
      const record = sources.record(id), others = schemas === ALL ? ALL : schemas.filter(schema => schema !== schemaIn(record)); if (!sources.refresh || !record.db || !others.length) return;
      await sources.refresh(id, { ...others !== ALL && { schemas: others }, force: true, quiet: true });
    } catch { /* The row of the schema tells that it is not up to date. */ }
  }
  const useOf = (names, schema) => `use ${names.label(schema)};`;
  /** Runs statements behind the one that chooses their schema, which is not among those that are counted. */
  const behind = (use, run) => async (list, options) => { const outcome = await run([use, ...list], options); return { ...outcome, completed: Math.max(0, outcome.completed - 1) }; };
  /**
   * The same source for changes to the objects of one schema: their session works in that schema. Without that a name without its schema, as Never writes
   * it and as the text of a view can hold it, would mean the object of that name in the default schema.
   */
  function inSchema(source, schema) {
    if (source.family !== 'mysql' || !schema || schema === source.names.current) return source;
    const use = useOf(source.names, schema);
    return Object.create(source, { use: { value: use }, run: { value: behind(use, (list, options) => source.run(list, { ...options, schemas: [schema] })) } });
  }
  /** The data source of a MySQL or MariaDB console over the connection of the console, see consoleObjects of database-workbench.js. */
  async function consoleSource(own) {
    const readers = objectSources.consoleReaders(own.read), dialect = await readers.dialect();
    const names = mysqlNames(dialect, own.database);
    return { family: 'mysql', ofConsole: true, id: own.id, name: own.name, names, assertCurrent: own.assertCurrent,
      script: (what, options) => readers.script(plain(what), options), tableModel: readers.tableModel,
      viewModel: async what => { const { sql } = await readers.viewSource(what); return mysqlView(sql, { dialect }); },
      // The statements get a session of their own, which begins in the default schema, wherever the console is by now.
      run: behind(useOf(names, own.database), (statements, options) => own.run({ statements, ...options })), lend: work => own.lend(work) };
  }
  const places = {
    /** A data source by its id. A MySQL or MariaDB source need not be connected. An id nobody knows is an error. */
    ofId(id) {
      trusted();
      if (sources.has(id)) return mysqlSource(id);
      const item = live()?.find(id);
      if (!item) throw Error('This data source is not connected. Connect it in Database Explorer.');
      return liveSource(item, item.engine === 'sqlite' ? 'sqlite' : 'jdbc');
    },
    /** The data sources a script can run on, with the schema it works in at first. */
    runnable() {
      const saved = (dbConnections.list?.() ?? []).map(({ id, profile }) => ({ id, name: profile.name, schema: profile.database || undefined }));
      return [...saved, ...(live()?.rows() ?? []).filter(({ id }) => !saved.some(row => row.id === id)).map(({ id, name, engine, database: schema }) => ({ id, name, schema: engine === 'sqlite' ? 'main' : schema || undefined }))];
    },
    /** The destination chooser does not log in to JDBC sources. */
    list() {
      const rows = (live()?.rows() ?? []).filter(({ id }) => !isGuarded(id)), all = (sources.records?.() ?? [sources.front()].filter(Boolean)).filter(({ id }) => !isGuarded(id));
      const files = rows.filter(item => item.engine === 'sqlite').map(({ id, name }) => ({ id, name, schemas: async () => ['main'] }));
      const jdbc = rows.filter(item => jdbcTransfer.supported(item) && !item.readOnly && item.active?.() && live().jdbcCatalog)
        .map(item => {
          const snapshot = live().jdbcCatalog(item);
          return { id: item.id, name: item.name, catalog: snapshot?.connection?.catalog, schemas: async () => jdbcTransfer.schemaNames(snapshot, item.dialect) };
        });
      return [...all.filter(record => record.profile && !isReadOnly(record)).map(({ id, profile }) => ({ id, name: profile.name, schemas: () => schemasOf(id) })), ...files, ...jdbc];
    }
  };
  /** The names of the schemas of a source: from the server while it is connected, else as they were read last. A list of data sources connects none of them. */
  async function schemasOf(id) {
    if (sources.record(id).db) return places.ofId(id).lend(async db => (await db.query('select SCHEMA_NAME from information_schema.SCHEMATA order by SCHEMA_NAME', { maxRows: 1000 })).rows.map(([name]) => name));
    return [...new Set([...(await sources.head(id))?.names ?? [], schemaIn(sources.record(id)), ...sources.shown(id)])].filter(Boolean);
  }
  /** The one data source of these rows. */
  const sameSource = rows => {
    if (!rows.every(treePlace)) throw Error('Select objects of one data source, without the data source itself.');
    const source = sourceOf(rows[0]), others = [];
    for (const row of rows) if (treePlace(row).family !== 'mysql') others.push(sourceOf(row).id); else { const { id, shown } = belongingOf(row); others.push(id); if (shown !== belongingOf(rows[0]).shown) mysqlSource(id, shown); }
    if (others.some(id => id !== source.id)) throw Error('Select objects of one data source.');
    return source;
  };

  /** The schema a row stands in, or that of the connection. */
  const schemaOf = (row, source) => [...upwards(row)].map(node => node.schemaName ?? (node.kind === 'source-schema' ? node.label : undefined)).find(Boolean) ?? source.names.current;
  /** The schema a console of a source begins in. In the modes in which the consoles of a source share one session that is wherever another one took it, so it is undefined. */
  function beginOf(source) {
    if (source.family !== 'mysql' || !sources.has(source.id)) return source.names.current;
    const record = sources.record(source.id), modes = [record.profile?.sessionControl, record.db?.getSessionControl?.()];
    return modes.some(mode => ['single-shared', 'shared-introspection'].includes(mode)) ? undefined : schemaIn(record);
  }
  /** A new console of the source with this text, or its last one with a template on a line of its own at the end. The text is about the object of its row, whichever schema the console works in. */
  async function newConsole(source, statement) {
    const uri = await execute('rocketbrain.db.files.newConsole', { profileId: source.id }), { current } = source.names;
    const use = source.use ?? (source.family === 'mysql' && current && current !== beginOf(source) && !/^use /iu.test(statement) ? useOf(source.names, current) : undefined), text = use ? `${use}\n\n${statement}` : statement;
    if (!uri) return undefined;
    const document = await vscode.workspace.openTextDocument(uri), start = new vscode.Position(0, 0);
    if (document.getText() !== '') throw Error('The new query console is not empty.');
    const editor = await vscode.window.showTextDocument(document, { preview: false });
    if (!await editor.edit(builder => builder.insert(start, text))) throw Error('The statement could not be written into the query console.');
    editor.selection = new vscode.Selection(start, start);
    editor.revealRange(new vscode.Range(start, start));
    return document.uri;
  }
  async function write(kind, item) {
    const row = selected(item), source = sourceOf(row), target = targetOf(row), object = target?.table ? { ...target, name: target.table } : target;
    if (!object) throw Error('Select a table or view in Database Explorer.');
    // The list of an INSERT names the columns of the table, also for a part of it that stands below the schema. Where no row tells them it stays empty.
    const columns = kind !== 'insertRows' ? [] : row.table?.columns ?? (await source.readOf?.(target, true))?.detail.columns ?? [];
    template(kind, object, source.names);
    await execute('rocketbrain.db.files.openDefaultConsole', { profileId: source.id });
    const editor = vscode.window.activeTextEditor;
    if (!editor || editor.document.languageId !== 'sql') throw Error('The query console of this data source could not be opened.');
    const { uri } = editor.document, begin = beginOf(source), names = source.family !== 'mysql' ? source.names : mysqlNames(source.names.dialect, begin && (database.describeEditorFile?.(uri)?.database || begin));
    const last = editor.document.lineAt(editor.document.lineCount - 1), text = template(kind, object, names, columns.map(column => column.name));
    return editor.insertSnippet(new vscode.SnippetString((last.text.trim() ? '\n' : '') + text), last.range.end);
  }

  /** The rows of the schemas below a data source, which can stand in a folder of their own. */
  async function schemaRows(from, depth = 0) {
    const rows = await children(from);
    return (await Promise.all(rows.map(child => treePlace(child)?.place === 'schema' ? [child] : child.kind === 'source-folder' && depth < 2 && String(child.label?.label ?? child.label) === 'schemas' ? schemaRows(child, depth + 1) : []))).flat();
  }
  /** The table a data source shows under a name, as its row stands for it, or nothing. `what` is what asks for it: a part whose row stands below its schema, or a word of a console. */
  async function tableNamed(item, what, name) {
    // A data source can stand in folders of data sources; its tables stand below a schema, in their folder or in one of names that begin alike.
    const sourceRow = async from => { for (const row of await children(from)) { const found = live()?.ofNode(row)?.id === item.id ? row : row.kind === 'source-folder' ? await sourceRow(row) : undefined; if (found) return found; } return undefined; };
    const kind = what.kind === 'view' || what.tableKind === 'view' ? 'view' : 'table';
    const tables = async from => (await Promise.all((await children(from)).map(row => { const place = treePlace(row)?.place; return place === kind ? [targetOf(row)] : row.prefixFolder || place === `${kind}s` ? tables(row) : []; }))).flat();
    // A word of a console is meant in the schema the console works in, or in its database where the engine changes that instead. A table elsewhere is
    // another table, also when it is the only one of its name. Where the engine has one place only, or the word or the row names none, the name alone counts.
    const fold = text => String(text ?? '').toLowerCase(), by = switchOf(item.dialect);
    const inPlace = ({ node }) => { const { schema, catalog } = node.objectTarget?.object ?? {}, place = by === 'catalog' ? catalog || schema : schema; return !by || !what.schema || !place || fold(place) === fold(what.schema); };
    // The table of a part that stands below its schema, as a key can, is in that schema.
    const above = [...upwards(what.node)].find(row => treePlace(row)?.place === 'schema'), top = above ? undefined : await sourceRow();
    const named = (above ? await tables(above) : top ? (await Promise.all((await schemaRows(top)).map(tables))).flat().filter(inPlace) : []).filter(target => target.name === name);
    if (named.length > 1) throw Error(`More than one schema of this data source has a ${kind} ${name}.`);
    return named[0];
  }
  /** A column of a view has no statement of its own: the view's is shown. */
  const ofView = target => target.kind === 'column' && target.tableKind === 'view' ? { ...target, kind: 'view', name: target.table, table: undefined } : target;
  /** Routines, sequences, types, triggers and the like, whose definitions the catalog of their engine gives. */
  const stored = createStoredRows({ live, sourceOf: item => liveSource(item, 'jdbc'), targetOf, children, objectSources, changesOf: (...values) => postgresqlChanges(...values) });
  // The tabs of MySQL and MariaDB definitions are opened from more places than this tree.
  objectSources.attachChanges?.((id, schema) => { const source = inSchema(mysqlSource(id), schema); return Object.create(source, { toConsole: { value: text => newConsole(source, text) } }); });
  /** Statements that make everything a row stands for. `original` keeps the text the server or the file holds. */
  /** A schema or a folder of its objects as the definitions take it. Some folders, such as virtual tables, name what they hold. */
  async function folderOf(row, source) {
    const special = row.prefixFolder || row.objectKind === 'virtual table', names = special ? (await targetsOf(row, children)).map(target => target.name) : undefined;
    const { place, mixed } = treePlace(row); return { kind: mixed ? 'schema' : place, schema: schemaOf(row, source), names };
  }
  async function ddlOf(row, { original = false } = {}) {
    if (isStored(row)) return storedText([row]);
    const source = sourceOf(row), { family, place } = treePlace(row), options = { original };
    if (['schema', 'tables', 'views', 'routines'].includes(place)) {
      if (family === 'jdbc') return jdbcScript(source, row);
      return source.script(await folderOf(row, source), options);
    }
    const targets = await targetsOf(row, children), texts = [];
    for (const target of targets) texts.push(await source.script(ofView(target), options));
    return texts.join('');
  }
  const ofExtensions = names => `What the extension${names.size > 1 ? 's' : ''} ${[...names].join(', ')} made is not in the script.`, ofUntold = names => `The server does not tell enough of ${[...names].join(', ')}, so the script omits ${names.size > 1 ? 'them' : 'it'}.`;
  /** The definitions of rows that only the catalog of the server has. */
  async function storedText(rows) {
    const extensions = new Set(), left = new Set(), text = await stored.textOf(rows, { extensions, left }), notes = [...extensions.size ? [ofExtensions(extensions)] : [], ...left.size ? [ofUntold(left)] : []];
    if (notes.length) void vscode.window.showWarningMessage(notes.join(' '));
    return text;
  }
  /**
   * What the driver tells of each of these tables. Several are read over one connection of their own, which can be stopped: without an open console
   * every table would take a process of the driver for itself.
   */
  async function detailsOf(source, tables) {
    if (tables.length < 2) return Promise.all(tables.map(async target => (await source.readOf(target)).detail));
    return withProgress('Read Tables', (signal, progress) => source.lend(async service => {
      const found = [];
      for (const [at, target] of tables.entries()) { progress(`${target.name} (${at + 1} of ${tables.length})`); found.push(await source.describe(service, target, signal)); }
      return found;
    }));
  }
  async function inTurn(source, targets) {
    if (source.family === 'jdbc') return dependentsFirst(targets, async tables => (await detailsOf(source, tables)).map(detail => detail.foreignKeys ?? []));
    // The order goes by names alone, and equal tables of two schemas have the same. So one schema comes after the other, those that refer to another one first.
    const schemas = [...new Set(targets.map(({ schema }) => schema))], refersTo = (one, other) => targets.some(({ schema, node }) => schema === one && node?.table?.foreignKeys?.some(link => link.referencedSchema === other));
    if (source.family !== 'mysql' || schemas.length < 2) return dependentsFirst(targets);
    schemas.sort((one, other) => refersTo(one, other) ? -1 : refersTo(other, one) ? 1 : 0);
    return (await Promise.all(schemas.map(own => dependentsFirst(targets.filter(({ schema }) => schema === own))))).flat();
  }
  /** Says that a row does not show all of its tables, before a statement is written for those it shows. */
  function tellCut(rows) {
    const cut = rows.filter(row => ['schema', 'tables', 'views'].includes(treePlace(row)?.place)).flatMap(row => [...upwards(row)]).find(row => row.cutNote);
    if (cut) void vscode.window.showWarningMessage(`${cut.cutNote} The statements are for these alone.`);
  }
  // Do not expand folders of keys, checks and triggers below a schema. Each
  // one would read every table a second time.
  async function jdbcObjects(row) {
    const place = treePlace(row)?.place;
    if (place === 'table' || place === 'view') return [targetOf(row)];
    if (!['schema', 'tables', 'views'].includes(place)) return [];
    return (await Promise.all((await children(row)).map(jdbcObjects))).flat();
  }
  function skippedKinds(schemas, details, isWhole = false, hasTriggers = false) {
    const kinds = new Set(isWhole ? [] : schemas.flatMap(row => row.namesOnly ?? []));
    if (!hasTriggers) for (const kind of ['triggers', 'rules']) if (details.some(detail => detail[kind]?.length || detail[`${kind}Truncated`])) kinds.add(kind);
    return [...kinds];
  }
  async function jdbcScript(source, row, qualified, warn = true, { place: keys, surrogate } = {}) {
    const { place, mixed } = treePlace(row), every = place === 'schema', objects = await jdbcObjects(row);
    // The catalog of the engine has the rest of a schema: its sequences and types come before the tables, its triggers after them.
    const extensions = new Set(), untold = new Set(), { dialect, naming } = source.names; let refused;
    const parts = () => source.ask(query => readSchemaParts(source.item.dialect, query, schemaOf(row, source), { naming, qualified: qualified ?? false, extensions, left: untold }));
    // The tables come from the driver, so they can be written where an older server has another catalog.
    const rest = !every || !kindsOf(source.item.dialect).length ? undefined : isPostgresql(source.item) ? await parts() : await parts().catch(error => { if (/_CANCELLED$/u.test(error.code ?? '')) throw error; refused = error; return undefined; });
    if (!objects.length && !rest?.before && !rest?.among?.length && !rest?.after) throw Error('The JDBC driver gives no definition of these objects.');
    let left = 0;
    const details = await detailsOf(source, objects);
    const tables = jdbcScriptText(objects, details, { dialect, naming, behind: rest?.behind, among: rest?.among, place: keys, surrogate,
      qualified: qualified ?? !every, omit: (every || mixed) && (() => { left++; }) });
    const text = (rest?.before ?? '') + tables + (rest?.after ?? ''); if (!text) throw Error('The JDBC driver gives no definition of these objects.');
    if (warn) {
      const skipped = skippedKinds(every ? [row] : [], details, rest !== undefined, rest !== undefined && !isPostgresql(source.item)), notes = [];
      if (left) notes.push(`Database Explorer could not read ${left === 1 ? 'one view definition' : `${left} view definitions`}. The script omits ${left === 1 ? 'that view' : 'those views'}.`);
      if (skipped.length) notes.push(`The script does not include definitions for: ${skipped.join(', ')}.`);
      if (refused) notes.push(`The catalog of the server could not be read: ${refused.message}`);
      if (extensions.size) notes.push(ofExtensions(extensions));
      if (untold.size) notes.push(ofUntold(untold));
      if (notes.length) void vscode.window.showWarningMessage(notes.join(' '));
    }
    return text;
  }
  /** `toRun`: the text is for a console of the data source, which begins in the default schema, and the text of a whole schema does not name it. */
  async function ddlOfAll(item, items, { toRun = false, ...options } = {}) {
    const rows = several(item, items), texts = [], source = sameSource(rows);
    let current = source.names.current;
    for (const row of rows) {
      const own = schemaOf(row, source), text = await ddlOf(row, options);
      if (toRun && text && source.family === 'mysql' && own !== current) { current = own; texts.push(useOf(source.names, own) + '\n\n'); }
      texts.push(text);
    }
    tellCut(rows);
    return texts.join('');
  }
  const copy = async text => { await vscode.env.clipboard.writeText(text); };
  /** The clipboard and the consoles are left alone where there is no definition. */
  const madeText = text => { if (!text) throw Error('There is nothing here to generate a definition of.'); return text; };

  const withProgress = (title, work) => vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title, cancellable: true }, async (progress, token) => {
    const stop = new AbortController(), listener = token.onCancellationRequested(() => stop.abort());
    try { return await work(stop.signal, message => progress?.report({ message })); } finally { listener.dispose(); }
  });
  /** Runs statements with a notification that can stop them. What was not run stays in a console. */
  async function run(source, sql, title, options) {
    const outcome = await withProgress(title, signal => source.run(sql, { ...options, signal }));
    if (!outcome.failure) return { state: 'applied' };
    // A statement that chooses a schema changes nothing, so it does not count. What is left still needs the last one of them.
    const isUse = text => /^use /u.test(text), ran = sql.slice(0, outcome.completed), changes = ran.filter(text => !isUse(text)).length, use = ran.filter(isUse).slice(-1);
    if (changes) await newConsole(source, statements([...use, ...sql.slice(outcome.completed)]) + '\n');
    void vscode.window.showErrorMessage(outcome.failure.message + (changes ? ` ${changes} of ${sql.filter(text => !isUse(text)).length} statements ran. The others are in a new query console.` : ''));
    return { state: changes ? 'partial' : 'rejected' };
  }

  /** Selects a row under its new name. The tree is read again after a rename, so it is looked for from the top. */
  async function selectRenamed(row, name) {
    const { liveRows } = database, address = liveRows?.address(row);
    if (address) { const found = await liveRows.rowOf({ ...address, name }); if (found) await database.revealDatabaseTreeItem?.(found); return; }
    const path = [...upwards(row)].reverse(), textOf = node => String(node.label?.label ?? node.label);
    let found;
    for (const old of path) {
      const text = old === row ? name : textOf(old);
      found = (await database.databaseExplorerChildren(found) ?? []).find(node => node.kind === old.kind && textOf(node) === text);
      if (!found) return;
    }
    await database.revealDatabaseTreeItem?.(found);
  }

  /** Asks with a window that shows the statements, then runs them or leaves them in a console. `write(choices)` gives them for the ticked boxes. */
  async function confirm(source, { title, qualify = false, boxes = [], reformat = false, schemas }, write) {
    const lists = new Map();
    for (const way of qualify ? ['auto', 'never', 'always'] : ['']) for (let bits = 0; bits < 2 ** boxes.length; bits++) {
      const ticked = boxes.map((_box, at) => (bits >> at) & 1);
      lists.set([...qualify ? [way] : [], ...ticked].join('.'), write(way, ...ticked.map(Boolean)));
    }
    const answer = await execute('rocketbrain.desktop.statements', { title, qualify, boxes, reformat, texts: Object.fromEntries([...lists].map(([key, list]) => [key, statements(list)])) });
    const sql = answer && lists.get(answer.key);
    if (!sql) return { state: 'cancelled' };
    source.assertCurrent();
    if (answer.console) { await newConsole(source, answer.text + '\n'); return { state: 'opened-in-console' }; }
    return run(source, sql, title, { schemas });
  }
  // The tables SQLite keeps for itself stay out when a folder stands for its tables.
  const ownOnes = (source, targets) => targets.length < 2 || source.family !== 'sqlite' ? targets : targets.filter(target => !/^sqlite_/iu.test(target.name));
  const assertWritable = (rows, source) => { if (source.isReadOnly || rows.some(row => treePlace(row).fixed)) throw Error(READ_ONLY); };
  /** What the user is asked names the data source: two of them can have the same tables. */
  const titleOf = (title, { family, name }) => family === 'mysql' ? `${title} [${name}]` : title;
  /** Rows to write to. One that stands for what is in it does so for what is there now: somebody else may have made a table since its schema was read. */
  async function withNewest(source, rows, standsForMore) {
    const { liveRows } = database, schemas = source.family === 'mysql' && liveRows ? [...new Set(rows.filter(row => standsForMore(treePlace(row).place)).map(row => liveRows.address(row).schema))] : [];
    if (!schemas.length) return rows;
    const { failed } = await sources.refresh(source.id, { schemas, force: true, front: false });
    if (failed.length) throw Error(`${source.name}: ${failed[0].text}`);
    return liveRows.readyAll(rows);
  }

  async function drop(item, items) {
    const chosen = outermost(several(item, items)); if (chosen.some(row => namePlace(row))) return dropStored(chosen);
    const source = sameSource(chosen);
    assertWritable(chosen, source);
    const rows = await withNewest(source, chosen, isFolder), targets = await inTurn(source, ownOnes(source, (await Promise.all(rows.map(row => targetsOf(row, children)))).flat()));
    tellCut(rows);
    return confirmDrop(source, targets);
  }
  /** Drop… of rows that the driver only names, among which tables and views can be. They go the other way round than a script makes them: a view that calls a function goes before it. */
  async function dropStored(chosen) {
    const rows = outermost(chosen), named = rows.filter(row => namePlace(row)), others = rows.filter(row => treePlace(row)), source = sourceOfNames(named[0]);
    if (others.length && sameSource(others).id !== source.id || named.some(row => live().ofNode(row)?.id !== source.id)) throw Error('Select objects of one data source.');
    if (source.isReadOnly || others.some(row => treePlace(row).fixed)) throw Error(READ_ONLY);
    const between = (await inTurn(source, (await Promise.all(others.map(row => targetsOf(row, children)))).flat())).reverse(), isView = target => target.kind === 'view';
    const { targets, views } = await stored.dropsOf(named, { views: [...new Set(between.filter(isView).map(target => target.schema))] });
    const listed = (list, textOf = () => '') => list.map(target => ({ name: target.name, text: textOf(target), target })), queryOf = target => views.find(({ schema, name }) => schema === target.schema && name === target.name)?.text ?? '';
    // A trigger that nobody chose needs its function: it goes with its table, and the function behind that.
    const routines = targets.filter(target => target.place > 0).reverse(), isOfTriggers = target => /\breturns trigger\b/iu.test(target.text);
    const made = scriptOrder(listed([...routines.filter(isOfTriggers), ...between.filter(target => !isView(target))]), listed(routines.filter(target => !isOfTriggers(target)), target => target.text), listed(between.filter(isView), queryOf)).map(({ target }) => target);
    tellCut(others);
    return confirmDrop(source, [...made.reverse(), ...targets.filter(target => target.place < 0)]);
  }
  /** The data source of a row that has no place among the objects of a schema. */
  function sourceOfNames(row) { trusted(); const item = live()?.ofNode(row); if (!item) throw Error('This data source was removed or changed. Refresh Database Explorer.'); return liveSource(item, 'jdbc'); }
  async function renameStored(row) {
    const source = sourceOfNames(row); if (source.isReadOnly && !isGuarded(source.id)) throw Error(READ_ONLY);
    if (!await mayRename(source)) return { state: 'cancelled' };
    const { target, writer } = await stored.renameOf(row); return renameTarget(source, target, row, undefined, writer);
  }
  async function confirmDrop(source, found) {
    if (!found.length) throw Error('There is nothing to drop here.');
    if (found.some(target => target.kind === 'schema') && source.family !== 'mysql') throw Error('Rocketbrain drops schemas of MySQL and MariaDB.');
    const targets = await withConstraints(found, source);
    // DataGrip shows both boxes for MySQL, MariaDB and SQLite, also where one of them changes nothing. For another engine a box stands here only where it does.
    const changes = source.family === 'jdbc' ? choicesFor(targets, source.names) : { ifExists: true, cascade: true }, boxes = DROP_BOXES.filter(([choice]) => changes[choice]);
    const { names } = source, options = ticked => Object.fromEntries(boxes.map(([choice], at) => [choice, ticked[at]]));
    const schemas = targets.some(({ kind }) => kind === 'schema') ? ALL : [...new Set(targets.map(({ schema }) => schema))];
    return confirm(source, { title: titleOf('Confirm Drop', source), qualify: true, boxes: boxes.map(([, text]) => text), reformat: true, schemas }, (qualify, ...ticked) => {
      let current = names.current;
      return targets.flatMap(target => {
        const sql = dropSql(target, names, { qualify, ...options(ticked) });
        // Without its schema a name means the one of the session, so that has to be the schema of the object.
        if (names.family !== 'mysql' || qualify !== 'never' || target.kind === 'schema' || target.schema === current) return [sql];
        current = target.schema; return [useOf(names, current), sql];
      });
    });
  }
  async function dropPrimaryKey(item) {
    const row = selected(item), target = targetOf(row), source = sourceOf(row);
    assertWritable([row], source);
    // MySQL calls every primary key PRIMARY. Elsewhere it has a name of its own, and some engines drop it by that alone.
    const key = source.family === 'jdbc' ? (await source.readOf(target)).detail.keys?.find(found => found.primary) : { name: 'PRIMARY' };
    if (!key || row.table && !row.table.indexes?.some(index => index.primaryKey)) throw Error('This table has no primary key.');
    return confirmDrop(source, [{ kind: 'key', primary: true, name: key.name ?? undefined, schema: target.schema, table: target.table ?? target.name }]);
  }
  /** Refresh Materialized View… of PostgreSQL (docs/desktop-05670-engine-row-menus.md): the view, or all of them in the folder or the schema. */
  async function refreshView(item, items) {
    const chosen = outermost(several(item, items)), source = sameSource(chosen);
    assertWritable(chosen, source);
    if (source.names.dialect !== 'postgresql') throw Error('Rocketbrain refreshes the materialized views of PostgreSQL.');
    // The views of a schema stand in folders below it, or right below it where View Options has no folders.
    const viewsOf = async row => treePlace(row).place !== 'schema' ? targetsOf(row, children) : (await Promise.all((await children(row)).filter(below => ['views', 'view'].includes(treePlace(below)?.place)).map(below => targetsOf(below, children)))).flat();
    const targets = (await Promise.all(chosen.map(viewsOf))).flat().filter(target => target.type === 'materialized view');
    if (!targets.length) throw Error('There is no materialized view here.');
    tellCut(chosen);
    return confirm(source, { title: 'Refresh Materialized View…', qualify: true, boxes: ['Add WITH NO DATA clause'], reformat: true }, (qualify, noData) => targets.map(target => refreshSql(target, source.names, { qualify, noData })));
  }
  async function truncate(item, items) {
    const chosen = outermost(several(item, items)), source = sameSource(chosen);
    assertWritable(chosen, source);
    const rows = await withNewest(source, chosen, place => place === 'schema' || isFolder(place)), targets = await inTurn(source, ownOnes(source, (await Promise.all(rows.map(row => tablesOf(row, children)))).flat()));
    if (!targets.length) throw Error('There are no tables to empty here.');
    tellCut(rows);
    return confirm(source, { title: titleOf('Truncate Table', source), boxes: choicesFor(targets, source.names).useDelete ? ['Use DELETE statement instead of TRUNCATE'] : [] }, (_way, useDelete) => truncateAll(targets, source.names, { useDelete }));
  }

  const editors = createTableEditor({ execute, newConsole, withProgress, say: message => { void vscode.window.showErrorMessage(message); }, templates: () => nameTemplates(codeStyleOf(vscode)),
    unannounced: (id, work) => dbConnections.toldFailures?.unannounced?.(id, work) ?? work() });
  /** The Modify window of a table, with the virtual columns and foreign keys the project has for it. What gets another name there gets it in their file as well. */
  async function openTable(source, options) { const virtual = await virtualObjects?.windowOf(source.id, options); return editors.open(source, virtual ? { ...options, virtual } : options); }
  /** The Create window, or the Modify window of the table a row stands for or is in. `add` is the kind of a part it begins with. */
  async function editObject(item, { create, add } = {}) {
    const row = selected(item), whole = sourceOf(row), target = targetOf(row);
    if (whole.family === 'jdbc' && !isPostgresql(whole.item)) throw Error(UNWRITTEN);
    assertWritable([row], whole);
    const around = [...upwards(row)], schema = target?.schema ?? around.map(node => node.schemaName ?? (node.kind === 'source-schema' ? node.label : undefined)).find(Boolean) ?? whole.names.current, source = inSchema(whole, schema);
    if (create) return /view$/iu.test(create) ? editors.openView(source, { schema, materialized: create === 'materializedView' }) : editors.open(source, { schema, add });
    if (!add && target?.kind === 'view') return editors.openView(source, { schema, name: target.name });
    const owner = target?.table ?? (target?.kind === 'table' ? target.name : around.map(node => treePlace(node) && targetOf(node)).find(found => found?.kind === 'table')?.name);
    if (!owner || target?.tableKind === 'view') throw Error('Select a table in Database Explorer.');
    return openTable(source, { schema, name: owner, add, target: target?.table ? target : undefined });
  }
  /** The MySQL or MariaDB source for a name in an editor, and the schema a bare name is in. An editor with a data source of its own gets
   * that one, over the connection of Database Explorer or of its console: another server can have a table of the same name. */
  async function mysqlOf(file, { writes = true, renames = false } = {}) {
    const front = sources.front(), own = file && database.editorSource?.(file), readOnly = id => { if (writes && !(renames && isGuarded(id))) throw Error(READ_ONLY); };
    if (front?.db && front.profile && (!own || String(own.profileId).toLowerCase() === String(front.id).toLowerCase())) {
      const source = mysqlSource(front.id), catalogOf = name => database.sources ? sources.peek(front.id, name) : name === source.names.current ? database.liveCatalogSnapshot?.() : undefined;
      if (source.isReadOnly) readOnly(source.id);
      return { source, current: own?.database || source.names.current, openData: (object, options) => database.openMysqlObjectData(object, undefined, { ...options, sourceId: source.id }),
        isView: (schema, name) => Boolean(catalogOf(schema)?.views?.some(item => String(item?.name).toLowerCase() === name.toLowerCase())) };
    }
    const document = own && vscode.workspace.textDocuments?.find(item => String(item.uri) === String(file)), held = document && await database.consoleObjects?.(document);
    if (!held) throw Error('Connect the data source of this table first.');
    if (held.readOnly || isGuarded(held.id)) readOnly(held.id);
    return { source: await consoleSource(held), current: held.database, openData: held.openData, isView: () => false };
  }
  /** The source of an editor whose tables the Create and Modify window writes. */
  function writtenSource(item) {
    if (item.engine !== 'sqlite' && !isPostgresql(item)) throw Error(UNWRITTEN);
    if (item.readOnly || isGuarded(item.id)) throw Error(READ_ONLY);
    return liveSource(item, item.engine === 'sqlite' ? 'sqlite' : 'jdbc');
  }
  /** The schema of a name in an editor that has none with it. A SQLite source names no current schema: its own file is main. */
  const schemaOfEditor = (source, schema) => schema || (source.family === 'sqlite' ? 'main' : source.item.database || undefined);
  /** The Modify window of a table or column a SQL editor names in the connected catalog (Ctrl+F6, docs/desktop-03600-editor-modify-table.md).
   * uri: the editor, whose own data source is asked first; a SQLite file or console has one (docs/desktop-04690-editor-modify-rows.md). */
  async function modifyNamed({ schema, table, column, view, uri } = {}) {
    if (!vscode.workspace.isTrusted) throw Error('Trust this workspace before using the database connection.');
    const file = typeof uri === 'string' ? vscode.Uri?.parse?.(uri) ?? uri : undefined, mine = file && live()?.ofFile?.(file);
    if (mine) {
      if (typeof table !== 'string' || !table) throw Error('Put the caret on a table, view or column of the data source.');
      const source = writtenSource(mine), name = schemaOfEditor(source, schema);
      if (view) return editors.openView(source, { schema: name, name: table });
      return openTable(source, { schema: name, name: table, target: column ? { kind: 'column', name: column, table } : undefined });
    }
    if (typeof table !== 'string' || !table) throw Error('Put the caret on a table or a column of the connected database.');
    const { source: whole, current, isView } = await mysqlOf(file), own = schema || current, source = inSchema(whole, own);
    if (view || isView(own, table)) return editors.openView(source, { schema: own, name: table });
    return openTable(source, { schema: own, name: table, target: column ? { kind: 'column', name: column, table } : undefined });
  }

  /** File ▸ New ▸ Column, Index, Table or View from an editor: the Create window of a table or view in the schema of the object at
   * the caret, or the Modify window of its table with a new column or index (docs/desktop-04700-editor-object-rows.md). */
  async function newNamed({ schema, table, kind, uri, name } = {}) {
    if (!vscode.workspace.isTrusted) throw Error('Trust this workspace before using the database connection.');
    if (!['column', 'index', 'table', 'view'].includes(kind)) throw Error('Choose a column, index, table or view to create.');
    const file = typeof uri === 'string' ? vscode.Uri?.parse?.(uri) ?? uri : undefined, mine = file && live()?.ofFile?.(file);
    let source, own;
    if (mine) {
      source = writtenSource(mine); own = schemaOfEditor(source, schema);
    } else {
      const made = await mysqlOf(file);
      own = schema || made.current; source = inSchema(made.source, own);
    }
    if (kind === 'view') return editors.openView(source, { schema: own });
    const newName = typeof name === 'string' && name && name.length <= 128 ? name : undefined;
    if (kind === 'table') return editors.open(source, { schema: own, newName });
    if (typeof table !== 'string' || !table) throw Error('Put the caret on a table of the data source.');
    return openTable(source, { schema: own, name: table, add: kind, newName });
  }
  /** Refresh schema at a name that is not known: what the data source of an editor holds is read again, in MySQL and MariaDB the schema its console stands in. */
  async function refreshNamed({ uri } = {}) {
    if (!vscode.workspace.isTrusted) throw Error('Trust this workspace before using the database connection.');
    const file = typeof uri === 'string' ? vscode.Uri?.parse?.(uri) ?? uri : undefined, mine = file && live()?.ofFile?.(file); if (mine) return live().refresh(mine);
    const observed = file && await execute('rocketbrain.consoleToolbar.schemaState', file); if (!observed?.profileId || !observed.database) throw Error('Connect the data source of this console first.');
    return execute('rocketbrain.schemaCatalog.introspectSchema', { profileId: observed.profileId, schema: observed.database });
  }
  /** Edit Data (F4) for a name in an editor: the data tab of that table or view, with the first cell of a named column chosen. */
  async function editDataNamed({ schema, table, column, view, uri } = {}) {
    if (!vscode.workspace.isTrusted) throw Error('Trust this workspace before using the database connection.');
    if (typeof table !== 'string' || !table) throw Error('Put the caret on a table, view or column of the data source.');
    const file = typeof uri === 'string' ? vscode.Uri?.parse?.(uri) ?? uri : undefined, mine = file && live()?.ofFile?.(file);
    const object = { name: table, ...schema ? { schema } : {}, kind: view ? 'view' : 'table' }, options = column ? { column } : {};
    if (mine) return live().openTable(mine, object, undefined, options);
    const { current, openData } = await mysqlOf(file, { writes: false });
    return openData({ ...object, ...!schema && { schema: current } }, options);
  }

  const transfer = createDataTransfer(vscode, { execute, sources: places, withProgress, memory });
  /** The window can make a table in any schema of any data source it offers. */
  async function importData(request) {
    try { return await transfer.importData(request); } finally { for (const id of [...written]) { written.delete(id); await readAgain(id, sources.has(id) ? sources.shown?.(id) ?? [] : []); } }
  }
  /** The tables and views the selected rows stand for, with their data source. */
  async function dataOf(item, items, only) {
    // A folder of columns, keys or the like stands for its table.
    const rows = several(item, items), source = sameSource(rows), holder = row => /^(?:columns|keys|foreignKeys|indexes|checks|triggers)$/u.test(treePlace(row)?.place ?? '') && [...upwards(row)].find(node => ['table', 'view'].includes(treePlace(node)?.place)) || row;
    const targets = ownOnes(source, (await Promise.all(rows.map(row => targetsOf(holder(row), children)))).flat()).filter(target => (only ?? ['table', 'view']).includes(target.kind));
    if (!targets.length) throw Error(`Select a ${only ? 'table' : 'table or view'} in Database Explorer.`);
    return { source, targets };
  }
  async function exportData(item, items) {
    const { source, targets } = await dataOf(item, items);
    return transfer.exportData(source, targets.map(({ schema, name, kind }) => ({ schema, name, kind })));
  }
  // `to`: { source, schema } of the row that the tables were let go on.
  async function copyTable(item, items, to) {
    const { source, targets } = await dataOf(item, items); source.assertCurrent();
    if (source.family === 'jdbc' && targets.some(target => target.node?.isCurrent?.() === false)) throw jdbcTransfer.changed();
    return importData({ from: targets.map(({ schema, name, kind }) => ({ kind: 'table', source: source.id, schema, name, place: `${schema ? `${schema} ` : ''}[${source.name}]`, dataOnly: true, ...(kind === 'view' && { view: true }) })), ...(to?.source !== undefined && { to }) });
  }
  /** Where rows that are brought to a row of the tree go: { to: { source, schema, table }, assertCurrent }. */
  function destinationOf(row) {
    const source = sourceOf(row), target = targetOf(row);
    assertWritable([row], source);
    const schema = (target?.schema || undefined) ?? [...upwards(row)].map(node => node.schemaName ?? (node.kind === 'source-schema' ? node.label : undefined)).find(Boolean) ?? (source.destination?.isNameless ? source.destination.schema : source.names.current);
    if (source.family === 'jdbc' && !source.destination) throw Error('Select a connected, writable PostgreSQL, H2, HSQLDB, Derby, Firebird or DuckDB data source. Read-only PostgreSQL profiles cannot import data.');
    const isThere = () => {
      if (!source.destination) return;
      if ([...upwards(row)].some(node => node.isCurrent?.() === false)) throw jdbcTransfer.changed();
      source.destination(schema);
    };
    isThere();
    return { to: { source: source.id, schema, ...(target?.kind === 'table' && { table: target.name }) }, assertCurrent() { source.assertCurrent(); isThere(); } };
  }
  async function importFiles(item) {
    const place = destinationOf(selected(item));
    const files = await vscode.window.showOpenDialog({ title: 'Import Data from File(s)', canSelectMany: true, openLabel: 'Open' });
    if (!files?.length) return { state: 'cancelled' };
    place.assertCurrent();
    return importData({ from: files.map(file => ({ kind: 'file', path: file.fsPath })), to: place.to });
  }
  /** What is let go on a schema or a table (db/explorer-drag-vscode.js): `rows` of tables and views, or the paths of `files`. */
  async function dropInto(item, _items, { rows, files } = {}) {
    const { to } = destinationOf(selected(item));
    return rows ? execute('rocketbrain.db.tree.copyTable', rows[0], rows, { source: to.source, schema: to.schema }) : importData({ from: files.map(file => ({ kind: 'file', path: file })), to });
  }
  /** Run ▸ Import Data from File(s)… puts the files into the data source of the SQL editor in front, at the schema it works in. */
  async function importIntoEditor() {
    const uri = vscode.window.activeTextEditor?.document?.uri, editor = uri && database.describeEditorFile?.(uri);
    if (!editor?.profileId) throw Error('Open a query console, or choose a data source for this file.');
    const source = places.ofId(editor.profileId);
    if (source.isReadOnly) throw Error(READ_ONLY);
    const schema = editor.database || source.destination?.schema || source.names.current || (source.family === 'sqlite' ? 'main' : undefined);
    if (source.family === 'jdbc') {
      if (editor.readOnly) throw Error(READ_ONLY);
      if (!source.destination) throw Error('Connect a supported import destination in Database Explorer.');
      source.destination(schema);
    }
    const files = await vscode.window.showOpenDialog({ title: 'Select Path', canSelectMany: true, openLabel: 'Open' });
    if (!files?.length) return { state: 'cancelled' };
    source.assertCurrent();
    if (source.destination) {
      const current = database.describeEditorFile(uri);
      if (current?.profileId !== editor.profileId || current.database !== editor.database || current.readOnly) throw jdbcTransfer.changed();
      source.destination(schema);
    }
    return importData({ from: files.map(file => ({ kind: 'file', path: file.fsPath })), to: { source: source.id, schema } });
  }
  function runScript(item) {
    const row = selected(item), source = sourceOf(row);
    source.assertCurrent();
    return scripts().runOn({ id: source.id, namespace: schemaOf(row, source) });
  }

  const renamePreviews = createRenamePreview(vscode, database, { execute, withProgress, subscriptions });
  /** The tabs in which the definitions of a server are changed, for what Rename finds in them. */
  const definitionsOf = source => ({
    of({ kind, schema, name, table, oid }) {
      if (source.isReadOnly) return undefined;
      if (source.family === 'mysql') return objectSources.tableDefinition({ schema, name, kind }, undefined, kind === 'trigger' ? { name: table, kind: 'table' } : undefined, { sourceId: source.id });
      return oid ? stored.routineTab(source, schema, { name, specific: `${name}_${oid}` }, kind) : undefined;
    },
    isChanged: given => objectSources.draftOf(given) !== undefined,
    keep: (given, now) => objectSources.keepDraft(given, now),
    // The rows get their colour.
    show: () => database.refreshDatabaseExplorer?.()
  });
  /** An SQL file of the project that belongs to no data source is read with the only one that speaks its dialect, or with the one in front. */
  function speaks(source, uri) {
    const ids = speakers(uri), isFront = sources.front()?.id === source.id;
    return ids ? ids.includes(source.id) && (ids.length === 1 || isFront) : source.family === 'mysql' && isFront;
  }
  /** The address of the definition of a row while it has changes that were not submitted. */
  function draftOfRow(row) {
    if (!objectSources.hasDrafts?.()) return undefined;
    if (namePlace(row)?.place === 'routine') { const own = isStored(row) && stored.identityOfRow(row); return own ? objectSources.draftOf(own) : undefined; }
    const target = targetOf(row); if (!target || !['view', 'trigger', 'procedure', 'function'].includes(target.kind)) return undefined;
    const { kind, schema, name } = target, object = { schema, name, kind };
    if (target.family === 'mysql') { const { id } = belongingOf(row), { id: own, profile } = id === undefined ? {} : sources.record(id); return profile && objectSources.draftOf({ key: `mysql:${own}`, object, source: profile.name }); }
    const item = kind === 'view' ? live()?.ofNode(row) : undefined; return item && objectSources.draftOf({ key: `${item.engine}:${item.id}`, object, source: item.name });
  }
  database.attachRowAddress?.(row => { try { return draftOfRow(row); } catch { return undefined; } });
  const renameOptions = 'rocketbrain.database.sqlite.renameSearch';
  let preview;
  async function rename(item) {
    const row = selected(item), source = sourceOf(row), target = targetOf(row);
    if (!target || target.kind === 'schema') throw Error('Select an object to rename.');
    if (treePlace(row).fixed || source.isReadOnly && !isGuarded(source.id)) throw Error(READ_ONLY);
    if (!await mayRename(source)) return { state: 'cancelled' };
    // A driver tells of a unique key by its index: what is renamed is the constraint behind it.
    return renameTarget(source, source.family === 'jdbc' ? (await withConstraints([target], source))[0] : target, row);
  }
  /** Rename… (Shift+F6) of a table, view or column a SQL editor names: the Rename window of DataGrip 2026.3 for that object of the
   * editor's data source (docs/desktop-04760-console-rename.md). uri: the editor, whose own SQLite data source is asked first. */
  async function renameNamed({ schema, table, column, view, uri } = {}) {
    if (!vscode.workspace.isTrusted) throw Error('Trust this workspace before using the database connection.');
    if (typeof table !== 'string' || !table) throw Error('Put the caret on a table, view or column of the data source.');
    const file = typeof uri === 'string' ? vscode.Uri?.parse?.(uri) ?? uri : undefined, mine = file && live()?.ofFile?.(file);
    let source, own;
    if (mine) {
      // Every engine that has a word for it takes a new name; tree-objects.js refuses for the others.
      if (mine.readOnly) throw Error(READ_ONLY);
      source = liveSource(mine, mine.engine === 'sqlite' ? 'sqlite' : 'jdbc'); own = schemaOfEditor(source, schema);
    } else {
      const made = await mysqlOf(file, { renames: true });
      source = made.source; own = schema || made.current;
    }
    if (!await mayRename(source)) return { state: 'cancelled' };
    const target = typeof column === 'string' && column ? { family: source.family, kind: 'column', schema: own, name: column, table, tableKind: view ? 'view' : 'table' }
      : { family: source.family, kind: view ? 'view' : 'table', schema: own, name: table };
    return renameTarget(source, target, undefined, file);
  }
  /** `given(name)`: the statements for a new name, for what `renamer` does not know. */
  async function renameTarget(whole, target, row, file = vscode.window.activeTextEditor?.document.uri, given = undefined) {
    const source = inSchema(whole, target.schema), writer = given ?? await renamer(target, source.names, source.script);
    const physical = target.kind === 'table' || target.kind === 'column' && target.tableKind === 'table';
    const current = file?.scheme === 'file' && database.describeEditorFile?.(file)?.profileId === source.id ? file : undefined;
    const isLite = source.family === 'sqlite' && physical && target.schema === 'main', isServer = !source.ofConsole && (source.family === 'mysql' || source.family === 'jdbc' && (isPostgresql(source.item) || readsTexts(source.item.dialect)));
    // Without what was read of its schema nobody knows which names mean the object: it only gets its new name then.
    const subject = isServer && ['table', 'view', 'column', 'procedure', 'function'].includes(target.kind) ? await usages()?.subjectOf(source.id, target).catch(() => undefined) : undefined;
    const scopes = isLite || subject ? renamePreviews.renameScopes(current, places.runnable()) : undefined;
    preview = writer;
    let answer;
    try { answer = await execute('rocketbrain.desktop.renameObject', { kind: WORDS[target.kind] ?? target.type ?? target.kind, name: target.name ?? `${target.kind} #${target.number}`, preview: PREVIEW,
      ...scopes && { scopes, search: memory?.get(renameOptions) }, ...source.family === 'mysql' && { source: source.name } }); }
    finally { if (preview === writer) preview = undefined; }
    if (!answer?.name) return { state: 'cancelled' };
    source.assertCurrent();
    // The names of tables and columns also stand in the SQL files of the project, which speak to the source of Database Explorer.
    const named = source.family === 'mysql' && !source.ofConsole && sources.front()?.id === source.id && target.schema === source.names.current && physical;
    const inFiles = options => named ? renames().sourceRename({ kind: target.kind, database: target.schema, table: target.table ?? target.name, ...(target.kind === 'column' && { column: target.name }) }, answer.name, options).catch(() => undefined) : undefined;
    // The preview has the SQL files. The SQL inside Java files goes with the statement.
    const java = scopes && (answer.scope ?? 'project') === 'project' ? await inFiles({ javaOnly: true }) : undefined;
    const rename = async options => {
      trusted(); source.assertCurrent();
      const result = await run(source, writer(answer.name), 'Rename', options);
      if (java && result.state === 'applied' && !await java.write()) void vscode.window.showWarningMessage(`SQL in Java files of the project still uses the name '${target.name}'.`);
      if (result.state === 'applied') await virtualObjects?.renamed(source.id, target, answer.name);
      if (result.state === 'applied' && row) await selectRenamed(row, answer.name).catch(() => undefined);
      return result;
    };
    if (scopes) {
      const scope = scopes.find(item => !item.off && item.id === (answer.scope ?? 'project'));
      if (!scope) throw Error('Choose an available scope for this data source.');
      await memory?.update(renameOptions, { loaded: answer.loaded === true, comments: answer.comments !== false, text: answer.text !== false });
      const engine = isLite ? sqliteRename(database, { source, target }) : serverRename(database, { source, subject, usages: usages(), definitions: definitionsOf(source), speaks: uri => speaks(source, uri) });
      return renamePreviews.start({ engine, source, target: subject?.target ?? target, current, scope, answer, rename, toConsole: () => newConsole(source, statements(writer(answer.name))) });
    }
    const files = await inFiles();
    const result = await rename();
    if (files && result.state === 'applied' && !await files.write()) {
      void vscode.window.showWarningMessage(`SQL files of the project still use the name '${target.name}'.`);
    }
    return result;
  }

  /** Opens the definition of an object with the caret on it. A part is shown in the definition of its table. */
  function goToDdl(item) {
    // A row of a DDL data source goes to its place in the SQL file.
    const chosen = item ?? database.selectedDatabaseExplorerItem?.();
    if (chosen?.ddlAt) return execute('rocketbrain.db.ddl.open', chosen);
    const row = selected(item); if (isStored(row)) return stored.goTo(row);
    const source = sourceOf(row), target = targetOf(row);
    if (!target) throw Error('Select one object to go to.');
    const { kind, schema, name, table, tableKind } = target, place = table && kind !== 'trigger' ? { kind, name } : undefined;
    if (source.family === 'mysql') {
      const object = { schema, name: place ? table : name, kind: place ? tableKind : kind };
      return objectSources.openTableDefinition(object, place, kind === 'trigger' ? { name: table, kind: 'table' } : undefined, { sourceId: source.id });
    }
    if (source.family === 'sqlite') return execute('rocketbrain.sqlite.openSavedDefinition', { profileId: source.id, revision: source.item.revision, name: place ? table : name, kind: kind === 'trigger' ? kind : place ? tableKind : kind, table, place });
    return objectSources.openSourceDefinition(jdbcDefinition(source, target));
  }
  /** The definition of a table of a JDBC driver as object-source-vscode.js takes it, with the place of a part of it. */
  function jdbcDefinition(source, target) {
    const { kind, schema, name, table, tableKind } = target, place = table && kind !== 'trigger' ? { kind, name } : undefined;
    if (kind === 'view' || kind === 'column' && tableKind === 'view') {
      const view = ofView(target), object = { schema, name: view.name, kind: 'view' };
      if (isPostgresql(source.item) && view.type !== 'materialized view') return postgresqlView(source, object);
      const read = async () => {
        const text = await source.script(view, { qualified: false, heading: true });
        return { text, at: placeOf(text, 'view', source.names.label(view.name)), dialect: source.names.dialect };
      };
      return { key: `${source.item.engine}:${source.id}`, object, source: source.name, read,
        alive: () => live().find(source.id)?.revision === source.item.revision, openData: () => live().openTable(source.item, object) };
    }
    if ((place ? tableKind : kind) !== 'table') throw Error('The JDBC driver gives no definition of this object.');
    const own = place ? table : name, { label } = source.names;
    const read = async () => {
      // The table of a part is read by the row of the table, which does not stand above a key that is shown below the schema.
      const { detail } = await source.readOf(target), text = jdbcTable({ name: own, detail, dialect: source.names.dialect, naming: source.names.naming, schema });
      // A unique index stands in the text as an index or as a constraint of its table.
      const partAt = () => placeOf(text, kind, label(name)) || (kind === 'key' ? placeOf(text, 'index', label(name)) : kind === 'index' ? placeOf(text, 'key', label(name)) : 0);
      return { text, at: place ? place.name == null ? 0 : partAt() : placeOf(text, 'table', label(own)), dialect: source.names.dialect };
    };
    return { key: `${source.item.engine}:${source.id}`, object: { schema, name: own, kind: 'table' }, source: source.name, read,
      alive: () => live().find(source.id)?.revision === source.item.revision, openData: () => live().openTable(source.item, { name: own, schema, kind: 'table' }) };
  }
  /** What the tab of a view or routine of PostgreSQL reads and submits. `moved(name, oid)` is told what the tab stands for then, and `open(saved)` opens an object that got another name. */
  function postgresqlChanges(source, kind, schema, { moved = () => {}, open }) {
    const { naming, label, prefix } = source.names, options = { naming, label, prefix: prefix({ schema }), editing: !source.isReadOnly };
    return { options, ...options.editing && { migration: { ...postgresqlEditing({ source, kind, schema, options, moved, toConsole: text => newConsole(source, text) }), open } } };
  }
  function postgresqlView(source, object) {
    const { schema, name } = object, { options, migration } = postgresqlChanges(source, 'views', schema, { open: saved => objectSources.openSourceDefinition(postgresqlView(source, { ...object, name: saved.name })) });
    const read = async () => {
      const found = await source.ask(query => readPostgresql(query, 'views', schema, { name }, options)); if (!found) throw Error(`${name} is no longer there. Refresh Database Explorer.`);
      return { text: found.text, at: found.at, base: found.base, dialect: 'postgresql' };
    };
    return { key: `${source.item.engine}:${source.id}`, object, source: source.name, read, migration,
      alive: () => live().find(source.id)?.revision === source.item.revision, openData: () => live().openTable(source.item, object) };
  }
  /** The same for a SQLite file. Its tab is the one that rocketbrain.sqlite.openSavedDefinition opens. */
  function sqliteDefinition({ id, name: source, item }, { kind, name, table, tableKind }) {
    const place = table ? { kind, name } : undefined, own = place ? table : name;
    return { key: 'sqlite:' + id, object: { schema: 'main', name: own, kind: 'table' }, source, alive: () => live().find(id)?.revision === item.revision,
      ...sqliteObjectSource(live(), id, item.revision, item.route().file, own, { ...place && { place } }),
      openData: () => live().openTable(item, { name: own, schema: 'main', kind: place ? tableKind : kind }) };
  }
  /** Where the definition of a table, view or column stands that a console or a file of a live data source names, as Find Usages names it. Undefined for another file. */
  async function locateDefinition(file, target) {
    const item = vscode.workspace.isTrusted ? live()?.ofFile?.(file) : undefined;
    if (!item) return undefined;
    const lite = item.engine === 'sqlite', source = liveSource(item, lite ? 'sqlite' : 'jdbc');
    return objectSources.locateSourceDefinition(lite ? sqliteDefinition(source, target) : jdbcDefinition(source, target));
  }
  /**
   * The same in a data source that is named by its id, for a file that belongs to none. Nothing is connected for it: of a source without a connection there is the table of MySQL and MariaDB
   * that was read, and a SQLite file, which needs none.
   */
  async function locateIn(id, target) {
    if (!vscode.workspace.isTrusted) return undefined; const item = live()?.find?.(id), { kind, name, schema, table, tableKind } = target;
    if (item) { const isLite = item.engine === 'sqlite'; return isLite || live().catalogKey(id) ? objectSources.locateSourceDefinition(isLite ? sqliteDefinition(liveSource(item, 'sqlite'), target) : jdbcDefinition(liveSource(item, 'jdbc'), target)) : undefined; }
    const object = { schema, name: table ?? name, kind: table ? tableKind ?? 'table' : kind }; if (!await objectSources.canShow(id, object)) return undefined;
    return objectSources.locateSourceDefinition(objectSources.tableDefinition(object, table ? { kind, name } : undefined, undefined, { sourceId: id }));
  }
  async function editData(item) {
    // F4 can arrive before the keys know that a data source was selected after an object.
    if (!treePlace(item ?? database.selectedDatabaseExplorerItem?.())) return execute('rocketbrain.connections.openFocusedDatabaseObject');
    const row = selected(item), source = sourceOf(row), target = targetOf(row), name = target?.table ?? target?.name, kind = target?.table ? target.tableKind : target?.kind;
    if (!['table', 'view'].includes(kind)) throw Error('Select a table or view in Database Explorer.');
    // The tab connects its data source, and says itself why that failed.
    if (source.family === 'mysql') return database.openMysqlObjectData({ schema: target.schema, name, kind }, undefined, { sourceId: source.id });
    return live().openTable(source.item, [...upwards(row)].find(node => node.objectTarget)?.objectTarget.object ?? { name, schema: target.schema, kind });
  }
  /** Ctrl+C: the names alone, the same text that a row gives an editor it is dragged into. */
  const copyNames = (item, items) => copy(textOf(several(item, items)));
  function copyReference(item, items) {
    const rows = several(item, items), known = new Map();
    // The names alone need no connection, and say the same whichever server the source leads to by now.
    const namesOfRow = row => { if (treePlace(row).family !== 'mysql') return sourceOf(row).names; const { id } = belongingOf(row); if (!known.has(id)) known.set(id, namesIn(id)); return known.get(id); };
    return copy(rows.map(row => {
      const names = namesOfRow(row), target = targetOf(row), parts = (target.kind === 'schema' ? [target.name] : [target.schema, target.table, target.name]).filter(part => part !== undefined && part !== null);
      if (!parts.length) throw Error('This engine has no schemas, so this row has no name to copy.');
      return parts.map(names.label).join('.');
    }).join('\n'));
  }
  function runRoutine(item) {
    const row = selected(item), { kind } = targetOf(row);
    return execute(kind === 'function' ? 'rocketbrain.db.explorer.runFunction' : 'rocketbrain.db.explorer.runProcedure', row);
  }

  const passed = Object.fromEntries(Object.entries(ACTIONS).map(([name, [command, ...kinds]]) => [name, (item, items) => {
    const row = selected(item), at = treePlace(row).family === 'mysql' ? [...upwards(row)].find(node => kinds.includes(node.kind)) : row;
    if (!at) throw Error('Select another object in Database Explorer.');
    return execute(command, at, ...(at === row && items?.length > 1 ? [items] : []));
  }]));
  // A data source has no place in this tree; its Refresh is the one of the source.
  /** What is refreshed for each of the chosen rows is for that command to say. */
  const refresh = (item, items) => {
    const real = (items?.length > 1 ? items : !item && database.selectedDatabaseExplorerItems?.() || []).map(row => row?.virtualKind ? ownerOf(row) : row), all = [...new Set(real)], [, ...kinds] = ACTIONS.refresh, given = item ?? database.selectedDatabaseExplorerItem?.(), row = given?.virtualKind ? ownerOf(given) : given;
    // The external objects file is read again with the source, also where nobody saw that it changed.
    for (const id of new Set([row, ...all].filter(Boolean).map(at => virtualObjects?.idOf(at)))) if (id !== undefined) void virtualObjects.refresh(id);
    // The multi-source Explorer knows which table owns a key or trigger.
    // Replacing the selection with ancestors here loses that information.
    if (database.sources && row) return execute(ACTIONS.refresh[0], row, ...(all.length > 1 && all.includes(row) ? [all] : []));
    const whole = node => treePlace(node)?.family === 'mysql' ? [...upwards(node)].find(({ kind }) => kinds.includes(kind)) ?? node : node;
    return all.length > 1 && all.includes(row) ? execute(ACTIONS.refresh[0], whole(row), all.map(whole)) : treePlace(row) ? passed.refresh(item && row) : execute(ACTIONS.refresh[0], ...(item ? [row] : []));
  };
  const virtualRows = createVirtualRows(vscode, { virtualObjects, execute, editors, sourceOf, inSchema, several, copy,
    isWritten: (source, row) => !source.isReadOnly && !treePlace(row).fixed && (source.family !== 'jdbc' || isPostgresql(source.item)) });
  const adds = Object.fromEntries(Object.entries({ newColumn: 'column', newKey: 'key', newForeignKey: 'foreignKey', newIndex: 'index', newCheck: 'check', newTrigger: 'trigger' }).map(([name, add]) => [name, item => editObject(item, { add })]));
  // Find Usages of a table, a view or a column, in every engine (docs/desktop-04580-sql-find-usages.md).
  // SQL Generator of a schema, a folder of tables or views, a table or a view opens its tool window (docs/desktop-04640-sql-generator.md).
  // SQLite writes the text itself; MySQL, MariaDB and the engines of JDBC drivers use the statements of Generate DDL, Truncate and Drop
  // (docs/desktop-04650-sql-generator-engines.md).
  async function sqlGenerator(item) {
    const row = selected(item), { family, place } = treePlace(row);
    if (!['schema', 'tables', 'views', 'table', 'view'].includes(place)) throw Error('SQL Generator works on a schema, a folder of tables or views, a table or a view.');
    if (!generator) throw Error('The SQL Generator window is not available.');
    const source = sourceOf(row), toConsole = text => newConsole(inSchema(source, schemaOf(row, source)), text);
    tellCut([row]);
    const dumps = { dump: () => dumpOf(row), reads: readsOf(source.names.dialect ?? family) };
    if (family !== 'sqlite') return generator.show({ ...dumps, generate: otherText(row, source, family, place), console: toConsole, can: CAN[family] ?? canOf(source.names), reformat: layoutOf(source.names.dialect ?? family) });
    const what = ['table', 'view'].includes(place) ? targetOf(row) : await folderOf(row, source);
    return generator.show({ ...dumps, generate: options => source.script(what, { generator: options }), console: toConsole, can: CAN.sqlite, reformat: layoutOf('sqlite') });
  }
  /** Reformat generated code: the text as the code style of SQL lays it out. */
  const layoutOf = dialect => text => createSqlFormatter(vscode, { dialectOf: () => dialect }).lay(undefined, text, {}).text;
  /** The text of SQL Generator for the engines whose text SQLite does not write. */
  function otherText(row, source, family, place) {
    const byName = (one, other) => one.name < other.name ? -1 : one.name > other.name ? 1 : 0;
    let isToldOfLeft = false;
    // Views go before the tables they read, a table that refers to others before them, and routines last.
    async function objects() {
      const found = place === 'schema' ? (await Promise.all((await children(row)).map(child => targetsOf(child, children)))).flat() : await targetsOf(row, children);
      const of = kinds => found.filter(target => kinds.includes(target.kind));
      return [...of(['view']).sort(byName), ...await inTurn(source, of(['table'])), ...of(['procedure', 'function']).sort(byName)];
    }
    return async ({ mode = 'create', qualify = 'auto', ifExists = false, cascade = false, place: keys = 'column', surrogate = false } = {}) => {
      source.assertCurrent();
      if (mode === 'truncate') return truncateAll(await inTurn(source, await tablesOf(row, children)), source.names).map(text => text + '\n\n').join('');
      if (mode === 'drop') return (await objects()).map(target => dropSql(target, source.names, { qualify, ifExists, cascade }) + '\n\n').join('');
      const qualified = { always: true, never: false }[qualify], options = { ...(mode === 'asIs' && { original: true }), ...(qualified !== undefined && { qualified }), ...(mode === 'create' && { place: keys, surrogate }) };
      const folder = ['schema', 'tables', 'views'].includes(place);
      if (family === 'jdbc') {
        if (mode === 'asIs') throw Error('The JDBC driver gives no text of its own for these objects.');
        if (!folder) return source.script(targetOf(row), options);
        const text = await jdbcScript(source, row, qualified, !isToldOfLeft, { place: keys, surrogate });
        isToldOfLeft = true;
        return text;
      }
      return source.script(folder ? await folderOf(row, source) : targetOf(row), options);
    };
  }
  /**
   * What Dump to DDL Data Source writes for a row (docs/desktop-04840-dump-to-ddl.md): its data source and the tables, views, routines and the like in
   * it: { id, name, dialect, left, schemas, notes, objects: [{ schema, kind, name, write({ qualify, place }) }] }. `left` counts what the engine gives no text for, `schemas` are those that are
   * written as a whole. Undefined when the question for the schemas was left.
   */
  const SYSTEM = new Set(['information_schema', 'mysql', 'performance_schema', 'sys']);
  /** The schemas of a MySQL or MariaDB source that is written as a whole, which need not be connected. Where the server has more than Database Explorer shows, it is asked which are meant. */
  async function dumpedSchemas(source) {
    const shown = [...sources.shown(source.id)]; await source.connect();
    const more = (await schemasOf(source.id)).filter(name => !SYSTEM.has(String(name).toLowerCase()) && !shown.includes(name)); if (!more.length) return shown.length ? shown : [schemaIn(sources.record(source.id))].filter(Boolean);
    if (!shown.length) return more; const many = names => names.length > 6 ? `${names.slice(0, 6).join(', ')} and ${names.length - 6} more` : names.join(', ');
    return (await vscode.window.showQuickPick([{ label: 'Schemas Shown in Database Explorer', description: many(shown), names: shown }, { label: 'All Schemas', description: many([...shown, ...more]), names: [...shown, ...more] }], { title: 'Dump to DDL Data Source · Schemas' }))?.names;
  }
  const ONE_OF = { sequences: 'sequence', types: 'type', constants: 'constant', exceptions: 'exception', packages: 'package', synonyms: 'synonym', triggers: 'trigger', rules: 'rule' };
  async function dumpOf(item) {
    const chosen = item ?? database.selectedDatabaseExplorerItem?.();
    if (!chosen) throw Error('Select a data source in Database Explorer.');
    const row = await database.liveRows?.ready(chosen) ?? chosen, place = treePlace(row)?.place;
    const source = place ? sourceOf(row) : places.ofId(live()?.ofNode(row)?.id ?? [...upwards(row)].find(node => node.kind === 'profile')?.profileId), { family } = source;
    const known = target => ['table', 'view', 'procedure', 'function'].includes(target.kind) && !(family === 'sqlite' && /^sqlite_/iu.test(target.name));
    async function inside(schemaRow) {
      const { name: schema } = targetOf(schemaRow);
      if (family === 'mysql') return (await source.objects(schema)).map(object => ({ schema, ...object }));
      if (family === 'sqlite') return ((await readOutline(source.item.route().file)).schemas.find(one => one.name === schema)?.objects ?? []).filter(object => !object.system && !/^sqlite_/iu.test(object.name))
        .map(object => ({ schema, name: object.name, kind: object.kind === 'view' ? 'view' : 'table' }));
      return jdbcObjects(schemaRow);
    }
    // A column, a key and the like stand for their table, whose row is above theirs.
    const own = target => target.table ? { schema: target.schema, kind: target.tableKind, name: target.table, node: target.node,
      type: targetOf([...upwards(target.node)].find(node => node.objectTarget))?.type } : target;
    const named = !place && family === 'mysql' ? await dumpedSchemas(source) : undefined; if (!place && family === 'mysql' && !named) return undefined;
    const isWhole = !place || place === 'schema', whole = place ? [row] : named ? [] : await schemaRows(row), schemas = isWhole ? named ?? whole.map(at => targetOf(at).name) : undefined, found = [];
    // One schema after the other: each asks the server for the names in it.
    if (!isWhole) found.push(...(await targetsOf(row, children)).map(own).filter(known)); else if (named) for (const schema of named) found.push(...(await source.objects(schema)).map(object => ({ schema, ...object }))); else found.push(...(await Promise.all(whole.map(inside))).flat());
    const objects = family === 'jdbc' ? found.filter(object => ['table', 'view'].includes(object.kind)) : found;
    // Sequences, types, routines and the like of a driver engine come from its catalog. What belongs to a table stands in the file of that.
    const extensions = new Set(), untold = new Set(), read = new Set(), behind = new Map(), notes = [], { naming } = source.names, kinds = family === 'jdbc' && isWhole ? kindsOf(source.item.dialect) : [];
    for (const schema of kinds.length ? schemas : []) {
      let parts; try { parts = await source.ask(query => readSchemaObjects(source.item.dialect, query, schema, { extensions, left: untold })); } catch (error) { if (/_CANCELLED$/u.test(error.code ?? '')) throw error; notes.push(`The catalog of the server could not be read: ${error.message}`); break; }
      for (const kind of kinds) read.add(kind);
      for (const { kind, item: part, turn, table, write: text } of parts) {
        const owner = table === undefined ? undefined : objects.find(object => object.schema === schema && object.name === table), written = ({ qualify = 'auto' } = {}) => text({ naming, qualified: qualify !== 'never' });
        if (owner) behind.set(owner, [...behind.get(owner) ?? [], written]); else objects.push({ schema, kind: kind === 'routines' ? part.type === 'PROCEDURE' || part.kind === 'p' ? 'procedure' : 'function' : ONE_OF[kind] ?? 'object', name: part.name, turn, written });
      }
    }
    if (!objects.length) throw Error('There is no table, view or routine to write.');
    if (family === 'jdbc') tellCut(whole);
    // The tables of a driver are read together when the first of them is written.
    let details;
    const skipped = new Set();
    const fromDriver = async (object, qualify, where) => {
      const tables = objects.filter(one => !one.written);
      details ??= detailsOf(source, tables).then(list => {
        for (const kind of skippedKinds(whole, list, false, read.has('triggers'))) if (!read.has(kind)) skipped.add(kind);
        return list;
      });
      const detail = (await details)[tables.indexOf(object)], view = object.kind === 'view';
      if (view && !detail.viewDefinition && detail.columns && (!place || place === 'schema')) return undefined;
      return (view ? jdbcView : jdbcTable)({ name: object.name, type: object.type, detail, dialect: source.names.dialect, naming: source.names.naming, schema: object.schema, qualified: qualify !== 'never', heading: false, ...(!view && canOf(source.names).place && !(where === 'after' && canOf(source.names).after === false) && { place: where }) });
    };
    const withParts = async (object, qualify, where) => { const text = await fromDriver(object, qualify, where); return text === undefined ? undefined : [text, ...(behind.get(object) ?? []).map(part => part({ qualify }))].map(part => part.trimEnd()).join('\n\n') + (behind.has(object) ? '\n' : '\n\n'); };
    const write = object => object.written ?? (({ qualify = 'auto', place: where = 'column' } = {}) => family === 'jdbc' ? withParts(object, qualify, where) : family === 'sqlite' ? source.script(object, { generator: { mode: 'create', qualify, place: where, ifExists: false, cascade: false } })
      : source.script(object, { place: where, ...qualify !== 'auto' && { qualified: qualify === 'always' } }));
    if (extensions.size) notes.push(ofExtensions(extensions).replace('the script', 'the files')); if (untold.size) notes.push(ofUntold(untold).replace('the script omits', 'the files omit'));
    return { id: source.id, name: source.name, dialect: source.names.dialect ?? family, left: found.filter(object => !objects.includes(object)).length, ...schemas && { schemas }, notes,
      ...(family === 'jdbc' && { skipped }), objects: objects.map(object => ({ schema: object.schema, kind: object.kind, name: object.name, ...object.turn !== undefined && { turn: object.turn }, write: write(object) })) };
  }
  /**
   * What the window of Import Data and Copy Table asks. The rows of one MySQL or MariaDB source cannot go into another one while only one of them can be
   * connected: the first would lose its connection in the middle. That is told before a table is made.
   */
  function answerTransfer(request) {
    const { action, from, to } = request ?? {}, ids = [from?.kind === 'table' || from?.kind === 'query' && !from.grid ? from.source : undefined, to?.source];
    if (['target', 'statement'].includes(action) && ids[0] !== ids[1] && (sources.maxConnected ?? 1) < 2 && ids.every(id => id !== undefined && sources.has(id)))
      return { error: `Only one MySQL or MariaDB data source can be connected at a time, so the rows of ${sources.record(ids[0]).profile?.name} cannot be copied to ${sources.record(ids[1]).profile?.name}.` };
    return transfer.answer(request);
  }
  const actions = { ...passed, ...adds, ...virtualRows.tree, sqlGenerator, refreshView, dumpDdl: item => execute('rocketbrain.db.ddl.dump', ...(item ? [item] : [])), findUsages: item => execute('rocketbrain.sql.findUsages', usable(item)), showUsages: item => execute('rocketbrain.sql.showUsages', usable(item)), newTable: item => editObject(item, { create: 'table' }), newView: item => editObject(item, { create: 'view' }), newMaterializedView: item => editObject(item, { create: 'materializedView' }), modify: item => editObject(item), modifyNamed, renameNamed, editDataNamed, newNamed, refreshNamed, editorPreview: editors.preview, editorApply: editors.apply, transfer: answerTransfer, exportData, copyTable, importFiles, dropInto, importIntoEditor, runScript, refresh, editData, goToDdl, copyNames, copyReference, runRoutine, rename, drop, dropPrimaryKey, truncate,
    selectAll: item => write('selectAll', item), selectFirst: item => write('selectFirst', item), insertRows: item => write('insertRows', item), updateRows: item => write('updateRows', item), deleteRows: item => write('deleteRows', item),
    viewDefinition: item => write('viewDefinition', item),
    copyDdl: async (item, items) => (item ?? database.selectedDatabaseExplorerItem?.())?.ddlAt ? execute('rocketbrain.db.ddl.copyDdl', item) : copy(madeText(await ddlOfAll(item, items))), copyOriginalDdl: async (item, items) => copy(madeText(await ddlOfAll(item, items, { original: true }))),
    ddlToConsole: async (item, items) => { const row = selected(item), text = madeText(await ddlOfAll(row, items, { toRun: true })); return newConsole(sourceOf(row), text); },
    renameUsagesApply: renamePreviews.renameUsagesApply, renameUsagesClosed: renamePreviews.renameUsagesClosed, renameUsagesConsole: renamePreviews.renameUsagesConsole,
    renamePreview: name => {
      if (!preview) return { error: 'The window was closed.' };
      try { return { text: statements(preview(String(name))) }; } catch (error) { return { error: error.message }; }
    } };
  // Not commands: the data sources, for the other windows that work on them, and the Export Data window of a grid.
  return Object.defineProperties(actions, { places: { value: places }, virtualRows: { value: virtualRows.rows }, dumpOf: { value: dumpOf }, definitionText: { value: row => ddlOf(row) },
    // What src/db/name-rows-vscode.js needs for the rows that the driver only names.
    stored: { value: { goTo: stored.goTo, openNamed: stored.openNamed, textNamed: stored.textNamed, textOf: storedText, drop: dropStored, rename: renameStored, copy, toConsole: async (row, text) => newConsole(liveSource(live().ofNode(row), 'jdbc'), text) } },
    // The console of Generate DDL to Query Console for a row that has no place in a schema (db/server-objects-vscode.js).
    openConsole: { value: (id, text) => newConsole(places.ofId(id), text) },
    // The same by name, for a word of a console: { kind, schema, name, table } as Find Usages names it.
    definitionOf: { value: async (id, target) => places.ofId(id).script(ofView(target), { original: false }) }, locateDefinition: { value: locateDefinition }, locateIn: { value: locateIn }, exportGrid: { value: transfer.exportGrid }, copyGrid: { value: grid => importData(transfer.gridRequest(grid)) } });
}

// What these get is no row: a name in an editor, or a question of a window that is open.
const NO_ROW = new Set(['modifyNamed', 'renameNamed', 'editDataNamed', 'newNamed', 'refreshNamed', 'renamePreview', 'renameUsagesApply', 'renameUsagesClosed', 'renameUsagesConsole', 'transfer', 'importIntoEditor', 'editorPreview', 'editorApply']);

function registerTreeObjects(context, vscode, dependencies) {
  const { database, dbConnections } = dependencies, generator = dependencies.generator ?? registerSqlGeneratorWindow(context, vscode, { memory: dependencies.memory });
  const actions = createTreeObjects(vscode, { ...dependencies, generator, subscriptions: context.subscriptions });
  /** The command of an action on rows. It gets them as they are over the connection of their data source, see db/live-row.js. */
  function onRows(id, action) {
    const run = database.liveRows?.command(id, action); if (!run) return action;
    return (item, items, ...more) => {
      const chosen = database.selectedDatabaseExplorerItems?.() ?? [], row = item ?? database.selectedDatabaseExplorerItem?.();
      // A data source itself has no place in this tree. It is not connected for an action that has nothing to do with it.
      if (row?.kind === 'profile') return action(item, items, ...more);
      // One of several chosen rows stands for all of them, also where only that one is handed over.
      return run(item, items ?? (item && chosen.length > 1 && chosen.includes(item) ? chosen : undefined), ...more);
    };
  }
  for (const [id, name, action] of [...Object.entries(actions).map(([name, action]) => [`rocketbrain.db.tree.${name}`, name, action]), ...Object.entries(actions.virtualRows).map(([name, action]) => [`rocketbrain.db.virtual.${name}`, name, action])]) {
    const run = NO_ROW.has(name) ? action : onRows(id, action);
    context.subscriptions.push(vscode.commands.registerCommand(id, async (...values) => {
      const told = dbConnections?.toldFailures, before = told?.mark?.();
      try { return await run(...values); } catch (error) {
        // Whoever stops the reading of tables knows it, and a balloon may have told why a data source was not connected.
        if (/_CANCELLED$/u.test(error.code ?? '') && !error.isOvertaken) return { state: 'cancelled' };
        if (!told?.isTold?.(error, before)) void vscode.window.showErrorMessage(error.message);
        return undefined;
      }
    }));
  }
  return actions;
}

module.exports = { createTreeObjects, registerTreeObjects };
