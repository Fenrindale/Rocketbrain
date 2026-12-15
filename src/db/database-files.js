'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');

// The kind of a database file, from its first bytes; a folder is an Apache Derby database when it has one's files.
async function kindOfDatabase(file) {
  if (typeof file !== 'string' || !path.isAbsolute(file)) return undefined;
  const found = await fs.stat(file).catch(() => undefined);
  if (found?.isDirectory()) return await fs.stat(path.join(file, 'service.properties')).then(item => item.isFile() ? 'Apache Derby' : undefined, () => undefined);
  if (!found?.isFile()) return undefined;
  const handle = await fs.open(file, 'r');
  try {
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(32), 0, 32, 0), head = buffer.subarray(0, bytesRead);
    if (head.subarray(0, 16).equals(Buffer.from('SQLite format 3\0'))) return 'SQLite';
    if (head.subarray(8, 12).toString('latin1') === 'DUCK') return 'DuckDB';
    if (/^H:2,/u.test(head.toString('latin1')) || /\.(?:mv|h2)\.db$/iu.test(file)) return 'H2';
    if (/\.(?:script|properties)$/iu.test(file) && await fs.stat(file.replace(/\.(?:script|properties)$/iu, '.script')).then(item => item.isFile(), () => false)) return 'HSQLDB';
    return undefined;
  } finally { await handle.close(); }
}

// New > Query File…: an empty SQL file. A file that is already there is never replaced.
async function createQueryFile({ name, folder } = {}) {
  const base = typeof name === 'string' ? name.trim() : '';
  if (!base || base.length > 255 || /[\\/:*?"<>|\u0000-\u001f]/u.test(base) || /[. ]$/u.test(base)) throw Error('Enter a valid file name.');
  if (typeof folder !== 'string' || !path.isAbsolute(folder) || !(await fs.stat(folder).catch(() => undefined))?.isDirectory()) throw Error('Choose an existing directory.');
  const file = path.join(folder, /\.[a-z0-9]+$/iu.test(base) ? base : base + '.sql');
  await fs.writeFile(file, '', { flag: 'wx' }).catch(error => { throw error.code === 'EEXIST' ? Error(`File '${path.basename(file)}' already exists.`) : error; });
  return file;
}

function registerDatabaseFiles(vscode, { trusted = () => vscode.workspace.isTrusted } = {}) {
  const guarded = action => async (...args) => {
    try { if (!trusted()) throw Error('Trust this project first.'); return await action(...args); }
    catch (error) { await vscode.window.showErrorMessage(error.message); return undefined; }
  };
  return [
    vscode.commands.registerCommand('rocketbrain.db.files.kindOfDatabase', kindOfDatabase),
    vscode.commands.registerCommand('rocketbrain.db.files.newQueryFile', guarded(async request => {
      const uri = vscode.Uri.file(await createQueryFile(request));
      await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(uri), { preview: false });
      return uri;
    }))
  ];
}

module.exports = { createQueryFile, kindOfDatabase, registerDatabaseFiles };
