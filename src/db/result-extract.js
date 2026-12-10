'use strict';

// Text extractors for copying a captured result to the clipboard. They are named after the rows of DataGrip's
// Data Extractors popup; the output format is Rocketbrain's own.
const extractors = new Map([
  ['csv', 'CSV'], ['tsv', 'TSV'], ['pipe', 'Pipe-separated'], ['semicolon', 'Semicolon-separated'],
  ['json', 'JSON'], ['markdown', 'Markdown']
]);
const delimiters = { csv: ',', tsv: '\t', pipe: '|', semicolon: ';' };

function cellText(value) {
  return value == null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value);
}

function delimited(result, delimiter) {
  const field = value => {
    const text = cellText(value);
    return /["\r\n]/u.test(text) || text.includes(delimiter) ? '"' + text.replaceAll('"', '""') + '"' : text;
  };
  return [result.columns, ...result.rows].map(row => row.map(field).join(delimiter)).join('\n');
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

function markdown(result) {
  const field = value => cellText(value).replaceAll('|', '\\|').replace(/\r\n|\r|\n/gu, '<br>');
  const line = values => '| ' + values.map(field).join(' | ') + ' |';
  return [line(result.columns), '| ' + result.columns.map(() => '---').join(' | ') + ' |', ...result.rows.map(line)].join('\n');
}

function createResultExtract(result, extractor) {
  if (!extractors.has(extractor)) throw Error('Choose a supported data extractor.');
  if (!Array.isArray(result?.columns) || !Array.isArray(result.rows)) throw Error('Select a completed result to copy.');
  if (extractor === 'json') return json(result);
  if (extractor === 'markdown') return markdown(result);
  return delimited(result, delimiters[extractor]);
}

module.exports = { createResultExtract, extractors };
