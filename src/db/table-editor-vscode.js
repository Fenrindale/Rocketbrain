'use strict';

const { mysqlChanges } = require('./mysql-table-model');
const { sqliteModel, sqliteChanges } = require('./sqlite-table-model');
const { viewChanges } = require('./view-model');
const { postgresqlChanges, postgresqlViewChanges } = require('./postgresql-table-model');
const { problemOf } = require('./virtual-objects');
const { changesOf, renamesOf, windowParts } = require('./virtual-table-parts');

const KINDS = { column: 'columns', key: 'keys', foreignKey: 'foreignKeys', index: 'indexes', check: 'checks', trigger: 'triggers' };
const fold = name => String(name).toLowerCase();
/** What the windows call the engine of a source. */
const familyOf = source => source.family === 'jdbc' ? source.names.dialect : source.family;
// These take all statements back when one of them fails.
const WHOLE = new Set(['sqlite', 'postgresql']);

/** The part of a table a row of Database Explorer stands for: { kind, id }. The index of a key is the key itself here. */
function partOf(model, target) {
  const kind = KINDS[target?.kind], named = (list, name) => model[list].find(part => fold(part.name) === fold(name ?? ''));
  if (!kind) return undefined;
  const columns = part => part.columns?.map(({ column }) => fold(model.columns.find(item => item.id === column)?.name ?? '')).join();
  const same = (list, meant) => target.columns && model[list].find(part => meant(part) && columns(part) === target.columns.map(fold).join());
  const found = named(kind, target.name) ?? (kind === 'indexes' ? named('keys', target.name) ?? same('keys', () => true) : undefined) ??
    (kind === 'keys' ? same('keys', key => key.primary === Boolean(target.primary)) : kind === 'foreignKeys' ? same('foreignKeys', () => true) : undefined) ?? model[kind][(target.number ?? 0) - 1];
  return found && { kind: kind === 'indexes' && model.keys.includes(found) ? 'keys' : kind, id: found.id };
}

/**
 * The Create and Modify window of tables and views. The window holds the changed object; the statements for it are written here.
 * templates: the names of Editor > Code Style > SQL > Code Generation.
 * `unannounced(id, work)` keeps the balloon of a failure away that the window shows itself (source-states.js).
 */
