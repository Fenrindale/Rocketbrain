'use strict';

const { treePlace, upwards } = require('./tree-place');
const { targetOf, targetsOf, tablesOf, outermost, dependentsFirst, namesOf, dropSql, truncateSql, truncateAll, choicesFor, withConstraints, renamer, template, statements } = require('./tree-objects');
const { driverDetail, unread } = require('./engine-tree');
const { readOutline, readScript, readTable, readDefinition } = require('./sqlite-profile-tree');
const { createTableEditor, sqliteTableModel } = require('./table-editor-vscode');
const { createDataTransfer } = require('./data-transfer-vscode');
const { mysqlView, sqliteView } = require('./view-model');
const { jdbcTable } = require('./jdbc-ddl');
const { switchOf } = require('./live/jdbc-source');
const { inOrder, placeOf } = require('./table-ddl');
const { registerSqlGeneratorWindow } = require('./sql-generator-window-vscode');

const PREVIEW = 'rocketbrain.db.tree.renamePreview';
// The rows the actions of MySQL and MariaDB know. A key, an index or a folder stands for the nearest of them above it.
const ACTIONS = {
  newConsole: ['rocketbrain.db.explorer.newConsole', 'table', 'catalogObject', 'schema', 'catalogSchema', 'profile'],
  newSchema: ['rocketbrain.db.explorer.newSchema', 'schema', 'catalogSchema', 'profile'],
  refresh: ['rocketbrain.db.explorer.refresh', 'column', 'table', 'catalogObject', 'schema', 'catalogSchema', 'profile'],
  documentation: ['rocketbrain.sql.documentationFromExplorer', 'column', 'table'], sqlGenerator: ['rocketbrain.db.explorer.sqlGenerator', 'table'],
  selectSchema: ['rocketbrain.db.explorer.selectSchema', 'profile'], generatePojos: ['rocketbrain.db.explorer.generatePojos', 'table'], importData: ['rocketbrain.db.explorer.importData', 'table'],
  diagram: ['rocketbrain.db.explorer.diagram', 'column', 'table', 'schema'], diagramPopup: ['rocketbrain.db.explorer.diagramPopup', 'column', 'table', 'schema'],
  diagnosticFiles: ['rocketbrain.db.explorer.generateIntrospectorDiagnostics', 'profile']
};
const WORDS = { foreignKey: 'foreign key' };
// What SQL Generator can do for each engine: its Generate choices, Place constraints and DROP CASCADE.
const CAN = { sqlite: { modes: ['create', 'asIs', 'truncate', 'drop'], place: true, cascade: false }, mysql: { modes: ['create', 'asIs', 'truncate', 'drop'], place: false, cascade: true } };
/** The same for the engine of a JDBC driver. IF EXISTS and CASCADE are not in the DROP of every one of them. */
const canOf = names => {
  const { ifExists, cascade } = choicesFor(['table', 'view'].map(kind => ({ kind, name: 'one' })), names);
  return { modes: ['create', 'truncate', 'drop'], place: false, cascade, ...(!ifExists && { exists: false }) };
};
// The boxes of Confirm Drop and what they choose.
const DROP_BOXES = [['ifExists', 'Use IF EXISTS syntax'], ['cascade', 'Use DROP CASCADE syntax']];
const plain = ({ kind, schema, name, table, columns, primary, unique, text, names }) => ({ kind, schema, name, table, columns, primary, unique, text, names });

