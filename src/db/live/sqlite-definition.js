'use strict';

// The definition of a SQLite object as the DDL editor shows it: a table is written anew in one layout from what SQLite says of it
// and from the text that made it; a view keeps its own text. The layout is the one recorded in _local/qa-0312/observed.md.

const { pieces, parts, closing, plain, listedColumns } = require('./sqlite-outline');
const { HEADER, constraint, addColumn, addConstraint, createTable, createIndex, inOrder, placeOf } = require('../table-ddl');

// Names SQLite does not take without quotes.
const RESERVED = new Set(('ADD ALL ALTER AND AS AUTOINCREMENT BETWEEN CASE CHECK COLLATE COMMIT CONSTRAINT CREATE DEFAULT DEFERRABLE DELETE DISTINCT DROP ELSE ESCAPE EXCEPT EXISTS ' +
  'FOREIGN FROM GROUP HAVING IN INDEX INSERT INTERSECT INTO IS ISNULL JOIN LIMIT NOT NOTHING NOTNULL NULL ON OR ORDER PRIMARY REFERENCES RETURNING SELECT SET TABLE THEN TO TRANSACTION ' +
  'UNION UNIQUE UPDATE USING VALUES WHEN WHERE').split(' '));
const WORDS = /[xX]'[^']*'|'(?:[^']|'')*'|"(?:[^"]|"")*"|`(?:[^`]|``)*`|\[[^\]]*\]|0[xX][0-9a-fA-F]+|(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|[\p{L}_$][\p{L}\p{N}_$]*|->>|->|<=|>=|<>|!=|==|\|\||<<|>>|[^\s]/gu;
const NAME = /^[\p{L}_$][\p{L}\p{N}_$]*$/u;
// After these words a bracket opens an expression, after any other word the arguments of a function or a type.
const OPENS = new Set('AND OR NOT IN LIKE GLOB REGEXP MATCH IS BETWEEN ESCAPE CASE WHEN THEN ELSE AS SELECT DISTINCT FROM WHERE BY EXISTS OVER FILTER VALUES COLLATE'.split(' '));

const quoted = name => NAME.test(name) && !RESERVED.has(name.toUpperCase()) ? name : `"${name.replaceAll('"', '""')}"`;
const same = (one, other) => one.length === other.length && one.every((name, at) => name.toLowerCase() === String(other[at]).toLowerCase());
const collation = name => /^(?:binary|nocase|rtrim)$/iu.test(name) ? name.toUpperCase() : quoted(name);

