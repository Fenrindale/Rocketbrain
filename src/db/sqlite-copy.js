'use strict';

const { pieces } = require('./live/sqlite-outline');
const { sqliteName, tableParts, tableText, indexDefinition } = require('./live/sqlite-definition');

const fold = name => name.replace(/[A-Z]/gu, letter => letter.toLowerCase());
const quote = name => `"${name.replaceAll('"', '""')}"`;
const unsupported = () => Error('Map the columns needed by this SQLite definition, or use Data Only.');

/** Let SQLite resolve names inside generated expressions, checks, self references and partial indexes.
 * The scratch database has only an empty ordinary table and its explicit indexes. Never install triggers. */
function remap(table, to, mapping) {
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(':memory:', { allowExtension: false, enableForeignKeyConstraints: false, enableDoubleQuotedStringLiterals: false });
  try {
    const run = sql => {
      const statement = db.prepare(sql);
      if (statement.sourceSQL !== sql) throw unsupported();
      statement.run();
    };
    // Build the heads ourselves: in particular, never run a CREATE AS SELECT or a virtual table's module.
    const body = (sql, kind) => {
      const words = pieces(sql);
      const head = kind === 'table' ? ['CREATE', 'TABLE', null, '(']
        : ['CREATE', ...(words[1]?.word === 'UNIQUE' ? ['UNIQUE'] : []), 'INDEX', null, 'ON', null, '('];
      if (head.some((word, at) => word && words[at]?.word !== word) || words.some(word => word.text === ';')) throw unsupported();
      return sql.slice(words[head.length - 1].start);
    };
    const name = quote(table.name), occupied = new Set([table.name, to.table].map(fold));
    // The temporary names share a namespace with the table. Avoid external references too:
    // ALTER TABLE would turn a reference to an unrelated table into a self reference.
    for (const link of tableParts(table.sql).foreign) {
      if (fold(link.table) === fold(to.table) && fold(link.table) !== fold(table.name)) throw unsupported();
      occupied.add(fold(link.table));
    }
    let serial = 0;
    const temporaryName = () => {
      let next;
      do next = `rb_copy_object_${++serial}`; while (occupied.has(next));
      occupied.add(next);
      return next;
    };
    run(`create table ${name} ${body(table.sql, 'table')}`);
    const order = table.indexes.map(index => {
      const unique = pieces(index.sql)[1]?.word === 'UNIQUE';
      const scratch = temporaryName();
      run(`create ${unique ? 'unique ' : ''}index ${quote(scratch)} on ${name} ${body(index.sql, 'index')}`);
      return { name: index.name, scratch };
    });
    // Temporary names also handle swaps and changes of case. DROP COLUMN refuses dependencies.
    const pending = [], reserved = new Set([...table.info.map(c => c.name), ...mapping.values()].map(fold));
    let number = 0;
    const rename = (from, next) => run(`alter table ${name} rename column ${quote(from)} to ${quote(next)}`);
    for (const column of table.info) {
      const next = mapping.get(column.name);
      if (next === undefined) run(`alter table ${name} drop column ${quote(column.name)}`);
      else if (next !== column.name) {
        let temporary;
        do temporary = `rb_copy_${++number}`; while (reserved.has(temporary));
        rename(column.name, temporary);
        pending.push([temporary, next]);
      }
    }
    for (const pair of pending) rename(...pair);
    if (table.name !== to.table) {
      let before = name;
      if (fold(table.name) === fold(to.table)) {
        before = quote(temporaryName());
        run(`alter table ${name} rename to ${before}`);
      }
      run(`alter table ${before} rename to ${quote(to.table)}`);
    }
    const rows = db.prepare('select name, sql from sqlite_schema where tbl_name = ? and sql is not null').all(to.table);
    const definitions = new Map(rows.map(row => [row.name, row.sql]));
    const indexedPrimary = db.prepare("select 1 from pragma_index_list(?) where origin='pk'").get(to.table);
    return { sql: definitions.get(to.table), indexedPrimary, indexes: order.map(({ name, scratch }) => ({ name, sql: definitions.get(scratch) })) };
  } finally { db.close(); }
}

