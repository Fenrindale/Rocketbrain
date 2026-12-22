'use strict';

// The table of the Create and Modify window for SQLite. SQLite can add and rename a column and little else, so most changes make the
// table again beside the old one, move the rows and take its place, as DataGrip 2026.3 does (_local/qa-0314/observed.md).
// The parts and their ids are those of mysql-table-model.js.

const { pieces, parts, plain } = require('./live/sqlite-outline');
const { sqliteName: quoted, spaced, tableParts, tableText } = require('./live/sqlite-definition');
const { createIndex, brackets } = require('./table-ddl');

const same = (one, other) => JSON.stringify(one) === JSON.stringify(other);
const text = value => String(value ?? '').trim(), fold = name => String(name).toLowerCase();

/** The columns, the condition and the kind of an index from the statement that made it. */
function indexParts(sql, columnOf) {
  const list = pieces(sql), on = list.findIndex((item, at) => at > 1 && item.word === 'ON'), open = list.findIndex((item, at) => at > on && item.text === '(');
  const { items, end } = parts(list, open), where = list.findIndex((item, at) => at > end && item.word === 'WHERE');
  const columns = items.map(item => {
    let to = item.length, order = '', collate = '';
    if (to > 1 && ['ASC', 'DESC'].includes(item[to - 1].word)) order = item[--to].word.toLowerCase();
    if (to > 2 && item[to - 2].word === 'COLLATE') { collate = plain(item[to - 1].text); to -= 2; }
    const column = to === 1 ? columnOf(plain(item[0].text)) : undefined;
    return { ...(column ? { column } : { text: spaced(sql, item.slice(0, to)) }), order: order === 'asc' ? '' : order, ...(collate && { collate }) };
  });
  return { unique: list[1].word === 'UNIQUE', columns, where: where < 0 ? '' : spaced(sql, list.slice(where + 1).filter(item => item.text !== ';')) };
}

/** `found` is what the worker reads of a table: { name, sql, info, indexes, triggers } with the statements of the file. `keysOf(name)` gives the primary key of a table. */
function sqliteModel({ name, sql, info, indexes = [], triggers = [], automatic = [], temporary = false }, keysOf = () => []) {
  const made = tableParts(sql), shown = info.filter(column => column.hidden !== 1), ids = new Map(shown.map((column, at) => [fold(column.name), `c${at}`]));
  const columnOf = column => ids.get(fold(column)), counted = made.primary?.columns.some(column => /\bautoincrement\b/u.test(column.more));
  const inKey = columns => columns.map(column => ({ column: columnOf(column.name), order: /\bdesc\b/u.test(column.more) ? 'desc' : '' }));
  const key = (found, at, primary) => ({ id: `k${at}`, name: found.name ?? '', primary, columns: inKey(found.columns), conflict: conflictOf(found.conflict), ...indexOfKey(found.columns) });
  // The index SQLite made for the key, which only the window shows.
  const indexOfKey = columns => { const found = automatic.find(index => fold(index.columns.join('\0')) === fold(columns.map(column => column.name).join('\0'))); return found && { index: found.name }; };
  const action = (link, when) => link.actions.find(words => words.startsWith(`on ${when} `))?.slice(when.length + 4) ?? 'no action';
  const model = {
    family: 'sqlite', dialect: 'sqlite',
    table: { name, temporary, strict: made.options.includes('strict'), withoutRowId: made.options.includes('without rowid') },
    columns: shown.map((column, at) => {
      const own = made.columns.get(fold(column.name)) ?? { type: column.type ?? '', initial: column.dflt_value ?? undefined };
      const generated = /^generated always as \((.*)\) (stored|virtual)$/su.exec(own.generated ?? '');
      return { id: `c${at}`, name: column.name, type: own.type, notNull: column.notnull === 1, counted: Boolean(counted) && made.primary.columns.some(item => fold(item.name) === fold(column.name)),
        kind: generated ? generated[2].toUpperCase() : 'NORMAL', expression: generated ? generated[1] : own.initial ?? '', conflict: conflictOf(own.nullConflict), collation: own.collate ?? '' };
    }),
    keys: [...(made.primary ? [key(made.primary, 0, true)] : []), ...made.unique.map((found, at) => key(found, at + 1, false))],
    foreignKeys: made.foreign.map((link, at) => {
      const targets = link.referenced ?? keysOf(link.table);
      return { id: `f${at}`, name: link.name ?? '', table: link.table, columns: link.columns.map((column, place) => ({ column: columnOf(column), target: targets[place] ?? '' })),
        onDelete: action(link, 'delete'), onUpdate: action(link, 'update'), deferrable: link.defer.startsWith('deferrable'), deferred: link.defer.endsWith('initially deferred') };
    }),
    indexes: indexes.filter(index => index.sql).map((index, at) => ({ id: `i${at}`, name: index.name, ...indexParts(index.sql, columnOf) })),
    checks: made.checks.map((check, at) => ({ id: `h${at}`, name: check.name ?? '', predicate: check.text.slice(1, -1) })),
    triggers: triggers.map((trigger, at) => ({ id: `t${at}`, name: trigger.name, sql: trigger.sql }))
  };
  // A key of one column is written beside its column, which then does not name it again (nor says "foreign key").
  const beside = [...made.unique, ...(made.primary ? [made.primary] : [])].flatMap(key => key.columns.map(column => column.name)).concat(made.foreign.flatMap(link => ['foreign', 'key', ...link.columns]));
  const lost = lostWords(sql, writeTable(model, name, { prefix: '' }, () => []), beside);
  return { ...model, ...(lost.length && { lost }) };
}
const conflictOf = words => words?.replace(/^on conflict /u, '') ?? '';

