'use strict';

const fs = require('node:fs/promises'), path = require('node:path');
const { randomUUID } = require('node:crypto');
const { createTreeRows } = require('./source-tree');
const { readDdl } = require('./ddl-files');
const { SQL_DIALECTS } = require('./sql-dialect-mappings');

// DDL data sources (docs/desktop-04820-ddl-data-source.md): a data source that is made of SQL files. It is set up in Data Sources and
// Drivers, stands in Database Explorer with the schemas, tables and views the files make, and is read again when they change.
const KEY = 'rocketbrain.ddlSources.v1', NAME = 'DDL data source', MAX = 32;
const FILES = 2000, BYTES = 8 * 1024 * 1024, ALL_BYTES = 64 * 1024 * 1024;
const NO_FILES = 'No DDL files specified';
// The dialects of SQL Dialects, with the name this program reads SQL by.
const READS = { MySQL: 'mysql', MariaDB: 'mariadb', PostgreSQL: 'postgresql', Cockroach: 'postgresql', Greenplum: 'postgresql', Redshift: 'postgresql', SQLite: 'sqlite', TSQL: 'mssql', AZURE: 'mssql', Oracle: 'oracle', OracleSqlPlus: 'oracle' };
const readsAs = name => READS[SQL_DIALECTS.find(item => item.name === name)?.id];
const same = (one, other) => String(one).toLowerCase() === String(other).toLowerCase();

const text = (value, longest) => typeof value === 'string' && value.length <= longest && !/[\0\r\n]/u.test(value) ? value : undefined;
function normal(value) {
  const id = text(value?.id, 64), name = text(value?.name, 120)?.trim();
  if (!id || !name) return undefined;
  const files = (Array.isArray(value.files) ? value.files : []).filter(file => text(file, 4096) && path.isAbsolute(file)).slice(0, FILES);
  return { id, name, files: [...new Set(files)], dialect: SQL_DIALECTS.some(item => item.name === value.dialect) ? value.dialect : '', autoSync: value.autoSync !== false };
}
function createDdlStore(state) {
  const list = () => (Array.isArray(state.get(KEY)) ? state.get(KEY) : []).map(normal).filter(Boolean).slice(0, MAX);
  return { list, find: id => list().find(item => item.id === id), save: items => state.update(KEY, items.map(normal).filter(Boolean).slice(0, MAX)) };
}

/** The SQL files of a source: the files it names and those in its directories. */
async function filesOf(source) {
  const found = [], missing = [];
  async function visit(place, top) {
    if (found.length >= FILES) return;
    let about;
    try { about = await fs.stat(place); } catch { if (top) missing.push(place); return; }
    if (about.isFile()) { if (top || /\.(?:sql|ddl)$/iu.test(place)) found.push({ file: place, size: about.size }); return; }
    if (!about.isDirectory()) return;
    const inside = (await fs.readdir(place, { withFileTypes: true })).filter(entry => !entry.isSymbolicLink() && !/^(?:\.git|node_modules)$/u.test(entry.name));
    for (const entry of inside.sort((one, other) => one.name < other.name ? -1 : 1)) await visit(path.join(place, entry.name), false);
  }
  for (const file of source.files) await visit(file, true);
  return { files: found, missing };
}
async function readSource(source) {
  const { files, missing } = await filesOf(source), texts = [], problems = missing.map(file => `${path.basename(file)} is missing`), seen = new Set();
  let total = 0;
  for (const { file, size } of files) {
    if (seen.has(file)) continue;
    seen.add(file);
    if (size > BYTES || total + size > ALL_BYTES) { problems.push(`${path.basename(file)} is too large to read`); continue; }
    total += size;
    texts.push({ file, text: (await fs.readFile(file, 'utf8')).replace(/^﻿/u, '') });
  }
  return { ...readDdl(texts, { dialect: readsAs(source.dialect) }), problems };
}

