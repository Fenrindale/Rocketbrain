'use strict';

const { sourceLayout } = require('./sql-analysis');

const header = '-- auto-generated definition\n';
const named = token => token?.kind === 'identifier' || token?.kind === 'word';
const word = (token, text) => token?.kind === 'word' && token.upper === text;
const symbol = (token, text) => token?.kind === 'symbol' && token.value === text;
const integerWidths = { tinyint: 4, smallint: 6, mediumint: 9, int: 11, bigint: 20 };
const simpleType = /^(tinyint|smallint|mediumint|int|bigint|decimal|float|double|char|varchar|binary|varbinary|text|blob|date|datetime|time|timestamp)(?:\((\d+(?:,\d+)?)\))?( unsigned)?$/i;

// MariaDB KEYWORDS includes non-reserved words and has no RESERVED flag.
// Keep unfamiliar keywords quoted. These are ordinary identifiers in standard mode.
const mariaNonReserved = new Set(['ID', 'NAME']);
// MySQL 8.4, "Function Name Parsing and Resolution": these names become
// reserved in IGNORE_SPACE, even when the KEYWORDS table does not list them.
const mysqlSpaceSensitive = new Set(('ADDDATE BIT_AND BIT_OR BIT_XOR CAST COUNT CURDATE CURTIME DATE_ADD DATE_SUB ' +
  'EXTRACT GROUP_CONCAT MAX MID MIN NOW POSITION SESSION_USER STD STDDEV STDDEV_POP STDDEV_SAMP SUBDATE SUBSTR ' +
  'SUBSTRING SUM SYSDATE SYSTEM_USER TRIM VARIANCE VAR_POP VAR_SAMP').split(' '));

function simpleColumn(tokens) {
  if (!named(tokens[0]) || tokens[1]?.kind !== 'word') return;
  let endType = 2;
  if (symbol(tokens[endType], '(')) {
    const close = tokens.findIndex((token, index) => index > endType && symbol(token, ')'));
    if (close < 0) return;
    endType = close + 1;
  }
  if (word(tokens[endType], 'UNSIGNED')) endType++;
  const type = tokens.slice(1, endType).map(token => token.kind === 'word' && token.upper === 'UNSIGNED'
    ? ' unsigned' : token.value.toLowerCase()).join('');
  const parts = simpleType.exec(type);
  if (!parts) return;
  let at = endType;
  let charset, collation;
  if (word(tokens[at], 'CHARACTER') && word(tokens[at + 1], 'SET') && named(tokens[at + 2])) {
    charset = tokens[at + 2].value;
    at += 3;
  }
  if (word(tokens[at], 'COLLATE') && named(tokens[at + 1])) {
    collation = tokens[at + 1].value;
    at += 2;
  }
  const attributes = tokens.slice(at);
  if (!attributes.every(token => token.kind === 'word' || token.kind === 'number')) return;
  const suffix = attributes.map(token => token.value.toLowerCase()).join(' ');
  if (!/^(?:(?:not )?null)?(?: ?default (?:null|\d+(?:\.\d+)?))?(?: ?auto_increment)?$/.test(suffix)) return;
  const [, base, width, unsigned] = parts;
  // Keep tinyint(1), non-default widths and unsigned widths visible.
  const displayedType = !unsigned && width && integerWidths[base] === Number(width) ? base : type;
  return { name: tokens[0].value, type: displayedType, suffix, charset, collation };
}

function parseTable(loaded, sqlMode) {
  const { tokens, nonCode } = sourceLayout(loaded.source, { dialect: loaded.dialect, sqlMode });
  if (nonCode.length || !word(tokens[0], 'CREATE') || !word(tokens[1], 'TABLE') ||
      !named(tokens[2]) || tokens[2].value !== loaded.object.name || !symbol(tokens[3], '(')) return;
  const close = tokens[3].close;
  const tail = loaded.source.slice(tokens[close].end).trim();
  const options = /^(?:ENGINE=(\w+) DEFAULT CHARSET=(\w+)(?: COLLATE=(\w+))?)?;?$/i.exec(tail);
  if (!options) return;
  const columns = [];
  let primary;
  let first = 4;
  for (let at = first; at <= close; at++) {
    if (symbol(tokens[at], '(')) { at = tokens[at].close; continue; }
    if (at < close && !symbol(tokens[at], ',')) continue;
    const part = tokens.slice(first, at);
    first = at + 1;
    if (word(part[0], 'PRIMARY') && word(part[1], 'KEY')) {
      if (primary || part.length !== 5 || !symbol(part[2], '(') || !named(part[3]) || !symbol(part[4], ')')) return;
      primary = part[3].value;
    } else {
      const column = simpleColumn(part);
      if (!column) return;
      columns.push(column);
    }
  }
  if (!columns.length || (primary && !columns.some(column => column.name === primary))) return;
  return { name: tokens[2].value, columns, primary, options: options.slice(1) };
}

