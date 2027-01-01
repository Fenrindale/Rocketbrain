'use strict';

// The operations of the Files window on what stands beside the folders of the workspace: Scratch Files, query consoles, and the directories attached to a project
// without a folder (src/project-files-vscode.js, docs/desktop-05790-files-menus.md).
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs/promises'), path = require('node:path');
const { exists, host, ok, uri } = require('./project-files-fixture');

const FILES = 'rocketbrain.dbFiles.';
/** The project is `project`; beside it stand `scratches`, `consoles` and `attached`. */
async function window(t, { hasFolder = true } = {}) {
  const h = await host(t, { mode: 'database' }), project = h.at('project');
  for (const [file, text] of [['project/sql/load.sql', 'SELECT 1;'], ['project/readme.md', '# Read'], ['scratches/scratch.sql', 'SELECT 2;'], ['consoles/4cd0c83a/console.sql', 'SELECT 3;'], ['attached/data/rows.sql', 'SELECT 4;']]) { await fs.mkdir(path.dirname(h.at(file)), { recursive: true }); await fs.writeFile(h.at(file), text); }
  h.vscode.workspace.workspaceFolders = hasFolder ? [{ uri: uri(project), name: 'project' }] : [];
  h.vscode.workspace.getWorkspaceFolder = file => hasFolder && !path.relative(project, file.fsPath).startsWith('..') ? h.vscode.workspace.workspaceFolders[0] : undefined;
  h.files.places = { attached: hasFolder ? [] : [h.at('attached')], scratches: h.at('scratches'), consoles: h.at('consoles') };
  const file = (name, kind = 'file') => ({ kind, resourceUri: uri(h.at(name)), contextValue: FILES + kind }), folder = kind => ({ kind, contextValue: FILES + kind, folder: uri(h.at(kind)) });
  return { ...h, file, folder, read: name => fs.readFile(h.at(name), 'utf8') };
}

test('a scratch file is renamed, moved and deleted from Files, without a search for usages in the project', async t => {
  const h = await window(t);
  h.steps.push(ok({ name: 'notes.sql' })); await h.run('rename', h.file('scratches/scratch.sql'));
  assert.equal(await h.read('scratches/notes.sql'), 'SELECT 2;'); assert.equal(h.asked[0].scopes, undefined); assert.deepEqual(h.requests, []); assert.deepEqual(h.refusals, []);
  h.steps.push(ok({ folder: h.at('project', 'sql') })); await h.run('moveSelected', h.file('scratches/notes.sql'));
  assert.equal(await h.read('project/sql/notes.sql'), 'SELECT 2;'); assert.equal(await exists(h.at('scratches/notes.sql')), false);
  await fs.writeFile(h.at('scratches/old.sql'), 'x');
  h.steps.push({ action: 'ok' }); await h.run('delete', h.file('scratches/old.sql')); assert.equal(await exists(h.at('scratches/old.sql')), false);
  assert.deepEqual([h.asked.at(-1).kind, h.asked.at(-1).text, h.asked.at(-1).checks], ['question', 'Delete file "old.sql"?', undefined]);
  // Alt+Delete asks the same, as nothing would be searched.
  await fs.writeFile(h.at('scratches/old.sql'), 'x'); h.steps.push(undefined); await h.run('safeDeleteSelected', h.file('scratches/old.sql')); assert.equal(h.asked.at(-1).kind, 'question'); assert.equal(await exists(h.at('scratches/old.sql')), true);
  // A file of the project is still searched for.
  h.steps.push(undefined); await h.run('delete', h.file('project/readme.md')); assert.ok(h.asked.at(-1).checks.some(({ id }) => id === 'safe'));
});

test('the files of a directory attached to a project without a folder are changed as those of a project', async t => {
  const h = await window(t, { hasFolder: false });
  h.steps.push(ok({ name: 'lines.sql' })); await h.run('rename', h.file('attached/data/rows.sql')); assert.equal(await h.read('attached/data/lines.sql'), 'SELECT 4;');
  h.steps.push(ok({ folder: h.at('attached') })); await h.run('copySelected', h.file('attached/data/lines.sql')); assert.equal(await h.read('attached/lines.sql'), 'SELECT 4;'); assert.equal(await exists(h.at('attached/data/lines.sql')), true);
  // The directory itself is no file of the project.
  await h.run('delete', { kind: 'defaultAttachedRoot', contextValue: FILES + 'defaultAttachedRoot', resourceUri: uri(h.at('attached')) }); assert.equal(await exists(h.at('attached')), true);
  assert.deepEqual(h.refusals, []);
});

