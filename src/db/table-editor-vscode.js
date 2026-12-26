'use strict';

const { mysqlChanges } = require('./mysql-table-model');
const { sqliteModel, sqliteChanges } = require('./sqlite-table-model');
const { viewChanges } = require('./view-model');

const KINDS = { column: 'columns', key: 'keys', foreignKey: 'foreignKeys', index: 'indexes', check: 'checks', trigger: 'triggers' };
const fold = name => String(name).toLowerCase();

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

  function changes({ source, schema, facts, before, tables = [], names = [], dialect, view }, model, { qualify = 'auto', recreate = true } = {}, run = false) {
    const prefix = source.names.prefix({ schema }, qualify);
    if (view) return viewChanges(before, model, { family: source.family, label: source.names.label, prefix, run });
    if (source.family === 'mysql') return mysqlChanges(before, { ...model, dialect }, { label: source.names.label, prefix, facts });
    const keys = new Map(tables.map(table => [fold(table.name), table.key])), taken = new Set(names.map(fold));
    return sqliteChanges(before, model, { run, recreate, prefix, keysOf: name => keys.get(fold(name)) ?? [], taken: name => taken.has(fold(name)) });
  }

  /** `add` is the kind of a part to begin with, `target` the part of the table that is chosen first. */
  async function open(source, { schema, name, target, add }) {
    const read = await once(source, ['table', schema, name, add, target?.kind, target?.name], () => source.tableModel({ schema, name }));
    if (!read) return { state: 'opening' };
    const id = String(++count), before = read.model;
    const entry = { source, schema, before, facts: read.facts, tables: read.tables, names: read.names, dialect: read.dialect };
    return show(entry, id, 'rocketbrain.desktop.tableEditor', { family: source.family, dialect: read.dialect, place: `${schema} [${source.name}]`,
      model: before, chosen: before && partOf(before, target), add: add && KINDS[add], tables: read.tables, collations: read.collations, templates: templates() });
  }
  async function openView(source, { schema, name }) {
    const before = name === undefined ? undefined : await once(source, ['view', schema, name], () => source.viewModel({ schema, name }));
    if (name !== undefined && !before) return { state: 'opening' };
    return show({ source, schema, before, view: true }, String(++count), 'rocketbrain.desktop.viewEditor', { family: source.family, place: `${schema} [${source.name}]`, name: before?.name ?? 'view_name', definer: before?.definer ?? '', source: before?.source ?? 'select * from my_table' });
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
    open, openView,
    preview: answer(({ id, model, settings }) => ({ text: changes(found(id), model, settings).join('\n\n') })),
    /** Runs the statements. The window stays open with the message when nothing was changed. */
    apply: answer(async ({ id, model, settings }) => {
      const entry = found(id), { source } = entry, list = changes(entry, model, settings, true);
      if (!list.length) return { state: 'unchanged' };
      source.assertCurrent();
      const outcome = await withProgress(entry.before ? `Modify ${(entry.before.table ?? entry.before).name}` : `Create ${(model.table ?? model).name}`, signal => unannounced(source.id, () => source.run(list, { signal })));
      if (!outcome.failure) return { state: 'applied' };
      // SQLite takes all statements back when one fails.
      if (!outcome.completed || source.family === 'sqlite') return { error: outcome.failure.message };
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