async function renderManagedTable(loaded, query, sqlMode) {
  const original = header + loaded.source;
  let table;
  try { table = parseTable(loaded, sqlMode); }
  catch { return original; }
  if (!table) return original;
  const names = [...new Set([table.name, ...table.columns.map(column => column.name)].map(name => name.toUpperCase()))];
  const mysql = loaded.dialect === 'mysql';
  const markers = names.map(() => '?').join(',');
  const keywordSource = mysql ? 'information_schema.KEYWORDS' :
    '(SELECT WORD FROM information_schema.KEYWORDS UNION SELECT `FUNCTION` AS WORD FROM information_schema.SQL_FUNCTIONS ' +
      "WHERE FIND_IN_SET('IGNORE_SPACE',@@session.sql_mode)>0)";
  const sql = 'SELECT @@session.default_storage_engine,s.DEFAULT_CHARACTER_SET_NAME,s.DEFAULT_COLLATION_NAME,' +
    't.TABLE_COLLATION,@@session.sql_mode,k.WORD FROM information_schema.SCHEMATA s ' +
    'JOIN information_schema.TABLES t ON t.TABLE_SCHEMA=s.SCHEMA_NAME ' +
    'LEFT JOIN ' + keywordSource + ' k ON k.WORD IN (' + markers + ')' + (mysql ? ' AND k.RESERVED=1 ' : ' ') +
    'WHERE BINARY s.SCHEMA_NAME=BINARY ? AND BINARY t.TABLE_NAME=BINARY ?';
  let rows;
  try { ({ rows } = await query(sql, [...names, loaded.object.schema, table.name])); }
  catch { return original; } // e.g. servers without KEYWORDS still provide SHOW CREATE.
  if (!rows.length) return original;
  const [engine, charset, collation, tableCollation, mode] = rows[0];
  if (typeof mode !== 'string' || /\b(?:ORACLE|ANSI)\b/i.test(mode)) return original;
  const mysqlIgnoreSpace = mysql && /\bIGNORE_SPACE\b/i.test(mode);
  const [tableEngine, tableCharset, explicitCollation] = table.options;
  const same = (a, b) => typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase();
  if (tableEngine && (!same(tableEngine, engine) || !same(tableCharset, charset) ||
      !same(tableCollation, collation) || explicitCollation && !same(explicitCollation, collation))) return original;
  if (table.columns.some(column => column.collation && !same(column.collation, tableCollation) ||
      column.charset && (!same(column.charset, charset) || !column.collation))) return original;
  const keywords = new Set(rows.map(row => row[5]));
  function identifier(name) {
    const upper = name.toUpperCase();
    if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) && !(mysqlIgnoreSpace && mysqlSpaceSensitive.has(upper)) &&
        (!keywords.has(upper) || !mysql && mariaNonReserved.has(upper))) return name;
    return '`' + name.replaceAll('`', '``') + '`';
  }
  const columns = table.columns.map(column => ({ ...column, label: identifier(column.name) }));
  const nameWidth = Math.max(...columns.map(column => column.label.length));
  const typeWidth = Math.max(...columns.map(column => column.type.length));
  const lines = columns.map(({ name, label, type, suffix }) => {
    const definition = '    ' + label.padEnd(nameWidth) + ' ' + (suffix ? type.padEnd(typeWidth) + ' ' + suffix : type);
    return name === table.primary ? definition + '\n        primary key' : definition;
  });
  return header + 'create table ' + identifier(table.name) + '\n(\n' + lines.join(',\n') + '\n);\n\n';
}

module.exports = { renderManagedTable };
