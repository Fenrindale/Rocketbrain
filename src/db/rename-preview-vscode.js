'use strict';

// The usages that Rename of a database object finds, their Refactoring Preview, and what Refactor changes of them. What an engine keeps of its objects, how its texts are read and what becomes of its
// definitions is for the `engine` of a request: src/db/sqlite-rename-vscode.js (docs/desktop-05120-sqlite-rename-search.md) and src/db/server-rename-vscode.js (docs/desktop-05800-rename-usages.md).

const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { placeReader } = require('./sql-usages-vscode');
const { textUsages, UnreadSql } = require('./sqlite-rename-usages');
const { objectScript } = require('./sql-object-scope');
const { findScopeList } = require('../find-in-files-vscode');

const MAX_FILES = 500, MAX_FILE = 256 * 1024, MAX_BYTES = 8 * 1024 * 1024, MAX_PLACES = 2000;
const SKIP = '**/{.git,.idea,.gradle,node_modules,target,build,out,dist,.vscode-test}/**';
const local = uri => uri?.scheme === 'file' && !uri.authority && !uri.query && !uri.fragment && path.isAbsolute(uri.fsPath);
const key = file => process.platform === 'win32' ? path.normalize(file).toLowerCase() : path.normalize(file);
const rangeKey = ({ uri, line, column, endLine, endColumn }) => JSON.stringify([uri, line, column, endLine, endColumn]);
const cancelled = { state: 'cancelled' };
const scheme = 'rocketbrain-rename-source';
const CAPTIONS = { table: 'Table', view: 'View', column: 'Column', procedure: 'Routine', function: 'Routine' };
const ICONS = { table: 'table', view: 'eye', column: 'symbol-field', procedure: 'symbol-function', function: 'symbol-function', trigger: 'zap' };
const GROUPS = { view: 'Usage in Views', trigger: 'Usage in Triggers', procedure: 'Usage in Routines', function: 'Usage in Routines', console: 'Usage in Database Consoles' };

// The list is that of Find in Files. What candidates() below does not look at stays unavailable here.
const UNSEARCHED = new Set(['all', 'attached', 'viewed', 'recent', 'changes', 'changesHere']);
function renameScopes(current, sources) {
  const list = findScopeList({ database: true, current: current && path.basename(current.fsPath) });
  const choices = ['all', 'project', 'attached', 'scratches', 'viewed', 'recent', 'open', 'current', 'changes', 'changesHere'];
  const disabled = (id, label) => ({ id, label, off: true });
  return [...list.filter(item => choices.includes(item.id)).map(item => UNSEARCHED.has(item.id) ? { ...item, off: true } : item),
    disabled('context', 'Context Data Sources'), disabled('connected', 'Connected Data Sources'), disabled('cached', 'Cached Database Sources'),
    disabled('sources', 'All Data Sources'), ...sources.map((item, index) => disabled(`source:${index}`, item.name))];
}

/**
 * A prepared change belongs to the source, the engine's state and the documents used to draw its preview. A request is { engine, source, target, current, scope, answer, rename(options), toConsole() }, and its engine
 * { name, place, script, ownerOf(uri), isUsable(document), revisionOf(document), readsProject, usages(text, uri, comments), read({ name, loaded, comments, signal }), assertSame(state), options(state), follow(definitions, state) }:
 * - read() gives { definitions: [{ kind, name, path, text, hits }], skipped, notes } and whatever else the engine wants to know again;
 * - a hit is { start, end, type, replacement?, note?, unit? }: `code` with a replacement is changed, `held` belongs to the rename and cannot be left out, `follows` is written by the server itself, and anything
 *   else is only listed and has to be seen before something changes;
 * - follow() gets the definitions with the edits that were not left out, once the statement ran or was not wanted, and answers { kept, left }: the names of them.
 */
