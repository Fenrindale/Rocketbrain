'use strict';

// What Database Explorer shows of a SQLite file: its tables and views with their columns, keys, indexes, checks and triggers.
// SQLite keeps the names of constraints, the checks and the expressions only in the text of the statement that made the object.

const PIECES = /\s+|--[^\n]*(?:\n|$)|\/\*[\s\S]*?(?:\*\/|$)|'(?:[^']|'')*'|"(?:[^"]|"")*"|`(?:[^`]|``)*`|\[[^\]]*\]|[\p{L}\p{N}_$]+|[^]/gu;
const AFTER_TYPE = new Set(['CONSTRAINT', 'PRIMARY', 'NOT', 'NULL', 'UNIQUE', 'CHECK', 'DEFAULT', 'COLLATE', 'REFERENCES', 'GENERATED', 'AS']);
const BLANK = /^(?:\s|--|\/\*)/u;

/** The words, names and signs of a statement with their places. */
function pieces(sql) {
  const found = [];
  for (const { 0: text, index } of String(sql ?? '').matchAll(PIECES)) if (!BLANK.test(text)) found.push({ text, word: text.toUpperCase(), start: index, end: index + text.length });
  return found;
}
const plain = text => /^["`]/u.test(text) ? text.slice(1, -1).replaceAll(text[0] + text[0], text[0]) : /^\[/u.test(text) ? text.slice(1, -1) : text;
/** The place after the bracket that closes the one at `from`. */
function closing(list, from) {
  for (let at = from, depth = 0; at < list.length; at++) {
    if (list[at].text === '(') depth++;
    else if (list[at].text === ')' && --depth === 0) return at;
  }
  return list.length - 1;
}
/** The parts between the brackets at `from`, split at the commas of their own level. */
function parts(list, from) {
  const end = closing(list, from), found = [[]];
  for (let at = from + 1, depth = 0; at < end; at++) {
    if (list[at].text === '(') depth++;
    else if (list[at].text === ')') depth--;
    if (list[at].text === ',' && !depth) found.push([]); else found.at(-1).push(list[at]);
  }
  return { items: found.filter(item => item.length), end };
}
const textOf = (sql, list) => list.length ? sql.slice(list[0].start, list.at(-1).end).replace(/\s+/gu, ' ') : '';
const names = (list, from) => parts(list, from).items.map(item => plain(item[0].text));

/** The constraints of a CREATE TABLE statement in the order they are written, and what its columns add to the pragmas. */
function tableText(sql) {
  const list = pieces(sql), constraints = [], columns = new Map();
  const open = list.findIndex(item => item.text === '('), as = list.findIndex(item => item.word === 'AS');
  if (open < 0 || as >= 0 && as < open) return { constraints, columns };
  const brackets = (item, at) => item[at]?.text === '(' ? closing(item, at) : at;
  for (const item of parts(list, open).items) {
    const table = ['CONSTRAINT', 'PRIMARY', 'UNIQUE', 'CHECK', 'FOREIGN'].includes(item[0].word) && !/^["`[]/u.test(item[0].text);
    const column = table ? undefined : plain(item[0].text), more = {};
    if (column !== undefined) {
      const end = item.findIndex((next, at) => at > 0 && AFTER_TYPE.has(next.word));
      more.type = textOf(sql, item.slice(1, end < 0 ? undefined : end));
      columns.set(column.toLowerCase(), more);
    }
    let name;
    for (let at = table ? 0 : 1; at < item.length; at++) {
      const { word } = item[at], next = item[at + 1]?.word;
      if (word === 'CONSTRAINT') { name = plain(item[++at]?.text ?? ''); continue; }
      if (word === 'PRIMARY' && next === 'KEY') {
        constraints.push({ kind: 'primary', name, columns: table ? names(item, at + 2) : [column] });
        at = table ? brackets(item, at + 2) : at + 1; name = undefined;
      } else if (word === 'UNIQUE') {
        constraints.push({ kind: 'unique', name, columns: table ? names(item, at + 1) : [column] });
        at = table ? brackets(item, at + 1) : at; name = undefined;
      } else if (word === 'CHECK' && next === '(') {
        const end = closing(item, at + 1);
        constraints.push({ kind: 'check', name, text: textOf(sql, item.slice(at + 1, end + 1)) });
        at = end; name = undefined;
      } else if (word === 'FOREIGN' && next === 'KEY') {
        constraints.push({ kind: 'foreign', name, columns: names(item, at + 2) });
        at = closing(item, at + 2); name = undefined;
        while (at + 1 < item.length && item[at + 1].word !== 'CONSTRAINT') at++;
      } else if (word === 'REFERENCES' && !table) { constraints.push({ kind: 'foreign', name, columns: [column] }); name = undefined; }
      else if (word === 'AUTOINCREMENT') more.autoIncrement = true;
      else if (word === 'AS' && next === '(') { const end = closing(item, at + 1); more.generated = textOf(sql, item.slice(at + 2, end)); at = end; }
      else if (word === 'DEFAULT') { at = next === '(' ? closing(item, at + 1) : at + 1; name = undefined; }
      else if (word === '(') at = closing(item, at);
    }
  }
  return { constraints, columns };
}

/** The columns and the condition of a CREATE INDEX statement as they are written. */
function indexText(sql) {
  const list = pieces(sql), on = list.findIndex(item => item.word === 'ON');
  const open = list.findIndex((item, at) => at > on && item.text === '(');
  if (on < 0 || open < 0) return undefined;
  const { items, end } = parts(list, open), where = list[end + 1]?.word === 'WHERE' ? textOf(sql, list.slice(end + 2).filter(item => item.text !== ';')) : '';
  return { columns: items.map(item => item.length === 1 ? plain(item[0].text) : textOf(sql, item)), where };
}

/** When a trigger runs: "after insert", "before update of size" and its condition. */
function triggerText(sql) {
  const list = pieces(sql), from = list.findIndex((item, at) => at > 1 && ['BEFORE', 'AFTER', 'INSTEAD', 'DELETE', 'INSERT', 'UPDATE'].includes(item.word) && list[at - 1].word !== 'TRIGGER');
  const on = list.findIndex((item, at) => at > from && item.word === 'ON');
  if (from < 0 || on < 0) return { event: '', when: '' };
  const begin = list.findIndex((item, at) => at > on && item.word === 'BEGIN'), when = list.findIndex((item, at) => at > on && at < begin && item.word === 'WHEN');
  const timed = ['BEFORE', 'AFTER', 'INSTEAD'].includes(list[from].word), event = textOf(sql, list.slice(from, on));
  const condition = when < 0 ? '' : textOf(sql, list.slice(when + 1, begin));
  return { event: (timed ? '' : 'before ') + event.replace(/\b(?:before|after|instead|of|insert|update|delete)\b/giu, word => word.toLowerCase()),
    when: condition && !/^\(.*\)$/u.test(condition) ? `(${condition})` : condition };
}

const same = (one, other) => one.length === other.length && one.every((name, at) => String(name).toLowerCase() === String(other[at]).toLowerCase());
const quote = name => '"' + String(name).replaceAll('"', '""') + '"';
/** A missing virtual-table module or an invalid view can fail this one lookup.
 * Keep file, locking and I/O failures visible. A direct request for a table still uses table_xinfo itself. */
function listedColumns(all, schema, name) {
  try { return all(`PRAGMA ${quote(schema)}.table_xinfo(${quote(name)})`); }
  catch (error) {
    if ((error.errcode & 255) !== 1) throw error; // SQLITE_ERROR
    return undefined;
  }
}
/** Automatic names first, then the others, each as SQLite's own order of text. */
const byName = (one, other) => Number(other.automatic ?? false) - Number(one.automatic ?? false) || (one.name < other.name ? -1 : one.name > other.name ? 1 : 0);

/**
 * `all` runs a statement and gives its rows as objects.
 * The numbers of constraints without a name count every one of their kind, as they are written.
 */
function sqliteOutline(all, schema = 'main') {
  const where = quote(schema), statements = all(`SELECT type, name, tbl_name AS owner, sql FROM ${where}.sqlite_schema`);
  const sqlOf = (type, name) => statements.find(item => item.type === type && item.name === name)?.sql ?? '';
  const primary = new Map(), objects = [];
  for (const item of all(`PRAGMA ${where}.table_list`).filter(item => item.schema === schema)) {
    const system = item.name === 'sqlite_schema', name = system ? 'sqlite_master' : item.name, kind = item.type === 'view' ? 'view' : item.type === 'virtual' ? 'virtual table' : 'table';
    const text = kind === 'table' && !system ? tableText(sqlOf('table', item.name)) : { constraints: [], columns: new Map() };
    // A view that names a column its tables lack cannot tell its columns; DataGrip 2026.3 listed such a view with nothing
    // below it and the rest of the file as usual (docs/desktop-04440-broken-view.md).
    const listed = listedColumns(all, schema, item.name), info = listed ?? [];
    const columns = info.filter(column => column.hidden !== 1).map(column => {
      const more = text.columns.get(column.name.toLowerCase()) ?? {};
      return { name: column.name, type: more.type ?? column.type ?? '', nullable: !column.notnull && !column.pk, primaryKey: column.pk > 0, defaultValue: more.generated ?? column.dflt_value ?? null, autoIncrement: more.autoIncrement === true };
    });
    const numbered = kinds => text.constraints.filter(found => kinds.includes(found.kind)).map((found, at) => ({ ...found, name: found.name ?? null, number: at + 1 }));
    const keyColumns = info.filter(column => column.pk > 0).sort((one, other) => one.pk - other.pk).map(column => column.name);
    primary.set(name.toLowerCase(), keyColumns);
    const keys = numbered(['primary', 'unique']).map(found => ({ name: found.name, number: found.number, primary: found.kind === 'primary', columns: found.columns }));
    if (keyColumns.length && !keys.some(key => key.primary)) keys.unshift({ name: null, number: 1, primary: true, columns: keyColumns });
    keys.sort((one, other) => Number(other.primary) - Number(one.primary));
    const links = new Map();
    for (const link of kind === 'table' ? all(`PRAGMA ${where}.foreign_key_list(${quote(item.name)})`) : []) {
      if (!links.has(link.id)) links.set(link.id, { table: link.table, columns: [], referenced: [], onUpdate: link.on_update, onDelete: link.on_delete });
      links.get(link.id).columns.push(link.from); links.get(link.id).referenced.push(link.to);
    }
    // SQLite counts them from the last one written.
    const written = numbered(['foreign']), foreignKeys = [...links].sort(([one], [other]) => other - one).map(([, link], at) => {
      const found = written[at] && same(written[at].columns, link.columns) ? written[at] : written.find(next => same(next.columns, link.columns));
      return { name: found?.name ?? null, number: found?.number ?? at + 1, ...link };
    });
    const indexes = (kind === 'table' ? all(`PRAGMA ${where}.index_list(${quote(item.name)})`) : []).map(index => {
      const made = indexText(sqlOf('index', index.name));
      return { name: index.name, unique: index.unique === 1, automatic: index.origin !== 'c', where: made?.where ?? '',
        columns: made?.columns ?? all(`PRAGMA ${where}.index_info(${quote(index.name)})`).map(column => column.name ?? '') };
    }).sort(byName);
    const checks = numbered(['check']).map(found => ({ name: found.name, number: found.number, text: found.text })).sort((one, other) => Number(one.name !== null) - Number(other.name !== null) || (one.name ?? '').localeCompare(other.name ?? ''));
    const triggers = statements.filter(found => found.type === 'trigger' && found.owner === item.name).map(found => ({ name: found.name, ...triggerText(found.sql) })).sort(byName);
    const indexed = new Set([...indexes.flatMap(index => index.columns), ...keyColumns].map(column => column.toLowerCase())), linked = new Set(foreignKeys.flatMap(link => link.columns).map(column => column.toLowerCase()));
    for (const column of columns) { column.indexed = indexed.has(column.name.toLowerCase()); column.foreignKey = linked.has(column.name.toLowerCase()); }
    objects.push({ name, kind, system: /^sqlite_/iu.test(name), columns, keys, foreignKeys, indexes, checks, triggers,
      ...(!listed && kind !== 'view' && { columnsTruncated: true }) });
  }
  // A foreign key without columns points at the primary key.
  for (const object of objects) for (const link of object.foreignKeys) if (link.referenced.some(name => name == null)) link.referenced = [...primary.get(link.table.toLowerCase()) ?? []];
  objects.sort(byName);
  const list = name => { try { return all(`PRAGMA ${name}`); } catch { return []; } };
  const sorted = items => [...new Map(items.map(item => [JSON.stringify(item), item])).values()].sort((one, other) => one.name < other.name ? -1 : one.name > other.name ? 1 : one.arguments - other.arguments);
  return { schemas: [{ name: schema, objects }], server: {
    collations: sorted(list('collation_list').map(item => ({ name: item.name }))),
    modules: sorted(list('module_list').map(item => ({ name: item.name }))),
    routines: sorted(list('function_list').map(item => ({ name: item.name, arguments: item.narg }))) } };
}

module.exports = { sqliteOutline, listedColumns, tableText, indexText, triggerText, pieces, parts, closing, plain };
