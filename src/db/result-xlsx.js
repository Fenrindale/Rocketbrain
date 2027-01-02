'use strict';

const { zipArchive, zipWriter } = require('../zip-writer');

const workbookNamespace = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const relationshipNamespace = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const packageNamespace = 'http://schemas.openxmlformats.org/package/2006/relationships';
const worksheetLimit = 20 * 1024 * 1024;
// What a worksheet has room for.
const MOST_ROWS = 1048576, MOST_COLUMNS = 16384;
const packageParts = {
  '[Content_Types].xml': `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`,
  '_rels/.rels': `<Relationships xmlns="${packageNamespace}"><Relationship Id="rId1" Type="${relationshipNamespace}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
  'xl/workbook.xml': `<workbook xmlns="${workbookNamespace}" xmlns:r="${relationshipNamespace}"><sheets><sheet name="Result 1" sheetId="1" r:id="rId1"/></sheets></workbook>`,
  'xl/_rels/workbook.xml.rels': `<Relationships xmlns="${packageNamespace}"><Relationship Id="rId1" Type="${relationshipNamespace}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`
};
const SHEET = 'xl/worksheets/sheet1.xml', QUERY_SHEET = 'xl/worksheets/sheet2.xml', SHEET_START = `<worksheet xmlns="${workbookNamespace}"><sheetData>`, SHEET_END = '</sheetData></worksheet>';
/** The parts of a workbook with a second sheet, which holds the statement. */
const withQuery = Object.fromEntries(Object.entries(packageParts).map(([name, content]) => [name, content
  .replace(/<Override PartName="\/xl\/worksheets\/sheet1\.xml"[^>]*\/>/u, part => part + part.replace('sheet1', 'sheet2'))
  .replace('</sheets>', '<sheet name="Query" sheetId="2" r:id="rId2"/></sheets>')
  .replace(/<Relationship Id="rId1" Type="[^"]*\/worksheet"[^>]*\/>/u, part => part + part.replace('rId1', 'rId2').replace('sheet1', 'sheet2'))]));
/** A statement as the texts of cells, one below the other: a cell has room for 32,767 characters and 253 line breaks. */
function queryCells(query) {
  const found = [], text = query.replace(/\r\n?/gu, '\n').replace(/[\ud800-\udfff]/gu, '\ufffd');
  let kept = [], size = 0;
  const end = () => { if (kept.length) found.push(kept.join('\n')); kept = []; size = 0; };
  for (const line of text.split('\n')) for (let at = 0; at === 0 || at < line.length; at += 30000) {
    const part = line.slice(at, at + 30000);
    if (kept.length >= 250 || size + part.length > 32000) end();
    kept.push(part); size += part.length + 1;
  }
  end();
  return found;
}
function xmlString(value) {
  if (value.length > 32767 || (value.match(/\n/g)?.length || 0) > 253) {
    throw Error('A result value exceeds the Excel text cell limit. Export JSON to preserve the full value.');
  }
  if (/[\ud800-\udfff]/u.test(value)) throw Error('A result value contains invalid Unicode. Export JSON to preserve its escaped representation.');
  return value.replace(/_x[\da-fA-F]{4}_|[\x00-\x08\x0b-\x1f\ufffe\uffff]/g, token =>
    token.length > 1 ? '_x005F_' + token.slice(1) : '_x' + token.charCodeAt(0).toString(16).padStart(4, '0').toUpperCase() + '_')
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function columnAddress(index) {
  let value = '';
  for (let n = index + 1; n; n = Math.floor((n - 1) / 26)) value = String.fromCharCode(65 + ((n - 1) % 26)) + value;
  return value;
}

function cell(address, value) {
  if (value === null) return '';
  if (typeof value === 'boolean') return `<c r="${address}" t="b"><v>${value ? '1' : '0'}</v></c>`;
  // Exact DB numbers received as strings stay strings. JS numbers stay numeric
  // only if Excel's precision and range preserve the displayed value.
  if (typeof value === 'number' && !Object.is(value, -0) && Number(value.toPrecision(15)) === value &&
      Math.abs(value) <= 9.99999999999999e307 && (value === 0 || Math.abs(value) >= 2.2251e-308)) {
    return `<c r="${address}"><v>${value}</v></c>`;
  }
  const encoded = xmlString(Object.is(value, -0) ? '-0' : String(value));
  return `<c r="${address}" t="inlineStr"><is><t xml:space="preserve">${encoded}</t></is></c>`;
}

const rowXml = (values, number, addresses) => `<row r="${number}">${values.map((value, col) => cell(addresses[col] + number, value)).join('')}</row>`;

function workbook(columns, rows) {
  if (columns.length > MOST_COLUMNS || rows.length >= MOST_ROWS) throw Error('This result exceeds the Excel worksheet dimensions.');
  const addresses = columns.map((_, index) => columnAddress(index));
  const worksheet = [];
  let bytes = 0;
  for (const [index, row] of [columns, ...rows].entries()) {
    const xml = rowXml(row, index + 1, addresses);
    bytes += Buffer.byteLength(xml);
    if (bytes > worksheetLimit) throw Error('This result exceeds the 20 MiB Excel worksheet limit. Export a smaller page.');
    worksheet.push(xml);
  }
  return zipArchive({ ...packageParts, [SHEET]: SHEET_START + worksheet.join('') + SHEET_END });
}

/**
 * The same workbook in parts, for more rows than are kept in memory. `write(bytes)` is awaited. `push(columns, rows)` takes the rows as they
 * are read, `end()` finishes the file and `stop()` gives it up. `query`: the statement, which gets a sheet of its own. Transposed rows are columns, of which a worksheet has far fewer.
 */
function workbookWriter(write, { transpose = false, query } = {}) {
  const archive = zipWriter(write), kept = [];
  let names, addresses, count = 0;
  async function start(width) {
    if (width > MOST_COLUMNS) throw Error(`An Excel worksheet has ${MOST_COLUMNS.toLocaleString('en-US')} columns at most.`);
    addresses = Array.from({ length: width }, (_, index) => columnAddress(index));
    for (const [name, content] of Object.entries(query ? withQuery : packageParts)) { await archive.open(name); await archive.push(content); }
    await archive.open(SHEET);
    await archive.push(SHEET_START);
  }
  async function add(rows) {
    if (count + rows.length > MOST_ROWS) throw Error(`An Excel worksheet has ${MOST_ROWS.toLocaleString('en-US')} rows at most, with the one for the names of the columns. Export fewer rows or choose another format.`);
    for (let at = 0; at < rows.length; at += 500) await archive.push(rows.slice(at, at + 500).map(row => rowXml(row, ++count, addresses)).join(''));
  }
  return {
    async push(columns, rows) {
      const first = !names;
      names = columns;
      if (transpose) {
        if (kept.length + rows.length >= MOST_COLUMNS) throw Error(`An Excel worksheet has ${MOST_COLUMNS.toLocaleString('en-US')} columns at most, so no more than ${(MOST_COLUMNS - 1).toLocaleString('en-US')} rows can be transposed.`);
        for (const row of rows) kept.push(row);
        return;
      }
      if (first) { await start(names.length); await add([names]); }
      await add(rows);
    },
    async end() {
      if (transpose) {
        await start(kept.length + 1);
        await add([['Column', ...kept.map((_row, at) => `Value (${at + 1})`)]]);
        for (const [at, name] of (names ?? []).entries()) await add([[name, ...kept.map(row => row[at])]]);
      } else if (!names) await start(0);
      await archive.push(SHEET_END);
      if (query) { await archive.open(QUERY_SHEET); await archive.push(SHEET_START + queryCells(query).map((text, at) => rowXml([text], at + 1, ['A'])).join('') + SHEET_END); }
      await archive.end();
    },
    stop: archive.stop
  };
}

module.exports = { workbook, workbookWriter };
