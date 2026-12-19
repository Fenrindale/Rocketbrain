'use strict';

// A new SQLite file for a data source whose file does not exist yet (docs/desktop-04130-sql-dialect-banner.md, "0.412.0 설치본에서
// 고친 것"). DataGrip 2026.3 suggests the path "new_file" in New > Data Source in Path, so the file may be one that is still to be
// made; its SQLite driver makes the file when it first connects. Rocketbrain reads SQLite files as read-only snapshots, so it
// writes an empty database itself, one page laid out as the SQLite file format describes, and only where nothing stands yet.
const fs = require('node:fs/promises');
const path = require('node:path');

const PAGE = 4096;

/** The bytes of an empty SQLite 3 database: the 100-byte file header and an empty sqlite_schema leaf page. */
function emptySqliteDatabase() {
  const page = Buffer.alloc(PAGE);
  page.write('SQLite format 3\0', 0, 'latin1');
  page.writeUInt16BE(PAGE, 16);
  page[18] = 1; page[19] = 1; // legacy journal mode for writing and reading
  page[21] = 64; page[22] = 32; page[23] = 32; // payload fractions the format fixes
  page.writeUInt32BE(1, 24); // file change counter
  page.writeUInt32BE(1, 28); // pages in the file
  page.writeUInt32BE(4, 44); // schema format
  page.writeUInt32BE(1, 56); // UTF-8 text
  page.writeUInt32BE(1, 92); // the page count above is valid for change 1
  page.writeUInt32BE(3046000, 96); // the SQLite version that wrote the file
  page[100] = 0x0d; // a table leaf page with no cells
  page.writeUInt16BE(PAGE, 105); // the cell content area starts at the end of the page
  return page;
}

/** Writes an empty database at `file` when nothing is there and its folder exists; true when it wrote one. */
async function createMissingSqliteFile(file) {
  if (typeof file !== 'string' || !path.isAbsolute(file)) return false;
  try { await fs.lstat(file); return false; } catch (error) { if (error.code !== 'ENOENT') throw error; }
  const folder = await fs.stat(path.dirname(file)).catch(() => undefined);
  if (!folder?.isDirectory()) return false;
  try { await fs.writeFile(file, emptySqliteDatabase(), { flag: 'wx' }); }
  catch (error) { if (error.code === 'EEXIST') return false; throw error; }
  return true;
}

module.exports = { emptySqliteDatabase, createMissingSqliteFile };