/** An expression without its comments, with one space between its words and around its signs. */
function spaced(sql, list) {
  const words = list.flatMap((item, at) => {
    // A number is several pieces that stand together.
    const before = list[at - 1];
    return [{ text: item.text, joined: before && before.end === item.start }];
  });
  const text = words.reduce((all, { text: next, joined }) => all + (joined ? '' : ' ') + next, '').trim();
  let out = '', last;
  for (const [word] of text.matchAll(WORDS)) {
    const operator = last !== undefined && !/^[\p{L}\p{N}_$'"`[).]/u.test(last), keyword = last !== undefined && OPENS.has(last.toUpperCase());
    const tight = last === undefined || last === '(' || last === '.' || [',', ')', '.', ';'].includes(word) || word === '(' && !operator && !keyword || out.endsWith('\u0001');
    out = out.replace(/\u0001$/u, '') + (tight ? '' : ' ') + word;
    // A sign that follows nothing it could join belongs to its number.
    if (['+', '-', '~'].includes(word) && (last === undefined || last === '(' || last === ',' || operator || keyword)) out += '\u0001';
    last = word;
  }
  return out.replace(/\u0001$/u, '');
}

/** The columns and constraints of a CREATE TABLE statement. */
function tableParts(sql) {
  const list = pieces(sql), open = list.findIndex(item => item.text === '(');
  const found = { columns: new Map(), primary: undefined, unique: [], foreign: [], checks: [], options: [] };
  if (open < 0) return found;
  const { items, end } = parts(list, open);
  let names = [[]];
  for (const item of list.slice(end + 1)) if (item.text === ',') names.push([]); else if (item.text !== ';') names.at(-1).push(item.word.toLowerCase());
  found.options = names.map(words => words.join(' ')).filter(Boolean);
  for (const item of items) {
    const table = ['CONSTRAINT', 'PRIMARY', 'UNIQUE', 'CHECK', 'FOREIGN'].includes(item[0].word) && !/^["`[]/u.test(item[0].text);
    const column = table ? undefined : { type: '' };
    let at = 0, name;
    if (column) {
      found.columns.set(plain(item[0].text).toLowerCase(), column);
      at = 1;
      const typed = [];
      const ends = ['CONSTRAINT', 'PRIMARY', 'NOT', 'NULL', 'UNIQUE', 'CHECK', 'DEFAULT', 'COLLATE', 'REFERENCES', 'GENERATED', 'AS'];
      while (at < item.length && !ends.includes(item[at].word)) {
        const to = item[at].text === '(' ? closing(item, at) : at;
        typed.push(...item.slice(at, to + 1)); at = to + 1;
      }
      column.type = spaced(sql, typed);
    }
    const own = column ? [plain(item[0].text)] : undefined;
    /** "on conflict …" after a constraint. */
    const conflict = () => item[at]?.word === 'ON' && item[at + 1]?.word === 'CONFLICT' ? (at += 3, `on conflict ${item[at - 1].word.toLowerCase()}`) : undefined;
    /** The names between brackets; a key also says which of them go down. */
    const listed = () => {
      const inside = parts(item, at); at = inside.end + 1;
      return inside.items.map(one => ({ name: plain(one[0].text), more: one.slice(1).map(word => word.word.toLowerCase()).filter(word => word !== 'asc').join(' ') }));
    };
    const references = columns => {
      const link = { name, columns, table: plain(item[at + 1]?.text ?? ''), referenced: undefined, actions: [], defer: '' };
      at += 2;
      if (item[at]?.text === '(') link.referenced = listed().map(one => one.name);
      for (;;) {
        const word = item[at]?.word;
        if (word === 'ON' && ['DELETE', 'UPDATE'].includes(item[at + 1]?.word)) {
          const two = ['SET', 'NO'].includes(item[at + 2]?.word), words = item.slice(at, at + (two ? 4 : 3)).map(one => one.word.toLowerCase());
          if (words.slice(2).join(' ') !== 'no action') link.actions.push(words.join(' '));
          at += words.length;
        } else if (word === 'MATCH') at += 2;
        else if (word === 'NOT' && item[at + 1]?.word === 'DEFERRABLE' || word === 'DEFERRABLE') {
          const from = at;
          at += word === 'NOT' ? 2 : 1;
          if (item[at]?.word === 'INITIALLY') at += 2;
          link.defer = item.slice(from, at).map(one => one.word.toLowerCase()).join(' ');
        } else break;
      }
      link.actions.sort().reverse();
      found.foreign.push(link); name = undefined;
    };
    while (at < item.length) {
      const { word } = item[at], next = item[at + 1]?.word;
      if (word === 'CONSTRAINT') { name = plain(item[at + 1]?.text ?? ''); at += 2; }
      else if (word === 'PRIMARY' && next === 'KEY') {
        at += 2;
        const columns = own ? [{ name: own[0], more: '' }] : listed();
        if (own && ['ASC', 'DESC'].includes(item[at]?.word)) { if (item[at].word === 'DESC') columns[0].more = 'desc'; at++; }
        const clash = conflict();
        if (item[at]?.word === 'AUTOINCREMENT') { at++; columns[0].more = [columns[0].more, 'autoincrement'].filter(Boolean).join(' '); }
        found.primary = { name, columns, conflict: clash }; name = undefined;
      } else if (word === 'UNIQUE') {
        at++;
        const columns = own ? [{ name: own[0], more: '' }] : listed();
        found.unique.push({ name, columns, conflict: conflict() }); name = undefined;
      } else if (word === 'CHECK' && next === '(') {
        const to = closing(item, at + 1);
        found.checks.push({ name, text: spaced(sql, item.slice(at + 1, to + 1)) });
        at = to + 1; name = undefined;
      } else if (word === 'FOREIGN' && next === 'KEY') {
        at += 2;
        references(listed().map(one => one.name));
      } else if (word === 'REFERENCES' && own) references(own);
      else if (word === 'NOT' && next === 'NULL') { at += 2; const clash = conflict(); if (column && clash) column.nullConflict = clash; name = undefined; }
      else if (word === 'COLLATE' && column) { column.collate = collation(plain(item[at + 1]?.text ?? '')); at += 2; name = undefined; }
      else if (word === 'DEFAULT' && column) {
        const from = ++at;
        if (item[at]?.text === '(') at = closing(item, at) + 1;
        else {
          if (['+', '-'].includes(item[at]?.text)) at++;
          do at++; while (at < item.length && item[at].start === item[at - 1].end && item[at].text !== '(');
        }
        column.initial = spaced(sql, item.slice(from, at)); name = undefined;
      } else if (word === 'AS' && next === '(' && column) {
        const to = closing(item, at + 1);
        column.generated = `generated always as ${spaced(sql, item.slice(at + 1, to + 1))} ${item[to + 1]?.word === 'STORED' ? 'stored' : 'virtual'}`;
        at = to + 1; name = undefined;
      } else at++;
    }
  }
  return found;
}

const constraintOf = (name, lines, indent) => constraint(name === undefined ? undefined : quoted(name), lines, indent);
const keyLines = (word, key, inline) => [word + (inline ? key.columns[0].more && ` ${key.columns[0].more}` : ` (${key.columns.map(one => quoted(one.name) + (one.more && ` ${one.more}`)).join(', ')})`),
  ...(key.conflict ? [`    ${key.conflict}`] : [])];
const missing = part => Error(`${part.name ?? 'This part'} is no longer in the table. Refresh Database Explorer.`);

/**
 * `info` are the rows of table_xinfo and `keysOf` gives the primary key of a table. `prefix` is the schema in front of its own name, with its dot;
 * SQLite takes none in front of the table another one refers to or an index is on.
 * `only`: { kind: 'key' | 'foreignKey' | 'check', name, columns, primary, text } asks for the statement that adds this part.
 */
function tableDefinition({ name, sql, info, keysOf = () => [], prefix = '', only, refer, place, later }) {
  return tableText({ name, rows: columnRows(sql, info), made: tableParts(sql), keysOf, prefix, only, refer, place, later });
}
/** The columns of a table as `createTable` takes them, from the text that made it and the rows of table_xinfo. */
function columnRows(sql, info) {
  const made = tableParts(sql), shown = info.filter(column => column.hidden !== 1);
  return shown.map(column => {
    const own = made.columns.get(column.name.toLowerCase()) ?? { type: column.type ?? '', initial: column.dflt_value ?? undefined };
    return { name: column.name, label: quoted(column.name), type: own.type, initial: own.initial, more: [own.collate && `collate ${own.collate}`, own.generated].filter(Boolean).join(' '),
      mark: column.notnull === 1 ? ['not null', own.nullConflict].filter(Boolean).join(' ') : undefined, below: [] };
  });
}
/**
 * The same for a table that only stands in a window: its `rows` as `createTable` takes them, with their names, and the other parts as `tableParts` gives them.
 * SQL Generator asks for more: `refer` stands in front of the table a foreign key refers to, `place` "table" writes every key in the list
 * below the columns, and `later` takes the keys out of the table for statements after it (place "after").
 */
function tableText({ name, rows, made, keysOf = () => [], prefix = '', only, refer = '', place = 'column', later }) {
  const parts = [];
  const rowOf = key => place === 'column' && key.columns.length === 1 ? rows.find(row => row.name.toLowerCase() === (key.columns[0].name ?? key.columns[0]).toLowerCase()) : undefined;
  const list = [];
  const keep = (kind, item, lines) => { parts.push({ kind, name: item.name, columns: item.columns?.map(one => one.name ?? one), primary: item.primary, text: item.text, lines: constraintOf(item.name, lines, 4) }); return lines; };
  for (const [key, word] of [...(made.primary ? [[{ ...made.primary, primary: true }, 'primary key']] : []), ...made.unique.map(key => [key, 'unique'])]) {
    const row = rowOf(key), whole = keep('key', key, keyLines(word, key));
    if (row) row.below.push(...constraintOf(key.name, keyLines(word, key, true), 8)); else list.push(constraintOf(key.name, whole, 4));
  }
  const links = made.foreign.map(link => {
    const referenced = link.referenced && !same(link.referenced, keysOf(link.table)) ? ` (${link.referenced.map(quoted).join(', ')})` : '';
    const actions = link.actions.join(' '), plainAction = link.actions.length === 1 && !link.defer ? '    ' : '', row = rowOf(link);
    const target = `references ${refer}${quoted(link.table)}${referenced}`, more = [actions, link.defer].filter(Boolean).map(line => plainAction + line);
    const whole = keep('foreignKey', link, [`foreign key (${link.columns.map(quoted).join(', ')}) ${target}`, ...more]);
    return { row, lines: constraintOf(link.name, row ? [target, ...more] : whole, row ? 8 : 4) };
  }).reverse();
  for (const { row, lines } of links) if (row) row.below.push(...lines); else list.push(lines);
  for (const check of [...made.checks.filter(check => check.name === undefined), ...made.checks.filter(check => check.name !== undefined).sort((one, other) => one.name < other.name ? -1 : 1)]) {
    list.push(constraintOf(check.name, keep('check', check, [`check ${check.text}`]), 4));
  }
  const title = prefix + quoted(name);
  if (only) {
    const ofKind = parts.filter(part => part.kind === only.kind), found = only.name !== undefined && ofKind.find(part => part.name !== undefined && part.name.toLowerCase() === only.name.toLowerCase()) ||
      only.columns && ofKind.find(part => part.columns && same(part.columns, only.columns) && (only.kind !== 'key' || Boolean(part.primary) === Boolean(only.primary))) || only.text && ofKind.find(part => part.text === only.text);
    if (!found) throw missing(only);
    return addConstraint(title, found.lines);
  }
  later?.push(...parts);
  return createTable(title, { rows, list: later ? [] : list, options: made.options.length ? [made.options.join(', ')] : [] });
}

function indexDefinition(sql, prefix = '', renamed, refer = '') {
  const list = pieces(sql), on = list.findIndex((item, at) => at > 1 && item.word === 'ON'), open = list.findIndex((item, at) => at > on && item.text === '(');
  if (on < 0 || open < 0) return `${sql};\n\n`;
  const { items, end } = parts(list, open), where = list.findIndex((item, at) => at > end && item.word === 'WHERE');
  const columns = items.map(item => {
    let to = item.length, order = '', collate = '';
    if (['ASC', 'DESC'].includes(item[to - 1].word) && to > 1) order = item[--to].word.toLowerCase();
    if (to > 2 && item[to - 2].word === 'COLLATE') { collate = ` collate ${collation(plain(item[to - 1].text))}`; to -= 2; }
    return { text: (to === 1 ? quoted(plain(item[0].text)) : spaced(sql, item.slice(0, to))) + collate, order };
  });
  return createIndex(prefix + quoted(renamed ?? plain(list[on - 1].text)), refer + quoted(plain(list[on + 1].text)), { kind: list[1].word === 'UNIQUE' ? 'unique' : '', columns,
    more: where < 0 ? [] : [`where ${spaced(sql, list.slice(where + 1).filter(item => item.text !== ';'))}`] });
}

function virtualDefinition(name, sql, prefix = '') {
  const list = pieces(sql), using = list.findIndex(item => item.word === 'USING'), open = list.findIndex((item, at) => at > using && item.text === '(');
  const head = `create virtual table ${prefix}${quoted(name)} using ${list[using + 1]?.text ?? ''}`;
  if (open < 0) return `${head};\n\n`;
  const { items } = parts(list, open);
  return `${head}\n(\n${items.map(item => `    ${sql.slice(item[0].start, item.at(-1).end)}`).join(',\n')}\n);\n\n`;
}

const own = sql => `${sql.trimEnd()};\n\n`, virtual = object => /^\s*CREATE\s+VIRTUAL\b/iu.test(object.sql ?? '');
/** What the definitions of one schema need of SQLite. `all` runs a statement and gives its rows as objects. */
function schemaReader(all, schema) {
  const where = `"${String(schema).replaceAll('"', '""')}"`, xinfo = of => all(`PRAGMA ${where}.table_xinfo("${String(of).replaceAll('"', '""')}")`);
  const keysOf = of => xinfo(of).filter(column => column.pk > 0).sort((one, other) => one.pk - other.pk).map(column => column.name);
  return {
    find: (name, types) => all(`SELECT type, name, tbl_name, sql FROM ${where}.sqlite_schema WHERE type IN (${types.map(type => `'${type}'`).join(', ')}) AND name = ? COLLATE NOCASE`, name)[0],
    objects: () => all(`SELECT type, name, sql FROM ${where}.sqlite_schema WHERE type IN ('table', 'view')`),
    columns: object => columnRows(object.sql ?? '', xinfo(object.name)),
    /** A table with its indexes, or a part of it. `refer` and `place` are those of tableText; the keys of place "after" follow the indexes. */
    table(object, { prefix = '', only, refer = '', place } = {}) {
      if (virtual(object)) return virtualDefinition(object.name, object.sql, prefix);
      const later = place === 'after' && !only ? [] : undefined, system = object.name === 'sqlite_master';
      const text = tableDefinition({ name: object.name, sql: object.sql ?? '', info: xinfo(system ? 'sqlite_schema' : object.name), keysOf, prefix, only, refer, place, later });
      const indexes = only || system ? [] : all(`SELECT name, sql FROM ${where}.sqlite_schema WHERE type = 'index' AND tbl_name = ? AND sql IS NOT NULL ORDER BY name`, object.name);
      return text + indexes.map(index => indexDefinition(index.sql, prefix, undefined, refer)).join('') + (later ?? []).map(part => afterTable(prefix + quoted(object.name), part)).join('');
    }
  };
}

// SQLite adds no key to a table that exists. A foreign key still gets the statement that would add it, as DataGrip 2026.3 writes one.
const afterTable = (title, part) => part.kind === 'foreignKey' ? addConstraint(title, part.lines) : `-- SQLite cannot add ${part.lines.map(line => line.trim()).join(' ')} after the table\n\n`;

/**
 * The text SQL Generator shows for a schema, a folder of its objects, a table or a view (docs/desktop-04640-sql-generator.md). `mode`:
 * create (the objects and their triggers), asIs (without the triggers), truncate or drop. `qualify` "always" puts the schema in front of
 * every name the statements make or use; otherwise none stands there. `place` is that of tableText. `ifExists` is for drop.
 */
function generated(all, what, schema, { mode = 'create', qualify = 'auto', place = 'column', ifExists = false } = {}) {
  const read = schemaReader(all, schema), where = `"${String(schema).replaceAll('"', '""')}"`, prefix = qualify === 'always' ? `${quoted(schema)}.` : '', { kind } = what;
  let objects;
  if (kind === 'table' || kind === 'view') {
    const found = /^sqlite_(?:master|schema)$/iu.test(what.name) ? { type: 'table', name: 'sqlite_master' } : read.find(what.name, [kind]);
    if (!found) throw Error(`${what.name} is no longer in the file. Refresh Database Explorer.`);
    objects = [found];
  } else {
    // Virtual tables have a folder of their own, which names them.
    const wanted = object => what.names === undefined ? kind === 'schema' || !virtual(object) : what.names.includes(object.name);
    objects = read.objects().filter(object => !/^sqlite_/iu.test(object.name) && (kind === 'schema' || (kind === 'views') === (object.type === 'view')) && wanted(object));
  }
  const tables = inOrder(objects.filter(object => object.type === 'table' && !virtual(object)), object => tableParts(object.sql ?? '').foreign.map(link => link.table));
  const views = objects.filter(object => object.type === 'view').sort((one, other) => one.name < other.name ? -1 : 1), others = objects.filter(virtual);
  const name = object => prefix + quoted(object.name);
  if (mode === 'truncate') return [...tables, ...others].map(object => `delete\nfrom ${name(object)};\n\n`).join('');
  // A view goes before the tables it reads, and a table before those it refers to.
  if (mode === 'drop') return [...views, ...[...tables].reverse(), ...others].map(object => `drop ${object.type} ${ifExists ? 'if exists ' : ''}${name(object)};\n\n`).join('');
  const made = [...tables, ...views, ...others], text = [...tables.map(object => read.table(object, { prefix, refer: prefix, place })), ...views.map(object => own(object.sql)),
    ...others.map(object => read.table(object, { prefix }))].join('');
  if (mode !== 'create') return text;
  // The triggers come last: they may use any of the objects before them.
  const at = trigger => made.findIndex(object => object.name.toLowerCase() === trigger.tbl_name.toLowerCase());
  const triggers = all(`SELECT name, tbl_name, sql FROM ${where}.sqlite_schema WHERE type = 'trigger' AND sql IS NOT NULL ORDER BY name`).filter(trigger => at(trigger) >= 0);
  return text + triggers.sort((one, other) => at(one) - at(other)).map(trigger => own(trigger.sql)).join('');
}

/** The text of a table, view or trigger for the DDL editor. The name of the object, or of the part `place` names, stands at `at` in it. */
function sqliteDefinition(all, name, { schema = 'main', kind, place } = {}) {
  const read = schemaReader(all, schema), master = /^sqlite_(?:master|schema)$/iu.test(name), found = master ? { type: 'table', name: 'sqlite_master' } : read.find(name, kind === 'trigger' ? ['trigger'] : ['table', 'view']);
  if (!found) throw Error(`There is no ${kind ?? 'table or view'} ${name}.`);
  const text = found.type === 'table' ? HEADER + read.table(found) : own(found.sql), at = place && place.name !== undefined && found.type !== 'trigger' ? placeOf(text, place.kind, quoted(place.name)) : placeOf(text, found.type, quoted(found.name));
  return { name: found.name, kind: found.type, text, at: place && place.name === undefined ? 0 : at };
}

/**
 * Statements that make what a row of Database Explorer stands for. `what`: { kind, name, table, columns, primary, text } with the kinds schema,
 * tables, views, table, view, column, index, trigger, key, foreignKey and check. `original` gives the text the file holds instead, `renamed` the
 * statement that makes a view, index or trigger under another name.
 */
function sqliteScript(all, what, { schema = 'main', original = false, renamed, bare = false, generator } = {}) {
  if (generator) return generated(all, what, schema, generator);
  const read = schemaReader(all, schema), { kind } = what, wanted = name => what.names === undefined || what.names.includes(name);
  if (['schema', 'tables', 'views'].includes(kind)) {
    // Virtual tables have a folder of their own, which names them.
    const inside = object => kind === 'schema' ? !/^sqlite_/iu.test(object.name) && wanted(object.name) : wanted(object.name) && (kind === 'views') === (object.type === 'view') && (what.names !== undefined || !virtual(object));
    const objects = read.objects().filter(inside);
    if (kind === 'tables' && wanted('sqlite_master')) objects.push({ type: 'table', name: 'sqlite_master' });
    const prefix = kind === 'schema' ? '' : `${quoted(schema)}.`, tables = inOrder(objects.filter(object => object.type === 'table' && !virtual(object)), object => tableParts(object.sql ?? '').foreign.map(link => link.table));
    const views = objects.filter(object => object.type === 'view').sort((one, other) => one.name < other.name ? -1 : 1), others = objects.filter(virtual);
    if (original) return [...tables, ...views, ...others].filter(object => object.sql).map(object => own(object.sql)).join('');
    return [...tables.map(object => read.table(object, { prefix })), ...views.map(object => own(object.sql)), ...others.map(object => read.table(object, { prefix }))].join('');
  }
  if (kind === 'column') return `${sqliteColumn(all, what.table, what.name, { schema }).text}\n\n`;
  // `bare` leaves the schema out of the name, as the Preview of Search Everywhere shows an index.
  const prefix = bare ? '' : `${quoted(schema)}.`, master = what.name === 'sqlite_master' || what.table === 'sqlite_master';
  const found = master ? { type: 'table', name: 'sqlite_master' } : ['key', 'foreignKey', 'check'].includes(kind) ? read.find(what.table, ['table']) : read.find(what.name, [kind]);
  if (!found) {
    // SQLite makes the indexes of keys itself.
    if (kind === 'index' && what.columns && !original) return createIndex(prefix + quoted(what.name), prefix + quoted(what.table), { kind: what.unique ? 'unique' : '', columns: what.columns.map(name => ({ text: quoted(name), order: '' })) });
    throw Error(`${what.name ?? what.table} is no longer in the file. Refresh Database Explorer.`);
  }
  if (renamed !== undefined) return renamedText(found, renamed);
  if (['key', 'foreignKey', 'check'].includes(kind)) return read.table(found, { prefix, only: what });
  if (original) { if (!found.sql) throw Error(`SQLite keeps no text for ${found.name}.`); return own(found.sql); }
  return kind === 'table' ? read.table(found, { prefix }) : kind === 'index' && found.sql ? indexDefinition(found.sql, prefix) : kind === 'index' ? sqliteScriptOfKey(found, what, prefix) : own(found.sql);
}
/** What the Create and Modify window needs: the tables with their primary keys, the names that are taken, and all the file says of the table or view `name`. */
function sqliteTable(all, name, { schema = 'main' } = {}) {
  const where = quoted(schema), xinfo = of => all(`PRAGMA ${where}.table_xinfo("${String(of).replaceAll('"', '""')}")`), objects = all(`SELECT type, name, tbl_name, sql FROM ${where}.sqlite_schema ORDER BY name`);
  // Reserve every name, but offer only readable tables as foreign key targets.
  const tables = [];
  for (const object of objects) {
    if (object.type !== 'table' || /^sqlite_/iu.test(object.name)) continue;
    const columns = listedColumns(all, schema, object.name);
    if (columns) tables.push({ name: object.name, columns: columns.map(column => column.name),
      key: columns.filter(column => column.pk > 0).sort((one, other) => one.pk - other.pk).map(column => column.name) });
  }
  const found = { tables, names: objects.map(object => object.name) };
  if (name === undefined) return found;
  const inside = type => objects.filter(object => object.type === type && object.tbl_name === name && object.sql).map(object => ({ name: object.name, sql: object.sql }));
  const view = objects.find(object => object.type === 'view' && object.name === name);
  if (view) return { ...found, view: { name, sql: view.sql, triggers: inside('trigger') } };
  const table = objects.find(object => object.type === 'table' && object.name === name);
  if (!table) throw Error(`There is no table or view ${name}.`);
  if (virtual(table)) throw Error(`${name} is a virtual table, which cannot be changed this way.`);
  // SQLite makes an index for a key itself.
  const automatic = objects.filter(object => object.type === 'index' && object.tbl_name === name && !object.sql).map(object => ({ name: object.name, columns: all(`PRAGMA ${where}.index_info("${object.name.replaceAll('"', '""')}")`).map(column => column.name) }));
  return { ...found, table: { name, sql: table.sql, info: xinfo(name).map(column => ({ ...column })), indexes: inside('index'), triggers: inside('trigger'), automatic } };
}
/** The stored text of an object with another name. Its name follows the words CREATE [UNIQUE | TEMP] VIEW | INDEX | TRIGGER [IF NOT EXISTS] [schema.]. */
function renamedText(object, name) {
  if (!object.sql || object.type === 'table') throw Error(`${object.name} cannot be renamed.`);
  if (object.type === 'index') return indexDefinition(object.sql, '', name);
  const list = pieces(object.sql);
  let at = list.findIndex(item => ['VIEW', 'TRIGGER'].includes(item.word)) + 1;
  if (list[at].word === 'IF') at += 3;
  if (list[at + 1]?.text === '.') at += 2;
  return own(object.sql.slice(0, list[at].start) + quoted(name) + object.sql.slice(list[at].end));
}
const sqliteScriptOfKey = (found, what, prefix) => createIndex(prefix + quoted(found.name), prefix + quoted(found.tbl_name), { kind: 'unique', columns: (what.columns ?? []).map(name => ({ text: quoted(name), order: '' })) });

/**
 * The statement that adds one column of a table, for Quick Documentation and Quick Definition: the first line the column has in the table's definition,
 * so without the keys and references below it, as DataGrip 2026.3 showed "id integer" for a primary key (docs/desktop-04400-column-documentation.md).
 */
function sqliteColumn(all, table, column, { schema = 'main' } = {}) {
  // The file's list of objects does not list itself, but it is a table with columns.
  const read = schemaReader(all, schema), found = /^sqlite_(?:master|schema)$/iu.test(table) ? { type: 'table', name: 'sqlite_master' } : read.find(table, ['table']);
  if (!found) throw Error(`There is no table ${table}.`);
  // The text of a virtual table is read by its module, so only what SQLite says of its columns counts.
  const row = read.columns(virtual(found) ? { name: found.name } : found).find(item => item.name.toLowerCase() === String(column).toLowerCase());
  if (!row) throw Error(`There is no column ${column} in ${found.name}.`);
  return { table: found.name, column: row.name, text: addColumn(quoted(found.name), row).trimEnd() };
}

module.exports = { sqliteName: quoted, sqliteColumn, sameNames: same, spaced, tableParts, tableText, sqliteDefinition, sqliteScript, sqliteTable, tableDefinition, indexDefinition, virtualDefinition };
