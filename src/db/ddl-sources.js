'use strict';

const fs = require('node:fs/promises'), path = require('node:path');
const { randomUUID } = require('node:crypto');
const { createTreeRows } = require('./source-tree');
const { readDdl, statementText } = require('./ddl-files');
const { SQL_DIALECTS } = require('./sql-dialect-mappings');
const { catalogObjectAt } = require('./sql-catalog-object');
const { liveCompletions, subjectAt } = require('./live/console-completion');
const { compare, filesOf: dumpedFiles, normalLayout, write: writeFiles } = require('./ddl-dump');
const { folderLook } = require('./kept-reads');

// DDL data sources (docs/desktop-04820-ddl-data-source.md): a data source that is made of SQL files. It is set up in Data Sources and
// Drivers, stands in Database Explorer with the schemas, tables and views the files make, and is read again when they change.
const KEY = 'rocketbrain.ddlSources.v1', NAME = 'DDL data source', MAX = 32;
const FILES = 2000, BYTES = 8 * 1024 * 1024, ALL_BYTES = 64 * 1024 * 1024;
const NO_FILES = 'No DDL files specified';
// The dialects of SQL Dialects, with the name this program reads SQL by.
const READS = { MySQL: 'mysql', MariaDB: 'mariadb', PostgreSQL: 'postgresql', Cockroach: 'postgresql', Greenplum: 'postgresql', Redshift: 'postgresql', SQLite: 'sqlite', TSQL: 'mssql', AZURE: 'mssql', Oracle: 'oracle', OracleSqlPlus: 'oracle' };
// The name of a dialect in SQL Dialects from the one this program has for an engine.
const NAMES = { mysql: 'MySQL', mariadb: 'MariaDB', postgresql: 'PostgreSQL', cockroachdb: 'CockroachDB', cockroach: 'CockroachDB', sqlite: 'SQLite', sqlserver: 'Microsoft SQL Server', mssql: 'Microsoft SQL Server', oracle: 'Oracle', h2: 'H2', hsqldb: 'HSQLDB', derby: 'Apache Derby', clickhouse: 'ClickHouse', duckdb: 'DuckDB' };
const readsAs = name => READS[SQL_DIALECTS.find(item => item.name === name)?.id];
const same = (one, other) => String(one).toLowerCase() === String(other).toLowerCase();
const plain = file => process.platform === 'win32' ? path.normalize(file).toLowerCase() : path.normalize(file);
const SQL_FILE = /\.(?:sql|ddl)$/iu, LEFT_OUT = /^(?:\.git|node_modules)$/u;
/** What make(key) gives for an object, made once for as long as the object is there. */
function onceFor(make) {
  const made = new WeakMap();
  return key => { if (!made.has(key)) made.set(key, make(key)); return made.get(key); };
}

const text = (value, longest) => typeof value === 'string' && value.length <= longest && !/[\0\r\n]/u.test(value) ? value : undefined;
function normal(value) {
  const id = text(value?.id, 64), name = text(value?.name, 120)?.trim();
  if (!id || !name) return undefined;
  const files = (Array.isArray(value.files) ? value.files : []).filter(file => text(file, 4096) && path.isAbsolute(file)).slice(0, FILES);
  return { id, name, files: [...new Set(files)], dialect: SQL_DIALECTS.some(item => item.name === value.dialect) ? value.dialect : '', autoSync: value.autoSync !== false,
    layout: normalLayout(value.layout), ...text(value.origin, 100) && { origin: value.origin } };
}
function createDdlStore(state) {
  // The state gives the same value until it is another one. Editors ask for the list at every key.
  let value, items;
  const list = () => {
    const now = state.get(KEY);
    if (!items || now !== value) { value = now; items = (Array.isArray(now) ? now : []).map(normal).filter(Boolean).slice(0, MAX); }
    return items;
  };
  return { list, find: id => list().find(item => item.id === id), save: items => state.update(KEY, items.map(normal).filter(Boolean).slice(0, MAX)) };
}