function createTableEditor({ execute, newConsole, withProgress, say, templates = () => ({}), unannounced = (_id, work) => work() }) {
  const windows = new Map(), loading = new Set();
  // A key that is pressed again while the structure is being read does not open a second window.
  async function once(source, what, work) {
    const key = JSON.stringify([source.id, what]);
    if (loading.has(key)) return undefined;
    loading.add(key);
    try { return await work(); } finally { loading.delete(key); }
  }
  let count = 0;

  function changes({ source, schema, facts, before, tables = [], names = [], dialect, view, materialized }, model, { qualify = 'auto', recreate = true } = {}, run = false) {
    const prefix = source.names.prefix({ schema }, qualify);
    if (familyOf(source) === 'postgresql') return view ? postgresqlViewChanges(before, { ...before, ...model, materialized }, { label: source.names.label, prefix, run }) : postgresqlChanges(before, model, { label: source.names.label, prefix, schema, run });
    if (view) return viewChanges(before, model, { family: source.family, label: source.names.label, prefix, run });
    if (source.family === 'mysql') return mysqlChanges(before, { ...model, dialect }, { label: source.names.label, prefix, facts });
    const keys = new Map(tables.map(table => [fold(table.name), table.key])), taken = new Set(names.map(fold));
    return sqliteChanges(before, model, { run, recreate, prefix, keysOf: name => keys.get(fold(name)) ?? [], taken: name => taken.has(fold(name)) });
  }

  /**
   * `add` is the kind of a part to begin with, `newName` the name of that part or of a new table, `target` the part of the table that is chosen first. `virtual`: the virtual parts of the table, which no statement is written
   * for (db/virtual-table-parts.js): { address, columns, keys, tables, add, chosen, place(), store(changes) }. With `virtual.model` the table itself can only be looked at.
   */
  async function open(source, { schema, name, target, add, newName, virtual }) {
    const read = virtual?.model ? { model: virtual.model, tables: [], dialect: virtual.model.dialect } : await once(source, ['table', schema, name, add ?? virtual?.add?.kind, target?.kind, target?.name], () => source.tableModel({ schema, name }));
    if (!read) return { state: 'opening' };
    const id = String(++count), before = read.model;
    const entry = { source, schema, before, facts: read.facts, tables: read.tables, names: read.names, dialect: read.dialect, ...(virtual && before && { virtual: { ...virtual, parts: windowParts(virtual, before) } }) };
    return show(entry, id, 'rocketbrain.desktop.tableEditor', { family: familyOf(source), dialect: read.dialect, place: `${schema} [${source.name}]`,
      model: before, chosen: before && partOf(before, target), add: add && KINDS[add], ...(newName && { newName }), ...(entry.virtual && { virtual: { ...entry.virtual.parts, isOnly: Boolean(virtual.model), ...(virtual.add && { add: virtual.add }), ...(virtual.chosen && { chosen: virtual.chosen }) } }), tables: read.tables, collations: read.collations, ...(read.lists && { lists: read.lists }), templates: templates() });
  }
  async function openView(source, { schema, name, materialized = false }) {
    if (familyOf(source) === 'postgresql') {
      const read = await once(source, ['view', schema, name, materialized], () => source.viewModel({ schema, name }));
      if (!read) return { state: 'opening' };
      const { model: before, lists } = read, isMaterialized = before?.materialized ?? materialized, { comment = '', owner = '', checkOption = '', options = '', tablespace = '' } = before ?? {};
      return show({ source, schema, before, view: true, materialized: isMaterialized }, String(++count), 'rocketbrain.desktop.viewEditor', { family: 'postgresql', place: `${schema} [${source.name}]`, materialized: isMaterialized, lists,
        name: before?.name ?? (isMaterialized ? 'materialized_view_name' : 'view_name'), definer: '', source: before?.source ?? 'select * from my_table', comment, owner, checkOption, options, tablespace });
    }
    const before = name === undefined ? undefined : await once(source, ['view', schema, name], () => source.viewModel({ schema, name }));
    if (name !== undefined && !before) return { state: 'opening' };
    return show({ source, schema, before, view: true }, String(++count), 'rocketbrain.desktop.viewEditor', { family: source.family, place: `${schema} [${source.name}]`, name: before?.name ?? 'view_name', definer: before?.definer ?? '', source: before?.source ?? 'select * from my_table' });
  }
  /** The window of a virtual view: a name and a query that are kept in the file of the source. `owner`: { schema, address, view, taken, place(), store(changes) }, without `view` for a new one. */
  const openVirtualView = (source, { schema, view, ...owner }) => show({ source, schema, before: view, virtualView: owner }, String(++count), 'rocketbrain.desktop.viewEditor',
    { family: 'virtual', place: `${schema} [${source.name}]`, name: view?.name ?? 'virtual_view_name', definer: '', source: view?.query ?? '' });
  async function storeView({ before, virtualView: { address, taken, place, store } }, model) {
    const after = { name: String(model.name ?? '').trim(), query: String(model.source ?? '') }; if (before && JSON.stringify(after) === JSON.stringify(before)) return { state: 'unchanged' };
    const problem = problemOf('view', after, taken); if (problem) throw Error(problem);
    if (!await place()) return { stays: true };
    await store([{ kind: 'view', address, ...(before && { before }), after }]); return { state: 'applied' };
  }
  async function show(entry, id, command, request) {
    const { source } = entry;
    windows.set(id, entry);
    try {
      const answer = await execute(command, { id, title: entry.before ? 'Modify' : 'Create', ...request });
      if (answer?.console) { await newConsole(source, `${answer.text}\n`); return { state: 'opened-in-console' }; }
      return { state: answer?.state ?? 'cancelled' };
    } finally { windows.delete(id); }
  }
  const found = id => windows.get(String(id)) ?? (() => { throw Error('The window was closed.'); })();
  const answer = run => async request => { try { return await run(request ?? {}); } catch (error) { return { error: error.message }; } };

  return {
    open, openView, openVirtualView,
    preview: answer(({ id, model, settings }) => { const entry = found(id); return { text: entry.virtual?.model || entry.virtualView ? '' : changes(entry, model, settings).join('\n\n') }; }),
    /** Runs the statements. The window stays open with the message when nothing was changed. */
    apply: answer(async ({ id, model, settings, virtual }) => {
      if (found(id).virtualView) return storeView(found(id), model);
      const entry = found(id), { source } = entry, list = entry.virtual?.model ? [] : changes(entry, model, settings, true);
      const renames = entry.virtual && list.length ? renamesOf(entry.virtual, entry.before, model) : [], own = entry.virtual && virtual ? changesOf(entry.virtual, entry.before, model, virtual) : [];
      const store = () => own.length || renames.length ? entry.virtual.store([...renames, ...own]) : undefined;
      if (!list.length && !own.length) return { state: 'unchanged' };
      // Where the file goes is asked before a statement runs. Without an answer the window stays as it was, as in the original.
      if (own.length && !await entry.virtual.place()) return { stays: true };
      if (!list.length) { await store(); return { state: 'applied' }; }
      source.assertCurrent();
      const outcome = await withProgress(entry.before ? `Modify ${(entry.before.table ?? entry.before).name}` : `Create ${(model.table ?? model).name}`, signal => unannounced(source.id, () => source.run(list, { signal })));
      if (!outcome.failure) {
        // The table is changed by now, so what goes wrong with the file is told beside the window.
        try { await store(); } catch (error) { say(`The table was changed, but its virtual objects were not saved: ${error.message}`); }
        return { state: 'applied' };
      }
      if (!outcome.completed || WHOLE.has(familyOf(source))) return { error: outcome.failure.message };
      await newConsole(source, `${list.slice(outcome.completed).join('\n\n')}\n`);
      say(`${outcome.failure.message} ${outcome.completed} of ${list.length} statements ran. The others are in a new query console.`);
      return { state: 'partial' };
    })
  };
}

/** The table of a SQLite file for this window. */
function sqliteTableModel({ table, tables, names }) {
  const keys = new Map(tables.map(item => [fold(item.name), item.key]));
  return { tables, names, dialect: 'sqlite', model: table && sqliteModel(table, name => keys.get(fold(name)) ?? []) };
}

module.exports = { createTableEditor, sqliteTableModel, partOf };
