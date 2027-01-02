'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { parseDelimited, LIMITS: dsvLimits } = require('./grid-bulk');
const { inspectXlsx, sheetToImport, LIMITS: xlsxLimits } = require('./grid-xlsx');
const { renameOver } = require('../replace-file');

const fail = message => Object.assign(new Error(message), { code: 'ROCKETBRAIN_TABULAR_FILE' });
const hash = buffer => createHash('sha256').update(buffer).digest('hex');
const identity = stat => JSON.stringify([String(stat.dev), String(stat.ino), stat.size, stat.mtimeMs, stat.ctimeMs]);
const fileId = stat => JSON.stringify([String(stat.dev), String(stat.ino)]);
// Virus scanners and indexers put marks of their own on a file, which moves ctimeMs alone. Nothing of the file is lost then.
const version = stat => JSON.stringify([String(stat.dev), String(stat.ino), stat.size, stat.mtimeMs, stat.mode]);

function localPath(file) {
  if (typeof file !== 'string' || !path.isAbsolute(file) || file.startsWith('\\\\') || file.includes('\0')) {
    throw fail('Choose an ordinary local file.');
  }
  return file;
}

async function readBounded(file, maxBytes, fileSystem = fs) {
  localPath(file);
  for (let attempt = 0; attempt < 2; attempt++) {
    const before = await fileSystem.lstat(file);
    if (!before.isFile() || before.isSymbolicLink()) throw fail('Choose an ordinary file, not a symbolic link or directory.');
    if (before.size > maxBytes) throw fail(`The file exceeds the ${Math.floor(maxBytes / 1024 / 1024)} MiB table-view limit.`);
    const handle = await fileSystem.open(file, 'r');
    try {
      const observed = await handle.stat();
      if (!observed.isFile()) throw fail('The file changed while opening it. Open it again.');
      if (identity(observed) !== identity(before)) {
        // A rename can settle timestamps after lstat. Retry only the same file object.
        if (attempt === 0 && observed.ino && fileId(observed) === fileId(before)) continue;
        throw fail('The file changed while opening it. Open it again.');
      }
      const buffer = Buffer.alloc(maxBytes + 1);
      let position = 0;
      while (position < buffer.length) {
        const { bytesRead } = await handle.read(buffer, position, buffer.length - position, position);
        if (!bytesRead) break;
        position += bytesRead;
      }
      if (position > maxBytes) throw fail('The file grew beyond the bounded table-view limit.');
      const after = await handle.stat();
      if (identity(after) !== identity(observed)) {
        // What was read may be of two texts: the same file is read once more from its start.
        if (attempt === 0 && after.ino && fileId(after) === fileId(observed)) continue;
        throw fail('The file changed while reading it. Open it again.');
      }
      return { buffer: buffer.subarray(0, position), version: version(after), fileId: fileId(after),
        mode: after.mode, sha256: hash(buffer.subarray(0, position)) };
    } finally { await handle.close(); }
  }
}

function decodeUtf8(buffer) {
  try { return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(buffer); }
  catch { throw fail('Edit as Table supports valid UTF-8 CSV and TSV files only.'); }
}

function lineEnding(text) { return text.includes('\r\n') ? '\r\n' : text.includes('\n') ? '\n' : text.includes('\r') ? '\r' : '\n'; }
function hasUnpairedSurrogate(value) {
  for (let index = 0; index < value.length; index++) {
    const code = value.charCodeAt(index);
    if (code >= 0xd800 && code <= 0xdbff) {
      if (++index >= value.length || value.charCodeAt(index) < 0xdc00 || value.charCodeAt(index) > 0xdfff) return true;
    } else if (code >= 0xdc00 && code <= 0xdfff) return true;
  }
  return false;
}
function quoteCell(value, delimiter) {
  if (typeof value !== 'string' || value.includes('\0') || hasUnpairedSurrogate(value) ||
      Buffer.byteLength(value) > dsvLimits.cellBytes) {
    throw fail('A table cell must be valid Unicode text without NUL and no larger than 128 KiB.');
  }
  return value.includes('"') || value.includes(delimiter) || /[\r\n]/u.test(value)
    ? '"' + value.replaceAll('"', '""') + '"' : value;
}