/** The SQL files of a source: the files it names and those in its directories. */
async function filesOf(source) {
  const found = [], missing = [];
  async function visit(place, top) {
    if (found.length >= FILES) return;
    let about;
    try { about = await fs.stat(place); } catch { if (top) missing.push(place); return; }
    if (about.isFile()) { if (top || SQL_FILE.test(place)) found.push({ file: place, size: about.size, sign: [about.size, about.mtimeMs, about.ctimeMs, about.ino].join() }); return; }
    if (!about.isDirectory()) return;
    const inside = (await fs.readdir(place, { withFileTypes: true })).filter(entry => !entry.isSymbolicLink() && !LEFT_OUT.test(entry.name) && !(entry.isFile() && !SQL_FILE.test(entry.name)));
    for (const entry of inside.sort((one, other) => one.name < other.name ? -1 : 1)) await visit(path.join(place, entry.name), false);
  }
  for (const file of source.files) await visit(file, true);
  return { files: found, missing };
}
/** What the files of a source make. `last` keeps their texts from one reading to the next: only a file with another time or size is read again. */
async function readSource(source, last = {}) {
  const { files, missing } = await filesOf(source), texts = new Map(), problems = missing.map(file => `${path.basename(file)} is missing`), seen = new Set(), dialect = readsAs(source.dialect);
  let total = 0;
  for (const { file, size, sign } of files) {
    if (seen.has(file)) continue;
    seen.add(file);
    if (size > BYTES || total + size > ALL_BYTES) { problems.push(`${path.basename(file)} is too large to read`); continue; }
    total += size;
    const before = last.texts?.get(file);
    texts.set(file, before?.sign === sign ? before : { sign, text: (await fs.readFile(file, 'utf8')).replace(/^﻿/u, '') });
  }
  // One file can change what another one made, so they are read as SQL together, unless they are what they were.
  const kept = last.texts && [...last.texts], isSame = kept?.length === texts.size && last.dialect === dialect && [...texts].every(([file, { text }], at) => kept[at][0] === file && kept[at][1].text === text);
  const made = isSame ? last.made : readDdl([...texts].map(([file, { text }]) => ({ file, text })), { dialect });
  Object.assign(last, { texts, dialect, made });
  return { ...made, files: [...texts.keys()], problems };
}

