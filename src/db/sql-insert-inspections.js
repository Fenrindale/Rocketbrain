'use strict';

const { insertTarget, generated, automatic } = require('./sql-insert-target');

const word = (token, value) => token?.kind === 'word' && token.upper === value;
const symbol = (token, value) => token?.kind === 'symbol' && token.value === value;

function valueRows(tokens, first, end, maria, split) {
  const rows = [];
  for (let at = first; at < end;) {
    if (!maria && word(tokens[at], 'ROW')) at++;
    const close = tokens[at]?.close;
    if (!symbol(tokens[at], '(') || !Number.isInteger(close) || close >= end) return;
    const values = at + 1 === close ? [] : split(at + 1, close);
    if (values.some(([start, stop]) => start >= stop)) return;
    rows.push({ start: tokens[at].start, end: tokens[close].end, values });
    at = close + 1;
    if (symbol(tokens[at], ',') && at + 1 < end) {
      at++;
      continue;
    }
    const returning = at + 1 < end && maria && word(tokens[at], 'RETURNING');
    const upsert = at + 4 < end && ['ON', 'DUPLICATE', 'KEY', 'UPDATE'].every((key, index) => word(tokens[at + index], key));
    if (at === end || returning || upsert) return rows;
    return;
  }
}

function inspectInsertValues(tokens, end, catalog, options, split, issue) {
  if (!word(tokens[0], 'INSERT') || !Array.isArray(options.sqlMode)) return;
  const target = insertTarget(tokens, catalog, options);
  if (!target || !['VALUE', 'VALUES'].some(key => word(tokens[target.source], key))) return;
  const maria = options.dialect === 'mariadb';
  for (const row of valueRows(tokens, target.source + 1, end, maria, split) || []) {
    const { values } = row;
    if (!values.length && !target.explicit) continue;
    if (values.length !== target.columns.length) {
      issue('sql.insert.values.cardinality', 'VALUES row has ' + values.length + ' values for ' +
        target.columns.length + ' target columns.', row, 'error');
      continue;
    }
    for (const [index, [first, stop]] of values.entries()) {
      const column = target.columns[index];
      let start = first, finish = stop;
      while (symbol(tokens[start], '(') && tokens[start].close === finish - 1) {
        start++;
        finish--;
      }
      const single = start + 1 === finish;
      const isNull = single && word(tokens[start], 'NULL');
      const isDefault = first + 1 === stop && word(tokens[first], 'DEFAULT');
      const location = { start: tokens[first].start, end: tokens[stop - 1].end };
      if (generated(column)) {
        if (!isDefault && !(maria && isNull)) issue('sql.insert.generated',
          'Generated column ' + column.name + ' does not accept this explicit value.', location);
      } else if (isNull && column.nullable === false && typeof column.extra === 'string' &&
          !automatic(column) && !/^timestamp\b/i.test(column.type)) {
        issue('sql.insert.null.notNull', 'NULL is assigned to NOT NULL column ' + column.name + '.', location);
      }
    }
  }
}

module.exports = { inspectInsertValues, valueRows };
