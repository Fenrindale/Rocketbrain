'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { placeReader } = require('./sql-usages-vscode');
const { renameUsages, definitionUsages, textUsages, projected, UnreadSql } = require('./sqlite-rename-usages');
const { objectScript } = require('./sql-object-scope');
const { createSqliteSource } = require('./live/sqlite-source');
const { findScopeList } = require('../find-in-files-vscode');

const MAX_FILES = 500, MAX_FILE = 256 * 1024, MAX_BYTES = 8 * 1024 * 1024, MAX_PLACES = 2000;
const SKIP = '**/{.git,.idea,.gradle,node_modules,target,build,out,dist,.vscode-test}/**';
const local = uri => uri?.scheme === 'file' && !uri.authority && !uri.query && !uri.fragment && path.isAbsolute(uri.fsPath);
const key = file => process.platform === 'win32' ? path.normalize(file).toLowerCase() : path.normalize(file);
const rangeKey = ({ uri, line, column, endLine, endColumn }) => JSON.stringify([uri, line, column, endLine, endColumn]);
const cancelled = { state: 'cancelled' };
const scheme = 'rocketbrain-sqlite-rename';

async function identity(file) {
  const info = await fs.stat(file, { bigint: true });
  return `${info.dev}:${info.ino}:${info.birthtimeNs}`;
}

// Search the current schema read-only, even when the explorer is showing its last known copy.
async function schemaOf(source, loaded = false, signal) {
  const file = source.item.route().file;
  const id = await identity(file), connection = await createSqliteSource({ file }).connect({ readOnly: true, signal });
  try {
    // Keep the definition text, schema cookie and catalog in the same snapshot.
    const query = async sql => (await connection.run(sql, { signal, maxRows: MAX_FILES, maxBytes: MAX_BYTES, timeoutMs: 30000 })).results[0];
    await query('BEGIN');
    const version = (await query('PRAGMA main.schema_version')).rows[0][0];
    const outline = await connection.outline();
    const objects = outline.schemas.find(schema => schema.name === 'main')?.objects;
    const definitions = loaded ? await query("SELECT type, name, sql FROM main.sqlite_schema WHERE type IN ('view', 'trigger') AND sql IS NOT NULL ORDER BY type, name") : undefined;
    if (definitions?.truncated || definitions?.cut?.length) throw Error('Too many or oversized SQLite definitions. Narrow the search.');
    if (!objects || id !== await identity(file)) throw Error('The SQLite file changed. Refresh Database Explorer.');
    const catalog = { database: 'main', dialect: 'sqlite', tables: objects.filter(row => row.kind !== 'view'), views: objects.filter(row => row.kind === 'view') };
    const shape = JSON.stringify([version, objects.map(row => [row.name, row.kind, row.columns.map(item => item.name)])]);
    return { catalog, id, shape, version, definitions: definitions?.rows ?? [] };
  } finally { await connection.close(); }
}

function renameScopes(current, sources) {
  const list = findScopeList({ database: true, current: current && path.basename(current.fsPath) });
  const choices = ['all', 'project', 'attached', 'scratches', 'viewed', 'recent', 'open', 'current', 'changes', 'changesHere'];
  const disabled = (id, label) => ({ id, label, off: true });
  return [...list.filter(item => choices.includes(item.id)).map(item => item.id === 'changes' ? { ...item, off: true } : item),
    disabled('context', 'Context Data Sources'), disabled('connected', 'Connected Data Sources'), disabled('cached', 'Cached Database Sources'),
    disabled('sources', 'All Data Sources'), ...sources.map((item, index) => disabled(`source:${index}`, item.name))];
}