/** The actions of the rows below a data source in Database Explorer, for every engine. `renames` is registerSchemaRename. */
function createTreeObjects(vscode, { database, dbConnections, objectSources, renames, memory, scripts = () => undefined, generator }) {
  const execute = (command, ...values) => vscode.commands.executeCommand(command, ...values);
  const live = () => dbConnections.liveConsoles, children = async row => await database.databaseExplorerChildren(row) ?? [];
  const selected = item => {
    const row = item ?? database.selectedDatabaseExplorerItem?.();
    if (!row || !treePlace(row)) throw Error('Select an object in Database Explorer.');
    return row;
  };
  /** The rows a command works on: all selected ones when the row it was called for is among them. */
  const several = (item, items) => {
    const row = selected(item), all = items?.length ? items : database.selectedDatabaseExplorerItems?.() ?? [];
    return all.length > 1 && all.includes(row) ? all : [row];
  };

  /** The data source of a row: how it writes names, what it runs statements with, and where its definitions come from. */
  function sourceOf(row) {
    if (!vscode.workspace.isTrusted) throw Error('Trust this workspace before using the database connection.');
    const { family } = treePlace(row);
    if (family === 'mysql') return mysqlSource([...upwards(row)].find(node => node.catalogConnection));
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
      if (!found && !lenient) throw Error(`${name} is not among the tables Database Explorer shows of this data source. Refresh Database Explorer.`);
      return found && { schema: found.schema, detail: await detailOf(found.node) };
    };
    /** The same over a connection that was lent. The row of the table does not read it then, but as there it has to belong to the connection of now. */
    const describe = async (service, what, signal) => {
      const row = [...upwards(what.node)].find(at => at.objectTarget);
      if (!row) return (await readOf(what)).detail;
      return row.isCurrent?.() === false ? unread() : driverDetail(await service.describe(row.objectTarget.object, { signal }), item.dialect);
    };
    const script = family === 'sqlite' ? (what, options) => readScript(item.route().file, plain(what), options) : async (what, options) => {
      if (what.kind === 'view') throw Error('The JDBC driver gives no definition of a view.');
      // A part below a row that does not name its table (src/db/jdbc-vscode.js) would be written as a table of the part's name.
      if (!what.table && what.kind !== 'table') throw Error('The JDBC driver gives no definition of this object.');
      const { schema, detail } = await readOf(what);
      return jdbcTable({ name: what.table ?? what.name, detail, dialect: item.dialect, naming: live().namingOf?.(item), schema, qualified: true, heading: false, ...(what.table && { only: what }), ...options });
    };
    return { family, id: item.id, name: item.name, item, names: namesOf({ family, dialect: item.dialect, current: item.database, naming: live().namingOf?.(item) }), script, readOf, describe,
      tableModel: async ({ name }) => sqliteTableModel(await readTable(item.route().file, name)),
      viewModel: async ({ name }) => { const { view } = await readTable(item.route().file, name); if (!view) throw Error(`${name} is no longer a view. Refresh Database Explorer.`); return sqliteView(view); },
      run: (sql, options) => live().run(item, sql, options), lend: (work, options) => live().lend(item, work, options), assertCurrent() { if (live().find(item.id)?.revision !== item.revision) throw Error('The data source changed. Select the object again.'); } };
  }
  /** `at`: { catalogConnection, catalogEpoch, catalogDatabase, catalogOffline } of the connection a row was read with. */
  function mysqlSource(at) {
    const profile = database.activeConnectionProfile?.();
    const assertCurrent = () => {
      const now = database.liveCatalogIdentity?.();
      if (!at || !now || at.catalogOffline || at.catalogConnection !== now.connection || at.catalogEpoch !== now.epoch || at.catalogDatabase !== now.database || database.activeConnectionProfile?.()?.id !== profile?.id) {
        throw Error('The selected database catalog is disconnected or changed. Refresh and select it again.');
      }
    };
    assertCurrent();
    if (!profile) throw Error('Select a saved data source.');
    // A window or a file that was made for this source asks later, when another one may be connected: it gets no text of that one.
    const readers = objectSources.sourceReaders(profile.id), here = read => async (...values) => { assertCurrent(); return read(...values); };
    return { family: 'mysql', id: profile.id, name: profile.name, names: namesOf({ family: 'mysql', dialect: database.liveCatalogSnapshot()?.dialect, current: at.catalogDatabase }), assertCurrent,
      script: here((what, options) => readers.script(plain(what), options)), objects: here(readers.objects), tableModel: here(readers.tableModel),
      viewModel: here(async what => { const { sql, dialect } = await readers.viewSource(what); return mysqlView(sql, { dialect }); }), run: (sql, options) => database.runCatalogStatements({ statements: sql, sourceId: profile.id, assertSource: assertCurrent, ...options }),
      lend: (work, options) => database.lendCatalogService(work, { sourceId: profile.id, assertSource: assertCurrent, ...options }) };
  }
  /** The data source of a MySQL or MariaDB console over the connection of the console, see consoleObjects of database-workbench.js. */
  async function consoleSource(own) {
    const readers = objectSources.consoleReaders(own.read), dialect = await readers.dialect();
    return { family: 'mysql', ofConsole: true, id: own.id, name: own.name, names: namesOf({ family: 'mysql', dialect, current: own.database }), assertCurrent: own.assertCurrent,
      script: (what, options) => readers.script(plain(what), options), tableModel: readers.tableModel,
      viewModel: async what => { const { sql } = await readers.viewSource(what); return mysqlView(sql, { dialect }); },
      run: (statements, options) => own.run({ statements, ...options }), lend: work => own.lend(work) };
  }
  // The data sources the windows about rows can write to: the connected MySQL or MariaDB source and the SQLite files.
  const connected = () => { const now = database.liveCatalogIdentity?.(); return now && { catalogConnection: now.connection, catalogEpoch: now.epoch, catalogDatabase: now.database }; };
  const places = {
    ofId(id) {
      if (!vscode.workspace.isTrusted) throw Error('Trust this workspace before using the database connection.');
      if (connected() && database.activeConnectionProfile?.()?.id === id) return mysqlSource(connected());
      const item = live()?.find(id);
      if (!item) throw Error('This data source is not connected. Connect it in Database Explorer.');
      return liveSource(item, item.engine === 'sqlite' ? 'sqlite' : 'jdbc');
    },
    /** The data sources a script can run on, with the schema it works in at first. */
    runnable() {
      const saved = (dbConnections.list?.() ?? []).map(({ id, profile }) => ({ id, name: profile.name, schema: profile.database || undefined }));
      return [...saved, ...(live()?.rows() ?? []).filter(({ id }) => !saved.some(row => row.id === id)).map(({ id, name, engine, database: schema }) => ({ id, name, schema: engine === 'sqlite' ? 'main' : schema || undefined }))];
    },
    list() {
      const profile = connected() && database.activeConnectionProfile?.(), files = (live()?.rows() ?? []).filter(item => item.engine === 'sqlite').map(({ id, name }) => ({ id, name, schemas: async () => ['main'] }));
      if (!profile || profile.writeProtection?.connectionReadOnly) return files;
      const schemas = () => places.ofId(profile.id).lend(async db => (await db.query('select SCHEMA_NAME from information_schema.SCHEMATA order by SCHEMA_NAME', { maxRows: 1000 })).rows.map(([name]) => name));
      return [{ id: profile.id, name: profile.name, schemas }, ...files];
    }
  };
  const sameSource = rows => {
    const source = sourceOf(rows[0]);
    if (rows.some(row => sourceOf(row).id !== source.id)) throw Error('Select objects of one data source.');
    return source;
  };

  /** A new console of the source with this text, or its last one with a template on a line of its own at the end. */
  async function newConsole(source, text) {
    const uri = await execute('rocketbrain.db.files.newConsole', { profileId: source.id });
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
    const text = template(kind, object, source.names, columns.map(column => column.name));
    await execute('rocketbrain.db.files.openDefaultConsole', { profileId: source.id });
    const editor = vscode.window.activeTextEditor;
    if (!editor || editor.document.languageId !== 'sql') throw Error('The query console of this data source could not be opened.');
    const last = editor.document.lineAt(editor.document.lineCount - 1);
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
    const tables = async from => (await Promise.all((await children(from)).map(row => { const place = treePlace(row)?.place; return place === 'table' ? [targetOf(row)] : row.prefixFolder || place === 'tables' ? tables(row) : []; }))).flat();
    // A word of a console is meant in the schema the console works in, or in its database where the engine changes that instead. A table elsewhere is
    // another table, also when it is the only one of its name. Where the engine has one place only, or the word or the row names none, the name alone counts.
    const fold = text => String(text ?? '').toLowerCase(), by = switchOf(item.dialect);
    const inPlace = ({ node }) => { const { schema, catalog } = node.objectTarget?.object ?? {}, place = by === 'catalog' ? catalog || schema : schema; return !by || !what.schema || !place || fold(place) === fold(what.schema); };
    // The table of a part that stands below its schema, as a key can, is in that schema.
    const above = [...upwards(what.node)].find(row => treePlace(row)?.place === 'schema'), top = above ? undefined : await sourceRow();
    const named = (above ? await tables(above) : top ? (await Promise.all((await schemaRows(top)).map(tables))).flat().filter(inPlace) : []).filter(target => target.name === name);
    if (named.length > 1) throw Error(`More than one schema of this data source has a table ${name}.`);
    return named[0];
  }
  /** A column of a view has no statement of its own: the view's is shown. */
  const ofView = target => target.kind === 'column' && target.tableKind === 'view' ? { ...target, kind: 'view', name: target.table, table: undefined } : target;
  /** Statements that make everything a row stands for. `original` keeps the text the server or the file holds. */
  /** A schema or a folder of its objects as the definitions take it. Some folders, such as virtual tables, name what they hold. */
  async function folderOf(row, source) {
    const special = row.prefixFolder || row.objectKind === 'virtual table', names = special ? (await targetsOf(row, children)).map(target => target.name) : undefined;
    const schema = [...upwards(row)].map(node => node.schemaName ?? (node.kind === 'source-schema' ? node.label : undefined)).find(Boolean) ?? source.names.current;
    return { kind: treePlace(row).place, schema, names };
  }
  async function ddlOf(row, { original = false } = {}) {
    const source = sourceOf(row), { family, place } = treePlace(row), options = { original };
    if (['schema', 'tables', 'views', 'routines'].includes(place)) {
      if (family === 'jdbc') return jdbcScript(source, row);
      return source.script(await folderOf(row, source), options);
    }
    const targets = await targetsOf(row, children), texts = [];
    for (const target of targets) texts.push(await source.script(ofView(target), options));
    return texts.join('');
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
  const inTurn = (source, targets) => dependentsFirst(targets, source.family === 'jdbc' ? async tables => (await detailsOf(source, tables)).map(detail => detail.foreignKeys ?? []) : undefined);
  /** Says that a row does not show all of its tables, before a statement is written for those it shows. */
  function tellCut(rows) {
    const cut = rows.filter(row => ['schema', 'tables', 'views'].includes(treePlace(row)?.place)).flatMap(row => [...upwards(row)]).find(row => row.cutNote);
    if (cut) void vscode.window.showWarningMessage(`${cut.cutNote} The statements are for these alone.`);
  }
  async function jdbcScript(source, row, qualified) {
    const every = treePlace(row).place === 'schema', tables = await tablesOf(row, children);
    if (!tables.length) throw Error('The JDBC driver gives no definition of these objects.');
    const details = await detailsOf(source, tables), made = tables.map((target, at) => ({ name: target.name, detail: details[at], target }));
    return inOrder(made, ({ detail }) => (detail.foreignKeys ?? []).map(link => link.table))
      .map(({ name, detail, target }) => jdbcTable({ name, detail, dialect: source.names.dialect, naming: source.names.naming, schema: target.schema, qualified: qualified ?? !every, heading: false })).join('');
  }
  /** Says what the definitions of a schema leave out. */
  async function tellLeft(rows) {
    const inside = (await Promise.all(rows.filter(row => treePlace(row).family === 'jdbc' && treePlace(row).place === 'schema').map(row => children(row)))).flat();
    const left = (await Promise.all(inside.map(row => targetsOf(row, children)))).flat().filter(target => target.kind === 'view').length;
    if (left) void vscode.window.showWarningMessage(`The JDBC driver gives no definition of a view, so ${left === 1 ? 'one view is' : `${left} views are`} not in the text.`);
  }
  async function ddlOfAll(item, items, options) {
    const rows = several(item, items), texts = [];
    sameSource(rows);
    for (const row of rows) texts.push(await ddlOf(row, options));
    tellCut(rows);
    await tellLeft(rows);
    return texts.join('');
  }
  const copy = async text => { await vscode.env.clipboard.writeText(text); };

  const withProgress = (title, work) => vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title, cancellable: true }, async (progress, token) => {
    const stop = new AbortController(), listener = token.onCancellationRequested(() => stop.abort());
    try { return await work(stop.signal, message => progress?.report({ message })); } finally { listener.dispose(); }
  });
  /** Runs statements with a notification that can stop them. What was not run stays in a console. */
  async function run(source, sql, title) {
    const outcome = await withProgress(title, signal => source.run(sql, { signal }));
    if (!outcome.failure) return { state: 'applied' };
    const left = sql.slice(outcome.completed);
    if (outcome.completed) await newConsole(source, statements(left) + '\n');
    void vscode.window.showErrorMessage(outcome.failure.message + (outcome.completed ? ` ${outcome.completed} of ${sql.length} statements ran. The others are in a new query console.` : ''));
    return { state: outcome.completed ? 'partial' : 'rejected' };
  }

  /** Selects a row under its new name. The tree is read again after a rename, so it is looked for from the top. */
  async function selectRenamed(row, name) {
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
  async function confirm(source, { title, qualify = false, boxes = [], reformat = false }, write) {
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
    return run(source, sql, title);
  }
  // The tables SQLite keeps for itself stay out when a folder stands for its tables.
  const ownOnes = (source, targets) => targets.length < 2 || source.family !== 'sqlite' ? targets : targets.filter(target => !/^sqlite_/iu.test(target.name));
  const assertWritable = rows => { if (rows.some(row => treePlace(row).fixed)) throw Error('The selected data source is read only.'); };

  async function drop(item, items) {
    const rows = outermost(several(item, items)), source = sameSource(rows);
    assertWritable(rows);
    const targets = await inTurn(source, ownOnes(source, (await Promise.all(rows.map(row => targetsOf(row, children)))).flat()));
    tellCut(rows);
    return confirmDrop(source, targets);
  }
  async function confirmDrop(source, found) {
    if (!found.length) throw Error('There is nothing to drop here.');
    if (found.some(target => target.kind === 'schema') && source.family !== 'mysql') throw Error('Rocketbrain drops schemas of MySQL and MariaDB.');
    const targets = await withConstraints(found, source);
    // DataGrip shows both boxes for MySQL, MariaDB and SQLite, also where one of them changes nothing. For another engine a box stands here only where it does.
    const changes = source.family === 'jdbc' ? choicesFor(targets, source.names) : { ifExists: true, cascade: true }, boxes = DROP_BOXES.filter(([choice]) => changes[choice]);
    return confirm(source, { title: 'Confirm Drop', qualify: true, boxes: boxes.map(([, text]) => text), reformat: true },
      (qualify, ...ticked) => targets.map(target => dropSql(target, source.names, { qualify, ...Object.fromEntries(boxes.map(([choice], at) => [choice, ticked[at]])) })));
  }
  async function dropPrimaryKey(item) {
    const row = selected(item), target = targetOf(row);
    assertWritable([row]);
    const source = sourceOf(row);
    // MySQL calls every primary key PRIMARY. Elsewhere it has a name of its own, and some engines drop it by that alone.
    const key = source.family === 'jdbc' ? (await source.readOf(target)).detail.keys?.find(found => found.primary) : { name: 'PRIMARY' };
    if (!key || row.table && !row.table.indexes?.some(index => index.primaryKey)) throw Error('This table has no primary key.');
    return confirmDrop(source, [{ kind: 'key', primary: true, name: key.name ?? undefined, schema: target.schema, table: target.table ?? target.name }]);
  }
  async function truncate(item, items) {
    const rows = outermost(several(item, items)), source = sameSource(rows);
    assertWritable(rows);
    const targets = await inTurn(source, ownOnes(source, (await Promise.all(rows.map(row => tablesOf(row, children)))).flat()));
    if (!targets.length) throw Error('There are no tables to empty here.');
    tellCut(rows);
    return confirm(source, { title: 'Truncate Table', boxes: choicesFor(targets, source.names).useDelete ? ['Use DELETE statement instead of TRUNCATE'] : [] }, (_way, useDelete) => truncateAll(targets, source.names, { useDelete }));
  }

  const editors = createTableEditor({ execute, newConsole, withProgress, say: message => { void vscode.window.showErrorMessage(message); } });
  /** The Create window, or the Modify window of the table a row stands for or is in. `add` is the kind of a part it begins with. */
  async function editObject(item, { create, add } = {}) {
    const row = selected(item), source = sourceOf(row), target = targetOf(row);
    if (source.family === 'jdbc') throw Error('Rocketbrain writes these statements for MySQL, MariaDB and SQLite.');
    assertWritable([row]);
    const around = [...upwards(row)], schema = target?.schema ?? around.map(node => node.schemaName ?? (node.kind === 'source-schema' ? node.label : undefined)).find(Boolean) ?? source.names.current;
    if (create) return create === 'view' ? editors.openView(source, { schema }) : editors.open(source, { schema, add });
    if (!add && target?.kind === 'view') return editors.openView(source, { schema, name: target.name });
    const owner = target?.table ?? (target?.kind === 'table' ? target.name : around.map(node => treePlace(node) && targetOf(node)).find(found => found?.kind === 'table')?.name);
    if (!owner || target?.tableKind === 'view') throw Error('Select a table in Database Explorer.');
    return editors.open(source, { schema, name: owner, add, target: target?.table ? target : undefined });
  }
  /** The MySQL or MariaDB source for a name in an editor, and the schema a bare name is in. An editor with a data source of its own gets
   * that one, over the connection of Database Explorer or of its console: another server can have a table of the same name. */
  async function mysqlOf(file, { writes = true } = {}) {
    const at = connected(), profile = database.activeConnectionProfile?.(), own = file && database.editorSource?.(file);
    const readOnly = () => { if (writes) throw Error('The selected data source is read only.'); };
    if (at && profile && (!own || String(own.profileId).toLowerCase() === String(profile.id).toLowerCase())) {
      if (profile.writeProtection?.connectionReadOnly) readOnly();
      return { source: mysqlSource(at), current: own?.database || at.catalogDatabase, openData: (object, options) => database.openMysqlObjectData(object, undefined, { ...options, sourceId: profile.id }),
        isView: (schema, name) => schema === at.catalogDatabase && Boolean(database.liveCatalogSnapshot?.()?.views?.some(item => String(item?.name).toLowerCase() === name.toLowerCase())) };
    }
    const document = own && vscode.workspace.textDocuments?.find(item => String(item.uri) === String(file)), held = document && await database.consoleObjects?.(document);
    if (!held) throw Error('Connect the data source of this table first.');
    if (held.readOnly) readOnly();
    return { source: await consoleSource(held), current: held.database, openData: held.openData, isView: () => false };
  }
  /** The Modify window of a table or column a SQL editor names in the connected catalog (Ctrl+F6, docs/desktop-03600-editor-modify-table.md).
   * uri: the editor, whose own data source is asked first; a SQLite file or console has one (docs/desktop-04690-editor-modify-rows.md). */
  async function modifyNamed({ schema, table, column, view, uri } = {}) {
    if (!vscode.workspace.isTrusted) throw Error('Trust this workspace before using the database connection.');
    const file = typeof uri === 'string' ? vscode.Uri?.parse?.(uri) ?? uri : undefined, mine = file && live()?.ofFile?.(file);
    if (mine) {
      if (typeof table !== 'string' || !table) throw Error('Put the caret on a table, view or column of the data source.');
      if (mine.engine !== 'sqlite') throw Error('Rocketbrain writes these statements for MySQL, MariaDB and SQLite.');
      // A SQLite source names no current schema: its own file is main.
      const source = liveSource(mine, 'sqlite'), name = schema || source.names.current || 'main';
      if (view) return editors.openView(source, { schema: name, name: table });
      return editors.open(source, { schema: name, name: table, target: column ? { kind: 'column', name: column, table } : undefined });
    }
    if (typeof table !== 'string' || !table) throw Error('Put the caret on a table or a column of the connected database.');
    const { source, current, isView } = await mysqlOf(file), own = schema || current;
    if (view || isView(own, table)) return editors.openView(source, { schema: own, name: table });
    return editors.open(source, { schema: own, name: table, target: column ? { kind: 'column', name: column, table } : undefined });
  }

  /** File ▸ New ▸ Column, Index, Table or View from an editor: the Create window of a table or view in the schema of the object at
   * the caret, or the Modify window of its table with a new column or index (docs/desktop-04700-editor-object-rows.md). */
  async function newNamed({ schema, table, kind, uri } = {}) {
    if (!vscode.workspace.isTrusted) throw Error('Trust this workspace before using the database connection.');
    if (!['column', 'index', 'table', 'view'].includes(kind)) throw Error('Choose a column, index, table or view to create.');
    const file = typeof uri === 'string' ? vscode.Uri?.parse?.(uri) ?? uri : undefined, mine = file && live()?.ofFile?.(file);
    let source, own;
    if (mine) {
      if (mine.engine !== 'sqlite') throw Error('Rocketbrain writes these statements for MySQL, MariaDB and SQLite.');
      source = liveSource(mine, 'sqlite'); own = schema || source.names.current || 'main';
    } else {
      const made = await mysqlOf(file);
      source = made.source; own = schema || made.current;
    }
    if (kind === 'view') return editors.openView(source, { schema: own });
    if (kind === 'table') return editors.open(source, { schema: own });
    if (typeof table !== 'string' || !table) throw Error('Put the caret on a table of the data source.');
    return editors.open(source, { schema: own, name: table, add: kind });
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
  async function copyTable(item, items) {
    const { source, targets } = await dataOf(item, items);
    return transfer.importData({ from: targets.map(({ schema, name, kind }) => ({ kind: 'table', source: source.id, schema, name, place: `${schema ? `${schema} ` : ''}[${source.name}]`, dataOnly: true, ...(kind === 'view' && { view: true }) })) });
  }
  async function importFiles(item) {
    const row = selected(item), source = sourceOf(row), target = targetOf(row);
    if (source.family === 'jdbc') throw Error('Rocketbrain imports into MySQL, MariaDB and SQLite.');
    assertWritable([row]);
    const schema = [...upwards(row)].map(node => node.schemaName ?? (node.kind === 'source-schema' ? node.label : undefined)).find(Boolean) ?? target?.schema ?? source.names.current;
    const files = await vscode.window.showOpenDialog({ title: 'Import Data from File(s)', canSelectMany: true, openLabel: 'Open' });
    if (!files?.length) return { state: 'cancelled' };
    return transfer.importData({ from: files.map(file => ({ kind: 'file', path: file.fsPath })), to: { source: source.id, schema, ...(target?.kind === 'table' && { table: target.name }) } });
  }
  /** Run ▸ Import Data from File(s)… puts the files into the data source of the SQL editor in front, at the schema it works in. */
  async function importIntoEditor() {
    const uri = vscode.window.activeTextEditor?.document?.uri, editor = uri && database.describeEditorFile?.(uri);
    if (!editor?.profileId) throw Error('Open a query console, or choose a data source for this file.');
    const source = places.ofId(editor.profileId);
    if (source.family === 'jdbc') throw Error('Rocketbrain imports into MySQL, MariaDB and SQLite.');
    if (source.family === 'mysql' && database.activeConnectionProfile?.()?.writeProtection?.connectionReadOnly) throw Error('The selected data source is read only.');
    const files = await vscode.window.showOpenDialog({ title: 'Select Path', canSelectMany: true, openLabel: 'Open' });
    if (!files?.length) return { state: 'cancelled' };
    return transfer.importData({ from: files.map(file => ({ kind: 'file', path: file.fsPath })), to: { source: source.id, schema: editor.database || source.names.current || (source.family === 'sqlite' ? 'main' : undefined) } });
  }
  function runScript(item) {
    const row = selected(item), source = sourceOf(row);
    source.assertCurrent();
    return scripts().runOn({ id: source.id, namespace: [...upwards(row)].map(node => node.schemaName ?? (node.kind === 'source-schema' ? node.label : undefined)).find(Boolean) ?? source.names.current });
  }

  let preview;
  async function rename(item) {
    const row = selected(item), source = sourceOf(row), target = targetOf(row);
    if (!target || target.kind === 'schema') throw Error('Select an object to rename.');
    assertWritable([row]);
    return renameTarget(source, target, row);
  }
  /** Rename… (Shift+F6) of a table, view or column a SQL editor names: the Rename window of DataGrip 2026.3 for that object of the
   * editor's data source (docs/desktop-04760-console-rename.md). uri: the editor, whose own SQLite data source is asked first. */
  async function renameNamed({ schema, table, column, view, uri } = {}) {
    if (!vscode.workspace.isTrusted) throw Error('Trust this workspace before using the database connection.');
    if (typeof table !== 'string' || !table) throw Error('Put the caret on a table, view or column of the data source.');
    const file = typeof uri === 'string' ? vscode.Uri?.parse?.(uri) ?? uri : undefined, mine = file && live()?.ofFile?.(file);
    let source, own;
    if (mine) {
      if (mine.engine !== 'sqlite') throw Error('Rocketbrain writes these statements for MySQL, MariaDB and SQLite.');
      source = liveSource(mine, 'sqlite'); own = schema || source.names.current || 'main';
    } else {
      const made = await mysqlOf(file);
      source = made.source; own = schema || made.current;
    }
    const target = typeof column === 'string' && column ? { family: source.family, kind: 'column', schema: own, name: column, table, tableKind: view ? 'view' : 'table' }
      : { family: source.family, kind: view ? 'view' : 'table', schema: own, name: table };
    return renameTarget(source, target);
  }
  async function renameTarget(source, target, row) {
    const writer = await renamer(target, source.names, source.script);
    preview = writer;
    let answer;
    try { answer = await execute('rocketbrain.desktop.renameObject', { kind: WORDS[target.kind] ?? target.type ?? target.kind, name: target.name ?? `${target.kind} #${target.number}`, preview: PREVIEW }); }
    finally { if (preview === writer) preview = undefined; }
    if (!answer?.name) return { state: 'cancelled' };
    source.assertCurrent();
    // The names of tables and columns also stand in the SQL files of the project, which speak to the source of Database Explorer.
    const named = source.family === 'mysql' && !source.ofConsole && !target.other && (target.kind === 'table' || target.kind === 'column' && target.tableKind === 'table');
    const files = named && await renames().sourceRename({ kind: target.kind, database: target.schema, table: target.table ?? target.name, ...(target.kind === 'column' && { column: target.name }) }, answer.name).catch(() => undefined);
    const result = await run(source, writer(answer.name), 'Rename');
    if (files && result.state === 'applied' && !await files.write()) {
      void vscode.window.showWarningMessage(`SQL files of the project still use the name '${target.name}'.`);
    }
    if (result.state === 'applied' && row) await selectRenamed(row, answer.name).catch(() => undefined);
    return result;
  }

  /** Opens the definition of an object with the caret on it. A part is shown in the definition of its table. */
  function goToDdl(item) {
    // A row of a DDL data source goes to its place in the SQL file.
    const chosen = item ?? database.selectedDatabaseExplorerItem?.();
    if (chosen?.ddlAt) return execute('rocketbrain.db.ddl.open', chosen);
    const row = selected(item), source = sourceOf(row), target = targetOf(row);
    if (!target) throw Error('Select one object to go to.');
    const { kind, schema, name, table, tableKind } = target, place = table && kind !== 'trigger' ? { kind, name } : undefined;
    if (source.family === 'mysql') {
      const object = { schema, name: place ? table : name, kind: place ? tableKind : kind };
      return objectSources.openTableDefinition(object, place, kind === 'trigger' ? { name: table, kind: 'table' } : undefined);
    }
    if (source.family === 'sqlite') return execute('rocketbrain.sqlite.openSavedDefinition', { profileId: source.id, revision: source.item.revision, name: place ? table : name, kind: kind === 'trigger' ? kind : place ? tableKind : kind, table, place });
    return objectSources.openSourceDefinition(jdbcDefinition(source, target));
  }
  /** The definition of a table of a JDBC driver as object-source-vscode.js takes it, with the place of a part of it. */
  function jdbcDefinition(source, target) {
    const { kind, schema, name, table, tableKind } = target, place = table && kind !== 'trigger' ? { kind, name } : undefined;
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
  /** The same for a SQLite file. Its tab is the one that rocketbrain.sqlite.openSavedDefinition opens. */
  function sqliteDefinition({ id, name: source, item }, { kind, name, table, tableKind }) {
    const place = table ? { kind, name } : undefined, own = place ? table : name;
    return { key: 'sqlite:' + id, object: { schema: 'main', name: own, kind: 'table' }, source, alive: () => live().find(id)?.revision === item.revision,
      read: async () => ({ ...await readDefinition(item.route().file, own, { ...place && { place } }), dialect: 'sqlite' }),
      openData: () => live().openTable(item, { name: own, schema: 'main', kind: place ? tableKind : kind }) };
  }
  /** Where the definition of a table, view or column stands that a console or a file of a live data source names, as Find Usages names it. Undefined for another file. */
  async function locateDefinition(file, target) {
    const item = vscode.workspace.isTrusted ? live()?.ofFile?.(file) : undefined;
    if (!item) return undefined;
    const lite = item.engine === 'sqlite', source = liveSource(item, lite ? 'sqlite' : 'jdbc');
    return objectSources.locateSourceDefinition(lite ? sqliteDefinition(source, target) : jdbcDefinition(source, target));
  }
  function editData(item) {
    // F4 can arrive before the keys know that a data source was selected after an object.
    if (!item && !treePlace(database.selectedDatabaseExplorerItem?.())) return execute('rocketbrain.connections.openFocusedDatabaseObject');
    const row = selected(item), source = sourceOf(row), target = targetOf(row), name = target?.table ?? target?.name, kind = target?.table ? target.tableKind : target?.kind;
    if (!['table', 'view'].includes(kind)) throw Error('Select a table or view in Database Explorer.');
    if (source.family === 'mysql') return database.openMysqlObjectData({ schema: target.schema, name, kind });
    return live().openTable(source.item, [...upwards(row)].find(node => node.objectTarget)?.objectTarget.object ?? { name, schema: target.schema, kind });
  }
  function copyReference(item, items) {
    const rows = several(item, items);
    return copy(rows.map(row => {
      const { names } = sourceOf(row), target = targetOf(row), parts = (target.kind === 'schema' ? [target.name] : [target.schema, target.table, target.name]).filter(part => part !== undefined && part !== null);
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
  const refresh = item => treePlace(item ?? database.selectedDatabaseExplorerItem?.()) ? passed.refresh(item) : execute('rocketbrain.db.explorer.refresh', ...(item ? [item] : []));
  const adds = Object.fromEntries(Object.entries({ newColumn: 'column', newKey: 'key', newForeignKey: 'foreignKey', newIndex: 'index', newCheck: 'check', newTrigger: 'trigger' }).map(([name, add]) => [name, item => editObject(item, { add })]));
  // Find Usages of a table, a view or a column, in every engine (docs/desktop-04580-sql-find-usages.md).
  // SQL Generator of a schema, a folder of tables or views, a table or a view opens its tool window (docs/desktop-04640-sql-generator.md).
  // SQLite writes the text itself; MySQL, MariaDB and the engines of JDBC drivers use the statements of Generate DDL, Truncate and Drop
  // (docs/desktop-04650-sql-generator-engines.md).
  async function sqlGenerator(item) {
    const row = selected(item), { family, place } = treePlace(row);
    if (!['schema', 'tables', 'views', 'table', 'view'].includes(place)) throw Error('SQL Generator works on a schema, a folder of tables or views, a table or a view.');
    if (!generator) throw Error('The SQL Generator window is not available.');
    const source = sourceOf(row), toConsole = text => newConsole(source, text);
    tellCut([row]);
    if (family !== 'sqlite') return generator.show({ generate: otherText(row, source, family, place), console: toConsole, can: CAN[family] ?? canOf(source.names) });
    const what = ['table', 'view'].includes(place) ? targetOf(row) : await folderOf(row, source);
    return generator.show({ generate: options => source.script(what, { generator: options }), console: toConsole, can: CAN.sqlite });
  }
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
    return async ({ mode = 'create', qualify = 'auto', ifExists = false, cascade = false } = {}) => {
      source.assertCurrent();
      if (mode === 'truncate') return truncateAll(await inTurn(source, await tablesOf(row, children)), source.names).map(text => text + '\n\n').join('');
      if (mode === 'drop') return (await objects()).map(target => dropSql(target, source.names, { qualify, ifExists, cascade }) + '\n\n').join('');
      const qualified = { always: true, never: false }[qualify], options = { ...(mode === 'asIs' && { original: true }), ...(qualified !== undefined && { qualified }) };
      const folder = ['schema', 'tables', 'views'].includes(place);
      if (family === 'jdbc') {
        if (mode === 'asIs') throw Error('The JDBC driver gives no text of its own for these objects.');
        if (!folder) return source.script(targetOf(row), options);
        const text = await jdbcScript(source, row, qualified);
        if (!isToldOfLeft) { isToldOfLeft = true; await tellLeft([row]); }
        return text;
      }
      return source.script(folder ? await folderOf(row, source) : targetOf(row), options);
    };
  }
  /**
   * What Dump to DDL Data Source writes for a row (docs/desktop-04840-dump-to-ddl.md): its data source and the tables, views, routines and the like in
   * it: { id, name, dialect, left, objects: [{ schema, kind, name, write({ qualify, place }) }] }. `left` counts what the engine gives no text for.
   */
  async function dumpOf(item) {
    const row = item ?? database.selectedDatabaseExplorerItem?.(), place = row && treePlace(row)?.place;
    if (!row) throw Error('Select a data source in Database Explorer.');
    const source = place ? sourceOf(row) : places.ofId(live()?.ofNode(row)?.id ?? [...upwards(row)].find(node => node.kind === 'profile')?.profileId), { family } = source;
    const known = target => ['table', 'view', 'procedure', 'function'].includes(target.kind);
    async function inside(schemaRow) {
      const { name: schema } = targetOf(schemaRow);
      if (family === 'mysql') return (await source.objects(schema)).map(object => ({ schema, ...object }));
      if (family === 'sqlite') return ((await readOutline(source.item.route().file)).schemas.find(one => one.name === schema)?.objects ?? []).filter(object => !object.system && !/^sqlite_/iu.test(object.name))
        .map(object => ({ schema, name: object.name, kind: object.kind === 'view' ? 'view' : 'table' }));
      return (await Promise.all((await children(schemaRow)).map(child => targetsOf(child, children)))).flat().filter(known);
    }
    // A column, a key and the like stand for their table, whose row is above theirs.
    const own = target => target.table ? { schema: target.schema, kind: target.tableKind, name: target.table, node: target.node } : target;
    const whole = place ? [row] : await schemaRows(row);
    const found = !place || place === 'schema' ? (await Promise.all(whole.map(inside))).flat() : (await targetsOf(row, children)).map(own).filter(known);
    const objects = family === 'jdbc' ? found.filter(object => object.kind === 'table') : found;
    if (!objects.length) throw Error('There is no table, view or routine to write.');
    if (family === 'jdbc') tellCut(whole);
    // The tables of a driver are read together when the first of them is written.
    let details;
    const fromDriver = async (object, qualify) => {
      details ??= detailsOf(source, objects);
      return jdbcTable({ name: object.name, detail: (await details)[objects.indexOf(object)], dialect: source.names.dialect, naming: source.names.naming, schema: object.schema, qualified: qualify !== 'never', heading: false });
    };
    const write = object => ({ qualify = 'auto', place: where = 'column' } = {}) => family === 'jdbc' ? fromDriver(object, qualify) : family === 'sqlite' ? source.script(object, { generator: { mode: 'create', qualify, place: where, ifExists: false, cascade: false } })
      : source.script(object, { ...qualify !== 'auto' && { qualified: qualify === 'always' } });
    return { id: source.id, name: source.name, dialect: source.names.dialect ?? family, left: found.length - objects.length, objects: objects.map(object => ({ schema: object.schema, kind: object.kind, name: object.name, write: write(object) })) };
  }
  const actions = { ...passed, ...adds, sqlGenerator, dumpDdl: item => execute('rocketbrain.db.ddl.dump', ...(item ? [item] : [])), findUsages: item => execute('rocketbrain.sql.findUsages', selected(item)), showUsages: item => execute('rocketbrain.sql.showUsages', selected(item)), newTable: item => editObject(item, { create: 'table' }), newView: item => editObject(item, { create: 'view' }), modify: item => editObject(item), modifyNamed, renameNamed, editDataNamed, newNamed, editorPreview: editors.preview, editorApply: editors.apply, transfer: transfer.answer, exportData, copyTable, importFiles, importIntoEditor, runScript, refresh, editData, goToDdl, copyReference, runRoutine, rename, drop, dropPrimaryKey, truncate,
    selectAll: item => write('selectAll', item), selectFirst: item => write('selectFirst', item), insertRows: item => write('insertRows', item), updateRows: item => write('updateRows', item), deleteRows: item => write('deleteRows', item),
    viewDefinition: item => write('viewDefinition', item),
    copyDdl: async (item, items) => copy(await ddlOfAll(item, items)), copyOriginalDdl: async (item, items) => copy(await ddlOfAll(item, items, { original: true })),
    ddlToConsole: async (item, items) => { const row = selected(item), text = await ddlOfAll(row, items); return newConsole(sourceOf(row), text); },
    renamePreview: name => {
      if (!preview) return { error: 'The window was closed.' };
      try { return { text: statements(preview(String(name))) }; } catch (error) { return { error: error.message }; }
    } };
  // Not commands: the data sources, for the other windows that work on them, and the Export Data window of a grid.
  return Object.defineProperties(actions, { places: { value: places }, dumpOf: { value: dumpOf }, definitionText: { value: row => ddlOf(row) },
    // The same by name, for a word of a console: { kind, schema, name, table } as Find Usages names it.
    definitionOf: { value: async (id, target) => places.ofId(id).script(ofView(target), { original: false }) }, locateDefinition: { value: locateDefinition }, exportGrid: { value: transfer.exportGrid } });
}

function registerTreeObjects(context, vscode, dependencies) {
  const generator = dependencies.generator ?? registerSqlGeneratorWindow(context, vscode, { memory: dependencies.memory });
  const actions = createTreeObjects(vscode, { ...dependencies, generator });
  for (const [name, action] of Object.entries(actions)) {
    context.subscriptions.push(vscode.commands.registerCommand(`rocketbrain.db.tree.${name}`, async (...values) => {
      try { return await action(...values); } catch (error) {
        // Whoever stops the reading of tables knows it.
        if (/_CANCELLED$/u.test(error.code ?? '')) return { state: 'cancelled' };
        void vscode.window.showErrorMessage(error.message); return undefined;
      }
    }));
  }
  return actions;
}

module.exports = { createTreeObjects, registerTreeObjects };
