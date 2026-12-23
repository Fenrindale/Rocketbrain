'use strict';

// Writes ZIP archives: exported settings and collected logs in memory, result workbooks also in parts. Entries carry a fixed date, so
// equal contents give equal bytes.

const { createDeflateRaw, deflateRawSync } = require('node:zlib');

// What the 32 bits of an offset or a size can say.
const LARGEST = 0xffffffff;

const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
  return value;
});

/** The checksum of `bytes`, or with `before` of what that was the checksum of and `bytes`. */
function crc32(bytes, before = 0) {
  let crc = before ^ 0xffffffff;
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** What stands before the contents of an entry. */
function entryHeader(name, { streamed = false, crc = 0, packed = 0, size = 0 } = {}) {
  const filename = Buffer.from(name, 'utf8'), header = Buffer.alloc(30);
  header.writeUInt32LE(0x04034b50);
  header.writeUInt16LE(20, 4);
  // Bit 11 says that the name is written in UTF-8, bit 3 that the checksum and the sizes stand behind the contents.
  header.writeUInt16LE((filename.length !== name.length ? 0x0800 : 0) | (streamed ? 8 : 0), 6);
  header.writeUInt16LE(8, 8);
  header.writeUInt16LE(33, 12);
  header.writeUInt32LE(crc, 14);
  header.writeUInt32LE(packed, 18);
  header.writeUInt32LE(size, 22);
  header.writeUInt16LE(filename.length, 26);
  return Buffer.concat([header, filename]);
}
/** The line of the directory for an entry with that header. */
function directoryEntry(header, offset) {
  const entry = Buffer.alloc(46);
  entry.writeUInt32LE(0x02014b50);
  entry.writeUInt16LE(20, 4);
  header.copy(entry, 6, 4, 28);
  entry.writeUInt32LE(offset, 42);
  return Buffer.concat([entry, header.subarray(30)]);
}
/** The directory, which ends an archive. */
function directoryOf(entries, offset) {
  const central = Buffer.concat(entries), trailer = Buffer.alloc(22);
  trailer.writeUInt32LE(0x06054b50);
  trailer.writeUInt16LE(entries.length, 8);
  trailer.writeUInt16LE(entries.length, 10);
  trailer.writeUInt32LE(central.length, 12);
  trailer.writeUInt32LE(offset, 16);
  return Buffer.concat([central, trailer]);
}

/** parts: entry name (with "/") to its text or bytes. */
function zipArchive(parts) {
  const local = [], directory = [], entries = Object.entries(parts);
  let offset = 0;
  if (entries.length > 0xfffe) throw Error('A ZIP archive can hold 65,534 files at most.');
  for (const [name, content] of entries) {
    const source = typeof content === 'string' ? Buffer.from(content, 'utf8') : Buffer.from(content), compressed = deflateRawSync(source);
    const header = entryHeader(name, { crc: crc32(source), packed: compressed.length, size: source.length });
    local.push(header, compressed);
    directory.push(directoryEntry(header, offset));
    offset += header.length + compressed.length;
  }
  return Buffer.concat([...local, directoryOf(directory, offset)]);
}

/**
 * The same archive in parts, for contents that are too large to be kept in memory. `write(bytes)` is awaited, so a slow file holds the
 * work back. `open(name)` begins an entry and closes the one before it, `push(text)` adds to it, `end()` finishes the archive and `stop()`
 * gives it up.
 */
function zipWriter(write) {
  const directory = [];
  let offset = 0, entry;
  const put = async bytes => {
    if (offset + bytes.length > LARGEST) throw Error('The file would be larger than 4 GiB.');
    offset += bytes.length;
    await write(bytes);
  };
  const packed = async () => { for (const bytes of entry.waiting.splice(0)) { entry.packed += bytes.length; await put(bytes); } };
  async function close() {
    if (!entry) return;
    entry.deflate.end();
    await entry.ended;
    await packed();
    const header = entryHeader(entry.name, { ...entry, streamed: true }), behind = Buffer.alloc(16);
    behind.writeUInt32LE(0x08074b50);
    header.copy(behind, 4, 14, 26);
    await put(behind);
    directory.push(directoryEntry(header, entry.offset));
    entry = undefined;
  }
  async function open(name) {
    await close();
    const deflate = createDeflateRaw(), waiting = [];
    deflate.on('data', bytes => { waiting.push(bytes); });
    const ended = new Promise((resolve, reject) => { deflate.once('end', resolve); deflate.once('error', reject); });
    ended.catch(() => {});
    entry = { name, offset, deflate, waiting, ended, crc: 0, packed: 0, size: 0 };
    await put(entryHeader(name, { streamed: true }));
  }
  async function push(text) {
    const bytes = Buffer.from(text, 'utf8');
    if (entry.size + bytes.length > LARGEST) throw Error('The file would be larger than 4 GiB.');
    entry.crc = crc32(bytes, entry.crc);
    entry.size += bytes.length;
    await new Promise((resolve, reject) => { entry.deflate.write(bytes, error => error ? reject(error) : resolve()); });
    await packed();
  }
  return { open, push, async end() { await close(); await put(directoryOf(directory, offset)); }, stop() { entry?.deflate.destroy(); } };
}

module.exports = { zipArchive, zipWriter };
