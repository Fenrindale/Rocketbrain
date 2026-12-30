'use strict';

// The named formats of delimited text (Settings | Database | CSV Formats): how a row is written and read. What each choice does was looked at
// in the original (docs/desktop-05560-csv-formats.md). desktop/workbench/rocketbrainCsvFormats.ts writes the preview of the settings by the same
// rules; test/csv-formats.test.js holds the two against each other.
const SETTING = 'rocketbrain.database.csvFormats', LIMITS = { formats: 100, name: 100, sign: 20, quotes: 10 };

const usualQuotes = () => [{ left: '"', right: '"', escape: '' }, { left: "'", right: "'", escape: '' }];
/** `nullText` is undefined where null has no text of its own (Undefined). `escape` is what stands before a quote inside of quotes, empty where the quote is doubled. */
const usualRecord = valueSeparator => ({ valueSeparator, rowSeparator: '\n', nullText: '', prefix: '', suffix: '', quotes: usualQuotes(), quoteValues: 'needed', trim: false });
const STANDARD = [['csv', 'CSV', ','], ['tsv', 'TSV', '\t'], ['pipe', 'Pipe-separated', '|'], ['semicolon', 'Semicolon-separated', ';']].map(([id, name, separator]) => ({ id, name, ...usualRecord(separator) }));

const isSign = value => typeof value === 'string' && value.length > 0 && value.length <= LIMITS.sign, isText = value => typeof value === 'string' && value.length <= LIMITS.name && !value.includes('\0');
function recordOf(value, usual) {
  const quotes = Array.isArray(value?.quotes) ? value.quotes.slice(0, LIMITS.quotes).filter(quote => isSign(quote?.left) && isSign(quote?.right)).map(({ left, right, escape }) => ({ left, right, escape: isSign(escape) ? escape : '' })) : usual.quotes;
  return { valueSeparator: isSign(value?.valueSeparator) ? value.valueSeparator : usual.valueSeparator, rowSeparator: isSign(value?.rowSeparator) ? value.rowSeparator : usual.rowSeparator,
    nullText: value?.nullText === null ? undefined : isText(value?.nullText) ? value.nullText : usual.nullText, prefix: isText(value?.prefix) ? value.prefix : '', suffix: isText(value?.suffix) ? value.suffix : '',
    quotes, quoteValues: ['always', 'never'].includes(value?.quoteValues) ? value.quoteValues : 'needed', trim: value?.trim === true };
}

/** The formats that a setting holds. One without any that can be used gives the four that are there at first. */
function readFormats(value) {
  const ids = new Set(), formats = (Array.isArray(value) ? value : []).slice(0, LIMITS.formats).flatMap(item => {
    const standard = STANDARD.find(({ id }) => id === item?.id), name = isText(item?.name) ? item.name.trim() : '';
    if (!name || ids.has(item.id) || !standard && !/^format-[a-z0-9]{1,40}$/u.test(item.id)) return [];
    ids.add(item.id);
    const record = recordOf(item, standard ?? STANDARD[0]);
    return [{ id: item.id, name, ...record, ...(item.header && typeof item.header === 'object' && { header: recordOf(item.header, record) }), ...(item.rowHeader === true && { rowHeader: true }) }];
  });
  return formats.length ? formats : STANDARD;
}
const formatsOf = vscode => readFormats(vscode?.workspace?.getConfiguration?.('rocketbrain.database')?.get?.('csvFormats'));

const plain = JSON.stringify(STANDARD.map(({ id, name: _name, ...record }) => [id, record]));
/** One of the four as it is at first, whatever it is called. */
const isUsual = ({ id, name: _name, ...record }) => JSON.parse(plain).some(([known, usual]) => known === id && JSON.stringify(usual) === JSON.stringify(record));
const extensionOf = ({ valueSeparator }) => valueSeparator === ',' ? 'csv' : valueSeparator === '\t' ? 'tsv' : 'txt';

