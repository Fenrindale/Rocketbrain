'use strict';

// Rename of an object of a real server with what names it, for the integration tests (docs/desktop-05800-rename-usages.md): the search, the preview and the drafts are those of the application, and the tabs of the
// definitions are a Map here.
const assert = require('node:assert/strict');
const { createRenamePreview } = require('../../src/db/rename-preview-vscode');
const { serverRename } = require('../../src/db/server-rename-vscode');
const { catalogLookup } = require('../../src/db/sql-usages');
const { objectLookup } = require('../../src/db/sql-object-usages');
const { namesOf, renamer } = require('../../src/db/tree-objects');

const keyOf = ({ kind, schema, table, name }) => (kind === 'column' ? `column:${schema}\0${table}\0${name}` : ['procedure', 'function'].includes(kind) ? `${kind}:${schema}\0${name}` : `table:${schema}\0${name}`).toLowerCase();

/**
 * `catalog()` is what is known of the tables now, `storedOf(target)` what the server keeps, `tabOf(item)` gives { read(), migration } of a definition, `run(sql)` sends a statement and `script` writes a definition
 * under another name where the engine has no rename for it. refactor(target, name) renames, and submit(name) sends the draft of a definition.
 */
function renameLive({ dialect, schema, catalog, storedOf, tabOf, run, script }) {
  const drafts = new Map(), previews = [], warnings = [], names = namesOf({ family: dialect === 'postgresql' ? 'jdbc' : 'mysql', dialect, current: schema });
  const vscode = { Uri: { from: ({ scheme, path, query }) => ({ scheme, path, query, toString: () => `${scheme}:${path}?${query}` }), parse: text => ({ toString: () => text }) },
    workspace: { isTrusted: true, textDocuments: [], findFiles: async () => [], openTextDocument: async () => ({}) }, window: { showWarningMessage: text => { warnings.push(text); }, showInformationMessage() {} } };
  const execute = async (id, request) => { assert.equal(id, 'rocketbrain.desktop.findUsagesWindow'); previews.push(request); };
  const preview = createRenamePreview(vscode, {}, { execute, withProgress: (_title, work) => work(new AbortController().signal) });
  const source = { id: 'live', name: 'live', assertCurrent() {} }, definitions = {
    of: item => ({ item, ...tabOf(item) }), isChanged: ({ item }) => drafts.has(item.name), keep: (given, now) => { drafts.set(given.item.name, { given, ...now }); } };
  return { drafts, warnings,
    async refactor(what, name) {
      const target = { schema, ...what }, own = await catalog(), whole = { ...target, key: keyOf(target) }, calls = [];
      const options = { dialect, lookup: catalogLookup(own), objects: objectLookup([own, ...['procedure', 'function'].includes(target.kind) ? [{ dialect, database: schema, routines: [{ name: target.name, type: target.kind }] }] : []], schema) };
      const engine = serverRename({}, { source, subject: { source: { id: 'live', dialect, catalog: own }, target: whole }, usages: { optionsOf: () => options, storedOf: () => storedOf(whole) }, definitions, speaks: () => false });
      const write = await renamer({ ...target, family: names.family, tableKind: 'table' }, names, script);
      const rename = async () => { for (const sql of write(name)) { calls.push(sql); await run(sql); } return { state: 'applied' }; };
      const started = await preview.start({ engine, source, target: whole, scope: { id: 'project', label: 'Project Files' }, answer: { name, loaded: true, comments: true, preview: true }, rename, toConsole() {} }); assert.equal(started.state, 'preview');
      const shown = previews.at(-1), result = await preview.renameUsagesApply(shown.id, [], { run: true }); assert.equal(result.state, 'applied');
      return { calls, kept: result.definitions ?? [], places: shown.places.map(({ type, unit, note }) => `${type}: ${unit.title}${note ? ` (${note.split(' ').slice(0, 2).join(' ')})` : ''}`), notes: shown.notes };
    },
    async submit(name) {
      const { given: { migration }, base, draft } = drafts.get(name), { preview: statements } = migration.plan(base, draft); drafts.delete(name);
      return migration.submit(base, draft, statements, () => {}, new AbortController().signal);
    } };
}

module.exports = { renameLive };