function serializeDelimited(model) {
  const rows = model.hasHeader ? [model.headers, ...model.rows] : model.rows;
  const lines = rows.map(row => row.map(value => quoteCell(value, model.delimiter)).join(model.delimiter));
  const text = lines.join(model.eol) + (model.trailingNewline ? model.eol : '');
  const buffer = Buffer.from((model.bom ? '\uFEFF' : '') + text, 'utf8');
  if (buffer.length > dsvLimits.bytes) throw fail('The edited CSV/TSV exceeds the 1 MiB table-view limit.');
  return buffer;
}

async function openDelimited(file, { delimiter, hasHeader = true, fileSystem = fs } = {}) {
  if (![',', '\t'].includes(delimiter) || typeof hasHeader !== 'boolean') throw fail('Choose CSV or TSV and whether the first row contains column names.');
  const captured = await readBounded(file, dsvLimits.bytes, fileSystem);
  const text = decodeUtf8(captured.buffer);
  const parsed = parseDelimited(text, { delimiter, hasHeader });
  const model = {
    kind: 'dsv', file, delimiter, hasHeader, headers: parsed.headers ?? Array.from({ length: parsed.width }, (_, i) => `Column ${i + 1}`),
    rows: parsed.rows.map(row => [...row]), eol: lineEnding(text), trailingNewline: /(?:\r\n|\r|\n)$/u.test(text),
    bom: captured.buffer.subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf])),
    source: captured, dirty: false, readOnly: false, fileSystem
  };
  return model;
}

async function openXlsx(file, { sheetId, hasHeader = true, formulaPolicy = 'reject', fileSystem = fs } = {}) {
  const captured = await readBounded(file, xlsxLimits.fileBytes, fileSystem);
  const book = await inspectXlsx(captured.buffer);
  if (sheetId === undefined) return { kind: 'xlsx-sheets', file, sheets: book.sheets.map(({ id, name, state }) => ({ id, name, state })) };
  const parsed = sheetToImport(book, { sheetId, hasHeader, formulaPolicy, blankPolicy: 'empty' });
  return { kind: 'xlsx', file, sheetId, sheetName: parsed.sheetName, hasHeader,
    headers: parsed.headers ?? Array.from({ length: parsed.width }, (_, i) => `Column ${i + 1}`),
    rows: parsed.rows.map(row => [...row]), source: captured, dirty: false, readOnly: true };
}

function editCell(model, row, column, value) {
  if (model?.kind !== 'dsv' || model.readOnly) throw fail('This table view is read-only.');
  if (!Number.isSafeInteger(row) || row < 0 || row >= model.rows.length ||
      !Number.isSafeInteger(column) || column < 0 || column >= model.headers.length) {
    throw fail('Choose a visible table cell.');
  }
  quoteCell(value, model.delimiter);
  if (model.rows[row][column] !== value) { model.rows[row][column] = value; model.dirty = true; }
  return model.rows[row][column];
}

/** Puts an empty row at a place, and takes one away. Both answer the row that is in front then. */
function addRow(model, at = model.rows.length) {
  if (model?.kind !== 'dsv' || model.readOnly) throw fail('This table view is read-only.');
  if (!Number.isSafeInteger(at) || at < 0 || at > model.rows.length) throw fail('Choose a row of the table.');
  if (model.rows.length >= dsvLimits.rows) throw fail('The table has as many rows as the table view takes.');
  model.rows.splice(at, 0, model.headers.map(() => '')); model.dirty = true; return at;
}
function deleteRow(model, at) {
  if (model?.kind !== 'dsv' || model.readOnly) throw fail('This table view is read-only.');
  if (!Number.isSafeInteger(at) || at < 0 || at >= model.rows.length) throw fail('Choose a row of the table.');
  model.rows.splice(at, 1); model.dirty = true; return Math.max(0, Math.min(at, model.rows.length - 1));
}

