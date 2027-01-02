'use strict';

// What a table of rows becomes as text. These are the rows of DataGrip's Data Extractors popup, in the order of its Export Data
// window, and they write what its preview shows for the same rows. The rows may arrive in parts, so a table of any size can be written.
const { conditions, kindOf, literal, quoteName, sqliteNumber } = require('./grid-statements');
const { columnKind } = require('./result-export');
const { STANDARD, extensionOf, rowText } = require('./csv-formats');

const DELIMITED = ['transpose', 'columnHeader', 'rowHeader'], TRANSPOSE = ['transpose'];
// Each with its name, the extension of its file and its choices. `about: true`: it names the table the rows come from.
const extractors = new Map(Object.entries({
  insert: { label: 'SQL Inserts', extension: 'sql', options: [], about: true }, 'sql-updates': { label: 'SQL Updates', extension: 'sql', options: [], about: true },
  'where-clause': { label: 'Where Clause', extension: 'sql', options: [] },
  csv: { label: 'CSV', extension: 'csv', options: DELIMITED }, tsv: { label: 'TSV', extension: 'tsv', options: DELIMITED },
  pipe: { label: 'Pipe-separated', extension: 'txt', options: DELIMITED }, semicolon: { label: 'Semicolon-separated', extension: 'txt', options: DELIMITED },
  'csv-groovy': { label: 'CSV', extension: 'csv', options: TRANSPOSE }, 'html-groovy': { label: 'HTML (groovy)', extension: 'html', options: TRANSPOSE },
  json: { label: 'JSON', extension: 'json', options: [] }, markdown: { label: 'Markdown', extension: 'md', options: TRANSPOSE },
  'one-row': { label: 'One-row', extension: 'sql', options: [] }, pretty: { label: 'Pretty', extension: 'txt', options: TRANSPOSE },
  'python-dataframe': { label: 'Python-DataFrame', extension: 'py', options: [] }, 'sql-insert-multirow': { label: 'SQL-Insert-Multirow', extension: 'sql', options: [], about: true },
  'sql-insert-statements': { label: 'SQL-Insert-Statements', extension: 'sql', options: [], about: true }, xml: { label: 'XML', extension: 'xml', options: TRANSPOSE }
}));
const usualFormats = new Set(STANDARD.map(({ id }) => id));
/** The extractors with the formats of Settings | Database | CSV Formats in the place of the four that are there at first. `on`: the choices that a format turns on. */
const listExtractors = (formats = STANDARD) => {
  const list = [...extractors].filter(([id]) => !usualFormats.has(id)), at = list.findIndex(([id]) => id === 'csv-groovy');
  list.splice(at, 0, ...formats.map(format => [format.id, { label: format.name, extension: extensionOf(format), options: DELIMITED, on: { ...(format.header && { columnHeader: true }), ...(format.rowHeader && { rowHeader: true }) } }]));
  return new Map(list);
};
const MYSQL_KINDS = { integer: 'integer', decimal: 'decimal', float: 'float', temporal: 'datetime', bit: 'binary', 'binary-hex': 'binary', 'json-text': 'json' };

/** What the values of a result column are: MySQL gives its fields a number, the other engines the name of the type. */
const fieldKind = field => typeof field?.type === 'number' ? MYSQL_KINDS[columnKind(field)] ?? 'text' : field?.numeric && !field.type ? 'decimal' : kindOf(field?.type, field?.jdbcType);

