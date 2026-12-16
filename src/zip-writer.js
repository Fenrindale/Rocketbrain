'use strict';

// Writes ZIP archives in memory: result workbooks, exported settings and collected logs. Entries carry a fixed date, so equal contents
// give equal bytes.

const { deflateRawSync } = require('node:zlib');

const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
  return value;
});

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** parts: entry name (with "/") to its text or bytes. */
function zipArchive(parts) {
  const local = [], directory = [], entries = Object.entries(parts);
  let offset = 0;
  if (entries.length > 0xfffe) throw Error('A ZIP archive can hold 65,534 files at most.');
  for (const [name, content] of entries) {
    const filename = Buffer.from(name, 'utf8');
    const source = typeof content === 'string' ? Buffer.from(content, 'utf8') : Buffer.from(content), compressed = deflateRawSync(source);
    const header = Buffer.alloc(30), entry = Buffer.alloc(46);
    header.writeUInt32LE(0x04034b50);
    header.writeUInt16LE(20, 4);
    // Bit 11 says that the name is written in UTF-8.
    if (filename.length !== name.length) header.writeUInt16LE(0x0800, 6);
    header.writeUInt16LE(8, 8);
    header.writeUInt16LE(33, 12);
    header.writeUInt32LE(crc32(source), 14);
    header.writeUInt32LE(compressed.length, 18);
    header.writeUInt32LE(source.length, 22);
    header.writeUInt16LE(filename.length, 26);
    entry.writeUInt32LE(0x02014b50);
    entry.writeUInt16LE(20, 4);
    header.copy(entry, 6, 4, 28);
    entry.writeUInt32LE(offset, 42);
    local.push(header, filename, compressed);
    directory.push(entry, filename);
    offset += header.length + filename.length + compressed.length;
  }
  const central = Buffer.concat(directory), trailer = Buffer.alloc(22);
  trailer.writeUInt32LE(0x06054b50);
  trailer.writeUInt16LE(entries.length, 8);
  trailer.writeUInt16LE(entries.length, 10);
  trailer.writeUInt32LE(central.length, 12);
  trailer.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, central, trailer]);
}

module.exports = { zipArchive };