/** A piece of a text as such a table. It is written back into the text (fragmentText) and never saved as a file. */
function readFragment(text, { name, delimiter, hasHeader = true, eol } = {}) {
  if (![',', '\t'].includes(delimiter) || typeof hasHeader !== 'boolean') throw fail('Choose CSV or TSV and whether the first row contains column names.');
  if (Buffer.byteLength(text) > dsvLimits.bytes) throw fail('The selected text exceeds the 1 MiB table-view limit.');
  const parsed = parseDelimited(text, { delimiter, hasHeader });
  return { kind: 'dsv', file: name, isFragment: true, delimiter, hasHeader, headers: parsed.headers ?? Array.from({ length: parsed.width }, (_, i) => `Column ${i + 1}`), rows: parsed.rows.map(row => [...row]),
    eol: /[\r\n]/u.test(text) ? lineEnding(text) : eol ?? '\n', trailingNewline: /(?:\r\n|\r|\n)$/u.test(text), bom: false, dirty: false, readOnly: false };
}
const fragmentText = model => serializeDelimited(model).toString('utf8');

async function saveDelimited(model) {
  if (model?.kind !== 'dsv' || model.readOnly) throw fail('Only editable CSV and TSV table views can be saved.');
  if (!model.dirty) return { state: 'unchanged', sha256: model.source.sha256 };
  const next = serializeDelimited(model), current = await readBounded(model.file, dsvLimits.bytes, model.fileSystem);
  if (current.sha256 !== model.source.sha256 || current.version !== model.source.version) {
    throw fail('The CSV/TSV file changed outside this table view. Reopen it before saving.');
  }
  const temporary = path.join(path.dirname(model.file), `.${path.basename(model.file)}.rocketbrain-${randomUUID()}.tmp`);
  let renamed = false, writtenFileId;
  try {
    const handle = await model.fileSystem.open(temporary, 'wx', model.source.mode & 0o777);
    try { await handle.writeFile(next); await handle.sync(); writtenFileId = fileId(await handle.stat()); }
    finally { await handle.close(); }
    const unchanged = async () => {
      const latest = await readBounded(model.file, dsvLimits.bytes, model.fileSystem);
      if (latest.sha256 !== model.source.sha256 || latest.version !== model.source.version) {
        throw fail('The CSV/TSV file changed before saving. Reopen it to keep the external edits.');
      }
    };
    await unchanged();
    await renameOver(temporary, model.file, { rename: (from, to) => model.fileSystem.rename(from, to), before: unchanged });
    renamed = true;
    const saved = await readBounded(model.file, dsvLimits.bytes, model.fileSystem);
    if (saved.fileId !== writtenFileId || saved.sha256 !== hash(next))
      throw fail('The file changed immediately after saving. Reopen it to inspect the result.');
    model.source = saved;
    model.dirty = false;
    return { state: 'saved', bytes: next.length, sha256: saved.sha256 };
  } finally {
    if (!renamed) await model.fileSystem.unlink(temporary).catch(error => {
      if (error?.code !== 'ENOENT') throw error;
    });
  }
}

module.exports = { addRow, deleteRow, fragmentText, readFragment, readBounded, openDelimited, openXlsx, editCell, saveDelimited, serializeDelimited,
  limits: { dsvBytes: dsvLimits.bytes, dsvRows: dsvLimits.rows, dsvColumns: dsvLimits.columns,
    xlsxBytes: xlsxLimits.fileBytes, xlsxRows: xlsxLimits.rows, xlsxColumns: xlsxLimits.columns } };
