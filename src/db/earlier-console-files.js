'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');

/**
 * Versions before 0.310.0 kept the console files of PostgreSQL, SQL Server, Oracle, ClickHouse and custom JDBC sources in a
 * directory for each engine. Moves them to the directory all sources share. A name that is taken there gets a number.
 */
async function moveEarlierConsoles(storageDirectory, managed) {
  const root = path.join(storageDirectory, 'provider-query-consoles');
  const directories = async at => (await fs.readdir(at, { withFileTypes: true }).catch(() => [])).filter(item => item.isDirectory() && !item.isSymbolicLink());
  let moved = 0;
  for (const engine of await directories(root)) for (const source of await directories(path.join(root, engine.name))) {
    const from = path.join(root, engine.name, source.name);
    try { managed.profileDirectory(source.name); } catch { continue; }
    for (const entry of await fs.readdir(from, { withFileTypes: true })) {
      if (!entry.isFile() || !/\.sql$/iu.test(entry.name)) continue;
      const to = await managed.ensureProfileDirectory(source.name), stem = entry.name.slice(0, -4);
      for (let index = 0; index < 1000; index++) {
        try { await fs.copyFile(path.join(from, entry.name), path.join(to, index ? `${stem}_${index}.sql` : entry.name), fs.constants.COPYFILE_EXCL); }
        catch (error) { if (error.code === 'EEXIST') continue; throw error; }
        await fs.unlink(path.join(from, entry.name)); moved++; break;
      }
    }
    // Only directories that are empty now go.
    await fs.rmdir(from).catch(() => {});
  }
  if (moved) { for (const engine of await directories(root)) await fs.rmdir(path.join(root, engine.name)).catch(() => {}); await fs.rmdir(root).catch(() => {}); }
  return moved;
}

module.exports = { moveEarlierConsoles };