const textOf = value => value == null ? '' : typeof value !== 'object' ? String(value) : typeof value.hex === 'string' ? '0x' + value.hex : JSON.stringify(value);
const toldText = value => value == null ? 'null' : textOf(value);
const NUMBER = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/u, numeric = new Set(['integer', 'decimal', 'float']);
// A column of SQLite may have no type. Its first value told that it holds numbers, and the text '1.10' may stand below it. A JDBC driver that
// names no type still gives its number (jdbcType), and '1.10' is a decimal there.
const isNumber = (value, { kind, type, jdbcType }) => typeof value === 'number' ? Number.isFinite(value) : numeric.has(kind) && (type === '' && jdbcType === undefined ? sqliteNumber(String(value)) : NUMBER.test(String(value)));
// JSON and Python have words for the two truth values, and SQLite writes them as 1 and 0. Undefined for every other value.
const truthOf = (value, { kind }) => typeof value === 'boolean' ? value : kind === 'boolean' && /^(?:true|false)$/iu.test(String(value)) ? /^t/iu.test(String(value)) : undefined;
const plainNumber = (value, column) => isNumber(value, column.kind === 'boolean' ? { ...column, kind: 'integer' } : column);
// What finds a row by the value of a column. MySQL, MariaDB and SQLite get the plain form that the original writes.
const found = (name, value, column, dialect) => value == null ? `${name} IS NULL` : ['mysql', 'mariadb', 'sqlite'].includes(dialect) ? `${name} = ${literal(value, column, dialect)}` : conditions(name, value, column, dialect).join(' AND ');
// These engines refuse a value for a column they number themselves (GENERATED ALWAYS AS IDENTITY) unless the statement says that it is meant.
const OVERRIDING = new Set(['postgresql', 'h2', 'hsqldb']);
// A statement must not write a computed column, so these leave it out unless it is all there is. `generated: false` leaves out the columns that the
// server numbers as well; an UPDATE still finds its row by them.
const WRITING = new Set(['insert', 'sql-updates', 'sql-insert-multirow', 'sql-insert-statements']);
const keptColumns = (extractor, columns, { computed = false, generated = true } = {}) => {
  const isLeftOut = column => column.generated ? !computed : !generated && (column.identity || column.counted) && !(extractor === 'sql-updates' && column.key);
  const kept = WRITING.has(extractor) ? columns.filter(column => !isLeftOut(column)) : columns;
  return kept.length ? kept : columns;
};

// Repeated column names get a numbered suffix so every value keeps its own key.
function uniqueNames(columns) {
  const seen = new Map();
  return columns.map(({ name }) => {
    const count = (seen.get(name) || 0) + 1;
    seen.set(name, count);
    return count === 1 ? name : `${name}_${count}`;
  });
}
const transposed = (columns, rows) => columns.map((_column, at) => rows.map(row => row[at]));