test('consoles and folders of the project are copied with the clipboard and never cut', async t => {
  const h = await window(t), console = h.file('consoles/4cd0c83a/console.sql', 'console'), root = { kind: 'directory', contextValue: FILES + 'projectRoot', resourceUri: uri(h.at('project')) };
  await h.run('cutFiles', console); assert.deepEqual(h.clipboard().files, []);
  await h.run('copyFiles', console); assert.deepEqual(h.clipboard().files.map(({ fsPath }) => fsPath), [h.at('consoles', '4cd0c83a', 'console.sql')]);
  h.steps.push(ok()); await h.run('pasteFiles', root); assert.equal(await h.read('project/console.sql'), 'SELECT 3;'); assert.equal(await exists(h.at('consoles/4cd0c83a/console.sql')), true);
  // Scratch Files takes a file, also before the first scratch file is made.
  await fs.rm(h.at('scratches'), { recursive: true }); h.steps.push(ok({ name: 'mine.sql' })); await h.run('pasteFiles', h.folder('scratches')); assert.equal(await h.read('scratches/mine.sql'), 'SELECT 3;');
  // A folder of consoles holds only what New makes there.
  h.asked.length = 0; await h.run('pasteFiles', h.folder('consoles')); await h.run('pasteFiles', console); assert.deepEqual(h.asked, []);
  await h.run('copyFiles', root); assert.deepEqual(h.clipboard().files.map(({ fsPath }) => fsPath), [h.at('project')]);
  await h.run('cutFiles', root); assert.deepEqual(h.clipboard().files.map(({ fsPath }) => fsPath), [h.at('project')], 'a folder of the project is not cut');
  // What was cut from the project and what was only copied are told apart.
  await h.run('cutFiles', h.file('project/readme.md')); h.steps.push(ok({ folder: h.at('scratches') })); await h.run('pasteFiles', h.folder('scratches')); assert.equal(await exists(h.at('project/readme.md')), false); assert.equal(await h.read('scratches/readme.md'), '# Read');
  assert.deepEqual(h.refusals, []);
});

test('the paths of a console and a scratch file are copied, and the places that need one open there', async t => {
  const h = await window(t), console = h.file('consoles/4cd0c83a/console.sql', 'console'), copyPath = (...args) => h.command('rocketbrain.db.files.copyPath', ...args), reference = (...args) => h.command('rocketbrain.db.files.copyReference', ...args);
  const shown = (...names) => h.at(...names).replace(/^[a-z]:/u, drive => drive.toUpperCase());
  assert.equal(await copyPath(undefined, [console, h.file('project/sql/load.sql')]), [shown('consoles', '4cd0c83a', 'console.sql'), shown('project', 'sql', 'load.sql')].join('\n'));
  assert.equal(await reference(h.file('project/sql/load.sql')), 'sql/load.sql'); assert.equal(await reference(console), shown('consoles', '4cd0c83a', 'console.sql').replaceAll('\\', '/'));
  h.steps.push(request => ({ action: 'reference', rows: request.paths })); assert.equal(await h.run('copyPathReference', h.file('scratches/scratch.sql')), shown('scratches', 'scratch.sql').replaceAll('\\', '/'));
  assert.deepEqual(h.asked.at(-1).paths.map(({ id }) => id), ['absolute', 'name', 'reference'], 'a file outside of the project has no path from its content root');
  for (const [name, row, place] of [['openInTerminal', console, 'consoles/4cd0c83a'], ['openInTerminal', h.folder('consoles'), 'consoles'], ['openInExplorer', console, 'consoles/4cd0c83a/console.sql'], ['openPathPopup', h.folder('scratches'), 'scratches']]) {
    await h.run(name, row); assert.equal(h.ran.at(-1)[1].split(path.sep).join('/'), place, name);
  }
  // Scratches and Consoles itself has no place.
  h.ran.length = 0; await h.run('openInTerminal', { kind: 'special', contextValue: FILES + 'special' }); assert.deepEqual(h.ran, []); assert.equal(await copyPath({ kind: 'special', contextValue: FILES + 'special' }, []), undefined);
});
