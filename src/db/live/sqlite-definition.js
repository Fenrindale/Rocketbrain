'use strict';

// The definition of a SQLite object as the DDL editor shows it: a table is written anew in one layout from what SQLite says of it
// and from the text that made it; a view keeps its own text. The layout is the one recorded in _local/qa-0312/observed.md.

const { pieces, parts, closing, plain } = require('./sqlite-outline');

const HEADER = '-- auto-generated definition\n';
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
      else if (word === 'NOT' && next === 'NULL') { at += 2; conflict(); name = undefined; }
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

/** A constraint with its name above it, when it has one. The lines of the clause go four places deeper then. */
function constraint(name, lines, indent) {
  const pad = ' '.repeat(indent);
  return name === undefined ? lines.map(line => pad + line) : [`${pad}constraint ${quoted(name)}`, ...lines.map(line => `${pad}    ${line}`)];
}
const keyLines = (word, key, inline) => [word + (inline ? key.columns[0].more && ` ${key.columns[0].more}` : ` (${key.columns.map(one => quoted(one.name) + (one.more && ` ${one.more}`)).join(', ')})`),
  ...(key.conflict ? [`    ${key.conflict}`] : [])];

/** `info` are the rows of table_xinfo and `keysOf` gives the primary key of a table. */
function tableDefinition({ name, sql, info, keysOf = () => [] }) {
  const made = tableParts(sql), shown = info.filter(column => column.hidden !== 1);
  const rows = shown.map(column => {
    const own = made.columns.get(column.name.toLowerCase()) ?? { type: column.type ?? '', initial: column.dflt_value ?? undefined };
    return { name: column.name, label: quoted(column.name), type: own.type, initial: own.initial, generated: own.generated, collate: own.collate, notNull: column.notnull === 1, below: [] };
  });
  const rowOf = key => key.columns.length === 1 ? rows.find(row => row.name.toLowerCase() === (key.columns[0].name ?? key.columns[0]).toLowerCase()) : undefined;
  const inList = [];
  if (made.primary) {
    const row = rowOf(made.primary);
    if (row) row.below.push(...constraint(made.primary.name, keyLines('primary key', made.primary, true), 8));
    else inList.push(constraint(made.primary.name, keyLines('primary key', made.primary), 4));
  }
  for (const key of made.unique) {
    const row = rowOf(key);
    if (row) row.below.push(...constraint(key.name, keyLines('unique', key, true), 8));
    else inList.push(constraint(key.name, keyLines('unique', key), 4));
  }
  const links = made.foreign.map(link => {
    const referenced = link.referenced && !same(link.referenced, keysOf(link.table)) ? ` (${link.referenced.map(quoted).join(', ')})` : '';
    const actions = link.actions.join(' '), plainAction = link.actions.length === 1 && !link.defer ? '    ' : '', row = rowOf(link);
    const lines = [`${row ? '' : `foreign key (${link.columns.map(quoted).join(', ')}) `}references ${quoted(link.table)}${referenced}`,
      ...[actions, link.defer].filter(Boolean).map(line => plainAction + line)];
    return { row, lines: constraint(link.name, lines, row ? 8 : 4) };
  }).reverse();
  for (const { row, lines } of links) if (row) row.below.push(...lines); else inList.push(lines);
  for (const check of [...made.checks.filter(check => check.name === undefined), ...made.checks.filter(check => check.name !== undefined).sort((one, other) => one.name < other.name ? -1 : 1)]) {
    inList.push(constraint(check.name, [`check ${check.text}`], 4));
  }
  const widest = (list, of) => Math.max(0, ...list.map(row => of(row).length));
  const names = widest(rows, row => row.label), types = widest(rows.filter(row => row.initial !== undefined), row => row.type);
  for (const row of rows) {
    row.head = [row.initial !== undefined ? `${row.type.padEnd(types)} default ${row.initial}`.trimStart() : row.type, row.collate && `collate ${row.collate}`, row.generated].filter(Boolean).join(' ');
  }
  const heads = widest(rows.filter(row => row.notNull), row => row.head);
  const columns = rows.map(row => {
    const head = row.notNull ? `${row.head.padEnd(heads)}${heads ? ' ' : ''}not null` : row.head;
    return [`    ${head ? `${row.label.padEnd(names)} ${head}` : row.label}`, ...row.below];
  });
  const options = made.options.length ? `)\n    ${made.options.join(', ')};` : ');';
  return `create table ${quoted(name)}\n(\n${[...columns, ...inList].map(lines => lines.join('\n')).join(',\n')}\n${options}\n\n`;
}

