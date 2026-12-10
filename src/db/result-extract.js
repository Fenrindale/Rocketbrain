'use strict';

// Text extractors for copying or exporting a captured result. They are named after the rows of DataGrip's
// Data Extractors popup and follow what its Export Data preview shows: delimited text has no header row
// unless one is asked for, and Markdown left-aligns its columns.
const extractors = new Map([
  ['csv', 'CSV'], ['tsv', 'TSV'], ['pipe', 'Pipe-separated'], ['semicolon', 'Semicolon-separated'],
  ['json', 'JSON'], ['markdown', 'Markdown']
]);
const delimiters = { csv: ',', tsv: '\t', pipe: '|', semicolon: ';' };

function cellText(value) {
  return value == null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value);
}

// The table a delimited extractor writes, as text cells. A transposed table has one line per column; its row
// header is the column name and its column header names each value.
function cells(result, { columnHeader = false, rowHeader = false, transpose = false } = {}) {
  const rows = result.rows.map(row => row.map(cellText));
  if (transpose) {
    const lines = result.columns.map((name, column) =>
      [...(rowHeader ? [cellText(name)] : []), ...rows.map(row => row[column])]);
    return columnHeader ? [[...(rowHeader ? ['Column'] : []), ...rows.map((row, index) => `Value (${index + 1})`)],
      ...lines] : lines;
  }
  const lines = rows.map((row, index) => rowHeader ? [String(index + 1), ...row] : row);
  return columnHeader ? [[...(rowHeader ? ['#'] : []), ...result.columns.map(cellText)], ...lines] : lines;
}

function delimited(result, delimiter, options) {
  const field = text => /["\r\n]/u.test(text) || text.includes(delimiter) ? '"' + text.replaceAll('"', '""') + '"' : text;
  return cells(result, options).map(row => row.map(field).join(delimiter)).join('\n');
}

// Repeated column names get a numbered suffix so every value keeps its own key.
function uniqueNames(columns) {
  const seen = new Map();
  return columns.map(name => {
    const count = (seen.get(name) || 0) + 1;
    seen.set(name, count);
    return count === 1 ? name : `${name}_${count}`;
  });
}

function json(result) {
  const names = uniqueNames(result.columns);
  return JSON.stringify(result.rows.map(row => Object.fromEntries(names.map((name, index) => [name, row[index] ?? null]))),
    null, 2);
}

function markdown(result, { transpose = false } = {}) {
  const field = value => cellText(value).replaceAll('|', '\\|').replace(/\r\n|\r|\n/gu, '<br>');
  const line = values => '| ' + values.map(field).join(' | ') + ' |';
  if (transpose) {
    const width = result.rows.length + 1;
    return ['|' + ' |'.repeat(width), '| ' + Array(width).fill(':-').join(' | ') + ' |',
      ...result.columns.map((name, column) => '| **' + field(name) + '** | ' +
        result.rows.map(row => field(row[column])).join(' | ') + (result.rows.length ? ' |' : '|'))].join('\n');
  }
  return [line(result.columns), '| ' + result.columns.map(() => ':---').join(' | ') + ' |', ...result.rows.map(line)].join('\n');
}

function createResultExtract(result, extractor, options = {}) {
  if (!extractors.has(extractor)) throw Error('Choose a supported data extractor.');
  if (!Array.isArray(result?.columns) || !Array.isArray(result.rows)) throw Error('Select a completed result to copy.');
  if (extractor === 'json') return json(result);
  if (extractor === 'markdown') return markdown(result, options);
  return delimited(result, delimiters[extractor], options);
}

module.exports = { createResultExtract, extractors };
