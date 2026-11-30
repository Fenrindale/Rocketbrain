'use strict';

const names = token => token?.kind === 'word' || token?.kind === 'identifier';
const symbol = (token, value) => token?.kind === 'symbol' && token.value === value;
const word = (token, value) => token?.kind === 'word' && token.upper === value;
const sameName = (a, b) => typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase();

function topIndexes(tokens, start, end, predicate) {
  const result = [];
  for (let i = start; i < end; i++) {
    if (symbol(tokens[i], '(') && Number.isInteger(tokens[i].close) && tokens[i].close < end) i = tokens[i].close;
    else if (predicate(tokens[i])) result.push(i);
  }
  return result;
}

function insertTarget(tokens, catalog, options) {
  if (!catalog || !(options.catalogComplete || catalog.coverage?.columns === 'loaded' && catalog.coverage?.tables === 'loaded')) return;
  let at = 1;
  const modifiers = new Set();
  while (tokens[at]?.kind === 'word' && ['IGNORE', 'LOW_PRIORITY', 'HIGH_PRIORITY', 'DELAYED'].includes(tokens[at].upper)) {
    if (modifiers.has(tokens[at].upper)) return;
    modifiers.add(tokens[at++].upper);
  }
  if (word(tokens[at], 'INTO')) at++;
  const first = tokens[at++];
  if (!names(first)) return;
  let table = first.value;
  const equals = options.tableNameCaseSensitive === false ? sameName : (a, b) => a === b;
  if (symbol(tokens[at], '.')) {
    if (!names(tokens[at + 1]) || !equals(first.value, options.database || catalog.database)) return;
    table = tokens[at + 1].value;
    at += 2;
  }
  const [owner, duplicate] = (catalog.tables || []).filter(item => equals(item.name, table));
  if (duplicate || !owner || !owner.columns?.length || owner.columns.length > 2048) return;
  let columns;
  const explicit = symbol(tokens[at], '(');
  if (explicit) {
    const close = tokens[at].close;
    if (!Number.isInteger(close)) return;
    const cuts = [at, ...topIndexes(tokens, at + 1, close, token => symbol(token, ',')), close];
    columns = cuts.slice(1).map((end, index) => {
      const start = cuts[index] + 1;
      if (start + 1 !== end || !names(tokens[start])) return;
      const matches = owner.columns.filter(column => sameName(column.name, tokens[start].value));
      if (matches.length === 1) return matches[0];
    });
    if (columns.some(column => !column) || new Set(columns).size !== columns.length) return;
    at = close + 1;
  } else {
    const ordered = [...owner.columns].sort((a, b) => a.ordinal - b.ordinal);
    if (!ordered.every((column, index) => column.ordinal === index + 1 && typeof column.extra === 'string')) return;
    columns = ordered.filter(column => !/\bINVISIBLE\b/i.test(column.extra));
  }
  return { table, columns, explicit, source: at };
}

const generated = column => /\b(?:VIRTUAL|STORED|PERSISTENT)\s+GENERATED\b/i.test(column.extra || '');
const automatic = column => /\bauto_increment\b/i.test(column.extra || '');

module.exports = { insertTarget, generated, automatic };