/** A prepared change belongs to the source, schema and documents used to draw its preview. */
function createSqliteRename(vscode, database, { execute, withProgress, subscriptions }) {
  const { workspace, window } = vscode;
  const pending = new Map();
  const assertCurrent = source => {
    if (!workspace.isTrusted) throw Error('Trust this workspace before renaming a database object.');
    source.assertCurrent();
  };
  // Preview documents are snapshots of this search. Their URIs cannot be
  // used to fetch another object, reopen a file, or run SQL.
  if (subscriptions && workspace.registerTextDocumentContentProvider) {
    subscriptions.push(workspace.registerTextDocumentContentProvider(scheme, {
      provideTextDocumentContent(uri) {
        const found = pending.get(uri.query);
        if (!found) return;
        assertCurrent(found.request.source);
        return found.plan.snapshots.get(String(uri));
      }
    }));
  }
  const binding = (uri, source) => {
    const own = database.describeEditorFile?.(uri);
    if (!own) return undefined;
    if (own.profileId !== source.id || own.database && own.database !== 'main') return 'other';
    return own.kind === 'console' || own.kind === 'query' ? own.kind : 'other';
  };
  function route(document) {
    if (!database.sqlActionContext) return '';
    const action = database.sqlActionContext(document);
    if (!action?.edit || !action.run) return undefined;
    return JSON.stringify([action.profile, action.profileRevision]);
  }

  async function candidates({ source, current, scope, answer }) {
    const files = new Map(), documents = new Map();
    const add = uri => { if (local(uri) && !files.has(key(uri.fsPath))) files.set(key(uri.fsPath), uri); };
    for (const document of workspace.textDocuments ?? []) {
      if (!document.isClosed && local(document.uri)) documents.set(key(document.uri.fsPath), document);
    }
    if (scope.id === 'current') add(current);
    else if (scope.id === 'open') {
      for (const group of window.tabGroups?.all ?? []) for (const tab of group.tabs) add(tab.input?.uri);
      for (const editor of window.visibleTextEditors ?? []) add(editor.document.uri);
      add(current);
    } else {
      for (const { uri } of documents.values()) if (binding(uri, source) === 'console') add(uri);
      for (const file of await database.consoleFilesOf?.(source.id) ?? []) add(vscode.Uri.file(file));
      if (scope.id === 'project') {
        for (const [address, id] of database.attachedSqlFiles?.() ?? []) if (id === source.id) add(vscode.Uri.parse(address));
        add(current);
        if (answer.text || answer.comments) {
          const mask = answer.text ? '**/*.{sql,txt,md}' : '**/*.sql';
          for (const uri of await workspace.findFiles(mask, SKIP, MAX_FILES + 1)) add(uri);
        }
      }
    }
    if (files.size > MAX_FILES) throw Error('Too many files to review. Choose a smaller scope.');
    return { files, documents };
  }

  async function search(request, signal, id) {
    const { source, target, answer, scope } = request;
    assertCurrent(source);
    const schema = await schemaOf(source, answer.loaded && scope.id === 'project', signal);
    projected(schema.catalog, target, answer.name);
    const { files, documents } = await candidates(request), places = [], changes = [], skipped = [];
    const snapshots = new Map(), dependencies = new Set();
    let bytes = 0, review = false;
    function record(text, uri, hits, kind, unit) {
      const at = placeReader(text), edits = [];
      for (const hit of hits) {
        const start = at(hit.start), end = at(hit.end);
        const type = hit.type === 'comment' ? 'Usage in comments' : kind === 'console' ? 'Usage in Database Consoles' :
          kind === 'trigger' ? 'Usage in Triggers' : kind === 'view' ? 'Usage in Views' : 'Unclassified';
        const place = { uri: String(uri), line: start.line, column: start.column, endLine: end.line, endColumn: end.column, type };
        if (hit.unit || unit) place.unit = hit.unit ?? unit;
        if (hit.type === 'code') edits.push({ ...hit, key: rangeKey(place) });
        else if (hit.type === 'view' || hit.type === 'trigger') {
          place.note = 'SQLite updates this definition during Rename. It cannot be excluded separately.';
          dependencies.add(rangeKey(place));
        } else { place.note = 'Text occurrence. The text will stay unchanged.'; review = true; }
        places.push(place);
        if (places.length > MAX_PLACES) throw Error('Too many usages to review. Choose a smaller scope.');
      }
      return edits;
    }
    for (const [kind, name, text] of schema.definitions) {
      if (signal.aborted) return;
      bytes += Buffer.byteLength(text);
      if (bytes > MAX_BYTES) throw Error('Too much text to review. Choose a smaller scope.');
      if (!text.toLowerCase().includes(target.name.toLowerCase()) && !/["`\]]/u.test(target.name)) continue;
      let hits;
      try { hits = definitionUsages(text, schema.catalog, target, kind, answer.comments); }
      catch (error) { if (!(error instanceof UnreadSql)) throw error; skipped.push(name); continue; }
      if (!hits.length) continue;
      const file = name.replace(/[/\\\u0000-\u001f]/gu, '_');
      const uri = vscode.Uri.from({ scheme, path: `/main/${kind}/${snapshots.size}/${file}.sql`, query: id });
      snapshots.set(String(uri), text);
      record(text, uri, hits, kind, { id: '0', title: name, icon: kind === 'view' ? 'eye' : 'zap' });
    }
    for (const [file, uri] of files) {
      if (signal.aborted) return;
      assertCurrent(source);
      const kind = binding(uri, source);
      if (kind === 'other' || scope.id === 'scratches' && kind !== 'console') continue;
      if (!kind && (!/\.(?:sql|txt|md)$/iu.test(file) || !workspace.getWorkspaceFolder?.(uri))) continue;
      let document = documents.get(file), text;
      try {
        const info = await fs.lstat(uri.fsPath);
        if (!info.isFile() || info.size > MAX_FILE || key(await fs.realpath(uri.fsPath)) !== file) { skipped.push(uri); continue; }
        text = document ? document.getText() : await fs.readFile(uri.fsPath, 'utf8');
      } catch { skipped.push(uri); continue; }
      if (Buffer.byteLength(text) > MAX_FILE || text.includes('\0')) { skipped.push(uri); continue; }
      bytes += Buffer.byteLength(text);
      if (bytes > MAX_BYTES) throw Error('Too much text to review. Choose a smaller scope.');
      if (!text.toLowerCase().includes(target.name.toLowerCase()) && !/["`\]]/u.test(target.name)) continue;
      let hits, revision;
      if (kind) {
        // Read the editor model before computing offsets: its encoding, BOM and
        // line endings can differ from the file, and it may hold unsaved edits.
        document ??= await workspace.openTextDocument(uri);
        revision = route(document);
        if (document.isClosed || document.languageId !== 'sql' || binding(document.uri, source) !== kind || revision === undefined) { skipped.push(uri); continue; }
        text = document.getText();
        try { hits = renameUsages(text, schema.catalog, target, answer.name, answer.comments); }
        catch (error) { if (!(error instanceof UnreadSql)) throw error; skipped.push(uri); continue; }
      } else {
        // Unattached project files only supply text matches. A name alone
        // cannot associate the SQL file with this data source.
        hits = answer.text ? textUsages(text, target.name) : [];
        if (/\.sql$/iu.test(file)) {
          const parsed = objectScript(text, { dialect: 'sqlite' });
          const words = textUsages(text, target.name, parsed), inside = new Set(words.map(hit => hit.start));
          hits = hits.filter(hit => !inside.has(hit.start));
          if (answer.comments) hits.push(...words);
        }
      }
      if (!hits.length) continue;
      const edits = record(text, document?.uri ?? uri, hits, kind);
      if (edits.length) changes.push({ document, version: document.version, kind, revision, edits });
    }
    if (signal.aborted) return;
    assertCurrent(source);
    return { schema: { id: schema.id, shape: schema.shape, version: schema.version }, places, changes, skipped, review, snapshots, dependencies };
  }

  async function start(request, again = false) {
    const { target, source, scope, answer } = request;
    const id = `sqlite-rename:${randomUUID()}`, column = target.kind === 'column';
    const plan = await withProgress('Searching for Usages', signal => search(request, signal, id));
    if (!plan) return cancelled;
    if (!again && !answer.preview && !plan.review && !plan.skipped.length) return apply(request, plan, []);
    const heading = `Usages in ${scope.label}`;
    const notes = plan.skipped.length ? [`Skipped ${plan.skipped.length} unreadable, oversized or unsupported SQL definitions or files. Review them before applying Rename.`] : [];
    pending.set(id, { request, plan });
    while (pending.size > 5) pending.delete(pending.keys().next().value);
    try {
      for (const uri of plan.snapshots.keys()) await workspace.openTextDocument(vscode.Uri.parse(uri));
      assertCurrent(source);
      await execute('rocketbrain.desktop.findUsagesWindow', {
        id, title: 'Refactoring Preview', caption: `${column ? 'Column' : 'Table'} to be renamed to ${answer.name}`,
        name: target.name, detail: `${column ? `main.${target.table}` : 'main'} [${source.name}]`, icon: column ? 'symbol-field' : 'table',
        heading, notes, where: scope.label, places: plan.places, closed: 'rocketbrain.db.tree.renameUsagesClosed',
        actions: [{ label: 'Refactor', command: 'rocketbrain.db.tree.renameUsagesApply', args: [id] }, { label: 'Cancel' }]
      }, true);
    } catch (error) { pending.delete(id); throw error; }
    return { state: 'preview', found: plan.places.length, skipped: plan.skipped.length };
  }

  async function apply(request, plan, left) {
    const { source, rename } = request, excluded = new Set(left.map(rangeKey));
    if (left.some(item => plan.dependencies.has(rangeKey(item)))) throw Error('SQLite maintains these dependencies. Start Rename again and keep the view and trigger references included.');
    const current = ({ document, version, kind, revision }) => !document.isClosed && document.version === version &&
      binding(document.uri, source) === kind && route(document) === revision;
    let files = plan.changes.map(file => ({ ...file, edits: file.edits.filter(edit => !excluded.has(edit.key)) })).filter(file => file.edits.length);
    assertCurrent(source);
    const check = async () => {
      const latest = await schemaOf(source);
      assertCurrent(source);
      if (latest.id !== plan.schema.id || latest.shape !== plan.schema.shape) throw Error('The SQLite schema changed. Start Rename again.');
    };
    await check();
    if (!files.every(current)) {
      const answer = await execute('rocketbrain.desktop.renameChanges');
      if (answer === 'rerun') return start(request, true);
      if (answer !== 'continue') return cancelled;
      await check();
      files = files.filter(current);
    }
    // Opening the writer can take time. Another window might replace the file
    // or rebuild an object under the same name after the read-only check.
    const result = await rename({
      guard: () => assertCurrent(source),
      async checkSqlite(connection, signal) {
        const version = (await connection.run('PRAGMA main.schema_version', { signal })).results[0].rows[0][0];
        if (version !== plan.schema.version || await identity(source.item.route().file) !== plan.schema.id)
          throw Error('The SQLite schema changed. Start Rename again.');
      }
    });
    if (result.state !== 'applied' || !files.length) return result;
    // DDL and WorkspaceEdit are separate operations. A file changed while
    // SQLite was writing must never receive offsets from the old revision.
    try {
      assertCurrent(source);
      if (!files.every(current)) throw Error();
      const edit = new vscode.WorkspaceEdit();
      for (const { document, edits } of files) for (const item of edits)
        edit.replace(document.uri, new vscode.Range(document.positionAt(item.start), document.positionAt(item.end)), item.replacement);
      if (!await workspace.applyEdit(edit)) throw Error();
    } catch {
      void window.showWarningMessage('The SQLite object was renamed. SQL files could not be updated. Review the remaining references.');
      return { ...result, files: 'unchanged' };
    }
    return result;
  }
  return {
    start, renameScopes,
    renameUsagesClosed: ({ id } = {}) => pending.delete(id),
    async renameUsagesApply(id, left = []) {
      const found = pending.get(id);
      if (!found || !Array.isArray(left)) throw Error('This preview is out of date. Start Rename again.');
      pending.delete(id);
      return apply(found.request, found.plan, left);
    }
  };
}

module.exports = { createSqliteRename };