/** The DDL preview and the ordered statements to execute in one destination transaction. */
function sqliteCopy(table, names, to) {
  const mapping = new Map(), columns = new Map(table.info.map(column => [column.name, column]));
  const taken = new Set(names.map(fold)), target = fold(to.table);
  if (!to.table || taken.has(target) || /^sqlite_/u.test(target) || to.table.includes('\0')) throw Error('Choose an unused SQLite table name.');
  taken.add(target);
  if (new Set(to.columns.map(column => column.name.toLowerCase())).size !== to.columns.length) throw Error('Choose distinct column names.');
  for (const { name, type, from } of to.columns) {
    // The editable type field cannot supply additional constraints or another column.
    if (!name || name.includes('\0') || !/^(?:[\p{L}_][\p{L}\p{N}_ ]*(?:\(\s*\d+(?:\s*,\s*\d+)?\s*\))?)?$/u.test(type.trim()) ||
        /\b(?:constraint|primary|not|null|unique|check|default|collate|references|generated|as)\b/iu.test(type)) throw unsupported();
    if (from == null) continue;
    if (!columns.has(from) || mapping.has(from)) throw unsupported();
    mapping.set(from, name);
  }
  if (!mapping.size || table.info.length > 2000 || table.indexes.length > 512 ||
      table.indexes.reduce((size, index) => size + index.sql.length, table.sql.length) > 1024 * 1024) throw unsupported();
  const { sql, indexes, indexedPrimary } = remap(table, to, mapping), made = tableParts(sql);
  // The shared definition formatter uses Unicode lowercase keys. Refuse a collision rather than bind two distinct SQLite names.
  if (made.columns.size !== mapping.size) throw unsupported();
  if (made.primary) made.primary.name ??= `${to.table}_pk`;
  const generated = new Set();
  const rows = to.columns.map(({ name, type, from }) => {
    const column = columns.get(from), part = column && made.columns.get(name.toLowerCase());
    if (column && (!part || !!part.generated !== (column.hidden > 1))) throw unsupported();
    if (part?.generated) generated.add(name);
    return { name, label: sqliteName(name), type: type.trim(), initial: part?.initial, below: [],
      more: [part?.collate && `collate ${part.collate}`, part?.generated].filter(Boolean).join(' '),
      mark: column?.notnull ? ['not null', part.nullConflict].filter(Boolean).join(' ') : '' };
  });
  // IGNORE, FAIL, ROLLBACK and REPLACE can silently skip rows, keep half a batch or end the transaction.
  if ([made.primary, ...made.unique].some(key => key?.conflict && key.conflict !== 'on conflict abort') ||
      [...made.columns.values()].some(column => column.nullConflict && column.nullConflict !== 'on conflict abort')) throw unsupported();
  // In SQLite `id INTEGER PRIMARY KEY DESC` has its own index, whereas
  // `id INTEGER, PRIMARY KEY(id DESC)` aliases rowid. Never convert one into the other.
  const desc = made.primary?.columns.length === 1 && made.primary.columns[0].more === 'desc';
  const collated = [made.primary, ...made.unique].some(key => key?.columns.length === 1 && /\bcollate\b/u.test(key.columns[0].more));
  if (desc && indexedPrimary && collated) throw unsupported();
  const place = collated || desc && !indexedPrimary ? 'table' : 'column';
  const statements = [tableText({ name: to.table, rows, made, place }).trimEnd()];
  for (const index of indexes) {
    let name = index.name;
    if (taken.has(fold(name))) {
      const stem = `${to.table}_${name}`;
      name = stem;
      for (let n = 2; taken.has(fold(name)); n++) name = `${stem}_${n}`;
    }
    taken.add(fold(name));
    statements.push(indexDefinition(index.sql, '', name).trimEnd());
  }
  return { statements, generated, text: statements.join('\n\n') };
}

module.exports = { sqliteCopy };