/** Words of a statement that its table does not have when it is written again. What says nothing new is left out first. */
function lostWords(sql, written, beside) {
  const words = source => {
    const list = pieces(source), open = list.findIndex(item => item.text === '(');
    return list.slice(open).filter(item => /^["'`[\p{L}\p{N}_$]/u.test(item.text)).map(item => fold(plain(item.text))).join('\n')
      .replace(/^on\n(?:delete|update)\nno\naction$/gmu, '').replace(/^not\ndeferrable(?:\ninitially\nimmediate)?$|^initially\nimmediate$|^(?:asc|always|generated|virtual|match\nsimple)$/gmu, '')
      .replace(/(^|\n)(?!not\n|default\n|set\n|is\n)([^\n]+)\nnull(?=\n|$)/gu, '$1$2').split('\n').filter(Boolean);
  };
  const there = new Map();
  for (const word of [...words(written), ...beside.map(fold)]) there.set(word, (there.get(word) ?? 0) + 1);
  return words(sql).filter(word => { const count = there.get(word) ?? 0; there.set(word, count - 1); return count <= 0; });
}

function writeTable(model, name, { prefix = '' }, keysOf) {
  const named = new Map(model.columns.map(column => [column.id, column.name])), nameOf = id => named.get(id) ?? '', primary = model.keys.find(key => key.primary);
  const sole = primary?.columns.length === 1 && model.columns.find(column => column.id === primary.columns[0].column && column.counted);
  const key = ({ name: own, columns, conflict }) => ({ name: text(own) || undefined, columns: columns.map(({ column, order }) => ({ name: nameOf(column), more: order === 'desc' ? 'desc' : '' })), conflict: conflict ? `on conflict ${conflict}` : undefined });
  const rows = model.columns.map(column => {
    const value = text(column.expression), normal = column.kind === 'NORMAL';
    return { name: column.name, label: quoted(column.name), type: text(column.type), initial: normal && value ? value : undefined,
      more: [text(column.collation) && `collate ${text(column.collation)}`, !normal && `generated always as ${brackets(value)} ${column.kind.toLowerCase()}`].filter(Boolean).join(' '),
      mark: column.notNull ? ['not null', column.conflict && `on conflict ${column.conflict}`].filter(Boolean).join(' ') : undefined,
      tail: column.counted && column !== sole ? '/* autoincrement belongs to a primary key of one column */' : undefined, below: [] };
  });
  const made = {
    primary: primary && { ...key(primary), columns: key(primary).columns.map(item => ({ ...item, more: [item.more, sole && 'autoincrement'].filter(Boolean).join(' ') })) },
    unique: model.keys.filter(item => !item.primary).map(key),
    foreign: model.foreignKeys.map(link => ({ name: text(link.name) || undefined, columns: link.columns.map(({ column }) => nameOf(column)), table: link.table, referenced: link.columns.map(({ target }) => target),
      actions: [['update', link.onUpdate], ['delete', link.onDelete]].filter(([, action]) => action && action !== 'no action').map(([when, action]) => `on ${when} ${action}`), defer: link.deferrable ? `deferrable${link.deferred ? ' initially deferred' : ''}` : '' })),
    checks: model.checks.map(check => ({ name: text(check.name) || undefined, text: `(${check.predicate})` })),
    options: [model.table.withoutRowId && 'without rowid', model.table.strict && 'strict'].filter(Boolean)
  };
  // A new table without columns is written as DataGrip 2026.3 writes it in its Create window: one line that SQLite refuses.
  const bare = !rows.length && !made.primary && !made.unique.length && !made.foreign.length && !made.checks.length;
  const sql = bare ? `create table ${prefix}${quoted(name)}${made.options.length ? ` ${made.options.join(', ')}` : ''};` : tableText({ name, rows, made, keysOf, prefix }).trim();
  return model.table.temporary ? sql.replace(/^create table/u, 'create temporary table') : sql;
}

/**
 * The statements that make `after` out of `before`, or the whole table when there is no `before`. `keysOf` gives the primary keys of other tables
 * and `taken(name)` says whether the file has an object of this name. With `run` they come as SQLite can run them: all of them or none, and the
 * table takes the place of the old one without SQLite looking for views that miss it meanwhile.
 */
function sqliteChanges(before, after, { run = false, recreate = true, ...options } = {}) {
  const list = changes(before, after, options);
  if (!recreate && list.some(({ inPlace }) => inPlace)) throw Error('This change makes the table again, which Allow object recreation does not let it.');
  if (!run || !list.length) return list.map(({ sql }) => sql);
  return ['begin immediate;', ...list.flatMap(({ sql, inPlace }) => inPlace ? ['pragma legacy_alter_table = on;', sql, 'pragma legacy_alter_table = off;'] : [sql]), 'commit;'];
}
function changes(before, after, { prefix = '', keysOf = () => [], taken = () => false }) {
  const list = [], title = name => prefix + quoted(name), add = (sql, inPlace = false) => { list.push({ sql: sql.trim(), inPlace }); };
  // A key to the table itself is compared with the key it has now.
  const keys = name => fold(name) === fold(after.table.name) || before && fold(name) === fold(before.table.name) ? (after.keys.find(key => key.primary)?.columns ?? []).map(({ column }) => after.columns.find(item => item.id === column)?.name ?? '') : keysOf(name);
  const names = new Map(after.columns.map(column => [column.id, column.name]));
  const addIndex = (index, table) => add(createIndex(title(index.name), quoted(table), { kind: index.unique ? 'unique' : '',
    columns: index.columns.map(({ column, text: word, order, collate }) => ({ text: (column === undefined ? word : quoted(names.get(column) ?? '')) + (collate ? ` collate ${collate}` : ''), order })), more: index.where ? [`where ${index.where}`] : [] }));
  if (!before) {
    add(writeTable(after, after.table.name, { prefix }, keys));
    for (const index of after.indexes) addIndex(index, after.table.name);
    return list;
  }

  const own = before.table.name, was = new Map([...before.columns, ...before.indexes, ...before.triggers].map(part => [part.id, part])), is = new Map([...after.columns, ...after.indexes, ...after.triggers].map(part => [part.id, part]));
  // SQLite changes the name of a column in every view, trigger and index by itself, unless another column still has the new one.
  const current = new Map(before.columns.map(column => [column.id, column.name])), renames = [];
  for (let waiting = after.columns.filter(column => was.has(column.id) && was.get(column.id).name !== column.name), moved = true; waiting.length && moved;) {
    moved = false;
    for (const column of waiting) {
      if ([...current].some(([id, name]) => id !== column.id && fold(name) === fold(column.name))) continue;
      renames.push([current.get(column.id), column.name]); current.set(column.id, column.name); waiting = waiting.filter(item => item !== column); moved = true;
    }
  }
  const fresh = after.columns.filter(column => !was.has(column.id));
  const nameless = column => ({ ...column, name: undefined });
  const simple = column => column.kind === 'VIRTUAL' || column.kind === 'NORMAL' && !column.counted && !/^(?:\(|current_)/iu.test(text(column.expression)) && (!column.notNull || text(column.expression) && !/^null$/iu.test(text(column.expression)));
  const again = before.columns.some(column => !is.has(column.id) || !same(nameless(is.get(column.id)), nameless(column))) || ['keys', 'foreignKeys', 'checks'].some(kind => !same(before[kind], after[kind])) || ['temporary', 'strict', 'withoutRowId'].some(name => before.table[name] !== after.table[name]) ||
    !fresh.every(simple) || after.columns.some(column => was.has(column.id) && current.get(column.id) !== column.name);
  const table = title(own);
  for (const [from, to] of renames) add(`alter table ${table}\n    rename column ${quoted(from)} to ${quoted(to)};`);
  if (again) {
    if (before.lost?.length) throw Error(`This change makes the table again, and its definition has a part this window does not know: ${before.lost.join(' ')}`);
    let beside = `${own}_tmp`;
    for (let number = 2; taken(beside); number++) beside = `${own}_tmp${number}`;
    const moved = after.columns.filter(column => was.has(column.id) && column.kind === 'NORMAL'), columns = of => moved.map(column => quoted(of(column))).join(', ');
    add(writeTable(after, beside, { prefix }, keys));
    if (moved.length) add(`insert into ${title(beside)}(${columns(column => column.name)})\nselect ${columns(column => current.get(column.id))}\nfrom ${table};`);
    add(`drop table ${table};`);
    add(`alter table ${title(beside)}\n    rename to ${quoted(own)};`, true);
    for (const index of after.indexes) addIndex(index, own);
    for (const trigger of after.triggers) add(`${text(trigger.sql).replace(/;$/u, '')};`);
  } else {
    for (const index of before.indexes) if (!same(is.get(index.id), index)) add(`drop index ${title(index.name)};`);
    for (const trigger of before.triggers) if (!is.has(trigger.id)) add(`drop trigger ${title(trigger.name)};`);
    for (const column of fresh) {
      const alone = { ...after, columns: [column], keys: [], foreignKeys: [], checks: [], table: { name: own } }, line = writeTable(alone, own, {}, keys).split('\n').slice(2, -1).join('\n').trim();
      add(`alter table ${table}\n    add ${line};`);
    }
    for (const index of after.indexes) if (!same(was.get(index.id), index)) addIndex(index, own);
  }
  if (after.table.name !== own) add(`alter table ${table}\n    rename to ${quoted(after.table.name)};`);
  return list;
}

module.exports = { sqliteModel, sqliteChanges };