function createDdlTree(vscode, { store, options, read = readSource }) {
  const rows = createTreeRows(vscode, options), kept = new Map(), texts = new Map(), { Collapsed } = vscode.TreeItemCollapsibleState;
  const keyOf = onceFor(source => JSON.stringify([source.files, source.dialect]));
  const foldersOf = onceFor(found => {
    const folders = new Set();
    for (const file of found.files) for (let at = path.dirname(plain(file)); !folders.has(at); at = path.dirname(at)) folders.add(at);
    return folders;
  });
  function start(source) {
    if (!texts.has(source.id)) texts.set(source.id, {});
    const reading = { key: keyOf(source), outline: read(source, texts.get(source.id)).then(found => reading.found = { ...found, loadedAt: new Date().toISOString() }) };
    return reading;
  }
  function outline(source) {
    const before = kept.get(source.id);
    if (before?.key === keyOf(source)) return before.outline;
    const reading = start(source);
    kept.set(source.id, reading);
    return reading.outline;
  }
  /** Reads a source anew that somebody has asked for, and tells whether it is another one now. Until that is known, and when it is not, it stays the one that was read before. */
  async function again(source) {
    const before = kept.get(source.id);
    if (!before) return false;
    const reading = start(source), [was, is] = await Promise.all([before, reading].map(({ outline }) => outline.catch(error => ({ error: error.message }))));
    // Somebody else has read it anew in the meantime.
    if (kept.get(source.id) !== before) return false;
    // Files with the same texts give the same schemas (readSource).
    if (before.key === reading.key && was.schemas === is.schemas && JSON.stringify([was.error, was.files, was.problems]) === JSON.stringify([is.error, is.files, is.problems])) return false;
    kept.set(source.id, reading);
    return true;
  }
  const open = at => at && { ddlAt: at, command: { command: 'rocketbrain.db.ddl.open', title: 'Go to DDL', arguments: [at] } };
  async function children(node) {
    const source = store.find(node.ddlSourceId);
    if (!source) return [];
    if (!source.files.length) return [rows.row(node, NO_FILES, { id: 'empty', kind: 'source-problem', icon: 'warning' })];
    try {
      const found = await outline(source);
      return [...rows.outlineRows(node, { ...found, schemas: found.schemas.map(schema => ({ ...schema, objects: schema.objects.map(object => ({ name: object.name, kind: object.kind,
        row: { kind: 'ddl-object', contextValue: 'rocketbrain.ddlObject', ...open(object.at) },
        details: () => ({ ...object, columns: object.columns.map(column => ({ ...column, row: { contextValue: 'rocketbrain.ddlColumn', ...open(column.at ?? object.at) } })) }) })) })) }),
      ...found.problems.map((problem, at) => rows.row(node, problem, { id: `problem:${at}`, kind: 'source-problem', icon: 'warning' }))];
    } catch (error) { return [rows.row(node, error.message, { id: 'problem', kind: 'source-problem', icon: 'error' })]; }
  }
  return {
    outline, again,
    /** What was read of a source, or nothing while it has not been. */
    read: source => kept.get(source.id)?.found,
    /** The statement at a place that an outline names, or nothing where the source was not read. */
    textAt(source, { file, offset }) { const own = texts.get(source.id)?.texts?.get(file); return own && statementText(own.text, offset, readsAs(source.dialect)); },
    /** Whether files of a source are in a folder. One that is being read just now may have some. */
    holds(id, folder) { const reading = kept.get(id); return Boolean(reading) && (!reading.found || foldersOf(reading.found).has(plain(folder))); },
    /** Looks at the files again when a source is asked for the next time, and reads those that are not as they were. */
    renew() {
      kept.clear();
      for (const own of texts.keys()) if (!store.find(own)) texts.delete(own);
    },
    /** Reads all files again. */
    forget(id) { for (const own of [kept, texts]) if (id === undefined) own.clear(); else own.delete(id); },
    /** The DDL data source a row of Database Explorer belongs to. */
    of(node) { for (let at = node; at; at = at.parent) if (at.kind === 'ddl-source') return at.ddlSourceId; return undefined; },
    getChildren(parent) {
      if (!vscode.workspace.isTrusted) return [];
      if (parent) return parent.children?.() ?? [];
      return store.list().map(source => Object.assign(new vscode.TreeItem(source.name, Collapsed), { id: `ddl-source:${source.id}`, kind: 'ddl-source', ddlSourceId: source.id, contextValue: 'rocketbrain.ddlSource',
        iconPath: new vscode.ThemeIcon('file-code'), tooltip: [source.name, ...source.files].join('\n'), children() { return children(this); } }));
    }
  };
}

/**
 * What the DDL data sources know for a SQL file that has no data source of its own: the names of the source the file belongs to, else those
 * of all of them. `complete` offers tables, views and columns, `find` answers the places where the name at the caret is made.
 */