/** Rows of a format. What is not chosen goes by the format: its first row and its first column are a header or not. */
function delimited(format, { columns }, { columnHeader = !!format.header, rowHeader = format.rowHeader === true, transpose = false }) {
  const names = columns.map(({ name }) => name), head = values => rowText(values, format.header ?? format), line = values => rowText(values.map(value => value == null ? null : textOf(value)), format);
  // A transposed table has one line for each column. Its row header is the name of the column and its column header counts the values.
  if (transpose) return { all: rows => (columnHeader ? head([...rowHeader ? ['Column'] : [], ...rows.map((_row, at) => `Value (${at + 1})`)]) : '') +
    transposed(columns, rows).map((values, at) => line([...rowHeader ? [names[at]] : [], ...values])).join('') };
  return { head: () => columnHeader ? head([...rowHeader ? ['#'] : [], ...names]) : '', row: (values, at) => line([...rowHeader ? [String(at + 1)] : [], ...values]) };
}
/** The script CSV.groovy: null is a word, and there is no format to choose. */
function scripted({ columns }, { transpose = false }) {
  const field = text => /[",\r\n]/u.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text, line = values => values.map(value => field(toldText(value))).join(',') + '\n';
  return transpose ? { all: rows => transposed(columns, rows).map(line).join('') } : { row: line };
}

function statements(id, { columns, table = 'MY_TABLE', dialect, naming, ddl }) {
  const word = id === 'insert' || id === 'sql-updates' ? text => text : text => text.toLowerCase(), name = column => quoteName(column.name, dialect, naming);
  const list = columns.map(name).join(', '), values = row => `(${row.map((value, at) => literal(value ?? null, columns[at], dialect)).join(', ')})`;
  // HSQLDB takes the clause only for a table that numbers its rows, and the definition written above them (ddl) may not say so. Firebird takes it
  // only where the column is GENERATED ALWAYS.
  const takes = OVERRIDING.has(dialect) && !(dialect === 'hsqldb' && ddl && !/\bidentity\b/iu.test(ddl)), isMeant = column => column.identity && (takes || dialect === 'firebird' && column.identity === 'always');
  const meant = columns.some(isMeant) ? ` ${word('OVERRIDING SYSTEM VALUE')}` : '';
  if (id === 'sql-insert-multirow') return { row: (row, at) => (at ? ',\n        ' : `insert into ${table} (${list})${meant}\nvalues  `) + values(row), tail: count => count ? ';' : '' };
  if (id !== 'sql-updates') return { head: () => ddl ? ddl.trimEnd() + '\n\n' : '', row: row => `${word('INSERT INTO')} ${table} (${list})${meant} ${word('VALUES')} ${values(row)};\n` };
  const keys = columns.some(column => column.key) ? columns.filter(column => column.key) : columns, changed = columns.some(column => column.key) ? columns.filter(column => !column.key) : columns;
  const is = row => column => found(name(column), row[columns.indexOf(column)], column, dialect);
  const set = row => column => `${name(column)} = ${literal(row[columns.indexOf(column)] ?? null, column, dialect)}`;
  return { row: row => changed.length ? `UPDATE ${table} SET ${changed.map(set(row)).join(', ')} WHERE ${keys.map(is(row)).join(' AND ')};\n` : '' };
}

function json({ columns }) {
  const names = uniqueNames(columns).map(name => JSON.stringify(name));
  const value = (cell, column) => cell == null ? 'null' : truthOf(cell, column) !== undefined ? String(truthOf(cell, column)) : plainNumber(cell, column) ? String(cell) : typeof cell === 'object' && typeof cell.hex !== 'string' ? JSON.stringify(cell) : JSON.stringify(textOf(cell));
  return { row: (row, at) => `${at ? ',' : '['}\n  {\n${row.map((cell, index) => `    ${names[index]}: ${value(cell, columns[index])}`).join(',\n')}\n  }`, tail: count => count ? '\n]' : '[]' };
}

function markdown({ columns }, { transpose = false }) {
  const field = value => toldText(value).replace(/[|_]/gu, '\\$&').replace(/\r\n|\r|\n/gu, '<br>'), line = values => '| ' + values.join(' | ') + ' |\n';
  if (transpose) return { all: rows => `|${' |'.repeat(rows.length + 1)}\n${line(Array(rows.length + 1).fill(':-'))}` +
    transposed(columns, rows).map((values, at) => line([`**${field(columns[at].name)}**`, ...values.map(field)])).join('') };
  return { head: () => line(columns.map(column => field(column.name))) + line(columns.map(() => ':---')), row: row => line(row.map(field)) };
}

function pretty({ columns }, { transpose = false }) {
  const cell = value => toldText(value).replace(/\r\n|\r|\n/gu, ' '), names = columns.map(({ name }) => name);
  const widest = values => values.reduce((most, text) => Math.max(most, text.length), 0), line = (values, widths) => `|${values.map((text, at) => text.padEnd(widths[at])).join('|')}|\n`;
  return { all(rows) {
    const texts = rows.map(row => row.map(cell));
    if (!transpose) {
      const widths = names.map((name, at) => widest([name, ...texts.map(row => row[at])])), rule = `+${widths.map(width => '-'.repeat(width)).join('+')}+\n`;
      return rule + line(names, widths) + rule + texts.map(row => line(row, widths)).join('') + rule;
    }
    const widths = [widest(names), ...texts.map(widest)], rule = `+${'-'.repeat(widths[0])}+${'-'.repeat(Math.max(0, widths.slice(1).reduce((sum, width) => sum + width + 1, -1)))}+\n`;
    return rule + transposed(columns, texts).map((values, at) => line([names[at], ...values], widths) + rule).join('');
  } };
}

const marked = value => toldText(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
function html({ columns }, { transpose = false }) {
  const line = (values, tag = 'td') => `<tr>\n${values.map(value => `  <${tag}>${marked(value)}</${tag}>\n`).join('')}</tr>\n`;
  const head = '<!DOCTYPE html>\n<html>\n  <head>\n    <title></title>\n    <meta charset="UTF-8">\n  </head>\n<body>\n<table border="1" style="border-collapse:collapse">\n  <colgroup>\n' +
    `    <col width="${(100 / columns.length).toFixed(2)}%"/>\n`.repeat(columns.length) + '  </colgroup>\n\n', tail = '</table>\n</body>\n</html>\n';
  if (transpose) return { all: rows => head + transposed(columns, rows).map((values, at) => line([columns[at].name, ...values])).join('') + tail };
  return { head: () => head + line(columns.map(({ name }) => name), 'th'), row: row => line(row), tail: () => tail };
}
function xml({ columns }, { transpose = false }) {
  const names = uniqueNames(columns).map(name => name.replace(/[^\p{L}\p{N}_.-]/gu, '_').replace(/^(?![\p{L}_])/u, '_')), part = (name, value) => `  <${name}>${marked(value)}</${name}>\n`;
  const head = '<?xml version="1.0" encoding="UTF-8"?>\n<data>\n', tail = '</data>\n';
  if (transpose) return { all: rows => head + transposed(columns, rows).map((values, at) => `<${names[at]}>\n${values.map((value, row) => part(`row${row + 1}`, value)).join('')}</${names[at]}>\n`).join('') + tail };
  return { head: () => head, row: row => `<row>\n${row.map((value, at) => part(names[at], value)).join('')}</row>\n`, tail: () => tail };
}

function python({ columns }) {
  const text = value => `'${String(value).replace(/[\\']/gu, '\\$&').replaceAll('\n', '\\n').replaceAll('\r', '\\r').replaceAll('\t', '\\t')}'`;
  const value = (cell, column) => cell == null ? 'None' : truthOf(cell, column) !== undefined ? (truthOf(cell, column) ? 'True' : 'False') : plainNumber(cell, column) ? String(cell) : text(textOf(cell));
  return { all: rows => `import pandas as pd\n\ndata = {${transposed(columns, rows).map((values, at) => `${text(uniqueNames(columns)[at])}: [${values.map(cell => value(cell, columns[at])).join(', ')}]`).join(', ')}}\ndf = pd.DataFrame(data)\n` };
}
const oneRow = ({ columns, dialect }) => ({ row: (row, at) => (at ? ', ' : '') + row.map((value, index) => literal(value ?? null, columns[index], dialect)).join(', ') });
const where = ({ columns, dialect, naming }) => ({ row: (row, at) => (at ? '\nOR ' : '') + row.map((value, index) => found(quoteName(columns[index].name, dialect, naming), value, columns[index], dialect)).join(' AND ') });

const WRITERS = { 'csv-groovy': scripted, json, markdown, pretty, xml, 'html-groovy': html, 'python-dataframe': python, 'one-row': oneRow, 'where-clause': where };

/**
 * Writes rows with an extractor. `about`: { columns: [{ name, kind, type, key, identity (numbered by the server) }], table (its written name), dialect, naming (of quoteName), ddl }.
 * `options`: the choices of the extractor, and `formats`, the formats of delimited text where they are not the usual ones.
 * `push(rows)` and at last `end()` give the text; those that need every row first, such as a transposed table, give it at the end.
 */
function createExtractor(id, about, options = {}) {
  const format = (options.formats ?? STANDARD).find(one => one.id === id);
  if (!format && (usualFormats.has(id) || !extractors.has(id))) throw Error('Choose a supported data extractor.');
  const writer = format ? delimited(format, about, options) : WRITERS[id] ? WRITERS[id](about, options) : statements(id, about);
  let count = 0, kept = [];
  const begin = () => count ? '' : writer.head?.() ?? '';
  return {
    push(rows) {
      if (writer.all) { for (const row of rows) kept.push(row); return ''; }
      let text = rows.length ? begin() : '';
      for (const row of rows) text += writer.row(row, count++);
      return text;
    },
    end() {
      if (writer.all) { const rows = kept; kept = []; return writer.all(rows); }
      return begin() + (writer.tail?.(count) ?? '');
    }
  };
}

/** The columns of a captured result for an extractor. */
const resultColumns = result => result.columns.map((name, at) => {
  const field = result.fields?.[at], known = result.edit?.columns?.find?.(column => column.name === name);
  // XML of Derby is read as a CLOB (live-table.js, selectList) and still written as XML, and so is a type of DuckDB.
  const type = /^(?:xml|timestamp_s)$/iu.test(known?.type ?? '') ? known.type : typeof field?.type === 'string' ? field.type : 'text';
  return { name, kind: fieldKind(field), type, key: known?.primaryKey === true, ...(field?.jdbcType !== undefined && { jdbcType: field.jdbcType }),
    ...(known?.autoIncrement === true && { [known.defaultValue == null ? 'identity' : 'counted']: true }), ...(known?.generated === true && { generated: true }) };
});

/** A captured result as text. `exact` keeps the line break at its end, as a file has it. */
function createResultExtract(result, extractor, { exact = false, table, dialect = 'mysql', naming, ...options } = {}) {
  if (!Array.isArray(result?.columns) || !Array.isArray(result.rows)) throw Error('Select a completed result to copy.');
  const all = resultColumns(result), columns = keptColumns(extractor, all, options), places = columns.map(column => all.indexOf(column));
  const writer = createExtractor(extractor, { columns, table, dialect, naming }, options), text = writer.push(columns.length < all.length ? result.rows.map(row => places.map(at => row[at])) : result.rows) + writer.end();
  return exact ? text : text.replace(/\n$/u, '');
}

module.exports = { createExtractor, createResultExtract, extractors, fieldKind, isNumber, keptColumns, listExtractors, resultColumns };