/** One value as it stands in a row. `text` is null for null. */
function fieldText(text, record) {
  if (text === null) return record.nullText ?? '';
  const value = record.trim ? text.trim() : text, [quote] = record.quotes;
  if (!quote || record.quoteValues === 'never') return value;
  const signs = [record.valueSeparator, record.rowSeparator, quote.left, quote.right, '\n', '\r'];
  // An empty text is told from null by its quotes, and so is a text that reads like null.
  if (record.quoteValues !== 'always' && value !== record.nullText && !signs.some(sign => value.includes(sign))) return value;
  let inside = value;
  for (const sign of new Set([quote.right, quote.left])) inside = inside.split(sign).join((quote.escape || sign) + sign);
  return quote.left + inside + quote.right;
}
const rowText = (cells, record) => record.prefix + cells.map(cell => fieldText(cell, record)).join(record.valueSeparator) + record.suffix + record.rowSeparator;

/**
 * Reads text of a format in parts. `push(text)` and at last `end()` give the rows; what reads like null and has no quotes is null.
 * The first row is read by the rules of the header where the format has some.
 */
function formatReader(format) {
  const rules = record => {
    // A line may end in any of the three ways while the separator is Newline.
    const lines = record.rowSeparator === '\n' ? ['\r\n', '\n', '\r'] : [record.rowSeparator];
    const quotes = record.quotes.map(quote => ({ ...quote, doubled: [...new Set([quote.right, quote.left])].map(sign => ({ sign, text: (quote.escape || sign) + sign })) }));
    const signs = [...lines, record.valueSeparator, record.prefix, record.suffix, ...quotes.flatMap(({ left, right, doubled }) => [left, right, ...doubled.map(({ text }) => text)])].filter(Boolean);
    // Whatever begins none of the signs is taken in one go.
    const firsts = [...new Set(signs.map(sign => sign[0]))].map(sign => '\\u' + sign.charCodeAt(0).toString(16).padStart(4, '0')).join('');
    return { ...record, lines, quotes, longest: Math.max(...signs.map(sign => sign.length)) + record.suffix.length + 2, others: new RegExp(`[^${firsts}]+`, 'y') };
  };
  const body = rules(format), head = format.header ? rules(format.header) : body;
  let text = '', now = head, row = [], cell = '', inside, isQuoted = false, isClosed = false, isBegun = false, isStart = true, isPadded = false, rows = [];
  const put = () => {
    const value = isQuoted || !now.trim ? cell : cell.trim();
    if (!isQuoted && /^[ \t]|[ \t]$/u.test(cell)) isPadded = true;
    row.push(!isQuoted && value === now.nullText ? null : value); cell = ''; inside = undefined; isQuoted = isClosed = false;
  };
  const close = () => { put(); rows.push(row); row = []; isBegun = false; isStart = true; now = body; };
  const read = isEnd => {
    let at = 0;
    const has = sign => sign !== '' && text.startsWith(sign, at), far = () => isEnd ? text.length : text.length - now.longest;
    while (at < text.length && (isEnd || at <= far())) {
      if (inside) {
        const doubled = inside.doubled.find(one => has(one.text));
        if (doubled) { cell += doubled.sign; at += doubled.text.length; }
        else if (has(inside.right)) { at += inside.right.length; inside = undefined; isClosed = true; }
        else { now.others.lastIndex = at; const run = now.others.exec(text)?.[0] ?? text[at]; cell += run; at += run.length; }
        continue;
      }
      const line = now.lines.find(has);
      // An empty line is no row.
      if (line) { at += line.length; if (isBegun) close(); continue; }
      if (isStart) { isStart = false; isBegun = true; if (has(now.prefix)) { at += now.prefix.length; continue; } }
      if (has(now.suffix)) { const behind = at + now.suffix.length; if (behind >= text.length || now.lines.some(sign => text.startsWith(sign, behind))) { at = behind; continue; } }
      if (has(now.valueSeparator)) { at += now.valueSeparator.length; put(); continue; }
      const quote = !isClosed && (now.trim ? cell.trim() === '' : cell === '') && now.quotes.find(one => has(one.left));
      if (quote) { at += quote.left.length; cell = ''; inside = quote; isQuoted = true; continue; }
      now.others.lastIndex = at; const run = now.others.exec(text)?.[0] ?? text[at]; at += run.length;
      // What stands behind the second quote belongs to nothing.
      if (!isClosed) cell += run;
    }
    text = text.slice(at); const made = rows; rows = []; return made;
  };
  return { get padded() { return isPadded; }, push(part) { text += part; return read(false); }, end() { const made = read(true); if (isBegun) { close(); made.push(...rows); rows = []; } return made; } };
}

module.exports = { SETTING, STANDARD, extensionOf, fieldText, formatReader, formatsOf, isUsual, readFormats, rowText };