function createRenamePreview(vscode, database, { execute, withProgress, subscriptions }) {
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

  async function candidates({ engine, source, current, scope, answer }) {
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
      for (const { uri } of documents.values()) if (engine.ownerOf(uri) === 'console') add(uri);
      for (const file of await database.consoleFilesOf?.(source.id) ?? []) add(vscode.Uri.file(file));
      if (scope.id === 'project') {
        for (const [address, id] of database.attachedSqlFiles?.() ?? []) if (id === source.id) add(vscode.Uri.parse(address));
        add(current);
        if (answer.text || answer.comments || engine.readsProject) {
          const mask = answer.text ? '**/*.{sql,txt,md}' : '**/*.sql';
          for (const uri of await workspace.findFiles(mask, SKIP, MAX_FILES + 1)) add(uri);
        }
      }
    }
    if (files.size > MAX_FILES) throw Error('Too many files to review. Choose a smaller scope.');
    return { files, documents };
  }

  async function search(request, signal, id) {
    const { engine, source, target, answer, scope } = request, whole = scope.id === 'project';
    assertCurrent(source);
    const state = await engine.read({ name: answer.name, loaded: Boolean(answer.loaded && whole), comments: Boolean(answer.comments && whole), signal });
    if (signal.aborted) return;
    const { files, documents } = await candidates(request), places = [], changes = [], definitions = [], skipped = [...state.skipped ?? []];
    const snapshots = new Map(), held = new Set();
    let bytes = 0, review = false;
    const weigh = text => { bytes += Buffer.byteLength(text); if (bytes > MAX_BYTES) throw Error('Too much text to review. Choose a smaller scope.'); };
    function record(text, uri, hits, kind, unit) {
      const at = placeReader(text), edits = [];
      for (const hit of hits) {
        const start = at(hit.start), end = at(hit.end);
        const type = hit.type === 'comment' ? 'Usage in comments' : GROUPS[kind] ?? 'Unclassified';
        const place = { uri: String(uri), line: start.line, column: start.column, endLine: end.line, endColumn: end.column, type };
        if (unit || hit.unit) place.unit = unit ?? hit.unit;
        if (hit.type === 'code') edits.push({ ...hit, key: rangeKey(place) });
        else {
          place.note = hit.note ?? 'Text occurrence. The text will stay unchanged.';
          if (hit.type === 'held') held.add(rangeKey(place)); else if (hit.type !== 'follows') review = true;
        }
        places.push(place);
        if (places.length > MAX_PLACES) throw Error('Too many usages to review. Choose a smaller scope.');
      }
      return edits;
    }
    for (const definition of state.definitions) {
      if (signal.aborted) return;
      const { kind, name, text, hits, path: own } = definition;
      weigh(text);
      if (!hits.length) continue;
      let uri; for (let more = 1; !uri || snapshots.has(String(uri)); more++) uri = vscode.Uri.from({ scheme, path: more > 1 ? own.replace(/\.sql$/u, ` (${more}).sql`) : own, query: id });
      snapshots.set(String(uri), text);
      const edits = record(text, uri, hits, kind, { id: '0', title: name, icon: ICONS[kind] });
      if (edits.length) definitions.push({ definition, edits });
    }
    for (const [file, uri] of files) {
      if (signal.aborted) return;
      assertCurrent(source);
      const kind = engine.ownerOf(uri);
      if (kind === 'other' || scope.id === 'scratches' && kind !== 'console') continue;
      if (!kind && (!/\.(?:sql|txt|md)$/iu.test(file) || !workspace.getWorkspaceFolder?.(uri))) continue;
      let document = documents.get(file), text;
      try {
        const info = await fs.lstat(uri.fsPath);
        if (!info.isFile() || info.size > MAX_FILE || key(await fs.realpath(uri.fsPath)) !== file) { skipped.push(uri); continue; }
        text = document ? document.getText() : await fs.readFile(uri.fsPath, 'utf8');
      } catch { skipped.push(uri); continue; }
      if (Buffer.byteLength(text) > MAX_FILE || text.includes('\0')) { skipped.push(uri); continue; }
      weigh(text);
      if (!text.toLowerCase().includes(target.name.toLowerCase()) && !/["`\]]/u.test(target.name)) continue;
      let hits, revision;
      if (kind) {
        // Read the editor model before computing offsets: its encoding, BOM and
        // line endings can differ from the file, and it may hold unsaved edits.
        document ??= await workspace.openTextDocument(uri);
        revision = engine.revisionOf(document);
        if (document.isClosed || document.languageId !== 'sql' || engine.ownerOf(document.uri) !== kind || revision === undefined) { skipped.push(uri); continue; }
        text = document.getText();
        try { hits = engine.usages(text, document.uri, answer.comments); }
        catch (error) { if (!(error instanceof UnreadSql)) throw error; skipped.push(uri); continue; }
      } else {
        // Unattached project files only supply text matches. A name alone
        // cannot associate the SQL file with this data source.
        hits = answer.text ? textUsages(text, target.name) : [];
        if (/\.sql$/iu.test(file)) {
          const parsed = objectScript(text, { dialect: engine.name });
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
    return { state, places, changes, definitions, skipped, review, snapshots, held };
  }

  async function start(request, again = false) {
    const { engine, target, source, scope, answer } = request;
    const id = `rename:${randomUUID()}`;
    const plan = await withProgress('Searching for Usages', signal => search(request, signal, id));
    if (!plan) return cancelled;
    if (!again && !answer.preview && !plan.review && !plan.skipped.length) return apply(request, plan, []);
    const heading = `Usages in ${scope.label}`, { notes: told = [] } = plan.state;
    const notes = [...plan.skipped.length ? [`Skipped ${plan.skipped.length} unreadable, oversized or unsupported SQL definitions or files. Review them before applying Rename.`] : [], ...told];
    pending.set(id, { request, plan });
    while (pending.size > 5) pending.delete(pending.keys().next().value);
    // The statement of a server stands beside its usages: it can be left to somebody else, and be read in a console.
    const script = engine.script ? [{ label: 'Execute SQL Script', check: 'run', checked: true }, { label: 'Open in Console', side: true, keep: true, clears: 'run', command: 'rocketbrain.db.tree.renameUsagesConsole', args: [id] }] : [];
    try {
      for (const uri of plan.snapshots.keys()) await workspace.openTextDocument(vscode.Uri.parse(uri));
      assertCurrent(source);
      await execute('rocketbrain.desktop.findUsagesWindow', {
        id, title: 'Refactoring Preview', caption: `${CAPTIONS[target.kind] ?? 'Object'} to be renamed to ${answer.name}`,
        name: target.name, detail: `${[engine.place, target.kind === 'column' && target.table].filter(Boolean).join('.')} [${source.name}]`.trim(), icon: ICONS[target.kind] ?? 'table',
        heading, notes, where: scope.label, places: plan.places, closed: 'rocketbrain.db.tree.renameUsagesClosed',
        actions: [...script, { label: 'Refactor', command: 'rocketbrain.db.tree.renameUsagesApply', args: [id] }, { label: 'Cancel' }]
      }, true);
    } catch (error) { pending.delete(id); throw error; }
    return { state: 'preview', found: plan.places.length, skipped: plan.skipped.length };
  }

  async function apply(request, plan, left, { run = true } = {}) {
    const { engine, source, rename } = request, excluded = new Set(left.map(rangeKey));
    if (left.some(item => plan.held.has(rangeKey(item)))) throw Error(engine.heldText);
    const current = ({ document, version, kind, revision }) => !document.isClosed && document.version === version &&
      engine.ownerOf(document.uri) === kind && engine.revisionOf(document) === revision;
    const wanted = list => list.map(item => ({ ...item, edits: item.edits.filter(edit => !excluded.has(edit.key)) })).filter(item => item.edits.length);
    let files = wanted(plan.changes); const definitions = wanted(plan.definitions);
    assertCurrent(source);
    const check = async () => { await engine.assertSame?.(plan.state); assertCurrent(source); };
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
    const result = run ? await rename({ guard: () => assertCurrent(source), ...engine.options?.(plan.state) }) : { state: 'changed' };
    if (run && result.state !== 'applied') return result;
    const all = { ...result };
    // DDL and WorkspaceEdit are separate operations. A file changed while
    // the source was writing must never receive offsets from the old revision.
    if (files.length) try {
      if (!workspace.isTrusted) throw Error(); engine.assertAfter?.();
      if (!files.every(current)) throw Error();
      const edit = new vscode.WorkspaceEdit();
      for (const { document, edits } of files) for (const item of edits)
        edit.replace(document.uri, new vscode.Range(document.positionAt(item.start), document.positionAt(item.end)), item.replacement);
      if (!await workspace.applyEdit(edit)) throw Error();
    } catch {
      void window.showWarningMessage(`${run ? `The ${engine.title} object was renamed. ` : ''}SQL files could not be updated. Review the remaining references.`);
      all.files = 'unchanged';
    }
    if (definitions.length && engine.follow) {
      const { kept, left: without } = await engine.follow(definitions, plan.state);
      if (kept.length) { all.definitions = kept; void window.showInformationMessage(`Changed here and not submitted yet: ${kept.join(', ')}.`); }
      if (without.length) void window.showWarningMessage(`These definitions could not be changed: ${without.join(', ')}. Review them in their tabs.`);
    }
    return all;
  }
  const found = id => { const own = pending.get(id); if (!own) throw Error('This preview is out of date. Start Rename again.'); return own; };
  return {
    start, renameScopes,
    renameUsagesClosed: ({ id } = {}) => pending.delete(id),
    async renameUsagesApply(id, left = [], checks = {}) {
      if (!Array.isArray(left)) throw Error('This preview is out of date. Start Rename again.');
      const { request, plan } = found(id);
      pending.delete(id);
      return apply(request, plan, left, { run: !request.engine.script || checks.run !== false });
    },
    /** The statement of the rename alone, in a new console of its data source. */
    async renameUsagesConsole(id) { const { request } = found(id); assertCurrent(request.source); return request.toConsole(); }
  };
}

module.exports = { createRenamePreview, renameScopes, scheme, MAX_FILES, MAX_BYTES };