function indexDefinition(sql) {
  const list = pieces(sql), on = list.findIndex((item, at) => at > 1 && item.word === 'ON'), open = list.findIndex((item, at) => at > on && item.text === '(');
  if (on < 0 || open < 0) return `${sql};\n\n`;
  const { items, end } = parts(list, open), where = list.findIndex((item, at) => at > end && item.word === 'WHERE');
  const columns = items.map(item => {
    let to = item.length, order = '', collate = '';
    if (['ASC', 'DESC'].includes(item[to - 1].word) && to > 1) order = item[--to].word.toLowerCase();
    if (to > 2 && item[to - 2].word === 'COLLATE') { collate = ` collate ${collation(plain(item[to - 1].text))}`; to -= 2; }
    return { text: (to === 1 ? quoted(plain(item[0].text)) : spaced(sql, item.slice(0, to))) + collate, order };
  });
  const directed = columns.some(column => column.order === 'desc');
  const unique = list[1].word === 'UNIQUE' ? 'unique ' : '';
  return `create ${unique}index ${quoted(plain(list[on - 1].text))}\n    on ${quoted(plain(list[on + 1].text))} (${columns.map(({ text, order }) => directed ? `${text} ${order || 'asc'}` : text).join(', ')})` +
    `${where < 0 ? '' : `\n    where ${spaced(sql, list.slice(where + 1).filter(item => item.text !== ';'))}`};\n\n`;
}

function virtualDefinition(name, sql) {
  const list = pieces(sql), using = list.findIndex(item => item.word === 'USING'), open = list.findIndex((item, at) => at > using && item.text === '(');
  const head = `create virtual table ${quoted(name)} using ${list[using + 1]?.text ?? ''}`;
  if (open < 0) return `${head};\n\n`;
  const { items } = parts(list, open);
  return `${head}\n(\n${items.map(item => `    ${sql.slice(item[0].start, item.at(-1).end)}`).join(',\n')}\n);\n\n`;
}

/** `all` runs a statement and gives its rows as objects. The name of the object stands at `at` in the text. */
function sqliteDefinition(all, name, schema = 'main') {
  const where = `"${String(schema).replaceAll('"', '""')}"`, table = /^sqlite_(?:master|schema)$/iu.test(name) ? 'sqlite_schema' : name;
  const xinfo = of => all(`PRAGMA ${where}.table_xinfo("${String(of).replaceAll('"', '""')}")`);
  const keysOf = of => xinfo(of).filter(column => column.pk > 0).sort((one, other) => one.pk - other.pk).map(column => column.name);
  const found = all(`SELECT type, name, sql FROM ${where}.sqlite_schema WHERE type IN ('table','view') AND name = ? COLLATE NOCASE`, name)[0];
  if (!found && table !== 'sqlite_schema') throw Error(`There is no table or view ${name}.`);
  let text;
  if (found?.type === 'view') text = `${found.sql.trimEnd()};\n\n`;
  else if (/^\s*CREATE\s+VIRTUAL\b/iu.test(found?.sql ?? '')) text = HEADER + virtualDefinition(found.name, found.sql);
  else {
    const indexes = found ? all(`SELECT name, sql FROM ${where}.sqlite_schema WHERE type = 'index' AND tbl_name = ? AND sql IS NOT NULL ORDER BY name`, found.name) : [];
    text = HEADER + tableDefinition({ name: found?.name ?? 'sqlite_master', sql: found?.sql ?? '', info: xinfo(table), keysOf }) + indexes.map(index => indexDefinition(index.sql)).join('');
  }
  // The caret goes to the name.
  const before = /^(?:--[^\n]*\n)?\s*create\s+(?:temp(?:orary)?\s+)?(?:virtual\s+)?(?:table|view)\s+/iu.exec(text);
  return { name: found?.name ?? 'sqlite_master', kind: found?.type === 'view' ? 'view' : 'table', text, at: before?.[0].length ?? 0 };
}

module.exports = { sqliteDefinition, tableDefinition, indexDefinition, virtualDefinition };