function createDdlNames({ store, tree, fileDialect = () => undefined }) {
  const shapeOf = onceFor(outline => ({ files: new Set(outline.files.map(plain)), catalogs: outline.schemas.map(({ name, objects }) => {
    const all = objects.map(object => ({ ...object, kind: /view/u.test(object.kind) ? 'view' : 'table', columns: object.columns.map(column => ({ ...column, type: column.type ?? '' })) }));
    return { database: name, tables: all.filter(object => object.kind === 'table'), views: all.filter(object => object.kind === 'view') };
  }) }));
  // A table that is not in a query stands behind one of these words.
  // The query of CREATE VIEW is looked at by itself.
  const HEAD = /\bcreate\b(?:(?!\bas\b)[^;])*?\bview\b(?:(?!\bas\b)[^;])*\bas\s+(?=select\b|with\b)/giu, bare = text => text.replace(HEAD, part => part.replace(/[^\r\n]/gu, ' '));
  const NAMED = /\b(?:references|on|only|into|update|table|view|exists|from|join)\s+(?:["`[]?[\p{L}\p{N}_$]+["`\]]?\s*\.\s*)?["`[]?$/iu;
  async function scopes(document) {
    const file = plain(document.uri.fsPath), found = [];
    for (const source of store.list()) {
      if (!source.files.length) continue;
      try { found.push({ source, shape: shapeOf(await tree.outline(source)) }); } catch { /* A source that cannot be read has no names. */ }
    }
    const own = found.filter(({ shape }) => shape.files.has(file));
    return (own.length ? own : found).map(({ source, shape }) => ({ dialect: readsAs(source.dialect) ?? fileDialect(document.uri) ?? 'generic', catalogs: shape.catalogs }));
  }
  return {
    /** The tables and views a file knows: [{ schema, name, columns }]. */
    async tables(document) { return (await scopes(document)).flatMap(({ catalogs }) => catalogs.flatMap(catalog => [...catalog.tables, ...catalog.views].map(table => ({ ...table, schema: catalog.database || undefined })))); },
    async complete(document, offset) {
      const text = document.getText(), seen = new Set(), found = [];
      for (const { dialect, catalogs } of await scopes(document)) for (const catalog of catalogs) for (const item of liveCompletions(text, offset, { dialect, catalog })) {
        const key = JSON.stringify([item.kind, item.label, item.detail]);
        if (item.kind !== 'keyword' && !seen.has(key)) { seen.add(key); found.push(item); }
      }
      return found;
    },
    async find(document, offset) {
      const text = document.getText(), query = bare(text), found = [], start = offset - /[\p{L}\p{N}_$]*$/u.exec(text.slice(0, offset))[0].length;
      for (const { dialect, catalogs } of await scopes(document)) for (const catalog of catalogs) {
        const object = catalogObjectAt(query, offset, catalog), name = object?.table ?? (NAMED.test(text.slice(0, start)) ? subjectAt(text, offset, dialect) : undefined);
        const table = name === undefined ? undefined : [...catalog.tables, ...catalog.views].find(item => same(item.name, name));
        const at = object?.column === undefined ? table?.at : table?.columns.find(column => same(column.name, object.column))?.at ?? table?.at;
        if (at && !found.some(item => item.file === at.file && item.offset === at.offset)) found.push(at);
      }
      return found;
    }
  };
}

/**
 * The session of Data Sources and Drivers with the DDL data sources beside the others. It has the actions ddlAdd, ddlSelect, ddlEdit and
 * ddlPick of its own, and takes Remove, Duplicate, Apply and OK while one of them is chosen or changed.
 */
function withDdlSources(session, { store, pick, isTrusted = () => true, changed = () => {}, requested = () => undefined, dump = () => {} }) {
  let drafts = store.list(), saved = JSON.stringify(drafts), chosen = null;
  // The data sources to be written into the files of a draft once it is saved.
  const dumps = new Map();
  const dirty = () => JSON.stringify(drafts) !== saved, current = () => drafts.find(item => item.id === chosen);
  const free = (name, own) => { let next = name; for (let number = 2; drafts.some(item => item.id !== own && same(item.name, next)); number++) next = `${name} [${number}]`; return next; };
  function shown(state) {
    if (!state || state.closed) return state;
    const before = new Map(JSON.parse(saved).map(item => [item.id, JSON.stringify(item)])), source = state.section === 'Data Sources' ? current() : undefined;
    return { ...state, ddlSources: drafts.map(item => ({ id: item.id, name: item.name, dirty: before.get(item.id) !== JSON.stringify(item) })),
      ...source && { selectedId: null, selected: null, selectedDdl: { ...source, problem: source.files.length ? null : NO_FILES, dialects: SQL_DIALECTS.map(item => item.name) }, schemaSelection: null },
      actions: { ...state.actions, ...source && { test: false }, ...dirty() && { apply: true, ok: true } } };
  }
  const refused = message => { const state = shown(session.snapshot()); return { ...state, problem: { kind: 'ddl', message } }; };
  async function own(action, details) {
    const source = current();
    switch (action) {
      case 'ddlAdd': {
        if (drafts.length >= MAX) return refused(`At most ${MAX} DDL data sources are supported.`);
        const id = randomUUID();
        drafts = [...drafts, normal({ id, name: free(NAME), files: [] })]; chosen = id;
        break;
      }
      case 'ddlFrom': {
        const made = requested(details.request);
        if (!made) return refused('Choose Dump to DDL Data Source again.');
        if (drafts.length >= MAX) return refused(`At most ${MAX} DDL data sources are supported.`);
        const id = randomUUID();
        drafts = [...drafts, normal({ id, name: free(`${made.name.slice(0, 100)} (DDL)`), files: [], dialect: NAMES[made.dialect], origin: made.id })]; chosen = id; dumps.set(id, made);
        break;
      }
      case 'ddlSelect': if (drafts.some(item => item.id === details.id)) chosen = details.id; break;
      case 'ddlEdit': case 'ddlPick': case 'ddlRoot': {
        if (!source) break;
        let values = details.values ?? {};
        if (action === 'ddlPick') { const files = await pick(details.folders === true) ?? []; values = { files: [...source.files, ...files] }; }
        if (action === 'ddlRoot') { const [directory] = await pick(true) ?? []; values = directory ? { layout: { root: directory } } : {}; }
        if (values.layout) values = { ...values, layout: { ...source.layout, ...values.layout } };
        const next = normal({ ...source, ...values, id: source.id });
        if (!next) return refused('Enter a name for the DDL data source.');
        if (drafts.some(item => item.id !== source.id && same(item.name, next.name))) return refused(`The name ${next.name} is already used.`);
        drafts = drafts.map(item => item.id === source.id ? next : item);
        break;
      }
      case 'remove': { const at = drafts.indexOf(source); drafts = drafts.filter(item => item !== source); chosen = (drafts[at] ?? drafts.at(-1))?.id ?? null; break; }
      case 'duplicate': { const id = randomUUID(); drafts = [...drafts, { ...source, id, name: free(source.name) }]; chosen = id; break; }
      default: return undefined;
    }
    return shown(session.snapshot());
  }
  return {
    snapshot: () => shown(session.snapshot()),
    async dispatch(request) {
      const { action, ...details } = request ?? {};
      if (/^ddl/u.test(action ?? '') || chosen && ['remove', 'duplicate'].includes(action)) {
        if (!isTrusted()) throw Error('Trust this workspace before changing data sources.');
        return own(action, details);
      }
      if (['apply', 'ok'].includes(action) && dirty()) {
        await store.save(drafts); saved = JSON.stringify(drafts); changed();
        for (const [id, made] of dumps) { dumps.delete(id); const source = drafts.find(item => item.id === id); if (source) dump(source, made); }
      }
      if (['select', 'add', 'section', 'driver', 'back', 'forward'].includes(action)) chosen = null;
      return shown(await session.dispatch(request));
    },
    dispose: () => session.dispose()
  };
}

/**
 * The commands, the watching of the files, the rows of Database Explorer and the names in SQL files. `ownSource(document)` tells whether a
 * SQL file has a data source of its own.
 */
function registerDdlSources(vscode, { state, options, refresh, ownSource = () => false, fileDialect, selected = () => undefined }) {
  // Those who show what the names of the files say: they are told when it was read anew.
  const listeners = new Set(), tell = () => { for (const listener of listeners) listener(); }, requests = new Map(), waited = new WeakSet();
  let objectsOf;
  const store = createDdlStore(state), tree = createDdlTree(vscode, { store, options }), names = createDdlNames({ store, tree, fileDialect });
  let watchers = [], timer, looking = Promise.resolve(), isClosed = false;
  const findFolder = folderLook(), due = new Set(), namesOf = onceFor(found => new Set(found.schemas.flatMap(schema => schema.objects.map(object => object.name.toLowerCase()))));
  function again(id) {
    due.add(id); clearTimeout(timer);
    timer = setTimeout(() => {
      const ids = [...due]; due.clear();
      looking = looking.catch(() => {}).then(async () => {
        let isOther = false;
        for (const one of ids) { const source = store.find(one); if (source && !isClosed && await tree.again(source)) isOther = true; }
        // A build below a directory of a source makes folders all the time: nothing is drawn anew for those without SQL files.
        if (isOther && !isClosed) { refresh(); tell(); }
      });
    }, 300); timer.unref?.();
  }
  /** Something happened below a directory of a source. A folder that comes or goes with its files is told without them. */
  function hear(id, directory, what, file) {
    if (file !== undefined && path.relative(directory, file).split(path.sep).some(part => LEFT_OUT.test(part))) return;
    if (file === undefined || SQL_FILE.test(file)) again(id);
    else if (what === 'new') findFolder(file, () => !due.has(id), () => again(id));
    else if (!due.has(id) && tree.holds(id, file)) again(id);
  }
  function watch() {
    for (const watcher of watchers.splice(0)) watcher.dispose();
    for (const { id, files, autoSync } of store.list()) if (autoSync) for (const file of files) {
      // A file is watched in its directory, so that one that is written anew is still seen.
      const own = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(vscode.Uri.file(path.dirname(file)), path.basename(file)));
      const inside = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(vscode.Uri.file(file), '**/*'));
      own.onDidCreate(() => again(id)); own.onDidChange(() => again(id)); own.onDidDelete(() => again(id));
      inside.onDidCreate(uri => hear(id, file, 'new', uri?.fsPath)); inside.onDidChange(uri => hear(id, file, 'changed', uri?.fsPath)); inside.onDidDelete(uri => hear(id, file, 'gone', uri?.fsPath));
      watchers.push(own, inside);
    }
  }
  async function open(at) {
    if (!vscode.workspace.isTrusted || typeof at?.file !== 'string' || !Number.isInteger(at.offset)) return undefined;
    const document = await vscode.workspace.openTextDocument(vscode.Uri.file(at.file)), start = document.positionAt(at.offset);
    return vscode.window.showTextDocument(document, { selection: new vscode.Range(start, start) });
  }
  async function pick(folders) {
    const chosen = await vscode.window.showOpenDialog({ title: 'Add directories or DDL files', openLabel: 'Add', canSelectFiles: !folders, canSelectFolders: folders, canSelectMany: true,
      ...!folders && { filters: { 'SQL files': ['sql', 'ddl'], 'All files': ['*'] } } });
    return chosen?.filter(uri => uri.scheme === 'file').map(uri => uri.fsPath);
  }
  const changed = () => { tree.renew(); watch(); refresh(); tell(); }, sourceOf = node => store.find(tree.of(node ?? selected()));
  const need = node => { const source = sourceOf(node); if (!source) throw Error('Select a DDL data source in Database Explorer.'); return source; };
  const dialog = values => vscode.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog', values);
  /** Reads the files of a source again, also when Auto sync is off. */
  async function reread(node) {
    if (!vscode.workspace.isTrusted) throw Error('Trust this workspace before reading its files.');
    const source = need(node);
    tree.forget(source.id); await tree.outline(source); refresh(); tell();
    return { state: 'refreshed' };
  }
  async function remove(node) {
    const source = need(node);
    if (await vscode.window.showWarningMessage(`Remove ${source.name}? Its SQL files stay.`, { modal: true }, 'Remove') !== 'Remove') return undefined;
    await store.save(store.list().filter(item => item.id !== source.id)); changed();
    return { state: 'removed' };
  }
  /** Dump to DDL Data Source: into the one that was made from this data source before, or into a new one of Data Sources and Drivers. */
  async function dump(item) {
    if (!vscode.workspace.isTrusted) throw Error('Trust this workspace before writing files.');
    if (!objectsOf) throw Error('Database Explorer is not ready yet.');
    const made = await objectsOf(item), before = store.list().filter(source => source.origin === made.id);
    if (before.length) {
      const chosen = await vscode.window.showQuickPick([...before.map(source => ({ label: source.name, source })), { label: 'New DDL Data Source…' }], { title: 'Dump to DDL Data Source' });
      if (!chosen) return undefined;
      if (chosen.source) return dumpInto(chosen.source, made);
    }
    const request = randomUUID();
    requests.clear(); requests.set(request, made);
    return dialog({ ddlFrom: request });
  }
  async function dumpInto(source, made) {
    let root = source.layout.root;
    for (const file of root ? [] : source.files) if ((await fs.stat(file).catch(() => undefined))?.isDirectory()) { root = file; break; }
    if (!root) throw Error(`Add a directory to ${source.name} and choose Dump to DDL Data Source again.`);
    const progress = { location: vscode.ProgressLocation?.Notification, title: `Dump to ${source.name}`, cancellable: true };
    let left = made.left ?? 0;
    const files = await vscode.window.withProgress(progress, async (report, token) => {
      const texts = [];
      for (const { write, ...object } of made.objects) {
        if (token?.isCancellationRequested) return undefined;
        report?.report?.({ message: object.name, increment: 100 / made.objects.length });
        const text = await write(source.layout);
        if (text === undefined && object.kind === 'view') { left++; continue; }
        texts.push({ ...object, text });
      }
      if (!texts.length) throw Error('There is no definition to write.');
      return dumpedFiles(texts, source.layout, { dialect: readsAs(source.dialect) });
    });
    if (!files) return { state: 'cancelled' };
    const found = await compare(root, files), many = count => `${count} ${count === 1 ? 'file' : 'files'}`;
    if (found.replaced.length && await vscode.window.showWarningMessage(`${many(found.replaced.length)} in ${root} will be replaced.`, { modal: true, detail: found.replaced.slice(0, 10).map(file => file.path).join('\n') }, 'Replace') !== 'Replace') return { state: 'cancelled' };
    await writeFiles(root, [...found.made, ...found.replaced]);
    // The files belong to the source also when its root path is another directory.
    const now = store.list(), at = now.find(item => item.id === source.id), covered = at?.files.some(file => { const inside = path.relative(file, root); return inside === '' || !inside.startsWith('..') && !path.isAbsolute(inside); });
    if (at && !covered) await store.save(now.map(item => item === at ? { ...item, files: [...item.files, root] } : item));
    changed();
    const missing = left ? ` ${left === 1 ? 'One view has' : `${left} views have`} no text to write.` : '';
    const skipped = made.skipped?.size ? ` The files do not include definitions for: ${[...made.skipped].join(', ')}.` : '';
    void vscode.window.showInformationMessage(`${many(files.length)} of ${made.name} ${files.length === 1 ? 'is' : 'are'} in ${root}.${missing}${skipped}`);
    return { state: 'written', files: files.length };
  }
  const failed = error => { void vscode.window.showErrorMessage(error.message); };
  const actions = { dump, open: value => open(value?.ddlAt ?? (typeof value?.file === 'string' ? value : selected()?.ddlAt)), properties: node => dialog({ ddlId: need(node).id }),
    duplicate: node => dialog({ ddlId: need(node).id, startDuplicate: true }), remove };
  const subscriptions = Object.entries(actions).map(([name, run]) => vscode.commands.registerCommand(`rocketbrain.db.ddl.${name}`, async value => {
    try { return await run(value); } catch (error) { return vscode.window.showErrorMessage(error.message); }
  }));
  const serves = document => vscode.workspace.isTrusted && !document.isClosed && store.list().length > 0 && !ownSource(document), files = { language: 'sql', scheme: 'file' };
  if (vscode.languages?.registerCompletionItemProvider) subscriptions.push(vscode.languages.registerCompletionItemProvider(files, {
    async provideCompletionItems(document, position, token) {
      if (!serves(document)) return undefined;
      const { version } = document, found = await names.complete(document, document.offsetAt(position));
      if (token?.isCancellationRequested || document.version !== version) return undefined;
      return found.map(value => Object.assign(new vscode.CompletionItem(value.label, vscode.CompletionItemKind[{ table: 'Struct', column: 'Field', alias: 'Reference' }[value.kind]]), { detail: value.detail, insertText: value.insertText }));
    }
  }, '.'));
  if (vscode.languages?.registerDefinitionProvider) subscriptions.push(vscode.languages.registerDefinitionProvider(files, {
    async provideDefinition(document, position, token) {
      if (!serves(document)) return undefined;
      const places = [];
      for (const { file, offset } of await names.find(document, document.offsetAt(position))) {
        if (token?.isCancellationRequested) return undefined;
        const uri = vscode.Uri.file(file), start = (await vscode.workspace.openTextDocument(uri)).positionAt(offset);
        places.push(new vscode.Location(uri, start));
      }
      return places;
    }
  }));
  watch();
  return { store, tree, refresh: reread, of: node => tree.of(node),
    /** What the rows of Database Explorer hold, for Dump to DDL Data Source. */
    attachObjects(read) { objectsOf = read; },
    onDidChange(listener) { listeners.add(listener); return { dispose: () => listeners.delete(listener) }; },
    /** Whether a table or view a SQL file names is made by a DDL data source. A source that was not read yet is read, and the listeners are told. */
    knows(document, name) {
      if (document?.uri?.scheme !== 'file' || !serves(document)) return false;
      const wanted = String(name).replace(/^["`[]|["`\]]$/gu, '').toLowerCase();
      return store.list().some(source => {
        const found = tree.read(source);
        if (!found && source.files.length) { const reading = tree.outline(source); if (!waited.has(reading)) { waited.add(reading); reading.then(tell, () => {}); } }
        if (!found) return false;
        return namesOf(found).has(wanted);
      });
    },
    /** The tables and views a SQL file of the DDL data sources knows, with their columns. */
    tables: async document => document?.uri?.scheme === 'file' && serves(document) ? names.tables(document) : [],
    /** What the chosen row is, for the shortcuts: the data source, something with a definition, or another row of one. */
    placeOf: node => !tree.of(node) ? '' : node.kind === 'ddl-source' ? 'source' : node.ddlAt ? 'object' : 'other',
    wrap: session => withDdlSources(session, { store, pick, isTrusted: () => vscode.workspace.isTrusted, changed,
      requested: id => requests.get(id), dump: (source, made) => { requests.clear(); void dumpInto(source, made).catch(failed); } }),
    /** Resolves when the files of the changes heard so far have been looked at. */
    looked: () => looking,
    dispose() { isClosed = true; clearTimeout(timer); for (const subscription of subscriptions) subscription.dispose(); for (const watcher of watchers.splice(0)) watcher.dispose(); } };
}

module.exports = { createDdlNames, createDdlStore, createDdlTree, readSource, registerDdlSources, withDdlSources };
