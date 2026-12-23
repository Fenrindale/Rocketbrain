'use strict';

// The layout in which DataGrip writes a table and its indexes: names, types and "not null" stand in columns, the constraints of
// one column below it and all others at the end. What a database says of a table comes from the module of its engine.

const HEADER = '-- auto-generated definition\n';

/** The lines of a clause with the name of its constraint above them. They go four places deeper then. */
function constraint(label, lines, indent) {
  const pad = ' '.repeat(indent);
  return label === undefined ? lines.map(line => pad + line) : [`${pad}constraint ${label}`, ...lines.map(line => `${pad}    ${line}`)];
}

/**
 * `rows`: { label, type, initial, more, mark, tail, below }. `more` follows the type and the default, `mark` is "null" or "not null",
 * `tail` follows it, and `below` are lines under the column. `list`: the lines of each constraint of the table, `options`: the lines behind it.
 */
function createTable(title, { rows, list = [], options = [], what = 'table' }) {
  const widest = (items, of) => Math.max(0, ...items.map(item => of(item).length));
  const names = widest(rows, row => row.label), types = widest(rows.filter(row => row.initial !== undefined), row => row.type);
  const written = rows.map(row => ({ ...row, head: [row.initial !== undefined ? `${row.type.padEnd(types)} default ${row.initial}`.trimStart() : row.type, row.more].filter(Boolean).join(' ') }));
  const heads = widest(written.filter(row => row.mark), row => row.head);
  const columns = written.map(({ label, head, mark, tail, below = [] }) => {
    const text = [mark ? `${head.padEnd(heads)}${heads ? ' ' : ''}${mark}` : head, tail].filter(Boolean).join(' ');
    return [`    ${text ? `${label.padEnd(names)} ${text}` : label}`, ...below];
  });
  const end = options.length ? `)\n${options.map(line => `    ${line}`).join('\n')};` : ');';
  return `create ${what} ${title}\n(\n${[...columns, ...list].map(lines => lines.join('\n')).join(',\n')}\n${end}\n\n`;
}

/** `columns`: { text, order }. As soon as one goes down, the others say that they go up. */
function keyColumns(columns) {
  const directed = columns.some(column => column.order === 'desc');
  return `(${columns.map(({ text, order }) => directed ? `${text} ${order || 'asc'}` : text).join(', ')})`;
}
function createIndex(title, table, { kind = '', columns, more = [] }) {
  return [`create ${kind && `${kind} `}index ${title}`, `    on ${table} ${keyColumns(columns)}`, ...more.map(line => `    ${line}`)].join('\n') + ';\n\n';
}

/** A constraint as a statement of its own. `lines` are those of `constraint` in a table. */
const addConstraint = (table, lines) => `alter table ${table}\n${lines.map((line, at) => at ? line : line.replace(/^( *)/u, '$1add ')).join('\n')};\n\n`;

/** A column as a statement of its own: its words in the table, without the keys and references below it. The table stands without its schema. */
const addColumn = (table, row) => `alter table ${table}\n    add ${createTable('', { rows: [{ ...row, below: [] }] }).split('\n').slice(2, -3).join('\n').trim()};\n\n`;

/** Objects by name, but one that refers to others after the last of them. `refs(object)` gives the names it refers to. */
function inOrder(objects, refs) {
  const key = name => String(name).toLowerCase(), all = new Set(objects.map(object => key(object.name))), done = new Set(), found = [];
  let waiting = [...objects].sort((one, other) => key(one.name) < key(other.name) ? -1 : 1);
  const ready = object => refs(object).every(name => key(name) === key(object.name) || done.has(key(name)) || !all.has(key(name)));
  const take = object => { found.push(object); done.add(key(object.name)); waiting = waiting.filter(item => item !== object); };
  for (const object of [...waiting]) {
    if (!ready(object)) continue;
    take(object);
    // Those that waited for this one come right behind it.
    for (let next; (next = waiting.find(item => key(item.name) < key(object.name) && ready(item)));) take(next);
  }
  // Tables that refer to each other have no order.
  return [...found, ...waiting];
}

/** A text between brackets, unless it is one pair of them already. */
function brackets(value) {
  const text = String(value ?? '').trim();
  let depth = 0, end = 0;
  for (const { 0: piece, index } of text.matchAll(/'(?:[^'\\]|\\.|'')*'|"(?:[^"\\]|\\.|"")*"|`(?:[^`]|``)*`|[()]/gu)) {
    if (piece === '(') depth++; else if (piece === ')' && !--depth) { end = index + 1; break; }
  }
  return text.startsWith('(') && end === text.length ? text : `(${text})`;
}

const escaped = text => text.replace(/[\\^$.*+?()[\]{}|]/gu, '\\$&');
/** Where the name of an object or of one of its parts stands in a definition, or 0 when the part has no name there. `label` is the name as it is written. */
function placeOf(text, kind, label) {
  const name = escaped(label), behind = { column: `\\n {4}(?=${name}(?: |,?\\n))`, index: `(?:^|\\n)create [a-z ]*index (?:[^\\s.]+\\.)?(?=${name}\\n)` }[kind] ??
    (['key', 'foreignKey', 'check'].includes(kind) ? `\\n +constraint (?=${name}\\n)` : `(?:^|\\n)\\s*create\\b[^\\n]*?\\b(?:table|view|trigger|procedure|function) (?:[^\\s.]+\\.)?(?=${name}(?:[\\s(]|$))`);
  const found = new RegExp(behind, 'iu').exec(text);
  return found ? found.index + found[0].length : 0;
}

module.exports = { HEADER, constraint, addColumn, addConstraint, createTable, createIndex, keyColumns, inOrder, placeOf, brackets };