function createDdlTree(vscode, { store, options, read = readSource }) {
  const rows = createTreeRows(vscode, options), kept = new Map(), { Collapsed } = vscode.TreeItemCollapsibleState;
  function outline(source) {
    const key = JSON.stringify([source.files, source.dialect]), before = kept.get(source.id);
    if (before?.key === key) return before.outline;
    const reading = { key, outline: read(source).then(found => ({ ...found, loadedAt: new Date().toISOString() })) };
    kept.set(source.id, reading);
    return reading.outline;
  }
  const open = at => at && { command: { command: 'rocketbrain.db.ddl.open', title: 'Go to DDL', arguments: [at] } };
  async function children(node) {
    const source = store.find(node.ddlSourceId);
    if (!source) return [];
    if (!source.files.length) return [rows.row(node, NO_FILES, { id: 'empty', kind: 'source-problem', icon: 'warning' })];
    try {
      const found = await outline(source);
      return [...rows.outlineRows(node, { ...found, schemas: found.schemas.map(schema => ({ ...schema, objects: schema.objects.map(object => ({ name: object.name, kind: object.kind,
        row: { kind: 'ddl-object', contextValue: 'rocketbrain.ddlObject', ddlAt: object.at, ...open(object.at) }, details: () => object })) })) }),
      ...found.problems.map((problem, at) => rows.row(node, problem, { id: `problem:${at}`, kind: 'source-problem', icon: 'warning' }))];
    } catch (error) { return [rows.row(node, error.message, { id: 'problem', kind: 'source-problem', icon: 'error' })]; }
  }
  return {
    outline,
    forget(id) { if (id === undefined) kept.clear(); else kept.delete(id); },
    getChildren(parent) {
      if (!vscode.workspace.isTrusted) return [];
      if (parent) return parent.children?.() ?? [];
      return store.list().map(source => Object.assign(new vscode.TreeItem(source.name, Collapsed), { id: `ddl-source:${source.id}`, kind: 'ddl-source', ddlSourceId: source.id, contextValue: 'rocketbrain.ddlSource',
        iconPath: new vscode.ThemeIcon('file-code'), tooltip: [source.name, ...source.files].join('\n'), children() { return children(this); } }));
    }
  };
}

/**
 * The session of Data Sources and Drivers with the DDL data sources beside the others. It has the actions ddlAdd, ddlSelect, ddlEdit and
 * ddlPick of its own, and takes Remove, Duplicate, Apply and OK while one of them is chosen or changed.
 */
function withDdlSources(session, { store, pick, isTrusted = () => true, changed = () => {} }) {
  let drafts = store.list(), saved = JSON.stringify(drafts), chosen = null;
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
        drafts = [...drafts, { id, name: free(NAME), files: [], dialect: '', autoSync: true }]; chosen = id;
        break;
      }
      case 'ddlSelect': if (drafts.some(item => item.id === details.id)) chosen = details.id; break;
      case 'ddlEdit': case 'ddlPick': {
        if (!source) break;
        let values = details.values ?? {};
        if (action === 'ddlPick') { const files = await pick(details.folders === true) ?? []; values = { files: [...source.files, ...files] }; }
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
      if (['apply', 'ok'].includes(action) && dirty()) { await store.save(drafts); saved = JSON.stringify(drafts); changed(); }
      if (['select', 'add', 'section', 'driver', 'back', 'forward'].includes(action)) chosen = null;
      return shown(await session.dispatch(request));
    },
    dispose: () => session.dispose()
  };
}

/** The commands, the watching of the files and the rows of Database Explorer. */
function registerDdlSources(vscode, { state, options, refresh }) {
  const store = createDdlStore(state), tree = createDdlTree(vscode, { store, options });
  let watchers = [], timer;
  const again = () => { clearTimeout(timer); timer = setTimeout(() => { tree.forget(); refresh(); }, 300); timer.unref?.(); };
  function watch() {
    for (const watcher of watchers.splice(0)) watcher.dispose();
    for (const source of store.list()) if (source.autoSync) for (const file of source.files) {
      // A file is watched in its directory, so that one that is written anew is still seen.
      for (const pattern of [new vscode.RelativePattern(vscode.Uri.file(path.dirname(file)), path.basename(file)), new vscode.RelativePattern(vscode.Uri.file(file), '**/*.{sql,ddl}')]) {
        const watcher = vscode.workspace.createFileSystemWatcher(pattern);
        watcher.onDidCreate(again); watcher.onDidChange(again); watcher.onDidDelete(again);
        watchers.push(watcher);
      }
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
  const command = vscode.commands.registerCommand('rocketbrain.db.ddl.open', async at => {
    try { return await open(at); } catch (error) { return vscode.window.showErrorMessage(error.message); }
  });
  watch();
  return { store, tree, wrap: session => withDdlSources(session, { store, pick, isTrusted: () => vscode.workspace.isTrusted, changed() { tree.forget(); watch(); refresh(); } }),
    dispose() { clearTimeout(timer); command.dispose(); for (const watcher of watchers.splice(0)) watcher.dispose(); } };
}

module.exports = { createDdlStore, createDdlTree, readSource, registerDdlSources, withDdlSources };
