'use strict';

// Looks for a text in the archives of the libraries (docs/desktop-05850-search-scopes.md). It runs in a thread of its own: the
// sources of a JDK alone are more than 200 MB. src/java/library-texts.js starts it and ends it when nobody waits any more.
const fs = require('node:fs');
const zlib = require('node:zlib');
const { isMainThread, parentPort, workerData } = require('node:worker_threads');

const END = 0x06054b50, ENTRY = 0x02014b50, LOCAL = 0x04034b50, TAIL = 65_557, MOST_ENTRY = 8 * 1024 * 1024, MOST_ARCHIVE = 1024 * 1024 * 1024;
// What is no text: the classes themselves, archives in archives, pictures, fonts, programs and signatures.
const NO_TEXT = /\.(?:class|jar|war|ear|zip|gz|png|gif|jpe?g|ico|icns|bmp|webp|ttf|otf|woff2?|eot|so|dll|dylib|jnilib|exe|bin|dat|der|cer|jks|p12|rsa|dsa|ec|pdf|wasm|sjsir|tasty|kotlin_module|kotlin_builtins|kjsm|knm)$/iu;

/** The entries of an archive: [{ name, method, size, packed, at }]. Folders, and what is too large or locked, are left out. */
function entriesOf(bytes) {
  let end = bytes.length - 22; const least = Math.max(0, bytes.length - TAIL);
  while (end >= least && bytes.readUInt32LE(end) !== END) end--;
  if (end < least) return [];
  const found = [], start = bytes.readUInt32LE(end + 16);
  for (let at = start; at + 46 <= bytes.length && bytes.readUInt32LE(at) === ENTRY;) {
    const flags = bytes.readUInt16LE(at + 8), method = bytes.readUInt16LE(at + 10), packed = bytes.readUInt32LE(at + 20), size = bytes.readUInt32LE(at + 24), length = bytes.readUInt16LE(at + 28);
    const name = bytes.toString('utf8', at + 46, at + 46 + length), place = bytes.readUInt32LE(at + 42);
    if (!name.endsWith('/') && !(flags & 1) && (method === 0 || method === 8) && size <= MOST_ENTRY) found.push({ name, method, size, packed, at: place });
    at += 46 + length + bytes.readUInt16LE(at + 30) + bytes.readUInt16LE(at + 32);
  }
  return found;
}
/** The bytes of an entry, undefined if the archive is broken there. */
function bytesOf(archive, { method, size, packed, at }) {
  if (at + 30 > archive.length || archive.readUInt32LE(at) !== LOCAL) return undefined;
  const start = at + 30 + archive.readUInt16LE(at + 26) + archive.readUInt16LE(at + 28), own = archive.subarray(start, start + packed);
  try { return method === 0 ? own : zlib.inflateRawSync(own, { maxOutputLength: Math.max(1, size) }); } catch { return undefined; }
}
function readArchive(file) {
  if (fs.statSync(file).size > MOST_ARCHIVE) throw Error('This archive is too large to be searched.');
  return fs.readFileSync(file);
}
/** The text of one entry of an archive, undefined if it isn't there or no text. */
function textIn(file, name) {
  const archive = readArchive(file), entry = entriesOf(archive).find(item => item.name === name), bytes = entry && bytesOf(archive, entry);
  return bytes && !bytes.subarray(0, 8000).includes(0) ? bytes.toString('utf8').replace(/^\ufeff/u, '') : undefined;
}

const escaped = text => text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
/** The expression for what the window asks. A line of the pattern matches the end of line of any system. */
function expressionOf({ text, regex, words, matchCase }) {
  const own = (regex ? text : escaped(text)).replace(/\r?\n/gu, '\\r?\\n'), wall = '[\\p{L}\\p{N}_]';
  return new RegExp(words ? `(?<!${wall})(?:${own})(?!${wall})` : own, `gmu${matchCase ? '' : 'i'}`);
}
const maskOf = names => names?.length ? new RegExp(`^(?:${names.map(name => escaped(name).replaceAll('\\*', '.*').replaceAll('\\?', '.')).join('|')})$`, 'iu') : undefined;

/** The places in a text: lines and columns from 1, with the line they stand in, cut where it is long. */
function placesIn(text, expression, most) {
  const found = []; let line = 1, start = 0; expression.lastIndex = 0;
  for (let match = expression.exec(text); match && found.length < most; match = expression.exec(text)) {
    if (!match[0]) { expression.lastIndex++; if (expression.lastIndex > text.length) break; continue; }
    for (let at = text.indexOf('\n', start); at >= 0 && at < match.index; at = text.indexOf('\n', start)) { line++; start = at + 1; }
    const end = match.index + match[0].length; let endLine = line, endStart = start;
    for (let at = text.indexOf('\n', match.index); at >= 0 && at < end; at = text.indexOf('\n', at + 1)) { endLine++; endStart = at + 1; }
    const stop = text.indexOf('\n', start), own = text.slice(start, stop < 0 ? text.length : stop).replace(/\r$/u, ''), from = match.index - start, cut = from > 600 ? from - 500 : 0;
    found.push({ line, column: from + 1, endLine, endColumn: end - endStart + 1, text: own.slice(cut, cut + 2000), from: from - cut, to: Math.min(own.length, endLine > line ? own.length : end - start) - cut });
  }
  return found;
}

/** Searches the archives in their order: { places: [{ archive, entry, … }], more }. */
function search({ archives, include, exclude, limit, ...query }, tell = () => {}) {
  const expression = expressionOf(query), wanted = maskOf(include), left = maskOf(exclude), places = [];
  // Most entries don't hold the text: their bytes tell it without a string being made of them. Only the case has to be the same.
  const needle = query.matchCase && !query.regex && !/[\r\n]/u.test(query.text) ? Buffer.from(query.text) : undefined;
  for (const [index, file] of archives.entries()) {
    let archive, entries; try { archive = readArchive(file); entries = entriesOf(archive); } catch { continue; }
    for (const entry of entries) {
      const name = entry.name.slice(entry.name.lastIndexOf('/') + 1); if (NO_TEXT.test(name) || wanted && !wanted.test(name) || left?.test(name)) continue;
      const bytes = bytesOf(archive, entry); if (!bytes || needle && !bytes.includes(needle) || bytes.subarray(0, 8000).includes(0)) continue;
      const text = bytes.toString('utf8').replace(/^\ufeff/u, '');
      for (const place of placesIn(text, expression, limit + 1 - places.length)) places.push({ archive: index, entry: entry.name, ...place });
      if (places.length > limit) return { places: places.slice(0, limit), more: true };
    }
    tell(index + 1);
  }
  return { places, more: false };
}

if (!isMainThread && workerData?.librarySearch) {
  try { parentPort.postMessage({ answer: search(workerData.librarySearch) }); } catch (error) { parentPort.postMessage({ error: error.message }); }
}

module.exports = { entriesOf, expressionOf, placesIn, search, textIn };
